---
title: USB router
description: The vendor HID interface and how the router delivers frames by verified identity.
sidebar:
  order: 5
---

The router gives detached apps a channel to the host without giving them the USB console.
It lives in usb-bao1x (`services/usb-bao1x/src/router.rs`), a service of the kernel image,
and has its own USB interface.
Before it existed, the only host channel was the console's (`host-console`), so the age app
had to be reached through the console, and the console saw its file keys.

## Transport: a vendor HID interface

The controller provides four endpoint numbers. The router always takes one; Ledger's channel
shares it and selects its report descriptor and device IDs. Each HID interface an app declares
takes one, the smart card reader one (a bulk pair, no interrupt endpoint: the card is never
removed), a bench console two. See the [layout table](/docs/concepts/usb-router/#usb-interfaces).

## App interfaces

Before USB attaches, the router asks the key service for `store_op::USB`: the USB declarations of
the stored apps whose image matches the code hash their manifest signs, the newest version of each
identity. `keystore_api::tiffin::usb::select` turns them into the interfaces, in the order of the
store, with `usbif::FREE` endpoint numbers (3 on release, 1 on bench). Each declaration belongs to
one full 32-byte identity. Two identities declaring the same security key, Ledger channel or
overlapping AIDs switch that declaration off for both (`conflict`); what doesn't fit is off
(`no-room`). A store read error leaves only the router and any bench console. The layout lasts
until the next boot.

Installs are checked against the same rules before the touch: a conflict is `UsbTaken` from the
store, no room is the manager's `ST_USB_NO_ROOM`, so the order of the store never decides who loses
an interface. The room checked is a release build's (`usbif::FREE_RELEASE`), on bench builds too:
both run the same store, so a bench build takes what a release build takes and its console leaves
more off (firmware 2026.12.14.1).

`services/usb-bao1x/src/usbif.rs` holds the interfaces. An app reaches a HID interface or the
Ledger channel with `UsbRecv` and `UsbSend` by its declaration index, and its applets with
`ApduRecv` and `ApduReply` ([App ABI](/docs/reference/app-abi/#opcodes)). On every call the router
checks that the caller runs from the store, its verified manifest has `usb`, and its identity owns
that declaration; the first such caller holds the interface until it is unloaded. A receive waits
in usb-bao1x until a report arrives; unloading answers it `Denied`.

A keyboard or mouse report that isn't all zeros (after the report ID) goes only if the app acts
(`FidoPort::acting` in `fido.rs`): its last approved touch wait, or its last such report, was within
`ACTING_MS` (10 s), or its touch window is open. Each one sent starts the 10 s again; otherwise the
send answers `NEEDS_TOUCH` (8). The class comes from the declared report descriptor. `tiffin lock`
and any refusal clear it for every app; unloading clears it for that app.

The smart card reader (`ccid.rs`, `ccid_class.rs`) is CCID with short APDUs, one slot and a fixed
ATR (`3B 86 80 01` "Tiffin" `3D`). A `SELECT` by name picks the applet by AID (a partial AID too)
and goes to its app, which answers it; other APDUs go to the selected app; while the app works the
reader asks the computer for more time every second, and gives up after 60 s (`6F00`). A `SELECT`
of an unknown AID is `6A82`, an APDU before any `SELECT` `6985`. No logical channels.

The `apps` reply includes the layout:

```
- usb <reconnect>                          1: the stored apps now declare a different device
- usbif <interface> <what> <identity8> <index> [<aid>]
- usboff <identity8> <index> conflict|no-room
```

`what` is `ledger`, `security-key`, `vendor-hid`, `media-keys`, `mouse`, `keyboard` or
`smart-card` (one line per applet, all on the reader's interface). Firmware before 2026.12.13.3
sent `- usb ACTIVE NEXT RECONNECT` with masks instead.

Why this over the alternatives:

- Text lines on the console port (the first version) mixed frames into the console's byte
  stream (in-band `~` prefix, shared with log output, about 1 KiB at most, 256 bytes through
  the bridge).
- Vendor commands on the FIDO interface would mix the router into traffic that browsers
  and the security key app own.
- A bigger endpoint table in the controller driver is an unknown hardware limit and the
  riskiest change.

HID needs no driver on any OS. On Linux the frames interface is a hidraw node; the bridge's
udev rule names it `/dev/dabao-frames` and limits it to group `dabao`.

**Reports.** The frame byte stream is cut into 64-byte reports: byte 0 is the number of
valid bytes (1-63), then the data, zero padded. Linux hidraw writes start with report number
0 (the interface has no report IDs). Report sending happens only in usb-bao1x's interrupt
handler, at most 4 reports in flight, released by each IN completion
(`services/usb-bao1x/src/tiffin_hid.rs`, `hw.rs`). The interface is its own small HID class on
`usb-device` because the xous-usb-hid classes don't report IN completions, and the
controller driver's IN buffer is an 8-slot ring without an overflow check: the first version
wrote reports as fast as the driver took them, and replies longer than about 7 reports came
back corrupted (seen with a 712-byte reply; caught by the frame CRC).

**Frames** (`libs/tiffin-frames`, host unit tests: `cargo test -p tiffin-frames`):

```
offset size
 0     2    magic "BF"
 2     1    version (1)
 3     1    kind: 1 request (host -> device), 2 ok, 3 err (device -> host)
 4     4    seq, u32le, chosen by the host and echoed in the reply
 8     1    target length (requests; 0 in replies)
 9     1    0
10     2    payload length, u16le (at most 2048: an ML-KEM-768 ciphertext is 1088)
12     -    target (ASCII), then payload
 -     4    CRC-32 (IEEE) of everything before it, u32le
```

- `target`: an app id (`io.github.0xakuti.tiffin.age`); an app id pinned to an identity prefix of 4-64 hex
  digits (`io.github.0xakuti.tiffin.age@dfe39693`); or `-` for the router itself.
- An `err` reply's payload is the reason: `badframe` (including a bad CRC), `toolarge`,
  `noapp`, `ambiguous`, `busy` (seq in use, or queue full), `app` (the app answered with an
  error), `notready` (no app table from the key service yet).
- The decoder skips noise and resynchronises at the next magic, so a lost or damaged report
  costs only its frame.

The console's input and output paths are exactly as before the router.

## Routing

On first use the router reads the key service's app table (`TiffinListApps`, 8196: every
detached app's PID, status, app id, version, permissions, identity and developer key; public,
the signed bundle has the same facts). The table is fixed for the boot, because boot PIDs
are never reassigned.

A host frame for `app_id[@prefix]` goes to the one app that is verified, has `usb-frames`,
has that app id, and (if given) has an identity starting with the prefix.

- No such app: `noapp`.
- More than one: `ambiguous`. This happens when the bundle holds two apps with the same id
  under different developer keys (an impostor). The host must then pin the identity.
  Routing by first-to-register would let an impostor that starts first take the frames.
- An app's frames queue while it is busy (4 at most, then `busy`).

Apps: `UsbHid::frame_listen()` (opcode `FrameListen`, 1280) blocks until a frame arrives;
`UsbHid::frame_reply(seq, ok, payload)` (`FrameReply`, 1281) answers it. Both need
`usb-frames`; usb-bao1x refuses everyone else before the router runs, and the router checks
the table again. A reply is accepted only for a seq delivered to that PID, so an app can't
answer frames meant for another. Listening again abandons an app's unanswered frames.

The target `-` answers `apps` with the table as text, one line per detached app:

```
<pid> <status> <app id> <version> <permissions> <identity prefix> <dev key prefix>
10 verified io.github.0xakuti.tiffin.age 1 0x3 dfe39693f0b6cbdb f8d612f1838b9601
```

This is what the `tiffin` CLI will list.

## Host side

- **Bridge:** `tools/board frame < request.bin` → the gate's `frame` verb (`bridge/gate`). It
  checks the frame header and length, only runs in Xous mode, and writes only to
  `/dev/dabao-frames` if that node is on the same USB device as the console and its HID
  report descriptor declares the Tiffin or wallet usage page. It
  prints the reply with the same seq as `FRAME <hex>`. The gate log has no frame contents.
- **Direct:** `age-plugin-tiffin` opens the hidraw node itself (`hid:/dev/dabao-frames`), with
  an exclusive `flock` so two host programs don't take each other's replies.

## Limits

- **Any host program that can open the frames interface can talk to every frame app.** Apps must
  treat frames as untrusted input; the router authenticates the app to the host (by
  identity), not the host to the app.
- **Few interfaces.** Four endpoint numbers: three app interfaces on release, one on bench.
- **Reconnect to apply.** The layout is built at boot; soft re-enumeration after a store change
  is not done yet.
- **Host transport is Linux hidraw only** in `age-plugin-tiffin` (standard library). macOS and
  Windows need hidapi.
- **Console echo glitch (pre-existing).** The console's echo of typed input sometimes
  doubles characters (`echo  abbcdef`); commands are parsed correctly. Seen before the
  router; frames use their own interface.
