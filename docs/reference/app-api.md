---
title: App API
description: The calls the tiffin-app crate offers, with their permissions and errors.
sidebar:
  order: 8
---

Apps reach the Dabao through the [`tiffin-app`](https://crates.io/crates/tiffin-app) crate. Start with
`let app = tiffin_app::init();` and keep the `App` for the life of the program.

## Calls

| Call | Permission | Returns |
| --- | --- | --- |
| `app.identity()` | | `Identity`: app ID, version, permissions, identity, code hash, developer key, how the Dabao was set up |
| `app.x25519_public(purpose)` | `keys` | `[u8; 32]` |
| `app.x25519_agree(purpose, &peer)` | `keys` | The shared secret, zeroed on drop |
| `app.p256_public(purpose, &input)` | `keys` | `[u8; 64]`, x ‖ y |
| `app.p256_sign(purpose, &input, &digest)` | `keys` | `[u8; 64]`, r ‖ s, over a SHA-256 digest |
| `app.seal(purpose, secret)` | `keys` | A blob of `secret.len() + 29` bytes; secrets up to 256 bytes |
| `app.unseal(purpose, blob)` | `keys` | The secret, zeroed on drop |
| `app.random()` | | 32 bytes from the TRNG; needs a verified identity |
| `app.wallet_public(curve, &path)` | A wallet path in the manifest | Public key (65) and chain code (32) |
| `app.wallet_sign(curve, &path, &hash)` | A wallet path in the manifest | ECDSA r ‖ s and recovery id |
| `app.wallet_sign_schnorr(curve, &path, &msg, &aux)` | A wallet path in the manifest | BIP340 signature |
| `app.wallet_ecdh(curve, &path, &peer)` | A wallet path in the manifest | x of the shared point, zeroed on drop |
| `app.data_read(id)` | `storage` | `Option` of the record |
| `app.data_write(id, bytes)` | `storage` | Up to 432 bytes, all or nothing |
| `app.data_delete(id)`, `data_list()`, `data_room()` | `storage` | |
| `app.wait_for_press(ms)` | `user-presence` | `Ok(())` on a touch, up to 30 s |
| `app.wait_for_touch_or_window(ms)` | `user-presence` | `Approval::Touch`, `Opened` or `Window` |
| `app.serve(handler)` | `usb-frames` | Never returns; answers every request |
| `app.listen()`, `app.reply(req, bytes)`, `app.reply_err(req)` | `usb-frames` | One request at a time |
| `app.fido_recv(ms)`, `app.fido_send(&report)` | `fido` | 64-byte FIDO HID reports |
| `app.ledger_recv(ms)`, `app.ledger_send(&report)` | `ledger-hid` | 64-byte Ledger HID reports |
| `Keccak::new(states)` | | Keccak-f permutations on the hash engine and BIO cores |
| `tiffin_app::HEAP.trim(0)` | | Gives free heap back to the Dabao |

Purposes are 1 to 32 characters of `[a-z0-9._-]`. Paths use `tiffin_app::h(i)` for hardened steps.

## Errors

| Type | Variants |
| --- | --- |
| `KeyError` | `NoIdentity`, `NoPermission`, `BadInput`, `NotReady`, `NoAnswer` |
| `DataError` | `NoIdentity`, `NoPermission`, `BadInput`, `NotReady`, `NotFound`, `Full`, `WriteFailed`, `NoAnswer` |
| `HidError` | `Timeout`, `Denied`, `Hangup`, `Busy`, `Refused`, `NoAnswer` |
| `FrameError` | `Refused`, `Busy` |

`HidError::Refused` means the user touched PC1. `Hangup` means USB was disconnected, as during a PROG
press; the computer repeats its request.

## Below the crate

The crate wraps Xous messages to the key service (`_Keystore server_`, opcodes from 8192), the USB
service (`_Xous USB device driver_`, opcodes from 1280) and the Keccak service. The byte layouts are on
the [App ABI](/docs/reference/app-abi/) page, for apps written without the crate.
