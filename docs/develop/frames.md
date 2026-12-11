---
title: Talk to the computer
description: Answer requests from programs on the computer, and write host programs that reach your app.
sidebar:
  order: 12
---

Programs on the computer reach your app through the Dabao's **USB router**, by app ID. Each exchange is
one request and one answer, up to 2048 bytes each way. Your app needs the `usb-frames` permission.

## In the app

The simplest form answers every request with a handler:

```rust
fn main() -> ! {
    let app = tiffin_app::init();
    app.serve(|app, request| {
        // return the answer; serve zeroes the request and answer after use
        vec![0]
    })
}
```

To keep state between requests, or to answer from another thread, use `listen` and `reply`:

```rust
loop {
    let req = app.listen()?;            // blocks until a request arrives
    let answer = handle(&req.payload);
    app.reply(req, &answer)?;
}
```

Design your protocol as an **op byte** and a **status byte**: requests are `op || data`, and answers
are `status || data`, with 0 for success. Declared [commands](/docs/develop/computer-side/) assume this
form.

:::caution[Requests are untrusted]
Any program that can open the Dabao's Tiffin interface can send your app requests. The router
authenticates your app to the computer, not the computer to your app. Check every input, and ask for
[a touch](/docs/develop/touch/) before you use a secret.
:::

## From the computer

### Python

`tiffinlib` comes with the `tiffin` CLI and finds the Dabao:

```python
import tiffinlib

dev = tiffinlib.Transport()
answer = dev.request("com.example.notes", b"\x01" + b"buy milk")
```

### Pin your app by identity

Address the app as `APP_ID@IDENTITY_PREFIX`, with 4 to 64 hex digits of its identity. The router then
delivers only to that app, even if another app with the same app ID is installed under a different
developer key. Without a pin, two such apps make the router answer `ambiguous`.

```python
answer = dev.request("com.example.notes@dfe39693", b"\x01")
```

Get the identity from your app (the template's `identity` command does this) or from the router's app
list.

### Other languages

Open the HID interface with usage page `0xFF42` on the Dabao (`1d50:6197`), and send frames as 64-byte
reports. See the [frame protocol](/docs/reference/frames/). Only one program can hold the interface at
a time.

### In the browser

Use an [app page](/docs/develop/app-pages/), which the manager connects to your app.

## Router errors

| Error | Meaning |
| --- | --- |
| `noapp` | No verified app with that app ID, identity and `usb-frames` |
| `ambiguous` | More than one app matches; pin the identity |
| `busy` | The app already has 4 requests queued |
| `app` | The app answered with an error, or ended while the request waited |
| `toolarge` | The request is over 2048 bytes |
| `badframe` | The frame was malformed or failed its CRC |
| `notready` | The router has no app list from the key service yet; try again |
