---
title: Unlock a disk or a password manager
description: Use the security key's hmac-secret extension to unlock LUKS disks, systemd-homed and Bitwarden with the Dabao.
sidebar:
  order: 2
---

The [Security key](/docs/apps/security-key/) app supports FIDO2's `hmac-secret` extension, which
browsers expose as WebAuthn's `prf`. A program gives the Dabao a fixed input and gets back a 32-byte
secret that only this Dabao can produce, after a touch. Programs use that secret as the key to their
data.

:::note[Tested]
`hmac-secret` and `prf` work through python-fido2's client. The programs below use the standard
extension but haven't been tried with a Dabao yet. Treat them as untested.
:::

Keep another way in for each of these, such as a recovery key or a second security key. If you lose
the Dabao, your recovery phrase brings the same secrets back on another Dabao, because they are
derived from it.

## Before you begin

- Install the Security key app and set its PIN: `tiffin passkeys pin`, or the app's page in the
  manager.

## A Linux disk (LUKS)

```sh
sudo systemd-cryptenroll --fido2-device=auto /dev/nvme0n1p3    # PIN and a touch
sudo systemd-cryptenroll --recovery-key /dev/nvme0n1p3         # keep this somewhere safe
```

Then add `fido2-device=auto` to the volume's options in `/etc/crypttab`, and rebuild the initramfs.
At boot, the system asks for the security key's PIN and a touch instead of the passphrase. Your old
passphrase keeps working unless you remove it.

Keep `--fido2-with-user-presence=yes`, the default, so that unlocking needs a touch.

For home directories, `systemd-homed` does the same:

```sh
homectl update USER --fido2-device=auto
```

## Bitwarden

Bitwarden can log in with a passkey and unlock the vault with it, through `prf`.

1. In the web vault, open Settings, Security, Login with passkey, and turn it on.
2. Choose the Dabao when the browser asks.
3. Choose "Use for vault encryption" if it is offered.

After that, logging in with the Dabao and a touch opens the vault without the master password. Chrome
and Edge on desktop pass `prf` to security keys.

## KeePassXC

Stock KeePassXC's hardware key support is YubiKey's HMAC-SHA1 challenge-response, not FIDO2, and the
Dabao doesn't offer it. Forks such as keepass-fido2-unlock use `hmac-secret` and should work.
