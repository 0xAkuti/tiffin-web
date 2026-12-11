---
title: Set up the SDK
description: Install cargo-tiffin and the Xous toolchain, and create your developer key.
sidebar:
  order: 2
---

## Install the tools

1. Install Rust with [rustup](https://rustup.rs).

2. Install `cargo-tiffin`:

   ```sh
   cargo install cargo-tiffin
   ```

3. Install the toolchain apps build with: Rust 1.98.1 and the Xous standard library, which
   `cargo tiffin` checks by SHA-256:

   ```sh
   cargo tiffin setup
   ```

4. Install the `tiffin` CLI, to put apps on a Dabao:

   ```sh
   uv tool install tiffin
   ```

## Create your developer key

```sh
cargo tiffin keygen
```

The key is written to `~/.config/tiffin/developer.key`. `cargo tiffin build` reads it from there, or
from the file `TIFFIN_DEVELOPER_KEY_FILE` names, or from the `TIFFIN_DEVELOPER_KEY` variable in CI.

:::danger[Back up your developer key]
Your apps' identities come from this key. If you lose it, you can't publish updates that keep your
users' keys and data. If someone copies it, they can publish updates as you. Keep a backup offline,
and give it only to your CI as a secret.
:::

## Build without installing Rust

The SDK has a Docker image with everything installed:

```sh
git clone https://github.com/0xAkuti/tiffin-sdk
docker build -t tiffin-sdk tiffin-sdk/docker/
docker run --rm -v "$PWD:/app" -v ~/.config/tiffin:/keys:ro \
  -e TIFFIN_DEVELOPER_KEY_FILE=/keys/developer.key tiffin-sdk cargo tiffin build
```

## What's next

- [Build your first app](/docs/develop/first-app/).
