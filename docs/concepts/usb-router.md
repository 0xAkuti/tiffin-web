---
title: USB router
description: How programs on the computer reach apps on the Dabao by verified identity, over a dedicated HID interface.
sidebar:
  order: 5
---

The USB router gives apps a channel to the computer without giving them the USB console. It lives in the
USB service, a service of the signed firmware, and stays available on interface 0.

## USB interfaces

From firmware 2026.12.13.2 the installed apps determine the layout at boot.

| Installed providers | Interface 0 | Interface 1 on release | Device ID |
| --- | --- | --- | --- |
| Neither | Tiffin frames | Absent | `1d50:6197` |
| Security key | Tiffin frames | FIDO | `1d50:6197` |
| Ethereum | Tiffin frames and Ledger | Absent | `2c97:5011` |
| Both | Tiffin frames and Ledger | FIDO | `2c97:5011` |

Interface 0 uses 64-byte HID reports. Its usage page is `0xFF42` normally and `0xFFA0` for
a Ledger-compatible wallet. The USB service routes each report by its framing. Avoid using
a wallet and the manager simultaneously because both can see replies on that interface.

[Bench builds](/docs/contribute/build-firmware/#release-and-bench-builds) add a serial console
on interfaces 1 and 2, or 2 and 3 when FIDO is present. Release builds allocate no console endpoints.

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
