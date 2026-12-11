---
title: Keys and identity
description: An app's identity, its X25519 and P-256 keys, sealing, and random bytes from the key service.
sidebar:
  order: 5
---

Every app has an **identity**: a hash of your developer key and its app ID. The key service derives
the app's keys from the Dabao's master secret and that identity, so the keys belong to your app on
this Dabao, and no other app can use them. Every version you sign keeps the same identity and keys.

Key operations need the `keys` permission.

## The app's identity

```rust
let id = app.identity()?;
id.app_id;       // "com.example.notes"
id.identity;     // [u8; 32]
id.app_version;  // the manifest's app version
id.developer;    // your developer key, [u8; 32]
id.code_hash;    // [u8; 64]
id.verified();   // true once the key service checked the manifest
id.device_has_recovery_words();
```

Programs on the computer can pin your app by its identity, so that their requests never reach an
impostor that took the same app ID. See [Talk to the computer](/docs/develop/frames/).

## Purposes

Every key belongs to a **purpose**, a label you choose: 1 to 32 characters of `a-z`, `0-9`, `.`, `_`
and `-`. Different purposes give unrelated keys, so one app can keep separate keys for separate uses,
such as `age` and `backup`. Changing a purpose loses access to what the old one sealed.

## X25519 keys

```rust
let public: [u8; 32] = app.x25519_public("chat")?;
let shared = app.x25519_agree("chat", &peer_public)?;   // Zeroizing<[u8; 32]>
```

The private key never leaves the key service. The app gets only the shared secret, which is zeroed
when dropped. An all-zero result, from a low-order peer key, is refused.

## P-256 keys and signatures

```rust
let input = [0u8; 32];                                  // each input is another key
let public: [u8; 64] = app.p256_public("sign", &input)?;     // x || y
let sig: [u8; 64] = app.p256_sign("sign", &input, &digest)?; // r || s over a SHA-256 digest
```

The 32-byte `input` selects a key within the purpose. The Security key app uses one per credential.
The private key stays in the key service.

## Seal secrets

```rust
let blob = app.seal("notes", b"a secret")?;       // secret.len() + 29 bytes
let secret = app.unseal("notes", &blob)?;         // Zeroizing<Vec<u8>>
```

Sealing encrypts up to 256 bytes with AES-256-GCM-SIV, under a key only the same identity and purpose
can use. Keep the blob anywhere, usually on the computer. Unsealing a blob that isn't yours, or was
changed, gives `KeyError::BadInput`. For data the Dabao keeps for you, see [Storage](/docs/develop/storage/).

## Random bytes

```rust
let r: [u8; 32] = app.random()?;   // from the chip's true random number generator
```

## Errors

| `KeyError` | Meaning |
| --- | --- |
| `NoIdentity` | The app has no verified identity |
| `NoPermission` | The manifest lacks `keys`, or the wallet path asked for |
| `BadInput` | A bad purpose, a low-order peer key, a blob that isn't this app's, or a secret over 256 bytes |
| `NotReady` | The Dabao isn't set up yet: it has no master secret |
| `NoAnswer` | The key service didn't answer |

Answer `NotReady` with a message that tells the user to run `tiffin setup`.

## Keys for algorithms the key service lacks

The key service has X25519, P-256 and hardened BIP32/SLIP-10. For other algorithms, derive a seed from
an X25519 agreement with a fixed point and HKDF, as the age app does for ML-KEM and the SSH key app
for Ed25519. The seed is your app's own on this Dabao, the same at every start, and the recovery phrase
brings it back. It lives in your app's memory, which the MMU protects; zero it when you can.

## What's next

- [Wallet paths](/docs/develop/wallets/) for accounts other wallets know.
- [How identities are made and checked](/docs/concepts/app-identity/).
