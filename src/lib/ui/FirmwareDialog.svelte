<script lang="ts">
  // Installs Tiffin's firmware through the Dabao's bootloader (Chrome's Web Serial): on a Dabao
  // that doesn't run Tiffin yet (`fresh`), or as an update. Apps, their data, keys and paired
  // computers stay: they live outside the firmware. Once connected, boot1's audit says whether
  // the chip is in developer mode yet: if not, installing asks first, however the dialog opened.
  // Whether it waits in boot1 at every start comes from the running Tiffin; when the dialog opens
  // without one (the Dabao in its bootloader already), boot1's own setting is kept.
  import { untrack } from "svelte";
  import { session, message } from "../session.svelte";
  import { size } from "../format";
  import { defaultStart, openBoot1, type Boot1, type Boot1Audit } from "../tiffin/boot1";
  import { downloadFirmware, isNewer, latest, loadFirmware, type Build, type FirmwareRelease } from "../tiffin/firmware";
  import { isLinux, UDEV_COMMAND } from "../platform";
  import CopyField from "./CopyField.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";
  import HelpLink from "./HelpLink.svelte";

  let { open = $bindable(false), fresh = false }: { open?: boolean; fresh?: boolean } = $props();

  type Phase = "loading" | "intro" | "restarting" | "connect" | "port" | "checking" | "confirm" | "flashing" | "starting" | "done" | "error";
  let phase = $state<Phase>("loading");
  let error = $state("");
  let releases = $state<FirmwareRelease[]>([]);
  let indexUrl = $state("");
  let build = $state<Build>("default");
  let consent = $state(false);
  let straight = $state(true);
  /** the wait setting is known before connecting (shown on the intro), else asked of boot1 */
  let straightKnown = $state(true);
  /** boot1 didn't say how it starts: leave it as it is */
  let keepWait = false;
  let pct = $state(0);
  let what = $state("");
  /** the connected Dabao, per boot1's audit (null: it didn't say), and its port while asking */
  let board = $state<Boot1Audit | null>(null);
  let held: Boot1 | null = null;
  const FIRMWARE = { none: "None", developer: "Developer firmware", factory: "Factory firmware" };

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
    else untrack(letGo);
  });

  /** lets go of a port kept open while asking */
  function letGo() {
    void held?.close().catch(() => undefined);
    held = null;
  }

  async function prepare() {
    phase = "loading";
    error = "";
    consent = false;
    board = null;
    letGo();
    restarted = false;
    canRestart = !fresh && session.connected && !!session.snapshot?.paired;
    const wait = session.connected ? session.snapshot?.bootWait : null;
    straightKnown = fresh || typeof wait === "boolean";
    straight = fresh || wait !== true;
    keepWait = false;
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
  async function connect() {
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
      phase = "checking";
      await b.start();
      board = await b.audit();
      if (!straightKnown) {
        const start = await defaultStart(b, board);
        keepWait = start === null;
        straight = start ?? true;
      }
      if (fresh || !board?.developerMode) {
        consent = false;
        held = b;
        phase = "confirm";
        return;
      }
    } catch (e) {
      error = message(e);
      phase = "error";
      await b?.close().catch(() => undefined);
      return;
    }
    await install(b);
  }

  async function installHeld() {
    const b = held;
    held = null;
    if (b) await install(b);
  }

  async function install(b: Boot1) {
    if (!release) return;
    try {
      what = "Downloading";
      pct = 0;
      phase = "flashing";
      const blocks = await downloadFirmware(release, indexUrl, (g, t) => (pct = Math.round((10 * g) / t)));
      what = "Installing";
      await b.flash(blocks, (d, t) => (pct = 10 + Math.round((90 * d) / t)));
      phase = "starting";
      if (!keepWait) await b.bootWait(!straight);
      await b.boot();
      // Tiffin comes back on USB a few seconds after boot; the session reconnects by itself
      for (let i = 0; i < 30 && !session.connected; i++) await new Promise((r) => setTimeout(r, 1000));
      phase = "done";
    } catch (e) {
      error = message(e);
      phase = "error";
      await b.close().catch(() => undefined);
    }
  }

  async function finish() {
    if (!session.connected) await session.connect();
    open = false;
    if (fresh && session.connected) location.hash = "#/dabao?setup";
  }
</script>

{#snippet straightAway()}
  <label class="check">
    <input type="checkbox" bind:checked={straight} />
    <span>Start Tiffin straight away <InfoTip>Recommended. Firmware updates then need a 2-second hold of PB1. When off, the Dabao waits in its bootloader at every start.</InfoTip></span>
  </label>
{/snippet}

<Dialog bind:open title={fresh ? "Install Tiffin" : "Update the firmware"} subtitle={release ? `Tiffin ${release.version}${builds.length > 1 || build !== "default" ? ` (${build === "ledger" ? "wallet" : "standard"} build)` : ""}` : ""}>
  {#if phase === "loading"}
    <div class="center"><span class="spinner"></span><span class="muted">Looking for firmware…</span></div>
  {:else if phase === "error"}
    <div class="callout danger" role="alert"><Icon name="alert" /><span>{error}</span></div>
    <p class="muted small">Nothing was lost. You can try again.</p>
  {:else if phase === "intro" && release}
    {#if fresh}
      <p>Tiffin turns your Dabao into a key for logins, files and wallets.</p>
    {:else}
      <p>
        {#if running && !isNewer(release, running.version)}Reinstall {running.version}.
        {:else}{running?.version ?? "Older version"} → {release.version}{/if}
        <span class="muted">Your apps, data and keys stay.</span>
      </p>
    {/if}
    {#if builds.length > 1}
      <fieldset class="builds">
        <legend class="label">Build</legend>
        <label><input type="radio" bind:group={build} value="default" /> Standard</label>
        <label><input type="radio" bind:group={build} value="ledger" /> Wallet <InfoTip>Adds Ledger support, so wallet apps and websites can use the Dabao.</InfoTip></label>
      </fieldset>
    {/if}
    {#if straightKnown}{@render straightAway()}{/if}
    <p class="faint small">{size(release.size)}</p>
  {:else if phase === "restarting"}
    <div class="center"><span class="spinner"></span><span class="muted">Restarting into the bootloader…</span></div>
  {:else if phase === "connect"}
    <ol class="steps">
      {#if restarted}
        <li>The Dabao is restarting. Give it a few seconds.</li>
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
      <p>On Linux, run this once, then unplug the Dabao and plug it back in.</p>
      <CopyField value={UDEV_COMMAND} label="Command" wrap />
      <p class="muted small">Also close other tabs or programs that may be using it, such as <code>tiffin</code>.</p>
    {:else}
      <p class="muted">Close other tabs or programs that may be using it, such as <code>tiffin</code>, then try again.</p>
    {/if}
    <p class="faint small">Chrome said: {error}</p>
  {:else if phase === "checking"}
    <div class="center"><span class="spinner"></span><span class="muted">Checking the Dabao…</span></div>
  {:else if phase === "confirm"}
    {#if board?.developerMode}
      <p>This Dabao is in developer mode already.</p>
    {:else}
      <div class="callout warn">
        <Icon name="alert" />
        <span>
          <strong>This can’t be undone.</strong> Developer mode permanently erases the Dabao’s factory secrets, and it will
          then run any firmware signed with the public developer key. Tiffin is for developers for now.
        </span>
      </div>
      <label class="check"><input type="checkbox" bind:checked={consent} /> I understand. Switch to developer mode.</label>
      <p class="small"><HelpLink page="use/install-firmware/#about-developer-mode" text="About developer mode" /></p>
    {/if}
    {#if !straightKnown}{@render straightAway()}{/if}
    {#if board}
      <dl class="facts">
        <dt>Runs now</dt>
        <dd>
          {FIRMWARE[board.firmware]}
          {#if board.version}<InfoTip>Bootloader {board.version}</InfoTip>{/if}
        </dd>
      </dl>
    {/if}
  {:else if phase === "flashing" || phase === "starting"}
    <div class="progress" role="progressbar" aria-valuenow={phase === "starting" ? 100 : pct} aria-valuemin={0} aria-valuemax={100} aria-label="Installing">
      <div style="width:{phase === 'starting' ? 100 : pct}%"></div>
    </div>
    <p class="muted small">{phase === "starting" ? "Starting Tiffin…" : `${what}… ${pct}%`} Keep the Dabao plugged in.</p>
  {:else if phase === "done"}
    <div class="done">
      <span class="big"><Icon name="check" size={26} /></span>
      <p><strong>Tiffin {release?.version} is installed</strong></p>
      <p class="muted small">{fresh ? "Next, connect and set up your Dabao." : "Your apps start again on their own."}</p>
    </div>
  {/if}

  {#snippet actions()}
    {#if phase === "intro"}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" onclick={begin}>
        {canRestart ? "Restart into the bootloader" : "Next"}
      </button>
    {:else if phase === "connect" || phase === "port"}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" onclick={connect}><Icon name="usb" size={16} /> {phase === "port" ? "Try again" : fresh ? "Connect" : "Connect and install"}</button>
    {:else if phase === "confirm"}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" onclick={installHeld} disabled={!board?.developerMode && !consent}>Install</button>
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
  .facts {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
  }
  .facts dt {
    color: var(--ink-3);
  }
  .facts dd {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 6px;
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
