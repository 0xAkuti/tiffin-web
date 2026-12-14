---
title: Computer side
description: Declare commands, a screen and adapters in Cargo.toml, so that users can use your app with no host program.
sidebar:
  order: 10
---

Most apps need something on the computer: a way to add an account, show a code or ask for a signature.
Instead of writing and shipping a host program, declare it in `Cargo.toml`. `cargo tiffin build` checks
the declaration and puts it in the package's `host.json`, which your signature covers, and
`tiffin install` sets it up.

| You declare | Users get |
| --- | --- |
| **Commands** | `tiffin NAME COMMAND ...`, run by the CLI, and forms in the manager and TUI |
| **A screen** | A table with actions in the manager and TUI |
| **An adapter** | A standard integration built into the tools, such as the age plugin |
| **A page** | Your own HTML page in the manager. See [App pages](/docs/develop/app-pages/) |
| **A host tool** | A hint where to get a program of your own. Tools never run it |

The Dabao keeps each installed app's `host.json`, so another computer sets itself up from the Dabao.

## Name and description

```toml title="Cargo.toml"
[package.metadata.tiffin]
title = "Authenticator"            # 32 characters at most
about = "One-time login codes"      # 160 characters; default: the package description
developer = "Jane Doe"              # 48 characters; shown as yours until an index names your key
```

## Icon

Your app shows as a rounded square, its tin. Without an icon, the tin shows the title's first
letter. With one, it shows your drawing:

```toml title="Cargo.toml"
[package.metadata.tiffin]
icon = "icon.svg"    # next to Cargo.toml, 1 KiB at most
color = "#f59e0b"    # the tin's paint
```

```xml title="icon.svg"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <circle cx="32" cy="32" r="12" fill="#fff3c4"/>
  <circle cx="32" cy="32" r="21" fill="none" stroke="#fff3c4" stroke-width="5" stroke-dasharray="3 8"/>
</svg>
```

The drawing sits on the tin, so leave its background empty. `cargo tiffin build` refuses an icon
that breaks these rules:

- One `<svg>` with exactly `xmlns="http://www.w3.org/2000/svg"` and `viewBox="0 0 64 64"`.
- Only `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline` and `polygon`.
- Only shape, fill, stroke, opacity and `transform` attributes, with numbers, colours and plain
  words as values. No styles, links, `url(…)`, text, comments or `<?xml …?>`.

An SVG optimizer such as [SVGO](https://github.com/svg/svgo) gets most icons under 1 KiB. The icon is
part of what you sign, the Dabao keeps it with your app, and `cargo tiffin index` copies it to your
index so the catalog shows it before anyone installs the app.

## Commands

Each command says how its arguments are read, how they become a request, and how the answer is shown:

```toml title="Cargo.toml"
[package.metadata.tiffin.cli]
name = "totp"                                   # tiffin totp ...
about = "one-time login codes"

[package.metadata.tiffin.cli.errors]            # status byte → message
6 = "an account with this name exists"

[[package.metadata.tiffin.cli.commands]]
name = "add"
help = "add an account: a NAME and the base32 SECRET the site shows"
args = [
    { name = "name", type = "text", max = 32 },
    { name = "secret", type = "base32", min = 1, max = 64, secret = true },
    { name = "period", type = "int", option = true, default = 30, min = 1, max = 65535 },
]
request = [{ u8 = 1 }, { str8 = "name" }, { u16 = "period" }, { bytes = "secret" }]
done = "added {name}"

[[package.metadata.tiffin.cli.commands]]
name = "code"
label = "Show codes"
touch = true                                    # the CLI says "Touch PB1" and waits longer
request = [{ u8 = 4 }, { u64 = "@now" }]
reply = { each = [{ str8 = "name" }, { u32 = "code" }, { u8 = "digits" }, { u16 = "left" }],
          show = "{name:24} {code:0digits}  ({left}s)", empty = "no accounts" }
```

### Arguments

| Field | Meaning |
| --- | --- |
| `type` | `text` (UTF-8), `int`, `base32`, `hex` or `choice` |
| `min`, `max` | Bytes for text and binary types, values for `int` |
| `choices` | For `choice`: names to numbers, such as `{ sha1 = 1, sha256 = 2 }` |
| `option` | `true` makes it `--name VALUE` instead of positional |
| `default` | Fills in a missing argument |
| `secret` | `true` asks for a missing value without showing it |
| `many` | `true` takes the rest of the line, for the last `text` argument; only for `filter`, never sent |
| `filter` | With `many`, the values select reply records by this field |
| `label`, `placeholder` | Text for forms in the manager and TUI |

### Requests

A request is a list of fields, each `{ ENCODING = VALUE }`. The value is a constant, an argument's name,
or `"@now"` (Unix time).

| Encoding | Bytes |
| --- | --- |
| `u8`, `u16`, `u32`, `u64`, `i64` | Little-endian numbers |
| `str8`, `bytes8` | A length byte, then the bytes |
| `bytes` | The rest of the request; last only |

Requests are up to 2048 bytes.

### Replies

Your app answers a status byte, 0 for success or a key of `errors`, then data:

- `each = [...]` repeats a record until the data ends;
- `one = [...]` is one record, which may end with `text` or `bytes` for the rest of the reply;
- without `reply`, the CLI shows `done` with the arguments.

A number field can map values to words, such as `names = { 1 = "sha1" }`.

**Templates** in `show` and `done`: `{field}`, `{field:24}` for a width, `{field:>4}`, `{field:06}` for
zeros, and `{field:0digits}` for a width from another field. Nothing else.

### Rules

- Up to 32 commands, 16 arguments and 32 fields; names match `[a-z][a-z0-9-]`.
- A command can't be called `help`. Your CLI name can't be a `tiffin` command or another installed app's
  name; users then reach your app with `tiffin run APP_ID ...`.
- Every command goes to your app pinned by identity, and the CLI checks that the Dabao runs the version
  whose commands it has.

## A screen

An app that keeps a list of things can declare how the manager and TUI show it:

```toml title="Cargo.toml"
[package.metadata.tiffin.screen]
list = "list"                       # a command with `each` records and no required arguments
key = "name"                        # the field that names a row
columns = [
    { field = "name", label = "Account" },
    { field = "code", label = "Code", pad = "digits" },
    { field = "left", label = "", countdown = true },
]
refresh = { command = "code", label = "Show codes" }   # the main action; joins rows by key
add = "add"                                            # a form for this command
actions = [{ command = "remove", arg = "name", label = "Remove", confirm = "Remove {name}?" }]
empty = "No accounts yet."
```

## Adapters

An adapter is an integration the tools implement once, for any app that names it:

```toml title="Cargo.toml"
[package.metadata.tiffin]
adapter = "browser"
```

| Adapter | The computer needs | Used by |
| --- | --- | --- |
| `age-plugin` | `age` and `age-plugin-tiffin` | The age app |
| `browser` | Nothing | The Security key app |

`tiffin doctor` and the install say when something an adapter needs is missing.

## A host tool

When commands, a screen and a page aren't enough, point users to a program of your own:

```toml title="Cargo.toml"
[package.metadata.tiffin.host-tool]
name = "notes-cli"
install = "pipx install notes-cli"
url = "https://example.com/notes"
```

Tools show this and never run it. Your program talks to the app as described in
[Talk to the computer](/docs/develop/frames/).

## What's next

- See every field in the [Cargo.toml reference](/docs/reference/cargo-metadata/).
- Read the Authenticator's full declaration in
  [tiffin-apps](https://github.com/0xAkuti/tiffin-apps/blob/main/apps/totp/Cargo.toml).
