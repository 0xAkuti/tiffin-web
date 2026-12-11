---
title: Smart wallets with a passkey
description: Use the Dabao's passkeys as the owner of an Ethereum smart wallet.
sidebar:
  order: 4
---

Some Ethereum wallets are smart contracts whose owner is a **passkey**, not a recovery phrase. The
contract checks the passkey's P-256 signature itself. Chains with the P-256 precompile (RIP-7212), such
as Base, make that cheap. The [Security key](/docs/apps/security-key/) app makes ordinary P-256
passkeys, so it can own such a wallet without any Ethereum app. Examples are Coinbase Smart Wallet and
wallets built on Safe's or ZeroDev's passkey modules.

:::note[Not tried yet]
This follows from the standards (WebAuthn, ES256) but hasn't been tried with a Dabao.
:::

## Steps

1. Set the security key's PIN: `tiffin passkeys pin`, or the app's page in the manager. Passkey
   wallets make discoverable credentials, which need a PIN.
2. Create the wallet. When the browser asks where to save the passkey, choose **a security key**, not
   this device or a phone. Then tap PB1.
3. For each transaction, enter the PIN when asked and tap PB1.

## Keep in mind

- **The passkey is the wallet.** Without it, and without the wallet's own recovery options, the funds
  are out of reach. Add a second owner or a recovery method if the wallet offers one.
- **If you lose the Dabao**, your recovery phrase and a [backup](/docs/use/backup/) bring the passkey
  back on another Dabao. Test that before you trust the wallet with money.
- **No screen.** Your touch approves what the website and browser show you.
- **For your recovery phrase's own accounts**, use the [Ethereum](/docs/apps/ethereum/) app with a
  wallet that supports a Ledger.
