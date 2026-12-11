---
title: How apps work
description: What a Tiffin app is, what the Dabao gives it, and how it travels from your repository to a user's Dabao.
sidebar:
  order: 1
---

A Tiffin app is a small Rust program that runs on the Dabao, next to other apps it doesn't trust and
that don't trust it. You write it in your own repository with the
[Tiffin SDK](https://github.com/0xAkuti/tiffin-sdk), sign it with your own developer key, and publish
it as a package. Users install it with one command or one click.

## What the Dabao gives an app

An app gets what its signed manifest asks for, and nothing else:

| Capability | Permission | Page |
| --- | --- | --- |
| A verified identity: your developer key and its app ID | always | [Keys and identity](/docs/develop/keys/) |
| Its own X25519 and P-256 keys, sealing and random bytes | `keys` | [Keys and identity](/docs/develop/keys/) |
| Accounts from the user's recovery phrase, at named wallet paths | `keys` and `wallets` | [Wallet paths](/docs/develop/wallets/) |
| Small records kept on the Dabao, sealed for the app | `storage` | [Storage](/docs/develop/storage/) |
| Requests from programs on the computer | `usb-frames` | [Talk to the computer](/docs/develop/frames/) |
| A touch of PB1 to approve | `user-presence` | [Ask for a touch](/docs/develop/touch/) |
| The FIDO HID interface, as a security key | `fido` | [Permissions](/docs/develop/permissions/) |
| A Ledger-compatible HID interface | `ledger-hid` | [Permissions](/docs/develop/permissions/) |

Apps can't see each other's memory, keys, records or requests, and can't get system permissions such
as the console, reset or raw key store access. Only the signed firmware grants those.

Besides the Tiffin calls, an app is an ordinary Xous program: threads, `std::time`, collections and
crates that build for `riscv32imac-unknown-xous-elf` all work. There is no file system and no network.

## From repository to Dabao

```text
 You                              GitHub (or any host)            User's computer and Dabao
 cargo tiffin new / build  ─tag─▶  release: notes-0.2.0.tfn  ──▶   tiffin install notes
   signs with your                  index.json (app → you)          checks signatures and the
   developer key                                                   developer, then installs
```

1. **Build.** `cargo tiffin build` compiles the app, hashes its code, signs a manifest and the package
   with your developer key, and writes a `.tfn` file.
2. **Publish.** A tag runs the generated GitHub workflow, which builds with `--locked` and attaches the
   package to a release. An optional app index makes the app findable by name.
3. **Install.** The manager or CLI checks every signature and pins your developer key for the app ID.
   The Dabao checks the manifest and code hash again before the app's first instruction.

## The two halves of an app

Most apps have a part on the computer too. The package declares it, and installing sets it up, so you
usually write no host program:

- **Commands** for `tiffin NAME COMMAND`, and a **screen** for the manager and the TUI.
  See [Computer side](/docs/develop/computer-side/).
- **A page**: one HTML file that the manager shows in a sandbox. See [App pages](/docs/develop/app-pages/).
- **A host program** of your own, for anything else. See [Talk to the computer](/docs/develop/frames/).

## Your developer key is your app

An app's identity, and so its keys and sealed data, comes from your developer key and the app ID.
Every release must be signed with the same key: a release signed by another key is another app, with
no access to your users' keys or data. Back the key up, and keep it secret: whoever has it can publish
updates as you.

## Limits

- Runtime image up to 256 KB.
- Up to 16 apps kept on a Dabao, in 1244 KiB of store. As many run as their RAM allows: about 850 KiB
  is shared by all apps.
- Requests and answers up to 2048 bytes.
- Sealed secrets up to 256 bytes; records up to 432 bytes, 96 per app.

## What's next

- [Set up the SDK](/docs/develop/setup/).
- [Build your first app](/docs/develop/first-app/).
