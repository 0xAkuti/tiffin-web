// SPDX-License-Identifier: Apache-2.0
// ERC-20 tokens for the ethpq page: what a token is (symbol, decimals), the account's balance of it, amounts
// in the token's units, transfers to send, and what a call to a token does, to show it.

import { keccak_256 } from "@noble/hashes/sha3.js";
import { calldata } from "./abi";
import { fromUtf8, hex, utf8 } from "./bytes";
import { checksum, type Call, type Chain } from "./ethpq";

export interface Token {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
}

/** Tokens looked for on each chain without being imported: shown when the account holds some. */
export const KNOWN: Record<number, string[]> = {
  11155111: [
    "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238", // USDC (Circle)
    "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14", // WETH (Uniswap's)
    "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // UNI
  ],
};

const word = (b: Uint8Array, i = 0) => b.subarray(i * 32, i * 32 + 32);
const uint = (b: Uint8Array) => (b.length ? BigInt("0x" + (hex(b) || "0")) : 0n);

/** A string a token answers: ABI-encoded, or a bytes32 (some old tokens). */
function text(r: Uint8Array): string {
  if (r.length === 32) return fromUtf8(r.subarray(0, r.indexOf(0) < 0 ? 32 : r.indexOf(0)));
  if (r.length < 64) throw new Error("not a string");
  const at = Number(uint(word(r)));
  const len = Number(uint(r.subarray(at, at + 32)));
  if (at + 32 + len > r.length) throw new Error("not a string");
  return fromUtf8(r.subarray(at + 32, at + 32 + len));
}

/** What the token at `address` is; throws if it isn't an ERC-20 token. */
export async function readToken(chain: Chain, address: string): Promise<Token> {
  if (!(await chain.code(address))) throw new Error("No contract at this address");
  const ask = (sig: string) => chain.call(address, calldata(sig, []));
  const [d, s, n] = await Promise.all([ask("decimals()"), ask("symbol()").catch(() => null), ask("name()").catch(() => null)]);
  if (d.length !== 32 || uint(d) > 36n) throw new Error("Not a token");
  const symbol = s ? text(s).trim() : "";
  if (!symbol) throw new Error("Not a token");
  // the balance check is the last test of a token
  await chain.call(address, calldata("balanceOf(address)", [address]));
  return {
    address: checksum(address),
    symbol: symbol.slice(0, 12),
    name: (n ? text(n).trim() : "") || symbol,
    decimals: Number(uint(d)),
  };
}

export async function balanceOf(chain: Chain, token: string, owner: string): Promise<bigint> {
  return uint(word(await chain.call(token, calldata("balanceOf(address)", [owner]))));
}

// --- amounts ---

/** The smallest units of a decimal amount such as "1.5", for a token of `decimals`. */
export function parseUnits(s: string, decimals: number): bigint {
  const m = /^\s*(\d*)(?:\.(\d*))?\s*$/.exec(s.replace(/[,_\s]/g, ""));
  if (!m || (!m[1] && !m[2])) throw new Error("Enter an amount, such as 1.5");
  if ((m[2]?.length ?? 0) > decimals) throw new Error(decimals ? `At most ${decimals} decimals` : "Enter a whole number");
  const unit = 10n ** BigInt(decimals);
  return BigInt(m[1] || "0") * unit + BigInt((m[2] ?? "").padEnd(decimals, "0") || "0");
}

/** An amount of smallest units in decimals, with at most `digits` of them (rounded down). */
export function formatUnits(n: bigint, decimals: number, digits = 6): string {
  const unit = 10n ** BigInt(decimals);
  const whole = n / unit;
  const keep = Math.min(digits, decimals);
  const frac = keep ? ((n % unit) / 10n ** BigInt(decimals - keep)).toString().padStart(keep, "0").replace(/0+$/, "") : "";
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${w}.${frac}` : w;
}

/** The whole amount, for an input (no grouping, every decimal). */
export const plainUnits = (n: bigint, decimals: number) => formatUnits(n, decimals, decimals).replace(/,/g, "");

// --- calls ---

export const transfer = (token: string, to: string, amount: bigint): Call => ({
  to: token,
  value: 0n,
  data: calldata("transfer(address,uint256)", [to, amount]),
});

const sel = (sig: string) => hex(keccak_256(utf8(sig)).subarray(0, 4));
const TRANSFER = sel("transfer(address,uint256)");
const APPROVE = sel("approve(address,uint256)");
const TRANSFER_FROM = sel("transferFrom(address,address,uint256)");
/** At least this much allowed counts as no limit. */
export const UNLIMITED = 1n << 255n;

/** What a call to a token does, if it is a transfer or an approval. */
export type TokenCall =
  | { kind: "transfer"; to: string; amount: bigint }
  | { kind: "approve"; spender: string; amount: bigint }
  | { kind: "transferFrom"; from: string; to: string; amount: bigint };

export function tokenCall(data: Uint8Array): TokenCall | null {
  const s = hex(data.subarray(0, 4));
  const a = data.subarray(4);
  const addr = (i: number) => checksum(hex(word(a, i).subarray(12)));
  if ((s === TRANSFER || s === APPROVE) && a.length === 64) {
    return s === TRANSFER ? { kind: "transfer", to: addr(0), amount: uint(word(a, 1)) } : { kind: "approve", spender: addr(0), amount: uint(word(a, 1)) };
  }
  if (s === TRANSFER_FROM && a.length === 96)
    return {
      kind: "transferFrom",
      from: addr(0),
      to: addr(1),
      amount: uint(word(a, 2)),
    };
  return null;
}

// --- tokens a transaction moved ---

const TOPIC_TRANSFER = "0x" + hex(keccak_256(utf8("Transfer(address,address,uint256)")));
const TOPIC_DEPOSIT = "0x" + hex(keccak_256(utf8("Deposit(address,uint256)"))); // WETH's
const TOPIC_WITHDRAWAL = "0x" + hex(keccak_256(utf8("Withdrawal(address,uint256)")));

/** The contracts whose ERC-20 transfers in these logs reach or leave `account`. */
export function moved(logs: { address: string; topics: string[] }[], account: string): string[] {
  const me = "0x" + account.slice(2).toLowerCase().padStart(64, "0");
  const out = new Set<string>();
  for (const l of logs) {
    const t = l.topics.map((x) => x.toLowerCase());
    const ours =
      (t[0] === TOPIC_TRANSFER && t.length === 3 && (t[1] === me || t[2] === me)) || ((t[0] === TOPIC_DEPOSIT || t[0] === TOPIC_WITHDRAWAL) && t[1] === me);
    if (ours) out.add(checksum(l.address));
  }
  return [...out];
}
