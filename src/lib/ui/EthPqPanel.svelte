<script lang="ts">
  // The ethpq app: the Dabao's post-quantum key, and a smart account on the browser wallet's chain that
  // only that key can spend from (tiffin docs/ethpq.md). The wallet submits and pays the gas; the
  // account pays it back.
  import { onDestroy } from "svelte";
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import type { Bytes } from "../tiffin/bytes";
  import {
    Chain,
    EthPqDevice,
    PqAccount,
    SEPOLIA,
    chainName,
    explorer,
    findWallets,
    formatEth,
    isAddress,
    parseEth,
    toHex,
    type Call,
    type Funds,
    type Wallet,
  } from "../tiffin/ethpq";
  import { calldata, canonical, lookUp, parseType, parseValue, signature, type AbiFunction } from "../tiffin/abi";
  import { fromHex, fromUtf8 } from "../tiffin/bytes";
  import { messageBytes, messageHash, typedDataHash, type TypedData } from "../tiffin/eip712";
  import { ERRORS, WalletConnect, type Proposal, type Request, type Session } from "../tiffin/walletconnect";
  import { toasts } from "./toast.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";
  import QrScan from "./QrScan.svelte";

  let { app }: { app: AppView } = $props();

  const device = $derived(new EthPqDevice(session.tiffin.t, `${app.appId}@${app.key}`));

  let key = $state<Bytes | null>(null);
  let making = $state<number | null>(null);
  let keyError = $state("");

  let wallets = $state<Wallet[] | null>(null);
  let wallet = $state<Wallet | null>(null);
  let chain = $state<Chain | null>(null);
  let chainId = $state(0);
  let from = $state("");
  let missing = $state<number | null>(null);
  let chainError = $state("");
  let account = $state<PqAccount | null>(null);
  /** the account's address, the same on every chain: kept while the chain changes */
  let pqAddress = $state("");
  let funds = $state<Funds | null>(null);

  let busy = $state<"" | "connect" | "setup" | "fund" | "send">("");
  let step = $state("");
  let signed = $state<number | null>(null);
  let fundAmount = $state("0.01");
  /** One call of what is sent, as typed in. */
  interface CallForm {
    to: string;
    eth: string;
    /** what is at `to`, once looked at */
    what: "" | "looking" | "account" | "verified" | "unverified" | "error";
    name: string;
    functions: AbiFunction[];
    /** the chosen function's signature, or "" for call data typed in */
    fn: string;
    args: string[];
    data: string;
  }
  const newCall = (to = ""): CallForm => ({ to, eth: "", what: "", name: "", functions: [], fn: "", args: [], data: "" });
  let calls = $state<CallForm[]>([newCall()]);
  let lastTx = $state<{ hash: string; chainId: number } | null>(null);
  let copied = $state("");

  $effect(() => {
    void app.key;
    key = null;
    keyError = "";
    device.key((d) => (making = d)).then(
      (k) => ((key = k), (making = null)),
      (e) => ((keyError = message(e)), (making = null)),
    );
  });

  $effect(() => {
    void findWallets().then((w) => (wallets = w));
  });

  /** A wallet's error, in words. */
  function said(e: unknown): string {
    const x = e as { code?: number; message?: string } | null;
    if (x?.code === 4001) return "Cancelled in the wallet";
    if (x && typeof x === "object" && "message" in x && typeof x.message === "string" && !(e instanceof Error)) return x.message;
    return message(e);
  }

  const onAccounts = (a: unknown) => {
    from = (a as string[])[0] ?? "";
    if (!from) disconnect();
  };
  const onChain = () => void refresh();

  function disconnect() {
    wallet?.provider.removeListener?.("accountsChanged", onAccounts);
    wallet?.provider.removeListener?.("chainChanged", onChain);
    wallet = chain = account = null;
    from = pqAddress = "";
    missing = funds = null;
  }
  onDestroy(disconnect);

  async function connect(w: Wallet) {
    busy = "connect";
    try {
      const c = new Chain(w.provider);
      from = (await c.accounts(true))[0] ?? "";
      if (!from) throw new Error("The wallet has no account");
      wallet = w;
      chain = c;
      w.provider.on?.("accountsChanged", onAccounts);
      w.provider.on?.("chainChanged", onChain);
      if (!calls[0].to) calls[0].to = from;
      await refresh();
    } catch (e) {
      toasts.show(said(e), "error");
    } finally {
      busy = "";
    }
  }

  async function refresh() {
    if (!chain) return;
    const c = chain;
    chainError = "";
    account = null;
    funds = missing = null;
    try {
      chainId = await c.id();
      missing = (await PqAccount.missing(c)).length;
      if (!missing && key) {
        account = await PqAccount.of(c, key);
        pqAddress = account.address;
        funds = await account.funds();
      }
      for (const x of calls) x.what = "";
      calls.forEach((_, i) => void inspect(i));
    } catch (e) {
      chainError = said(e);
    }
  }

  $effect(() => {
    if (key && chain && missing === 0 && !account) void refresh();
  });

  async function switchToSepolia() {
    try {
      await chain?.switchTo(SEPOLIA);
      await refresh();
    } catch (e) {
      toasts.show(said(e), "error");
    }
  }

  async function setup() {
    if (!chain) return;
    busy = "setup";
    try {
      await PqAccount.deploy(chain, from, (name, i, n) => (step = `Confirm ${i + 1} of ${n} in your wallet: ${name}`));
      toasts.show(`Ready on ${chainName(chainId)}`);
      await refresh();
    } catch (e) {
      toasts.show(said(e), "error");
    } finally {
      busy = "";
      step = "";
    }
  }

  async function fund() {
    if (!chain || !account) return;
    busy = "fund";
    try {
      const value = parseEth(fundAmount);
      step = "Confirm in your wallet";
      const hash = await chain.send({ from, to: account.address, value });
      step = "Waiting for the chain";
      await chain.receipt(hash);
      funds = await account.funds();
      toasts.show(`Added ${formatEth(value)} ETH`);
    } catch (e) {
      toasts.show(said(e), "error");
    } finally {
      busy = "";
      step = "";
    }
  }

  /** Looks at what is at a call's address: an account, or a contract, verified on Sourcify or not. */
  async function inspect(i: number) {
    const x = calls[i];
    const to = x.to.trim();
    if (!chain || !isAddress(to)) {
      x.what = "";
      return;
    }
    x.what = "looking";
    try {
      if (!(await chain.code(to))) {
        Object.assign(x, { what: "account", functions: [], fn: "", name: "" });
        return;
      }
      const v = await lookUp(chainId, to).catch(() => null);
      if (x.to.trim() !== to) return;
      if (v && v.functions.length) Object.assign(x, { what: "verified", name: v.name, functions: v.functions, fn: x.fn && v.functions.some((f) => signature(f) === x.fn) ? x.fn : "" });
      else Object.assign(x, { what: "unverified", name: v?.name ?? "", functions: [], fn: "" });
    } catch {
      x.what = "error";
    }
  }

  const fnOf = (x: CallForm) => x.functions.find((f) => signature(f) === x.fn);

  /** A call from its form; throws with what is wrong. */
  function callOf(x: CallForm, n: number): Call {
    const where = calls.length > 1 ? `Call ${n + 1}: ` : "";
    try {
      if (!isAddress(x.to)) throw new Error("Enter the address, 0x and 40 hex digits");
      const value = x.eth.trim() ? parseEth(x.eth) : 0n;
      const f = fnOf(x);
      if (f) {
        if (value && f.stateMutability !== "payable") throw new Error(`${f.name} takes no ETH`);
        const inputs = f.inputs ?? [];
        const values = inputs.map((p, i) => {
          try {
            return parseValue(parseType(canonical(p)), x.args[i] ?? "");
          } catch (e) {
            throw new Error(`${p.name || `argument ${i + 1}`}: ${message(e)}`);
          }
        });
        return { to: x.to.trim(), value, data: calldata(signature(f), values) };
      }
      const d = x.data.trim().replace(/^0x/i, "");
      if (x.what !== "account" && d === "" && x.what !== "") {
        if (!value) throw new Error("Choose a function, or enter call data");
      }
      return { to: x.to.trim(), value, data: d ? fromHex(d) : new Uint8Array() };
    } catch (e) {
      throw new Error(where + message(e));
    }
  }

  /** What the touch is for, in a few words. */
  function describe(list: Call[]): string {
    if (list.length > 1) return `${list.length} calls`;
    const [c] = list;
    const f = fnOf(calls[0]);
    if (f) return `${f.name} on ${calls[0].name || c.to.slice(0, 10)}`;
    return c.data.length ? `A call to ${c.to.slice(0, 10)}…` : `Send ${formatEth(c.value)} ETH`;
  }

  /** Signs a hash with the Dabao, with `what` on the touch prompt. */
  const signer = (what: string) => async (h: Bytes) => {
    step = "";
    session.touch = { what, hold: false };
    try {
      return await device.sign(
        h,
        () => ((session.touch = null), (signed = 0), (step = "Signing")),
        (d) => (signed = d),
      );
    } finally {
      session.touch = null;
      signed = null;
    }
  };

  /** Sends calls from the account: tries them, the Dabao signs, the wallet submits. The transaction's hash. */
  async function run(acc: PqAccount, list: Call[], what: string): Promise<string> {
    step = "Trying it on the chain";
    const plan = await acc.plan(from, list).catch((e) => {
      throw new Error(`It would fail: ${said(e)}`);
    });
    const have = await acc.funds();
    if (have.balance + have.deposit < plan.need) throw new Error(`The account needs up to ${formatEth(plan.need)} ETH for this, with gas. Add funds first.`);
    const hash = await acc.send(from, plan, signer(what), () => (step = "Confirm in your wallet, then wait for the chain"));
    lastTx = { hash, chainId };
    funds = await acc.funds();
    return hash;
  }

  async function send() {
    if (!chain || !account) return;
    const acc = account;
    busy = "send";
    lastTx = null;
    try {
      const list = calls.map(callOf);
      await run(acc, list, describe(list));
      toasts.show(list.length > 1 ? `Sent ${list.length} calls` : list[0].data.length ? "Sent" : `Sent ${formatEth(list[0].value)} ETH`);
    } catch (e) {
      toasts.show(said(e), "error");
      funds = await acc.funds().catch(() => funds);
    } finally {
      busy = "";
      step = "";
    }
  }

  // --- apps, through WalletConnect ---

  const PROJECT_KEY = "tiffin.walletconnect.project";
  let projectId = $state((import.meta.env.VITE_WC_PROJECT_ID as string | undefined) || (typeof localStorage !== "undefined" ? localStorage.getItem(PROJECT_KEY) : "") || "");
  let projectText = $state("");
  let wc = $state<WalletConnect | null>(null);
  let wcUp = $state(false);
  let wcLink = $state("");
  let scanning = $state(false);
  let proposals = $state<Proposal[]>([]);
  let requests = $state<Request[]>([]);
  let apps = $state<Session[]>([]);
  /** wallet_sendCalls' ids: the transaction and its chain */
  const batches = new Map<string, number>();

  const METHODS = ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4", "wallet_sendCalls", "wallet_getCallsStatus", "wallet_getCapabilities", "wallet_switchEthereumChain", "eth_accounts", "eth_requestAccounts", "eth_chainId"];
  const ASKS = new Set(["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4", "wallet_sendCalls"]);

  // one client for the account (its address is the same on every chain)
  $effect(() => {
    const address = pqAddress;
    if (!address || !projectId) return;
    const w = new WalletConnect({
      projectId,
      account: address,
      metadata: { name: "Tiffin", description: "A post-quantum account on a Dabao", url: location.origin, icons: [`${location.origin}${import.meta.env.BASE_URL}icon-192.png`] },
      methods: METHODS,
      events: ["chainChanged", "accountsChanged"],
    });
    w.onSessions = (s) => (apps = s);
    w.onRelay = (up) => (wcUp = up);
    w.onProposal = (p) => (proposals = [...proposals.filter((x) => x.id !== p.id), p]);
    w.onRequest = (r) => void received(w, r);
    apps = w.sessions;
    wc = w;
    w.start().catch((e) => toasts.show(said(e), "error"));
    return () => {
      w.close();
      wc = null;
      wcUp = false;
      proposals = [];
      requests = [];
    };
  });

  // apps on the wallet's chain hear when it changes
  let toldChain = 0;
  $effect(() => {
    if (wc && chainId && chainId !== toldChain) {
      if (toldChain) void wc.chainChanged(chainId);
      toldChain = chainId;
    }
  });

  function saveProject() {
    const id = projectText.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) {
      toasts.show("A project ID is 32 hex digits", "error");
      return;
    }
    localStorage.setItem(PROJECT_KEY, id);
    projectId = id;
  }

  async function pair(link = wcLink) {
    try {
      await wc?.pair(link);
      wcLink = "";
      scanning = false;
    } catch (e) {
      toasts.show(said(e), "error");
    }
  }

  async function approveApp(p: Proposal) {
    proposals = proposals.filter((x) => x !== p);
    try {
      await wc?.approve(p, [chainId]);
      toasts.show(`Connected to ${p.peer.name}`);
    } catch (e) {
      toasts.show(said(e), "error");
    }
  }

  function rejectApp(p: Proposal) {
    proposals = proposals.filter((x) => x !== p);
    void wc?.reject(p);
  }

  const hexChain = (n: number) => "0x" + n.toString(16);

  /** A request from an app: answered here if it only reads, otherwise listed for the owner. */
  async function received(w: WalletConnect, r: Request) {
    const p = (Array.isArray(r.params) ? r.params : []) as unknown[];
    const session = w.sessions.find((s) => s.topic === r.topic);
    try {
      switch (r.method) {
        case "eth_accounts":
        case "eth_requestAccounts":
          return await w.respond(r, [pqAddress]);
        case "eth_chainId":
          return await w.respond(r, hexChain(r.chainId || chainId));
        case "wallet_getCapabilities": {
          const ids = Array.isArray(p[1]) ? (p[1] as string[]).map(Number) : (session?.chains ?? [chainId]);
          return await w.respond(r, Object.fromEntries(ids.map((c) => [hexChain(c), { atomic: { status: "supported" } }])));
        }
        case "wallet_getCallsStatus": {
          const id = String(p[0]);
          const on = batches.get(id);
          if (!on || !chain) return await w.fail(r, { code: 5730, message: "Unknown bundle id" });
          const rec = on === chainId ? await chain.receipt(id, 1).catch(() => null) : null;
          return await w.respond(r, { version: "2.0.0", id, chainId: hexChain(on), atomic: true, status: rec ? 200 : 100, receipts: rec ? [rec] : [] });
        }
        case "wallet_switchEthereumChain": {
          const to = Number((p[0] as { chainId?: string })?.chainId);
          await chain?.switchTo(to);
          await refresh();
          return await w.respond(r, null);
        }
      }
      if (!ASKS.has(r.method)) return await w.fail(r, { code: 10001, message: `Unsupported method: ${r.method}` });
      requests = [...requests, r];
    } catch (e) {
      await w.fail(r, { code: -32000, message: said(e) }).catch(() => undefined);
    }
  }

  /** A transaction an app asks for, as a call. */
  function txCall(t: { to?: string; value?: string; data?: string; from?: string } | undefined): Call {
    if (!t?.to || !isAddress(t.to)) throw new Error("The app asked to make a contract; the account can’t");
    if (t.from && t.from.toLowerCase() !== pqAddress.toLowerCase()) throw new Error("The app asked for another account");
    return { to: t.to, value: t.value ? BigInt(t.value) : 0n, data: t.data && t.data !== "0x" ? fromHex(t.data.slice(2)) : new Uint8Array() };
  }

  function typedOf(r: Request): TypedData {
    const t = (r.params as unknown[])[1];
    return (typeof t === "string" ? JSON.parse(t) : t) as TypedData;
  }

  /** What a request asks, in a few words, and what it shows. */
  function asks(r: Request): { title: string; detail: string } {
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
      const list = r.method === "wallet_sendCalls" ? ((p[0] as { calls?: unknown[] })?.calls ?? []) : [p[0]];
      if (list.length !== 1) return { title: `${list.length} calls`, detail: "" };
      const c = txCall({ ...(list[0] as object), from: undefined });
      const eth = c.value ? `${formatEth(c.value)} ETH` : "";
      return c.data.length ? { title: `A call to ${short(c.to)}${eth ? ` with ${eth}` : ""}`, detail: toHex(c.data.subarray(0, 4)) } : { title: `Send ${eth || "0 ETH"} to ${short(c.to)}`, detail: "" };
    } catch (e) {
      return { title: r.method, detail: message(e) };
    }
  }

  /** Does what an app asked, on the chain it asked for. */
  async function approveRequest(r: Request) {
    const w = wc;
    if (!w || !chain) return;
    busy = "send";
    lastTx = null;
    requests = requests.filter((x) => x !== r);
    const what = `${r.peer.name}: ${asks(r).title}`;
    try {
      if (r.chainId && r.chainId !== chainId) {
        step = `Switch your wallet to ${chainName(r.chainId)}`;
        await chain.switchTo(r.chainId);
        await refresh();
        if (chainId !== r.chainId) throw new Error(`Your wallet isn’t on ${chainName(r.chainId)}`);
      }
      const acc = account;
      if (!acc) throw new Error(`Not set up on ${chainName(chainId)} yet`);
      const p = r.params as unknown[];
      let result: unknown;
      if (r.method === "personal_sign") result = toHex(await acc.signHash(messageHash(messageBytes(String(p[0]))), signer(what)));
      else if (r.method === "eth_signTypedData_v4") result = toHex(await acc.signHash(typedDataHash(typedOf(r)), signer(what)));
      else if (r.method === "eth_sendTransaction") result = await run(acc, [txCall(p[0] as object)], what);
      else {
        const b = p[0] as { calls?: { to?: string; value?: string; data?: string }[]; from?: string };
        const hash = await run(acc, (b?.calls ?? []).map((c) => txCall({ ...c, from: b.from })), what);
        batches.set(hash, chainId);
        result = { id: hash };
      }
      await w.respond(r, result);
      toasts.show(r.method === "personal_sign" || r.method === "eth_signTypedData_v4" ? `Signed for ${r.peer.name}` : `Sent for ${r.peer.name}`);
    } catch (e) {
      const m = said(e);
      await w.fail(r, m === "Cancelled in the wallet" ? ERRORS.rejected : { code: -32000, message: m }).catch(() => undefined);
      toasts.show(m, "error");
      if (account) funds = await account.funds().catch(() => funds);
    } finally {
      busy = "";
      step = "";
    }
  }

  function rejectRequest(r: Request) {
    requests = requests.filter((x) => x !== r);
    void wc?.fail(r, ERRORS.rejected);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = text;
      setTimeout(() => (copied = ""), 1600);
    } catch {
      /* select it instead */
    }
  }

  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
</script>

{#snippet copyButton(text: string, label: string)}
  <button class="btn sm" class:done={copied === text} onclick={() => copy(text)} aria-label="Copy {label}">
    <Icon name={copied === text ? "check" : "copy"} size={14} />
  </button>
{/snippet}

<h2 class="group-title">
  Post-quantum key
  <InfoTip>leanSPHINCS (EIP-8141): hash-based, nothing for a quantum computer to break. For test networks: the scheme is a draft and the contract an example.</InfoTip>
</h2>
<div class="group">
  <div class="row">
    <span class="row-ico"><Icon name="key" /></span>
    {#if key}
      <span class="row-text"><code class="addr">{toHex(key)}</code></span>
      <span class="row-end">{@render copyButton(toHex(key), "the public key")}</span>
    {:else if keyError}
      <span class="row-text danger-text">{keyError}</span>
    {:else}
      <span class="row-text muted">{making ? `Making the key … ${Math.round(making * 100)}%` : "Loading…"}</span>
    {/if}
  </div>
</div>

<h2 class="group-title">
  Wallet
  <InfoTip>Your wallet sends the account’s transactions and pays their gas; the account pays it back. Only the Dabao can spend from the account.</InfoTip>
</h2>
{#if !wallet}
  <div class="group">
    {#if wallets === null}
      <div class="row"><span class="row-ico"><span class="spinner"></span></span><span class="row-text muted">Looking for wallets…</span></div>
    {:else if !wallets.length}
      <div class="row">
        <span class="row-ico"><Icon name="wallet" /></span>
        <span class="row-text"><span>No wallet in this browser</span><span class="sub">Install one such as MetaMask or Rabby, then reload</span></span>
      </div>
    {:else}
      {#each wallets as w (w.name)}
        <div class="row">
          <span class="row-ico">
            {#if w.icon}<img src={w.icon} alt="" width="20" height="20" />{:else}<Icon name="wallet" />{/if}
          </span>
          <span class="row-text">{w.name}</span>
          <span class="row-end">
            <button class="btn sm primary" onclick={() => connect(w)} disabled={busy === "connect"}>Connect</button>
          </span>
        </div>
      {/each}
    {/if}
  </div>
{:else}
  <div class="group">
    <div class="row">
      <span class="row-ico"><Icon name="wallet" /></span>
      <span class="row-text">
        <code class="addr">{from}</code>
        <span class="sub">{wallet.name} · {chainName(chainId)}</span>
      </span>
      <span class="row-end">
        {#if chainId !== SEPOLIA}<button class="btn sm" onclick={switchToSepolia}>Use Sepolia</button>{/if}
        <button class="btn sm" onclick={disconnect} aria-label="Disconnect the wallet"><Icon name="logout" size={14} /></button>
      </span>
    </div>
  </div>

  {#if chainError}
    <div class="callout danger"><Icon name="alert" /><span>{chainError}</span></div>
  {:else if missing}
    <div class="callout">
      <Icon name="info" />
      <span>Not set up on {chainName(chainId)} yet. It takes {missing} transactions from your wallet, once for everyone on this chain.</span>
    </div>
    <button class="btn primary" onclick={setup} disabled={!!busy}>{busy === "setup" ? "Setting up…" : `Set up on ${chainName(chainId)}`}</button>
  {:else if account}
    <h2 class="group-title">
      Account
      <InfoTip>A smart account (ERC-4337, ethlabs-org/PQAI-Accounts) with no elliptic-curve key. It has the same address on every chain; it is made with its first send.</InfoTip>
    </h2>
    <div class="group">
      <div class="row">
        <span class="row-ico"><Icon name="shield" /></span>
        <span class="row-text">
          <code class="addr">{account.address}</code>
          <span class="sub">
            {#if !funds}…{:else}{formatEth(funds.balance + funds.deposit)} ETH{#if funds.deposit}<span class="faint">{" · "}{formatEth(funds.deposit)} of it held for gas</span>{/if}{/if}
          </span>
        </span>
        <span class="row-end">
          {@render copyButton(account.address, "the account's address")}
          {#if explorer(chainId, "address", account.address)}
            <a class="btn sm" href={explorer(chainId, "address", account.address)} target="_blank" rel="noopener" aria-label="Open in the explorer"><Icon name="external" size={14} /></a>
          {/if}
        </span>
      </div>
    </div>

    <div class="form">
      <label class="field" for="pq-fund">
        Add funds from your wallet
        <span class="inline">
          <input id="pq-fund" type="text" inputmode="decimal" autocomplete="off" bind:value={fundAmount} />
          <span class="unit">ETH</span>
          <button class="btn" onclick={fund} disabled={!!busy}>{busy === "fund" ? "Adding…" : "Add"}</button>
        </span>
      </label>
    </div>

    <h2 class="group-title">
      Send
      <InfoTip>Contracts verified on Sourcify (sourcify.dev) show their functions; this page asks it about each address. More than one call go together, and none happens if one fails.</InfoTip>
    </h2>
    {#each calls as x, i (i)}
      <div class="call">
        {#if calls.length > 1}
          <div class="call-head">
            <span class="faint small">Call {i + 1}</span>
            <button class="btn sm" onclick={() => calls.splice(i, 1)} aria-label="Remove call {i + 1}"><Icon name="x" size={14} /></button>
          </div>
        {/if}
        <label class="field" for="pq-to-{i}">
          To
          <input id="pq-to-{i}" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={x.to} placeholder="0x…" oninput={() => void inspect(i)} />
          <span class="hint">
            {#if x.what === "looking"}Looking it up…
            {:else if x.what === "account"}An account
            {:else if x.what === "verified"}{x.name}, verified on Sourcify
            {:else if x.what === "unverified"}A contract{x.name ? ` (${x.name})` : ""} not verified on Sourcify: enter call data
            {:else if x.what === "error"}Couldn’t look it up{/if}
          </span>
        </label>
        {#if x.what === "verified"}
          <label class="field" for="pq-fn-{i}">
            Function
            <select id="pq-fn-{i}" bind:value={x.fn} onchange={() => (x.args = [])}>
              <option value="">Call data, typed in</option>
              {#each x.functions as f (signature(f))}<option value={signature(f)}>{signature(f)}</option>{/each}
            </select>
          </label>
        {/if}
        {#if fnOf(x)}
          {#each fnOf(x)?.inputs ?? [] as p, j (j)}
            <label class="field" for="pq-arg-{i}-{j}">
              <span>{p.name || `Argument ${j + 1}`} <span class="faint mono small">{canonical(p)}</span></span>
              <input id="pq-arg-{i}-{j}" type="text" autocomplete="off" spellcheck="false" class:mono={canonical(p) !== "string"} bind:value={x.args[j]} placeholder={canonical(p).endsWith("]") || canonical(p).startsWith("(") ? "[…] in JSON" : ""} />
            </label>
          {/each}
        {:else if x.what === "verified" || x.what === "unverified"}
          <label class="field" for="pq-data-{i}">
            Call data
            <textarea id="pq-data-{i}" rows="2" class="mono" spellcheck="false" bind:value={x.data} placeholder="0x…"></textarea>
          </label>
        {/if}
        {#if x.what !== "verified" || !fnOf(x) || fnOf(x)?.stateMutability === "payable"}
          <label class="field" for="pq-eth-{i}">
            Amount
            <span class="inline">
              <input id="pq-eth-{i}" type="text" inputmode="decimal" autocomplete="off" bind:value={x.eth} placeholder="0" />
              <span class="unit">ETH</span>
            </span>
          </label>
        {/if}
      </div>
    {/each}
    <div class="actions">
      <button class="btn" onclick={() => calls.push(newCall())} disabled={!!busy}><Icon name="plus" size={14} /> Add a call</button>
      <button class="btn primary" onclick={send} disabled={!!busy || !key}>{busy === "send" ? "Sending…" : "Send with the Dabao"}</button>
    </div>
  {/if}
{/if}

{#if wallet && pqAddress}
  <h2 class="group-title">
    Apps
    <InfoTip>Connect the account to Ethereum apps with WalletConnect. Their requests come here while this page is open, and the Dabao signs them.</InfoTip>
  </h2>
  {#if !projectId}
    <div class="form">
      <label class="field" for="pq-project">
        WalletConnect project ID
        <span class="inline">
          <input id="pq-project" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={projectText} placeholder="32 hex digits" />
          <button class="btn" onclick={saveProject}>Save</button>
        </span>
        <span class="hint">Free at <a class="link" href="https://dashboard.walletconnect.com" target="_blank" rel="noopener">walletconnect.com</a></span>
      </label>
    </div>
  {:else}
    {#each proposals as p (p.id)}
      <div class="call" role="group" aria-label="{p.peer.name} wants to connect">
        <span><strong>{p.peer.name}</strong> wants to connect</span>
        <span class="faint small">{p.peer.url}{p.chains.length ? ` · ${p.chains.map(chainName).join(", ")}` : ""}</span>
        {#if p.unsupported}<span class="danger-text">{p.unsupported}</span>{/if}
        <div class="actions">
          <button class="btn" onclick={() => rejectApp(p)}>Reject</button>
          <button class="btn primary" onclick={() => approveApp(p)} disabled={!!p.unsupported}>Connect</button>
        </div>
      </div>
    {/each}
    {#each requests as r (r.topic + r.id)}
      {@const a = asks(r)}
      <div class="call" role="group" aria-label="Request from {r.peer.name}">
        <span><strong>{r.peer.name}</strong>: {a.title}</span>
        <span class="faint small">{chainName(r.chainId || chainId)}</span>
        {#if a.detail}<pre class="detail">{a.detail}</pre>{/if}
        <div class="actions">
          <button class="btn" onclick={() => rejectRequest(r)} disabled={busy === "send"}>Reject</button>
          <button class="btn primary" onclick={() => approveRequest(r)} disabled={!!busy || !key}>Approve with the Dabao</button>
        </div>
      </div>
    {/each}
    {#if apps.length}
      <div class="group">
        {#each apps as x (x.topic)}
          <div class="row">
            <span class="row-ico"><Icon name="link" /></span>
            <span class="row-text"><span>{x.peer.name}</span><span class="sub">{x.peer.url}{wcUp ? "" : " · connecting…"}</span></span>
            <span class="row-end">
              <button class="btn sm" onclick={() => wc?.disconnect(x.topic)} aria-label="Disconnect {x.peer.name}"><Icon name="logout" size={14} /></button>
            </span>
          </div>
        {/each}
      </div>
    {/if}
    <div class="form">
      <label class="field" for="pq-wc">
        Connect to an app
        <span class="inline">
          <input id="pq-wc" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={wcLink} placeholder="wc:…" />
          <button class="btn" onclick={() => pair()} disabled={!wcLink.trim().startsWith("wc:")}>Connect</button>
        </span>
        <span class="hint">The link under the app’s WalletConnect QR code</span>
      </label>
      {#if scanning}
        <QrScan onfound={(t) => void pair(t)} />
      {:else}
        <button class="btn sm scan" onclick={() => (scanning = true)}><Icon name="qr" size={14} /> Scan the QR code</button>
      {/if}
    </div>
  {/if}
{/if}

{#if step}
  <div class="callout progress" role="status">
    <span class="spinner"></span>
    <span>{step}{signed !== null ? ` … ${Math.round(signed * 100)}%` : ""}</span>
  </div>
{/if}

{#if lastTx}
  <div class="callout ok" role="status">
    <Icon name="check-circle" />
    <span>
      Sent.
      {#if explorer(lastTx.chainId, "tx", lastTx.hash)}
        <a class="link" href={explorer(lastTx.chainId, "tx", lastTx.hash)} target="_blank" rel="noopener">See the transaction</a>
      {:else}
        <code class="addr">{lastTx.hash}</code>
      {/if}
    </span>
  </div>
{/if}

<style>
  .addr {
    font-size: 0.85rem;
    overflow-wrap: anywhere;
  }
  .danger-text {
    color: var(--danger, oklch(0.55 0.2 25));
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 14px 0 8px;
  }
  .call {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    margin-bottom: 10px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  .call-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .inline input {
    flex: 1;
    min-width: 0;
    max-width: 14rem;
  }
  .unit {
    color: var(--ink-3);
    font-weight: 400;
  }
  .callout {
    margin-top: 12px;
  }
  .callout.progress {
    align-items: center;
  }
  .detail {
    margin: 0;
    max-height: 12rem;
    overflow: auto;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--surface-2, var(--bg));
    font-size: 0.8rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .scan {
    align-self: flex-start;
  }
  .row-ico img {
    border-radius: 4px;
  }
  .spinner {
    width: 14px;
    height: 14px;
    flex: none;
    border-radius: 50%;
    border: 2px solid var(--line-strong);
    border-top-color: var(--ink);
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
