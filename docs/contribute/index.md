---
title: Repositories
description: Where Tiffin's code lives, and what each repository builds.
sidebar:
  order: 1
---

Tiffin is spread over five repositories, all Apache-2.0, under
[github.com/0xAkuti](https://github.com/0xAkuti). Check them out side by side: the tools find each other
by relative paths.

```sh
mkdir tiffin-src && cd tiffin-src
for r in tiffin tiffin-sdk tiffin-apps tiffin-web; do git clone https://github.com/0xAkuti/$r; done
git clone -b tiffin https://github.com/0xAkuti/xous-core
```

| Repository | What it holds | Builds |
| --- | --- | --- |
| [xous-core](https://github.com/0xAkuti/xous-core/tree/tiffin), branch `tiffin` | Xous with Tiffin's changes: the key service, the USB router, the app manager and store, the isolation fixes | The firmware |
| [tiffin](https://github.com/0xAkuti/tiffin) | The `tiffin` CLI and TUI, `age-plugin-tiffin`, the firmware build and release tools, the test bridge | The `tiffin` package on PyPI, firmware releases |
| [tiffin-sdk](https://github.com/0xAkuti/tiffin-sdk) | `cargo-tiffin`, the `tiffin-app` and `tiffin-manifest` crates | Crates on crates.io |
| [tiffin-apps](https://github.com/0xAkuti/tiffin-apps) | Tiffin's own apps and their index | Signed app releases |
| [tiffin-web](https://github.com/0xAkuti/tiffin-web) | This site: the landing page, the app pages, the docs and the manager | tiffin.akuti.xyz |

## Where a change goes

| To change | Edit |
| --- | --- |
| What the Dabao does: services, isolation, the router, the store | xous-core `tiffin` branch, then a [firmware release](/docs/contribute/firmware-releases/) |
| The app interface: calls, manifest, packages | tiffin-sdk; the firmware too if the ABI changes |
| An app | tiffin-apps, then tag a release |
| The CLI | tiffin |
| The manager, the site or the docs | tiffin-web |

Every change to a feature, a command, a manifest field or a manager screen updates the matching page of
these docs in the same pull request. See [Write the docs](/docs/contribute/docs/).

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) with a scope:
`feat(router): ...`, `fix(web): ...`, `docs(web): ...`. Keep the subject short and in the imperative, and
make one logical change per commit.
