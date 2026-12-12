---
title: USB router
description: How programs on the computer reach apps on the Dabao by verified identity, over a dedicated HID interface.
sidebar:
  order: 5
---

The USB router gives apps a channel to the computer without giving them the USB console. It lives in the
USB service, a service of the signed firmware, and has its own USB interface.

## USB interfaces

| Interface | What |
| --- | --- |
| 0 | **Tiffin frames**: a vendor HID interface, usage page `0xFF42`, 64-byte reports both ways |
| 1 | FIDO HID, for the one app with `fido` |
| 2 and 3 | The console's serial port, on [bench builds](/docs/contribute/build-firmware/#release-and-bench-builds) only |

On the `ledger` firmware build, interface 0 carries a Ledger's report descriptor, and the USB service
sends each report either to the Ledger app or to the router.

HID needs no driver on any operating system. The Dabao's USB controller has four endpoint pairs, all in
use, which is why the router took the boot keyboard's place: Tiffin has no USB keyboard.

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
