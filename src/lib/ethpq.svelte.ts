// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ app, app-wide (tiffin docs/ethpq.md): the Dabao's post-quantum key, the browser wallet
// that submits and pays the gas, the smart account on the wallet's chain, and WalletConnect, which keeps
// hearing from apps on every page while this tab is open. The page (EthPqPanel) shows it and sends.

import { session, message } from "./session.svelte";
import { attention } from "./attention.svelte";
import type { AppView } from "./tiffin/core";
import { fromHex, fromUtf8, type Bytes } from "./tiffin/bytes";
import { messageBytes, messageHash, typedDataHash, type TypedData } from "./tiffin/eip712";
import {
  Chain,
  ETHPQ_APP_ID,
  EthPqDevice,
  PqAccount,
  chainName,
  findWallets,
  formatEth,
  isAddress,
  parseEth,
  toHex,
  type Call,
  type Funds,
  type Wallet,
} from "./tiffin/ethpq";
import { ERRORS, WalletConnect, type Proposal, type Request, type Session } from "./tiffin/walletconnect";
import { toasts } from "./ui/toast.svelte";

const ACCOUNTS = "tiffin.ethpq.accounts"; // public key -> the account's address (the same on every chain)
const WALLET = "tiffin.ethpq.wallet"; // the wallet last connected
const PROJECT = "tiffin.walletconnect.project";
const WC_STORE = "tiffin.walletconnect";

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
  app = $derived<AppView | null>(session.snapshot?.apps.find((a) => a.appId === ETHPQ_APP_ID && a.state === "running") ?? null);

  key = $state<Bytes | null>(null);
  making = $state<number | null>(null);
  keyError = $state("");
  private keyFor = "";
  private loading: Promise<Bytes | null> | null = null;

  wallets = $state<Wallet[] | null>(null);
  wallet = $state<Wallet | null>(null);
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
  step = $state("");
  /** how far the Dabao is with a signature */
  signed = $state<number | null>(null);
  lastTx = $state<{ hash: string; chainId: number } | null>(null);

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

  constructor() {
    if (typeof localStorage !== "undefined") this.projectId = (import.meta.env.VITE_WC_PROJECT_ID as string | undefined) || localStorage.getItem(PROJECT) || "";
  }

  private device(): EthPqDevice | null {
    const a = this.app;
    return a && session.connected ? new EthPqDevice(session.tiffin.t, `${a.appId}@${a.key}`) : null;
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
        this.setAddress(read<Record<string, string>>(ACCOUNTS, {})[toHex(k)] ?? "");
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

  private setAddress(a: string) {
    if (a === this.address) return;
    this.address = a;
    if (a && this.key) write(ACCOUNTS, { ...read<Record<string, string>>(ACCOUNTS, {}), [toHex(this.key)]: a });
    this.startWc();
  }

  /** Starts again what ran when the site was last open: WalletConnect if apps are connected, and the wallet
   * it used, if it still lets this site in without asking. */
  async resume(): Promise<void> {
    if (!this.app || this.wc) return;
    const s = read<{ sessions?: unknown[] }>(WC_STORE, {});
    if (!s.sessions?.length) return;
    if (await this.loadKey()) void this.reconnect();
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
    const name = localStorage.getItem(WALLET);
    if (this.wallet || !name) return;
    await this.findWallets();
    const w = this.wallets?.find((x) => x.name === name);
    if (w) await this.connect(w, false).catch(() => undefined);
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
      write(WALLET, w.name);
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
    this.wallet = this.chain = this.account = null;
    this.from = "";
    this.missing = this.funds = null;
    try {
      localStorage.removeItem(WALLET);
    } catch {
      /* no storage */
    }
  }

  async refresh(): Promise<void> {
    const c = this.chain;
    if (!c) return;
    try {
      const id = await c.id();
      // the same chain keeps what is shown until it is known again, or the chain doesn't answer
      if (id !== this.chainId) {
        this.account = null;
        this.funds = this.missing = null;
      }
      this.chainId = id;
      this.chainError = "";
      this.missing = (await PqAccount.missing(c)).length;
      const key = this.key ?? (await this.loadKey());
      if (!this.missing && key) {
        this.account = await PqAccount.of(c, key);
        this.setAddress(this.account.address);
        this.funds = await this.account.funds();
      }
    } catch (e) {
      this.chainError = `${this.chainId ? `Your wallet can’t reach ${chainName(this.chainId)}` : "Your wallet’s network isn’t answering"}: ${said(e)}`;
      toasts.show(this.chainError, "error");
    }
    if (this.wc && this.chainId && this.chainId !== this.toldChain) {
      if (this.toldChain) void this.wc.chainChanged(this.chainId);
      this.toldChain = this.chainId;
    }
  }

  async switchTo(id: number): Promise<void> {
    try {
      await this.chain?.switchTo(id);
      await this.refresh();
    } catch (e) {
      toasts.show(said(e), "error");
    }
  }

  async setup(): Promise<void> {
    const c = this.chain;
    if (!c) return;
    this.busy = "setup";
    try {
      await PqAccount.deploy(c, this.from, (name, i, n) => (this.step = `Confirm ${i + 1} of ${n} in your wallet: ${name}`));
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
    if (!c || !acc) return false;
    this.busy = "fund";
    try {
      const value = parseEth(amount);
      this.step = "Confirm in your wallet";
      const hash = await c.send({ from: this.from, to: acc.address, value });
      this.step = "Waiting for the chain";
      await c.receipt(hash);
      this.funds = await acc.funds();
      toasts.show(`Added ${formatEth(value)} ETH`);
      return true;
    } catch (e) {
      toasts.show(said(e), "error");
      return false;
    } finally {
      this.busy = "";
      this.step = "";
    }
  }

  // --- signing and sending ---

  /** Signs a hash with the Dabao, with `what` on the touch prompt. */
  private signer = (what: string) => async (h: Bytes) => {
    const d = this.device();
    if (!d) throw new Error("The Ethereum PQ app isn’t running");
    this.step = "";
    session.touch = { what, hold: false };
    try {
      return await d.sign(
        h,
        () => ((session.touch = null), (this.signed = 0), (this.step = "Signing")),
        (x) => (this.signed = x),
      );
    } finally {
      session.touch = null;
      this.signed = null;
    }
  };

  /** Sends calls from the account: tries them, the Dabao signs, the wallet submits. The transaction's hash. */
  private async run(list: Call[], what: string): Promise<string> {
    const acc = this.account;
    if (!acc) throw new Error(`Not set up on ${chainName(this.chainId)} yet`);
    this.step = "Trying it on the chain";
    const plan = await acc.plan(this.from, list).catch((e) => {
      throw new Error(`It would fail: ${said(e)}`);
    });
    const have = await acc.funds();
    if (have.balance + have.deposit < plan.need) throw new Error(`The account needs up to ${formatEth(plan.need)} ETH for this, with gas. Add funds first.`);
    const hash = await acc.send(this.from, plan, this.signer(what), () => (this.step = "Confirm in your wallet, then wait for the chain"));
    this.lastTx = { hash, chainId: this.chainId };
    this.funds = await acc.funds();
    return hash;
  }

  /** The page's own Send. */
  async send(list: Call[], what: string): Promise<boolean> {
    this.busy = "send";
    this.lastTx = null;
    try {
      await this.run(list, what);
      toasts.show(list.length > 1 ? `Sent ${list.length} calls` : list[0].data.length ? "Sent" : `Sent ${formatEth(list[0].value)} ETH`);
      return true;
    } catch (e) {
      toasts.show(said(e), "error");
      if (this.account) this.funds = await this.account.funds().catch(() => this.funds);
      return false;
    } finally {
      this.busy = "";
      this.step = "";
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
          const to = Number((p[0] as { chainId?: string })?.chainId);
          if (!this.chain) throw new Error("No wallet connected");
          await this.chain.switchTo(to);
          await this.refresh();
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

  /** The wallet on `id`, connected and set up; throws if it can't be. */
  private async ready(id: number): Promise<void> {
    if (!this.chain) await this.reconnect();
    if (!this.chain) throw new Error("Connect your wallet first");
    if (id && id !== this.chainId) {
      this.step = `Switch your wallet to ${chainName(id)}`;
      await this.chain.switchTo(id);
      await this.refresh();
      if (this.chainId !== id) throw new Error(`Your wallet isn’t on ${chainName(id)}`);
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
    this.lastTx = null;
    this.requests = this.requests.filter((x) => !list.includes(x));
    for (const x of list) this.untell(`r${x.id}`);
    const what = list.length > 1 ? `${r.peer.name}: ${list.length} requests in one` : `${r.peer.name}: ${asks(r, this.address).title}`;
    try {
      await this.ready(r.chainId);
      const acc = this.account!;
      const p = r.params as unknown[];
      if (r.method === "personal_sign") await w.respond(r, toHex(await acc.signHash(messageHash(messageBytes(String(p[0]))), this.signer(what))));
      else if (r.method === "eth_signTypedData_v4") await w.respond(r, toHex(await acc.signHash(typedDataHash(typedOf(r)), this.signer(what))));
      else {
        const hash = await this.run(
          list.flatMap((x) => callsOf(x, this.address)),
          what,
        );
        for (const x of list) {
          if (x.method === "wallet_sendCalls") this.batches.set(hash, this.chainId);
          await w.respond(x, x.method === "wallet_sendCalls" ? { id: hash } : hash);
        }
      }
      toasts.show(SENDS.has(r.method) ? `Sent for ${r.peer.name}` : `Signed for ${r.peer.name}`);
    } catch (e) {
      const m = said(e);
      for (const x of list) await w.fail(x, m === "Cancelled in the wallet" ? ERRORS.rejected : { code: -32000, message: m }).catch(() => undefined);
      toasts.show(m, "error");
      if (this.account) this.funds = await this.account.funds().catch(() => this.funds);
    } finally {
      this.busy = "";
      this.step = "";
    }
  }

  reject(r: Request): void {
    this.requests = this.requests.filter((x) => x !== r);
    this.untell(`r${r.id}`);
    void this.wc?.fail(r, ERRORS.rejected);
  }
}

export const ethpq = new EthPq();
