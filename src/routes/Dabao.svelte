<script lang="ts">
  import { session, message, RELAY } from "../lib/session.svelte";
  import { keysText } from "../lib/tiffin/core";
  import { backupParse } from "../lib/tiffin/device";
  import { kib, save, readFile, shortKey } from "../lib/format";
  import Dialog from "../lib/ui/Dialog.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import SetupDialog from "../lib/ui/SetupDialog.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  const s = $derived(session.snapshot);

  let setup = $state(false);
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

  const pair = () => act(() => session.tiffin.pair(), "This browser is paired with your Dabao");

  async function unpair() {
    if (!unpairing) return;
    const u = unpairing;
    unpairing = null;
    await act(() => session.tiffin.unpair(u.key), u.mine ? "This browser is no longer paired" : "Computer unpaired");
  }

  async function backup() {
    backupPct = 0;
    await act(async () => {
      const data = await session.tiffin.backup((d, t) => (backupPct = Math.round((100 * d) / t)));
      save(data, `dabao-${new Date().toISOString().slice(0, 10)}.tfb`);
    }, "Backup saved. It opens only on this Dabao, or one set up with the same recovery phrase.");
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
    await act(() => session.tiffin.reset(), "Your Dabao is erased. Set it up again to use apps that keep keys.");
  }

  async function lock() {
    await act(async () => {
      const n = await session.tiffin.lock();
      toasts.show(n ? `Locked ${n === 1 ? "1 app" : `${n} apps`}: they ask for a touch again` : "Nothing was unlocked");
    }, "");
  }
</script>

<div class="head">
  <div>
    <h1>Your Dabao</h1>
    <p class="muted">
      {[
        session.label,
        s && `${s.firmware.length + s.apps.length === 1 ? "1 app" : `${s.firmware.length + s.apps.length} apps`}, ${s.storedCount} of 16 install places used`,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  </div>
  <button class="btn ghost" onclick={() => session.disconnect()}>Disconnect</button>
</div>

{#if s}
  <div class="grid">
    <section class="card pad stack">
      <div class="sh"><span class="ico"><Icon name="key" /></span><h2>Keys</h2></div>
      {#if s.origin === 0}
        <p>Your Dabao has no keys yet. Set it up to give its apps keys, made from a recovery phrase you keep on paper.</p>
        <div class="row"><button class="btn primary" onclick={() => (setup = true)}>Set up</button></div>
      {:else}
        <p><span class="chip ok"><Icon name="check" size={13} /> {keysText(s.origin)}</span></p>
        <p class="muted small">Every app’s keys come from your recovery phrase. With the words, a new Dabao gets the same keys back.</p>
      {/if}
    </section>

    <section class="card pad stack">
      <div class="sh"><span class="ico"><Icon name="laptop" /></span><h2>Computers</h2></div>
      <p class="muted small">Paired computers and browsers can install and remove apps, back up and erase. Up to 4.</p>
      {#if s.computers.length}
        <ul class="computers">
          {#each s.computers as k (k)}
            <li>
              <Icon name={k === s.thisComputer ? "globe" : "laptop"} size={18} />
              <span class="grow">
                {#if k === s.thisComputer}<strong>This browser</strong>{:else}<span>Computer</span>{/if}
                <span class="mono faint small">{shortKey(k)}</span>
              </span>
              <button class="btn small ghost" onclick={() => (unpairing = { key: k, mine: k === s.thisComputer })} disabled={!s.paired}>Unpair</button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">None yet.</p>
      {/if}
      {#if !s.paired}
        <div class="row"><button class="btn primary" onclick={pair} disabled={busy}>Pair this browser</button></div>
      {/if}
    </section>

    <section class="card pad stack">
      <div class="sh"><span class="ico"><Icon name="download" /></span><h2>Backup</h2></div>
      <p class="muted small">
        A backup holds your apps’ data: passkeys, the security key’s PIN, authenticator accounts. It is sealed: only this Dabao, or
        one set up with the same recovery phrase, can open it.
      </p>
      <div class="row">
        <button class="btn" onclick={backup} disabled={busy || !s.paired || s.origin === 0}>
          <Icon name="download" size={18} /> {backupPct !== null ? `Backing up… ${backupPct}%` : "Back up"}
        </button>
        <button class="btn ghost" onclick={() => restoreInput?.click()} disabled={busy || !s.paired}><Icon name="upload" size={18} /> Restore…</button>
        <input bind:this={restoreInput} type="file" accept=".tfb" hidden onchange={(e) => { void pickRestore(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
      </div>
      {#if !s.paired}<p class="faint small">Pair this browser first.</p>{/if}
    </section>

    <section class="card pad stack">
      <div class="sh"><span class="ico"><Icon name="lock" /></span><h2>Touch</h2></div>
      <p class="muted small">
        A tap of PB1 approves one request; a 2-second hold unlocks age and SSH for 5 minutes. Lock them now to need a touch again.
      </p>
      <div class="row"><button class="btn" onclick={lock} disabled={busy}><Icon name="lock" size={18} /> Lock now</button></div>
    </section>

    <section class="card pad stack">
      <div class="sh"><span class="ico"><Icon name="board" /></span><h2>Memory</h2></div>
      <dl>
        <div><dt>Free for apps</dt><dd>{kib(s.ramRoom)}</dd></div>
        <div><dt>Install places</dt><dd>{s.storedCount} of 16 used</dd></div>
        {#each s.firmware as f (f.key)}
          <div><dt>Built in</dt><dd>{f.title}</dd></div>
        {/each}
      </dl>
    </section>

    <section class="card pad stack danger-zone">
      <div class="sh"><span class="ico"><Icon name="alert" /></span><h2>Erase</h2></div>
      <p class="muted small">
        Removes the Dabao’s keys and all app data. Installed apps and paired computers stay.
        {s.origin ? "Your recovery phrase brings the keys back, not the data." : ""}
      </p>
      <div class="row"><button class="btn danger" onclick={() => (erasing = true)} disabled={busy || !s.paired}>Erase…</button></div>
    </section>
  </div>
{:else if session.error}
  <div class="notice danger"><Icon name="alert" /><span>{session.error}</span></div>
{/if}

{#if RELAY}
  <p class="faint small dev">Development build: <button class="linklike" onclick={() => session.connectRelay()}>switch to the dev relay</button></p>
{/if}

<SetupDialog bind:open={setup} />

<Dialog open={!!unpairing} title={unpairing?.mine ? "Unpair this browser?" : "Unpair this computer?"} onclose={() => (unpairing = null)}>
  <p>
    {unpairing?.mine
      ? "This browser won’t be able to install or remove apps until you pair it again."
      : "That computer won’t be able to install or remove apps until it pairs again."}
  </p>
  {#snippet actions()}
    <button class="btn ghost" onclick={() => (unpairing = null)}>Cancel</button>
    <button class="btn danger solid" onclick={unpair}>Unpair</button>
  {/snippet}
</Dialog>

<Dialog open={!!restoreData} title="Restore this backup?" onclose={() => (restoreData = null)}>
  <p>Restoring replaces all app data on your Dabao with what <strong>{restoreData?.name}</strong> holds. Anything added since is lost.</p>
  <p class="muted small">The Dabao asks for a 2-second hold of PB1.</p>
  {#snippet actions()}
    <button class="btn ghost" onclick={() => (restoreData = null)}>Cancel</button>
    <button class="btn danger solid" onclick={restore}>Restore</button>
  {/snippet}
</Dialog>

<Dialog bind:open={erasing} title="Erase your Dabao?">
  <div class="notice danger">
    <Icon name="alert" />
    <span>
      This removes the keys and all app data: passkeys, the security key PIN, authenticator accounts.
      {s?.origin ? "Your recovery phrase brings the keys back, not the data." : "Without a recovery phrase, it’s gone for good."}
    </span>
  </div>
  <label class="field">Type ERASE to erase<input type="text" bind:value={eraseText} autocomplete="off" autocapitalize="characters" /></label>
  {#snippet actions()}
    <button class="btn ghost" onclick={() => (erasing = false)}>Cancel</button>
    <button class="btn danger solid" onclick={erase} disabled={eraseText !== "ERASE"}>Erase</button>
  {/snippet}
</Dialog>

<style>
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }
  .head p {
    margin-top: 4px;
  }
  .grid {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
    align-items: start;
  }
  .sh {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .ico {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 11px;
    background: var(--brand-soft);
    color: var(--brand);
  }
  .danger-zone .ico {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .computers {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .computers li {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .grow {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  dl {
    margin: 0;
    display: grid;
    gap: 8px;
  }
  dl div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  dt {
    color: var(--ink-3);
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
  .dev {
    margin-top: 24px;
  }
</style>
