---
title: Troubleshooting
description: Fixes for common problems connecting to a Dabao, installing apps and approving requests.
sidebar:
  order: 8
---

Start with `tiffin doctor`. It checks what this computer and the Dabao need, and prints a fix for each
problem it finds.

## The Dabao doesn't show up

**The browser's list is empty, or `tiffin doctor` finds no Dabao.**

- Use a data cable. Charge-only USB-C cables don't carry data.
- Give the Dabao a few seconds to start after you plug it in.
- The Dabao shows up as a Tiffin device only while it runs Tiffin. In its bootloader it shows up as a
  serial port named **Dabao bootloader**. To leave the bootloader, choose **Start Tiffin** in the
  manager, run `tiffin firmware boot`, or press **PROG**.
- On Linux, add the [udev rule](/docs/get-started/requirements/#linux-add-the-udev-rule), then
  unplug and plug in the Dabao.

**"Another app or tab is using the Dabao."** Only one program can talk to the Dabao's Tiffin
interface at a time. Close other tabs with the manager, and stop `tiffin` commands, the TUI or
`tiffin ssh-agent` that may hold it.

**"This browser doesn't support USB devices."** Use Chrome or Edge on a computer. Firefox, Safari and
phone browsers have no WebHID. They can still [encrypt for a Dabao](/docs/apps/age/#share-a-link).

## Installing apps

**"Not enough memory on the Dabao."** The running apps leave too little RAM for this one. Stop an app you don't
need with `tiffin stop` or **Stop until restart**, then try again. `tiffin list` shows each app's RAM.

**"No room on the Dabao for this app."** The Dabao keeps up to 16 apps in 1244 KiB. Remove an app you don't use.

**"Another developer than before" or "the developer doesn't match the index".** This computer installed the app from
a different developer before, or an index names someone else for it. This protects you from an
impostor. Install from the source you trust. `tiffin install --force` accepts the new developer, only
if you know why the developer changed.

**"A newer version is installed."** The Dabao refuses to go back to an older version of an app,
because an old version gets the same keys and might leak them.

**"Needs newer firmware" or "Update the firmware to …".** The feature needs a firmware version the Dabao doesn't run yet.
[Update Tiffin](/docs/use/install-firmware/#update-tiffin).

## Touches

**A touch does nothing.**

- Lift your finger and touch again. A finger already on PB1 when a request arrives approves nothing.
- Touch the pad itself, PB1 on the right header. A short wire or a piece of foil on the pad helps.
- Pairing, erasing and restoring need a **2-second hold**, not a tap.

**A request fails after a PROG press.** PROG disconnects USB while it is pressed, so the reply is often
lost. The CLI sends the request again. Use PB1 instead.

**Approvals stopped needing a touch.** An app is unlocked after a 2-second hold. Run `tiffin lock`,
choose **Lock now**, or touch PC1 while nothing waits. See [Approve with a touch](/docs/use/touch/).

## Apps

**An app shows as stopped, "ran out of RAM" or "crashed".** The Dabao restarts kept apps after a crash,
up to three times in 10 minutes. Start it again with `tiffin start` or **Start**. If it keeps running
out of RAM, report it to the app's developer.

**`ambiguous`.** Two apps on the Dabao claim the same app ID under different developer keys. Tools
that pin the app's identity aren't affected. Remove the app you don't trust.

**Apps still show old data after a restore or erase.** Unplug the Dabao and plug it back in.

## Get help

Open an issue on [GitHub](https://github.com/0xAkuti/tiffin/issues) with the output of
`tiffin doctor --json`, the firmware version from `tiffin firmware`, and the Dabao's recent log from
`tiffin doctor --log` (read it first: it names your apps).
