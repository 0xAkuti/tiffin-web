---
title: Cargo.toml metadata
description: Every key of [package.metadata.tiffin] that cargo tiffin build reads.
sidebar:
  order: 4
  label: Cargo.toml metadata
---

`cargo tiffin build` reads an app's settings from `[package.metadata.tiffin]` and its tables, checks
them, and writes the manifest and `host.json`. A package with this table must have exactly one binary.

## `[package.metadata.tiffin]`

| Key | Required | Description |
| --- | --- | --- |
| `id` | Yes | The app ID: reverse-DNS, 1 to 64 characters of `[a-z0-9.-]` |
| `title` | Yes | The name people see, up to 32 characters |
| `ram` | Yes | RAM beyond code and data, such as `"128K"` or `"1M"`; at least 8 KiB. See [Memory](/docs/develop/memory/) |
| `permissions` | No | A list of [permissions](/docs/develop/permissions/). Default: none |
| `about` | No | A line about the app, up to 160 characters. Default: the package `description` |
| `description` | No | The package metadata's description. Default: the package `description` |
| `developer` | No | Your name for people, up to 48 characters |
| `wallets` | No | Up to 8 [wallet paths](/docs/develop/wallets/), such as `["m/44'/60'", "ed25519:m/44'/501'"]` |
| `app-version` | No | The number the Dabao compares. Default: `MAJOR × 1000000 + MINOR × 1000 + PATCH` |
| `adapter` | No | `"age-plugin"` or `"browser"`. See [Computer side](/docs/develop/computer-side/#adapters) |
| `page` | No | An HTML file next to `Cargo.toml`. See [App pages](/docs/develop/app-pages/) |
| `page-url` | No | Where browsers download the page; `{ref}` and `{version}` are filled in |
| `icon` | No | An SVG file next to `Cargo.toml`, at most 1 KiB. See [Icon](/docs/develop/computer-side/#icon) |
| `color` | No | The icon's tin colour, `#rrggbb` |

The package's `version`, `description`, `homepage`, `repository` and `license` go into the package
metadata too.

## `[package.metadata.tiffin.cli]`

| Key | Description |
| --- | --- |
| `name` | The command name, `tiffin NAME ...`: up to 32 characters of `[a-z0-9-]`, starting with a letter |
| `about` | A line for `tiffin NAME help` |
| `[...cli.errors]` | Status byte to message, such as `6 = "already exists"` |
| `[[...cli.commands]]` | 1 to 32 tables, one per command, below |

### `[[package.metadata.tiffin.cli.commands]]`

| Key | Description |
| --- | --- |
| `name` | `[a-z][a-z0-9-]`, not `help` |
| `help`, `label` | Help text, and a label for buttons |
| `args` | Up to 16 arguments: `name`, `type`, `min`, `max`, `option`, `default`, `secret`, `many`, `filter`, `choices`, `label`, `placeholder` |
| `request` | 1 to 32 fields of the request, each `{ ENCODING = VALUE }` |
| `reply` | `each` or `one`, with `show` and `empty` |
| `done` | Shown after a command without `reply` |
| `touch` | `true` if the command asks for a touch |

See [Computer side](/docs/develop/computer-side/#commands) for the encodings and templates.

## `[package.metadata.tiffin.screen]`

| Key | Description |
| --- | --- |
| `list` | The command that lists rows |
| `key` | The field that names a row |
| `columns` | 1 to 8 columns: `field`, `label`, and optionally `countdown` |
| `refresh` | The main action: `{ command, label }` |
| `add` | A command whose arguments become a form |
| `actions` | Row actions: `command`, `arg`, `label`, `confirm` |
| `empty` | Text for an empty list |

## `[package.metadata.tiffin.host-tool]`

| Key | Description |
| --- | --- |
| `name` | The program's name |
| `install` | An install command to show; never run |
| `url` | Where to get it |

## Release profile

Keep the template's profile: it keeps images under the 256 KB limit.

```toml
[profile.release]
codegen-units = 1
lto = "fat"
opt-level = "s"
```
