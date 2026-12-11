---
title: SSH key
description: Keep an ssh-ed25519 key and a post-quantum ssh-mldsa44-ed25519 key on the Dabao, served by tiffin ssh-agent.
sidebar:
  order: 2
---

The SSH key app (`ssh`) holds two SSH keys that never leave the Dabao:

- an **`ssh-ed25519`** key, which every SSH server and git host accepts;
- a **post-quantum `ssh-mldsa44-ed25519`** key, which holds as long as either ML-DSA-44 or Ed25519
  does. OpenSSH 10.6 and later accept it.

`tiffin ssh-agent` serves both keys to `ssh` and `git`. Every signature needs a touch, unless you
unlock the app with a 2-second hold.

:::tip[Which app for SSH?]
The [Security key](/docs/apps/security-key/) app also works with OpenSSH, as an `ecdsa-sk` key, with
nothing from Tiffin on the computer. Use the SSH key app for servers or tools that don't take `-sk`
keys, for post-quantum keys, or to sign many commits with one hold.
:::

## Before you begin

- Install the `tiffin` CLI. See the [CLI quickstart](/docs/get-started/quickstart-cli/).
- Install the app: `tiffin install ssh`.

## Log in to a server

1. Add the public key to the server's `~/.ssh/authorized_keys`:

   ```sh
   tiffin ssh-agent --key
   ```

   The command prints the key as one line. Add `--pq` for the post-quantum key.

2. Start the agent. It sets `SSH_AUTH_SOCK` in this shell:

   ```sh
   eval "$(tiffin ssh-agent &)"
   ```

3. Log in, and tap **PB1** when asked:

   ```sh
   ssh you@server
   ```

The agent lists the Ed25519 key, then the post-quantum one. An `ssh` older than 10.6 skips the
post-quantum key. The server says which key it takes before anything is signed, so a login needs one
touch.

## Sign git commits

```sh
git config --global gpg.format ssh
git config --global user.signingkey "key::$(tiffin ssh-agent --key)"
git config --global commit.gpgsign true
```

For a rebase that signs many commits, hold **PB1** for 2 seconds on the first signature. The app is
then unlocked for 5 minutes. See [Approve with a touch](/docs/use/touch/).

In the manager, the app's page shows both public keys and how to use them.

## Keys

The keys come from the app's own key, so they are the same at every start, and your recovery phrase
brings them back on another Dabao. While the app runs, the key seeds are in its memory, which the MMU
keeps from every other process.

The agent lists only this app's keys, signs only with them, and refuses everything else: adding keys,
locking and extensions. It pins the app's identity at start, so another app that claims the same app
ID can't sign in its place. Its socket is readable only by you.

## Post-quantum details

- Signatures are 2484 bytes and take 30 to 70 ms on the Dabao.
- The first signature after a start also makes the key, in about 60 ms.
- GitHub doesn't take this key type yet. Keep the Ed25519 key in `authorized_keys` for servers that
  don't know it.

## Limits

- `tiffin ssh-agent` serves one Dabao and its keys. Run it next to your usual agent, or point
  `IdentityAgent` at it for the hosts that need it.
