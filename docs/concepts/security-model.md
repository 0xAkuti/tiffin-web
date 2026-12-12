---
title: Security model
description: What Tiffin protects, against whom, and the known gaps.
sidebar:
  order: 7
---

This page says what Tiffin protects, who it protects against, and what it doesn't cover. Read it before
you trust a Dabao with valuable keys.

## What is protected

| Asset | Where it lives |
| --- | --- |
| Each app's keys | Derived in the key service from the master secret, the developer key and the app ID. Private keys stay in the key service, except seeds an app derives for algorithms the key service lacks, which stay in that app's memory |
| The master secret | A key slot owned by the key service, made at setup from a recovery phrase |
| Each app's records | The app data region, sealed per identity, written only by the key service |
| The code each app runs | Covered by the developer-signed manifest, checked before the first instruction; kept apps run their code read-only from the store |
| What starts at boot | The app store, changed only with a paired computer's signature |

## Attackers

### Malware on the computer

It can talk to the Dabao over USB.

- **It can** ask apps for things that need no touch, such as authenticator account names; load a newer version of an
  installed app that asks for nothing new, until restart; and use the Dabao as much as you let it.
- **It can't** read any key or record; get a passkey signature, a code, an age file key or an SSH
  signature without your touch; install an app or remove one with wallets without your hold; keep an app across restarts; pair itself;
  or erase or restore.
- **Exception:** for 5 minutes after you unlock age or SSH with a hold, it can use those apps too. See
  [Approve with a touch](/docs/use/touch/).
- **On a [bench build](/docs/contribute/build-firmware/#release-and-bench-builds)** of the firmware, it can
  do everything that needs a touch, through the console's serial port. Release builds have no console.
- **While the Dabao waits in its bootloader**, it can install any firmware signed with the public
  developer key, and so read everything. Tiffin's default is to start straight away, so the bootloader
  waits only when someone holds PROG while plugging in, or a paired computer restarts it there after a
  hold of PB1.

### A malicious or buggy app

It runs on the Dabao, with a valid manifest of its own.

- **It can** use its own keys and records, and talk to its own program on the computer. Wallet keys stay
  in the key service even for the app that owns them: it gets signatures, not the keys.
- **It can't** read another app's keys, records or memory; map the key store, crypto engines, DMA, the
  store or app data; change its own code; end or start other processes; fake a touch; or take the FIDO
  interface or touch waits without the permissions; or claim a wallet path another app uses. See [Malicious app](/docs/concepts/malicious-app/).

### An impostor app

Someone publishes an app with the same app ID, signed by their own key.

- **It can't** get the real app's keys or data, because another developer key is another identity.
- **It can't** be taken for the real app: the tools pin developer keys, and the router refuses an
  ambiguous app ID.

### The app's developer, or a thief of their key

- **They can** publish an update that you install, which gets the app's keys. An update that asks for
  more permissions or wallets needs your hold.
- **They can't** install it without a paired computer, or reach other developers' apps.

### A mirror, download host or app index

- **It can** serve bytes.
- **It can't** change a package, because signatures are checked after download, or swap a developer key
  you already pinned.

### Someone holding the Dabao

- **They can** pair their own computer with a hold, then install apps with a hold each, and remove apps.
- **They can't** read keys or records with it, or erase or restore without a hold.

### Someone who can flash the board

On a developer-mode Dabao, whoever can flash firmware can replace the loader, kernel and key service, and
so read everything. That means a hand on PROG, a computer while the bootloader waits, or a paired computer
with a hold of PB1. Production needs a bootloader that accepts only Tiffin-signed firmware after a hold.

## Known gaps

- **Developer mode.** Whoever can flash owns every key. The master secret has no hardware access control:
  only the MMU and the DMA lockdown keep it from other code.
- **Touch windows are per app, not per program.** While age or SSH is unlocked, any program on the computer
  can use it.
- **No screen.** A touch approves without the Dabao saying what for.
- **New code for an identity needs no touch** when it asks for nothing new: an update signed by the
  app's developer gets its keys. An older version needs a hold, then runs until restart.
- **App data and the store can be rolled back** by someone who writes RRAM directly.
- **Apps loaded into RAM** run read-write-execute; kept apps' code is read-only.
- **Denial of service.** An app can spin; there are no CPU quotas.
- **App indexes are unsigned.** A compromised index can name the wrong developer for an app's first
  install on a computer.
- **Lab attacks on the chip**, such as probing, fault injection and side channels, are out of scope.
