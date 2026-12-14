---
title: PIV card
description: Use the Dabao as a PIV smart card with three P-256 keys and their certificates, for OpenSC, SSH and logins.
sidebar:
  order: 13
---

The PIV card app (`piv`) makes the Dabao a PIV smart card, the kind OpenSC, macOS and Windows
support for logins and signatures. It has three P-256 keys, each with a certificate the card makes
itself, so it works with no setup tool:

| Slot | Name | Used for | PIN |
| --- | --- | --- | --- |
| 9A | Authentication | SSH, logins | Once per session |
| 9C | Signature | Signing documents and email | Before every signature |
| 9D | Key management | Decryption (ECDH) | Once per session |

Every use of a key also needs a touch of PB1 (or an [unlock](#limits)). The keys come from the Dabao's recovery phrase.

## Before you begin

- Firmware `2026.12.13.5` or later.
- Install the app with `tiffin install piv`, then unplug the Dabao and plug it back in.
- On Linux, run `pcscd` and install OpenSC.
- Don't install the [Ethereum app](/docs/apps/ethereum/) as well: with it, the Dabao takes a Ledger's
  USB IDs, and Linux's smart card service doesn't see its reader.

```sh
opensc-tool -n         # Personal Identity Verification Card
pkcs11-tool --list-objects
```

## Set up in the web app

Open **PIV card** in the [web app](/manage/) (app version 1.1 or later) to change the PIN and PUK,
unblock the PIN, copy the SSH key for `authorized_keys`, or save a slot's certificate. A PIN you type
in the page counts only there.

**Reset card** gives new keys, certificates, PIN and PUK. It blocks the PIN and PUK itself first,
since the card only resets once both are blocked.

## Log in with SSH

```sh
ssh-keygen -D /usr/lib/opensc-pkcs11.so    # the public keys: add the first to authorized_keys
ssh-add -s /usr/lib/opensc-pkcs11.so       # asks for the PIN
ssh user@server                            # touch PB1
```

The module's path depends on your system, such as `/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so`.

## PINs

| PIN | Default | Used for |
| --- | --- | --- |
| PIN | `123456` | Every key |
| PUK | `12345678` | Unblocking the PIN |

Change both right away, in the web app or with OpenSC:

```sh
pkcs11-tool --login --pin 123456 --change-pin --new-pin YOUR_PIN
```

Three wrong tries block the PIN, and three wrong PUKs block the PUK. With both blocked, the reset
command YubiKeys have (`FB`) makes new keys and certificates, with the default PINs.

## Limits

- P-256 only. There's no management key, so you can't generate keys or load your own certificates:
  the card's keys and certificates are its own.
- A tap of PB1 approves one use. Holding PB1 for 2 seconds also unlocks the app for 5 minutes:
  uses then need no touch (still the PIN). `tiffin list` shows it; `tiffin lock` or a touch of PC1
  ends it.
- Tested with OpenSC, OpenSSL and OpenSSH on Linux.
