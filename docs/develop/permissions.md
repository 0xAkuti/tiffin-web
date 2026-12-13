---
title: Permissions
description: The permissions an app can ask for, what each grants, and how users see them.
sidebar:
  order: 4
---

An app asks for permissions in `Cargo.toml`. `cargo tiffin build` puts them in the manifest, which you
sign, and the install screen shows them to the user in plain words before they install. The Dabao
grants exactly what the verified manifest names.

```toml title="Cargo.toml"
[package.metadata.tiffin]
permissions = ["keys", "usb-frames", "user-presence", "storage"]
```

## App permissions

| Permission | Lets the app | Install screen |
| --- | --- | --- |
| `keys` | Use its own keys, sealing and random bytes from the key service | Own keys |
| `usb-frames` | Receive requests from programs on the computer through the USB router | Computer access |
| `user-presence` | Wait for the user to touch PB1 (or press PROG) | Touch approval |
| `storage` | Keep small records on the Dabao, sealed for the app | Storage |
| `fido` | Be the Dabao's FIDO security key on the FIDO HID interface. One app at a time | Security key |
| `ledger-hid` | Change the whole device’s USB identity so wallets see a Ledger. One installed provider | Wallet connection |

Ask only for what the app needs. Most apps need `keys` and `usb-frames`; add `user-presence` for
anything that uses a secret.

## Declare a USB interface

Most apps only need `usb-frames`. For a security key, add this table **after** the ordinary
`[package.metadata.tiffin]` fields, including `ram`, `wallets` and `adapter` when used.

```toml
[[package.metadata.tiffin.usb]]
type = "fido-hid"
```

For a wallet that implements Ledger framing, use `type = "ledger-hid"`. Repeat the table to request
both. Only `type` is accepted. Firmware supplies the descriptors and device IDs. Keep `usb-frames`
in `permissions` if the app also needs Tiffin requests.

Use a cargo-tiffin build with USB table support. Version 0.2.0 ignores the table. Check the result
with `cargo tiffin info PACKAGE.tfn` before distributing it. The signed permission is `fido` or
`ledger-hid`. Declare native functions only in USB tables. Putting either name in `permissions`
or declaring the same role twice is an error. The bit encoding stays the same on the device.

Firmware 2026.12.13.2 selects the installed providers at boot. Install the app and unplug the
Dabao, then plug it back in. An app loaded only until restart cannot claim either interface.
See [USB routing](/docs/concepts/usb-router/) for the device layouts.

## System permissions

Four more bits exist for the firmware's own processes: `host-console`, `reset`, `keystore-admin` and
`io`. Only the signed firmware can grant them. `cargo tiffin build`, the installers and the Dabao all
refuse an installed app that asks for one.

## Wallet paths

An app that needs accounts from the user's recovery phrase names their paths in `wallets`. The install
screen marks these, because they reach money. See [Wallet paths](/docs/develop/wallets/).

## How the Dabao enforces them

- The key service refuses key operations to apps without `keys` (`KeyError::NoPermission`) and
  storage operations to apps without `storage` (`DataError::NoPermission`).
- The USB service refuses `listen` to apps without `usb-frames`, and touch waits to apps without
  `user-presence`, before the router or the touch logic sees the request.
- The FIDO and Ledger interfaces go to the one running app with the permission.

An app's permissions are public: the router's app list shows them to the computer.

## What's next

- See the bit values in the [manifest reference](/docs/reference/manifest/).
