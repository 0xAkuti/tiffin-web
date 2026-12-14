---
title: Ethereum PQ
description: A post-quantum leanSPHINCS key for an Ethereum smart account, used from the browser or the CLI.
sidebar:
  order: 7.5
---

The Ethereum PQ app (`ethpq`) holds a **leanSPHINCS** key and signs with it after a touch. leanSPHINCS
is the hash-based signature scheme that the draft EIP-8141 names for Ethereum accounts. It uses
nothing but Keccak-256, so a quantum computer has nothing to break.

The key controls a **smart account**: a contract that checks leanSPHINCS signatures, such as
ethlabs-org/PQAI-Accounts' `SimpleSphincsAccount` (ERC-4337), on any EVM chain. The account has no
elliptic-curve key at all.

:::note
[PQ Account](/docs/apps/pq-account/) follows the Ethereum Foundation's ethereum/lean-sphincs, with
smaller signatures. It is the app to use for new accounts; Ethereum PQ stays for accounts made with it.
:::

:::caution[For test networks]
The scheme is a draft, the account contract is an example, and the Dabao has no screen to show what it
signs. Use test networks such as Sepolia.
:::

## Install

```sh
tiffin install ethpq
```

## Use it in the browser

Open **Apps**, then **Ethereum PQ**, in the [manager](/manage/). The page shows the account's address
and balance and its tokens, and sends ETH, tokens and contract calls.

- **With a wallet** such as MetaMask or Rabby, the wallet pays the gas: the Dabao signs the operation
  after a touch, the wallet submits it to the EntryPoint, and the account pays the wallet back. The page
  suggests Sepolia.
- **Without a wallet**, the page reads the chain through a public node. Balances, tokens and contract
  details work, but sending needs a wallet to pay the gas.
- **Add funds** shows the address as a QR code for a phone wallet.
- **Contract calls**: for a contract verified on Sourcify, the page lists its functions and takes their
  arguments. Calls are simulated before you touch, so a call that would fail is caught. In a batch,
  none happens if one fails.
- **Connected apps**: the page can connect to dapps through WalletConnect, and the Dabao signs what
  they ask.

The page is the only place that shows what you sign. Check it before you touch PB1.

## Use it from the command line

```sh
tiffin ethpq                  # the public key, 32 bytes
tiffin ethpq sign 0x<hash>    # tap PB1; a 7,740-byte signature
```

## Speed

A signature takes about 2 seconds, or 4 to 5 seconds when the app hasn't prepared. The Dabao signs with
its SHA-3 engine, three BIO cores and the CPU at once.

## Keys

The key comes from the app's own key, so it is the same at every start, and your recovery phrase
brings it back on another Dabao.
