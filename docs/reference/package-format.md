---
title: Package format
description: The .tfn package format, its signatures, and host.json.
sidebar:
  order: 5
---

A Tiffin package, a `.tfn` file, is a zip with fixed timestamps and file order, so the same build gives
the same file.

## Files

| File | Content |
| --- | --- |
| `tiffin-package.json` | Metadata, below |
| `manifest.bin` | The developer-signed [manifest](/docs/reference/manifest/), 464 bytes |
| `app.img` | The runtime image, up to 256 KiB: `"TFNI"`, u32 entry, u32 n, n × (u32 virt, u32 size_and_flags), data |
| `app.elf` | The ELF, for firmware bundles |
| `host.json` | The app's computer side, below |
| `host.sig` | Ed25519 signature by the developer key over `host.json` |
| `package.sig` | Ed25519 signature by the developer key over the package |
| `page.html` | Optional: the app's [page](/docs/develop/app-pages/), up to 512 KiB |

## Signatures

```text
package.sig signs  "tiffin.package.v3\0" || SHA-512(tiffin-package.json) || SHA-512(manifest.bin)
                   || SHA-512(app.img) || SHA-512(app.elf) || SHA-512(host.json) || SHA-512(host.sig)
host.sig signs     "tiffin.host.v1\0" || identity (32) || app_version (u32le) || SHA-512(host.json)
```

`host.sig` is separate because the Dabao keeps `host.sig || host.json` with an installed app, without
the rest of the package. A computer that reads it from the Dabao checks it with the developer key and
identity in the store.

## `tiffin-package.json`

```json
{
  "format": 3,
  "name": "notes",
  "app_id": "com.example.notes",
  "version": "0.2.0",
  "app_version": 2000,
  "description": "Notes only this device can read",
  "homepage": "https://example.com/notes",
  "repository": "https://github.com/you/notes",
  "license": "Apache-2.0",
  "ram": 262144,
  "built_with": "cargo-tiffin 0.1.1"
}
```

`format` is 3; tools refuse any other, and a package without `package.sig`. `app_id`, `app_version` and
`ram` (bytes) must match the manifest. `name` is the program
name, `[A-Za-z0-9_-]`.

## `host.json`

```json
{
  "title": "Notes",
  "about": "Notes only this device can read",
  "developer": "Jane Doe",
  "cli": { "name": "notes", "commands": [] },
  "screen": { "list": "list", "key": "name", "columns": [] },
  "adapter": "browser",
  "host_tool": { "name": "notes-cli", "install": "pipx install notes-cli", "url": "https://example.com/notes" },
  "page": { "sha512": "<128 hex digits>", "bytes": 10177, "url": "https://raw.githubusercontent.com/you/notes/v0.2.0/page.html" }
}
```

| Field | Description |
| --- | --- |
| `title` | Required. The app's name for people, up to 32 characters |
| `about` | A line about the app, up to 160 characters |
| `developer` | The developer's name, up to 48 characters. Install screens show it as the developer's own claim until an [index](/docs/reference/app-index/) names the key |
| `cli`, `screen` | The app's commands and screen. See [Computer side](/docs/develop/computer-side/). Tools refuse a malformed one |
| `adapter` | A built-in integration: `age-plugin` or `browser` |
| `host_tool` | A program the app works with. Tools show `install` and never run it |
| `page` | `page.html`'s SHA-512 (lowercase hex) and length, and optionally a `url`: `https://` on a site browsers can download from, or `ipfs://CID[/path]`, up to 300 characters. A download that doesn't match the hash isn't shown |

The Dabao keeps up to 8 KiB of `host.sig` and `host.json`. `page.html` is UTF-8 HTML of at most 512 KiB.

## What an installer checks

In order:

1. The manifest's signature.
2. That `app.img`'s code hash is the manifest's.
3. That `app.elf` and `app.img` are the same program.
4. `package.sig`, so the metadata, ELF and computer side are the developer's too.
5. `host.sig`.
6. That the metadata's `app_id`, `app_version` and `ram` match the manifest.
7. `host.json`: title, commands and screen, and its size.
8. `page.html` against `page`, and that neither comes without the other.
9. That the app asks for no system permissions.

The Dabao checks the manifest and code hash again itself.

## GitHub releases

A release carries one `.tfn` asset per app, named `NAME-VERSION.tfn`. `github:OWNER/REPO` takes the
latest release, `@TAG` a given one, and `#NAME` one app of several.
