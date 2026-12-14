---
title: Internals
description: How Tiffin's firmware, tools and apps work inside, for contributors and security reviewers.
sidebar:
  order: 1
  label: Overview
---

These pages describe how Tiffin is built: wire formats, storage layouts, the checks each part makes,
and the known gaps. They are for people who change Tiffin or review its security. To use a Dabao or
write an app, you don't need them: start with [How Tiffin works](/docs/concepts/architecture/) instead.

The source is the final word. Each page names the files it describes, in
[xous-core](https://github.com/0xAkuti/xous-core/tree/tiffin), [tiffin](https://github.com/0xAkuti/tiffin)
and [tiffin-apps](https://github.com/0xAkuti/tiffin-apps).

## Firmware

| Page | Covers |
| --- | --- |
| [App identity](/docs/internals/identity/) | The loader's hand-off to the key service, key derivation, permissions, the trust model |
| [Loading apps at runtime](/docs/internals/runtime-load/) | Starting and ending app processes without reflashing |
| [App store](/docs/internals/app-store/) | The RRAM store, running code in place, the owner-signed persist protocol, the manager's ops |
| [USB router](/docs/internals/router/) | The HID transport and routing by identity |
| [App data](/docs/internals/app-data/) | Sealed records in RRAM |
| [RAM limits](/docs/internals/ram/) | Limits in the kernel and the app manager, and the SDK's shrinking heap |
| [Touch and touch windows](/docs/internals/touch/) | The touch sensor, holds and windows |
| [Setup and backup](/docs/internals/setup/) | Making the master secret, the recovery words' path, the backup format |
| [Firmware install and boot](/docs/internals/firmware/) | The bootloader protocol and how the Dabao starts |

## Tools

| Page | Covers |
| --- | --- |
| [Packages and trust](/docs/internals/packages/) | What is checked where, and the threats each check answers |
| [CLI internals](/docs/internals/cli/) | How the CLI and TUI find the Dabao and keep their state |

## Apps

The app pages under **Apps** describe each app's protocol and its security choices: age, the Security key,
the Authenticator, Passwords, the SSH key, Ethereum, the PQ Account, Ethereum PQ, Nostr, and Dice and Blackjack.
