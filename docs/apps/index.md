---
title: Apps
description: The apps Tiffin offers for the Dabao, and what each needs.
sidebar:
  order: 0
  label: Overview
---

These are the apps in Tiffin's own catalog. Each runs isolated from the others, with its own keys.
Install them from **Get apps** in the [manager](/manage/) or with `tiffin install NAME`. Each app also
has a page on the site under [Apps](/apps/).

| App | Name | What it does | Used from |
| --- | --- | --- | --- |
| [Security key](/docs/apps/security-key/) | `fido` | FIDO2 security key and passkeys | Browsers, OpenSSH, disk and vault unlock |
| [SSH key](/docs/apps/ssh-key/) | `ssh` | Ed25519 and post-quantum SSH keys | `tiffin ssh-agent` |
| [Authenticator](/docs/apps/authenticator/) | `totp` | Two-factor codes (TOTP) | Manager, `tiffin totp` |
| [Passwords](/docs/apps/passwords/) | `passwords` | Logins kept on the Dabao | Manager, `tiffin pass` |
| [age keys](/docs/apps/age/) | `age` | Decrypts age files, also post-quantum | `age`, manager |
| [Ethereum](/docs/apps/ethereum/) | `eth` | Your phrase's Ethereum accounts, as a Ledger | Wallets, `cast`, manager |
| [PQ Account](/docs/apps/pq-account/) | `leanpq` | A post-quantum smart account, ethereum/lean-sphincs | Manager, `tiffin leanpq` |
| [Ethereum PQ](/docs/apps/ethereum-pq/) | `ethpq` | A post-quantum key for a smart account, an earlier draft | Manager, `tiffin ethpq` |
| [Nostr](/docs/apps/nostr/) | `nostr` | Your Nostr key and a remote signer | Nostr apps, manager, `tiffin nostr` |
| [Dice](/docs/apps/dice/) | `dice` | Signed dice rolls | Manager, `tiffin dice` |
| [Blackjack](/docs/apps/blackjack/) | `blackjack` | Blackjack from a committed deck | Manager, `tiffin blackjack` |
| [OpenPGP card](/docs/apps/openpgp-card/) | `openpgp` | An OpenPGP card: sign, decrypt, SSH | GnuPG, `gpg-agent` |
| [PIV card](/docs/apps/piv-card/) | `piv` | A PIV smart card with P-256 keys | OpenSC, SSH |
| [Typer](/docs/apps/typer/) | `typer` | Types text or a new password, after a touch | `tiffin typer` |
| [Mouse](/docs/apps/mouse/) | `mouse` | Draws shapes, keeps the computer awake | `tiffin mouse` |
| [Media keys](/docs/apps/media-keys/) | `media` | Play, pause, skip, volume | `tiffin media` |
| [Hello](/docs/apps/hello/) | `hello` | The SDK's example app | `tiffin hello` |

## How apps reach the computer

An app's package declares how you use it from a computer, and installing sets that up:

- **Commands**: `tiffin NAME COMMAND`, run by the CLI from the declaration. No program to download.
- **A screen**: the manager and the TUI draw a table and forms from the declaration.
- **A page**: the app's own HTML page, shown by the manager in a sandbox that reaches only that app.
- **An adapter**: a standard integration built into the tools, such as the age plugin or the browser's
  security key support.

See [Computer side](/docs/develop/computer-side/) for how developers declare these.

## Apps from other developers

Anyone can publish an app. Install it from its `.tfn` file, its GitHub release
(`tiffin install github:OWNER/REPO`) or an index you add. The install screen shows who signed it and
what it can do. See [Install and manage apps](/docs/use/manage-apps/).
