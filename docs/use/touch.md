---
title: Approve with a touch
description: How the PB1 and PC1 touch pads approve and refuse requests, and how a hold unlocks an app for 5 minutes.
sidebar:
  order: 5
---

The Dabao has no screen. Two touch pads answer everything that needs you: **PB1 approves** and
**PC1 refuses**. They sit on opposite sides of the board. PB1 is pin 29 and PC1 is pin 12.
A short wire or a piece of foil on each makes them easier to touch.

To match the manager’s diagram, face the two buttons toward you and point the USB-C port to the
upper right. **PB1** is on the lower edge and **PC1** is opposite it on the upper edge. Touch the
pad on the board itself. You can also [practice on the simulated board](/#demo).

## Gestures

| Gesture | What it does |
| --- | --- |
| **Tap PB1** | Approves the one request that waits |
| **Hold PB1 for 2 seconds** | Approves the most important things: pairing a computer, installing an app, removing an app with wallets, erasing, restoring a backup. For an age decryption or an SSH signature, it also unlocks that app for 5 minutes |
| **Touch PC1** | Refuses the request that waits, at once. With nothing waiting, it locks every unlocked app. It never approves anything |

- A tap approves as soon as the touch registers, after about 120 ms. For requests that a hold can
  unlock, such as age and SSH, a tap approves when you let go.
- A finger already on PB1 when a request arrives approves nothing. Let go and touch again.
- Only one request waits at a time.
- The **PROG** button also approves one request, like a tap. It can't hold or unlock, because a press
  disconnects USB. Prefer PB1.

The manager and the CLI say what each touch is for, for example "Touch PB1 to show codes" or "Hold
PB1 for 2 seconds to pair".

## Unlock an app for 5 minutes

Decrypting a folder of age files, or signing the 30 commits of a rebase, would take 30 taps. Hold PB1
for 2 seconds on the first request instead: the app is **unlocked** for 5 minutes, and its next
requests need no touch.

```sh
age -d -i dabao.txt -o a.txt a.txt.age        # hold PB1: unlocked for 5 minutes
for f in *.age; do age -d -i dabao.txt -o "${f%.age}" "$f"; done   # no more touches
tiffin list                                   # the age app shows "unlocked, 4 min"
tiffin lock                                   # every app needs a touch again
```

An unlocked window:

- **belongs to one app.** Other apps still need a touch. The window ends when that app stops or
  restarts.
- **covers only what the app allows.** age allows it for decryptions and the SSH key app for
  signatures. The security key never does, because websites expect a touch for each sign-in.
- **ends** after 5 minutes, when you run `tiffin lock` or choose **Lock now** in the manager, when
  you touch PC1 while nothing waits, or when the Dabao restarts.
- **is decided on the Dabao.** A computer can close windows, but can't open one, make one longer, or
  open one for another app.

:::caution[What a window lets malware do]
While an app is unlocked, any program on the computer that can reach that app can use the window.
For those minutes, malware could decrypt more files for your age key or get SSH signatures. It still
can't get the keys, use another app, or keep the window open. To avoid this, tap instead of holding,
or lock when your batch is done.
:::

## Typing and the pointer

An app with a keyboard or a mouse, such as [Typer](/docs/apps/typer/) or [Mouse](/docs/apps/mouse/),
can only type or move the pointer right after you touch PB1, or while you've unlocked it. It may keep
going as long as it doesn't pause for more than 10 seconds. To stop it at once, touch PC1 or run
`tiffin lock`.

## Why a touch matters

The main threat a touch stops is a program on your computer using your keys behind your back. Every
app that uses a secret asks for a touch first: passkey sign-ins, authenticator codes, age
decryptions, SSH and Ethereum signatures, and showing a saved password. No app can fake a touch.

A touch says that someone is at the Dabao, not what they approved, because the Dabao has no screen to
show the request. Check what your computer says it is asking for before you touch.

## What's next

- [Back up your app data](/docs/use/backup/).
- See how touches are enforced in [Isolation](/docs/concepts/isolation/).
