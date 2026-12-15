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
| `app.usb_recv(index, ms)`, `app.usb_send(index, &report)` | A [USB table](#usb-interfaces) | Reports on a declared HID interface or the Ledger channel |
| `app.apdu_recv(ms)`, `app.apdu_reply(&response)` | A `smart-card` table | Command APDUs for the app's applets, and their responses |
| `Keccak::new(states)` | | Keccak-f permutations, and chains of them (`run`, `run20`), on the hash engine and BIO cores |
| `tiffin_app::HEAP.trim(0)` | | Gives free heap back to the Dabao |

Purposes are 1 to 32 characters of `[a-z0-9._-]`. Paths use `tiffin_app::h(i)` for hardened steps.

## Errors

| Type | Variants |
| --- | --- |
| `KeyError` | `NoIdentity`, `NoPermission`, `BadInput`, `NotReady`, `NoAnswer` |
| `DataError` | `NoIdentity`, `NoPermission`, `BadInput`, `NotReady`, `NotFound`, `Full`, `WriteFailed`, `NoAnswer` |
| `HidError` | `Timeout`, `Denied`, `TooLong`, `Hangup`, `Busy`, `Refused`, `NeedsTouch`, `NoAnswer` |
| `FrameError` | `Refused`, `Busy` |

`HidError::Refused` means the user touched PC1. `Hangup` means USB was disconnected, as during a PROG
press; the computer repeats its request. `NeedsTouch` is a keyboard or mouse report sent without a
recent touch ([Keyboard and mouse](/docs/develop/touch/#keyboard-and-mouse)).

## USB interfaces

Each `[[package.metadata.tiffin.usb]]` table ([declaring them](/docs/develop/permissions/#declare-usb-interfaces))
is reached by its position, from 0. Only the installed app gets its interfaces, from the next start
of the Dabao; otherwise the calls return `Denied`.

```rust
// an echo on a vendor HID interface, the app's first USB table
loop {
    let r = app.usb_recv(0, u32::MAX)?; // an output report from the computer
    app.usb_send(0, r.data())?;          // an input report, at most 64 bytes
}

// applets on the smart card reader: the SELECT comes first, then the commands
loop {
    let c = app.apdu_recv(u32::MAX)?;    // c.index: the applet the computer selected
    app.apdu_reply(&[0x90, 0x00])?;      // data, then the status word
}
```

Answer every APDU: the reader waits up to 60 s for the reply, asking the computer for more time
meanwhile. A keyboard or mouse report that presses or moves anything needs a recent touch, or
`usb_send` returns `NeedsTouch`; `usb_send` returns `Busy` while the computer hasn't taken the last
report, so wait a few milliseconds and send it again. `TooLong` is a report longer than the interface's or a response over 258 bytes.

## Below the crate

The crate wraps Xous messages to the key service (`_Keystore server_`, opcodes from 8192), the USB
service (`_Xous USB device driver_`, opcodes from 1280) and the Keccak service. The byte layouts are on
the [App ABI](/docs/reference/app-abi/) page, for apps written without the crate.
