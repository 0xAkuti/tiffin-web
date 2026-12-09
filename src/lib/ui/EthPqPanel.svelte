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
  import { fromHex } from "../tiffin/bytes";
  import { toasts } from "./toast.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";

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
    from = "";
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

  async function send() {
    if (!chain || !account) return;
    const acc = account;
    busy = "send";
    lastTx = null;
    try {
      const list = calls.map(callOf);
      step = "Trying it on the chain";
      const plan = await acc.plan(from, list).catch((e) => {
        throw new Error(`It would fail: ${said(e)}`);
      });
      const have = await acc.funds();
      if (have.balance + have.deposit < plan.need) throw new Error(`The account needs up to ${formatEth(plan.need)} ETH for this, with gas. Add funds first.`);
      const what = describe(list);
      const hash = await acc.send(
        from,
        plan,
        async (h) => {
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
        },
        () => (step = "Confirm in your wallet, then wait for the chain"),
      );
      lastTx = { hash, chainId };
      funds = await acc.funds();
      toasts.show(list.length > 1 ? `Sent ${list.length} calls` : list[0].data.length ? "Sent" : `Sent ${formatEth(list[0].value)} ETH`);
    } catch (e) {
      toasts.show(said(e), "error");
      funds = await acc.funds().catch(() => funds);
    } finally {
      busy = "";
      step = "";
    }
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
