---
title: Architecture
description: The parts of Tiffin on the Dabao and the computer, and how a request travels between them.
sidebar:
  order: 1
---

Tiffin has parts on the Dabao and parts on the computer. Secrets stay on the Dabao; the computer sends
requests and shows answers.

```text
 Computer                                   Dabao (Baochip-1x, Xous)
 ─────────────────────────────────          ──────────────────────────────────────────────
 Manager (browser, WebHID)  ┐               USB service ── USB router ──▶ apps (by identity)
 tiffin CLI / TUI           ├─ Tiffin HID ─▶      │        app manager ──▶ load, start, stop
 age-plugin-tiffin          │  interface         │        touch pads (BIO core): PB1, PC1
 tiffin ssh-agent           ┘                    │
 Browser / OpenSSH ────────── FIDO HID ───▶  the app that declares it
 Wallets ──────────────────── Ledger HID ─▶  the app that declares it
 PC/SC (pcscd, WinSCard) ──── CCID ───────▶  apps, by applet AID
                                            Key service (PID 3)
                                              master secret, per-app keys, sealing,
                                              app identities, app store, app data
                                            RRAM: firmware │ app store │ app data
```

## On the Dabao

The firmware is Xous with Tiffin's changes. The parts that matter for apps:

| Part | Lives in | Does |
| --- | --- | --- |
| Loader | Boot, machine mode | Checks the firmware signature, starts the boot processes, and claims the key store, crypto engines, DMA, app store and app data for the services before anything runs |
| Kernel | Xous | Gives each process its own address space; holds apps to their RAM limits; records why apps end |
| Key service | `keystore`, PID 3 | Verifies app manifests and assigns identities; keeps the master secret; derives each app's keys; seals; keeps the app store and app data |
| USB service | `usb-bao1x` | The USB interfaces; the router; the app manager; the touch pads |
| Apps | Processes started at runtime | Your code, with the permissions its manifest names |

## On the computer

| Part | Does |
| --- | --- |
| [Manager](/manage/) | A TypeScript port of the CLI's core, in the browser over WebHID: installs apps, runs their screens and pages, age, setup, pairing, backup |
| `tiffin` CLI and TUI | One Python core with two front ends. Also `tiffin ssh-agent` and the age plugin |
| `cargo-tiffin` | Builds, signs and packages apps; writes index entries; verifies builds |

## A request, end to end

Take `tiffin totp code`:

1. The CLI reads the Authenticator's declared `code` command, builds the request `04 || now`, and sends
   it as a frame to `io.github.0xakuti.tiffin.totp@<identity>` over the Tiffin HID interface.
2. The USB router finds the one verified app with that app ID, identity and the `usb-frames` permission,
   and queues the frame for it.
3. The app checks the time, then asks the USB service to wait for a touch. You tap PB1.
4. The app reads its accounts from app data, which the key service unseals for its identity only, and
   computes the codes.
5. The answer travels back the same way. The CLI shows it with the command's template.

At no point does the computer see the secrets, and no other app could have read them.

## Installing an app

1. The CLI or manager checks the package's signatures and pins the developer.
2. It asks the Dabao for a single-use challenge and signs the store change with its pairing key.
3. The app manager streams the image to the key service, which writes it to the app store while
   hashing it, then checks the pairing signature and the developer's manifest before it commits.
4. The app manager creates the process with its RAM limit. The key service registers its identity,
   maps its code read-only from the store, and only then lets it run.

## Where things are kept

| What | Where |
| --- | --- |
| Firmware | RRAM, written by the bootloader |
| Installed apps and their computer side | The app store: 1244 KiB of RRAM, up to 16 apps |
| App records | The app data region: 64 KiB of RRAM, sealed per app |
| Master secret, paired computers | Key slots reserved for the key service |
| Pairing key (CLI) | `~/.local/share/tiffin/owner.key` |
| Pairing key (manager) | A non-extractable WebCrypto key in the browser |

## What's next

- [Isolation](/docs/concepts/isolation/) explains what keeps apps apart.
- [App identity](/docs/concepts/app-identity/) explains how keys follow the developer.
