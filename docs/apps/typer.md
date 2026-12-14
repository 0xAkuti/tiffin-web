---
title: Typer
description: Type text or a new random password into the computer from the Dabao's keyboard, after a touch.
sidebar:
  order: 14
---

Typer (`typer`) gives the Dabao a keyboard. It types where your cursor is, and only after you touch
PB1:

```sh
tiffin typer type "Hello from the Dabao"   # touch PB1, then it types
tiffin typer password                      # a new 20-character password
tiffin typer password 32
```

`password` makes letters and digits from the Dabao's random number generator and types them. The
password isn't kept anywhere: let your browser or password manager save it.

## Before you begin

- Firmware `2026.12.13.6` or later.
- Install with `tiffin install typer`. The install screen marks it sensitive, because it can type,
  and asks you to hold PB1. Then unplug the Dabao and plug it back in.

## How typing stays yours

The firmware lets an app type only within 10 seconds of a touch you gave it, and keeps it going
only while the typing doesn't pause. A program on the computer can ask Typer to type, but nothing is
typed until you touch PB1. To stop it, touch PC1 or run `tiffin lock`.

## Limits

- It types as a US keyboard. With another layout, such as German, symbols and some letters (y
  and z) come out differently, so `type` accepts only characters a US keyboard has, and passwords
  use only letters and digits.
- Up to 256 characters at a time.
