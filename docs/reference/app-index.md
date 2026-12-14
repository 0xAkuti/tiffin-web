---
title: App indexes
description: The JSON format of an app index, which lets users find apps by name and vouches for their developers.
sidebar:
  order: 6
---

An app index is a JSON file at any https URL. Users add it with `tiffin index add URL`, or under **App
sources** in the manager. `cargo tiffin index` writes entries from built packages.

## Format 1

```json
{
  "format": 1,
  "name": "Example apps",
  "apps": [
    {
      "name": "notes",
      "app_id": "com.example.notes",
      "developer": "<64 hex digits: the developer's Ed25519 key>",
      "developer_name": "Example Inc.",
      "developer_url": "https://github.com/example",
      "title": "Notes",
      "description": "Notes only this device can read",
      "source": "github:you/notes",
      "package": "notes",
      "homepage": "https://example.com/notes",
      "url": "https://you.github.io/notes/notes-0.2.0.tfn"
    }
  ]
}
```

| Field | Required | Description |
| --- | --- | --- |
| `name` | Yes | The name users install by: `tiffin install notes` |
| `app_id` | Yes | The app ID |
| `developer` | Yes | The developer key that must sign the package |
| `source` | Yes | Where the CLI gets the package, such as `github:you/notes` |
| `package` | No | Which app of a release with several (`#package`) |
| `description`, `title`, `homepage` | No | Shown in search results and the catalog |
| `developer_name` | No | The name the index gives the key, up to 48 characters |
| `developer_url` | No | Where that name links, https, up to 200 characters |
| `url` | No | A direct link to the package, for browsers |
| `icon`, `color` | No | The app's [icon](/docs/develop/computer-side/#icon) and tin colour, for the catalog; `cargo tiffin index` copies them from the package |

## Trust

- An index vouches for **who develops each app**. The CLI and manager refuse a package for that app
  unless the named developer signed it.
- Only an index can give a developer link: a package can't vouch for itself.
- An icon never vouches for anything: the manager draws Tiffin's own icons only for apps Tiffin signed,
  and shows an app's own icon only if it follows the icon rules.
- If two indexes disagree about an app's developer, its name is ambiguous, and the user installs by
  source instead.
- A user's own pins win over an index: once a computer has installed an app, it expects the same
  developer.
- Indexes aren't signed. A compromised index can name the wrong developer for an app's first install on
  a computer.

## Indexes for the browser

Browsers can't download GitHub release assets, because those don't allow downloads from other sites. For
the manager, each entry needs a `url` on a site that does, such as GitHub Pages or
raw.githubusercontent.com, and the index itself must be served from one. Tiffin's own catalog is mirrored
next to the site at `/catalog/index.json` for this reason.
