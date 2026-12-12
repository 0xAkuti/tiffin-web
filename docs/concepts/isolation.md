---
title: Isolation
description: How Tiffin keeps apps apart on the Dabao, from the MMU to touches and memory limits.
sidebar:
  order: 2
---

Tiffin assumes that any app may be malicious, and that it has a valid signature of its own. The goal is
that such an app gets its own keys and records, and nothing else.

## The MMU

Each app is a Xous process with its own address space. The kernel maps a page into a process only if
nobody else owns it, so an app can't read another app's memory, the kernel's or a service's.

Stock Xous leaves several hardware blocks unclaimed on the Dabao, which an app could map to get around
the MMU. Tiffin's loader claims them for the system before any process runs:

- the key store and its controller;
- the crypto engine, its DMA, and the PL230 and MDMA DMA engines;
- the TRNG, COREUSER and unused USB pages;
- the app store and app data regions;
- the BIO cores' FIFOs, which drive the touch pads.

An app that maps any of these gets `in use`. BIO DMA windows can't be opened at all, and the kernel no
longer translates another process's addresses for an app.

## Processes

- **Boot PIDs are never reused.** A process started at boot keeps its PID, so a dead service's PID, and
  the trust tied to it, can't be taken over.
- **Only services create or end processes.** An app can't start code that no signature covers, or stop
  another app.
- **Pages can't be passed on.** An app can't lend or send pages it doesn't own, such as its code pages
  from the store.

## Identity and permissions

Privileges come from the app's verified manifest, never from its PID. The services ask the key service
which permissions a PID has, and refuse everything else. Runtime apps can't hold system permissions:
those come only with the signed firmware. See [App identity](/docs/concepts/app-identity/).

## Keys

An app never holds the master secret or another app's keys. The key service derives each key from the
master secret, the app's identity and a purpose, and keeps private keys to itself, answering only with
public keys, shared secrets and signatures. See [Key service](/docs/concepts/key-service/).

## Code that can't change

A kept app's code is mapped read-only from the app store by the key service, which hashed it. The app
can't write it, and the store never writes into an entry while an app runs from it. So the code an
identity was verified for never changes under the running app.

Apps loaded until restart run from RAM, read-write-execute. That is a known gap.

## Touches

The touch pads are the only approval. A BIO core reads both pads, and only the USB service talks to it.
No app can fake a touch, and one request waits at a time. Only the console of a
[bench build](/docs/contribute/build-firmware/#release-and-bench-builds) can, and release builds don't have
it. See
[Approve with a touch](/docs/use/touch/).

## Memory

Each app is held to the RAM its manifest declares, and the system keeps a reserve. An app that runs out
ends alone; before Tiffin, it could stop the whole board with a kernel panic. See
[Memory](/docs/develop/memory/).

## Tested

A malicious app tried 40 attacks against these rules on a real Dabao, and all were stopped. See
[Malicious app](/docs/concepts/malicious-app/).
