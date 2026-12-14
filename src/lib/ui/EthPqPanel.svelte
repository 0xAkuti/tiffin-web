<script lang="ts">
  // A post-quantum account app (Ethereum PQ or PQ Account): a smart account on the browser wallet's chain that
  // only the Dabao's post-quantum key can spend from: the account with its actions (send, add funds, connect an app, each
  // in a dialog), then the connected apps. Without a wallet it is all there, read through a public node, and
  // what sends asks for a wallet to pay the gas. The state is app-wide (ethpq.svelte.ts), and what apps ask shows in a
  // sheet on every page (EthPqAsk).
  import { untrack } from "svelte";
  import { message } from "../session.svelte";
  import { attention } from "../attention.svelte";
  import { pqOf, short } from "../ethpq.svelte";
  import type { AppView } from "../tiffin/core";
  import { READ_CHAINS, SEPOLIA, chainName, explorer, formatEth, isAddress, parseEth, toHex, type Call } from "../tiffin/ethpq";
  import { calldata, canonical, lookUp, parseType, parseValue, signature, type AbiFunction } from "../tiffin/abi";
  import { fromHex } from "../tiffin/bytes";
  import { formatUnits, parseUnits, plainUnits, transfer, type Token } from "../tiffin/erc20";
  import { toasts } from "./toast.svelte";
  import AccountIcon from "./AccountIcon.svelte";
  import Addr from "./Addr.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import Loading from "./Loading.svelte";
  import Illustration from "./Illustration.svelte";
  import InfoTip from "./InfoTip.svelte";
  import PeerIcon from "./PeerIcon.svelte";
  import PqSteps from "./PqSteps.svelte";
  import QrCode from "./QrCode.svelte";
  import QrScan from "./QrScan.svelte";

  let { app }: { app: AppView } = $props();
  // the page is made again for another app
  const pq = untrack(() => pqOf(app.appId));

  let sending = $state(false);
  let adding = $state(false);
  /** Add funds shows the account's QR code, not the wallet's form */
  let byQr = $state(false);
  let fundAmount = $state("0.01");
  let wcLink = $state("");
  let projectText = $state("");
  let scanning = $state(false);
  let connecting = $state(false);
  let copied = $state("");
  let importing = $state(false);
  let tokenText = $state("");
  let tokenSeen = $state<Token | null | "looking" | "none">(null);
  /** what is being sent, in words, while it goes */
  let sendingWhat = $state<string[]>([]);

  /** One call of what is sent, as typed in. */
  interface CallForm {
    /** ETH, a token (`token`), or a call to a contract */
    kind: "eth" | "token" | "call";
    token: string;
    to: string;
    eth: string;
    /** the token amount, in its units */
    amount: string;
    /** what is at `to`, once looked at */
    what: "" | "looking" | "account" | "verified" | "unverified" | "error";
    name: string;
    /** the ERC-20 token at `to`, if it is one */
    erc20: Token | null;
    functions: AbiFunction[];
    /** the chosen function's signature, or "" for call data typed in */
    fn: string;
    args: string[];
    data: string;
  }
  const newCall = (to = "", token = ""): CallForm => ({ kind: token ? "token" : "eth", token, to, eth: "", amount: "", what: "", name: "", erc20: null, functions: [], fn: "", args: [], data: "" });
  let calls = $state<CallForm[]>([newCall()]);

  /** ERC-20's own functions, for a token not verified on Sourcify */
  const ERC20_FUNCTIONS: AbiFunction[] = [
    { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }] },
    { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }] },
    { type: "function", name: "transferFrom", stateMutability: "nonpayable", inputs: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "amount", type: "uint256" }] },
  ];
  /** a token function's argument that is an amount of the token */
  const AMOUNT_ARG: Record<string, number> = { "transfer(address,uint256)": 1, "approve(address,uint256)": 1, "transferFrom(address,address,uint256)": 2 };
  const isAmount = (x: CallForm, j: number) => !!x.erc20 && AMOUNT_ARG[x.fn] === j;

  const holding = (address: string) => pq.tokens.find((h) => h.token.address.toLowerCase() === address.toLowerCase()) ?? null;
  const job = $derived(pq.progress?.kind === "page" ? pq.progress : null);
  const fundJob = $derived(pq.progress?.kind === "fund" ? pq.progress : null);

  $effect(() => {
    void app.key;
    void pq.loadKey();
  });
  $effect(() => {
    void pq
      .findWallets()
      .then(() => pq.reconnect())
      .then(() => pq.look());
  });
  // a new chain: what is at each address may differ
  $effect(() => {
    void pq.chainId;
    void pq.account;
    untrack(() => calls.forEach((_, i) => void inspect(i)));
  });
  $effect(() => {
    if (pq.from && !calls[0].to && calls[0].kind === "eth") calls[0].to = pq.from;
  });

  const balance = $derived(pq.funds ? pq.funds.balance + pq.funds.deposit : null);
  /** what a phone's wallet scans to send to the account: EIP-681, with the chain */
  const receiveUri = $derived(pq.chainId ? `ethereum:${pq.address}@${pq.chainId}` : pq.address);

  function addFunds(qr: boolean) {
    byQr = qr;
    adding = true;
  }

  /** Looks at what is at a call's address: an account, or a contract, verified on Sourcify or not, and
   * whether it is a token. */
  async function inspect(i: number) {
    const x = calls[i];
    if (!x) return;
    const to = x.to.trim();
    const chain = pq.chain;
    if (!chain || !isAddress(to)) {
      x.what = "";
      x.erc20 = null;
      return;
    }
    x.what = "looking";
    try {
      if (!(await chain.code(to))) {
        Object.assign(x, { what: "account", functions: [], fn: "", name: "", erc20: null });
        return;
      }
      const [v, erc20] = await Promise.all([x.kind === "call" ? lookUp(pq.chainId, to).catch(() => null) : null, pq.tokenAt(to)]);
      if (x.to.trim() !== to) return;
      const keep = (fs: AbiFunction[]) => (x.fn && fs.some((f) => signature(f) === x.fn) ? x.fn : "");
      if (v && v.functions.length) Object.assign(x, { what: "verified", name: v.name, functions: v.functions, fn: keep(v.functions), erc20 });
      else if (erc20) Object.assign(x, { what: "unverified", name: v?.name ?? "", functions: ERC20_FUNCTIONS, fn: keep(ERC20_FUNCTIONS) || "transfer(address,uint256)", erc20 });
      else Object.assign(x, { what: "unverified", name: v?.name ?? "", functions: [], fn: "", erc20 });
    } catch {
      x.what = "error";
    }
  }

  /** The asset picked for a call: "eth", "call", or a token's address. */
  const assetOf = (x: CallForm) => (x.kind === "token" ? x.token : x.kind);
  function pickAsset(i: number, v: string) {
    const x = calls[i];
    if (v === "eth" || v === "call") Object.assign(x, { kind: v, token: "" });
    else Object.assign(x, { kind: "token", token: v });
    if (x.kind !== "eth" && x.to === pq.from) x.to = "";
    void inspect(i);
  }

  const fnOf = (x: CallForm) => x.functions.find((f) => signature(f) === x.fn);

  /** A call from its form; throws with what is wrong. */
  function callOf(x: CallForm, n: number): Call {
    const where = calls.length > 1 ? `Call ${n + 1}: ` : "";
    try {
      if (!isAddress(x.to)) throw new Error("Enter the address, 0x and 40 hex digits");
      if (x.kind === "token") {
        const h = holding(x.token);
        if (!h) throw new Error("Choose a token");
        const amount = parseUnits(x.amount, h.token.decimals);
        if (!amount) throw new Error("Enter an amount");
        if (h.balance !== null && amount > h.balance) throw new Error(`You have ${formatUnits(h.balance, h.token.decimals)} ${h.token.symbol}`);
        return transfer(h.token.address, x.to.trim(), amount);
      }
      const value = x.eth.trim() ? parseEth(x.eth) : 0n;
      const f = x.kind === "call" ? fnOf(x) : undefined;
      if (x.kind === "eth" && !value) throw new Error("Enter an amount");
      if (f) {
        if (value && f.stateMutability !== "payable") throw new Error(`${f.name} takes no ETH`);
        const values = (f.inputs ?? []).map((p, i) => {
          try {
            if (isAmount(x, i)) return parseUnits(x.args[i] ?? "", x.erc20!.decimals);
            return parseValue(parseType(canonical(p)), x.args[i] ?? "");
          } catch (e) {
            throw new Error(`${p.name || `argument ${i + 1}`}: ${message(e)}`);
          }
        });
        return { to: x.to.trim(), value, data: calldata(signature(f), values) };
      }
      const d = x.kind === "call" ? x.data.trim().replace(/^0x/i, "") : "";
      if (x.kind === "call" && x.what !== "account" && d === "" && x.what !== "" && !value) throw new Error("Choose a function, or enter call data");
      return { to: x.to.trim(), value, data: d ? fromHex(d) : new Uint8Array() };
    } catch (e) {
      throw new Error(where + message(e));
    }
  }

  /** A call in words: a token's amount and symbol, a function's name. */
  function wordsOf(x: CallForm, c: Call): string {
    if (x.kind === "token") {
      const h = holding(x.token)!;
      return `Send ${x.amount.trim()} ${h.token.symbol} to ${short(x.to.trim())}`;
    }
    if (x.kind === "eth") return `Send ${formatEth(c.value)} ETH to ${short(c.to)}`;
    const f = fnOf(x);
    if (f && x.erc20 && AMOUNT_ARG[x.fn] !== undefined) {
      const amt = `${x.args[AMOUNT_ARG[x.fn]]?.trim()} ${x.erc20.symbol}`;
      if (f.name === "transfer") return `Send ${amt} to ${short(x.args[0]?.trim() ?? "")}`;
      if (f.name === "approve") return `Let ${short(x.args[0]?.trim() ?? "")} spend ${amt}`;
      return `Move ${amt}`;
    }
    if (f) return `${f.name} on ${x.erc20?.symbol || x.name || short(c.to)}`;
    return c.data.length ? `A call to ${short(c.to)}` : `Send ${formatEth(c.value)} ETH to ${short(c.to)}`;
  }

  async function send() {
    let list: Call[];
    try {
      list = calls.map(callOf);
    } catch (e) {
      toasts.show(message(e), "error");
      return;
    }
    sendingWhat = list.map((c, i) => wordsOf(calls[i], c));
    const done = list.length > 1 ? `Sent ${list.length} calls` : `${sendingWhat[0].replace(/^Send /, "Sent ")}`;
    // the dialog shows how it goes; the form stays as it was if it fails
    if (await pq.send(list, list.length > 1 ? `${list.length} calls` : sendingWhat[0], done)) calls = [newCall()];
  }

  const closeSend = () => pq.dismiss("page");
  /** Back to the form after it failed. */
  const back = () => pq.dismiss("page");

  function fund() {
    void pq.fund(fundAmount);
  }

  /** Opens Send with a token chosen. */
  function sendToken(address: string) {
    if (job) pq.dismiss("page");
    calls = [newCall("", address)];
    sending = true;
  }

  /** Shows the dialog of what runs with its dialog closed. */
  function reopen() {
    const p = pq.progress;
    if (!p) return;
    p.hidden = false;
    if (p.kind === "page") sending = true;
    else if (p.kind === "fund") adding = true;
  }

  let lookFor = "";
  async function lookToken() {
    const a = tokenText.trim();
    lookFor = a;
    if (!isAddress(a)) return void (tokenSeen = null);
    tokenSeen = "looking";
    const t = await pq.tokenAt(a);
    if (lookFor === a) tokenSeen = t ?? "none";
  }

  async function importToken() {
    try {
      const t = await pq.importToken(tokenText);
      toasts.show(`Added ${t.symbol}`);
      importing = false;
      tokenText = "";
      tokenSeen = null;
    } catch (e) {
      toasts.show(message(e), "error");
    }
  }

  async function pair(link = wcLink) {
    if (await pq.pair(link)) {
      wcLink = "";
      scanning = false;
      connecting = false;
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

  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
</script>

{#snippet connectWallet(primary: boolean)}
  {#if pq.wallets === null}
    <span class="faint small">Looking for wallets…</span>
  {:else if !pq.wallets.length}
    <span class="faint small">No wallet in this browser. Install one such as MetaMask or Rabby, then reload.</span>
  {:else}
    {#each pq.wallets as w (w.name)}
      <button class={primary ? "btn primary" : "btn sm"} onclick={() => pq.connect(w)} disabled={pq.busy === "connect"} aria-label={pq.wallets.length > 1 ? `Connect ${w.name}` : "Connect"}>
        {#if w.icon}<img class="wicon" src={w.icon} alt="" width="16" height="16" />{:else}<Icon name="wallet" size={14} />{/if}
        {pq.wallets.length > 1 ? w.name : "Connect"}
      </button>
    {/each}
  {/if}
{/snippet}

{#snippet copyButton(text: string, label: string)}
  <button class="btn sm quiet" class:done={copied === text} onclick={() => copy(text)} aria-label="Copy {label}">
    <Icon name={copied === text ? "check" : "copy"} size={14} />
  </button>
{/snippet}

<!-- the account -->
<section class="hero">
  <div class="hero-top">
    <span class="label">
      Post-quantum account
      <InfoTip>Only the Dabao can spend from it: a smart account (ERC-4337) with no elliptic-curve key, the same address on every chain. Your wallet sends its transactions and pays the gas; the account pays it back.</InfoTip>
    </span>
    <span class="top-end">
      {#if pq.pending && pq.later}<button class="btn sm primary" onclick={() => (pq.later = false)}>{pq.pending} waiting</button>{/if}
      {#if pq.wallet}
        {#if pq.chainId}<span class="badge">{chainName(pq.chainId)}</span>{/if}
      {:else if pq.chainId}
        <select class="chain" value={pq.chainId} onchange={(e) => pq.switchTo(Number(e.currentTarget.value))} aria-label="Network">
          {#each READ_CHAINS.includes(pq.chainId) ? READ_CHAINS : [pq.chainId, ...READ_CHAINS] as id (id)}<option value={id}>{chainName(id)}</option>{/each}
        </select>
      {/if}
    </span>
  </div>

  {#if !pq.key}
    <p class="muted">
      {#if pq.keyError}Couldn’t get the key <button class="btn sm" onclick={() => pq.loadKey()}><Icon name="refresh" size={14} /> Try again</button>
      {:else if pq.making}Making the key … {Math.round(pq.making * 100)}%
      {:else}<Loading inline kind="data" label="Loading key…" />{/if}
    </p>
  {:else}
    {#if pq.account}
      <p class="balance">
        {#if balance === null}<span class="sk-line"></span>{:else}{formatEth(balance)} <span class="unit">ETH</span>{/if}
      </p>
      {#if pq.funds && formatEth(pq.funds.deposit) !== "0"}<p class="faint small">{formatEth(pq.funds.deposit)} of it held for gas</p>{/if}
    {/if}
    {#if pq.address}
      <div class="addr-row">
        <AccountIcon address={pq.address} size={28} />
        <Addr address={pq.address} chainId={pq.chainId} label="the account's address" />
        {#if pq.chainId}<button class="btn sm quiet icon" onclick={() => addFunds(true)} aria-label="Show the account's QR code"><Icon name="qr" size={13} /></button>{/if}
      </div>
    {/if}

    {#if pq.chainError && !pq.account}
      <!-- the error itself was a toast -->
      <div class="actions">
        <button class="btn" onclick={() => pq.refresh()}><Icon name="refresh" size={14} /> Try again</button>
        {#if pq.chainId !== SEPOLIA}<button class="btn" onclick={() => pq.switchTo(SEPOLIA)}>Use Sepolia</button>{/if}
        {#if pq.address}<button class="btn" onclick={() => (connecting = true)}><Icon name="link" size={14} /> Connect app</button>{/if}
      </div>
    {/if}
    <!-- what is known of the chain stays usable while it doesn't answer -->
    {#if pq.missing}
      <div class="callout">
        <Icon name="info" />
        <span>Not set up on {chainName(pq.chainId)} yet: {pq.missing} transactions from your wallet, once for everyone on this chain.</span>
      </div>
      <div class="actions">
        <button class="btn primary" onclick={() => pq.setup()} disabled={!!pq.busy || !pq.wallet}>{pq.busy === "setup" ? "Setting up…" : `Set up on ${chainName(pq.chainId)}`}</button>
      </div>
    {:else if pq.account}
      <div class="actions">
        <button class="btn primary" onclick={() => (sending = true)}><Icon name="upload" size={14} /> Send</button>
        <button class="btn" onclick={() => addFunds(false)}><Icon name="plus" size={14} /> Add funds</button>
        <button class="btn" onclick={() => (connecting = true)}><Icon name="link" size={14} /> Connect app</button>
      </div>
    {/if}

    {#if pq.wallet}
      <div class="wallet-line">
        <Icon name="wallet" size={14} />
        <span class="small muted">Paid by {pq.wallet.name}</span>
        {#if pq.from}<Addr address={pq.from} chainId={pq.chainId} label="the wallet's address" />{/if}
        <span class="grow"></span>
        {#if pq.chainId !== SEPOLIA && !pq.chainError}<button class="btn sm quiet" onclick={() => pq.switchTo(SEPOLIA)}>Use Sepolia</button>{/if}
        <button class="btn sm quiet" onclick={() => pq.disconnect()} aria-label="Disconnect the wallet"><Icon name="logout" size={14} /></button>
      </div>
    {:else}
      <div class="wallet-line">
        <Icon name="wallet" size={14} />
        <span class="small muted">Connect a wallet to pay for gas</span>
        <span class="grow"></span>
        {@render connectWallet(false)}
      </div>
    {/if}
  {/if}
</section>

{#if pq.step}
  <div class="callout progress" role="status">
    <Loading size={24} />
    <span>{pq.step}</span>
  </div>
{:else if pq.progress?.hidden}
  {@const p = pq.progress}
  <div class="callout progress" role="status">
    <Loading size={24} />
    <span class="grow">{pq.stepLabel(p.steps[p.at], p)}</span>
    <button class="btn sm" onclick={reopen}>Show</button>
  </div>
{/if}

{#if pq.account}
  <div class="apps-head">
    <h2 class="group-title">Tokens</h2>
    <button class="btn sm quiet" onclick={() => (importing = true)}><Icon name="plus" size={14} /> Import</button>
  </div>
  {#if pq.tokens.length}
    <div class="group">
      {#each pq.tokens as h (h.token.address)}
        <div class="row token">
          <button class="row-main" onclick={() => sendToken(h.token.address)} aria-label="Send {h.token.symbol}">
            <span class="coin" aria-hidden="true">{h.token.symbol.slice(0, 1)}</span>
            <span class="row-text"><span>{h.token.symbol}</span>{#if h.token.name !== h.token.symbol}<span class="sub">{h.token.name}</span>{/if}</span>
            <span class="amount">{h.balance === null ? "…" : formatUnits(h.balance, h.token.decimals)}</span>
          </button>
          <span class="row-end">
            {#if explorer(pq.chainId, "address", h.token.address)}
              <a class="btn sm quiet" href={explorer(pq.chainId, "address", h.token.address)} target="_blank" rel="noopener" aria-label="Open {h.token.symbol} in the explorer"><Icon name="external" size={14} /></a>
            {/if}
            <button class="btn sm quiet" onclick={() => pq.removeToken(h.token.address)} aria-label="Remove {h.token.symbol}"><Icon name="x" size={14} /></button>
          </span>
        </div>
      {/each}
    </div>
  {:else}
    <p class="faint small empty">No tokens yet</p>
  {/if}
{/if}

{#if pq.sessions.length}
  <div class="apps-head">
    <h2 class="group-title">Connected apps</h2>
    {#if attention.permission === "default"}<button class="btn sm quiet" onclick={() => attention.allow()}>Turn on notifications</button>{/if}
  </div>
  <div class="group">
    {#each pq.sessions as x (x.topic)}
      <div class="row">
        <PeerIcon name={x.peer.name} url={x.peer.url} icons={x.peer.icons} />
        <span class="row-text"><span>{x.peer.name}</span><span class="sub">{host(x.peer.url)}{pq.wcUp ? "" : " · connecting…"}</span></span>
        <span class="row-end">
          <button class="btn sm quiet" onclick={() => pq.disconnectApp(x.topic)} aria-label="Disconnect {x.peer.name}"><Icon name="logout" size={14} /></button>
        </span>
      </div>
    {/each}
  </div>
{/if}

<Dialog bind:open={sending} title="Send" subtitle={pq.chainId ? `From the account on ${chainName(pq.chainId)}` : ""} wide onclose={closeSend}>
  {#if job}
    <ul class="summary">
      {#each sendingWhat as w, i (i)}<li>{w}</li>{/each}
    </ul>
    <PqSteps p={job} {pq} />
  {:else}
    {#each calls as x, i (i)}
      {@const h = x.kind === "token" ? holding(x.token) : null}
      <div class="call" class:many={calls.length > 1}>
        {#if calls.length > 1}
          <div class="call-head">
            <span class="faint small">Call {i + 1}</span>
            <button class="btn sm quiet" onclick={() => calls.splice(i, 1)} aria-label="Remove call {i + 1}"><Icon name="x" size={14} /></button>
          </div>
        {/if}
        <label class="field" for="pq-asset-{i}">
          Asset
          <select id="pq-asset-{i}" value={assetOf(x)} onchange={(e) => pickAsset(i, e.currentTarget.value)}>
            <option value="eth">ETH</option>
            {#each pq.tokens as t (t.token.address)}<option value={t.token.address}>{t.token.symbol}</option>{/each}
            <option value="call">Contract call</option>
          </select>
        </label>
        <label class="field" for="pq-to-{i}">
          {x.kind === "call" ? "Contract" : "To"}
          <input id="pq-to-{i}" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={x.to} placeholder="0x…" oninput={() => void inspect(i)} />
          <span class="hint">
            {#if x.what === "looking"}Looking it up…
            {:else if x.what === "account"}An account
            {:else if x.kind !== "call" && (x.what === "verified" || x.what === "unverified")}A contract
            {:else if x.what === "verified"}{x.erc20 ? `${x.erc20.symbol} token` : x.name}, verified on Sourcify
            {:else if x.what === "unverified" && x.erc20}{x.erc20.symbol} token
            {:else if x.what === "unverified"}A contract{x.name ? ` (${x.name})` : ""} not verified on Sourcify: enter call data
            {:else if x.what === "error"}Couldn’t look it up{/if}
          </span>
        </label>
        {#if x.kind === "token" && h}
          <label class="field" for="pq-amount-{i}">
            Amount
            <span class="inline">
              <input id="pq-amount-{i}" type="text" inputmode="decimal" autocomplete="off" bind:value={x.amount} placeholder="0" />
              <span class="unit">{h.token.symbol}</span>
              {#if h.balance}<button class="btn sm quiet" type="button" onclick={() => (x.amount = plainUnits(h.balance!, h.token.decimals))}>Max</button>{/if}
            </span>
            {#if h.balance !== null}<span class="hint">Balance {formatUnits(h.balance, h.token.decimals)} {h.token.symbol}</span>{/if}
          </label>
        {:else if x.kind === "call"}
          {#if x.functions.length}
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
                {#if isAmount(x, j)}
                  <span>{p.name || "Amount"}</span>
                  <span class="inline">
                    <input id="pq-arg-{i}-{j}" type="text" inputmode="decimal" autocomplete="off" bind:value={x.args[j]} placeholder="0" />
                    <span class="unit">{x.erc20?.symbol}</span>
                  </span>
                {:else}
                  <span>{p.name || `Argument ${j + 1}`} <span class="faint mono small">{canonical(p)}</span></span>
                  <input id="pq-arg-{i}-{j}" type="text" autocomplete="off" spellcheck="false" class:mono={canonical(p) !== "string"} bind:value={x.args[j]} placeholder={canonical(p).endsWith("]") || canonical(p).startsWith("(") ? "[…] in JSON" : ""} />
                {/if}
              </label>
            {/each}
          {:else if x.what === "verified" || x.what === "unverified"}
            <label class="field" for="pq-data-{i}">
              Call data
              <textarea id="pq-data-{i}" rows="2" class="mono" spellcheck="false" bind:value={x.data} placeholder="0x…"></textarea>
            </label>
          {/if}
        {/if}
        {#if x.kind === "eth" || (x.kind === "call" && (!fnOf(x) || fnOf(x)?.stateMutability === "payable"))}
          <label class="field" for="pq-eth-{i}">
            {x.kind === "call" ? "ETH with it" : "Amount"}
            <span class="inline">
              <input id="pq-eth-{i}" type="text" inputmode="decimal" autocomplete="off" bind:value={x.eth} placeholder="0" />
              <span class="unit">ETH</span>
            </span>
          </label>
        {/if}
      </div>
    {/each}
    {#if calls.length > 1}<p class="faint small">The calls go together: if one fails, none happens.</p>{/if}
    {#if !pq.wallet}<p class="faint small">Connect a wallet to pay for gas</p>{/if}
  {/if}
  {#snippet actions()}
    {#if job?.error}
      <button class="btn" onclick={() => (sending = false)}>Close</button>
      <button class="btn primary" onclick={back}>Back</button>
    {:else if job?.done}
      <button class="btn primary" onclick={() => (sending = false)}>Done</button>
    {:else if job}
      <button class="btn" disabled>Sending…</button>
    {:else}
      <button class="btn quiet" onclick={() => calls.push(newCall())}><Icon name="plus" size={14} /> Add a call</button>
      <span class="grow"></span>
      {#if pq.wallet}<button class="btn primary" onclick={send} disabled={!!pq.busy || !pq.key}>Send</button>{:else}{@render connectWallet(true)}{/if}
    {/if}
  {/snippet}
</Dialog>

<Dialog bind:open={adding} title="Add funds" subtitle={pq.chainId ? `To the account on ${chainName(pq.chainId)}` : ""} onclose={() => pq.dismiss("fund")}>
  {#if fundJob}
    <PqSteps p={fundJob} {pq} />
  {:else}
    {#if pq.wallet}
      <div class="seg" role="tablist" aria-label="How to add funds">
        <button role="tab" aria-selected={!byQr} onclick={() => (byQr = false)}><Icon name="wallet" size={14} /> {pq.wallet.name}</button>
        <button role="tab" aria-selected={byQr} onclick={() => (byQr = true)}><Icon name="qr" size={14} /> QR code</button>
      </div>
    {/if}
    {#if byQr || !pq.wallet}
      {#if pq.address && pq.chainId}
        <div class="receive">
          <QrCode text={receiveUri} label="QR code of the account's address on {chainName(pq.chainId)}" />
          <span class="muted small">Scan with a phone wallet to send ETH on {chainName(pq.chainId)}</span>
          <Addr address={pq.address} chainId={pq.chainId} label="the account's address" />
        </div>
      {/if}
      {#if !pq.wallet}<p class="faint small">Or connect a wallet to add from it</p>{/if}
    {:else}
      <form
        id="pq-fund-form"
        class="field"
        onsubmit={(e) => {
          e.preventDefault();
          fund();
        }}
      >
        <label for="pq-fund">Amount</label>
        <span class="inline">
          <input id="pq-fund" type="text" inputmode="decimal" autocomplete="off" bind:value={fundAmount} />
          <span class="unit">ETH</span>
        </span>
      </form>
    {/if}
  {/if}
  {#snippet actions()}
    {#if fundJob?.error}
      <button class="btn" onclick={() => (adding = false)}>Close</button>
      <button class="btn primary" onclick={() => pq.dismiss("fund")}>Back</button>
    {:else if fundJob?.done}
      <button class="btn primary" onclick={() => (adding = false)}>Done</button>
    {:else if fundJob}
      <button class="btn" disabled>Adding…</button>
    {:else if pq.wallet && !byQr}
      <button class="btn primary" type="submit" form="pq-fund-form" disabled={!!pq.busy}>Add</button>
    {:else if pq.wallet}
      <button class="btn primary" onclick={() => (adding = false)}>Done</button>
    {:else}
      {@render connectWallet(true)}
    {/if}
  {/snippet}
</Dialog>

<Dialog bind:open={importing} title="Import token" subtitle={pq.chainId ? chainName(pq.chainId) : ""}>
  <form
    id="pq-token-form"
    class="field"
    onsubmit={(e) => {
      e.preventDefault();
      void importToken();
    }}
  >
    <label for="pq-token">Token address</label>
    <input id="pq-token" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={tokenText} placeholder="0x…" oninput={lookToken} />
    <span class="hint">
      {#if tokenSeen === "looking"}Looking it up…
      {:else if tokenSeen === "none"}Not a token
      {:else if tokenSeen}{tokenSeen.symbol} · {tokenSeen.name} · {tokenSeen.decimals} decimals{/if}
    </span>
  </form>
  {#snippet actions()}
    <button class="btn primary" type="submit" form="pq-token-form" disabled={!tokenSeen || typeof tokenSeen === "string"}>Import</button>
  {/snippet}
</Dialog>

<Dialog bind:open={connecting} title="Connect app" subtitle={pq.projectId ? "In the app, choose WalletConnect" : ""} onclose={() => (scanning = false)}>
  {#if !pq.projectId}
    <form
      class="field"
      onsubmit={(e) => {
        e.preventDefault();
        pq.saveProject(projectText);
      }}
    >
      <label for="pq-project">WalletConnect project ID</label>
      <span class="inline wide">
        <input id="pq-project" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={projectText} placeholder="32 hex digits" />
        <button class="btn" type="submit">Save</button>
      </span>
      <span class="hint">Free at <a class="link" href="https://dashboard.walletconnect.com" target="_blank" rel="noopener">walletconnect.com</a></span>
    </form>
  {:else}
    <form
      class="field"
      onsubmit={(e) => {
        e.preventDefault();
        void pair();
      }}
    >
      <label for="pq-wc">Its link</label>
      <span class="inline wide">
        <input id="pq-wc" type="text" autocomplete="off" spellcheck="false" class="mono" bind:value={wcLink} placeholder="wc:…" />
        <button class="btn primary" type="submit" disabled={!wcLink.trim().startsWith("wc:")}>Connect</button>
        <button class="btn" type="button" onclick={() => (scanning = !scanning)} aria-label="Scan the QR code" aria-pressed={scanning}><Icon name="qr" size={16} /></button>
      </span>
    </form>
    {#if scanning}<QrScan onfound={(t) => void pair(t)} />{/if}
    <p class="faint small">Apps reach the Dabao while Tiffin is open in this browser.</p>
  {/if}
</Dialog>

<details class="more">
  <summary>Details</summary>
  <div class="group">
    <div class="row">
      <Illustration name="key" />
      <span class="row-text">
        <span>
          Post-quantum key
          <InfoTip>{pq.f.scheme}</InfoTip>
        </span>
        {#if pq.key}<code class="sub addr">{toHex(pq.key)}</code>{:else}<span class="sub">…</span>{/if}
      </span>
      {#if pq.key}<span class="row-end">{@render copyButton(toHex(pq.key), "the public key")}</span>{/if}
    </div>
    {#if pq.usage}
      <div class="row">
        <Illustration name="fingerprint" />
        <span class="row-text">
          <span>
            Signatures
            <InfoTip>This key can make {pq.usage.limit.toLocaleString()} signatures. The Dabao counts them.</InfoTip>
          </span>
          <span class="sub">{(pq.usage.limit - pq.usage.used).toLocaleString()} left</span>
        </span>
      </div>
    {/if}
    {#if pq.address}
      <div class="row">
        <Illustration name="shield" />
        <span class="row-text"><span>Account</span><code class="sub addr">{pq.address}</code></span>
        <span class="row-end">
          {@render copyButton(pq.address, "the account's address")}
          {#if explorer(pq.chainId, "address", pq.address)}
            <a class="btn sm quiet" href={explorer(pq.chainId, "address", pq.address)} target="_blank" rel="noopener" aria-label="Open the account in the explorer"><Icon name="external" size={14} /></a>
          {/if}
        </span>
      </div>
    {/if}
  </div>
</details>

<style>
  .hero {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: var(--r-xl, 18px);
    background: linear-gradient(120deg, var(--surface) 44%, light-dark(#ebebfc, #242441));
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
  .top-end {
    display: flex;
    align-items: center;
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
  .apps-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .apps-head {
    margin-top: 28px;
  }
  .apps-head .group-title {
    margin: 0 4px 8px;
  }
  .apps-head .btn {
    color: var(--ink-3);
  }
  .summary {
    margin: 0;
    padding: 12px 14px;
    list-style: none;
    border: 1px solid var(--line);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-weight: 550;
  }
  .empty {
    margin: 0 4px;
  }
  .row.token {
    padding-top: 0;
    padding-bottom: 0;
  }
  .row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .coin {
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface-2);
    font-weight: 650;
    font-size: 0.85rem;
  }
  .amount {
    margin-left: auto;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .addr {
    font-size: 0.85rem;
    overflow-wrap: anywhere;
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
  .addr-row {
    gap: 4px;
    flex-wrap: wrap;
    display: flex;
    align-items: center;
  }
  .receive {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
  }
  .wicon {
    border-radius: 4px;
  }
  .chain {
    width: auto;
    height: 24px;
    padding: 0 6px;
    font-size: 0.8rem;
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
  .hero .callout {
    margin-top: 0;
  }
  .callout.progress {
    align-items: center;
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
</style>
