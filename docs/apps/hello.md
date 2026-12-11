---
title: Hello
description: The SDK's example app, which shows a command, the app's identity and sealed storage.
sidebar:
  order: 11
---

The Hello app (`hello`) is the example app of the [Tiffin SDK](/docs/develop/overview/). It is the app
`cargo tiffin new` makes, published so that you can try it without building anything.

```sh
tiffin install hello
tiffin hello hello Ada         # the app answers with a greeting
tiffin hello identity          # this app's verified identity
tiffin hello seal              # asks for a secret; prints a blob only this app on this Dabao opens
tiffin hello unseal BLOB
```

Each command is declared in the app's `Cargo.toml` and run by the `tiffin` CLI, with no host program.
To build your own, follow [Build your first app](/docs/develop/first-app/).
