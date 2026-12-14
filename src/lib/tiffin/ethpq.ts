// SPDX-License-Identifier: Apache-2.0
// The post-quantum account apps: a leanSPHINCS key on the Dabao, and a smart account on any EVM chain that
// only that key can spend from (ERC-4337): the Dabao signs an operation, a browser wallet submits it to the
// EntryPoint and pays the gas, and the account pays the wallet back. The contracts are made through the
// usual CREATE2 deployer, so they, and so the account, have the same address on every chain.
//
// Two apps, two schemes (`PqFlavor`): Ethereum PQ (ethpq) signs with EthLib's leanSPHINCS for
// ethlabs-org/PQAI-Accounts' SimpleSphincsAccount (`ethpq-contracts.json`, from tiffin's tools/ethpq-contracts);
// PQ Account (leanpq) with ethereum/lean-sphincs' for tiffin's TiffinPqAccount (`leanpq-contracts.json`, from
// tools/leanpq-contracts).

import { keccak_256 } from "@noble/hashes/sha3.js";
import { calldata, encodeList, parseType } from "./abi";
import { bytes, fromHex, hex, utf8, type Bytes } from "./bytes";
import type { Transport } from "./transport";

export const ETHPQ_APP_ID = "io.github.0xakuti.tiffin.ethpq";
export const LEANPQ_APP_ID = "io.github.0xakuti.tiffin.leanpq";

/** What differs between the two apps: their key and signatures, and their account contracts. */
export interface PqFlavor {
  appId: string;
  /** the app's name, in messages */
  name: string;
  /** what the key is, for its (i) tip */
  scheme: string;
  keyLen: number;
  sigLen: number;
  /** what the Dabao signs for a 32-byte hash */
  message(hash: Uint8Array): Uint8Array;
  contracts(): Promise<Contracts>;
  /** the factory's calls: make the account of `key`, and where it is */
  create(key: Bytes): Bytes;
  where(key: Bytes): Bytes;
  /** the account's EIP-712 name, for replaySafeHash */
  domain: string;
  /** gas the EntryPoint gives the signature's check (and making the account), and what it measures of them */
  verificationGas: bigint;
  checkGas: bigint;
  makeGas: bigint;
  /** where the browser keeps its state (localStorage keys start so) */
  store: string;
  /** WalletConnect's localStorage key */
  wcStore: string;
}

export const ETHPQ: PqFlavor = {
  appId: ETHPQ_APP_ID,
  name: "Ethereum PQ",
  scheme: "leanSPHINCS following the EIP-8141 reference",
  keyLen: 32,
  sigLen: 7740,
  message: (h) => h,
  contracts: async () => (await import("./ethpq-contracts.json")).default as Contracts,
  create: (key) => calldata("createAccount(bytes32,address,uint256)", [key, NONE, 0n]),
  where: (key) => calldata("getAddress(bytes32,address,uint256)", [key, NONE, 0n]),
  domain: "SimpleSphincsAccount",
  verificationGas: 600_000n,
  checkGas: 130_000n,
  makeGas: 200_000n,
  store: "tiffin.ethpq",
  wcStore: "tiffin.walletconnect",
};

export const LEANPQ: PqFlavor = {
  appId: LEANPQ_APP_ID,
  name: "PQ Account",
  scheme: "leanSPHINCS as ethereum/lean-sphincs specifies it",
  keyLen: 40,
  sigLen: 6772,
  // the account checks a hash as the hash and eight zero bytes
  message: (h) => bytes(h, new Uint8Array(8)),
  contracts: async () => (await import("./leanpq-contracts.json")).default as Contracts,
  create: (key) => calldata("createAccount(bytes,uint256)", [key, 0n]),
  where: (key) => calldata("getAddress(bytes,uint256)", [key, 0n]),
  domain: "TiffinPqAccount",
  verificationGas: 400_000n,
  checkGas: 120_000n,
  makeGas: 120_000n,
  store: "tiffin.leanpq",
  wcStore: "tiffin.leanpq.walletconnect",
};

export const FLAVORS = [ETHPQ, LEANPQ];

// --- the app on the Dabao ---

const OP_STATUS = 1;
const OP_SIGN = 2;
const OP_READ = 3;
const ERRORS: Record<number, string> = {
  1: "The app refused the request",
  2: "Nobody touched the Dabao",
  3: "Set up your Dabao first",
  4: "The Dabao is waiting for a touch for something else",
  5: "Refused on the Dabao",
  6: "The Dabao is still making the key",
  7: "Another program asked for a signature",
  8: "This key has made all the signatures it may",
};
export const enum Stage {
  NoSeed,
  MakingKey,
  Ready,
  Signing,
  Signed,
}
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
  /** signatures made, and how many the key may make (PQ Account) */
  used?: number;
  limit?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class EthPqDevice {
  constructor(
    readonly t: Transport,
    readonly target: string,
    readonly f: PqFlavor = ETHPQ,
  ) {}

  private async call(payload: Uint8Array, timeoutMs?: number): Promise<Bytes> {
    const r = await this.t.request(this.target, payload, timeoutMs);
    if (!r.length) throw new Error(`No answer from the ${this.f.name} app`);
    if (r[0] !== 0) throw new Error(r[0] === 1 ? `The ${this.f.name} app refused the request` : (ERRORS[r[0]] ?? `The ${this.f.name} app answered ${r[0]}`));
    return r.subarray(1) as Bytes;
  }

  async status(): Promise<Status> {
    const r = await this.call(Uint8Array.of(OP_STATUS));
    const end = 13 + this.f.keyLen;
    // PQ Account adds the signatures made and allowed
    const counts = this.f.keyLen === 40;
    if (r.length !== end + (counts ? 8 : 0)) throw new Error(`Update the ${this.f.name} app`);
    const done = getU32le(r, 1);
    const total = getU32le(r, 5);
    const key = r.slice(13, end);
    const s: Status = { stage: r[0], done: done / Math.max(total, 1), ms: getU32le(r, 9), key: key.some((b) => b) ? key : null };
    if (counts) Object.assign(s, { used: getU32le(r, end), limit: getU32le(r, end + 4) });
    return s;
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

  /** The public key; waits for a Dabao that is still making it. */
  async key(progress: (done: number) => void = () => undefined): Promise<Bytes> {
    const s = await this.wait(Stage.MakingKey, progress);
    if (!s.key) throw new Error(ERRORS[s.stage === Stage.NoSeed ? 3 : 6]);
    return s.key;
  }

  /** The signature of a 32-byte hash. `touched` runs once the owner approved it on the Dabao. */
  async sign(digest: Uint8Array, touched: () => void, progress: (done: number) => void): Promise<Bytes> {
    if (digest.length !== 32) throw new Error("The Dabao signs a 32-byte hash");
    const m = this.f.message(digest);
    await this.call(bytes([OP_SIGN], m), TOUCH_MS);
    touched();
    const s = await this.wait(Stage.Signing, progress);
    if (s.stage !== Stage.Signed) throw new Error("The Dabao didn’t finish the signature");
    const parts: Bytes[] = [];
    for (let p = 0; p < PARTS; p++) parts.push(await this.call(bytes([OP_READ], m, [p])));
    const sig = bytes(...parts);
    if (sig.length !== this.f.sigLen) throw new Error(`The ${this.f.name} app answered something unexpected`);
    return sig;
  }
}

const getU32le = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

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
/** `rpc`: a public node, to read the chain without a wallet */
const CHAINS: Record<number, { name: string; explorer?: string; rpc?: string }> = {
  1: { name: "Ethereum", explorer: "https://etherscan.io", rpc: "https://ethereum-rpc.publicnode.com" },
  [SEPOLIA]: { name: "Sepolia", explorer: "https://sepolia.etherscan.io", rpc: "https://ethereum-sepolia-rpc.publicnode.com" },
  560048: { name: "Hoodi", explorer: "https://hoodi.etherscan.io", rpc: "https://ethereum-hoodi-rpc.publicnode.com" },
  17000: { name: "Holesky", explorer: "https://holesky.etherscan.io" },
  10: { name: "OP Mainnet", explorer: "https://optimistic.etherscan.io", rpc: "https://optimism-rpc.publicnode.com" },
  8453: { name: "Base", explorer: "https://basescan.org", rpc: "https://base-rpc.publicnode.com" },
  84532: { name: "Base Sepolia", explorer: "https://sepolia.basescan.org", rpc: "https://base-sepolia-rpc.publicnode.com" },
  42161: { name: "Arbitrum One", explorer: "https://arbiscan.io", rpc: "https://arbitrum-one-rpc.publicnode.com" },
  31337: { name: "Local test chain" },
};
export const chainName = (id: number) => CHAINS[id]?.name ?? `Chain ${id}`;
export const explorer = (id: number, kind: "tx" | "address", what: string): string | null =>
  CHAINS[id]?.explorer ? `${CHAINS[id].explorer}/${kind}/${what}` : null;
/** Chains read without a wallet, test networks first. */
export const READ_CHAINS = [SEPOLIA, 560048, 84532, 1, 10, 8453, 42161];

/** A JSON-RPC endpoint as a provider: reads only, it has no accounts. */
export function rpcProvider(url: string): Eip1193 {
  let id = 0;
  return {
    async request({ method, params = [] }) {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
      if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
      const j = (await r.json()) as { result?: unknown; error?: { code?: number; message?: string; data?: unknown } };
      if (j.error) throw Object.assign(new Error(j.error.message ?? "The node refused it"), { code: j.error.code, data: j.error.data });
      return j.result;
    },
  };
}

/** Chain `id` through its public node, if it has one. */
export const readChain = (id: number): Chain | null => (CHAINS[id]?.rpc ? new Chain(rpcProvider(CHAINS[id].rpc)) : null);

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

  /** Gas a transaction would take; throws, with the reason, if it would fail. */
  async estimate(tx: { from: string; to: string; data?: Uint8Array; value?: bigint }): Promise<bigint> {
    return BigInt(
      await this.rpc<string>("eth_estimateGas", {
        from: tx.from,
        to: tx.to,
        ...(tx.data ? { data: toHex(tx.data) } : {}),
        ...(tx.value ? { value: "0x" + tx.value.toString(16) } : {}),
      }),
    );
  }

  /** Sends a transaction from the wallet: its hash. */
  send(tx: { from: string; to: string; data?: Uint8Array; value?: bigint; fees?: [bigint, bigint] }): Promise<string> {
    const hex = (n: bigint) => "0x" + n.toString(16);
    return this.rpc<string>("eth_sendTransaction", {
      from: tx.from,
      to: tx.to,
      ...(tx.data ? { data: toHex(tx.data) } : {}),
      ...(tx.value ? { value: hex(tx.value) } : {}),
      ...(tx.fees ? { maxPriorityFeePerGas: hex(tx.fees[0]), maxFeePerGas: hex(tx.fees[1]) } : {}),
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
export const loadContracts = (f: PqFlavor = ETHPQ): Promise<Contracts> => f.contracts();

/** One call the account makes. */
export interface Call {
  to: string;
  value: bigint;
  data: Uint8Array;
}

/** Where the account's ETH is: its own balance, and its deposit for gas at the EntryPoint (what was left of
 * what operations set aside, used first by the next). */
export interface Funds {
  balance: bigint;
  deposit: bigint;
}

/** What sending takes: gas at most, and the price at most (to set aside), and the calls' gas. */
export interface Plan {
  calls: Call[];
  callGas: bigint;
  preGas: bigint;
  maxFee: bigint;
  tip: bigint;
  /** the most the operation can cost, gas and the calls' ETH */
  need: bigint;
  /** whether the calls were tried on the chain first (not when they need the account made first) */
  tried: boolean;
}

const NONE = "0x0000000000000000000000000000000000000000";
const OP = "(address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes)";
// UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster,
// uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)
const OP_EVENT = "0x" + hex(keccak_256(utf8("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)")));
/** What the EntryPoint does around them that it doesn't measure. */
const AROUND_GAS = 25_000n;
/** A call the chain couldn't try first. */
const UNTRIED_CALL_GAS = 300_000n;
/** ERC-6492's suffix, a quarter of it. */
const ERC6492 = "6492649264926492";

const u128pair = (a: bigint, b: bigint) => {
  const w = (n: bigint) => fromHex(n.toString(16).padStart(32, "0"));
  return bytes(w(a), w(b));
};
const lastAddress = (w: Uint8Array) => checksum(hex(w.subarray(12, 32)));
const uint = (w: Uint8Array) => BigInt(toHex(w.subarray(0, 32)));

/** Gas of `data` as calldata at the prices every chain has had since 2019 (EIP-2028), with a transaction's 21,000. */
const plainCalldataGas = (data: Uint8Array) => data.reduce((n, b) => n + (b ? 16n : 4n), 21_000n);

export class PqAccount {
  private constructor(
    readonly chain: Chain,
    readonly c: Contracts,
    readonly key: Bytes,
    readonly address: string,
    readonly f: PqFlavor,
  ) {}

  /** Which of the contracts this chain lacks; throws if it can't have them. */
  static async missing(chain: Chain, f: PqFlavor = ETHPQ): Promise<Contracts["contracts"]> {
    const c = await loadContracts(f);
    const have = await Promise.all(c.contracts.map((x) => chain.code(x.address)));
    const missing = c.contracts.filter((_, i) => !have[i]);
    if (missing.length && !(await chain.code(c.deployer))) throw new Error("This chain has no CREATE2 deployer, so the account can’t be made here");
    return missing;
  }

  /** Deploys the missing contracts from the wallet's `from`, one transaction each. */
  static async deploy(chain: Chain, from: string, step: (name: string, i: number, n: number) => void, f: PqFlavor = ETHPQ): Promise<void> {
    const c = await loadContracts(f);
    const missing = await PqAccount.missing(chain, f);
    for (const [i, x] of missing.entries()) {
      step(x.name, i, missing.length);
      await chain.receipt(await chain.send({ from, to: c.deployer, data: fromHex(strip(c.salt) + strip(x.initCode)) }));
      // a node behind the one with the receipt may not have the code yet
      let t = 0;
      while (!(await chain.code(x.address))) {
        if (++t > 10) throw new Error(`${x.name} isn’t where it should be`);
        await sleep(1500);
      }
    }
  }

  /** The account of the Dabao's public `key` (the same on every chain); the contracts must be there. */
  static async of(chain: Chain, key: Bytes, f: PqFlavor = ETHPQ): Promise<PqAccount> {
    const c = await loadContracts(f);
    const r = await chain.call(c.factory, f.where(key));
    return new PqAccount(chain, c, key, lastAddress(r), f);
  }

  async funds(): Promise<Funds> {
    const [balance, deposit] = await Promise.all([
      this.chain.balance(this.address),
      this.chain.call(this.c.entryPoint, calldata("balanceOf(address)", [this.address])).then(uint),
    ]);
    return { balance, deposit };
  }

  /** The account's call data for `calls`: one call, or a batch that stops at the first that fails. */
  private static execute(calls: Call[]): Bytes {
    if (calls.length === 1) return calldata("execute(address,uint256,bytes)", [calls[0].to, calls[0].value, calls[0].data]);
    return calldata("executeBatch((address,uint256,bytes)[])", [calls.map((x) => [x.to, x.value, x.data])]);
  }

  /** Tries the calls on the chain and works out the gas and what the operation can cost. Throws if a call
   * would fail. */
  async plan(from: string, calls: Call[]): Promise<Plan> {
    const { chain, c } = this;
    if (!calls.length) throw new Error("Nothing to send");
    const made = await chain.code(this.address);
    let callGas: bigint;
    let tried = false;
    if (made) {
      // as the EntryPoint will call it
      callGas = await chain.estimate({ from: c.entryPoint, to: this.address, data: PqAccount.execute(calls) });
      tried = true;
    } else callGas = calls.reduce((n, x) => n + (x.data.length ? UNTRIED_CALL_GAS : 50_000n), 0n);
    callGas = (callGas * 5n) / 4n + 20_000n;
    // the wallet pays for the operation's calldata, which the EntryPoint doesn't measure: what this chain
    // charges for it (with a floor price, as on Sepolia, it also covers some of what is measured)
    const data = this.handleOps(await this.op(new Uint8Array(1 + this.f.sigLen).fill(0xff), calls, callGas, 0n, 0n, 0n), from);
    const charged = await chain.estimate({ from, to: from, data });
    const measured = this.f.checkGas + (made ? 0n : this.f.makeGas) + callGas;
    const plain = plainCalldataGas(data);
    const preGas = (charged - measured > plain ? charged - measured : plain) + AROUND_GAS;
    const [tip, maxFee] = await chain.fees();
    const need = calls.reduce((n, x) => n + x.value, 0n) + (this.f.verificationGas + callGas + preGas) * maxFee;
    return { calls, callGas, preGas, maxFee, tip, need, tried };
  }

  /** The operation, packed as handleOps takes it. */
  private async op(sig: Uint8Array, calls: Call[], callGas: bigint, preGas: bigint, tip: bigint, maxFee: bigint): Promise<unknown[]> {
    const { chain, c } = this;
    const nonce = uint(await chain.call(c.entryPoint, calldata("getNonce(address,uint192)", [this.address, 0n])));
    const init = (await chain.code(this.address)) ? new Uint8Array() : bytes(fromHex(strip(c.factory)), this.f.create(this.key));
    return [this.address, nonce, init, PqAccount.execute(calls), u128pair(this.f.verificationGas, callGas), preGas, u128pair(tip, maxFee), new Uint8Array(), sig];
  }

  private handleOps(op: unknown[], beneficiary: string): Bytes {
    return calldata(`handleOps(${OP}[],address)`, [[op], beneficiary]);
  }

  /** The digest the account checks a signature of `hash` against (EIP-1271): `hash` bound to this account
   * and chain, as EIP-712 typed data (the account's replaySafeHash; `domain`: its name). */
  static replaySafeHash(chainId: number, address: string, hash: Uint8Array, name = ETHPQ.domain): Bytes {
    const k = (s: string) => keccak_256(utf8(s));
    const domain = keccak_256(
      encodeList(["bytes32", "bytes32", "bytes32", "uint256", "address"].map(parseType), [
        k("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
        k(name),
        k("1"),
        BigInt(chainId),
        address,
      ]),
    );
    const message = keccak_256(bytes(k(`${name}Message(bytes32 hash)`), hash));
    return keccak_256(bytes([0x19, 0x01], domain, message)) as Bytes;
  }

  /** A signature of `hash` that apps check with the account's isValidSignature (EIP-1271). Before the
   * account is made on this chain, it comes with how to make it (ERC-6492), which apps check with viem or a
   * universal validator. */
  async signHash(hash: Uint8Array, sign: (digest: Bytes) => Promise<Bytes>): Promise<Bytes> {
    const { chain, c } = this;
    const sig = bytes([0], await sign(PqAccount.replaySafeHash(await chain.id(), this.address, hash, this.f.domain)));
    if (await chain.code(this.address)) return sig;
    return bytes(encodeList(["address", "bytes", "bytes"].map(parseType), [c.factory, this.f.create(this.key), sig]), fromHex(ERC6492.repeat(4)));
  }

  /** Sends what `plan` planned: the Dabao signs, then the wallet's `from` submits. `stage` hears when the
   * wallet is asked, when the chain is waited for, and the receipt. Returns the transaction's hash. */
  async send(from: string, p: Plan, sign: (hash: Bytes) => Promise<Bytes>, stage: (s: "wallet" | "chain" | "mined", r?: Receipt) => void): Promise<string> {
    const { chain, c } = this;
    if (await chain.code(from)) {
      // the EntryPoint takes operations only from an account without code (no EIP-7702 delegation)
      throw new Error("This wallet account is a smart account, which can’t submit it. Choose a plain account in your wallet.");
    }
    const unsigned = await this.op(new Uint8Array(), p.calls, p.callGas, p.preGas, p.tip, p.maxFee);
    const hash = await chain.call(c.entryPoint, calldata(`getUserOpHash(${OP})`, [unsigned]));
    const sig = await sign(hash);
    stage("wallet");
    const op = [...unsigned.slice(0, 8), bytes([0], sig)];
    // at the operation's price, which the account pays back (the wallet may change it)
    const tx = await chain.send({ from, to: c.entryPoint, data: this.handleOps(op, from), fees: [p.tip, p.maxFee] });
    stage("chain");
    const r = await chain.receipt(tx);
    stage("mined", r);
    const event = r.logs.find((l) => l.topics[0] === OP_EVENT && l.address.toLowerCase() === c.entryPoint.toLowerCase());
    if (!event) throw new Error("The EntryPoint didn’t take it");
    if (BigInt("0x" + strip(event.data).slice(64, 128)) !== 1n) throw new Error("A call failed on chain; the account paid the gas");
    return tx;
  }
}
