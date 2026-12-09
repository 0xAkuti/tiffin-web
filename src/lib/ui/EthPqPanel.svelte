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
    OP_GAS,
    PqAccount,
    SEPOLIA,
    chainName,
    explorer,
    findWallets,
    formatEth,
    isAddress,
    parseEth,
    toHex,
    type Wallet,
  } from "../tiffin/ethpq";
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
  let balance = $state<bigint | null>(null);

  let busy = $state<"" | "connect" | "setup" | "fund" | "send">("");
  let step = $state("");
  let signed = $state<number | null>(null);
  let fundAmount = $state("0.01");
  let to = $state("");
  let amount = $state("0.001");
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
    missing = balance = null;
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
      to ||= from;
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
    balance = missing = null;
    try {
      chainId = await c.id();
      missing = (await PqAccount.missing(c)).length;
      if (!missing && key) {
        account = await PqAccount.of(c, key);
        balance = await account.balance();
      }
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
      balance = await account.balance();
      toasts.show(`Added ${formatEth(value)} ETH`);
    } catch (e) {
      toasts.show(said(e), "error");
    } finally {
      busy = "";
      step = "";
    }
  }

  async function send() {
    if (!chain || !account) return;
    const acc = account;
    busy = "send";
    lastTx = null;
    try {
      if (!isAddress(to)) throw new Error("Enter the address to send to, 0x and 40 hex digits");
      const value = parseEth(amount);
      const [, maxFee] = await chain.fees();
      const need = value + OP_GAS * maxFee;
      if ((await acc.balance()) < need) throw new Error(`The account needs about ${formatEth(need)} ETH for this, with gas. Add funds first.`);
      step = "Getting it ready";
      const hash = await acc.send(
        { from, to: to.trim(), value },
        async (h) => {
          session.touch = { what: `Send ${formatEth(value)} ETH`, hold: false };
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
      balance = await acc.balance();
      toasts.show(`Sent ${formatEth(value)} ETH`);
    } catch (e) {
      toasts.show(said(e), "error");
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
          <span class="sub">{balance === null ? "…" : `${formatEth(balance)} ETH`}</span>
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

    <h2 class="group-title">Send</h2>
    <div class="form">
      <label class="field" for="pq-to">
        To
        <input id="pq-to" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={to} placeholder="0x…" />
      </label>
      <label class="field" for="pq-amount">
        Amount
        <span class="inline">
          <input id="pq-amount" type="text" inputmode="decimal" autocomplete="off" bind:value={amount} />
          <span class="unit">ETH</span>
        </span>
      </label>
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
  .form > .btn {
    align-self: flex-start;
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
