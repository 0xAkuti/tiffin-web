<script lang="ts">
  import { session, message, RELAY } from "../lib/session.svelte";
  import { router } from "../lib/router.svelte";
  import { backupParse } from "../lib/tiffin/device";
  import { kib, size, save, readFile, shortKey } from "../lib/format";
  import { defaultName, type UsageView } from "../lib/tiffin/core";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Dialog from "../lib/ui/Dialog.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import PageHeader from "../lib/ui/PageHeader.svelte";
  import SetupDialog from "../lib/ui/SetupDialog.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  const s = $derived(session.snapshot);

  let setup = $state(router.route.query.has("setup"));
  let computers = $state(false);
  let unpairing = $state<{ key: string; mine: boolean } | null>(null);
  let restoreData = $state<{ name: string; data: Uint8Array } | null>(null);
  let erasing = $state(false);
  let eraseText = $state("");
  let busy = $state(false);
  let backupPct = $state<number | null>(null);
  let restoreInput: HTMLInputElement | undefined = $state();

  async function act(fn: () => Promise<unknown>, done: string) {
    busy = true;
    try {
      await fn();
      if (done) toasts.show(done);
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
      await session.refresh();
    }
  }

  // pairing asks for a name first; renaming uses the same sheet
  let naming = $state<{ key: string | null; name: string } | null>(null);
  const pair = () => (naming = { key: null, name: defaultName() });

  async function saveName() {
    if (!naming) return;
    const { key, name } = naming;
    naming = null;
    if (key === null) await act(() => session.tiffin.pair(name), "Browser paired");
    else await act(() => session.tiffin.rename(key, name), "Renamed");
  }

  const nameOf = (k: string) => s?.computerNames[k] || (k === s?.thisComputer ? "This browser" : "Unnamed computer");

  // memory and storage, read again when the apps change
  let usage = $state<UsageView | null>(null);
  let usageError = $state("");
  const usageKey = $derived(s ? [...s.apps, ...s.firmware].map((a) => a.key + a.state).join() : "");
  async function loadUsage() {
    try {
      usage = await session.tiffin.usage(session.snapshot ?? undefined);
      usageError = "";
    } catch (e) {
      usage = null;
      usageError = message(e);
    }
  }
  $effect(() => {
    if (usageKey) void loadUsage();
  });

  let wiping = $state<{ identity: string; data: number } | null>(null);
  async function wipeOrphan() {
    if (!wiping) return;
    const w = wiping;
    wiping = null;
    await act(() => session.tiffin.wipeData(w.identity), "Data deleted");
    await loadUsage();
  }

  const titleOf = (key: string) => [...(s?.apps ?? []), ...(s?.firmware ?? [])].find((a) => a.key === key);
  const pct = (n: number, total: number) => `${Math.max(0, Math.min(100, (100 * n) / Math.max(total, 1)))}%`;

  async function unpair() {
    if (!unpairing) return;
    const u = unpairing;
    unpairing = null;
    await act(() => session.tiffin.unpair(u.key), u.mine ? "Browser unpaired" : "Computer unpaired");
  }

  async function backup() {
    backupPct = 0;
    await act(async () => {
      const data = await session.tiffin.backup((d, t) => (backupPct = Math.round((100 * d) / t)));
      save(data, `dabao-${new Date().toISOString().slice(0, 10)}.tfb`);
    }, "Backup saved");
    backupPct = null;
  }

  async function pickRestore(f: File | undefined) {
    if (!f) return;
    try {
      const data = await readFile(f);
      backupParse(data);
      restoreData = { name: f.name, data };
    } catch (e) {
      toasts.show(`${f.name}: ${message(e)}`, "error");
    }
  }

  async function restore() {
    if (!restoreData) return;
    const d = restoreData.data;
    restoreData = null;
    await act(() => session.tiffin.restore(d), "Backup restored");
  }

  async function erase() {
    erasing = false;
    eraseText = "";
    await act(() => session.tiffin.reset(), "Dabao erased");
  }

  async function lock() {
    await act(async () => {
      const n = await session.tiffin.lock();
      toasts.show(n ? `Locked ${n === 1 ? "1 app" : `${n} apps`}` : "Nothing was unlocked");
    }, "");
  }

  const appCount = $derived(s ? s.firmware.length + s.apps.length : 0);
</script>

<PageHeader title="Dabao" subtitle={s ? `${appCount === 1 ? "1 app" : `${appCount} apps`} · ${session.label}` : session.label}>
  {#snippet actions()}
    <button class="btn quiet" onclick={() => session.disconnect()}><Icon name="logout" size={16} /><span class="hide-sm">Disconnect</span></button>
  {/snippet}
</PageHeader>

{#if s}
  <h2 class="group-title">Security</h2>
  <div class="group">
    <div class="row">
      <span class="row-ico"><Icon name="words" /></span>
      <span class="row-text">
        <span>Keys</span>
        <span class="sub">{s.origin === 0 ? "Not set up yet" : "From your recovery phrase"}</span>
      </span>
      <span class="row-end">
        {#if s.origin === 0}
          <button class="btn sm primary" onclick={() => (setup = true)}>Set up</button>
        {:else}
          <span class="badge ok"><Icon name="check" size={12} /> Set up</span>
        {/if}
      </span>
    </div>
    <div class="row">
      <span class="row-ico"><Icon name="laptop" /></span>
      <span class="row-text">
        <span>This browser</span>
        <span class="sub">{s.paired ? `Paired as “${nameOf(s.thisComputer)}”: can install and remove apps` : "Not paired"}</span>
      </span>
      <span class="row-end">
        {#if !s.paired}<button class="btn sm primary" onclick={pair} disabled={busy}>Pair</button>{/if}
      </span>
    </div>
    <button class="row" onclick={() => (computers = true)}>
      <span class="row-ico"><Icon name="users" /></span>
      <span class="row-text">
        <span>Paired computers</span>
        <span class="sub">{s.computers.length ? s.computers.map(nameOf).join(", ") : "None yet"} · {s.computers.length} of 4</span>
      </span>
      <span class="row-end"><Icon name="next" size={16} /></span>
    </button>
    <button class="row" onclick={lock} disabled={busy}>
      <span class="row-ico"><Icon name="lock" /></span>
      <span class="row-text"><span>Lock now</span><span class="sub">Apps unlocked by a hold need a touch again</span></span>
    </button>
  </div>

  <h2 class="group-title">Data</h2>
  <div class="group">
    <button class="row" onclick={backup} disabled={busy || !s.paired || s.origin === 0}>
      <span class="row-ico"><Icon name="download" /></span>
      <span class="row-text">
        <span>{backupPct !== null ? `Backing up… ${backupPct}%` : "Back up"}</span>
        <span class="sub">Passkeys, PIN, authenticator accounts — sealed to this Dabao</span>
      </span>
    </button>
    <button class="row" onclick={() => restoreInput?.click()} disabled={busy || !s.paired}>
      <span class="row-ico"><Icon name="restore" /></span>
      <span class="row-text"><span>Restore</span><span class="sub">From a .tfb backup</span></span>
    </button>
  </div>
  <input bind:this={restoreInput} type="file" accept=".tfb" hidden onchange={(e) => { void pickRestore(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
  {#if !s.paired}<p class="faint small note">Pair this browser to back up and restore.</p>{/if}

  <h2 class="group-title">Memory and storage</h2>
  {#if usage && usage.ram && usage.store && usage.data && usage.rram}
    {@const [ramTotal, ramFree] = usage.ram}
    {@const [rramTotal, firmware] = usage.rram}
    {@const [, storeUsed] = usage.store}
    {@const dataUsed = usage.data[1] * usage.data[2]}
    {@const appRam = usage.rows.filter((r) => r.ram && r.place !== "firmware")}
    {@const builtInRam = usage.rows.filter((r) => r.ram && r.place === "firmware").reduce((n, r) => n + (r.ram ?? 0), 0)}
    <div class="group meters">
      <div class="meter-block">
        <div class="meter-head"><span><Icon name="memory" size={16} /> Memory</span><span class="faint">{size(ramTotal - ramFree)} of {size(ramTotal)} used</span></div>
        <div class="bar" role="img" aria-label="Memory: {size(ramTotal - ramFree)} of {size(ramTotal)} used">
          <span class="seg fw" style="width:{pct(usage.system + builtInRam, ramTotal)}"></span>
          {#each appRam as r, i (r.key)}{#if r.ram}<span class="seg app c{i % 4}" style="width:{pct(r.ram, ramTotal)}"></span>{/if}{/each}
        </div>
        <div class="legend">
          <span><i class="fw"></i>Firmware {size(usage.system + builtInRam)}</span>
          {#each appRam as r, i (r.key)}<span><i class="app c{i % 4}"></i>{r.title} {size(r.ram)}</span>{/each}
          <span><i class="free"></i>Free {size(ramFree)}</span>
        </div>
      </div>
      <div class="meter-block">
        <div class="meter-head"><span><Icon name="disk" size={16} /> Storage</span><span class="faint">{size(firmware + storeUsed + dataUsed)} of {size(rramTotal)} used</span></div>
        <div class="bar" role="img" aria-label="Storage: {size(firmware + storeUsed + dataUsed)} of {size(rramTotal)} used">
          <span class="seg fw" style="width:{pct(firmware, rramTotal)}"></span>
          {#if storeUsed}<span class="seg app c0" style="width:{pct(storeUsed, rramTotal)}"></span>{/if}
          {#if dataUsed}<span class="seg data" style="width:{pct(dataUsed, rramTotal)}"></span>{/if}
        </div>
        <div class="legend">
          <span><i class="fw"></i>Firmware {size(firmware)} (reserved)</span>
          <span><i class="app c0"></i>Apps {size(storeUsed)} of {size(usage.store[0])}</span>
          <span><i class="data"></i>App data {size(dataUsed)} of {size(usage.data[0] * usage.data[2])}</span>
        </div>
      </div>
    </div>
    <div class="group">
      <div class="row">
        <span class="row-ico"><Icon name="board" /></span>
        <span class="row-text">
          <span>Firmware</span>
          <span class="sub">The system and its services{s.firmware.length ? `, with ${s.firmware.map((f) => f.title).join(", ")} built in` : ""}</span>
        </span>
        <span class="row-end sizes"><span>{size(usage.system + builtInRam)} RAM</span><span class="faint">{size(firmware)}</span></span>
      </div>
      {#each usage.rows.filter((r) => r.place !== "firmware") as r (r.key)}
        {@const app = titleOf(r.key)}
        <a class="row" href="#/app/{r.key}">
          <span class="row-ico plain"><AppIcon appId={app?.appId ?? ""} title={r.title} size={28} /></span>
          <span class="row-text">
            <span>{r.title}</span>
            <span class="sub">{r.place === "ram" ? "Until restart" : r.ram === null ? "Not running" : "Running"}{r.data ? ` · data ${size(r.data)}` : ""}</span>
          </span>
          <span class="row-end sizes"><span>{r.ram !== null ? `${size(r.ram)} RAM` : "–"}</span><span class="faint">{r.stored ? size(r.stored) : ""}</span></span>
        </a>
      {/each}
      {#each usage.orphans as o (o.identity)}
        <div class="row">
          <span class="row-ico"><Icon name="database" /></span>
          <span class="row-text">
            <span>Data of a removed app</span>
            <span class="sub">{size(o.data)} · comes back if it is installed again · <span class="mono">{o.identity.slice(0, 8)}</span></span>
          </span>
          <button class="btn sm" onclick={() => (wiping = o)} disabled={busy || !s.paired}>Delete</button>
        </div>
      {/each}
    </div>
    <p class="faint small note">{s.storedCount} of 16 app places used. Code runs from storage; RAM holds what apps work on.</p>
  {:else}
    <div class="group">
      <div class="row">
        <span class="row-ico"><Icon name="memory" /></span>
        <span class="row-text"><span>Memory free</span>{#if usageError}<span class="sub">Update the Dabao's firmware to see more.</span>{/if}</span>
        <span class="row-end">{kib(s.ramRoom)}</span>
      </div>
      <div class="row">
        <span class="row-ico"><Icon name="package" /></span>
        <span class="row-text"><span>Installed apps</span></span>
        <span class="row-end">{s.storedCount} of 16</span>
      </div>
    </div>
  {/if}

  <div class="group danger-group">
    <button class="row danger" onclick={() => (erasing = true)} disabled={busy || !s.paired}>
      <span class="row-ico"><Icon name="trash" /></span>
      <span class="row-text"><span>Erase Dabao</span><span class="sub">Keys and app data</span></span>
    </button>
  </div>
{:else if session.error}
  <div class="callout danger"><Icon name="alert" /><span>{session.error}</span></div>
{/if}

{#if RELAY}
  <p class="faint small dev"><button class="link" onclick={() => session.connectRelay()}>Switch to the dev relay</button></p>
{/if}

<SetupDialog bind:open={setup} />

<Dialog bind:open={computers} title="Paired computers" subtitle="They can install and remove apps, back up and erase.">
  <div class="group">
    {#each s?.computers ?? [] as k (k)}
      {@const mine = k === s?.thisComputer}
      <div class="row">
        <span class="row-ico"><Icon name={mine ? "globe" : "laptop"} /></span>
        <span class="row-text">
          <span>{nameOf(k)}{#if mine} <span class="badge brand">This browser</span>{/if}</span>
          <span class="sub mono">{shortKey(k)}</span>
        </span>
        <button class="btn sm quiet icon" aria-label="Rename {nameOf(k)}" title="Rename" disabled={!s?.paired}
          onclick={() => { computers = false; naming = { key: k, name: s?.computerNames[k] ?? "" }; }}><Icon name="pencil" size={15} /></button>
        <button class="btn sm" onclick={() => { computers = false; unpairing = { key: k, mine }; }} disabled={!s?.paired}>Unpair</button>
      </div>
    {:else}
      <div class="row"><span class="muted">None yet.</span></div>
    {/each}
  </div>
  {#if s && !s.paired}<p class="faint small">Pair this browser to unpair others.</p>{/if}
</Dialog>

<Dialog open={!!naming} title={naming?.key === null ? "Pair this browser" : "Rename computer"}
  subtitle={naming?.key === null ? "The Dabao shows paired computers by this name. Then hold PB1 for 2 seconds." : "Every paired computer sees this name."}
  onclose={() => (naming = null)}>
  {#if naming}
    <form id="name-form" onsubmit={(e) => { e.preventDefault(); void saveName(); }}>
      <label class="field">Name<input type="text" bind:value={naming.name} maxlength="32" autocomplete="off" /></label>
    </form>
  {/if}
  {#snippet actions()}
    <button class="btn" onclick={() => (naming = null)}>Cancel</button>
    <button class="btn primary" type="submit" form="name-form" disabled={!naming?.name.trim()}>{naming?.key === null ? "Pair" : "Save"}</button>
  {/snippet}
</Dialog>

<Dialog open={!!wiping} title="Delete this data?" subtitle="It belonged to an app that was removed. It can't come back; you touch PB1 to confirm." onclose={() => (wiping = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (wiping = null)}>Cancel</button>
    <button class="btn danger solid" onclick={wipeOrphan}>Delete</button>
  {/snippet}
</Dialog>

<Dialog open={!!unpairing} title={unpairing?.mine ? "Unpair this browser?" : "Unpair this computer?"} subtitle="It can pair again later with a hold of PB1." onclose={() => (unpairing = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (unpairing = null)}>Cancel</button>
    <button class="btn danger solid" onclick={unpair}>Unpair</button>
  {/snippet}
</Dialog>

<Dialog open={!!restoreData} title="Restore {restoreData?.name ?? ''}?" subtitle="App data on the Dabao is replaced; anything added since is lost." onclose={() => (restoreData = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (restoreData = null)}>Cancel</button>
    <button class="btn danger solid" onclick={restore}>Restore</button>
  {/snippet}
</Dialog>

<Dialog bind:open={erasing} title="Erase your Dabao?">
  <p class="muted">
    Removes its keys and all app data: passkeys, PIN, authenticator accounts. Apps and paired computers stay.
    {s?.origin ? "Your recovery phrase brings the keys back, not the data." : "Without a recovery phrase this can’t be undone."}
  </p>
  <label class="field">Type ERASE to confirm<input type="text" bind:value={eraseText} autocomplete="off" autocapitalize="characters" /></label>
  {#snippet actions()}
    <button class="btn" onclick={() => (erasing = false)}>Cancel</button>
    <button class="btn danger solid" onclick={erase} disabled={eraseText !== "ERASE"}>Erase</button>
  {/snippet}
</Dialog>

<style>
  .danger-group {
    margin-top: 28px;
  }
  .note {
    margin: 8px 4px 0;
  }
  .row-end {
    font-variant-numeric: tabular-nums;
  }
  .sizes {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    font-size: 0.88rem;
    white-space: nowrap;
  }
  .row-ico.plain {
    background: none;
  }
  a.row {
    color: inherit;
    text-decoration: none;
  }
  .meters {
    padding: 14px 16px;
    display: grid;
    gap: 18px;
  }
  .meter-head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 8px;
    font-size: 0.9rem;
  }
  .meter-head > span:first-child {
    display: flex;
    gap: 7px;
    align-items: center;
    font-weight: 600;
  }
  .bar {
    display: flex;
    height: 10px;
    border-radius: 99px;
    overflow: hidden;
    background: var(--surface-3);
  }
  .seg {
    height: 100%;
  }
  .seg + .seg {
    border-left: 2px solid var(--surface);
  }
  .fw {
    background: var(--ink-3);
  }
  .data {
    background: var(--warn);
  }
  .c0 {
    background: var(--brand);
  }
  .c1 {
    background: oklch(0.62 0.13 250);
  }
  .c2 {
    background: oklch(0.65 0.13 150);
  }
  .c3 {
    background: oklch(0.6 0.15 320);
  }
  .free {
    background: var(--surface-3);
    border: 1px solid var(--line-strong);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin-top: 8px;
    font-size: 0.8rem;
    color: var(--ink-3);
  }
  .legend span {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .legend i {
    width: 9px;
    height: 9px;
    border-radius: 3px;
    display: inline-block;
  }
  button.row:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .dev {
    margin-top: 24px;
  }
  @media (max-width: 520px) {
    .hide-sm {
      display: none;
    }
  }
</style>
