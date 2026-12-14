// SPDX-License-Identifier: Apache-2.0
// A post-quantum account app (Ethereum PQ or PQ Account), app-wide: the Dabao's post-quantum key, the browser wallet
// that submits and pays the gas, the smart account on the wallet's chain (without a wallet, on a chain
// read through a public node: everything but sending), and WalletConnect, which keeps hearing from apps on
// every page while this tab is open. The page (EthPqPanel) shows it and sends.

import { session, message } from "./session.svelte";
import { attention } from "./attention.svelte";
import type { AppView } from "./tiffin/core";
import { isTiffinApp } from "./tiffin/official";
import { fromHex, fromUtf8, type Bytes } from "./tiffin/bytes";
import { messageBytes, messageHash, typedDataHash, type TypedData } from "./tiffin/eip712";
import {
  Chain,
  ETHPQ,
  EthPqDevice,
  LEANPQ,
  PqAccount,
  SEPOLIA,
  chainName,
  findWallets,
  formatEth,
  explorer,
  isAddress,
  parseEth,
  readChain,
  toHex,
  type Call,
  type Funds,
  type PqFlavor,
  type Receipt,
  type Wallet,
} from "./tiffin/ethpq";
import { KNOWN, balanceOf, formatUnits, moved, readToken, tokenCall, type Token } from "./tiffin/erc20";
import { ERRORS, WalletConnect, type Proposal, type Request, type Session } from "./tiffin/walletconnect";
import { toasts } from "./ui/toast.svelte";

// each app's under its own prefix (PqFlavor.store), but the WalletConnect project
const ACCOUNTS = ".accounts"; // public key -> the account's address (the same on every chain)
const WALLET = ".wallet"; // the wallet last connected
const CHAIN = ".chain"; // the chain last shown
const PROJECT = "tiffin.walletconnect.project";
const TOKENS = ".tokens"; // chain id -> tokens imported or seen in a transaction
const HIDDEN = ".hidden-tokens"; // chain id -> tokens removed (lowercase addresses)

const METHODS = ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4", "wallet_sendCalls", "wallet_getCallsStatus", "wallet_getCapabilities", "wallet_switchEthereumChain", "eth_accounts", "eth_requestAccounts", "eth_chainId"];
const ASKS = new Set(["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4", "wallet_sendCalls"]);
const SENDS = new Set(["eth_sendTransaction", "wallet_sendCalls"]);

const read = <T>(k: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  } catch {
    /* no storage */
  }
};

/** A wallet's error, in words: its first line (wallets built on viem add the request, the details, a version). */
export function said(e: unknown): string {
  const x = e as { code?: number; message?: string; shortMessage?: string } | null;
  if (x?.code === 4001) return "Cancelled in the wallet";
  const m = typeof x?.shortMessage === "string" ? x.shortMessage : x && typeof x === "object" && "message" in x && typeof x.message === "string" && !(e instanceof Error) ? x.message : message(e);
  return m.split("\n")[0].trim() || m;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const hexChain = (n: number) => "0x" + n.toString(16);

/** A step of sending or signing, as its dialog shows it. */
export type StepId = "switch" | "check" | "touch" | "sign" | "wallet" | "chain";

/** How sending or signing goes, shown in the dialog it started from. */
export interface Progress {
  kind: "page" | "app" | "fund";
  steps: StepId[];
  /** the step under way; steps.length once done */
  at: number;
  error: string;
  /** what was done, once it is */
  done: string;
  hash: string;
  chainId: number;
  /** the dialog was closed: the result is a toast */
  hidden: boolean;
  /** what apps asked (kind "app") */
  requests: Request[];
}

/** A token and the account's balance of it. */
export interface Holding {
  token: Token;
  balance: bigint | null;
}

/** A transaction an app asks for, as a call from `account`. */
export function txCall(t: { to?: string; value?: string; data?: string; from?: string } | undefined, account: string): Call {
  if (!t?.to || !isAddress(t.to)) throw new Error("The app asked to make a contract; the account can’t");
  if (t.from && t.from.toLowerCase() !== account.toLowerCase()) throw new Error("The app asked for another account");
  return { to: t.to, value: t.value ? BigInt(t.value) : 0n, data: t.data && t.data !== "0x" ? fromHex(t.data.slice(2)) : new Uint8Array() };
}

/** The calls a request sends. */
export function callsOf(r: Request, account: string): Call[] {
  const p = r.params as unknown[];
  if (r.method === "eth_sendTransaction") return [txCall(p[0] as object, account)];
  const b = p[0] as { calls?: { to?: string; value?: string; data?: string }[]; from?: string };
  return (b?.calls ?? []).map((c) => txCall({ ...c, from: b.from }, account));
}

export function typedOf(r: Request): TypedData {
  const t = (r.params as unknown[])[1];
  return (typeof t === "string" ? JSON.parse(t) : t) as TypedData;
}

/** What a request asks, in a few words, and what it shows. */
export function asks(r: Request, account: string): { title: string; detail: string } {
  try {
    const p = r.params as unknown[];
    if (r.method === "personal_sign") {
      const b = messageBytes(String(p[0]));
      const text = fromUtf8(b);
      return { title: "Sign a message", detail: /^[\P{Cc}\n\r\t]*$/u.test(text) ? text : toHex(b) };
    }
    if (r.method === "eth_signTypedData_v4") {
      const t = typedOf(r);
      return { title: `Sign ${t.primaryType}${t.domain?.name ? ` for ${t.domain.name}` : ""}`, detail: JSON.stringify(t.message, null, 1) };
    }
    const list = callsOf(r, account);
    if (list.length !== 1) return { title: `${list.length} calls in one`, detail: list.map(describeCall).join("\n") };
    const [c] = list;
    return c.data.length ? { title: describeCall(c), detail: `Call data ${toHex(c.data.subarray(0, 4))}… (${c.data.length} bytes)` } : { title: describeCall(c), detail: "" };
  } catch (e) {
    return { title: r.method, detail: message(e) };
  }
}

const describeCall = (c: Call) => {
  const eth = c.value ? `${formatEth(c.value)} ETH` : "";
  return c.data.length ? `A call to ${short(c.to)}${eth ? ` with ${eth}` : ""}` : `Send ${eth || "0 ETH"} to ${short(c.to)}`;
};

class EthPq {
  /** the app on the Dabao, if it runs */
  app = $derived<AppView | null>(session.snapshot?.apps.find((a) => isTiffinApp(a, this.f.appId) && a.state === "running") ?? null);

  key = $state<Bytes | null>(null);
  /** signatures made, and how many the key may make (PQ Account) */
  usage = $state<{ used: number; limit: number } | null>(null);
  making = $state<number | null>(null);
  keyError = $state("");
  private keyFor = "";
  private loading: Promise<Bytes | null> | null = null;

  wallets = $state<Wallet[] | null>(null);
  wallet = $state<Wallet | null>(null);
  /** the wallet's chain, or without one a chain read through a public node */
  chain = $state<Chain | null>(null);
  chainId = $state(0);
  from = $state("");
  /** contracts this chain lacks */
  missing = $state<number | null>(null);
  chainError = $state("");
  account = $state<PqAccount | null>(null);
  /** the account's address, the same on every chain: known once the key is, if seen before */
  address = $state("");
  funds = $state<Funds | null>(null);

  busy = $state<"" | "connect" | "setup" | "fund" | "send">("");
  /** setting up's step */
  step = $state("");
  /** how far the Dabao is with a signature */
  signed = $state<number | null>(null);
  progress = $state<Progress | null>(null);

  /** tokens on this chain: imported, seen in a transaction, or known ones the account holds */
  tokens = $state<Holding[]>([]);
  private tokenCache = new Map<string, Promise<Token | null>>();

  projectId = $state("");
  wc = $state<WalletConnect | null>(null);
  wcUp = $state(false);
  proposals = $state<Proposal[]>([]);
  requests = $state<Request[]>([]);
  sessions = $state<Session[]>([]);
  /** what waits for the person */
  pending = $derived(this.proposals.length + this.requests.length);
  /** put off: the sheet closed until something new comes */
  later = $state(false);

  /** wallet_sendCalls' ids: the transaction and its chain */
  private batches = new Map<string, number>();
  private toldChain = 0;

  constructor(readonly f: PqFlavor) {
    if (typeof localStorage !== "undefined") this.projectId = (import.meta.env.VITE_WC_PROJECT_ID as string | undefined) || localStorage.getItem(PROJECT) || "";
  }

  /** This app's localStorage key. */
  private k(name: string): string {
    return this.f.store + name;
  }

  private device(): EthPqDevice | null {
    const a = this.app;
    return a && session.connected ? new EthPqDevice(session.tiffin.t, `${a.appId}@${a.key}`, this.f) : null;
  }

  /** The Dabao's public key (no touch), once per app instance; then the account's address, if known. */
  loadKey(): Promise<Bytes | null> {
    const a = this.app;
    const d = this.device();
    if (!a || !d) return Promise.resolve(null);
    const target = `${a.appId}@${a.key}`;
    if (this.keyFor === target && (this.key || this.loading)) return this.loading ?? Promise.resolve(this.key);
    this.keyFor = target;
    this.key = null;
    this.keyError = "";
    this.loading = d.key((x) => (this.making = x)).then(
      (k) => {
        this.key = k;
        this.making = null;
        this.loading = null;
        this.setAddress(read<Record<string, string>>(this.k(ACCOUNTS), {})[toHex(k)] ?? "");
        void this.loadUsage();
        return k;
      },
      (e) => {
        this.keyError = message(e);
        toasts.show(`Couldn’t get the Dabao’s key: ${this.keyError}`, "error");
        this.making = null;
        this.loading = null;
        return null;
      },
    );
    return this.loading;
  }

  /** How many signatures the key has made, where the app counts them. */
  async loadUsage(): Promise<void> {
    const s = await this.device()?.status().catch(() => null);
    if (s?.limit !== undefined) this.usage = { used: s.used ?? 0, limit: s.limit };
  }

  private setAddress(a: string) {
    if (a === this.address) return;
    this.address = a;
    if (a && this.key) write(this.k(ACCOUNTS), { ...read<Record<string, string>>(this.k(ACCOUNTS), {}), [toHex(this.key)]: a });
    this.startWc();
  }

  /** Starts again what ran when the site was last open: WalletConnect if apps are connected, and the wallet
   * it used, if it still lets this site in without asking. */
  async resume(): Promise<void> {
    if (!this.app || this.wc) return;
    const s = read<{ sessions?: unknown[] }>(this.f.wcStore, {});
    if (!s.sessions?.length) return;
    if (!(await this.loadKey())) return;
    await this.reconnect();
    await this.look();
  }

  // --- the wallet ---

  async findWallets(): Promise<void> {
    if (this.wallets === null) this.wallets = await findWallets();
  }

  private onAccounts = (a: unknown) => {
    this.from = (a as string[])[0] ?? "";
    if (!this.from) this.disconnect();
  };
  private onChain = () => void this.refresh();

  /** The wallet last used, if it still has this site's permission (no prompt). */
  async reconnect(): Promise<void> {
    const name = localStorage.getItem(this.k(WALLET));
    if (this.wallet || !name) return;
    await this.findWallets();
    const w = this.wallets?.find((x) => x.name === name);
    if (w) await this.connect(w, false).catch(() => undefined);
  }

  /** Without a wallet: chain `id` read through its public node; with none given, the chain last shown (else
   * Sepolia), unless one is read already. */
  async look(id?: number): Promise<void> {
    if (this.wallet || (id === undefined && this.chain)) return;
    const c = id !== undefined ? readChain(id) : (readChain(read<number>(this.k(CHAIN), SEPOLIA)) ?? readChain(SEPOLIA));
    if (!c) return;
    this.chain = c;
    await this.refresh();
  }

  async connect(w: Wallet, ask = true): Promise<void> {
    this.busy = "connect";
    try {
      const c = new Chain(w.provider);
      const from = (await c.accounts(ask))[0] ?? "";
      if (!from) {
        if (ask) throw new Error("The wallet has no account");
        return;
      }
      this.from = from;
      this.wallet = w;
      this.chain = c;
      write(this.k(WALLET), w.name);
      w.provider.on?.("accountsChanged", this.onAccounts);
      w.provider.on?.("chainChanged", this.onChain);
      await this.refresh();
    } catch (e) {
      if (ask) toasts.show(said(e), "error");
    } finally {
      this.busy = "";
    }
  }

  disconnect(): void {
    this.wallet?.provider.removeListener?.("accountsChanged", this.onAccounts);
    this.wallet?.provider.removeListener?.("chainChanged", this.onChain);
    this.wallet = this.chain = null;
    this.from = "";
    try {
      localStorage.removeItem(this.k(WALLET));
    } catch {
      /* no storage */
    }
    // what is shown stays, read from the same chain if it can be
    void this.look(readChain(this.chainId) ? this.chainId : undefined);
  }

  async refresh(): Promise<void> {
    const c = this.chain;
    if (!c) return;
    // a wallet connected or gone meanwhile: what this chain says is no longer shown
    const stale = () => this.chain !== c;
    try {
      const id = await c.id();
      if (stale()) return;
      // the same chain keeps what is shown until it is known again, or the chain doesn't answer
      if (id !== this.chainId) {
        this.account = null;
        this.funds = this.missing = null;
        this.tokens = [];
      }
      this.chainId = id;
      write(this.k(CHAIN), id);
      this.chainError = "";
      const missing = (await PqAccount.missing(c, this.f)).length;
      if (stale()) return;
      this.missing = missing;
      const key = this.key ?? (await this.loadKey());
      if (!missing && key) {
        const acc = await PqAccount.of(c, key, this.f);
        if (stale()) return;
        this.account = acc;
        this.setAddress(acc.address);
        const funds = await acc.funds();
        if (stale()) return;
        this.funds = funds;
        void this.loadTokens();
      }
    } catch (e) {
      if (stale()) return;
      const reach = this.wallet ? "Your wallet can’t reach" : "Can’t reach";
      this.chainError = `${this.chainId ? `${reach} ${chainName(this.chainId)}` : this.wallet ? "Your wallet’s network isn’t answering" : "The network isn’t answering"}: ${said(e)}`;
      toasts.show(this.chainError, "error");
    }
    if (this.wc && this.chainId && this.chainId !== this.toldChain) {
      if (this.toldChain) void this.wc.chainChanged(this.chainId);
      this.toldChain = this.chainId;
    }
  }

  async switchTo(id: number): Promise<void> {
    try {
      await this.onto(id);
    } catch (e) {
      toasts.show(said(e), "error");
    }
  }

  /** On chain `id`: the wallet switched to it, or without one read through its public node; throws if not. */
  private async onto(id: number): Promise<void> {
    if (this.wallet && this.chain) {
      await this.chain.switchTo(id);
      await this.refresh();
    } else await this.look(id);
    if (this.chainId !== id) throw new Error(this.wallet ? `Your wallet isn’t on ${chainName(id)}` : `Can’t reach ${chainName(id)}`);
  }

  async setup(): Promise<void> {
    const c = this.chain;
    if (!c || !this.wallet) return;
    this.busy = "setup";
    try {
      await PqAccount.deploy(c, this.from, (name, i, n) => (this.step = `Confirm ${i + 1} of ${n} in your wallet: ${name}`), this.f);
      toasts.show(`Ready on ${chainName(this.chainId)}`);
      await this.refresh();
    } catch (e) {
      toasts.show(said(e), "error");
    } finally {
      this.busy = "";
      this.step = "";
    }
  }

  async fund(amount: string): Promise<boolean> {
    const c = this.chain;
    const acc = this.account;
    if (!c || !acc || !this.wallet) return false;
    let value: bigint;
    try {
      value = parseEth(amount);
    } catch (e) {
      toasts.show(message(e), "error");
      return false;
    }
    this.busy = "fund";
    this.begin("fund", ["wallet", "chain"]);
    try {
      const hash = await c.send({ from: this.from, to: acc.address, value });
      this.go("chain");
      await c.receipt(hash);
      this.funds = await acc.funds();
      this.end(`Added ${formatEth(value)} ETH`, hash);
      return true;
    } catch (e) {
      this.fail(said(e));
      return false;
    } finally {
      this.busy = "";
    }
  }

  // --- progress ---

  private begin(kind: Progress["kind"], steps: StepId[], requests: Request[] = []): void {
    this.progress = { kind, steps, at: 0, error: "", done: "", hash: "", chainId: this.chainId, hidden: false, requests };
  }

  private go(id: StepId): void {
    const p = this.progress;
    if (p && p.steps.includes(id)) p.at = p.steps.indexOf(id);
  }

  private end(done: string, hash = ""): void {
    const p = this.progress;
    if (!p) return toasts.show(done);
    Object.assign(p, { at: p.steps.length, done, hash, chainId: this.chainId });
    if (p.hidden) {
      const link = hash ? explorer(this.chainId, "tx", hash) : null;
      toasts.show(done, "ok", 6000, link ? { label: "View", href: link } : undefined);
      this.progress = null;
    }
  }

  private fail(m: string): void {
    const p = this.progress;
    if (p && !p.hidden) p.error = m;
    else {
      toasts.show(m, "error");
      this.progress = null;
    }
  }

  /** A step in words. */
  stepLabel(id: StepId, p: Progress): string {
    if (id === "switch") return `Switch to ${chainName(p.requests[0]?.chainId || p.chainId)}`;
    if (id === "check") return "Check on the chain";
    if (id === "touch") return "Touch the Dabao";
    if (id === "sign") return this.signed !== null && p.steps[p.at] === "sign" ? `Sign … ${Math.round(this.signed * 100)}%` : "Sign";
    if (id === "wallet") return `Confirm in ${this.wallet?.name ?? "your wallet"}`;
    return "Wait for the chain";
  }

  /** Its dialog closed: while it runs, the result becomes a toast; once over, it is forgotten. */
  dismiss(kind: Progress["kind"]): void {
    const p = this.progress;
    if (!p || p.kind !== kind) return;
    if (p.at < p.steps.length && !p.error) p.hidden = true;
    else this.progress = null;
  }

  // --- tokens ---

  private stored(): Token[] {
    return read<Record<string, Token[]>>(this.k(TOKENS), {})[this.chainId] ?? [];
  }

  private store(list: Token[]): void {
    write(this.k(TOKENS), { ...read<Record<string, Token[]>>(this.k(TOKENS), {}), [this.chainId]: list });
  }

  private hidden(): string[] {
    return read<Record<string, string[]>>(this.k(HIDDEN), {})[this.chainId] ?? [];
  }

  private setHidden(list: string[]): void {
    write(this.k(HIDDEN), { ...read<Record<string, string[]>>(this.k(HIDDEN), {}), [this.chainId]: list });
  }

  /** What the token at `address` on this chain is, or null if it isn't one (asked once). */
  tokenAt(address: string): Promise<Token | null> {
    const c = this.chain;
    if (!c || !isAddress(address)) return Promise.resolve(null);
    const own = this.tokens.find((h) => h.token.address.toLowerCase() === address.toLowerCase());
    if (own) return Promise.resolve(own.token);
    const k = `${this.chainId}:${address.toLowerCase()}`;
    let t = this.tokenCache.get(k);
    if (!t) {
      t = readToken(c, address).catch(() => null);
      this.tokenCache.set(k, t);
    }
    return t;
  }

  /** The account's tokens on this chain, with their balances. */
  async loadTokens(): Promise<void> {
    const c = this.chain;
    const acc = this.account;
    const id = this.chainId;
    if (!c || !acc) return;
    const mine = this.stored();
    const skip = new Set([...mine.map((t) => t.address.toLowerCase()), ...this.hidden()]);
    const known = (KNOWN[id] ?? []).filter((a) => !skip.has(a.toLowerCase()));
    const [own, extra] = await Promise.all([
      Promise.all(mine.map(async (token): Promise<Holding> => ({ token, balance: await balanceOf(c, token.address, acc.address).catch(() => null) }))),
      Promise.all(
        known.map(async (a): Promise<Holding | null> => {
          const balance = await balanceOf(c, a, acc.address).catch(() => 0n);
          const token = balance ? await this.tokenAt(a) : null;
          return token ? { token, balance } : null;
        }),
      ),
    ]);
    if (this.chainId !== id || this.account !== acc) return;
    this.tokens = [...own, ...extra.filter((h): h is Holding => !!h)];
  }

  /** Adds the token at `address` to the list; throws if it isn't one. */
  async importToken(address: string): Promise<Token> {
    const c = this.chain;
    if (!c) throw new Error("Not on a chain yet");
    if (!isAddress(address)) throw new Error("Enter the token’s address");
    const token = await readToken(c, address.trim());
    const a = token.address.toLowerCase();
    this.store([...this.stored().filter((t) => t.address.toLowerCase() !== a), token]);
    this.setHidden(this.hidden().filter((x) => x !== a));
    await this.loadTokens();
    return token;
  }

  removeToken(address: string): void {
    const a = address.toLowerCase();
    this.store(this.stored().filter((t) => t.address.toLowerCase() !== a));
    this.setHidden([...this.hidden().filter((x) => x !== a), a]);
    this.tokens = this.tokens.filter((h) => h.token.address.toLowerCase() !== a);
  }

  /** Tokens a transaction moved to or from the account join the list. */
  private async saw(r: Receipt): Promise<void> {
    const acc = this.account;
    if (!acc) return;
    const have = new Set([...this.stored().map((t) => t.address.toLowerCase()), ...this.hidden()]);
    const found = (await Promise.all(moved(r.logs, acc.address).filter((a) => !have.has(a.toLowerCase())).map((a) => this.tokenAt(a)))).filter((t): t is Token => !!t);
    if (found.length) this.store([...this.stored(), ...found]);
    await this.loadTokens();
  }

  /** A call in words, with what a token call moves: "Send 5 USDC to 0x12…". */
  async describe(c: Call): Promise<string> {
    const t = c.data.length ? tokenCall(c.data) : null;
    const token = t ? await this.tokenAt(c.to) : null;
    if (!t || !token) return describeCall(c);
    const amt = (n: bigint) => (n >= 1n << 255n ? `unlimited ${token.symbol}` : `${formatUnits(n, token.decimals)} ${token.symbol}`);
    if (t.kind === "transfer") return `Send ${amt(t.amount)} to ${short(t.to)}`;
    if (t.kind === "approve") return t.amount ? `Let ${short(t.spender)} spend ${amt(t.amount)}` : `Stop ${short(t.spender)} spending ${token.symbol}`;
    return `Move ${amt(t.amount)} from ${short(t.from)} to ${short(t.to)}`;
  }

  // --- signing and sending ---

  /** Signs a hash with the Dabao, with `what` on the touch prompt. */
  private signer = (what: string) => async (h: Bytes) => {
    const d = this.device();
    if (!d) throw new Error(`The ${this.f.name} app isn’t running`);
    this.go("touch");
    session.touch = { what, hold: false };
    try {
      return await d.sign(
        h,
        () => ((session.touch = null), (this.signed = 0), this.go("sign")),
        (x) => (this.signed = x),
      );
    } finally {
      session.touch = null;
      this.signed = null;
      void this.loadUsage();
    }
  };

  /** Sends calls from the account: tries them, the Dabao signs, the wallet submits. The transaction's hash. */
  private async run(list: Call[], what: string): Promise<string> {
    const acc = this.account;
    if (!this.wallet) throw new Error("Connect a wallet to pay for gas");
    if (!acc) throw new Error(`Not set up on ${chainName(this.chainId)} yet`);
    this.go("check");
    const plan = await acc.plan(this.from, list).catch((e) => {
      throw new Error(`It would fail: ${said(e)}`);
    });
    const have = await acc.funds();
    if (have.balance + have.deposit < plan.need) throw new Error(`The account needs up to ${formatEth(plan.need)} ETH for this, with gas. Add funds first.`);
    let receipt: Receipt | undefined;
    const hash = await acc.send(this.from, plan, this.signer(what), (s, r) => (s === "mined" ? (receipt = r) : this.go(s)));
    this.funds = await acc.funds();
    if (receipt) void this.saw(receipt);
    return hash;
  }

  /** The page's own Send. */
  async send(list: Call[], what: string, done = list.length > 1 ? `Sent ${list.length} calls` : list[0].data.length ? "Sent" : `Sent ${formatEth(list[0].value)} ETH`): Promise<boolean> {
    this.busy = "send";
    this.begin("page", ["check", "touch", "sign", "wallet", "chain"]);
    try {
      this.end(done, await this.run(list, what));
      return true;
    } catch (e) {
      this.fail(said(e));
      if (this.account) this.funds = await this.account.funds().catch(() => this.funds);
      return false;
    } finally {
      this.busy = "";
    }
  }

  // --- apps, through WalletConnect ---

  saveProject(text: string): boolean {
    const id = text.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) {
      toasts.show("A project ID is 32 hex digits", "error");
      return false;
    }
    write(PROJECT, id);
    this.projectId = id;
    this.startWc();
    return true;
  }

  /** One client for the account; a new one if the account changes. */
  private startWc(): void {
    const address = this.address;
    if (this.wc && this.wc.account.toLowerCase() === address.toLowerCase()) return;
    this.stopWc();
    if (!address || !this.projectId) return;
    const w = new WalletConnect({
      projectId: this.projectId,
      account: address,
      metadata: { name: "Tiffin", description: "A post-quantum account on a Dabao", url: location.origin, icons: [`${location.origin}${import.meta.env.BASE_URL}icon-192.png`] },
      methods: METHODS,
      events: ["chainChanged", "accountsChanged"],
      storage: wcStorage(this.f),
    });
    w.onSessions = (s) => (this.sessions = s);
    w.onRelay = (up) => (this.wcUp = up);
    w.onProposal = (p) => {
      this.proposals = [...this.proposals.filter((x) => x.id !== p.id), p];
      this.tell(`p${p.id}`, `${p.peer.name} wants to connect`, "Connect it to your post-quantum account");
    };
    w.onRequest = (r) => void this.received(w, r);
    this.sessions = w.sessions;
    this.wc = w;
    this.toldChain = this.chainId;
    w.start().catch((e) => toasts.show(said(e), "error"));
  }

  private stopWc(): void {
    this.wc?.close();
    this.wc = null;
    this.wcUp = false;
    this.proposals = [];
    this.requests = [];
    this.sessions = [];
  }

  /** Tells the person an app waits: the sheet opens on any page, and a notification if they look elsewhere. */
  private tell(tag: string, title: string, body: string): void {
    this.later = false;
    attention.notify(`wc-${tag}`, title, body);
  }

  private untell(tag: string): void {
    attention.clear(`wc-${tag}`);
  }

  async pair(link: string): Promise<boolean> {
    void attention.allow();
    try {
      if (!this.wc) throw new Error("Not ready yet");
      await this.wc.pair(link.trim());
      return true;
    } catch (e) {
      toasts.show(said(e), "error");
      return false;
    }
  }

  async approveApp(p: Proposal): Promise<void> {
    this.proposals = this.proposals.filter((x) => x !== p);
    this.untell(`p${p.id}`);
    try {
      await this.wc?.approve(p, this.chainId ? [this.chainId] : []);
      toasts.show(`Connected to ${p.peer.name}`);
    } catch (e) {
      toasts.show(said(e), "error");
    }
  }

  rejectApp(p: Proposal): void {
    this.proposals = this.proposals.filter((x) => x !== p);
    this.untell(`p${p.id}`);
    void this.wc?.reject(p);
  }

  disconnectApp(topic: string): void {
    void this.wc?.disconnect(topic);
  }

  /** A request from an app: answered here if it only reads, otherwise kept for the person to approve. */
  private async received(w: WalletConnect, r: Request): Promise<void> {
    const p = (Array.isArray(r.params) ? r.params : []) as unknown[];
    const s = w.sessions.find((x) => x.topic === r.topic);
    try {
      switch (r.method) {
        case "eth_accounts":
        case "eth_requestAccounts":
          return await w.respond(r, [this.address]);
        case "eth_chainId":
          return await w.respond(r, hexChain(r.chainId || this.chainId || s?.chains[0] || 1));
        case "wallet_getCapabilities": {
          const ids = Array.isArray(p[1]) ? (p[1] as string[]).map(Number) : (s?.chains ?? [this.chainId]);
          return await w.respond(r, Object.fromEntries(ids.map((c) => [hexChain(c), { atomic: { status: "supported" } }])));
        }
        case "wallet_getCallsStatus": {
          const id = String(p[0]);
          const on = this.batches.get(id);
          if (!on) return await w.fail(r, { code: 5730, message: "Unknown bundle id" });
          const rec = on === this.chainId && this.chain ? await this.chain.receipt(id, 1).catch(() => null) : null;
          return await w.respond(r, { version: "2.0.0", id, chainId: hexChain(on), atomic: true, status: rec ? 200 : 100, receipts: rec ? [rec] : [] });
        }
        case "wallet_switchEthereumChain": {
          await this.onto(Number((p[0] as { chainId?: string })?.chainId));
          return await w.respond(r, null);
        }
      }
      if (!ASKS.has(r.method)) return await w.fail(r, { code: 10001, message: `Unsupported method: ${r.method}` });
      this.requests = [...this.requests, r];
      this.tell(`r${r.id}`, `${r.peer.name}: ${asks(r, this.address).title}`, "Approve it with the Dabao");
    } catch (e) {
      await w.fail(r, { code: -32000, message: said(e) }).catch(() => undefined);
    }
  }

  /** Requests that can go together with `r`: sends from the same app on the same chain. */
  together(r: Request): Request[] {
    if (!SENDS.has(r.method)) return [r];
    return this.requests.filter((x) => SENDS.has(x.method) && x.topic === r.topic && (x.chainId || this.chainId) === (r.chainId || this.chainId));
  }

  /** On chain `id` and set up there, with the wallet if `sending`; throws if it can't be. */
  private async ready(id: number, sending: boolean): Promise<void> {
    if (!this.wallet) await this.reconnect();
    if (sending && !this.wallet) throw new Error("Connect a wallet to pay for gas");
    await this.look();
    if (!this.chain) throw new Error("Not on a chain yet");
    if (id && id !== this.chainId) {
      this.go("switch");
      await this.onto(id);
    }
    if (!this.account) await this.refresh();
    if (!this.account) throw new Error(`Not set up on ${chainName(this.chainId)} yet`);
  }

  /** Does what apps asked: one request, or several sends from one app in one operation. */
  async approve(list: Request[]): Promise<void> {
    const w = this.wc;
    if (!w || !list.length) return;
    const [r] = list;
    this.busy = "send";
    this.requests = this.requests.filter((x) => !list.includes(x));
    for (const x of list) this.untell(`r${x.id}`);
    const what = list.length > 1 ? `${r.peer.name}: ${list.length} requests in one` : `${r.peer.name}: ${asks(r, this.address).title}`;
    const sending = SENDS.has(r.method);
    const away = !!r.chainId && r.chainId !== this.chainId;
    const steps: StepId[] = sending ? ["check", "touch", "sign", "wallet", "chain"] : ["touch", "sign"];
    this.begin("app", away ? ["switch", ...steps] : steps, list);
    let hash = "";
    try {
      await this.ready(r.chainId, sending);
      const acc = this.account!;
      const p = r.params as unknown[];
      if (r.method === "personal_sign") await w.respond(r, toHex(await acc.signHash(messageHash(messageBytes(String(p[0]))), this.signer(what))));
      else if (r.method === "eth_signTypedData_v4") await w.respond(r, toHex(await acc.signHash(typedDataHash(typedOf(r)), this.signer(what))));
      else {
        hash = await this.run(
          list.flatMap((x) => callsOf(x, this.address)),
          what,
        );
        for (const x of list) {
          if (x.method === "wallet_sendCalls") this.batches.set(hash, this.chainId);
          await w.respond(x, x.method === "wallet_sendCalls" ? { id: hash } : hash);
        }
      }
      this.end(sending ? `Sent for ${r.peer.name}` : `Signed for ${r.peer.name}`, hash);
    } catch (e) {
      const m = said(e);
      for (const x of list) await w.fail(x, m === "Cancelled in the wallet" ? ERRORS.rejected : { code: -32000, message: m }).catch(() => undefined);
      this.fail(m);
      if (this.account) this.funds = await this.account.funds().catch(() => this.funds);
    } finally {
      this.busy = "";
    }
  }

  reject(r: Request): void {
    this.requests = this.requests.filter((x) => x !== r);
    this.untell(`r${r.id}`);
    void this.wc?.fail(r, ERRORS.rejected);
  }
}

/** WalletConnect's storage for an app: its own key, so the two apps' clients don't share an identity. */
function wcStorage(f: PqFlavor): Pick<Storage, "getItem" | "setItem"> | undefined {
  if (typeof localStorage === "undefined") return undefined;
  if (f.wcStore === ETHPQ.wcStore) return localStorage;
  return { getItem: () => localStorage.getItem(f.wcStore), setItem: (_, v) => localStorage.setItem(f.wcStore, v) };
}

export type PqApp = EthPq;
export const ethpq = new EthPq(ETHPQ);
export const leanpq = new EthPq(LEANPQ);
/** Both apps, for what every page shows. */
export const pqApps = [ethpq, leanpq];
/** The app of an app id. */
export const pqOf = (appId: string): PqApp => pqApps.find((p) => p.f.appId === appId) ?? ethpq;
