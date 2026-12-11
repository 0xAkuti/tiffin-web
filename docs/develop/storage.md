---
title: Storage
description: Keep small records on the Dabao, sealed so that only your app can read or change them.
sidebar:
  order: 7
---

Apps with the `storage` permission keep small **records** on the Dabao: up to 432 bytes each, under a
16-bit ID you choose. No other app can read or change them, and neither can anyone who reads the chip's
memory without the Dabao's master secret.

```rust
app.data_write(1, b"settings")?;        // all or nothing
let r = app.data_read(1)?;              // Option<Zeroizing<Vec<u8>>>
app.data_delete(1)?;
let ids = app.data_list()?;             // your record IDs, ascending
let left = app.data_room()?;            // how many more records you can add
```

## How records are kept

- The Dabao has 64 KiB of RRAM for app data: 128 slots of 512 bytes, shared by all apps.
- One app keeps at most **96 records**, so no app can take them all.
- Each record is sealed with AES-256-GCM-SIV under a key derived from your app's identity, with a fresh
  nonce on every write. The sealing also binds the record's owner, ID and version, so a record copied
  to another app, ID or place doesn't open.
- **A write is all or nothing.** The new version goes into a free slot and is read back before the old
  version is cleared. A power cut leaves the old version or the new one, never a mix.

## Errors

| `DataError` | Meaning |
| --- | --- |
| `NoPermission` | The manifest lacks `storage` |
| `BadInput` | A record over 432 bytes |
| `NotReady` | The Dabao isn't set up yet |
| `NotFound` | No such record (delete) |
| `Full` | The region is full, or your app has its 96 records |
| `WriteFailed` | The write failed; the old version is still there |

## Removal and backups

- Removing an app deletes its records after a touch, unless the user keeps them with `--keep-data`.
  Installing the same app again then brings them back.
- [Backups](/docs/use/backup/) include all records, sealed to the Dabao's master secret.
- Records aren't in the recovery phrase.

## Bigger data

For anything larger, [seal](/docs/develop/keys/#seal-secrets) it and let the computer keep the blob.

## Limits

- Which slots are used, by whom and when they change is visible to someone reading the chip. Only the
  contents are sealed.
- Someone who can write RRAM directly could put back an older version of a record.
