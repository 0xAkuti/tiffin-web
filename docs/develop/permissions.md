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
| `usb` | Use the USB interfaces it declares. Set by `cargo tiffin` from the USB tables, never by hand | Each interface by name |

Ask only for what the app needs. Most apps need `keys` and `usb-frames`; add `user-presence` for
anything that uses a secret.

## Declare USB interfaces

Most apps only need `usb-frames`: programs reach them through the router. An app that the
computer's own software should see, such as a security key for the browser or a smart card for
`pcscd`, declares its interfaces as data. Add one table per interface **after** the ordinary
`[package.metadata.tiffin]` fields, at most four:

```toml title="Cargo.toml"
# a HID interface from a preset: security-key, keyboard, mouse or media-keys
[[package.metadata.tiffin.usb]]
hid = "security-key"

# a HID interface with your own report descriptor (vendor pages 0xFF00 to 0xFFFF)
[[package.metadata.tiffin.usb]]
hid = { report-descriptor = "usb/report.bin" }

# an applet on the Dabao's smart card reader, by its AID (5 to 16 bytes)
[[package.metadata.tiffin.usb]]
smart-card = { aid = "F054696666696E54" }

# Ledger's HID channel: the whole Dabao appears as a Ledger
[[package.metadata.tiffin.usb]]
ledger = true
```

`cargo tiffin build` checks each report descriptor, signs the declarations in the
[manifest](/docs/reference/manifest/#usb-declarations) and sets the `usb` permission. Check the result
with `cargo tiffin info PACKAGE.tfn`. You give no USB IDs, endpoints or other descriptor bytes:
the firmware builds them. The app reaches each interface by the position of its table, from 0
([App API](/docs/reference/app-api/#usb-interfaces)).

The install screen names each interface. Keyboard, mouse and media keys are marked sensitive:
they act on the computer as the user would. Keyboard and mouse reports also need a recent touch
([Keyboard and mouse](/docs/develop/touch/#keyboard-and-mouse)), so such an app also asks for
`user-presence`.

- **One owner.** Only one installed app may be the security key, the Ledger, or an applet with a
  given AID (or one that starts it). Installing a second one is refused.
- **Room.** The Dabao has four endpoint numbers. The router takes one, a bench build's console two,
  each HID interface one, and the smart card reader one for all applets. An install that doesn't
  fit a release build is refused. A bench build takes the same apps and leaves some interfaces off.
- **After a reconnect.** The Dabao sets up its interfaces at start. Install the app, then unplug the
  Dabao and plug it back in. An app loaded only until restart gets none.

See [USB routing](/docs/concepts/usb-router/#usb-interfaces) for the layouts.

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
- A declared interface goes only to the installed app whose verified manifest declares it, by
  identity. A copy of the app loaded until restart, or another app, gets `Denied`.

An app's permissions are public: the router's app list shows them to the computer.

## What's next

- See the bit values in the [manifest reference](/docs/reference/manifest/).
