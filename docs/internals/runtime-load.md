---
title: Loading apps at runtime
description: How the app manager starts and ends app processes without reflashing.
sidebar:
  order: 3
---

```sh
tiffin install tiffin-evil.tfn --ram   # start an app now; gone after a reboot
tiffin list                            # WHERE: firmware, kept, ram
tiffin stop io.github.0xakuti.tiffin.evil
tiffin install tiffin-evil.tfn         # keep it: it starts at every boot ([App store](/docs/internals/app-store/))
tiffin start io.github.0xakuti.tiffin.evil   # a kept app that was stopped: from the store
```

Upstream Xous starts apps only from the firmware image. The app manager in Tiffin's USB service
starts and ends app processes while the Dabao runs.

## What upstream Xous has

`apps/app-loader` (Precursor) loads apps at runtime:

1. A privileged process calls `CreateProcess` with a small "spawn" stub, a flat binary run
   at `0x2050_1000` (`apps/app-loader/spawn`).
2. It lends the new process the app's ELF.
3. The stub maps each `PT_LOAD` segment at its linked address, copies it, frees its server
   and jumps to the entry point. The stub process *becomes* the app.

Its README: "you can only load apps once each time the device runs since process destruction
has not been implemented in Xous yet".

## How it works

| Piece | Where | What it does |
| --- | --- | --- |
| App manager | usb-bao1x `manager.rs`, router target `-` | Receives the image in chunks (ops begin/chunk/commit/unload), hashes it, starts the process, registers its identity, starts it; unloads |
| Runtime image | `tiffin-sign-app image`, `.tfn` `app.img` | The boot loader's form of the app: `"TFNI"`, entry point, section table, section data. Its code hash is exactly the one the developer's manifest signs |
| Identity | keystore `TiffinRegisterApp` / `TiffinUnregisterApp` (8199/8200, services only) | Verifies the manifest's signature against the hash the manager computed; refuses boot PIDs, system permissions and an identity already running |
| Kill | kernel `PlatformSpecific(KillProcess = 0x100, pid)` | Services only; never a boot PID or the caller. Same cleanup as a process exiting by itself |
| Host | `tiffin install --ram` / `tiffin stop`, `tiffinlib.load_app` | Checks and confirms like `tiffin install`, uploads, verifies the identity the device reports |

**Starting a process without a race.** `CreateProcess` copies one block into the new process
and starts it at once. The manager lays the sections out in that block itself (copied sections
back to back in the data, NOCOPY sections zero, as the boot loader does) and appends a
9-instruction trampoline as the entry point. The trampoline waits on the server the kernel gives
every new process. The manager then registers the identity for the new PID and only then sends
"go"; the trampoline jumps to the app's entry. A reused PID therefore never runs one instruction
of new code under the previous app's identity. If registration fails, the waiting process is
killed.

**PID reuse.** Only the manager creates app processes, and it registers each new PID before the
code runs, replacing any stale entry. The keystore marks runtime PIDs in `TiffinPermissionsOf`
(arg3) and `TiffinListApps`, and `AppPermissions` doesn't cache them. The router reloads its app
table after every load and unload, and `forget(pid)` hands back a frame listen the app was
blocked in before it is killed.

**What a runtime app can't do:** get `host-console`, `reset`, `keystore-admin` or `io` (the keystore
and the manager both refuse; only the signed bundle grants them), or run beside another copy of
itself.

## Limits

- **Runtime apps are mapped read-write-execute in one block,** so their code isn't
  write-protected (bundle apps get per-section permissions). A loader stub inside the new
  process that maps each section with its own flags would fix it.
- **No approval for RAM loads.** Any program that can open the frames interface can load apps until
  the next restart; they get only their own keys and no system permissions. Keeping an app in the
  [App store](/docs/internals/app-store/) needs a paired computer's signature.
- **Names:** xous-names keeps a dead app's registered names; Tiffin apps use the router instead.
- Images up to 256 KB; the laid-out span up to 512 KB.
- **RAM.** The Dabao's 2 MiB hold the services (~1.1 MiB) and three or four apps.
  Images loaded into RAM are uploaded into pages of their own, given back before the app
  runs; kept apps go straight into the store as they are uploaded ([App store](/docs/internals/app-store/)). Apps declare the RAM they need in their manifest, and the kernel holds them to it.
  The manager starts an app only if its RAM, plus what the running apps may still take, fits.
  An app that runs out ends alone, and the manager reports and restarts it: [RAM limits](/docs/internals/ram/).
