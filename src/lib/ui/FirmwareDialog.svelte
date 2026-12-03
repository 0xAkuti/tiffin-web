<script lang="ts">
  // Installs Tiffin's firmware through the Dabao's bootloader (Chrome's Web Serial): on a Dabao
  // that doesn't run Tiffin yet (`fresh`), or as an update. Apps, their data, keys and paired
  // computers stay: they live outside the firmware.
  import { untrack } from "svelte";
  import { session, message } from "../session.svelte";
  import { size } from "../format";
  import { openBoot1, type Boot1 } from "../tiffin/boot1";
  import { downloadFirmware, isNewer, latest, loadFirmware, type Build, type FirmwareRelease } from "../tiffin/firmware";
  import { isLinux, UDEV_COMMAND } from "../platform";
  import CopyField from "./CopyField.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";

  let { open = $bindable(false), fresh = false }: { open?: boolean; fresh?: boolean } = $props();

  type Phase = "loading" | "intro" | "restarting" | "connect" | "port" | "flashing" | "starting" | "done" | "error";
  let phase = $state<Phase>("loading");
  let error = $state("");
  let releases = $state<FirmwareRelease[]>([]);
  let indexUrl = $state("");
  let build = $state<Build>("default");
  let consent = $state(false);
  let straight = $state(true);
  let pct = $state(0);
  let what = $state("");

  const running = $derived(fresh ? null : (session.snapshot?.release ?? null));
  const builds = $derived([...new Set(releases.map((r) => r.build))] as Build[]);
  const release = $derived(latest(releases, build));
  // a running Tiffin can restart itself into the bootloader (a hold); else the person does it.
  // Decided when the dialog opens: the Dabao leaves USB on the way, and the page with it.
  let canRestart = $state(false);
  let restarted = $state(false);

  // only on opening: the Dabao's state changes under the dialog (it disconnects, comes back)
  $effect(() => {
    if (open) untrack(() => void prepare());
  });

  async function prepare() {
    phase = "loading";
    error = "";
    consent = false;
    restarted = false;
    canRestart = !fresh && session.connected && !!session.snapshot?.paired;
    straight = session.snapshot?.bootWait === true && !fresh ? false : true;
    try {
      const l = await loadFirmware();
      releases = l.releases;
      indexUrl = l.url;
      const have = [...new Set(l.releases.map((r) => r.build))];
      const runningBuild = session.snapshot?.release?.build;
      build = (!fresh && runningBuild && have.includes(runningBuild as Build) ? runningBuild : have.includes("default") ? "default" : have[0]) as Build;
      if (!have.length) throw new Error("No firmware has been published here yet");
      phase = "intro";
    } catch (e) {
      error = message(e);
      phase = "error";
    }
  }

  async function begin() {
    if (canRestart) {
      phase = "restarting";
      try {
        await session.tiffin.restartIntoBootloader();
        restarted = true;
      } catch (e) {
        error = message(e);
        phase = "error";
        return;
      }
    }
    phase = "connect";
  }

  // connecting needs a click (the browser asks which port)
  async function connectAndFlash() {
    if (!release) return;
    let b: Boot1 | null = null;
    try {
      // the port first: the browser asks which one only straight after a click
      try {
        b = await openBoot1();
      } catch (e) {
        // picked, but the system wouldn't let Chrome open it: permissions, or another program has it
        if (e instanceof DOMException && (e.name === "NetworkError" || e.name === "InvalidStateError")) {
          error = e.message;
          phase = "port";
          return;
        }
        if (e instanceof DOMException && e.name === "NotFoundError") return; // nothing picked
        throw e;
      }
      what = "Downloading";
      pct = 0;
      phase = "flashing";
      const blocks = await downloadFirmware(release, indexUrl, (g, t) => (pct = Math.round((10 * g) / t)));
      await b.start();
      what = "Installing";
      await b.flash(blocks, (d, t) => (pct = 10 + Math.round((90 * d) / t)));
      phase = "starting";
      await b.bootWait(!straight);
      await b.boot();
      b = null;
      // Tiffin comes back on USB a few seconds after boot; the session reconnects by itself
      for (let i = 0; i < 30 && !session.connected; i++) await new Promise((r) => setTimeout(r, 1000));
      phase = "done";
    } catch (e) {
      error = message(e);
      phase = "error";
      await b?.close().catch(() => undefined);
    }
  }

  async function finish() {
    if (!session.connected) await session.connect();
    open = false;
    if (fresh && session.connected) location.hash = "#/dabao?setup";
  }
</script>

<Dialog bind:open title={fresh ? "Install Tiffin" : "Update the firmware"} subtitle={release ? `Tiffin ${release.version}${builds.length > 1 || build !== "default" ? ` (${build === "ledger" ? "wallet" : "standard"} build)` : ""}` : ""}>
  {#if phase === "loading"}
    <div class="center"><span class="spinner"></span><span class="muted">Looking for firmware…</span></div>
  {:else if phase === "error"}
    <div class="callout danger" role="alert"><Icon name="alert" /><span>{error}</span></div>
    <p class="muted small">Nothing is lost: if installing stopped part way, start again; the Dabao waits in its bootloader until it has whole firmware.</p>
  {:else if phase === "intro" && release}
    {#if fresh}
      <p>Tiffin turns a Dabao into a key for your logins, files and wallets, with apps you choose.</p>
      <div class="callout warn">
        <Icon name="alert" />
        <span>
          <strong>This can’t be undone.</strong> Tiffin runs in the chip’s developer mode: the first start erases the
          Dabao’s factory secrets for good, and the Dabao will then start any firmware signed with the public developer key.
          Tiffin is for developers for now.
        </span>
      </div>
      <label class="check"><input type="checkbox" bind:checked={consent} /> I understand, switch this Dabao to developer mode</label>
    {:else}
      <p>
        {#if running && !isNewer(release, running.version)}This Dabao already runs {running.version}; installing it again is fine.
        {:else}From {running?.version ?? "an older version"} to {release.version}.{/if}
        Apps, their data, keys and paired computers stay.
      </p>
    {/if}
    {#if builds.length > 1}
      <fieldset class="builds">
        <legend class="label">Build</legend>
        <label><input type="radio" bind:group={build} value="default" /> Standard</label>
        <label><input type="radio" bind:group={build} value="ledger" /> Wallet: wallets and websites can use it as a Ledger</label>
      </fieldset>
    {/if}
    <label class="check">
      <input type="checkbox" bind:checked={straight} />
      <span>Start Tiffin straight away <span class="faint">(recommended; updates then need a hold of PB1 or PROG held while plugging in)</span></span>
    </label>
    <p class="faint small">{size(release.size)} · checked against its SHA-256 before anything is written</p>
  {:else if phase === "restarting"}
    <div class="center"><span class="spinner"></span><span class="muted">Restarting into the bootloader…</span></div>
  {:else if phase === "connect"}
    <ol class="steps">
      {#if restarted}
        <li>The Dabao is restarting into its bootloader: give it a few seconds.</li>
      {:else if fresh}
        <li>Plug in the Dabao. If it doesn’t show up below, unplug it, hold <strong>PROG</strong>, and plug it in again.</li>
      {:else}
        <li>If the Dabao is in its bootloader already, go on. Otherwise unplug it, hold <strong>PROG</strong>, plug it in, then let go.</li>
      {/if}
      <li>Choose <strong>Dabao bootloader</strong> in the list the browser shows.</li>
    </ol>
  {:else if phase === "port"}
    <div class="callout warn" role="alert"><Icon name="alert" /><span>Chrome found the bootloader but couldn’t open its port.</span></div>
    {#if isLinux()}
      <p>Linux lets only some users open serial ports. Run this once, then unplug the Dabao and plug it in again (it stays in its bootloader):</p>
      <CopyField value={UDEV_COMMAND} label="Command" wrap />
      <p class="muted small">Also close anything else that may have the port open: another tab with this site, a terminal, <code>tiffin</code>.</p>
    {:else}
      <p class="muted">Close anything else that may have the port open (another tab with this site, a terminal, <code>tiffin</code>), then try again.</p>
    {/if}
    <p class="faint small">Chrome said: {error}</p>
  {:else if phase === "flashing" || phase === "starting"}
    <div class="progress" role="progressbar" aria-valuenow={phase === "starting" ? 100 : pct} aria-valuemin={0} aria-valuemax={100} aria-label="Installing">
      <div style="width:{phase === 'starting' ? 100 : pct}%"></div>
    </div>
    <p class="muted small">{phase === "starting" ? "Starting Tiffin…" : `${what}… ${pct}%`} Keep the Dabao plugged in.</p>
  {:else if phase === "done"}
    <div class="done">
      <span class="big"><Icon name="check" size={26} /></span>
      <p><strong>Tiffin {release?.version} is installed</strong></p>
      <p class="muted small">{fresh ? "Next: connect to it, pair this browser and set up its keys." : "Your apps start again on their own."}</p>
    </div>
  {/if}

  {#snippet actions()}
    {#if phase === "intro"}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" onclick={begin} disabled={fresh && !consent}>
        {canRestart ? "Restart into the bootloader" : "Next"}
      </button>
    {:else if phase === "connect" || phase === "port"}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" onclick={connectAndFlash}><Icon name="usb" size={16} /> {phase === "port" ? "Try again" : "Connect and install"}</button>
    {:else if phase === "done"}
      <button class="btn primary" onclick={finish}>{session.connected ? "Done" : "Connect"}</button>
    {:else if phase === "error"}
      <button class="btn" onclick={() => (open = false)}>Close</button>
      <button class="btn primary" onclick={() => (release && releases.length ? (phase = "connect") : prepare())}>Try again</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .center {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 20px 0;
  }
  .check {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    font-weight: 550;
  }
  .check input {
    margin-top: 4px;
  }
  .builds {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .builds label {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .label {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--ink-3);
    margin-bottom: 4px;
  }
  .steps {
    margin: 0;
    padding-left: 20px;
    display: grid;
    gap: 8px;
  }
  .progress {
    height: 6px;
    border-radius: 9px;
    background: var(--surface-3);
    overflow: hidden;
    margin-top: 6px;
  }
  .progress div {
    height: 100%;
    background: var(--brand);
    transition: width 0.25s var(--ease);
  }
  .done {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 0;
    text-align: center;
  }
  .big {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    margin-bottom: 8px;
    border-radius: 50%;
    background: var(--ok-soft);
    color: var(--ok);
  }
  .spinner {
    width: 16px;
    height: 16px;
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
