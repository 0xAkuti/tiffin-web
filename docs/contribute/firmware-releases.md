---
title: Firmware releases
description: How a firmware build becomes a release that the manager and tiffin firmware update install.
sidebar:
  order: 3
---

A firmware release is a GitHub release on `0xAkuti/tiffin`, tagged `firmware-VERSION`. The site mirrors
the newest one, and the manager and `tiffin firmware update` install from that mirror.

## Version numbers

Versions are `YYYY.MM.DD.N`: the date and that day's build number, starting at 1. They compare part by
part, so `2026.12.13.20` comes after `2026.12.10.9`.

- Bump `N` for every build that behaves differently, even on the same day.
- Gate features in the CLI and the manager on the version that brought them.
- The firmware doesn't compile with a version of another form.

## Make a release

1. Set `FIRMWARE_VERSION` in xous-core's `services/usb-bao1x/src/manager.rs`, and commit.

2. Build one release image without `dabao-console` and bundle it.

   ```sh
   tools/xous-build dabao --no-timestamp --kernel-feature debug-proc
   tools/firmware-release default
   ```

   Each run adds its file to `dist/firmware/index.json`. `firmware-release` takes the version from the
   firmware, checks the build, and refuses a bench build. It also refuses a version already listed with
   other bytes. Use `--replace` only for a build nobody has installed yet.

3. Verify the [four layouts](/docs/concepts/usb-router/#usb-interfaces) on a test Dabao.
   Check the router after each reboot and confirm release has no serial console. See [Build the firmware](/docs/contribute/build-firmware/#install-it).

4. Make an `index.json` that lists only the new version’s image, and publish the release:

   ```sh
   mkdir -p release
   jq '{format, releases: [.releases[] | select(.version == "2026.12.13.2")]}' \
     dist/firmware/index.json > release/index.json
   gh release create firmware-2026.12.13.2 --repo 0xAkuti/tiffin \
     --title "Firmware 2026.12.13.2" \
     dist/firmware/tiffin-dabao-2026.12.13.2.uf2 \
     release/index.json
   ```

5. Run the site's `pages` workflow, or wait for its next scheduled run, at most six hours. It mirrors the
   newest `firmware-*` release to [/firmware/](/firmware/index.json).

## The list

`index.json` is format 1:

```json
{
  "format": 1,
  "releases": [
    {
      "version": "2026.12.13.2",
      "build": "default",
      "file": "tiffin-dabao-2026.12.13.2.uf2",
      "size": 1474560,
      "sha256": "<64 hex digits>"
    }
  ]
}
```

New images keep `build` set to `default`. The separate `ledger` build exists only in earlier
lists. Both upgrade to the same image from 2026.12.13.2. The manager and the CLI check a file's size and SHA-256 against the list,
then every UF2 block, before they write anything.

## What a release contains

One UF2 file with the loader, the kernel and services, and the built-in apps. Apps in the app store, their
data, the keys and the paired computers are outside the firmware area, and survive an update.
