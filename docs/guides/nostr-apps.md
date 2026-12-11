---
title: Nostr apps
description: Log in to Nostr apps with the key on your Dabao, through a remote signer.
sidebar:
  order: 3
---

The [Nostr](/docs/apps/nostr/) app keeps your Nostr key on the Dabao. Nostr apps reach it through a
**remote signer** (NIP-46, also called a bunker or Nostr Connect). You run the signer in the manager or
with `tiffin nostr signer`, and the app sends it what to sign through relays.

:::note[Tested]
The key, signing, NIP-44 both ways, and the signer through a public relay with a scripted client.
Real Nostr apps speak the same NIP-46, but haven't been tried yet.
:::

## 1. Install the Nostr app

In the manager, open **Get apps**, then **Nostr**, then **Get**. Or run `tiffin install nostr`.

## 2. Start the signer

- **Manager**: open **Apps**, then **Nostr**, and choose **Start**. Keep the tab open. The signer keeps
  running while you use other pages, and starts again the next time you open the manager.
- **Command line**: run `tiffin nostr signer`. It runs until you press Ctrl-C.

The signer shows a `bunker://` address.

## 3. Log in to the Nostr app

In the Nostr app, choose the login that uses a remote signer: "bunker", "Nostr Connect" or "remote
signer". Then do one of these:

- **Paste the `bunker://` address.** The app connects and asks for your public key. Each address works
  for one app; the signer shows a new one for the next.
- **Answer the app's `nostrconnect://` address.** If the app shows one, or a QR code, paste it into
  the manager's **Or paste a nostrconnect:// link** box, or run
  `tiffin nostr signer --connect 'nostrconnect://…'`.

## 4. Touch to sign

Each post, like, follow, relay login and direct message waits for a touch of PB1. The manager says what
it's for, such as "Sign a reaction".

- **For a burst of requests**, hold PB1 for 2 seconds. That approves the next 5 minutes.
- **To refuse**, touch PC1.
- **To lock again**, touch PC1 while nothing waits, or run `tiffin lock`.

## Good to know

- **The signer runs on your computer.** A Nostr app on your phone can use it too, while the computer's
  signer runs.
- **Remove an app's access** in the manager under **Connected apps**, with **Forget**. **Relays**, then
  **New address**, disconnects every app.
- **Old-style NIP-04 DMs aren't supported.** NIP-17 messages (NIP-44) work up to about 1.8 KB.
