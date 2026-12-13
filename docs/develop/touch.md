---
title: Ask for a touch
description: Wait for the user to approve with PB1, and when to let a hold unlock your app for 5 minutes.
sidebar:
  order: 8
---

Ask for a touch before your app uses a secret on behalf of the computer: a code, a signature, a
decryption, a password. A program on the computer can send requests, but it can't touch the Dabao.
Touch waits need the `user-presence` permission.

## Wait for a touch

```rust
use tiffin_app::HidError;

match app.wait_for_press(20_000) {            // up to 30 s
    Ok(()) => { /* approved: go ahead */ }
    Err(HidError::Refused) => { /* the user touched PC1: say it was refused */ }
    Err(HidError::Timeout) => { /* nobody touched in time */ }
    Err(HidError::Busy) => { /* another app is waiting for a touch */ }
    Err(_) => { /* no permission, or the service didn't answer */ }
}
```

- **One request waits at a time** on the whole Dabao. Answer `Busy` so the computer can say so.
- **Tell the computer why it failed.** "Refused on the Dabao" and "no touch" are different answers;
  give them different status bytes.
- **A PROG press disconnects USB** while held, so your reply after it is usually lost. The computer
  repeats the request, and the next wait within 10 seconds returns at once. With PB1, USB stays up.

## Keyboard and mouse

The firmware itself makes keyboard and mouse reports wait for the user. A report that presses a key
or button, or moves the pointer or wheel, goes to the computer only:

- within **10 seconds** of a touch your app waited for and got, or
- within 10 seconds of your last such report, or
- while your app is [unlocked](#let-a-hold-unlock-your-app).

Otherwise `usb_send` returns `HidError::NeedsTouch` and nothing is sent. A report of all zeros, which
releases everything, always goes. So ask for the touch first, then send without long pauses:

```rust
app.wait_for_press(20_000)?;                  // the user starts it
for r in &reports {
    loop {
        match app.usb_send(0, r) {
            Err(HidError::Busy) => std::thread::sleep(Duration::from_millis(5)),
            other => { other?; break }
        }
    }
}
```

`tiffin lock`, **Lock now** in the manager and any touch of PC1 end it at once: the next report gets
`NeedsTouch`. Media keys don't need a touch. Without `user-presence`, a keyboard or mouse app can only
release keys.

## Let a hold unlock your app

For work the user starts in batches, such as decrypting a folder or signing a run of commits, let a
2-second hold open a **5-minute window** in which your waits are answered at once:

```rust
use tiffin_app::Approval;

match app.wait_for_touch_or_window(30_000)? {
    Approval::Touch => { /* a tap: this request only */ }
    Approval::Opened { ms_left } => { /* a hold: approved, and the window is open */ }
    Approval::Window { ms_left } => { /* no touch: the window was already open */ }
}
```

Return how the request was approved, and the time left, in your answer, so the computer can tell the
user that the app is unlocked.

:::caution[Choose carefully]
While the window is open, **any** program on the computer that reaches your app gets answers without a
touch. Use windows only where that is acceptable. Never use one for sign-ins: the Security key app
asks for a touch every time.
:::

The window belongs to your running app. It ends after 5 minutes, when the user locks the Dabao, or
when your app stops.

## Say what the touch is for

The Dabao has no screen. Make the computer say what the touch approves. With declared commands, set
`touch = true` and the CLI says "Touch PB1". With an [app page](/docs/develop/app-pages/), pass a short
line: `tiffin.request(bytes, { touch: "Show GitHub" })`.
