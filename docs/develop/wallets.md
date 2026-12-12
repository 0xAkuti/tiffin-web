---
title: Wallet paths
description: Use accounts from the user's recovery phrase that other wallets also make, at paths the manifest names.
sidebar:
  order: 6
---

An app can use branches of the user's recovery phrase, so that its accounts are the ones other wallets
make from the same words. The manifest names the branches, you sign them with the rest, and the user
sees them before installing. The keys stay in the key service: your app gets public keys, signatures
and shared secrets, at a path the manifest names or below one.

```toml title="Cargo.toml"
[package.metadata.tiffin]
permissions = ["keys", "usb-frames", "user-presence"]
wallets = ["m/84'/0'/0'"]
```

## Path rules

- A curve prefix, then `m/` and 2 to 6 steps. Never shorter: `m/44'` would give every coin's keys.
- **Every step hardened.** Anyone with a non-hardened child's private key and its parent's extended
  public key can compute the parent's private key. Below the path, steps may be hardened or not.
- Up to 8 paths, none equal to or below another on the same curve.
- **One app per path.** The Dabao won't install or start an app whose path is the same as, above or
  below another app's on the same curve. Other versions of the same app (same developer key and app
  ID) share it. An update that adds a path needs a hold of PB1, like a new install.
- Any purpose and coin. The firmware has no list of coins, so an app for a chain Tiffin doesn't know
  needs no firmware change.

| Prefix | Derivation | Chains |
| --- | --- | --- |
| none, or `secp256k1:` | BIP32 | Bitcoin, Ethereum and every EVM chain, Cosmos, Tron, XRP, Nostr |
| `ed25519:` | SLIP-10 | Solana, Aptos, Sui, Stellar, NEAR, TON, Tezos tz1, Hedera |
| `nist256p1:` | SLIP-10 | NEO, Flow, Tezos tz3 |

The key service uses secp256k1 keys so far. A manifest may name ed25519 and P-256 paths, but the key
service doesn't sign with them yet. Cardano (BIP32-Ed25519) and Polkadot (sr25519) aren't supported.

## Use the keys

```rust
use tiffin_app::{h, Curve};

let path = [h(84), h(0), h(0), 0, 0];                      // m/84'/0'/0'/0/0
let public = app.wallet_public(Curve::Secp256k1, &path)?;  // key (65 bytes), chain code
app.wait_for_press(30_000)?;                               // the owner approves first
let (rs, recovery_id) = app.wallet_sign(Curve::Secp256k1, &path, &hash)?;
```

| Call | Answer |
| --- | --- |
| `wallet_public(curve, &path)` | The public key, SEC1 uncompressed, and the chain code |
| `wallet_sign(curve, &path, &hash)` | ECDSA of a 32-byte hash: r ‖ s (low s, RFC 6979) and the recovery id |
| `wallet_sign_schnorr(curve, &path, &msg, &aux)` | A BIP340 signature of a 32-byte message |
| `wallet_ecdh(curve, &path, &peer)` | The x coordinate of the shared point, for schemes such as NIP-44 |

The path must start with one the manifest names, on the same curve, with those steps hardened (`h`),
at most 10 steps in all. Otherwise the key service answers `KeyError::NoPermission`. The key service
signs whatever your app asks, so ask the owner for a touch before you sign.

## What users see

Install screens name each path from a list of SLIP-44 coins and known purposes, never from text your
app supplies: `Bitcoin accounts (SegWit)`, `Ethereum account 1`, `Solana accounts`, `Nostr identity`.
A path the list doesn't know shows as `Keys at <path>`. All wallet paths are marked as sensitive.

Ask for the narrowest path you need: one account (`m/84'/0'/0'`) rather than all of them.

## Tiffin's own keys stay apart

Tiffin's master secret is derived from the phrase's seed with HKDF, not along any BIP32 path, so no
wallet path reaches another app's keys. Wallet keys never enter your app's memory, so a bug in it can't
leak them.

## What's next

- See how the [Ethereum](/docs/apps/ethereum/) and [Nostr](/docs/apps/nostr/) apps use `m/44'/60'` and
  `m/44'/1237'`.
