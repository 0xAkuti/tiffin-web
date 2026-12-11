---
title: What is Tiffin
description: Tiffin is an app platform for the Baochip Dabao that runs security apps side by side, each with its own memory and keys.
sidebar:
  order: 1
---

Tiffin is an open platform for isolated security apps on the
[Dabao](https://baochip.com/dabao-intro/), a small development board built around the Baochip-1x
chip. It turns one Dabao into several security devices at once: a FIDO2 security key, an
authenticator, an SSH key, an age decryption key and a hardware wallet. You can install, update and
remove each of these as an app, without reflashing the board.

The name comes from the stacked lunch box: many compartments, one container, and nothing leaks from
one tin into the next.

## What Tiffin gives you

- **Apps you install while the Dabao runs.** An app is a signed package (a `.tfn` file). You install
  it from the [manager](/manage/) in the browser or with the `tiffin` command, and the Dabao keeps it
  and starts it at every boot.
- **Isolation between apps.** Each app runs as its own process. The chip's memory management unit
  (MMU) keeps every app out of the others' memory, and the system claims the key store, crypto
  engine and DMA engines before any app starts.
- **Keys for each app.** Every app gets keys of its own, derived from one master secret that no app
  can read. The keys depend on who signed the app and its app ID, so an impostor app gets different
  keys. See [App identity](/docs/concepts/app-identity/).
- **A touch for every secret.** Apps ask before they use a key: you tap the PB1 touch pad to approve
  and touch PC1 to refuse. Malware on the computer can send requests, but it can't touch the board.
  See [Approve with a touch](/docs/use/touch/).
- **One recovery phrase.** Every key comes from a recovery phrase that the Dabao shows once, or one
  you already have. With the phrase and a backup, a new Dabao gets the same keys and data back.
- **Standard protocols.** Browsers use the security key app directly over FIDO2, OpenSSH uses it for
  logins, `age` decrypts through a plugin, and wallets use the Ethereum app as a Ledger.

## What runs where

A Dabao running Tiffin has two halves:

| Part | Where it runs | What it does |
| --- | --- | --- |
| Tiffin firmware | The Dabao | The Xous kernel and services, plus Tiffin's key service, app manager, app store and USB router |
| Apps | The Dabao | Small Rust programs, each with its own keys and permissions |
| [Manager](/manage/) | Your browser | Installs and runs apps over WebHID, sets up and backs up the Dabao |
| `tiffin` CLI | Your computer | The same as the manager, from a terminal, plus an SSH agent and the age plugin |

Secrets stay on the Dabao. The computer sends requests, such as "decrypt this file key" or "sign this
commit", and gets back only the answer.

## Who Tiffin is for

- **People who want a hardware security key they can inspect.** The firmware, apps and tools are
  open source under Apache-2.0.
- **Developers who want to ship a security app.** You write an app in Rust in your own repository,
  sign it with your own key, and publish it. Users install it with one command. See
  [Build apps](/docs/develop/overview/).

:::caution[Development hardware]
Tiffin runs on Dabao boards in developer mode. Anyone who can flash such a board can replace the
firmware and read its keys. Read the [security model](/docs/concepts/security-model/) before you
trust a Dabao with valuable keys.
:::

## What's next

- See [how Tiffin compares to apps on stock Xous](/docs/get-started/tiffin-and-xous/).
- Check the [requirements](/docs/get-started/requirements/).
- Set up your Dabao in the [browser quickstart](/docs/get-started/quickstart-browser/).
