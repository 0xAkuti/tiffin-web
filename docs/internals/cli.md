---
title: CLI internals
description: How the tiffin CLI and TUI are built, find the Dabao, and keep their state.
sidebar:
  order: 12
---

```sh
uv tool install tiffin              # tiffin (CLI and TUI), age-plugin-tiffin (PyPI)
tiffin doctor                       # finds the device and checks everything this computer needs
tiffin setup                        # the device's keys, once ([Setup and backup](/docs/internals/setup/))
tiffin pair                         # let this computer install and remove apps (hold PB1 2 s)
tiffin search [WORDS]               # apps in your indexes
tiffin info totp                    # show and check, without installing
tiffin install totp                 # on the device (starts at every boot), and its commands here
tiffin totp add github              # an app's own commands ([Computer side](/docs/develop/computer-side/))
tiffin list                         # what runs, with each app's RAM ([RAM limits](/docs/internals/ram/))
tiffin backup ~/dabao.tfb           # app data (passkeys, PIN, TOTP), sealed to this device
tiffin tui                          # all of this, full screen
```

A source is a `.tfn` file, an https URL, `github:OWNER/REPO[@TAG][#APP]` (a GitHub release's
`.tfn` asset), or an app name from an index. From this checkout, without installing:
`tools/tiffin …`, `tools/age-plugin-tiffin`.

## The TUI

`tiffin tui` (Textual) is Tiffin as an app, on the same core as the CLI:

| Tab | What |
| --- | --- |
| Apps | your apps by name, with a line about each (firmware apps are not shown). Selecting one opens its screen. A banner offers Set up while the Dabao has no keys |
| Get apps | search the indexes, Install from file… (a file browser for `.tfn`), an app's facts before Install or Until restart; App sources (indexes) folded away |
| Your Dabao | Setup (a new phrase shown once and checked back, your phrase, or none), Computers (Pair, Unpair), Backup (Back up…, Restore…, with a file browser), Check everything (the doctor), Erase (type ERASE) |

An app's screen comes from its `host.json`: an app that declares a `screen`
([Computer side](/docs/develop/computer-side/)) gets a table of its rows, its main action (for Authenticator, Show
codes with a countdown; Enter copies a code), a form to add a row, and actions on the selected
row with a confirmation. An app with commands only gets them as buttons with forms; one used
through an adapter (a browser, `age`) says how. The Security key app's screen (the app that declares the
security key) also has Passkeys: whether a PIN is set and how many tries are left, Set
PIN or Change PIN, Show passkeys (asks for the PIN once per session), and Remove with a
confirmation. A list command's choice options (Ethereum's path: Ledger Live or Standard) are
picked above the table. The Nostr app's screen shows its npub and runs the remote signer: Start
shows the bunker address and a log of requests, Connect an app answers a `nostrconnect://`
address; the signer keeps going on other screens until Stop. Details (version, memory, what it can do),
Update, Stop and Remove app are folded away.

The top line says whether the Dabao is connected and whether it is set up, and what is going
on. When the Dabao waits for a touch, a dialog says so ("Hold your finger on the Dabao" for a
hold) until the operation ends. Results and errors are short notifications. The view refreshes
by itself every 5 s while idle (30 s through the development bridge) and finds the Dabao again
after a replug. Device calls run one at a time in a worker; the core's questions become
dialogs. Keys: `r` refresh, `l` lock (end touch windows), `q` quit, `Esc` back. An unlocked app's line
says for how long.

## How it is built

`tools/tiffin_cli/`: one core for both front ends.

| Module | What |
| --- | --- |
| `ops.py` | every operation (`Tiffin`): snapshot, install, update, remove, stop, sync and learning apps from the device, app commands, setup, reset, backup, restore, pairing, indexes, doctor. Returns values, raises `TiffinError(msg, hint)`, never prints |
| `ui.py` | how the core asks: confirm, type a word, ask, choose, touch, progress, the recovery words |
| `state.py` | `TIFFIN_HOME` (below) |
| `cli.py` | argparse commands and the terminal UI |
| `tui/` | the Textual app (`app.py`), an app's screen (`appview.py`), dialogs and the file picker (`screens.py`), and the UI bridge from worker threads (`bridge.py`) |
| `appcli.py`, `package.py`, `sources.py`, `bip39.py` | declared commands, packages, sources and indexes, BIP39 |
| `passkeys.py` | the security key's passkeys and PIN: CTAP 2.1 credential management and client PIN with python-fido2, over the FIDO interface (or the bridge's `fido` verb) |
| `devpkg.py` | `tiffin dev package` |

`tools/tiffinlib.py` is the protocol: transports, frames, the app manager, store, setup and
backup calls.

## Finding the device

No configuration: on Linux the CLI looks for the hidraw node whose report descriptor is the
Tiffin frames interface (usage page 0xFF42); elsewhere it asks hidapi for `1d50:6197` with that
usage page. Linux gives hidraw nodes to root only by default; `tiffin doctor` prints the
one-line udev rule that lets the logged-in user use the device (`TAG+="uaccess"`).
`TIFFIN_TRANSPORT` overrides: `hid:/dev/hidrawN`, `usb:<hidapi path>`, or
`board:/path/to/tools/board` (the development bridge).

`tiffin passkeys` talks to the Security key app the way a browser does, over the Dabao's FIDO
interface: python-fido2 lists FIDO devices and the CLI takes the one with `1d50:6197` (the
same udev rule covers it); with `board:` it goes through the bridge's `fido` verb.

## Local state (`TIFFIN_HOME`, default `~/.local/share/tiffin`)

| File | What |
| --- | --- |
| `owner.key` | this computer's pairing key (mode 600). Losing it: pair again from this or another computer |
| `trust.json` | app id → developer key, from the first install |
| `installed.json` | app id → source, version, where, and the app's computer side (`host`: commands, adapter) |
| `config.json` | `indexes`: index URLs |
| `cache/` | downloaded packages and the last copy of each index |
| `nostr-signer.json` | the Nostr remote signer's channel key (not the Nostr key), its relays and the apps that connected (mode 600; [Nostr](/docs/internals/apps/nostr/)) |

## Tests

- `python3 -m unittest discover -s tests/cli` (36 tests) runs the CLI against a fake device with
  the app manager's and store's checks (`tests/cli/fake_tiffin.py`) and a local web server for
  GitHub releases and an index. Covered: install, update, downgrade, other developer, index
  pin, tampered and malformed packages, system permissions, pairing (and a refused touch),
  unpairing, store full, remove, declared RAM and stopped apps, declared commands, a second
  computer learning apps from the device (and refusing a tampered computer side), `tiffin
  sync`, adapters. Also device setup (import, prefixes, bad checksum, a generated phrase stored
  only once confirmed, reset, signatures, single-use sessions), app data backup and restore,
  and BIP39 test vectors.
- `TIFFIN_FIDO_SIM=…/examples/sim python3 -m unittest tests/cli/test_passkeys.py` (needs fido2;
  skipped without the simulator) runs `tiffin passkeys` against the FIDO app's CTAP stack on
  this computer: no app, no PIN, setting a PIN (too short, typed differently), listing (PIN
  asked once), a wrong PIN and the tries left, which passkey to remove, saying no, changing the
  PIN, and the CLI's output.
- `python3 -m unittest discover -s tests/tui` (needs textual) drives the TUI headless against
  the same fake: install from a file through the file picker, the preview and pairing; an
  app's screen (add a row through its form, remove it after a confirmation); setup with your
  phrase; Check everything; a second computer seeing an app installed elsewhere; and with
  `TIFFIN_FIDO_SIM`, the Security key screen (set a PIN, show passkeys, remove one).

## Limits

- Three kept apps per device; images up to 256 KB.
- hidapi (macOS, Windows) is untested on hardware.
- Anti-rollback for `--ram` is in the CLI only; another host program can load an old version
  until the next reboot.
- The TUI has no live view of an app's own output.
