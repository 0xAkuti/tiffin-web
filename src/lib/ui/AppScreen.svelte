<script lang="ts">
  // An app's own screen, from its host.json (tiffin docs/app-commands.md): its list as rows, a
  // main action whose results join the rows (TOTP's codes, with a countdown), add, row actions.
  import { session, message } from "../session.svelte";
  import { command, refName, render, type Command, type Record_ } from "../tiffin/appcli";
  import { parseOtp, uniqueNames, type OtpAccount } from "../tiffin/otpauth";
  import QrScan from "./QrScan.svelte";
  import type { AppView } from "../tiffin/core";
  import type { Host } from "../tiffin/package";
  import CommandForm from "./CommandForm.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { app, host }: { app: AppView; host: Host } = $props();

  const screen = $derived(host.screen!);
  const cli = $derived(host.cli!);
  const listCmd = $derived(command(cli, refName(screen.list)!)!);
  const refreshCmd = $derived(screen.refresh ? command(cli, screen.refresh.command) : undefined);
  const addCmd = $derived(screen.add ? command(cli, refName(screen.add)!) : undefined);
  const countdown = $derived(screen.columns.find((c) => c.countdown)?.field);
  const copyCol = $derived(screen.columns.find((c) => c.pad));

  let rows = $state<Record_[]>([]);
  let loaded = $state(false);
  let error = $state("");
  let busy = $state(false);
  // seconds left per row, ticking down; when it reaches 0 the row's fresh values are stale
  let left = $state<Record<string, number>>({});
  let fresh = $state<Record<string, Record_>>({});
  let spans = $state<Record<string, number>>({});
  let adding = $state(false);
  let addValues = $state<Record<string, string>>({});
  let confirming = $state<{ label: string; question: string; cmd: string; arg: string; value: string } | null>(null);

  // --- adding from an authenticator QR code: for an add command that takes a base32 secret ---
  const takesSecret = $derived(!!addCmd?.args?.some((a) => a.type === "base32"));
  type Found = { a: OtpAccount; name: string; why: string | null; pick: boolean };
  let found = $state<Found[]>([]);
  let scanned = $state("");
  let qrError = $state("");

  /** The add command's form values for an account, by what each argument takes. */
  function otpValues(c: Command, a: OtpAccount, name: string): { values: Record<string, string>; why: string | null } {
    const values: Record<string, string> = {};
    let why: string | null = a.type === "hotp" ? "counter-based codes (HOTP) aren't supported" : null;
    let named = false;
    for (const arg of c.args ?? []) {
      if (arg.type === "base32") values[arg.name] = a.secret;
      else if (arg.type === "text" && !named && !arg.many) {
        values[arg.name] = name;
        named = true;
      } else if (arg.type === "choice" && arg.choices) {
        if (a.algorithm in arg.choices) values[arg.name] = a.algorithm;
        else if (Object.keys(arg.choices).some((k) => /^(sha|md)/.test(k))) why ??= `${a.algorithm.toUpperCase()} isn't supported`;
      } else if (arg.type === "int") {
        const v = /digit/.test(arg.name) ? a.digits : /period|step|interval|second/.test(arg.name) ? a.period : null;
        if (v === null) continue;
        if ((arg.min != null && v < arg.min) || (arg.max != null && v > arg.max)) why ??= `${v} ${arg.label ?? arg.name} isn't supported`;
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
    if (added) toasts.show(`Added ${added === 1 ? "1 account" : `${added} accounts`} to your Dabao`);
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
    try {
      const r = await run(addCmd.name, addValues);
      toasts.show(r.done ? r.done.replace(/^./, (c) => c.toUpperCase()) : "Done");
      adding = false;
      addValues = {};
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
      const r = await run(c.cmd, { [c.arg]: c.value });
      toasts.show(r.done ? r.done.replace(/^./, (x) => x.toUpperCase()) : `${c.label}: done`);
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

  function cell(row: Record_, col: (typeof screen.columns)[number]): string {
    const k = String(row[screen.key]);
    const merged: Record_ = { ...row, ...(fresh[k] ?? {}) };
    if (col.countdown) return left[k] ? `${left[k]}s` : "";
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
    if (!copyCol) return;
    const v = cell(row, copyCol);
    if (!v) return;
    await navigator.clipboard.writeText(v).catch(() => undefined);
    toasts.show(`${row[screen.key]}: copied`);
  }

</script>

<section class="card screen">
  <div class="bar">
    <h2>{listCmd.label ?? "List"}</h2>
    <div class="row">
      {#if addCmd}
        <button class="btn ghost small" onclick={() => (adding = true)}><Icon name="plus" size={16} /> {addCmd.label ?? "Add"}</button>
      {/if}
      {#if refreshCmd && rows.length}
        <button class="btn primary small" onclick={refresh} disabled={busy}>
          <Icon name="hand" size={16} /> {screen.refresh?.label ?? refreshCmd.label ?? "Refresh"}
        </button>
      {/if}
    </div>
  </div>

  {#if error}
    <div class="notice danger"><Icon name="alert" /><span>{error}</span></div>
  {:else if !loaded}
    <p class="muted pad">Loading…</p>
  {:else if !rows.length}
    <div class="empty">
      <p class="muted">{screen.empty || listCmd.reply?.empty || "Nothing here yet."}</p>
      {#if addCmd}<button class="btn primary" onclick={() => (adding = true)}><Icon name="plus" size={18} /> {addCmd.label ?? "Add"}</button>{/if}
    </div>
  {:else}
    <ul class="rows">
      {#each rows as row (String(row[screen.key]))}
        {@const k = String(row[screen.key])}
        <li class:live={!!fresh[k]}>
          {#each screen.columns as col, i (col.field + i)}
            {#if col.countdown}
              {#if left[k]}
                <span class="ring" style="--p:{(left[k] / Math.max(1, spans[k] ?? 30)) * 100}" title="{left[k]} seconds left" aria-label="{left[k]} seconds left">
                  <span>{left[k]}</span>
                </span>
              {/if}
            {:else if col.pad}
              {#if cell(row, col)}
                <button class="code" onclick={() => copy(row)} title="Copy">{grouped(cell(row, col))}</button>
              {:else}
                <span class="code placeholder" aria-label="Hidden until you show the codes">••• •••</span>
              {/if}
            {:else}
              <span class={i === 0 ? "name" : "val muted"}>{cell(row, col)}</span>
            {/if}
          {/each}
          {#each screen.actions ?? [] as action (action.command)}
            <button class="btn icon ghost act" aria-label="{action.label ?? action.command} {k}" onclick={() => ask(row, action)}>
              <Icon name={/remov|delet/i.test(action.command + (action.label ?? "")) ? "trash" : "next"} size={16} />
            </button>
          {/each}
        </li>
      {/each}
    </ul>
    {#if refreshCmd && !Object.keys(fresh).length}
      <p class="faint small hint">{refreshCmd.touch ? `${screen.refresh?.label ?? "Refresh"} asks for a touch on the Dabao.` : ""}</p>
    {/if}
  {/if}
</section>

{#if addCmd}
  <Dialog bind:open={adding} title={addCmd.label ?? "Add"}>
    {#if found.length}
      <p>This export holds {found.length} accounts. Pick the ones to keep on your Dabao:</p>
      <ul class="found">
        {#each found as f, i (i)}
          <li>
            <label>
              <input type="checkbox" bind:checked={f.pick} disabled={!!f.why} />
              <span class="fname"><strong>{f.name}</strong>{#if f.why}<span class="small" style="color:var(--danger)">{f.why}</span>{:else}<span class="faint small">{f.a.algorithm.toUpperCase()} · {f.a.digits} digits · {f.a.period} s</span>{/if}</span>
            </label>
          </li>
        {/each}
      </ul>
    {:else}
      {#if adding && takesSecret && !scanned}
        <QrScan onfound={onQr} />
      {/if}
      {#if scanned}
        <div class="notice brand"><Icon name="check" /><span>Found <strong>{scanned}</strong>. Check the name, then add it.</span></div>
      {/if}
      {#if qrError}<div class="notice danger" role="alert"><Icon name="alert" /><span>{qrError}</span></div>{/if}
      {#if takesSecret && !scanned}<p class="or faint small">or type the key the website shows</p>{/if}
      <form id="add-form" onsubmit={(e) => { e.preventDefault(); void add(); }}>
        <CommandForm command={addCmd} bind:values={addValues} idPrefix="add" />
      </form>
    {/if}
    {#snippet actions()}
      <button class="btn ghost" onclick={() => (adding = false)}>Cancel</button>
      {#if found.length}
        {@const n = found.filter((f) => f.pick).length}
        <button class="btn primary" onclick={addMany} disabled={busy || !n}>{busy ? "Adding…" : `Add ${n === 1 ? "1 account" : `${n} accounts`}`}</button>
      {:else}
        <button class="btn primary" type="submit" form="add-form" disabled={busy}>{addCmd.label ?? "Add"}</button>
      {/if}
    {/snippet}
  </Dialog>
{/if}

<Dialog open={!!confirming} title={confirming?.label ?? ""} onclose={() => (confirming = null)}>
  <p>{confirming?.question}</p>
  {#snippet actions()}
    <button class="btn ghost" onclick={() => (confirming = null)}>Cancel</button>
    <button class="btn danger solid" onclick={act} disabled={busy}>{confirming?.label}</button>
  {/snippet}
</Dialog>

<style>
  .screen {
    margin-bottom: 16px;
    overflow: hidden;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 16px 20px;
    border-bottom: 1px solid var(--line);
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .rows li {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 64px;
    padding: 10px 12px 10px 20px;
    border-bottom: 1px solid var(--line);
  }
  .rows li:last-child {
    border-bottom: 0;
  }
  .name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .val {
    font-size: 0.9rem;
  }
  .code {
    border: 0;
    background: none;
    padding: 4px 8px;
    border-radius: 8px;
    color: var(--ink);
    font: 650 1.45rem/1 var(--mono);
    letter-spacing: 0.04em;
    cursor: pointer;
  }
  .code:hover {
    background: var(--surface-2);
  }
  .live .code {
    color: var(--brand);
  }
  .placeholder {
    color: var(--ink-3);
    cursor: default;
    letter-spacing: 0.1em;
  }
  .ring {
    --p: 100;
    position: relative;
    width: 34px;
    height: 34px;
    flex: none;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: conic-gradient(var(--brand) calc(var(--p) * 1%), var(--surface-2) 0);
    transition: background 1s linear;
  }
  .ring span {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--surface);
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--ink-2);
  }
  .act {
    flex: none;
    color: var(--ink-3);
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    padding: 36px 20px;
    text-align: center;
  }
  .notice {
    margin: 16px;
  }
  .hint {
    padding: 10px 20px 14px;
  }
  .or {
    text-align: center;
    margin: -4px 0;
  }
  .found {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 50dvh;
    overflow: auto;
  }
  .found label {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--surface-2);
    cursor: pointer;
  }
  .found input {
    margin-top: 4px;
  }
  .fname {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 480px) {
    .val {
      display: none;
    }
    .code {
      font-size: 1.2rem;
    }
  }
</style>
