---
title: USB router
description: How programs on the computer reach apps on the Dabao by verified identity, over a dedicated HID interface.
sidebar:
  order: 5
---

The USB router gives apps a channel to the computer without giving them the USB console. It lives in the
USB service, a service of the signed firmware, and stays available on interface 0.

## USB interfaces

The router is always interface 0. Everything else comes from the installed apps: each one
[declares](/docs/develop/permissions/#declare-usb-interfaces) the interfaces it needs in its signed
manifest, and the Dabao builds its USB configuration from them when it starts. The firmware knows
kinds of interfaces, not protocols, so a new protocol that fits needs no firmware change.

| Interface | When | What |
| --- | --- | --- |
| 0 | always | Tiffin frames, and Ledger's channel when an app declares it |
| then | per declared HID interface | the app's report descriptor: security key, keyboard, mouse, media keys or vendor |
| then | an app declares an applet | one smart card reader (CCID) for every applet |
| last | bench builds | the serial console, two interfaces |

The order is fixed: router, apps' HID interfaces in store order, reader, console. Interface 0 uses
64-byte HID reports. Its usage page is `0xFF42`, or `0xFFA0` with Ledger's channel; the USB service
routes each report by its framing. Avoid using a wallet and the manager at once, as both can see
replies on that interface.

| Installed apps declare | Device ID |
| --- | --- |
| Ledger's channel | `2c97:5011`, so wallets find it |
| a smart card applet, no Ledger channel | `1209:2702`, as pcsc-lite's CCID driver only drives readers it lists |
| anything else | `1d50:6197` |

Hosts tell the Dabao from a real Ledger or USB armory by its product name. The smart card reader
works with the stock CCID driver on Linux; the Dabao's own ID will be added to that list later.

The Dabao has four endpoint numbers: the router takes one, each HID interface one, the reader one,
and a [bench build](/docs/contribute/build-firmware/#release-and-bench-builds)'s console two. So a
release build has room for three app interfaces and a bench build for one. Installs that don't fit
are refused, as is a second app declaring the security key, the Ledger channel or the same applet.
Changes apply after the Dabao is unplugged and plugged back in.

## Frames

A frame is a request or a reply, up to 2048 bytes of payload, with a CRC-32. The frame stream is cut
into 64-byte HID reports. The decoder skips noise and resynchronizes at the next frame, so a damaged
report costs only its frame. See the [frame protocol](/docs/reference/frames/).

## Routing

A frame names its target:

- an app ID: `io.github.0xakuti.tiffin.age`;
- an app ID pinned to an identity prefix of 4 to 64 hex digits: `io.github.0xakuti.tiffin.age@dfe39693`;
- `-`, the router itself, which lists apps and serves the app manager.

The router delivers to the **one** app that is verified, has `usb-frames`, has that app ID, and matches
the identity prefix if given:

- none: `noapp`;
- more than one: `ambiguous`. Routing to the first app to register would let an impostor that starts
  first take the frames, so the computer must pin the identity instead.

Each app has a queue of 4 frames. An app can reply only to a frame delivered to it.

## What the router doesn't do

It authenticates the **app** to the computer, by identity. It doesn't authenticate the computer to the
app: any program that can open the Tiffin interface can talk to every app with `usb-frames`. Apps treat
frames as untrusted input, and ask for a touch before they use a secret.

On a computer, only one program can hold the interface at a time.
