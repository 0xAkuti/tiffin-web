---
title: App ABI
description: The messages an app sends to the Dabao's services, byte by byte, for client libraries other than tiffin-app.
sidebar:
  order: 9
  label: App ABI
---

What the Dabao offers an app, at the message level. The [`tiffin-app`](/docs/reference/app-api/) crate
implements it in `crates/tiffin-app/src/wire.rs`; this page is for other client libraries. The device side
is `services/keystore` and `services/usb-bao1x` in xous-core. ABI version 1. All integers are
little-endian.

## Services

An app is a Xous process. It finds the two services by name through xous-names and sends
each request as a **mutable lend of one 4096-byte page**: the service reads the request from
the page, writes the answer into it and returns it. The client writes a "no answer" marker
first, so a request the service ignores is recognised.

| Service | xous-names name |
| --- | --- |
| Key service | `_Keystore server_` |
| USB router | `_Xous USB device driver_` |
| Keccak (newer firmware) | `_Tiffin Keccak_` |

Who is asking is the sender's PID, which the device maps to the identity it verified when
it started the app (from the developer-signed manifest). No request carries credentials.

## Key service

| Opcode | Call | Needs |
| --- | --- | --- |
| 8192 | who am I | — |
| 8193 | X25519 public key | `keys` |
| 8194 | X25519 agree | `keys` |
| 8197 | seal | `keys` |
| 8198 | unseal | `keys` |
| 8202 | P-256 public key | `keys` |
| 8203 | P-256 sign | `keys` |
| 8204 | random | verified identity |
| 8205 | app data | `storage` |
| 8207 | wallet key | a wallet path in the manifest |

Result word (first 4 bytes of key operations): 0 ok, 1 no verified identity, 2 no permission,
3 bad input, 4 not ready (no master secret), `0xffffffff` no answer (client's initial value).

**Who am I** (8192), 204 bytes:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 1 | status: 0 not an app, 1 verified, 2 no manifest, 3 bad manifest |
| 1 | 1 | app id length (0-64) |
| 4 | 4 | app version |
| 8 | 4 | permissions |
| 12 | 32 | identity |
| 44 | 64 | code hash |
| 108 | 64 | app id |
| 172 | 32 | developer key (ed25519) |

**X25519** (8193 public, 8194 agree), 104 bytes:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | result |
| 4 | 4 | purpose length (1-32) |
| 8 | 32 | purpose, `[a-z0-9._-]` |
| 40 | 32 | input: zero (public) or the peer's public key (agree) |
| 72 | 32 | output: the public key, or the shared secret |

The private key is `HKDF-SHA256(ikm = device master secret, salt = "tiffin.keys.v1\0" || dev_mode,
info = identity || u8(len(kind)) || u8(len(purpose)) || kind || purpose)` with kind `x25519`;
it stays in the key service. Agree refuses low-order peer keys (an all-zero shared secret)
with bad input.

**Seal / unseal** (8197 / 8198), 329 bytes:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | result |
| 4 | 4 | purpose length |
| 8 | 32 | purpose |
| 40 | 4 | data length |
| 44 | ≤ 285 | in: plaintext (seal, ≤ 256) or blob (unseal); out: blob or plaintext |

Blob: version byte 1, 12-byte nonce, ciphertext, 16-byte tag (AES-256-GCM-SIV under the same
derivation with kind `seal`, associated data `"tiffin.seal.v1\0" || u8(len(purpose)) || purpose`).
Unseal answers bad input for any blob that isn't
this identity's and purpose's, or was changed.

**App data** (8205), 448 bytes:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | result: as above, and 5 not found, 6 full, 7 write failed |
| 4 | 1 | op: 1 read, 2 write, 3 delete, 4 list, 5 room |
| 6 | 2 | record id |
| 8 | 2 | data length |
| 16 | ≤ 432 | in: the record (write); out: the record (read), the ids as u16 (list), or the records the app can still add and 432, as u16 (room) |

The key service keeps records in a 64 KiB RRAM region of 512-byte slots, each sealed with
AES-256-GCM-SIV under the derivation above with kind `data` and an empty purpose; the slot
header (owner identity, id, length, sequence number) is the associated data. A write puts the
new version in a free slot and clears the old one only then, so after a power cut a record is
its old or its new version. See [Storage](/docs/develop/storage/).

Wallet key page (8207):

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | result: as above |
| 4 | 1 | curve: 1 secp256k1 (BIP32); others `BadInput` for now |
| 5 | 1 | depth: 0 to 10 |
| 6 | 1 | op: 1 public key, 2 ECDSA, 3 BIP340, 4 ECDH |
| 7 | 1 | input length |
| 8 | 40 | the path: 10 indexes u32, with the hardened bit where hardened, zero past the depth |
| 48 | 65 | in: ECDSA the hash (32); BIP340 the message (32) and aux random (32); ECDH the peer key (32 x-only, 33 or 65 SEC1) |
| 113 | 97 | out: public key (65, uncompressed) and chain code (32); ECDSA r \|\| s (64) and recovery id (1); BIP340 the signature (64); ECDH x of the shared point (32) |

Answered only if the path starts with one the manifest names on the same curve, those steps
hardened (`NoPermission` otherwise). The private key never leaves the key service. Firmware before
2026.12.12.4 had op 8206, which gave the app the node itself.

## USB service

| Opcode | Call | Needs |
| --- | --- | --- |
| 1280 | Frame listen: wait for the next frame for this app | `usb-frames` |
| 1281 | Frame reply | The frame was delivered to this app |
| 1285 | Wait for a touch | `user-presence` |
| 1291 | USB receive: the next report on a declared HID interface or the Ledger channel | `usb`, owns the declaration |
| 1292 | USB send: one report | `usb`, owns the declaration |
| 1293 | APDU receive: the next command for one of the app's applets | `usb`, declares an applet |
| 1294 | APDU reply: the response to the command it has | `usb`, holds the command |

1283, 1284, 1289 and 1290 were the FIDO and Ledger interfaces' before firmware 2026.12.13.3.

### Frames

Page (both directions):

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | status |
| 4 | 4 | payload length (≤ 2048) |
| 8 | 4 | sequence number |
| 32 | ≤ 2048 | payload |

Listen: the client sets status 1 (refused); the router answers 0 with a frame, 2 if another
thread of the app is already listening, or leaves 1 (no `usb-frames`). The call blocks until
a frame arrives. Reply (a non-mutable lend): status 0 answers the host with the payload, 1
answers `err app`. A reply for a sequence number the app wasn't given is dropped.

The computer addresses an app as `app_id` or `app_id@<identity hex prefix>`. A bare id that two
running apps share is refused (`ambiguous`), so programs that care pin the identity.

### Declared USB interfaces

Opcodes 1291 to 1294 use one page layout, 524 bytes:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | Code, as below; 7 Too long: a report longer than the interface's, or a response over 258 bytes; 8 Needs touch: a keyboard or mouse report without a recent touch ([Keyboard and mouse](/docs/develop/touch/#keyboard-and-mouse)) |
| 4 | 4 | In: the timeout in ms (0: don't wait, `0xFFFFFFFF`: for ever) |
| 8 | 2 | The declaration index: in, which interface (receive, send); out, which one it came on, for an APDU the applet the computer selected |
| 10 | 2 | Data length |
| 12 | ≤ 512 | The report, the command APDU or the response APDU (status word last) |

A declaration index counts the app's USB tables from 0. Only the installed app that declares it
gets the interface, from the next start of the Dabao; a copy loaded until restart gets Denied.

### Touch

The touch wait (1285) uses a 72-byte page:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | Code, below |
| 4 | 4 | In: the timeout in ms |
| 8 | 64 | The report |

| Code | Meaning |
| --- | --- |
| 0 | No answer: the client's initial value, still set if the service refused |
| 1 | OK |
| 2 | Timeout |
| 3 | Denied: no permission, another app holds the interface, or the app is being unloaded |
| 4 | Hangup: USB is not connected, as while PROG is held |
| 5 | Busy: another app is waiting for a touch |
| 6 | Refused: the owner touched PC1 |

For a touch wait (1285), report byte 0 is 1 if a [touch window](/docs/develop/touch/) may cover the wait.
An OK answer's report byte 0 says how it was approved (0 a touch, 1 a hold that opened the window, 2 the
open window), and bytes 4 to 8 the ms left in the window.

## Keccak

Keccak-f[1600] on many states at once, shared by the chip's hash engine, three BIO cores and the CPU (about 20 µs
each, 16 in chains, against 40 µs for the CPU alone). Any app may use it; firmware without it hasn't the name.

Opcode 0 lends whole pages that start with the states, 25 little-endian 64-bit lanes each. The
message's `valid` is their number (at most 512) and `offset` how many lanes of each result are
wanted (1-25; 25 if none). Each state is permuted in place: the wanted lanes are the result's and
the others undefined. `valid` comes back as it was, or as none if the request was refused.

Opcode 1 (newer firmware) does chains of hashes, each of one Keccak-256 block: a hash's result goes into the
next one's input, and only the last comes back. The lent pages hold little-endian lanes:

| Lanes | What |
| --- | --- |
| 0-24 | the first hash's state |
| 25-31, 32-38, 39-45 | lanes 4 to 10 of the second, third and fourth hash's state; the rest is the first's |
| 46-63 | not used |
| 64 and on | 6 for each chain, its job |

`valid` is the number of chains (at most 1024) and `offset` how many hashes each has (1-4). A job's lanes are
XORed into lanes 4 to 9 of its first hash's state. In a later hash, lanes 4 and 5 get the same, and
lanes 6 and 7 the first two of the result before. Put no secret into lanes 25-45, which the device
keeps longer. The last result's first two lanes replace the job's
first two; everything else stays as it was. `valid` comes back as with opcode 0.

Opcode 2 (firmware 2026.12.15.1 on) does the same for hashes of a 20-byte node from byte 42 on, after a 20-byte
key and a 22-byte address (SPHINCS+'s with compressed addresses):

| Lanes | What |
| --- | --- |
| 0-24 | the first hash's state |
| 25-29, 30-34, 35-39 | lanes 3 to 7 of the second, third and fourth hash's state; the rest is the first's |
| 40-63 | not used |
| 64 and on | 6 for each chain, its job |

A job's first five lanes are XORed into lanes 3 to 7 of its first hash's state. In a later hash, lanes 3 and 4
get the job's first two, and bytes 42 to 61 the first 20 bytes of the result before. The last result's 20 bytes
replace the job's lanes 2 to 4 as they would be XORed into lanes 5 to 7: from byte 2 of lane 2 on, the rest
zero. Put no secret into lanes 25-39.

## Manifest and identity

The manifest, the code hash and the identity are on the [App manifest](/docs/reference/manifest/) page.
