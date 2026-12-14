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

In the [web app](/manage/), open **Typer** (app version 1.1 or later): type or paste the text,
check the **Keyboard** layout, select **Type**, click where the text should go, then touch PB1
within 20 seconds. The page picks the layout from your browser's language: English (US), English
(UK) or German.

## Before you begin

- Firmware `2026.12.13.6` or later.
- Install with `tiffin install typer`. The install screen marks it sensitive, because it can type,
  and asks you to hold PB1. Then unplug the Dabao and plug it back in.

## How typing stays yours

The firmware lets an app type only within 10 seconds of a touch you gave it, and keeps it going
only while the typing doesn't pause. A program on the computer can ask Typer to type, but nothing is
typed until you touch PB1. To stop it, touch PC1 or run `tiffin lock`.

## Limits

- `tiffin typer type` types as a US keyboard: with another layout, such as German, symbols and
  some letters (y and z) come out differently, so it accepts only characters a US keyboard has. The
  web app's page types for English (US), English (UK) and German keyboards.
- Passwords use only letters and digits, so they type the same on any layout.
- Up to 256 characters at a time from the command line, 500 from the web app.
