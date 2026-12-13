---
title: App manifest
description: The 464-byte developer-signed manifest every Tiffin app carries, field by field.
sidebar:
  order: 3
---

Every app carries a manifest that its developer signs. The Dabao reads it to give the app its identity,
permissions and RAM limit. `cargo tiffin build` writes it as `manifest.bin` in the package. The format is
implemented in the [`tiffin-manifest`](https://crates.io/crates/tiffin-manifest) crate, which the
firmware, `cargo-tiffin` and the tools all use.

## Layout

Format 3, 464 bytes, all integers little-endian:

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 4 | `format`: 3. Formats 1 and 2 are refused |
| 4 | 4 | `app_version`: must grow with every release |
| 8 | 2 | `permissions`: the bits below |
| 10 | 2 | `ram`: RAM beyond the app's code and data, in 4 KiB pages (2 to 65535) |
| 12 | 4 | `app_id_len` |
| 16 | 64 | `app_id`, zero-padded |
| 80 | 32 | `dev_pubkey`: the developer's Ed25519 public key |
| 112 | 64 | `code_hash`: SHA-512, below |
| 176 | 64 | `signature`: Ed25519 by `dev_pubkey` over the message below |
| 240 | 224 | Wallet paths: eight 28-byte slots |

## Signature

```text
message = "tiffin.app.v1\0" || format || app_version || permissions_and_ram || app_id_len
          || app_id (app_id_len bytes) || dev_pubkey || code_hash || wallet paths (224 bytes)
```

The Dabao verifies it with strict Ed25519 verification.

## Code hash

The code hash covers exactly what the Dabao maps for the app:

```text
code_hash = SHA-512("tiffin.code.v1\0" || u32le(entry_point) || u32le(n_sections)
                    || for each section: u32le(virt) || u32le(size_and_flags)
                    || section data)
```

## Permission bits

| Bit | Name | Grants |
| --- | --- | --- |
| 0 | `keys` | Keys, sealing and random bytes from the key service |
| 1 | `usb-frames` | Frames from the USB router |
| 2 | `user-presence` | Touch waits |
| 3 | `fido` | Signed `fido-hid` declaration, one installed provider |
| 4 | `storage` | App data records |
| 5 | `ledger-hid` | Signed wallet declaration, one installed provider. Selects device-wide wallet IDs |
| 6, 7 | | Unused; refused |
| 8 | `host-console` | System only: the serial console, keystrokes |
| 9 | `reset` | System only: restart the chip |
| 10 | `keystore-admin` | System only: raw key store operations |
| 11 | `io` | System only: the BIO cores and pins |

Apps installed at runtime can't hold bits 8 to 11. Only the signed firmware grants them.

## Wallet path slots

Each 28-byte slot is a curve byte (1 secp256k1, 2 Ed25519, 3 NIST P-256), a depth byte (2 to 6), two zero
bytes, then six `u32` indexes without the hardened bit, zero past the depth. Unused slots are zero and
come last. See [Wallet paths](/docs/develop/wallets/) for the rules.

## Identity

```text
identity = SHA-512("tiffin.id.v1\0" || dev_pubkey || u32le(app_id_len) || app_id)[0..32]
```

See [App identity](/docs/concepts/app-identity/).
