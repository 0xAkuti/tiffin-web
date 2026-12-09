// SPDX-License-Identifier: Apache-2.0
// The ethpq app (tiffin docs/ethpq.md): a leanSPHINCS key on the Dabao, and a smart account on any EVM
// chain that only that key can spend from. The account is ethlabs-org/PQAI-Accounts' SimpleSphincsAccount
// (ERC-4337): the Dabao signs an operation, a browser wallet submits it to the EntryPoint and pays the gas,
// and the account pays the wallet back. The contracts are made through the usual CREATE2 deployer, so
// they, and so the account, have the same address on every chain (`ethpq-contracts.json`, made by
// tiffin's tools/ethpq-contracts).

import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytes, fromHex, hex, utf8, type Bytes } from "./bytes";
import type { Transport } from "./transport";

export const ETHPQ_APP_ID = "io.github.0xakuti.tiffin.ethpq";

// --- the app on the Dabao ---

const OP_STATUS = 1;
const OP_SIGN = 2;
const OP_READ = 3;
const ERRORS: Record<number, string> = {
  1: "The Ethereum PQ app refused the request",
  2: "Nobody touched the Dabao",
  3: "Set up your Dabao first",
  4: "The Dabao is waiting for a touch for something else",
  5: "Refused on the Dabao",
  6: "The Dabao is still making the key",
  7: "Another program asked for a signature",
};
export const enum Stage {
  NoSeed,
  MakingKey,
  Ready,
  Signing,
  Signed,
}
export const SIG_LEN = 7740;
const PARTS = 4;
/** The Dabao waits 30 s for a touch. */
const TOUCH_MS = 40_000;
const WORK_MS = 180_000;

export interface Status {
  stage: Stage;
  /** of the work at hand, from 0 to 1 */
  done: number;
  /** how long the last signature took */
  ms: number;
  key: Bytes | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class EthPqDevice {
  constructor(
    readonly t: Transport,
    readonly target: string,
  ) {}

  private async call(payload: Uint8Array, timeoutMs?: number): Promise<Bytes> {
    const r = await this.t.request(this.target, payload, timeoutMs);
    if (!r.length) throw new Error("No answer from the Ethereum PQ app");
    if (r[0] !== 0) throw new Error(ERRORS[r[0]] ?? `The Ethereum PQ app answered ${r[0]}`);
    return r.subarray(1) as Bytes;
  }

  async status(): Promise<Status> {
    const r = await this.call(Uint8Array.of(OP_STATUS));
    if (r.length !== 45) throw new Error("Update the Ethereum PQ app");
    const done = getU32le(r, 1);
    const total = getU32le(r, 5);
    const key = r.slice(13, 45);
    return { stage: r[0], done: done / Math.max(total, 1), ms: getU32le(r, 9), key: key.some((b) => b) ? key : null };
  }

  private async wait(stage: Stage, progress: (done: number) => void): Promise<Status> {
    const end = Date.now() + WORK_MS;
    for (;;) {
      const s = await this.status();
      if (s.stage !== stage) return s;
      progress(s.done);
      if (Date.now() > end) throw new Error("The Dabao takes too long");
      await sleep(150);
    }
  }

  /** The public key (32 bytes); waits for a Dabao that is still making it. */
  async key(progress: (done: number) => void = () => undefined): Promise<Bytes> {
    const s = await this.wait(Stage.MakingKey, progress);
    if (!s.key) throw new Error(ERRORS[s.stage === Stage.NoSeed ? 3 : 6]);
    return s.key;
  }

  /** The signature of a 32-byte hash. `touched` runs once the owner approved it on the Dabao. */
  async sign(digest: Uint8Array, touched: () => void, progress: (done: number) => void): Promise<Bytes> {
    if (digest.length !== 32) throw new Error("The Dabao signs a 32-byte hash");
    await this.call(bytes([OP_SIGN], digest), TOUCH_MS);
    touched();
    const s = await this.wait(Stage.Signing, progress);
    if (s.stage !== Stage.Signed) throw new Error("The Dabao didn’t finish the signature");
    const parts: Bytes[] = [];
    for (let p = 0; p < PARTS; p++) parts.push(await this.call(bytes([OP_READ], digest, [p])));
    const sig = bytes(...parts);
    if (sig.length !== SIG_LEN) throw new Error("The Ethereum PQ app answered something unexpected");
    return sig;
  }
}

const getU32le = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

// --- ABI encoding, just what these contracts need ---

export type AbiType = "address" | "uint" | "bytes32" | "bytes" | { tuple: AbiType[] } | { array: AbiType };

const isDynamic = (t: AbiType): boolean =>
  t === "bytes" || (typeof t === "object" && ("array" in t || t.tuple.some(isDynamic)));
const headSize = (t: AbiType): number => (typeof t === "object" && "tuple" in t && !isDynamic(t) ? t.tuple.reduce((n, x) => n + headSize(x), 0) : 32);

function word(n: bigint): Bytes {
  if (n < 0n || n >= 1n << 256n) throw new Error("number out of range");
  return fromHex(n.toString(16).padStart(64, "0"));
}

const pad32 = (b: Uint8Array): Bytes => bytes(b, new Uint8Array((32 - (b.length % 32)) % 32));

function encodeOne(t: AbiType, v: unknown): Bytes {
  if (t === "address") {
    const a = fromHex(strip(v as string));
    if (a.length !== 20) throw new Error("not an address");
    return bytes(new Uint8Array(12), a);
  }
  if (t === "uint") return word(v as bigint);
  if (t === "bytes32") {
    const b = v as Uint8Array;
    if (b.length !== 32) throw new Error("not 32 bytes");
    return bytes(b);
  }
  if (t === "bytes") {
    const b = v as Uint8Array;
    return bytes(word(BigInt(b.length)), pad32(b));
  }
  if ("tuple" in t) return encode(t.tuple, v as unknown[]);
  const items = v as unknown[];
  return bytes(word(BigInt(items.length)), encode(items.map(() => t.array), items));
}

/** The ABI encoding of `values` as `types`, one after the other (a tuple's). */
export function encode(types: AbiType[], values: unknown[]): Bytes {
  const heads: Bytes[] = [];
  const tails: Bytes[] = [];
  let tail = types.reduce((n, t) => n + headSize(t), 0);
  types.forEach((t, i) => {
    const e = encodeOne(t, values[i]);
    if (isDynamic(t)) {
      heads.push(word(BigInt(tail)));
      tails.push(e);
      tail += e.length;
    } else heads.push(e);
  });
  return bytes(...heads, ...tails);
}

/** Call data of `signature` (as "name(type,…)", for its selector) with these arguments. */
export const calldata = (signature: string, types: AbiType[], values: unknown[]): Bytes =>
  bytes(keccak_256(utf8(signature)).subarray(0, 4), encode(types, values));

const strip = (s: string) => s.replace(/^0x/i, "");
export const toHex = (b: Uint8Array) => "0x" + hex(b);

/** The checksummed form of an address (EIP-55). */
export function checksum(address: string): string {
  const a = strip(address).toLowerCase();
  const h = hex(keccak_256(utf8(a)));
  return "0x" + [...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}

export const isAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s.trim());

// --- amounts ---

/** Wei of a decimal ETH amount such as "0.01". */
export function parseEth(s: string): bigint {
  const m = /^\s*(\d*)(?:\.(\d*))?\s*$/.exec(s);
  if (!m || (!m[1] && !m[2]) || (m[2]?.length ?? 0) > 18) throw new Error("Enter an amount in ETH, such as 0.01");
  return BigInt(m[1] || "0") * 10n ** 18n + BigInt((m[2] ?? "").padEnd(18, "0") || "0");
}

/** ETH of an amount of wei, with at most `digits` decimals (rounded down). */
export function formatEth(wei: bigint, digits = 6): string {
  const whole = wei / 10n ** 18n;
  const frac = ((wei % 10n ** 18n) / 10n ** BigInt(18 - digits)).toString().padStart(digits, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

// --- the chain, through a browser wallet (EIP-1193) ---

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, fn: (...args: unknown[]) => void): void;
  removeListener?(event: string, fn: (...args: unknown[]) => void): void;
}

export interface Wallet {
  name: string;
  icon?: string;
  provider: Eip1193;
}

/** The wallets in this browser (EIP-6963), or the one at window.ethereum. */
export function findWallets(wait = 300): Promise<Wallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, Wallet>();
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { info?: { uuid?: string; name?: string; icon?: string }; provider?: Eip1193 };
      if (d?.provider && d.info) found.set(d.info.uuid ?? d.info.name ?? String(found.size), { name: d.info.name ?? "Wallet", icon: d.info.icon, provider: d.provider });
    };
    window.addEventListener("eip6963:announceProvider", on);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", on);
      const legacy = (window as unknown as { ethereum?: Eip1193 }).ethereum;
      if (!found.size && legacy) found.set("ethereum", { name: "Browser wallet", provider: legacy });
      resolve([...found.values()]);
    }, wait);
  });
}

export const SEPOLIA = 11155111;
const CHAINS: Record<number, { name: string; explorer?: string }> = {
  1: { name: "Ethereum", explorer: "https://etherscan.io" },
  [SEPOLIA]: { name: "Sepolia", explorer: "https://sepolia.etherscan.io" },
  560048: { name: "Hoodi", explorer: "https://hoodi.etherscan.io" },
  17000: { name: "Holesky", explorer: "https://holesky.etherscan.io" },
  10: { name: "OP Mainnet", explorer: "https://optimistic.etherscan.io" },
  8453: { name: "Base", explorer: "https://basescan.org" },
  84532: { name: "Base Sepolia", explorer: "https://sepolia.basescan.org" },
  42161: { name: "Arbitrum One", explorer: "https://arbiscan.io" },
  31337: { name: "Local test chain" },
};
export const chainName = (id: number) => CHAINS[id]?.name ?? `Chain ${id}`;
export const explorer = (id: number, kind: "tx" | "address", what: string): string | null =>
  CHAINS[id]?.explorer ? `${CHAINS[id].explorer}/${kind}/${what}` : null;

export class Chain {
  constructor(readonly p: Eip1193) {}

  private rpc<T>(method: string, ...params: unknown[]): Promise<T> {
    return this.p.request({ method, params }) as Promise<T>;
  }

  async id(): Promise<number> {
    return Number(await this.rpc<string>("eth_chainId"));
  }

  /** The wallet's accounts; asks for them when `ask`. */
  async accounts(ask: boolean): Promise<string[]> {
    return (await this.rpc<string[]>(ask ? "eth_requestAccounts" : "eth_accounts")).map(checksum);
  }

  switchTo(id: number): Promise<unknown> {
    return this.rpc("wallet_switchEthereumChain", { chainId: "0x" + id.toString(16) });
  }

  async code(address: string): Promise<boolean> {
    const c = await this.rpc<string>("eth_getCode", address, "latest");
    return !!c && c !== "0x";
  }

  async balance(address: string): Promise<bigint> {
    return BigInt(await this.rpc<string>("eth_getBalance", address, "latest"));
  }

  async call(to: string, data: Uint8Array): Promise<Bytes> {
    return fromHex(strip(await this.rpc<string>("eth_call", { to, data: toHex(data) }, "latest")));
  }

  /** Sends a transaction from the wallet: its hash. */
  send(tx: { from: string; to: string; data?: Uint8Array; value?: bigint }): Promise<string> {
    return this.rpc<string>("eth_sendTransaction", {
      from: tx.from,
      to: tx.to,
      ...(tx.data ? { data: toHex(tx.data) } : {}),
      ...(tx.value ? { value: "0x" + tx.value.toString(16) } : {}),
    });
  }

  /** Waits for a transaction to be in a block: its receipt. */
  async receipt(hash: string, timeoutMs = 300_000): Promise<Receipt> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const r = await this.rpc<Receipt | null>("eth_getTransactionReceipt", hash);
      if (r) {
        if (r.status !== "0x1") throw new Error("The transaction failed on chain");
        return r;
      }
      if (Date.now() > end) throw new Error("The transaction isn’t in a block yet");
      await sleep(1500);
    }
  }

  /** (max priority fee, max fee) for an operation, in wei. */
  async fees(): Promise<[bigint, bigint]> {
    const block = await this.rpc<{ baseFeePerGas?: string }>("eth_getBlockByNumber", "latest", false);
    const base = BigInt(block.baseFeePerGas ?? (await this.rpc<string>("eth_gasPrice")));
    let tip: bigint;
    try {
      tip = BigInt(await this.rpc<string>("eth_maxPriorityFeePerGas"));
    } catch {
      tip = 1_000_000_000n;
    }
    return [tip, 2n * base + tip];
  }
}

export interface Receipt {
  transactionHash: string;
  status: string;
  gasUsed: string;
  logs: { address: string; topics: string[]; data: string }[];
}

// --- the account ---

export interface Contracts {
  source: string;
  deployer: string;
  salt: string;
  entryPoint: string;
  verifier: string;
  factory: string;
  contracts: { name: string; address: string; initCode: string }[];
}

/** The contracts, with their code (about 80 KB: loaded when needed). */
export const loadContracts = async (): Promise<Contracts> => (await import("./ethpq-contracts.json")).default as Contracts;

const NONE = "0x0000000000000000000000000000000000000000";
const OP: AbiType = { tuple: ["address", "uint", "bytes", "bytes", "bytes32", "uint", "bytes32", "bytes", "bytes"] };
const OP_SIG = "(address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes)";
// UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster,
// uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)
const OP_EVENT = "0x" + hex(keccak_256(utf8("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)")));
const VERIFICATION_GAS = 600_000n;
const CALL_GAS = 100_000n;
/** About what an operation's calldata costs the wallet that submits it, for the account to pay back: at
 * most 64 gas a byte (Sepolia's floor price, 40 before). */
const PRE_GAS = 21_000n + 64n * 7_800n;
/** Gas an operation may cost the account, at most. */
export const OP_GAS = VERIFICATION_GAS + CALL_GAS + PRE_GAS;

const u128pair = (a: bigint, b: bigint) => bytes(word(a).subarray(16), word(b).subarray(16));
const lastAddress = (w: Uint8Array) => checksum(hex(w.subarray(12, 32)));

export class PqAccount {
  private constructor(
    readonly chain: Chain,
    readonly c: Contracts,
    readonly key: Bytes,
    readonly address: string,
  ) {}

  /** Which of the contracts this chain lacks; throws if it can't have them. */
  static async missing(chain: Chain): Promise<Contracts["contracts"]> {
    const c = await loadContracts();
    const have = await Promise.all(c.contracts.map((x) => chain.code(x.address)));
    const missing = c.contracts.filter((_, i) => !have[i]);
    if (missing.length && !(await chain.code(c.deployer))) throw new Error("This chain has no CREATE2 deployer, so the account can’t be made here");
    return missing;
  }

  /** Deploys the missing contracts from the wallet's `from`, one transaction each. */
  static async deploy(chain: Chain, from: string, step: (name: string, i: number, n: number) => void): Promise<void> {
    const c = await loadContracts();
    const missing = await PqAccount.missing(chain);
    for (const [i, x] of missing.entries()) {
      step(x.name, i, missing.length);
      await chain.receipt(await chain.send({ from, to: c.deployer, data: fromHex(strip(c.salt) + strip(x.initCode)) }));
      if (!(await chain.code(x.address))) throw new Error(`${x.name} isn’t where it should be`);
    }
  }

  /** The account of the Dabao's public `key` (the same on every chain); the contracts must be there. */
  static async of(chain: Chain, key: Bytes): Promise<PqAccount> {
    const c = await loadContracts();
    const r = await chain.call(c.factory, calldata("getAddress(bytes32,address,uint256)", ["bytes32", "address", "uint"], [key, NONE, 0n]));
    return new PqAccount(chain, c, key, lastAddress(r));
  }

  balance(): Promise<bigint> {
    return this.chain.balance(this.address);
  }

  /** Sends `value` to `to`: the Dabao signs, then the wallet's `from` submits. Returns the transaction's hash. */
  async send(
    o: { from: string; to: string; value: bigint },
    sign: (hash: Bytes) => Promise<Bytes>,
    submitting: () => void,
  ): Promise<string> {
    const { chain, c } = this;
    if (await chain.code(o.from)) {
      // the EntryPoint takes operations only from an account without code (no EIP-7702 delegation)
      throw new Error("This wallet account is a smart account, which can’t submit it. Choose a plain account in your wallet.");
    }
    const nonce = BigInt(toHex(await chain.call(c.entryPoint, calldata("getNonce(address,uint192)", ["address", "uint"], [this.address, 0n]))));
    const init = (await chain.code(this.address))
      ? new Uint8Array()
      : bytes(fromHex(strip(c.factory)), calldata("createAccount(bytes32,address,uint256)", ["bytes32", "address", "uint"], [this.key, NONE, 0n]));
    const [tip, maxFee] = await chain.fees();
    const op = (sig: Uint8Array) => [
      this.address,
      nonce,
      init,
      calldata("execute(address,uint256,bytes)", ["address", "uint", "bytes"], [o.to, o.value, new Uint8Array()]),
      u128pair(VERIFICATION_GAS, CALL_GAS),
      PRE_GAS,
      u128pair(tip, maxFee),
      new Uint8Array(),
      sig,
    ];
    const hash = await chain.call(c.entryPoint, calldata(`getUserOpHash(${OP_SIG})`, [OP], [op(new Uint8Array())]));
    const sig = await sign(hash);
    submitting();
    const tx = await chain.send({
      from: o.from,
      to: c.entryPoint,
      data: calldata(`handleOps(${OP_SIG}[],address)`, [{ array: OP }, "address"], [[op(bytes([0], sig))], o.from]),
    });
    const r = await chain.receipt(tx);
    const event = r.logs.find((l) => l.topics[0] === OP_EVENT && l.address.toLowerCase() === c.entryPoint.toLowerCase());
    if (!event || BigInt("0x" + strip(event.data).slice(64, 128)) !== 1n) throw new Error("The account didn’t send it");
    return tx;
  }
}
