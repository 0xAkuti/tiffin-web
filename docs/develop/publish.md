---
title: Publish an app
description: Release a signed package from GitHub, list it in an app index, and let anyone verify the build.
sidebar:
  order: 14
---

## Release from GitHub

`cargo tiffin new` adds a release workflow, `.github/workflows/release.yml`.

1. Add the repository secret `TIFFIN_DEVELOPER_KEY` with your developer key: the 64 hex digits of
   `~/.config/tiffin/developer.key`.
2. Commit `Cargo.lock`. The workflow builds with `--locked`.
3. Bump `version` in `Cargo.toml`, commit, and push a tag:

   ```sh
   git tag v0.2.0 && git push --tags
   ```

The workflow checks that the tag matches the version, builds, signs, and attaches `notes-0.2.0.tfn` to
a GitHub release. Users install it with:

```sh
tiffin install github:you/notes
```

and get updates with `tiffin update`. The Dabao keeps the app's keys across versions and refuses to go
back to an older one.

### App versions

The Dabao compares `app-version`, a number derived from `version`: `MAJOR × 1,000,000 + MINOR × 1,000 +
PATCH`. Set `app-version` yourself only if you need another scheme. It must go up with every release.

### Several apps in one repository

Give each app its own package with `[package.metadata.tiffin]`. `cargo tiffin build` builds them all,
or one with `-p NAME`. Use `NAME-vX.Y.Z` tags with `-p NAME`, and users pick an app with
`github:you/repo#NAME`.

## List it in an app index

An index lets users find your app by name with `tiffin search` and `tiffin install notes`, and in the
manager's catalog when they add your index. It is a JSON file anyone can host.

```sh
cargo tiffin index --source github:you/notes \
  --developer-name "Jane Doe" --developer-url https://github.com/you \
  target/tiffin/*.tfn
```

The entries include your developer key: an index vouches for who develops each app, and the tools
refuse a package signed by anyone else. Host the file where browsers can download it, such as GitHub
Pages or raw.githubusercontent.com, so the manager can read it too. See
[App indexes](/docs/reference/app-index/).

Browsers can't download GitHub release assets, so the manager installs packages from an index only
when each entry gives a `url` on a site that allows it.

## Verifiable builds

Builds remap source paths, so the same source, `Cargo.lock` and toolchain give the same code. Anyone
can check that a release was built from the source it claims:

```sh
git clone https://github.com/you/notes && cd notes && git checkout v0.2.0
cargo tiffin verify ~/Downloads/notes-0.2.0.tfn
```

## Before you publish

- Ask only for the permissions and wallet paths you need. Users see them.
- Give `title`, `about` and `developer`, so install screens read well.
- Test a kept install and a restart, not only `--ram`.
- If your app has a page, give `page-url` with `{ref}` and build with `--tag` or `--ref`.
