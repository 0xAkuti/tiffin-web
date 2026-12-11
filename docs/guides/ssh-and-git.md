---
title: SSH logins and signed git commits
description: Log in to servers and sign git commits with the Dabao, using OpenSSH's security key support or tiffin ssh-agent.
sidebar:
  order: 1
---

The [Security key](/docs/apps/security-key/) app is a FIDO2 security key, and OpenSSH 8.2 and later
can use any FIDO2 key directly. So nothing from Tiffin has to be on the computer. Every login and
every signature needs a touch of PB1.

:::note[Tested]
A git signature made by the Dabao's security key passes `ssh-keygen -Y verify`, and OpenSSH's
requests were replayed against the app. `ssh-keygen` with a Dabao plugged into the same computer
hasn't been tried yet.
:::

## Before you begin

- Install the Security key app: `tiffin install fido`.
- On macOS, Apple's bundled `ssh` has no FIDO support. Install OpenSSH from Homebrew
  (`brew install openssh`) and use that `ssh` and `ssh-keygen`.

## Make a key

```sh
ssh-keygen -t ecdsa-sk -f ~/.ssh/id_dabao -C "dabao"     # tap PB1 when asked
```

- Use the `ecdsa-sk` type. `ed25519-sk` isn't supported, because the app signs with P-256.
- `~/.ssh/id_dabao` isn't a private key. It holds a handle that only this Dabao can turn back into
  the key. Copy it to every computer you log in from.
- To use the key on several computers without copying files, make a resident key instead:
  `ssh-keygen -t ecdsa-sk -O resident -f ~/.ssh/id_dabao`. On another computer, `ssh-keygen -K`
  fetches it. Both ask for the security key's PIN.

## Log in to servers

1. Add the public key to the server's `~/.ssh/authorized_keys`:

   ```sh
   cat ~/.ssh/id_dabao.pub
   ```

   GitHub and GitLab take it as an SSH key too: add it under Settings, SSH keys, as an
   "Authentication key".

2. Log in, and tap PB1:

   ```sh
   ssh -i ~/.ssh/id_dabao you@server
   ```

## Sign git commits

```sh
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_dabao.pub
git config --global commit.gpgsign true      # or git commit -S for one commit
git config --global tag.gpgsign true
```

For GitHub to mark commits **Verified**, add the same `.pub` line again under Settings, SSH keys, as a
"Signing key".

To check signatures yourself, tell git whose keys to trust:

```sh
echo "you@example.com $(cut -d' ' -f1,2 ~/.ssh/id_dabao.pub)" >> ~/.ssh/allowed_signers
git config --global gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
git log --show-signature -1
```

## Sign many commits with one hold

The security key wants a touch for every signature, which is slow for a rebase of 30 commits. The
[SSH key](/docs/apps/ssh-key/) app, served by `tiffin ssh-agent`, accepts a 2-second hold that
approves the next 5 minutes:

```sh
tiffin install ssh
eval "$(tiffin ssh-agent &)"
git config --global user.signingkey "key::$(tiffin ssh-agent --key)"
```

Its key is a plain `ssh-ed25519`, which also suits servers that don't accept `-sk` keys. It also has a
post-quantum key for OpenSSH 10.6 and later.
