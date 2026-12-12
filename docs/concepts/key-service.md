---
title: Key service
description: How the Dabao's master secret is made and kept, and how each app's keys are derived from it.
sidebar:
  order: 4
---

The key service is the Xous `keystore` process, PID 3, extended by Tiffin. It keeps the Dabao's master
secret and is the only process that uses it.

## The master secret

[Setup](/docs/use/set-up/) makes the master secret from a BIP39 recovery phrase:

```text
seed   = BIP39 seed of the phrase (PBKDF2, no passphrase)
master = HKDF-SHA256(ikm = seed, salt = "tiffin.master.v2")
```

The key service keeps the seed and the master in key slots reserved for it, which every other caller is
refused, the console included. It never keeps the words. The master isn't derived from the chip's
`ROOT_SEED`, which is a known constant on developer-mode boards.

## Per-app keys

```text
key = HKDF-SHA256(ikm  = master,
                  salt = "tiffin.keys.v1\0" || developer_mode,
                  info = identity || len(kind) || len(purpose) || kind || purpose)
```

- `identity` is the app's [identity](/docs/concepts/app-identity/).
- `kind` is the key type, such as `x25519`, so a key never doubles as another type.
- `purpose` is a label the app picks, so one app can hold separate keys.
- `developer_mode` makes developer-mode keys differ from production keys on the same chip.

## What apps can ask for

| Operation | Answer |
| --- | --- |
| X25519 public key | The public key for a purpose |
| X25519 agreement | The shared secret with a peer key, never the private key |
| P-256 public key and signature | For a purpose and a 32-byte input; the private key stays inside |
| Seal and unseal | Up to 256 bytes, AES-256-GCM-SIV, for this identity and purpose only |
| Random | 32 bytes from the TRNG |
| Wallet keys | Public keys, ECDSA and BIP340 signatures and ECDH at a path the manifest names, never the private key |
| App data | Records sealed for this identity |

Every operation needs a verified identity and the matching permission. Before setup, they answer
`NotReady`.

## Wallet paths

For wallet paths, the key service derives from the seed itself, along hardened BIP32 or SLIP-10 steps.
Tiffin's own master comes from the seed through HKDF, not a BIP32 path, so no wallet path reaches it.
See [Wallet paths](/docs/develop/wallets/).

## What protects the master secret

The chip's key slots have hardware access control, but on the Dabao it can't be set from firmware after
boot. So the master secret is protected by the MMU, which gives the key slot region to the key service
alone, and by the DMA lockdown. A hardware-enforced rule needs a bootloader step in production.
