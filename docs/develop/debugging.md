---
title: Test and debug
description: Try an app without keeping it, send raw requests, read logs and check memory.
sidebar:
  order: 13
---

## Try without keeping

Load a build until the next restart. This needs no pairing, and the next load of a newer version
replaces it:

```sh
cargo tiffin build && tiffin install target/tiffin/notes-0.1.0.tfn --ram
```

## Send raw requests

```sh
tiffin dev send com.example.notes 01       # one request, as hex; prints the answer
```

## Read logs

`log::info!` and the other `log` macros write to the Dabao's log. A paired computer reads its last 8 KiB
on any build:

```sh
tiffin doctor --log
```

A [bench build](/docs/contribute/build-firmware/#release-and-bench-builds) of the firmware also shows the
log live on its console, a USB serial port next to the Tiffin interface. Open it with any serial terminal:

```sh
picocom /dev/ttyACM0
```

Use a bench build only on a Dabao you keep for development: its console can approve anything.

`tiffin_app::init()` logs your app's verified identity at start, which tells you the manifest checked
out.

## Check status and memory

```sh
tiffin list         # state, RAM now, the most held (in brackets), the limit; why apps ended
tiffin usage        # RAM and storage of the whole Dabao
```

An app that ended shows why: it exited, crashed, ran out of RAM, or was unloaded.

## Inspect a package

```sh
cargo tiffin info target/tiffin/notes-0.1.0.tfn    # its facts and checks
tiffin info target/tiffin/notes-0.1.0.tfn          # what users see before installing
```

## Test logic on the computer

Keep protocol and logic in a library crate without Xous calls, and test it with `cargo test` on the
computer. Tiffin's own apps do this: `tiffin-otp`, `tiffin-ctap` and `tiffin-fair` in
[tiffin-apps](https://github.com/0xAkuti/tiffin-apps) have host tests, and the security key's CTAP
stack runs as a simulator on the computer.
