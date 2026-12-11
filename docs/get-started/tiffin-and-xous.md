---
title: Tiffin and Xous
description: How Tiffin apps differ from apps built into stock Xous on the Dabao.
sidebar:
  order: 2
  label: Tiffin and Xous
---

The Dabao runs [Xous](https://github.com/betrusted-io/xous-core), a microkernel operating system
written in Rust. Tiffin doesn't replace Xous. It is a set of changes to Xous, kept on the `tiffin`
branch of [xous-core](https://github.com/0xAkuti/xous-core/tree/tiffin), plus the tools and SDK
around them. This page explains what those changes add for apps.

## Apps on stock Xous

On stock Xous for the Dabao, apps are built into the firmware image. The image is one signed bundle:
the loader, kernel, services and every app. To add or update an app, you rebuild the image and
flash the board.

Inside that image, the system identifies a process by its process ID (PID), which is the app's
position in the bundle. Before Tiffin's changes, trust was also tied to PIDs, and an audit of
xous-core on the Dabao found several ways for one app to reach another's data:

- Any process could read and write the key store's app keys.
- Apps could map the crypto engine and its DMA, and use BIO DMA windows to read other processes'
  memory.
- Any app could write into the USB console stream.
- An app that used the last free page of RAM stopped the whole board with a kernel panic.

## What Tiffin changes

| | Apps on stock Xous | Tiffin apps |
| --- | --- | --- |
| Adding an app | Rebuild the firmware image and reflash | Install a signed package while the Dabao runs |
| Who an app is | Its PID, a position in the image | A hash of its developer's key and its app ID, checked against the developer's signature |
| Keys | Shared key slots | Keys per app, derived from a master secret apps never see |
| Hardware | Crypto engine, DMA and BIO reachable from apps | Claimed for the system before any app runs |
| Permissions | Granted by PID | Declared in the signed manifest and shown before install |
| Approvals | None | Touch pads: PB1 approves, PC1 refuses |
| Data | None per app | Sealed records only the app can open |
| Memory | No per-app limit | A RAM limit per app, reserve for the system, restarts |
| Talking to the computer | The serial console | A HID interface that routes requests by verified identity |
| Development | Inside the xous-core tree | Your own repository, with the SDK, signed releases and app indexes |
| Recovery | None | A recovery phrase and sealed backups |

The changes fall into four groups.

### Lockdown

The loader claims the key store, crypto engine, DMA engines, app store and app data region for the
system services before any process runs, so the kernel refuses every app that tries to map them.
The kernel no longer reassigns the PIDs of boot processes, no longer translates other processes'
addresses for an app, and lets only services create or end processes. See
[Isolation](/docs/concepts/isolation/).

### Identity and keys

Every app carries a manifest signed by its developer. The key service checks the signature and the
hash of the app's code before the app's first instruction, then gives that process an identity.
Keys, sealed data and permissions all follow the identity. See
[App identity](/docs/concepts/app-identity/).

### Apps at runtime

An app manager inside the USB service loads apps into RAM, and an app store in the chip's RRAM keeps
installed apps across reboots. Kept apps run their code in place from the store, which saves RAM
and makes the code read-only. See [App store](/docs/concepts/app-store/).

### Talking to the computer

A USB router on its own HID interface carries requests from programs on the computer to apps, by
app ID and verified identity. The FIDO interface and a Ledger-compatible interface go to the one app
with the matching permission. See [USB router](/docs/concepts/usb-router/).

## What stays the same

Tiffin apps are ordinary Xous programs. They use Rust's standard library, threads and timers as any
Xous program does, and the SDK adds the Tiffin calls on top. The firmware still builds with
xous-core's own tooling, and Tiffin's changes are kept as small commits on top of upstream.

## What's next

- [Architecture](/docs/concepts/architecture/) shows how the parts fit together.
- [Build apps](/docs/develop/overview/) shows what an app can do.
