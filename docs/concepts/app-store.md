---
title: App store
description: How the Dabao keeps installed apps across reboots, runs their code in place, and loads apps without reflashing.
sidebar:
  order: 6
---

Tiffin installs apps while the Dabao runs. An app can be **loaded** into RAM until the next restart, or
**kept** in the app store, which starts it at every boot.

## Loading at runtime

The app manager, inside the USB service, receives the app's image and creates a process for it with its
RAM limit. The key service registers the identity before the process's first instruction. Any program
that can open the Tiffin interface can load a validly signed app this way, until the next restart.

Upstream Xous could load an app only once per boot on the Precursor, because processes couldn't be
destroyed. Tiffin's kernel frees a terminated process's address space and lets services end processes,
so apps can be stopped, unloaded and loaded again.

## The store

The store is 1244 KiB of the chip's RRAM, in two ranges, reserved for the key service by the loader.
Flashing firmware doesn't touch it. It holds up to 16 entries, each one a header, the app's image and its
computer side (`host.json` with the developer's signature, up to 8 KiB).

Changes need a **paired computer**. To keep an app:

1. The computer asks for a single-use challenge and signs the store change with its pairing key.
2. The app manager streams the image to the key service, which writes it chunk by chunk while hashing
   it. Nothing of the app is held whole in RAM.
3. At commit, the key service requires the pairing signature, the developer's manifest over the code
   hash, no system permissions, and a version no older than a stored one. Only then does it write the
   header that makes the entry valid.

The header and directory entry are written last, so a power cut never leaves half an entry. A new entry
takes the smallest free run of pages that fits, so entries never move.

## Running in place

A kept app's code runs straight from the store. The image is laid out so that each read-only section
sits a whole number of pages from its address. At start, the key service maps those pages from RRAM into
the app, read-only and executable where they hold code, and only data and bss take RAM. So a kept app's
code costs no RAM, and the app can't change it.

While an app runs from an entry, the key service pins the entry's pages: removing or replacing the app
clears the directory entry, but nothing is written into pinned pages until the app ends.

## At boot

A few seconds after the USB service starts, the app manager starts each stored app, with the same checks
as an install. An entry that fails is skipped and listed as stopped with the reason. An app that found too
little RAM while everything started is tried again 10 seconds later.

## Limits

- 16 entries and 1244 KiB; an entry doesn't span the two ranges.
- A new app needs a hold of PB1, and so does an update that asks for more permissions or wallet paths,
  or removing an app with wallet paths. An update that asks for nothing new needs no touch.
- Apps loaded into RAM, not kept, are mapped read-write-execute.
- An older signed version can be loaded into RAM until restart; only the store refuses rollback.
