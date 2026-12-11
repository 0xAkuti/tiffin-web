---
title: Memory
description: Declare how much RAM your app may hold, and choose the right size.
sidebar:
  order: 9
---

A Dabao has 2 MiB of RAM. The system takes about 1.1 MiB, and the running apps share the rest. Each
app declares the RAM it may hold, and the kernel holds it to that limit, so one app can't push the
others out.

```toml title="Cargo.toml"
[package.metadata.tiffin]
ram = "128K"
```

## What `ram` covers

`ram` is what your app may hold **beyond its code and data**: its heap, its threads' stacks, and
anything it maps. It must be at least two pages (8 KiB). The Dabao adds the pages of your image that
need RAM on top:

- for a **kept** app, only its data, bss and a start page, because its code runs in place from the app
  store;
- for an app loaded with `--ram`, its whole image.

So code growing in a new release doesn't eat into your heap.

## What happens at the limit

- The Dabao starts your app only if its limit fits in the free RAM, after what the running apps may
  still take and a reserve for the system. Otherwise the install says "not enough memory".
- A page your app can't get ends it. `tiffin list` shows "ran out of RAM", and the Dabao restarts a
  kept app after 2, 10 and 60 seconds. After three failures in 10 minutes it stays stopped.
- A refused `MapMemory` returns `OutOfMemory` to your app.

## Choose a size

1. Run your app through its heaviest work.
2. Run `tiffin list`. The number in brackets is the most your app has held since it started, code and
   data included.
3. Subtract the code and data size that `cargo tiffin build` prints, and add a margin.

The main thread's stack can grow to 128 KiB, but only the pages it touches count.

## Give memory back

The SDK's allocator returns free heap to the Dabao once more than 64 KiB at the top of the heap is free.
After a big piece of work, give back what you can at once:

```rust
tiffin_app::HEAP.trim(0);
```

Free space below a block still in use can't go back, because the heap is one region. For a large,
short-lived job, run it in a thread of its own: its stack goes back when the thread ends.
