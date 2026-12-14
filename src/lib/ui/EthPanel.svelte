<script lang="ts">
  // The Ethereum app: wallets use it as a Ledger; here, its accounts' addresses on either path
  // wallets offer for a Ledger (the app's `tiffin eth accounts`, no touch).
  import { session, message } from "../session.svelte";
  import { bytes, fromUtf8, getU32, u32 } from "../tiffin/bytes";
  import type { AppView } from "../tiffin/core";
  import AccountIcon from "./AccountIcon.svelte";
  import Dialog from "./Dialog.svelte";
  import QrCode from "./QrCode.svelte";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";
  import Loading from "./Loading.svelte";
  import InfoTip from "./InfoTip.svelte";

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
  let selected = $state<Account | null>(null);
  let copied = $state("");
  let copyTimer: ReturnType<typeof setTimeout>;

  async function fetchAccounts(s: Scheme, first: number): Promise<Account[]> {
    const r = await session.tiffin.t.request(`${app.appId}@${app.key}`, bytes([1, s === "ledger" ? 1 : 2], u32(first), [PAGE]));
    if (!r.length || r[0] !== 0) throw new Error(r[0] === 3 ? "Set up your Dabao first." : "Update the Ethereum app to 2.2 or later.");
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
    selected = null;
    accounts = [];
    void load();
  });

  async function copy(a: Account) {
    try {
      await navigator.clipboard.writeText(a.address);
      copied = a.address;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = ""), 1600);
    } catch {
      selected = a;
    }
  }
</script>

<div class="tf-toolbar">
  <h2>Accounts
    <InfoTip>Ledger Live and Standard use different paths. Choose the one your wallet uses. Standard corresponds to MetaMask and BIP44.</InfoTip>
  </h2>
  <div class="seg" role="radiogroup" aria-label="Derivation path">
    <button role="radio" aria-checked={scheme === "ledger"} class:on={scheme === "ledger"} onclick={() => (scheme = "ledger")}>Ledger Live</button>
    <button role="radio" aria-checked={scheme === "standard"} class:on={scheme === "standard"} onclick={() => (scheme = "standard")}>Standard</button>
  </div>
</div>

{#if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <ol class="group tf-list">
    {#each accounts as a (a.path)}
      <li class="row">
        <AccountIcon address={a.address} />
        <span class="row-text">
          <span>Account {a.n}</span>
          <button class="address" onclick={() => copy(a)} aria-label="Copy address {a.address}" title={a.address}>
            <code class="full">{a.address}</code>
            <code class="short">{a.address.slice(0, 8)}…{a.address.slice(-6)}</code>
          </button>
          <span class="sub">{a.path}</span>
        </span>
        <span class="row-end">
          <button class="btn quiet icon" onclick={() => selected = a} aria-label="Full address and QR code for account {a.n}">
            <Icon name="qr" size={19} />
          </button>
          <button class="btn icon" class:done={copied === a.address} onclick={() => copy(a)} aria-label="Copy account {a.n}'s address">
            <Icon name={copied === a.address ? "check" : "copy"} size={17} />
          </button>
        </span>
      </li>
    {/each}
    {#if loading}
      <li class="row"><Loading inline kind="data" label="Loading accounts…" /></li>
    {:else if accounts.length}
      <li><button class="row more" onclick={() => load(true)}>Show {PAGE} more</button></li>
    {/if}
  </ol>
{/if}
<p class="tf-note">To use your Dabao in MetaMask, Rabby or Foundry, choose Ledger.</p>

<Dialog open={selected !== null} onclose={() => selected = null} title={"Account " + selected?.n} subtitle={selected?.path}>
  {#if selected}
    <div class="qr"><QrCode text={selected.address} label="Ethereum address for account {selected.n}" /></div>
    <CopyField value={selected.address} label="Address" wrap />
  {/if}
</Dialog>

<style>
  h2 { font-size: 1.15rem; }
  .seg button { height: 36px; }
  .seg button.on { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
  .row { padding: 14px; }
  .row-text { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; }
  .address {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink-2);
    cursor: pointer;
    font: inherit;
    text-align: left;
    min-height: 28px;
  }
  .address:is(:hover, :focus-visible) { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
  .full { font-size: .92rem; }
  .short { display: none; font-size: .83rem; }
  @container (min-width: 34rem) {
    .address { grid-area: 1 / 2 / 3; min-height: 42px; }
  }
  @container (max-width: 24rem) {
    .full { display: none; }
    .short { display: inline; }
  }
  .row-text .sub { font: .78rem var(--mono); }
  .more { justify-content: center; color: var(--brand); font-weight: 580; }
  .done { color: var(--ok); }
  .qr { display: grid; place-items: center; }
  @media (max-width: 580px) {
    .row { gap: 8px; padding: 12px 10px; }
    .row-end { gap: 0; }
  }
</style>
