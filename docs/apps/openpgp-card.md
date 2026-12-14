---
title: OpenPGP card
description: Use the Dabao as an OpenPGP card for GnuPG, with Ed25519 and Curve25519 keys made on the device and a touch for every use.
sidebar:
  order: 12
---

The OpenPGP card app (`openpgp`) makes the Dabao an OpenPGP card (version 3.4) that GnuPG uses like
any other. It holds three keys, made on the Dabao:

| Key | Algorithm | Used for |
| --- | --- | --- |
| Signature | Ed25519 | `gpg --sign`, signed git commits |
| Decryption | Curve25519 | `gpg --decrypt` |
| Authentication | Ed25519 | SSH, through `gpg-agent` |

Every use of a key needs the PIN and a touch of PB1 (or an [unlock](#limits)). The keys come from the Dabao's recovery phrase,
so a [backup](/docs/use/backup/) brings them back.

## Before you begin

- Firmware `2026.12.13.5` or later.
- Install the app with `tiffin install openpgp`, then unplug the Dabao and plug it back in.
- On Linux, run `pcscd` and tell GnuPG to use it:

  ```sh
  echo disable-ccid >> ~/.gnupg/scdaemon.conf
  gpgconf --kill scdaemon
  ```

- Don't install the [Ethereum app](/docs/apps/ethereum/) as well: with it, the Dabao takes a Ledger's
  USB IDs, and Linux's smart card service doesn't see its reader.

## Set up in the web app

Open **OpenPGP card** in the [web app](/manage/) (app version 1.1 or later):

1. Change the **PIN** and the **Admin PIN**. A new card's are `123456` and `12345678`.
2. Select **Make keys** and enter your name, email and both PINs. The card makes the three keys,
   then signs your public key: touch PB1 three times, or hold it for 2 seconds once.
3. The page saves the public key as `openpgp-KEYID.asc`. Import it and link it to the card:

   ```sh
   gpg --import openpgp-KEYID.asc
   gpg --card-status
   ```

**Public key** makes the file again on another computer, and **Copy SSH key** copies the
authentication key for `authorized_keys`. A PIN you type in the page counts only there: GnuPG still
asks for it.

## Make your keys with GnuPG

```sh
gpg --card-status          # shows the card, with no keys yet
gpg --card-edit
gpg/card> admin
gpg/card> generate         # answer "n" to the off-card backup: keys never leave the Dabao
```

GnuPG asks for the Admin PIN, then the PIN: type the defaults below, not new ones. Then it asks
for a name and an email. Touch PB1 when the Dabao
asks. Then change both PINs with `passwd` in `gpg --card-edit`:

| PIN | Default | Used for |
| --- | --- | --- |
| PIN | `123456` | Signing, decrypting, SSH |
| Admin PIN | `12345678` | Making keys, changing card data |

Three wrong tries block a PIN.

## Sign, decrypt and log in

```sh
gpg --sign file.txt                    # touch PB1
gpg --decrypt file.txt.gpg             # touch PB1
git config --global user.signingkey YOUR_KEY_ID
git commit -S -m "signed on the Dabao" # touch PB1
```

For SSH, add `enable-ssh-support` to `~/.gnupg/gpg-agent.conf` and point SSH at the agent:

```sh
export SSH_AUTH_SOCK=$(gpgconf --list-dirs agent-ssh-socket)
ssh-add -L                     # the authentication key, for authorized_keys
ssh user@server                # touch PB1
```

## Start over

**Reset card** in the web app, or `factory-reset` in `gpg --card-edit` (after `admin`), deletes the
keys and PINs. Generating again
makes **new** keys. The old ones don't come back, so keep what you encrypted to them readable first.

## Limits

- No RSA or NIST curves, and no key import: the Dabao makes every key.
- A tap of PB1 approves one use. Holding PB1 for 2 seconds also unlocks the app for 5 minutes:
  uses then need no touch (still the PIN). `tiffin list` shows it; `tiffin lock` or a touch of PC1
  ends it.
- Tested with GnuPG 2.4 and OpenSSH on Linux.
