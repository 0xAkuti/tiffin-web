<script lang="ts">
  // The Ethereum app: wallets use it as a Ledger; here, its accounts' addresses on either path
  // wallets offer for a Ledger (the app's `tiffin eth accounts`, no touch).
  import { session, message } from "../session.svelte";
  import { bytes, fromUtf8, getU32, u32 } from "../tiffin/bytes";
  import type { AppView } from "../tiffin/core";
  import Icon from "./Icon.svelte";

  let { app }: { app: AppView } = $props();

  type Scheme = "ledger" | "standard";
  interface Account {
    n: number;
    path: string;
    address: string;
  }

  const PAGE = 5;
  let scheme = $state<Scheme>("ledger");
  let accounts = $state<Account[]>([]);
  let loading = $state(false);
  let error = $state("");
  let copied = $state("");

  async function fetchAccounts(s: Scheme, first: number): Promise<Account[]> {
    const r = await session.tiffin.t.request(`${app.appId}@${app.key}`, bytes([1, s === "ledger" ? 1 : 2], u32(first), [PAGE]));
    if (!r.length || r[0] !== 0) throw new Error(r[0] === 3 ? "The Dabao has no keys yet: set it up first" : "The Ethereum app refused the request (update it to 2.2)");
    const out: Account[] = [];
    for (let i = 1; i < r.length; ) {
      const n = getU32(r, i);
      const pl = r[i + 4];
      const path = fromUtf8(r.subarray(i + 5, i + 5 + pl));
      const al = r[i + 5 + pl];
      const address = fromUtf8(r.subarray(i + 6 + pl, i + 6 + pl + al));
      out.push({ n, path, address });
      i += 6 + pl + al;
    }
    return out;
  }

  async function load(more = false) {
    loading = true;
    error = "";
    const s = scheme;
    try {
      const got = await fetchAccounts(s, more ? accounts.length : 0);
      if (s === scheme) accounts = more ? [...accounts, ...got] : got;
    } catch (e) {
      error = message(e);
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void app.key;
    void scheme;
    accounts = [];
    void load();
  });

  async function copy(a: string) {
    try {
      await navigator.clipboard.writeText(a);
      copied = a;
      setTimeout(() => (copied = ""), 1600);
    } catch {
      /* select it instead */
    }
  }
</script>

<div class="group">
  <div class="row">
    <span class="row-ico"><Icon name="diamond" /></span>
    <span class="row-text">
      <span>Use it as a Ledger</span>
      <span class="sub">In MetaMask, Rabby or Foundry, connect a Ledger. Each signature needs a touch.</span>
    </span>
  </div>
</div>

<div class="head">
  <h2 class="group-title">Your accounts</h2>
  <div class="seg" role="radiogroup" aria-label="Derivation path">
    <button role="radio" aria-checked={scheme === "ledger"} class:on={scheme === "ledger"} onclick={() => (scheme = "ledger")}>Ledger Live</button>
    <button role="radio" aria-checked={scheme === "standard"} class:on={scheme === "standard"} onclick={() => (scheme = "standard")}>Standard</button>
  </div>
</div>
<p class="faint small hint">
  {scheme === "ledger"
    ? "Ledger Live’s accounts (m/44'/60'/N'/0/0): what wallets list when you pick “Ledger Live”."
    : "The standard path (m/44'/60'/0'/0/N): MetaMask’s own accounts, and “BIP44” in wallets’ Ledger options."}
  The same addresses as in any wallet with your recovery phrase.
</p>

{#if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <div class="group">
    {#each accounts as a (a.path)}
      <div class="row">
        <span class="row-ico num">{a.n}</span>
        <span class="row-text">
          <code class="addr">{a.address}</code>
          <span class="sub">{a.path}</span>
        </span>
        <span class="row-end">
          <button class="btn sm" class:done={copied === a.address} onclick={() => copy(a.address)} aria-label="Copy account {a.n}'s address">
            <Icon name={copied === a.address ? "check" : "copy"} size={14} />
          </button>
        </span>
      </div>
    {/each}
    {#if loading}
      <div class="row"><span class="row-ico"><span class="spinner"></span></span><span class="row-text muted">Asking the Dabao…</span></div>
    {/if}
  </div>
  {#if accounts.length && !loading}
    <button class="btn more" onclick={() => load(true)}>Show {PAGE} more</button>
  {/if}
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .head .group-title {
    margin-bottom: 0;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 2px;
    background: var(--surface-2);
    margin-top: 18px;
  }
  .seg button {
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 0.82rem;
    padding: 4px 10px;
    border-radius: 7px;
    color: var(--ink-3);
    cursor: pointer;
  }
  .seg button.on {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-sm, 0 1px 2px oklch(0 0 0 / 0.1));
  }
  .hint {
    margin: 6px 4px 10px;
  }
  .num {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--ink-3);
  }
  .addr {
    font-size: 0.85rem;
    overflow-wrap: anywhere;
  }
  .more {
    margin-top: 10px;
  }
  .spinner {
    width: 14px;
    height: 14px;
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
