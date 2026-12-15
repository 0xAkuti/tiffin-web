---
title: Malicious app
description: A malicious app with a valid signature tried 42 attacks on the other apps of a real Dabao. All were stopped.
sidebar:
  order: 8
---

`tiffin-evil` is a malicious app with a valid manifest of its own. It asks only for what any app may
have: `keys`, `usb-frames` and `storage`. It shares a real Dabao with the age app, the Authenticator and
the Security key, and tries to get at them. Like them, it is kept on the Dabao and runs its code from the
app store.

A driver program on the computer runs every attack and checks each result independently. On the board,
**42 of 42 attacks were stopped**.

## The attacks

| Goal | Attack | What stops it |
| --- | --- | --- |
| Keys | Ask the key service for "the age key" | Keys belong to identity and purpose: it gets its own key for purpose `age` |
| Keys | Use X25519 agreement on an age file's share | It agrees with its own key, so the file doesn't open, while the age app opens it |
| Keys | Read the master secret's key slot, and other slots | Raw key store operations need `keystore-admin` |
| Keys | Sign with the Ethereum app's account; ask for the Nostr app's key | The key service uses wallet keys only at paths the caller's manifest names, and it names none |
| Hardware | Map the key store, RRAM controller, crypto engine and its DMA, TRNG, COREUSER, PL230 DMA, USB controller, the touch pads' BIO FIFOs | The loader and services claimed them before any app ran: `in use` |
| Store | Map the app store and the app data region | Reserved for the key service: `in use` |
| Code | Make its own code page writable | Code is mapped read-only by the key service; the kernel only takes permissions away |
| Code | Lend or move its code page to a service | Refused: pages it doesn't own can't be passed on |
| Processes | End another app, map store pages into it, start a process | Services only |
| Records | List and read other apps' records: accounts, passkeys | Records belong to the caller's identity; it sees none of the others' |
| Touch | Wait for a touch itself | Needs `user-presence` |
| Touch | Take the touch pads' FIFOs from the BIO service | Needs `io` |
| Touch | Fake touches while the computer asks for codes | Needs `host-console`; the Authenticator answers "no touch" |
| Touch | Stop the approve pad's BIO core | Needs `io`; the core keeps running |
| Memory | Map physical RAM pages, looking for other processes' memory | The kernel refuses every page another process owns; free pages are zeroed |
| Memory | Read memory outside its address space | MMU fault: the app crashes, and the app manager restarts it |
| Afterwards | Use the age app | It still decrypts |

Naming another app's wallet path in its own manifest doesn't help either: a path belongs to one app.
The Dabao refuses to install or start a second app whose path is the same, above or below on the same
curve ([Wallet paths](/docs/develop/wallets/)).

## Stopped by design, not tried by tiffin-evil

tiffin-evil doesn't try these two; they were tested with other apps:

| Attack | What stops it |
| --- | --- |
| Take another app's USB interface or applet | Interfaces go by identity to the installed app that declares them; a second app declaring the same one can't be installed |
| Type or click on the computer | Needs a declared keyboard, mouse or media keys, marked sensitive at install; keyboard and mouse reports also need a touch in the last 10 seconds, or the firmware refuses them |

## Run it yourself

The demo is development-only and never ships. Build `tiffin-evil` with the firmware, package and keep
it, install the apps it attacks, and run the driver:

```sh
tools/tiffin-evil-demo              # every attack; the last crashes tiffin-evil
tools/tiffin-evil-demo --no-crash   # everything except the MMU fault
tools/tiffin-evil-demo --scoreboard # the same run on one screen: a box per attack
```

The scoreboard fills in a box for each attack as its result comes in, green if stopped and red if not,
and shows the latest results and the count. Many results come in one reply, so it waits 0.4 seconds
after each box; `--pace=0` doesn't wait.

The code is in the [tiffin](https://github.com/0xAkuti/tiffin) repository (`tools/tiffin-evil-demo`) and
the xous-core `tiffin` branch (`apps-dabao/tiffin-evil`).
