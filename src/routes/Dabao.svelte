<script lang="ts">
  import { session, message, RELAY } from "../lib/session.svelte";
  import { router } from "../lib/router.svelte";
  import { backupParse } from "../lib/tiffin/device";
  import { kib, size, save, readFile, shortKey } from "../lib/format";
  import { defaultName, usbDevices, type UsageView } from "../lib/tiffin/core";
  import UsageBars from "../lib/ui/UsageBars.svelte";
  import { firmwareFlow } from "../lib/firmware.svelte";
  import { isNewer, latest, loadFirmware, type FirmwareRelease } from "../lib/tiffin/firmware";
  import Dialog from "../lib/ui/Dialog.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import InfoTip from "../lib/ui/InfoTip.svelte";
  import Notice from "../lib/ui/Notice.svelte";
  import PageHeader from "../lib/ui/PageHeader.svelte";
  import HelpLink from "../lib/ui/HelpLink.svelte";
  import SetupDialog from "../lib/ui/SetupDialog.svelte";
  import VerifyPhraseDialog from "../lib/ui/VerifyPhraseDialog.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  const s = $derived(session.snapshot);
  const usb = $derived(s?.usb ? usbDevices(s.usb, [...s.apps, ...s.firmware]) : null);

  let setup = $state(router.route.query.has("setup"));
  let verifying = $state(false);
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

  // firmware: what it runs, what's published, and how it starts
  let published = $state<FirmwareRelease[]>([]);
  $effect(() => {
    loadFirmware().then((l) => (published = l.releases), () => (published = []));
  });
  const newest = $derived(s?.release ? latest(published) : null);
  const update = $derived(newest && s?.release && isNewer(newest, s.release.version) ? newest : null);

  async function setStraight(straight: boolean) {
    await act(() => session.tiffin.setBootWait(!straight), straight ? "Tiffin starts straight away" : "The Dabao waits in its bootloader at every start");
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

{#if s?.usb?.reconnect}
  <div class="callout gap" role="status"><Icon name="board" /><span>Unplug your Dabao and plug it back in to apply USB changes.</span></div>
{/if}

{#if s?.release?.bench}
  <div class="callout danger gap" role="alert"><Icon name="alert" /><span>Bench firmware. Don't use it for real keys.</span></div>
{/if}

{#if s}
  {#if !s.paired}
    <div class="notices">
      <Notice icon="laptop" tone="brand" title="Pair this browser" text="to make changes.">
        <button class="btn sm primary" onclick={pair} disabled={busy}>Pair</button>
      </Notice>
    </div>
  {/if}
  <h2 class="group-title">Security<HelpLink kind="inline" page="use/set-up/" label="Help: recovery phrase and pairing" /></h2>
  <div class="group">
    <div class="row">
      <span class="row-ico"><Icon name="words" /></span>
      <span class="row-text">
        <span>Recovery phrase</span>
        {#if s.origin === 0}<span class="sub">Apps need it for their keys</span>{/if}
      </span>
      <span class="row-end">
        {#if s.origin === 0}
          <button class="btn sm primary" onclick={() => (setup = true)}>Set up</button>
        {:else}
          <span class="badge ok"><Icon name="check" size={12} /> Set up</span>
          <button class="btn sm" onclick={() => (verifying = true)}>Check</button>
        {/if}
      </span>
    </div>
    <div class="row">
      <span class="row-ico"><Icon name="laptop" /></span>
      <span class="row-text">
        <span>This browser</span>
        <span class="sub">{s.paired ? `Paired as “${nameOf(s.thisComputer)}”` : "Not paired"}</span>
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
      <span class="row-text"><span>Lock now</span><span class="sub">Apps ask for a touch again</span></span>
    </button>
  </div>

  <h2 class="group-title">Data<HelpLink kind="inline" page="use/backup/" label="Help: back up and restore" /></h2>
  <div class="group">
    <button class="row" onclick={backup} disabled={busy || !s.paired || s.origin === 0}>
      <span class="row-ico"><Icon name="download" /></span>
      <span class="row-text">
        <span>{backupPct !== null ? `Backing up… ${backupPct}%` : "Back up"}</span>
        <span class="sub">Passkeys, PIN and authenticator accounts</span>
      </span>
    </button>
    <button class="row" onclick={() => restoreInput?.click()} disabled={busy || !s.paired}>
      <span class="row-ico"><Icon name="restore" /></span>
      <span class="row-text"><span>Restore</span><span class="sub">From a .tfb backup</span></span>
    </button>
  </div>
  <input bind:this={restoreInput} type="file" accept=".tfb" hidden onchange={(e) => { void pickRestore(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />

  <h2 class="group-title">Memory and storage<HelpLink kind="inline" page="use/manage-apps/#memory-and-storage" label="Help: memory and storage" /></h2>
  {#if usage && usage.ram && usage.store && usage.data && usage.rram}
    <div class="group"><UsageBars {usage} /></div>
    {#if usage.orphans.length}
      <div class="group">
        {#each usage.orphans as o (o.identity)}
          <div class="row">
            <span class="row-ico"><Icon name="database" /></span>
            <span class="row-text">
              <span>Data of a removed app</span>
              <span class="sub">{size(o.data)} · Returns if you reinstall the app</span>
            </span>
            <button class="btn sm" onclick={() => (wiping = o)} disabled={busy || !s.paired}>Delete</button>
          </div>
        {/each}
      </div>
    {/if}
    <p class="faint small note">{s.storedCount} of 16 app slots used</p>
  {:else}
    <div class="group">
      <div class="row">
        <span class="row-ico"><Icon name="memory" /></span>
        <span class="row-text"><span>Memory free</span>{#if usageError}<span class="sub">Update the firmware to see more</span>{/if}</span>
        <span class="row-end">{kib(s.ramRoom)}</span>
      </div>
      <div class="row">
        <span class="row-ico"><Icon name="package" /></span>
        <span class="row-text"><span>Installed apps</span></span>
        <span class="row-end">{s.storedCount} of 16</span>
      </div>
    </div>
  {/if}

  {#if usb}
    <h2 class="group-title">USB devices<HelpLink kind="inline" page="use/manage-apps/#usb-devices" label="Help: USB devices" /></h2>
    <div class="group">
      {#each usb.rows as d (d.what)}
        <div class="row">
          <span class="row-ico"><Icon name={d.icon} /></span>
          <span class="row-text">
            <span>{d.title}</span>
            <span class="sub">{d.apps.length ? d.apps.join(", ") : "Built in"}</span>
          </span>
        </div>
      {/each}
      {#each usb.off as o, i (i)}
        <div class="row">
          <span class="row-ico"><Icon name="alert" /></span>
          <span class="row-text">
            <span>{o.app}</span>
            <span class="sub">Not connected · {o.why}</span>
          </span>
        </div>
      {/each}
    </div>
  {/if}

  <h2 class="group-title">Firmware<HelpLink kind="inline" page="use/install-firmware/" label="Help: firmware" /></h2>
  <div class="group">
    <div class="row">
      <span class="row-ico"><Icon name="board" /></span>
      <span class="row-text">
        <span>Tiffin {s.release?.version ?? ""}</span>
        <span class="sub">
          {#if !s.release}Older version
          {:else if update}{update.version} is out
          {:else}Up to date{/if}{s.release?.build === "ledger" ? " · wallet build" : ""}
        </span>
      </span>
      <span class="row-end">
        {#if update || !s.release}
          <button class="btn sm primary" onclick={() => firmwareFlow.start(false)} disabled={busy || !s.paired}>Update</button>
        {:else if published.length}
          <button class="btn sm quiet" onclick={() => firmwareFlow.start(false)} disabled={busy || !s.paired}>Reinstall</button>
        {/if}
      </span>
    </div>
    <label class="row" class:disabled={s.bootWait === null || !s.paired || busy}>
      <span class="row-ico"><Icon name="power" /></span>
      <span class="row-text">
        <span>
          Start Tiffin straight away
          <InfoTip>When off, the Dabao waits in its bootloader at every start, so installing firmware needs no PB1 hold. For developers.</InfoTip>
        </span>
        {#if s.bootWait === null}<span class="sub">Needs newer firmware</span>{/if}
      </span>
      <span class="row-end">
        <input
          class="switch"
          type="checkbox"
          role="switch"
          checked={s.bootWait === false}
          disabled={s.bootWait === null || !s.paired || busy}
          onchange={(e) => { const on = e.currentTarget.checked; e.currentTarget.checked = !on; void setStraight(on); }}
        />
      </span>
    </label>
  </div>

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
<VerifyPhraseDialog bind:open={verifying} />

<Dialog bind:open={computers} title="Paired computers" subtitle="They can change apps and settings on this Dabao.">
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

<Dialog open={!!wiping} title="Delete this data?" subtitle="This can’t be undone." onclose={() => (wiping = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (wiping = null)}>Cancel</button>
    <button class="btn danger solid" onclick={wipeOrphan}>Delete</button>
  {/snippet}
</Dialog>

<Dialog open={!!unpairing} title={unpairing?.mine ? "Unpair this browser?" : "Unpair this computer?"} subtitle="You can pair it again later." onclose={() => (unpairing = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (unpairing = null)}>Cancel</button>
    <button class="btn danger solid" onclick={unpair}>Unpair</button>
  {/snippet}
</Dialog>

<Dialog open={!!restoreData} title="Restore {restoreData?.name ?? ''}?" subtitle="Anything added since the backup will be lost." onclose={() => (restoreData = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (restoreData = null)}>Cancel</button>
    <button class="btn danger solid" onclick={restore}>Restore</button>
  {/snippet}
</Dialog>

<Dialog bind:open={erasing} title="Erase your Dabao?">
  <p class="muted">
    This removes all keys and app data, including passkeys, PIN and authenticator accounts. Apps and paired computers stay.
    {s?.origin ? "Your recovery phrase brings back the keys, but not the data." : "This can’t be undone."}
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
  .notices {
    margin-bottom: 8px;
  }
  label.row.disabled {
    opacity: 0.6;
  }
  .switch {
    appearance: none;
    width: 40px;
    height: 24px;
    margin: 0;
    border-radius: 99px;
    background: var(--surface-3);
    border: 1px solid var(--line-strong);
    position: relative;
    cursor: pointer;
    transition: background 0.15s var(--ease);
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: white;
    box-shadow: 0 1px 2px oklch(0 0 0 / 0.3);
    transition: transform 0.15s var(--ease);
  }
  .switch:checked {
    background: var(--brand);
    border-color: var(--brand);
  }
  .switch:checked::after {
    transform: translateX(16px);
  }
  .switch:disabled {
    cursor: default;
  }
  .row-end {
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 520px) {
    .hide-sm {
      display: none;
    }
  }
</style>
