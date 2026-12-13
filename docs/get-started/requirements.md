---
title: Requirements
description: The hardware, browsers, operating systems and software Tiffin needs.
sidebar:
  order: 3
---

## Hardware

- A **Dabao** board (Baochip-1x). Tiffin's firmware puts the chip into developer mode the first time
  it runs; see [Install Tiffin](/docs/use/install-firmware/).
- A **USB-C data cable**. Charge-only cables don't work.

The Dabao has no screen. You approve requests with two touch pads on the board: **PB1** approves and
**PC1** refuses. A short wire or a bit of foil on each pad makes them easier to touch.

## Browser

The [manager](/manage/) needs a Chromium-based browser on a computer:

| Browser | Manager | Install firmware | Encrypt for a Dabao |
| --- | --- | --- | --- |
| Chrome, Edge, Brave and other Chromium browsers (desktop) | Yes, over WebHID | Yes, over Web Serial | Yes |
| Firefox, Safari | No | No | Yes |
| Phones and tablets | No | No | Yes |

The security key app works in every major browser, because browsers talk to security keys
themselves. That needs no manager and no WebHID.

## Operating system

| System | Manager | `tiffin` CLI |
| --- | --- | --- |
| Linux | Yes, after you add a udev rule | Yes, after you add a udev rule |
| macOS | Yes | Yes, through hidapi |
| Windows | Yes | Yes, through hidapi |

:::note
The CLI on macOS and Windows hasn't been tried with a Dabao yet. Linux is the tested platform.
:::

### Linux: add the udev rule

By default Linux lets only root open HID and serial devices. Run this once so that the logged-in
user can use the Dabao, then unplug it and plug it back in:

```sh
printf '%s\n' \
  'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1d50", ATTRS{idProduct}=="6197", TAG+="uaccess"' \
  'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1209", ATTRS{idProduct}=="2702", ATTRS{product}=="Dabao", TAG+="uaccess"' \
  'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="2c97", ATTRS{idProduct}=="5011", ATTRS{product}=="Tiffin Dabao*", TAG+="uaccess"' \
  'SUBSYSTEM=="tty", ATTRS{idVendor}=="1d50", ATTRS{idProduct}=="6196", TAG+="uaccess", ENV{ID_MM_DEVICE_IGNORE}="1"' \
  | sudo tee /etc/udev/rules.d/70-dabao.rules && sudo udevadm control --reload && sudo udevadm trigger
```

The three lines cover Tiffin's USB interfaces (`1d50:6197`), wallet mode
(`2c97:5011`) and the Dabao's bootloader (`1d50:6196`), which the manager uses to install firmware.
`tiffin doctor --udev-rule` prints the same rule.

## Command line

The `tiffin` CLI needs Python 3.9 or later. Install it with [uv](https://docs.astral.sh/uv/):

```sh
uv tool install tiffin
```

This installs `tiffin` (the CLI and its full-screen interface) and `age-plugin-tiffin`. See the
[CLI quickstart](/docs/get-started/quickstart-cli/).

## Building apps

To build apps you need Rust through rustup, and `cargo-tiffin`. Or use the SDK's Docker image, which
has everything. See [Set up the SDK](/docs/develop/setup/).
