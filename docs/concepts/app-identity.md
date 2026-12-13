---
title: App identity
description: How an app's identity is computed from its developer key and app ID, and how the Dabao checks it before the app runs.
sidebar:
  order: 3
---

The key service has to answer two questions for every request:

1. **Who sent this message?** The kernel writes the sender's PID into every message, and an app can't
   forge it.
2. **Which app is that PID?** A PID can't answer this. It says nothing about which code runs, and keys
   must outlive a boot.

So keys, data and permissions are bound to an **app identity**, and the PID only says which verified
identity sent a message.

## The identity

```text
identity = SHA-512("tiffin.id.v1\0" || developer_key || u32le(len(app_id)) || app_id)[0..32]
```

- `developer_key` is the developer's Ed25519 public key. Only the holder of the private key can sign a
  manifest under this identity.
- `app_id` is a reverse-DNS name of 1 to 64 characters from `[a-z0-9.-]`.

Updates signed by the same developer keep the identity, and with it the keys and data. The same app ID
under another developer key is a **different app**, with no access to the original's keys or data.
That's why install screens show the developer's key fingerprint next to the app ID.

Alternatives Tiffin rejected: the PID (a position, per boot), an unsigned app ID (whoever builds the
image could give any app any ID), and the code hash alone (every update would lose its keys).

## The manifest

Every app carries a 976-byte manifest, signed by its developer: the app ID, version, permissions, RAM,
developer key, wallet paths, USB declarations and the **code hash**, a SHA-512 over exactly what the Dabao maps for the
app. See the [manifest reference](/docs/reference/manifest/).

## How the Dabao checks it

When an app starts, at boot or at install, the key service:

1. hashes the app's code itself;
2. requires that hash to equal the manifest's code hash;
3. verifies the developer's signature over the manifest (Ed25519, strict);
4. refuses system permissions for a runtime app, and an identity that already runs;
5. registers the PID with the identity and its permissions.

Only then does the app run its first instruction. An app with a missing or bad manifest gets no
identity, and every key operation refuses it.

## Two signatures, two roles

| Signature | By | Means |
| --- | --- | --- |
| The firmware image | Whoever builds the firmware | This system may run on this Dabao, with these built-in apps |
| An app's manifest | The app's developer | This code is app `app_id` of this developer, so it gets that app's keys |
| A store change | A paired computer | The owner wants this app kept on the Dabao |

The owner decides what runs; only the developer can make code inherit an app's keys.

## On the computer

- The CLI and manager **pin** the developer of each app ID at first install, and refuse a package for
  that app ID from anyone else unless you force it.
- An app index names the developer of each app it lists, and a package signed by anyone else is refused.
- Host tools address apps as `APP_ID@IDENTITY`, so a lookalike never receives their requests.

## What's next

- [Key service](/docs/concepts/key-service/) shows how keys are derived from the identity.
