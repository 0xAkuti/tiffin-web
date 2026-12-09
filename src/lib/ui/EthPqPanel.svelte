<script lang="ts">
  // The ethpq app: a smart account on the browser wallet's chain that only the Dabao's post-quantum key
  // can spend from (tiffin docs/ethpq.md). What apps ask for comes first, then the account, then sending
  // and the connected apps. The state is app-wide (ethpq.svelte.ts): apps are heard on every page.
  import { untrack } from "svelte";
  import { message } from "../session.svelte";
  import { attention } from "../attention.svelte";
  import { asks, ethpq as pq, short } from "../ethpq.svelte";
  import type { AppView } from "../tiffin/core";
  import { SEPOLIA, chainName, explorer, formatEth, isAddress, parseEth, toHex, type Call } from "../tiffin/ethpq";
  import { calldata, canonical, lookUp, parseType, parseValue, signature, type AbiFunction } from "../tiffin/abi";
  import { fromHex } from "../tiffin/bytes";
  import type { Request } from "../tiffin/walletconnect";
  import { toasts } from "./toast.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";
  import QrScan from "./QrScan.svelte";

  let { app }: { app: AppView } = $props();

  let tab = $state<"send" | "apps">("send");
  let adding = $state(false);
  let fundAmount = $state("0.01");
  let wcLink = $state("");
  let projectText = $state("");
  let scanning = $state(false);
  let copied = $state("");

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

  $effect(() => {
    void app.key;
    void pq.loadKey();
  });
  $effect(() => {
    void pq.findWallets().then(() => pq.reconnect());
  });
  // a new chain: what is at each address may differ
  $effect(() => {
    void pq.chainId;
    void pq.account;
    untrack(() => calls.forEach((_, i) => void inspect(i)));
  });
  $effect(() => {
    if (pq.from && !calls[0].to) calls[0].to = pq.from;
  });

  const balance = $derived(pq.funds ? pq.funds.balance + pq.funds.deposit : null);
  const tabs = $derived(!!pq.address || !!pq.wallet);

  /** Looks at what is at a call's address: an account, or a contract, verified on Sourcify or not. */
  async function inspect(i: number) {
    const x = calls[i];
    const to = x.to.trim();
    const chain = pq.chain;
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
      const v = await lookUp(pq.chainId, to).catch(() => null);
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
        const values = (f.inputs ?? []).map((p, i) => {
          try {
            return parseValue(parseType(canonical(p)), x.args[i] ?? "");
          } catch (e) {
            throw new Error(`${p.name || `argument ${i + 1}`}: ${message(e)}`);
          }
        });
        return { to: x.to.trim(), value, data: calldata(signature(f), values) };
      }
      const d = x.data.trim().replace(/^0x/i, "");
      if (x.what !== "account" && d === "" && x.what !== "" && !value) throw new Error("Choose a function, or enter call data");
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
    if (f) return `${f.name} on ${calls[0].name || short(c.to)}`;
    return c.data.length ? `A call to ${short(c.to)}` : `Send ${formatEth(c.value)} ETH`;
  }

  async function send() {
    let list: Call[];
    try {
      list = calls.map(callOf);
    } catch (e) {
      toasts.show(message(e), "error");
      return;
    }
    await pq.send(list, describe(list));
  }

  async function fund() {
    if (await pq.fund(fundAmount)) adding = false;
  }

  async function pair(link = wcLink) {
    if (await pq.pair(link)) {
      wcLink = "";
      scanning = false;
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

  const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();
  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  /** the first of a group of sends from one app, which can go in one operation */
  const firstOf = (r: Request) => pq.together(r)[0] === r;
</script>

{#snippet copyButton(text: string, label: string)}
  <button class="btn sm quiet" class:done={copied === text} onclick={() => copy(text)} aria-label="Copy {label}">
    <Icon name={copied === text ? "check" : "copy"} size={14} />
  </button>
{/snippet}

{#snippet peer(name: string, url: string, icon?: string)}
  <span class="peer-ico" aria-hidden="true">{#if icon}<img src={icon} alt="" width="32" height="32" />{:else}{initial(name)}{/if}</span>
  <span class="peer-text"><strong>{name}</strong><span class="faint small">{host(url)}</span></span>
{/snippet}

<!-- what apps wait for comes first -->
{#if pq.proposals.length || pq.requests.length}
  <section class="inbox" aria-label="Waiting for you">
    {#each pq.proposals as p (p.id)}
      <div class="ask" role="group" aria-label="{p.peer.name} wants to connect">
        <div class="ask-head">
          {@render peer(p.peer.name, p.peer.url, p.peer.icons?.[0])}
          <span class="badge">New app</span>
        </div>
        <p class="ask-title">Wants to connect to your account{p.chains.length ? ` on ${p.chains.map(chainName).join(", ")}` : ""}</p>
        {#if p.unsupported}<p class="danger-text small">{p.unsupported}</p>{/if}
        <div class="actions">
          <button class="btn" onclick={() => pq.rejectApp(p)}>Reject</button>
          <button class="btn primary" onclick={() => pq.approveApp(p)} disabled={!!p.unsupported}>Connect</button>
        </div>
      </div>
    {/each}
    {#each pq.requests as r (r.topic + r.id)}
      {@const a = asks(r, pq.address)}
      {@const group = pq.together(r)}
      <div class="ask" role="group" aria-label="Request from {r.peer.name}">
        <div class="ask-head">
          {@render peer(r.peer.name, r.peer.url)}
          <span class="badge">{chainName(r.chainId || pq.chainId)}</span>
        </div>
        <p class="ask-title">{a.title}</p>
        {#if a.detail}<pre class="detail">{a.detail}</pre>{/if}
        <div class="actions">
          <button class="btn" onclick={() => pq.reject(r)} disabled={pq.busy === "send"}>Reject</button>
          {#if group.length > 1 && firstOf(r)}
            <button class="btn" onclick={() => pq.approve(group)} disabled={!!pq.busy || !pq.key}>All {group.length} in one</button>
          {/if}
          <button class="btn primary" onclick={() => pq.approve([r])} disabled={!!pq.busy || !pq.key}>Approve with the Dabao</button>
        </div>
      </div>
    {/each}
  </section>
{/if}

<!-- the account -->
<section class="hero">
  <div class="hero-top">
    <span class="label">
      Post-quantum account
      <InfoTip>Only the Dabao can spend from it: a smart account (ERC-4337) with no elliptic-curve key, the same address on every chain. Your wallet sends its transactions and pays the gas; the account pays it back.</InfoTip>
    </span>
    {#if pq.wallet && pq.chainId}<span class="badge">{chainName(pq.chainId)}</span>{/if}
  </div>

  {#if !pq.key}
    <p class="muted">
      {#if pq.keyError}<span class="danger-text">{pq.keyError}</span>
      {:else if pq.making}Making the key … {Math.round(pq.making * 100)}%
      {:else}Loading…{/if}
    </p>
  {:else}
    {#if pq.account}
      <p class="balance">
        {#if balance === null}<span class="sk-line"></span>{:else}{formatEth(balance)} <span class="unit">ETH</span>{/if}
      </p>
      {#if pq.funds && formatEth(pq.funds.deposit) !== "0"}<p class="faint small">{formatEth(pq.funds.deposit)} of it held for gas</p>{/if}
    {/if}
    {#if pq.address}
      <div class="addr-line">
        <code class="addr" title={pq.address} data-address={pq.address}>{short(pq.address)}</code>
        {@render copyButton(pq.address, "the account's address")}
        {#if pq.wallet && explorer(pq.chainId, "address", pq.address)}
          <a class="btn sm quiet" href={explorer(pq.chainId, "address", pq.address)} target="_blank" rel="noopener" aria-label="Open in the explorer"><Icon name="external" size={14} /></a>
        {/if}
      </div>
    {/if}

    {#if !pq.wallet}
      <p class="muted small">Connect a wallet to pay for gas</p>
      {#if pq.wallets === null}
        <p class="faint small">Looking for wallets…</p>
      {:else if !pq.wallets.length}
        <p class="faint small">No wallet in this browser. Install one such as MetaMask or Rabby, then reload.</p>
      {:else}
        <div class="actions">
          {#each pq.wallets as w (w.name)}
            <button class="btn primary" onclick={() => pq.connect(w)} disabled={pq.busy === "connect"} aria-label={pq.wallets.length > 1 ? `Connect ${w.name}` : "Connect"}>
              {#if w.icon}<img src={w.icon} alt="" width="18" height="18" />{:else}<Icon name="wallet" size={16} />{/if}
              {pq.wallets.length > 1 ? w.name : "Connect"}
            </button>
          {/each}
        </div>
      {/if}
    {:else if pq.chainError}
      <div class="callout danger"><Icon name="alert" /><span>{pq.chainError}</span></div>
    {:else if pq.missing}
      <div class="callout">
        <Icon name="info" />
        <span>Not set up on {chainName(pq.chainId)} yet: {pq.missing} transactions from your wallet, once for everyone on this chain.</span>
      </div>
      <div class="actions">
        <button class="btn primary" onclick={() => pq.setup()} disabled={!!pq.busy}>{pq.busy === "setup" ? "Setting up…" : `Set up on ${chainName(pq.chainId)}`}</button>
      </div>
    {:else if pq.account}
      {#if adding}
        <form
          class="inline"
          onsubmit={(e) => {
            e.preventDefault();
            void fund();
          }}
        >
          <label class="sr-only" for="pq-fund">Add funds from your wallet</label>
          <input id="pq-fund" type="text" inputmode="decimal" autocomplete="off" bind:value={fundAmount} />
          <span class="unit">ETH</span>
          <button class="btn primary" type="submit" disabled={!!pq.busy}>{pq.busy === "fund" ? "Adding…" : "Add"}</button>
          <button class="btn quiet" type="button" onclick={() => (adding = false)}>Cancel</button>
        </form>
      {:else}
        <div class="actions">
          <button class="btn" onclick={() => (adding = true)}><Icon name="plus" size={14} /> Add funds</button>
        </div>
      {/if}
    {/if}

    {#if pq.wallet}
      <div class="wallet-line">
        <Icon name="wallet" size={14} />
        <span class="small muted">Paid by {pq.wallet.name}</span>
        <code class="small faint">{short(pq.from)}</code>
        <span class="grow"></span>
        {#if pq.chainId !== SEPOLIA}<button class="btn sm quiet" onclick={() => pq.switchTo(SEPOLIA)}>Use Sepolia</button>{/if}
        <button class="btn sm quiet" onclick={() => pq.disconnect()} aria-label="Disconnect the wallet"><Icon name="logout" size={14} /></button>
      </div>
    {/if}
  {/if}
</section>

{#if pq.step}
  <div class="callout progress" role="status">
    <span class="spinner"></span>
    <span>{pq.step}{pq.signed !== null ? ` … ${Math.round(pq.signed * 100)}%` : ""}</span>
  </div>
{/if}
{#if pq.lastTx}
  <div class="callout ok" role="status">
    <Icon name="check-circle" />
    <span>
      Sent.
      {#if explorer(pq.lastTx.chainId, "tx", pq.lastTx.hash)}
        <a class="link" href={explorer(pq.lastTx.chainId, "tx", pq.lastTx.hash)} target="_blank" rel="noopener">See the transaction</a>
      {:else}
        <code class="addr">{pq.lastTx.hash}</code>
      {/if}
    </span>
  </div>
{/if}

{#if tabs}
  <div class="seg tabs" role="tablist" aria-label="Ethereum PQ">
    <button role="tab" aria-selected={tab === "send"} onclick={() => (tab = "send")}><Icon name="upload" size={15} /> Send</button>
    <button role="tab" aria-selected={tab === "apps"} onclick={() => (tab = "apps")}>
      <Icon name="link" size={15} /> Apps
      {#if pq.sessions.length}<span class="n">{pq.sessions.length}</span>{/if}
    </button>
  </div>

  {#if tab === "send"}
    {#if !pq.account}
      <p class="muted small pane">{pq.wallet ? "Set up the account on this chain first." : "Connect a wallet first."}</p>
    {:else}
      <div class="pane">
        {#each calls as x, i (i)}
          <div class="call" class:many={calls.length > 1}>
            {#if calls.length > 1}
              <div class="call-head">
                <span class="faint small">Call {i + 1}</span>
                <button class="btn sm quiet" onclick={() => calls.splice(i, 1)} aria-label="Remove call {i + 1}"><Icon name="x" size={14} /></button>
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
          <button class="btn quiet" onclick={() => calls.push(newCall())} disabled={!!pq.busy}><Icon name="plus" size={14} /> Add a call</button>
          <span class="grow"></span>
          <button class="btn primary" onclick={send} disabled={!!pq.busy || !pq.key}>{pq.busy === "send" ? "Sending…" : "Send with the Dabao"}</button>
        </div>
        {#if calls.length > 1}<p class="faint small">The calls go together: if one fails, none happens.</p>{/if}
      </div>
    {/if}
  {:else}
    <div class="pane">
      {#if !pq.projectId}
        <label class="field" for="pq-project">
          WalletConnect project ID
          <span class="inline">
            <input id="pq-project" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={projectText} placeholder="32 hex digits" />
            <button class="btn" onclick={() => pq.saveProject(projectText)}>Save</button>
          </span>
          <span class="hint">Free at <a class="link" href="https://dashboard.walletconnect.com" target="_blank" rel="noopener">walletconnect.com</a></span>
        </label>
      {:else if !pq.address}
        <p class="muted small">Connect a wallet once to find the account.</p>
      {:else}
        {#if pq.sessions.length}
          <div class="group">
            {#each pq.sessions as x (x.topic)}
              <div class="row">
                <span class="row-ico"><span class="peer-ico sm">{initial(x.peer.name)}</span></span>
                <span class="row-text"><span>{x.peer.name}</span><span class="sub">{host(x.peer.url)}{pq.wcUp ? "" : " · connecting…"}</span></span>
                <span class="row-end">
                  <button class="btn sm quiet" onclick={() => pq.disconnectApp(x.topic)} aria-label="Disconnect {x.peer.name}"><Icon name="logout" size={14} /></button>
                </span>
              </div>
            {/each}
          </div>
        {:else}
          <p class="muted small">No apps yet. In an Ethereum app, choose WalletConnect, then paste its link here or scan its code.</p>
        {/if}

        <form
          class="field"
          onsubmit={(e) => {
            e.preventDefault();
            void pair();
          }}
        >
          <label for="pq-wc">Connect to an app</label>
          <span class="inline wide">
            <input id="pq-wc" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={wcLink} placeholder="wc:…" />
            <button class="btn" type="submit" disabled={!wcLink.trim().startsWith("wc:")}>Connect</button>
            <button class="btn" type="button" onclick={() => (scanning = !scanning)} aria-label="Scan the QR code" aria-pressed={scanning}><Icon name="qr" size={16} /></button>
          </span>
        </form>
        {#if scanning}<QrScan onfound={(t) => void pair(t)} />{/if}

        {#if attention.permission === "default"}
          <div class="callout">
            <Icon name="info" />
            <span>Get a notification when an app asks while you’re elsewhere.</span>
            <button class="btn sm" onclick={() => attention.allow()}>Turn on</button>
          </div>
        {/if}
        <p class="faint small">Apps reach the Dabao while Tiffin is open in this browser, on any page.</p>
      {/if}
    </div>
  {/if}
{/if}

<details class="more">
  <summary>Details</summary>
  <div class="group">
    <div class="row">
      <span class="row-ico"><Icon name="key" /></span>
      <span class="row-text">
        <span>
          Post-quantum key
          <InfoTip>leanSPHINCS (EIP-8141): hash-based, nothing for a quantum computer to break. For test networks: the scheme is a draft and the contract an example.</InfoTip>
        </span>
        {#if pq.key}<code class="sub addr">{toHex(pq.key)}</code>{:else}<span class="sub">…</span>{/if}
      </span>
      {#if pq.key}<span class="row-end">{@render copyButton(toHex(pq.key), "the public key")}</span>{/if}
    </div>
    {#if pq.address}
      <div class="row">
        <span class="row-ico"><Icon name="shield" /></span>
        <span class="row-text"><span>Account</span><code class="sub addr">{pq.address}</code></span>
      </div>
    {/if}
  </div>
  <p class="faint small">Contracts verified on Sourcify (sourcify.dev) show their functions: this page asks it about each address typed in. The Dabao has no screen; this page is what shows what is signed.</p>
</details>

<style>
  .inbox {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 16px;
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border: 1px solid color-mix(in oklch, var(--brand) 45%, var(--line));
    border-radius: var(--r-lg, 14px);
    background: color-mix(in oklch, var(--brand) 6%, var(--surface));
    box-shadow: var(--shadow-sm);
    animation: up 0.24s var(--ease);
  }
  .ask-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .ask-head .badge {
    margin-left: auto;
  }
  .ask-title {
    margin: 0;
    font-weight: 600;
  }
  .peer-ico {
    width: 32px;
    height: 32px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 9px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-weight: 650;
    overflow: hidden;
  }
  .peer-ico.sm {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    font-size: 0.8rem;
  }
  .peer-ico img {
    width: 100%;
    height: 100%;
  }
  .peer-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;
  }
  .hero {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: var(--r-xl, 18px);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }
  .hero p {
    margin: 0;
  }
  .hero-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .label {
    color: var(--ink-3);
    font-size: 0.85rem;
    font-weight: 550;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .balance {
    font-size: 2rem;
    font-weight: 650;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }
  .balance .unit {
    font-size: 1.1rem;
  }
  .sk-line {
    display: inline-block;
    width: 8rem;
    height: 1.6rem;
    border-radius: 6px;
    background: var(--surface-2);
  }
  .addr-line {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .addr-line .addr {
    margin-right: 4px;
  }
  .wallet-line {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 6px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
    color: var(--ink-3);
  }
  .grow {
    flex: 1;
  }
  .addr {
    font-size: 0.85rem;
    overflow-wrap: anywhere;
  }
  .danger-text {
    color: var(--danger, oklch(0.55 0.2 25));
  }
  .tabs {
    margin: 22px 0 4px;
  }
  .tabs .n {
    min-width: 18px;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--surface-2);
    font-size: 0.75rem;
    line-height: 18px;
  }
  .pane {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 12px;
  }
  .pane p {
    margin: 0;
  }
  .call {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .call.many {
    padding: 14px;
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
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .actions img {
    border-radius: 4px;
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
  .inline.wide input {
    max-width: none;
  }
  .unit {
    color: var(--ink-3);
    font-weight: 400;
  }
  .callout {
    margin-top: 12px;
  }
  .pane .callout,
  .hero .callout {
    margin-top: 0;
  }
  .callout .btn {
    margin-left: auto;
    align-self: center;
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
    background: var(--surface);
    border: 1px solid var(--line);
    font-size: 0.8rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .more {
    margin-top: 28px;
  }
  .more summary {
    cursor: pointer;
    color: var(--ink-3);
    font-size: 0.9rem;
    font-weight: 550;
    margin-bottom: 10px;
  }
  .more p {
    margin: 10px 2px 0;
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
  @keyframes up {
    from {
      transform: translateY(6px);
      opacity: 0;
    }
  }
</style>
