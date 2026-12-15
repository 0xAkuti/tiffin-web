---
title: PQ Account
description: leanSPHINCS as ethereum/lean-sphincs specifies it, a counted key and the account contract around its verifier.
sidebar:
  order: 7
---

The `leanpq` app (tiffin-apps `apps/leanpq`, `io.github.0xakuti.tiffin.leanpq`) holds a **leanSPHINCS**
key as [ethereum/lean-sphincs](https://github.com/ethereum/lean-sphincs) specifies it (commit b8baf1b) and
signs with it after a touch. The account is Tiffin's `TiffinPqAccount` (tiffin `contracts/leanpq`), which
checks signatures with lean-sphincs' own verifier contract. For test networks: the scheme is under audit
and may change, the account contract is unaudited, and there is no screen to show what is signed.

```sh
tiffin install leanpq
tiffin leanpq                   # the public key, 40 bytes
tiffin leanpq status            # the key, signatures used and allowed
tiffin leanpq sign 0x<hash>     # touch the Dabao; a 6,772-byte signature
```

It follows [Ethereum PQ](/docs/internals/apps/ethpq/), which signs with an earlier leanSPHINCS draft
(EthLib's, for ethlabs-org/PQAI-Accounts). Both stay installed side by side, each with its own key and
account; Ethereum PQ is to be retired once this one has been used for a while.

| | Ethereum PQ | PQ Account |
| --- | --- | --- |
| Scheme | EthLib's draft | ethereum/lean-sphincs b8baf1b |
| Public key, signature | 32 bytes, 7,740 | 40 bytes, 6,772 |
| Signatures a key may make | 2^30 | 130,687, counted on the Dabao |
| A signature on the board | 1.5-5 s | 1.7-2.0 s |
| Gas, send that makes the account, next (local chain) | 510,076, 339,130 | 449,613, 300,550 |

## The scheme

The standard profile: FORS with 17 trees of height 10, a hypertree of three layers (heights 5, 5 and 20
from the bottom), WOTS+C with 40 chains of length 16 and target sum 375, 20-byte hashes. Tweakable hashes
are Keccak-256 cut to 20 bytes, secrets are SHAKE256. Of the top tree's 2^20 leaves the key only ever uses
the first 2^10: a signature grinds its randomizer until the message lands there. That is what bounds a key to
130,687 signatures at 159 bits of security, and it makes keys quick to make.

The library is tiffin-apps `libs/tiffin-leanpq-core`, written for the Dabao from lean-sphincs' Lean
specification (`formal/Scheme/Spec.lean`). Its keys and signatures are the reference signer's byte for byte
(tested), and it accepts the verifier's test vectors.

## The account

`userOp.signature` and ERC-1271 signatures are `0x00 ||` the signature (6,773 bytes). The verifier takes a
40-byte message; the account signs a 32-byte hash as `hash || 0x00 * 8`.

- **ERC-4337** (EntryPoint v0.9): `validateUserOp` checks the signature of `userOpHash`. `execute` and
  `executeBatch` make the calls; in a batch the first that fails stops them all.
- **ERC-1271**: the key signs `replaySafeHash(hash)`, the hash as EIP-712 typed data in the account's domain
  (`TiffinPqAccount`, version 1, the chain and the account), so a signature for one account never works for
  another with the same key. Before the account exists the web app wraps it as ERC-6492.
- **Accounts** are EIP-1167 clones that `TiffinPqAccountFactory` makes at an address that commits to the
  key and a salt; the key is written once, in storage. The implementation can't be initialized.
- The verifier, the factory and the EntryPoint are deployed through the usual CREATE2 deployer with salt
  zero, so they have the same addresses on every chain (`tools/leanpq-contracts.json`).

Tested with Foundry against the verifier's own vectors (`forge test` in `contracts/leanpq`).

## In the browser

The web app's PQ Account page is the [Ethereum PQ page](/docs/internals/apps/ethpq/#in-the-browser) with
this app's key and contracts: a wallet pays the gas and the account pays it back; without a wallet it reads
through a public node; contract calls from Sourcify; tokens; WalletConnect, with sessions of its own. Its
Details show the signatures left. A new operation asks for about 400,000 gas to verify.

## The demo

```sh
tools/leanpq-demo                                   # a local chain (anvil); needs Foundry
LEANPQ_DEMO_KEY=0x… tools/leanpq-demo --rpc-url https://ethereum-sepolia-rpc.publicnode.com
tools/leanpq-demo --software ../lean-sphincs        # no Dabao: lean-sphincs' Python signer
```

As the Ethereum PQ demo: an account, two sends, and a signature with a bit changed, which the verifier
refuses. On the board (2026-12-14), on a local chain: 449,613 gas for the send that creates the account,
300,550 for the next.

## How fast

A signature is about 95,000 Keccak permutations, and making the key about 630,000. The app hands them to
the firmware's Keccak service (the SHA-3 engine, the BIO cores and the CPU together, as for
[Ethereum PQ](/docs/internals/apps/ethpq/#the-sha-3-engine)). The one-time keys' chains go up to four hashes at a time, and the FORS
leaves one at a time, as chains of 20-byte nodes (`tiffin_app::Keccak::run20`,
[opcode 2](/docs/reference/app-abi/#keccak), firmware 2026.12.15.1 on). The other hashes go 128 at a time
(`permute`). Older firmware hasn't opcode 2, and the app does those chains on the CPU, more slowly.

| | Board |
| --- | --- |
| Making the key, once | 11.2 s |
| A signature | 1.7-2.0 s |

Where a signature's time goes (tiffin-apps `apps/leanpq-bench`, a test app with a fixed key; 10 signatures,
2026-12-15, the other apps stopped):

| Phase | ms | Permutations |
| --- | --- | --- |
| FORS: 17 trees of 1,024 leaves | 795 | 34,799 |
| One-time keys of the two lower layers (64): chains | 661 | 38,400 |
| WOTS+C counters, three searches | 140 | 5,862 |
| FORS secrets, SHAKE256 on the CPU | 118 | 2,567 on the CPU |
| Top layer: the 4 leaves under the kept node, made again | 48 | 2,424 |
| The rest: randomizer search, public keys, Merkle trees | 75 | about 1,600 |
| **All** | **1,837** | |

The service takes 20.6 µs a permutation in batches of 128 and 16.4 in chains of four (the CPU alone: 40).
With its own work on each state, the app gets 22-23 µs and 17.2 µs.

### What was done, and what else would help

Measured with the benchmark app on the board, from 2,304 ms a signature:

| Change | Signature | Costs |
| --- | --- | --- |
| Batch states filled without clearing whole blocks (done) | -121 ms | nothing |
| Kept nodes at height 2 instead of 4 (done; at 3, 1 or 0: -118, -194, -199 ms) | -174 ms | app data 5 KB instead of 1.25 (10 and 20 KB at 1 and 0); as much RAM in the key |
| Chains of 20-byte nodes in the firmware (done) | -256 ms | firmware 2026.12.15.1; security-critical, reviewed line by line |
| Batches of 256 or 512 | none | 25 or 75 KB more RAM |
| FORS secrets through the service | at most -16 ms (17 sponges side by side: 87 ms, on the CPU 103) | a rewrite of FORS that streams 17 trees at once |
| A firmware op for one-hash jobs: one state, each job XORed into a window of its lanes (tried for tree nodes, counters, the randomizer) | about -20 ms (21 µs a hash, batches 20.5-22) | another firmware op to review; 12 KiB more app code |
| The firmware's Keccak service built for speed (opt-level 3, not "s") | not measured | doesn't fit: the service's crate grows by 63 KB, the image has 13 KB to spare |
| Prepared signatures, as Ethereum PQ's | slower | 1.6 KB of app data for each prepared top leaf, and a much longer randomizer search |

The one-hash op shows where the chain ops' gain comes from: a chain of four stays on one unit, with no round
trip and less of the app's work for each hash. One-hash jobs save only sending fewer lanes to the BIO cores.
The app's own hashing crates are already built at opt-level 3.

Prepared signatures can't pay off here: the profile already spends the search on landing among 2^10 of 2^20
top leaves, so landing on one of P prepared ones takes 2^20 / P tries at about 22 µs each. It breaks even at
about 45 prepared leaves (74 KB), more than all apps' data together.

The key keeps the top tree's 256 nodes at height 2 (5,120 bytes, public) in app data, not the 1,024 leaves:
app data is 64 KiB for all apps together. A signature makes the 4 leaves under its node again and checks them
against the kept node, and the kept nodes against the public key. The app uses up to 204 KiB of its 240.

## The count

The scheme's bound counts signing requests, also refused and repeated ones. So the app counts a request
before it asks for the touch, and refuses with "used up" at 130,687.

- The count is written to app data before the touch is asked for, so a restart never loses one and never
  forgets one.
- The count belongs to the Dabao, not to the key. Another Dabao restored from the same recovery words starts
  at zero, and so does one whose app data is restored from an older backup. The key should be used from one
  Dabao only.

## The key

- The seed is Keccak-256 of an X25519 agreement between the key service's `leanpq` key and a fixed point.
  It belongs to this app on this device, and the recovery words bring it back. The X25519 public key is
  never asked for.
- The kept nodes are checked against the public key, which is kept too, at every start; if they don't
  match, the key is made again.
- The app checks every signature before handing it out, and on a failure makes the key again. That catches a
  wrong result, not a targeted fault attack.
