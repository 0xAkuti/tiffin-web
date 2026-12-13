---
title: Guides
description: Use the Dabao with programs you already have, such as OpenSSH, git, disk encryption, password managers and Nostr apps.
sidebar:
  order: 0
  label: Overview
---

Most of these guides use standard protocols that your computer already speaks, so they need no Tiffin
software once the app is installed.

| Guide | App | Tiffin software needed |
| --- | --- | --- |
| [SSH logins and signed git commits](/docs/guides/ssh-and-git/) | Security key, or SSH key | None, or `tiffin ssh-agent` for the SSH key app |
| [Unlock a disk or a password manager](/docs/guides/unlock-with-passkey/) | Security key | None |
| [Nostr apps](/docs/guides/nostr-apps/) | Nostr | The manager, or `tiffin nostr signer` |
| [Ethereum wallets](/docs/apps/ethereum/) | Ethereum | None after installing Ethereum and reconnecting |
| [Smart wallets with a passkey](/docs/guides/passkey-wallets/) | Security key | None |
| [Receive encrypted files](/docs/guides/receive-files/) | age keys | None for the sender |

Each guide says what has been tried with a Dabao, and what follows from the standards but hasn't been
tried yet.
