---
title: PQ Account
description: A post-quantum Ethereum smart account with a key from ethereum/lean-sphincs, used from the browser or the CLI.
sidebar:
  order: 7
---

The PQ Account app (`leanpq`) holds a **leanSPHINCS** key, as the Ethereum Foundation's
[ethereum/lean-sphincs](https://github.com/ethereum/lean-sphincs) specifies it, and signs with it after a
touch. leanSPHINCS is a hash-based signature scheme: nothing but Keccak-256 and SHAKE256, so a quantum
computer has nothing to break.

The key controls a **smart account**: Tiffin's `TiffinPqAccount` (ERC-4337 and ERC-1271), which checks
signatures with lean-sphincs' own verifier contract, on any EVM chain. The account has no elliptic-curve
key at all.

It replaces [Ethereum PQ](/docs/apps/ethereum-pq/), which uses an earlier draft of the scheme. Its
signatures are smaller (6,772 bytes instead of 7,740), cheaper to check on chain and quicker to make.

:::caution[For test networks]
The scheme is under audit and may still change, the account contract is new, and the Dabao has no screen
to show what it signs. Use test networks such as Sepolia.
:::

## Install

```sh
tiffin install leanpq
```

The first time it starts, the app makes its key, which takes about 11 seconds.

## Use it in the browser

Open **Apps**, then **PQ Account**, in the [manager](/manage/). The page works like the
[Ethereum PQ](/docs/apps/ethereum-pq/#use-it-in-the-browser) one: it shows the account's address,
balance and tokens, and sends ETH, tokens and contract calls.

- **With a wallet** such as MetaMask or Rabby, the wallet pays the gas: the Dabao signs the operation
  after a touch, the wallet submits it, and the account pays the wallet back.
- **Without a wallet**, the page reads the chain through a public node; sending needs a wallet.
- **Set up**: on a chain that lacks the account's contracts, the page deploys them first, once per chain.
- **Connected apps**: the page connects to dapps through WalletConnect, and the Dabao signs what they ask.
- **Details** shows how many signatures the key has left.

The page is the only place that shows what you sign. Check it before you touch PB1.

## Use it from the command line

```sh
tiffin leanpq                  # the public key, 40 bytes
tiffin leanpq status           # the key and how many signatures it has left
tiffin leanpq sign 0x<hash>    # tap PB1; a 6,772-byte signature
```

## Speed

A signature takes about 1.9 seconds, with firmware 2026.12.15.1 or later.

## How many signatures

A key may sign 130,687 times. The Dabao counts every request, also those you refuse, and stops at the
limit. That is enough for many years of everyday use.

## Keys

The key comes from the app's own key, so it is the same at every start, and your recovery phrase
brings it back on another Dabao. The count of signatures is kept in the app's data, on the Dabao: a
Dabao that gets the key back from the phrase starts counting at zero, so use the key from one Dabao only.
