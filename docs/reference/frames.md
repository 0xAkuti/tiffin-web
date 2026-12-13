---
title: Frame protocol
description: The binary frames and HID reports that carry requests between programs on the computer and apps on the Dabao.
sidebar:
  order: 7
---

Programs on the computer talk to apps through the [USB router](/docs/concepts/usb-router/), with frames
on the Dabao's Tiffin HID interface.

## Finding the interface

| | Value |
| --- | --- |
| USB ID | `1d50:6197`; `2c97:5011` in wallet mode |
| Interface | 0 |
| HID usage page | `0xFF42`; `0xFFA0` in wallet mode |
| Reports | 64 bytes, both ways, no report IDs |

On Linux, the interface is a hidraw node. Writes start with report number 0. Open it exclusively, so two
programs don't take each other's replies.

## Reports

The frame byte stream is cut into 64-byte reports. Byte 0 is the number of valid bytes (1 to 63), then the
data, zero-padded.

## Frames

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 2 | Magic `"BF"` |
| 2 | 1 | Version: 1 |
| 3 | 1 | Kind: 1 request (computer to Dabao), 2 ok, 3 error (Dabao to computer) |
| 4 | 4 | Sequence number, u32le, chosen by the computer and echoed in the reply |
| 8 | 1 | Target length (requests; 0 in replies) |
| 9 | 1 | 0 |
| 10 | 2 | Payload length, u16le, 1 to 2048 in requests |
| 12 | | Target (ASCII, up to 129 bytes), then payload |
| | 4 | CRC-32 (IEEE) of everything before it, u32le |

The decoder skips noise and resynchronizes at the next magic, so a damaged report costs only its frame.

## Targets

| Target | Delivers to |
| --- | --- |
| `com.example.notes` | The one verified app with this app ID and `usb-frames` |
| `com.example.notes@dfe39693` | The same, whose identity starts with these hex digits |
| `-` | The router itself: the app list and the app manager |

## Errors

An error reply's payload is the reason:

| Reason | Meaning |
| --- | --- |
| `badframe` | Malformed, or a bad CRC |
| `toolarge` | Payload over 2048 bytes |
| `noapp` | No matching app |
| `ambiguous` | More than one matching app; pin the identity |
| `busy` | The sequence number is in use, or the app's queue is full |
| `app` | The app answered with an error, or ended |
| `notready` | No app list from the key service yet |

## The app list

The request `apps` to the target `-` returns one line per app:

```text
<pid> <status> <app id> <version> <permissions> <identity> <developer key> <boot|runtime> [ram:HELD:LIMIT:PEAK] [touch:SECONDS]
```

- `status` is `verified`, `no-manifest` or `bad-manifest`. Unverified apps show `-` for the app ID.
- `permissions` is hex, such as `0x17`.
- `identity` and `developer key` are their first 8 bytes in hex.
- `boot` apps started with the firmware or from the app store; `runtime` apps were loaded until restart.
- `ram` is in bytes; `LIMIT` is `-` for apps without one.
- `touch` is the seconds left in the app's touch window.

Further lines start with `-`:

| Line | Meaning |
| --- | --- |
| `- firmware VERSION BUILD` | The firmware version and build |
| `- usb RECONNECT` | 1 if the installed apps now declare a different USB device |
| `- usbif INTERFACE WHAT ID INDEX [AID]` | A USB interface an app declared and got: kind, identity prefix, declaration index, applet AID. See [App interfaces](/docs/internals/router/#app-interfaces) |
| `- usboff ID INDEX conflict\|no-room` | A declaration that got nothing |
| `- bootwait 0\|1` | Whether the bootloader waits for an update at power-on |
| `- room BYTES` | RAM a new app could be given |
| `- stopped ...` | An app that ended by itself: app ID, version, why, and its identity |

## App protocols

Inside the payload, each app defines its own protocol. Tiffin's apps use an op byte and a status byte;
see each app's source in [tiffin-apps](https://github.com/0xAkuti/tiffin-apps). The reference
implementations of the transport are `tiffinlib.py` in the CLI and `src/lib/tiffin/frames.ts` in the
manager.
