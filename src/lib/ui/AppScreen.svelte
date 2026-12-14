<script lang="ts">
  // An app's own screen, from its host.json (tiffin docs/app-commands.md): its list as rows, a
  // main action whose results join the rows (TOTP's codes, with a countdown), add, row actions.
  // An add command that takes a base32 secret can be filled from an authenticator QR code.
  import { session, message } from "../session.svelte";
  import { command, refName, render, type Command, type Record_ } from "../tiffin/appcli";
  import { parseOtp, uniqueNames, type OtpAccount } from "../tiffin/otpauth";
  import type { AppView } from "../tiffin/core";
  import type { Host } from "../tiffin/package";
  import CommandForm from "./CommandForm.svelte";
  import Menu from "./Menu.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import QrScan from "./QrScan.svelte";
  import { toasts } from "./toast.svelte";

  let { app, host }: { app: AppView; host: Host } = $props();

  const screen = $derived(host.screen!);
  const cli = $derived(host.cli!);
  const listCmd = $derived(command(cli, refName(screen.list)!)!);
  const refreshCmd = $derived(screen.refresh ? command(cli, screen.refresh.command) : undefined);
  const addCmd = $derived(screen.add ? command(cli, refName(screen.add)!) : undefined);
  const countdown = $derived(screen.columns.find((c) => c.countdown)?.field);
  const codeCol = $derived(screen.columns.find((c) => c.pad));
  const nameCol = $derived(screen.columns.find((c) => !c.pad && !c.countdown));
  const takesSecret = $derived(!!addCmd?.args?.some((a) => a.type === "base32"));

  let rows = $state<Record_[]>([]);
  let query = $state("");
  const filtered = $derived(rows.filter((r) => !query.trim() || value(r, nameCol).toLowerCase().includes(query.trim().toLowerCase())));
  let loaded = $state(false);
  let error = $state("");
  let busy = $state(false);
  // seconds left per row, ticking down; at 0 the row's fresh values are stale
  let left = $state<Record<string, number>>({});
  let fresh = $state<Record<string, Record_>>({});
  let spans = $state<Record<string, number>>({});
  let copiedKey = $state("");
  let adding = $state(false);
  let addValues = $state<Record<string, string>>({});
  let confirming = $state<{ label: string; question: string; cmd: string; arg: string; value: string } | null>(null);

  // --- adding from an authenticator QR code ---
  type Found = { a: OtpAccount; name: string; why: string | null; pick: boolean };
  let found = $state<Found[]>([]);
  let scanned = $state("");
  let qrError = $state("");

  /** The add command's form values for an account, by what each argument takes. */
  function otpValues(c: Command, a: OtpAccount, name: string): { values: Record<string, string>; why: string | null } {
    const values: Record<string, string> = {};
    let why: string | null = a.type === "hotp" ? "Counter-based (HOTP), not supported" : null;
    let named = false;
    for (const arg of c.args ?? []) {
      if (arg.type === "base32") values[arg.name] = a.secret;
      else if (arg.type === "text" && !named && !arg.many) {
        values[arg.name] = name;
        named = true;
      } else if (arg.type === "choice" && arg.choices) {
        if (a.algorithm in arg.choices) values[arg.name] = a.algorithm;
        else if (Object.keys(arg.choices).some((k) => /^(sha|md)/.test(k))) why ??= `${a.algorithm.toUpperCase()} not supported`;
      } else if (arg.type === "int") {
        const v = /digit/.test(arg.name) ? a.digits : /period|step|interval|second/.test(arg.name) ? a.period : null;
        if (v === null) continue;
        if ((arg.min != null && v < arg.min) || (arg.max != null && v > arg.max)) why ??= `${v} ${arg.label ?? arg.name} not supported`;
        values[arg.name] = String(v);
      }
    }
    return { values, why };
  }

  function onQr(text: string) {
    qrError = "";
    let accounts: OtpAccount[];
    try {
      accounts = parseOtp(text);
    } catch (e) {
      qrError = message(e);
      return;
    }
    const names = uniqueNames(accounts, rows.map((r) => String(r[screen.key])));
    const list = accounts.map((a, i) => {
      const why = otpValues(addCmd!, a, names[i]).why;
      return { a, name: names[i], why, pick: !why };
    });
    if (list.length === 1) {
      if (list[0].why) {
        qrError = `${list[0].name}: ${list[0].why}`;
        return;
      }
      addValues = otpValues(addCmd!, list[0].a, list[0].name).values;
      scanned = list[0].name;
      return;
    }
    found = list;
  }

  async function addMany() {
    if (!addCmd) return;
    busy = true;
    let added = 0;
    const failed: string[] = [];
    for (const f of found.filter((x) => x.pick)) {
      try {
        await run(addCmd.name, otpValues(addCmd, f.a, f.name).values);
        added++;
      } catch (e) {
        failed.push(`${f.name} (${message(e)})`);
      }
    }
    busy = false;
    if (added) toasts.show(`Added ${added === 1 ? "1 account" : `${added} accounts`}`);
    if (failed.length) toasts.show(`Not added: ${failed.join("; ")}`, "error");
    if (!failed.length) adding = false;
    found = found.filter((f) => f.pick && failed.some((x) => x.startsWith(f.name)));
    await load();
  }

  $effect(() => {
    if (!adding) {
      addValues = {};
      found = [];
      scanned = "";
      qrError = "";
    }
  });

  // --- the list ---

  const run = (name: string, values: Record<string, string | string[] | undefined>) =>
    session.tiffin.runCommand(app.appId, host, app.key, name, values);

  async function load() {
    try {
      const r = await run(listCmd.name, {});
      rows = r.records ?? [];
      error = "";
    } catch (e) {
      error = message(e);
    } finally {
      loaded = true;
    }
  }

  $effect(() => {
    void app.key;
    void load();
  });

  $effect(() => {
    const t = setInterval(() => {
      let changed = false;
      const next = { ...left };
      for (const k of Object.keys(next)) {
        if (next[k] > 0) {
          next[k] -= 1;
          changed = true;
          if (next[k] === 0) delete fresh[k];
        }
      }
      if (changed) left = next;
    }, 1000);
    return () => clearInterval(t);
  });

  async function refresh() {
    if (!refreshCmd) return;
    busy = true;
    try {
      const r = await run(refreshCmd.name, {});
      const next: Record<string, Record_> = {};
      const l: Record<string, number> = {};
      const span: Record<string, number> = {};
      for (const rec of r.records ?? []) {
        const k = String(rec[screen.key]);
        next[k] = rec;
        if (countdown && typeof rec[countdown] === "number") l[k] = rec[countdown] as number;
        // the ring's full turn: the row's period when it has one (TOTP), else the time it started with
        const period = rows.find((x) => String(x[screen.key]) === k)?.period;
        if (countdown) span[k] = typeof period === "number" && period >= l[k] ? period : l[k];
      }
      fresh = next;
      left = l;
      spans = span;
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
    }
  }

  async function add() {
    if (!addCmd) return;
    busy = true;
    const nameArg = addCmd.args?.find((a) => a.type === "text" && !a.many)?.name;
    try {
      await run(addCmd.name, addValues);
      toasts.show(nameArg && addValues[nameArg] ? `Added ${addValues[nameArg]}` : "Added");
      adding = false;
      await load();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
    }
  }

  async function act() {
    if (!confirming) return;
    const c = confirming;
    busy = true;
    try {
      await run(c.cmd, { [c.arg]: c.value });
      toasts.show(`${c.label}: ${c.value}`);
      confirming = null;
      delete fresh[c.value];
      await load();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
    }
  }

  function ask(row: Record_, action: NonNullable<typeof screen.actions>[number]) {
    const merged = { ...row, ...(fresh[String(row[screen.key])] ?? {}) };
    confirming = {
      label: action.label ?? action.command,
      question: render(action.confirm || `${action.label ?? action.command} {${screen.key}}?`, merged),
      cmd: action.command,
      arg: action.arg,
      value: String(row[screen.key]),
    };
  }

  function value(row: Record_, col: (typeof screen.columns)[number] | undefined): string {
    if (!col) return "";
    const merged: Record_ = { ...row, ...(fresh[String(row[screen.key])] ?? {}) };
    const v = merged[col.field];
    if (v === undefined) return "";
    if (col.pad && typeof v === "number") {
      const w = merged[col.pad];
      return String(v).padStart(typeof w === "number" ? w : 0, "0");
    }
    return String(v);
  }

  /** a code, grouped for reading: 123 456 */
  const grouped = (s: string) => (/^\d{6,8}$/.test(s) ? s.replace(/^(\d{3,4})(\d{3,4})$/, "$1 $2") : s);

  async function copy(row: Record_) {
    const v = value(row, codeCol);
    if (!v) return;
    try {
      await navigator.clipboard.writeText(v);
    } catch {
      toasts.show("Couldn’t copy the code", "error");
      return;
    }
    copiedKey = String(row[screen.key]);
    setTimeout(() => copiedKey === String(row[screen.key]) && (copiedKey = ""), 1500);
  }

  // other columns than the name, the code and the countdown: a quiet second line
  const extra = $derived(screen.columns.filter((c) => c !== nameCol && c !== codeCol && !c.countdown));
</script>

{#if rows.length}
  <div class="tf-toolbar toolbar">
    {#if nameCol && (rows.length > 5 || query)}
      <input type="search" bind:value={query} aria-label="Search by name" placeholder="Search by name" />
    {/if}
    {#if addCmd}
      <button class="btn" onclick={() => (adding = true)}><Icon name="plus" size={16} /> {addCmd.label ?? "Add"}</button>
    {/if}
    {#if refreshCmd && rows.length}
      <button class="btn primary" onclick={refresh} disabled={busy}>
        <Icon name={refreshCmd.touch ? "hand" : "refresh"} size={16} /> {screen.refresh?.label ?? refreshCmd.label ?? "Refresh"}
      </button>
    {/if}
  </div>
{/if}

{#if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else if !loaded}
  <div class="group">{#each [1, 2] as i (i)}<div class="row"><span class="sk"></span></div>{/each}</div>
{:else if !rows.length}
  <div class="empty">
    <span class="eico"><Icon name="qr" size={26} /></span>
    <p>{screen.empty || listCmd.reply?.empty || "Nothing here yet."}</p>
    {#if addCmd}<button class="btn primary" onclick={() => (adding = true)}><Icon name="plus" size={16} /> {addCmd.label ?? "Add"}</button>{/if}
  </div>
{:else}
  <ul class="list group tf-list" class:codes={!!codeCol}>
    {#each filtered as row (String(row[screen.key]))}
      {@const k = String(row[screen.key])}
      {@const code = value(row, codeCol)}
      <li class="row" class:live={!!fresh[k]}>
        <span class="row-text">
          <span class="nm">{value(row, nameCol)}</span>
          {#if extra.length}<span class="sub">{extra.map((c) => value(row, c)).filter(Boolean).join(" · ")}</span>{/if}
        </span>
        {#if codeCol}
          {#if code}
            <button class="code" onclick={() => copy(row)} title="Copy" aria-label="Copy code for {k}">
              {copiedKey === k ? "Copied" : grouped(code)}<Icon name={copiedKey === k ? "check" : "copy"} size={16} />
            </button>
          {:else}
            <span class="code hidden" aria-label="Hidden">••• •••</span>
          {/if}
        {/if}
        {#if countdown}
          <span class="ring" class:on={!!left[k]} style="--p:{left[k] ? (left[k] / Math.max(1, spans[k] ?? 30)) * 100 : 0}" aria-label={left[k] ? `${left[k]} seconds left` : undefined}>
            {#if left[k]}<span>{left[k]}</span>{/if}
          </span>
        {/if}
        {#if screen.actions?.length}
          <span class="act">
            <Menu label={"More for " + k} items={screen.actions.map(action => ({
              label: action.label ?? action.command,
              danger: /remov|delet/i.test(action.command),
              disabled: busy,
              onselect: () => ask(row, action),
            }))} />
          </span>
        {/if}
      </li>
    {:else}
      <li class="tf-empty">No matches<button class="btn" onclick={() => query = ""}>Clear search</button></li>
    {/each}
  </ul>
  {#if refreshCmd?.touch && !Object.keys(fresh).length}
    <p class="faint small hint"><Icon name="hand" size={13} /> Codes appear after a touch on the Dabao.</p>
  {/if}
{/if}

{#if addCmd}
  <Dialog bind:open={adding} title={addCmd.label ?? "Add"}>
    {#if found.length}
      <p class="muted">{found.length} accounts found. Choose which to add:</p>
      <ul class="found">
        {#each found as f, i (i)}
          <li>
            <label class:off={!!f.why}>
              <input type="checkbox" bind:checked={f.pick} disabled={!!f.why} />
              <span class="fname">
                <span>{f.name}</span>
                <span class="small" class:why={!!f.why}>{f.why ?? `${f.a.algorithm.toUpperCase()} · ${f.a.digits} digits · ${f.a.period}s`}</span>
              </span>
            </label>
          </li>
        {/each}
      </ul>
    {:else}
      {#if takesSecret && !scanned}
        <QrScan onfound={onQr} />
        <div class="or"><span>or enter it yourself</span></div>
      {/if}
      {#if scanned}
        <div class="callout ok"><Icon name="check-circle" /><span>Found <strong>{scanned}</strong></span></div>
      {/if}
      {#if qrError}<div class="callout danger" role="alert"><Icon name="alert" /><span>{qrError}</span></div>{/if}
      <form id="add-form" onsubmit={(e) => { e.preventDefault(); void add(); }}>
        <CommandForm command={addCmd} bind:values={addValues} idPrefix="add" />
      </form>
    {/if}
    {#snippet actions()}
      <button class="btn" onclick={() => (adding = false)}>Cancel</button>
      {#if found.length}
        {@const n = found.filter((f) => f.pick).length}
        <button class="btn primary" onclick={addMany} disabled={busy || !n}>{busy ? "Adding…" : `Add ${n === 1 ? "1 account" : `${n} accounts`}`}</button>
      {:else}
        <button class="btn primary" type="submit" form="add-form" disabled={busy}>{addCmd.label ?? "Add"}</button>
      {/if}
    {/snippet}
  </Dialog>
{/if}

<Dialog open={!!confirming} title={confirming?.question ?? ""} onclose={() => (confirming = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (confirming = null)}>Cancel</button>
    <button class="btn danger solid" onclick={act} disabled={busy}>{confirming?.label}</button>
  {/snippet}
</Dialog>

<style>
  .toolbar { justify-content: flex-end; gap: 8px; }
  .toolbar input { max-width: 24rem; margin-right: auto; }
  .list .row { padding: 14px 16px; }
  .codes .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 4px 12px;
  }
  .codes .row-text { grid-area: 1 / 1; }
  .codes .code { grid-area: 2 / 1; }
  .codes .ring { grid-area: 1 / 2 / 3; }
  .codes .act { grid-area: 1 / 3 / 3; }
  .nm { font-size: 1rem; font-weight: 580; overflow-wrap: anywhere; }
  .code {
    border: 0;
    background: none;
    display: flex;
    align-items: center;
    justify-self: start;
    gap: 10px;
    padding: 6px 0;
    border-radius: var(--r-sm);
    color: var(--ink);
    font: 600 1.55rem/1.1 var(--mono);
    letter-spacing: 0.02em;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    min-width: 6.2ch;
    text-align: right;
  }
  button.code:hover {
    background: var(--brand-soft);
  }
  .live .code {
    color: var(--brand);
  }
  .code.hidden {
    color: var(--line-strong);
    cursor: default;
    letter-spacing: 0.06em;
  }
  .ring {
    --p: 0;
    position: relative;
    width: 36px;
    height: 36px;
    flex: none;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: conic-gradient(var(--signal) calc(var(--p) * 1%), var(--surface-3) 0);
    opacity: 0.25;
    transition: opacity 0.2s;
  }
  .ring.on {
    opacity: 1;
  }
  .ring::before {
    content: "";
    position: absolute;
    inset: 3px;
    border-radius: 50%;
    background: var(--surface);
  }
  .ring span {
    position: relative;
    font: 650 .8rem var(--mono);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .act :global(button[popovertarget]) {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
    color: var(--ink-2);
  }
  .act :global(button[popovertarget]:hover) { background: var(--surface-2); }
  @media (max-width: 600px) {
    .toolbar input { flex-basis: 100%; max-width: none; }
    .toolbar .btn { flex: 1; padding-inline: 8px; font-size: .88rem; }
    .list .row { padding: 12px 8px 12px 14px; gap: 3px 6px; }
  }
  .hint {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 10px 4px 0;
  }
  .empty {
    background: var(--surface);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 48px 16px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--r-lg);
    text-align: center;
    color: var(--ink-2);
  }
  .empty p {
    max-width: 34ch;
  }
  .eico {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 15px;
    background: color-mix(in srgb, var(--signal) 12%, var(--surface));
    color: var(--signal-ink);
  }
  .sk {
    height: 14px;
    width: 40%;
    border-radius: 4px;
    background: var(--surface-2);
  }
  .or {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--ink-3);
    font-size: 0.82rem;
  }
  .or::before,
  .or::after {
    content: "";
    flex: 1;
    height: 1px;
    background: var(--line);
  }
  .found {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--r);
    max-height: 50dvh;
    overflow: auto;
  }
  .found li + li {
    border-top: 1px solid var(--line);
  }
  .found label {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 14px;
    cursor: pointer;
  }
  .found label.off {
    cursor: default;
    opacity: 0.7;
  }
  .fname {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .fname .small {
    color: var(--ink-3);
  }
  .fname .why {
    color: var(--danger);
  }
  @media (max-width: 380px) {
    .code { font-size: 1.2rem; }
    .toolbar .btn { font-size: .81rem; }
  }
</style>
