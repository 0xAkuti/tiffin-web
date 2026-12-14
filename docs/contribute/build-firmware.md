---
title: Build the firmware
description: Build Tiffin's firmware from source in a pinned container, and install it on a Dabao.
sidebar:
  order: 2
---

The firmware is xous-core's `tiffin` branch, built for the Dabao. The build runs in a pinned Docker
image, so you need no Rust toolchain on your computer, and the same source gives the same image.

## Before you begin

- [Docker](https://docs.docker.com/get-docker/).
- The `tiffin` and `xous-core` repositories side by side. See [Repositories](/docs/contribute/).
- For installing: the `tiffin` CLI and a Dabao. See [Requirements](/docs/get-started/requirements/).

## Release and bench builds

There are two kinds of build:

- **Release**: what users install. It has no serial port and no console. A paired computer reads its
  recent log with `tiffin doctor --log`.
- **Bench**: for a development board. It adds the console on a USB serial port, with logs and the
  `press` command, which acts as a touch of the Dabao. Anyone who can open that port can approve any
  request: a passkey, an install, pairing, erasing the Dabao. A build is a bench build exactly when it
  includes `dabao-console`.

:::danger
Never use a bench build with real keys. A computer paired while the Dabao ran a bench build stays paired
after you install a release, so erase the Dabao (`tiffin reset`) before you use it for real.
:::

The CLI and the manager say when a Dabao runs a bench build, and `tools/firmware-release` refuses to
bundle one.

## Build

1. In the `tiffin` repository, build the firmware. For a release:

   ```sh
   tools/xous-build dabao --no-timestamp --kernel-feature debug-proc
   ```

   For a bench build, add `dabao-console`:

   ```sh
   tools/xous-build dabao dabao-console --no-timestamp --kernel-feature debug-proc
   ```

   Both profiles build their USB interfaces from the installed apps' declarations. A bench build
   has room for one app interface, as its console takes two endpoints; a release build for three.
   Installs are checked against a release build's room, so a bench build takes the same apps and
   leaves the interfaces that don't fit off.
   Install [Ethereum](/docs/apps/ethereum/) and reconnect to test Ledger support. The console
   follows the apps' interfaces; on a bridge host install the current `bridge/99-dabao.rules`,
   which finds it under every device ID the Dabao may have.

   The first run builds the image `tiffin-xous-build` from `docker/xous-build.Dockerfile`, which takes a
   while. Cargo's downloads are cached in the Docker volume `tiffin-xous-cargo-home`.

2. Find the images in `../xous-core/target/riscv32imac-unknown-xous-elf/release/`: `loader.uf2`,
   `xous.uf2` and `apps.uf2`.

3. Bundle them into one file:

   ```sh
   tools/firmware-release --replace
   ```

   This writes `dist/firmware/tiffin-dabao-VERSION.uf2` and checks every block. It reads the version,
   build and profile from the firmware itself, and refuses a bench build. To install a bench build, join
   the three files yourself: `cat loader.uf2 xous.uf2 apps.uf2 > bench.uf2`.

`tools/xous-build` passes its arguments to xous-core's `cargo xtask`. `XOUS_CORE` overrides where
xous-core is, and `JOBS` the number of parallel jobs (default 4).

## Install it

Install your build as you would a release, with `--from`:

```sh
tiffin firmware update --from dist/firmware/tiffin-dabao-2026.12.10.1.uf2
```

Or put `dist/firmware/` next to a local build of the site; see [Build the site](/docs/contribute/website/).

:::caution
A Dabao that runs your build trusts it the way it trusts a release: your firmware can read every key on
the Dabao. Install builds you made yourself, from source you have read.
:::

## Pins and patches

The exact pins (xous-core base commit, Rust version, builder image digest, Xous sysroot) and the list of
Tiffin's commits on top of xous-core are in
[`docs/BUILD.md`](https://github.com/0xAkuti/tiffin/blob/main/docs/BUILD.md) in the `tiffin` repository.
Update the pins together.

## Test with the malicious app

The isolation tests are apps too. Build their ELFs with a bench build, then package and load them:

```sh
tools/xous-build dabao dabao-console tiffin-probe tiffin-evil --no-timestamp --kernel-feature debug-proc
tiffin dev package tiffin-evil && tiffin install tiffin-evil.tfn --ram
```

The second build stops after the ELFs, because they don't fit in the firmware's app area. That is all
`tiffin dev package` needs. See [A malicious app](/docs/concepts/malicious-app/).

## Firmware version

The firmware's version is `FIRMWARE_VERSION` in `services/usb-bao1x/src/manager.rs`: `YYYY.MM.DD.N`.
Bump `N` for every change in what the firmware does, even on the same day. The CLI and the manager decide
what a Dabao can do from this version. The firmware also carries it as `tiffin-firmware VERSION BUILD
PROFILE` (`FIRMWARE_ID`), which `tools/firmware-release` reads. See [Firmware releases](/docs/contribute/firmware-releases/).
