---
title: Glossary
description: Terms used across the Tiffin docs.
sidebar:
  order: 20
---

**Adapter**
: A standard integration built into the tools, which an app names instead of declaring commands, such as
  `age-plugin` or `browser`.

**App ID**
: An app's reverse-DNS name, such as `io.github.0xakuti.tiffin.totp`. Together with the developer key,
  it makes the identity.

**App index**
: A JSON file listing apps by name, with the developer key of each. See [App indexes](/docs/reference/app-index/).

**App page**
: One HTML file an app brings, shown by the manager in a sandbox that reaches only that app.

**App store**
: The region of RRAM where the Dabao keeps installed apps, which start at every boot.

**BIO cores**
: Small I/O processors on the Baochip-1x. One runs the touch pads' sensor.

**Code hash**
: A SHA-512 over exactly what the Dabao maps for an app, signed in its manifest.

**Dabao**
: A development board built around the Baochip-1x chip.

**Developer key**
: The Ed25519 key that signs an app's manifest and package. It decides the app's identity.

**Developer mode**
: The state a Baochip-1x enters for good the first time it runs firmware signed with the public developer
  key. Its factory secrets are erased.

**Frame**
: One request or reply between a program on the computer and an app, carried by the USB router.

**Identity**
: A hash of an app's developer key and app ID. Keys, data and permissions follow it.

**Kept**
: Installed in the app store, so the app starts at every boot. The opposite of loaded until restart.

**Key service**
: The `keystore` process, PID 3, which holds the master secret and derives every app's keys.

**Manager**
: The web app at [/manage/](/manage/) that installs and uses apps over WebHID.

**Manifest**
: The 464-byte description of an app that its developer signs. See [App manifest](/docs/reference/manifest/).

**Master secret**
: The secret all of a Dabao's keys come from, made at setup from the recovery phrase.

**Paired computer**
: A computer or browser whose pairing key the Dabao accepts for changes, up to four.

**PB1, PC1**
: The touch pads. PB1 approves; PC1 refuses.

**Purpose**
: A label an app picks to keep separate keys apart, such as `age` or `backup`.

**Recovery phrase**
: The BIP39 words the master secret is made from.

**Record**
: Up to 432 bytes an app keeps on the Dabao, sealed for its identity.

**RRAM**
: The chip's non-volatile memory, which holds the firmware, the app store and app data.

**Sealing**
: Encrypting data so that only the same app on the same Dabao can decrypt it.

**Touch window**
: Five minutes after a 2-second hold, during which one app's requests need no touch.

**USB router**
: The part of the USB service that delivers frames to apps by verified identity.

**Wallet path**
: A branch of the recovery phrase, such as `m/44'/60'`, that an app's manifest names.

**Xous**
: The microkernel operating system the Dabao runs, which Tiffin extends.
