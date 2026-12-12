---
title: Packages and trust
description: What is checked where, from a developer's build to an app running on the Dabao.
sidebar:
  order: 11
---

```
 developer                          anywhere (GitHub)                  user's computer + device
 ─────────                          ─────────────────                  ────────────────────────
 cargo tiffin new / build    ──tag──▶  release: app-1.2.0.tfn   ──▶   tiffin install app
   signs with the                    index.json (app → developer)        checks signatures, pins
   developer key                                                         the developer, confirms
                                                                         ── USB ──▶ app manager
                                                                                    key service
                                                                                    app store
```

## The parts

| Repository | What | Who uses it |
| --- | --- | --- |
| `tiffin-sdk` | `tiffin-app` (the device API), `cargo-tiffin` (new, build, sign, verify), package format, builder image | app developers |
| `tiffin-apps` | Tiffin's own apps (age, TOTP, hello) and their index; the example of an app repository | users; developers copy its layout |
| `tiffin` (this) | the `tiffin` CLI and host tools (`uv tool install tiffin`), the bridge, the design docs | users, the board bridge |
| `xous-core` (branch `tiffin`) | the firmware: kernel, key service, USB router, app manager and store, console | device builders |

The firmware holds only the system (console, and on a developer board the probe). Every app
people use is installed: `tiffin install age`.

## Keys

| Key | Held by | Decides |
| --- | --- | --- |
| Developer key (ed25519) | the developer (CI secret for releases) | the app's identity = SHA-512(developer key, app id): its keys, its sealed data, who may publish updates |
| Pairing key (ed25519) | each paired computer, up to four (`$TIFFIN_HOME/owner.key`) | which apps a device keeps (every store change is signed over a fresh challenge); pairing takes a 2-second hold of PB1 |
| Firmware key | the device vendor (public developer key on a Dabao) | what the firmware is, and which apps get system permissions |
| Device master secret | the key service, on the device only | the apps' X25519 and sealing keys (derived per identity and purpose) |

## What is checked where

| Check | `tiffin` CLI | Device |
| --- | --- | --- |
| Manifest signed by the developer key in it | yes | yes, before the app runs |
| The code is what the manifest signs (code hash) | yes (image) | yes (what it loads) |
| Package signature (metadata, ELF) | yes | — |
| No system permissions for installed apps | yes | yes (key service, manager, store) |
| Same developer as before for this app id | yes (`trust.json`, index pin) | identity-based: another developer's app is another app |
| Not older than the installed version | yes (store and running) | yes for the store; **not for RAM loads** |
| Store changes signed by a paired computer | yes | yes, over a single-use challenge, before writing |
| An app's computer side (host part) signed by its developer | yes, also when learned from the device | kept, not read |
| An app id claimed by two apps | warns | the router answers `ambiguous` unless the host pins the identity |

## Threats and answers

| Threat | Answer |
| --- | --- |
| A download host or mirror swaps the package | signatures are checked after download; the host only carries bytes |
| Someone publishes `io.github.0xakuti.tiffin.totp` with their own key | a different identity (no access to the real app's keys or data); `tiffin` refuses it where the user installed the real one before or an index names the real developer; host tools pin the identity |
| A malicious index | it can only point to packages; it vouches for a developer key, which must sign the package; a user's own pins win (`--force` to change) |
| A malicious app | its own identity and keys only, no system permissions; [Malicious app](/docs/concepts/malicious-app/) (42 attacks stopped) |
| Rollback to a vulnerable version | refused by the store and the CLI; RAM loads by other host programs are not |
| The developer key leaks | the thief can publish updates users accept; rotation isn't possible (identity = key). Keep it offline or in CI secrets only |
| A pairing key is lost | pair again (a hold on the device) and unpair the lost key from any paired computer |
| Someone takes the device and pairs their computer | they can install apps (a hold each) and remove them, not read other apps' keys or data; erasing and restoring need a hold too |
| A program on the computer abuses the device | it can load a newer version of an app already installed, asking for nothing new, until reboot (anything else needs a hold), and talk to apps; apps must treat frames as untrusted input, and ask for a touch for anything that uses a secret (codes, passkeys, decryptions, signatures). |

## Limits

- Up to 16 apps kept per device in 1244 KiB of store ([App store](/docs/internals/app-store/)); how many run at once
  depends on RAM (`tiffin list` says how much is left; five or six of Tiffin's apps).
- An update that asks for nothing new needs no touch: the paired computer's signature is the approval.
- Linux finds the device through hidraw (`tiffin doctor` prints the udev rule); macOS and Windows
  use hidapi (installed with the CLI; not yet tried on hardware).
