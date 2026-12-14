---
title: Mouse
description: Draw shapes with the Dabao's mouse in a paint app, or keep the computer awake, after a touch.
sidebar:
  order: 15
---

Mouse (`mouse`) gives the Dabao a mouse:

```sh
tiffin mouse draw circle          # touch PB1, then it draws with the left button held
tiffin mouse draw star 200        # 200 pixels from the centre
tiffin mouse awake 60             # keep the computer awake for an hour
tiffin mouse stop
```

Open a paint app and put the pointer where the shape should go before you touch. `awake` moves the
pointer one pixel and back every few seconds, so the computer doesn't sleep or lock.

In the [web app](/manage/), open **Mouse** (app version 1.1 or later) to pick a shape and size and
draw, or to keep the computer awake for a while, with the time left and **Stop**.

## Before you begin

- Firmware `2026.12.13.6` or later.
- Install with `tiffin install mouse`, hold PB1 to approve, then unplug the Dabao and plug it back
  in.

## How the pointer stays yours

The firmware lets an app move the pointer only within 10 seconds of a touch you gave it, and keeps
it going only while it doesn't pause. `awake` keeps going on its own until its time ends. To stop it
at once, touch PC1, run `tiffin lock` or `tiffin mouse stop`.
