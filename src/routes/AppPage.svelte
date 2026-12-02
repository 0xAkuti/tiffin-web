<script lang="ts">
  import { session, message } from "../lib/session.svelte";
  import { catalog } from "../lib/catalog.svelte";
  import { href, go } from "../lib/router.svelte";
  import { permNames, PERM_HELP } from "../lib/tiffin/manifest";
  import { Package } from "../lib/tiffin/package";
  import { readFile, kib, minutes } from "../lib/format";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import Dialog from "../lib/ui/Dialog.svelte";
  import InstallDialog from "../lib/ui/InstallDialog.svelte";
  import AppScreen from "../lib/ui/AppScreen.svelte";
  import Commands from "../lib/ui/Commands.svelte";
  import AgePanel from "../lib/ui/AgePanel.svelte";
  import SshPanel from "../lib/ui/SshPanel.svelte";
  import { toasts } from "../lib/ui/toast.svelte";
  import { AGE_APP_ID } from "../lib/tiffin/age";

  let { key }: { key: string } = $props();

  const a = $derived(session.snapshot?.apps.find((x) => x.key === key) ?? null);
  const update = $derived(a ? catalog.updateFor(a) : undefined);
  const perms = $derived(a?.permissions !== null && a ? permNames(a.permissions) : []);

  let confirmRemove = $state(false);
  let busy = $state(false);
  let installing = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  let learnPkg = $state<Package | null>(null);

  $effect(() => {
    void catalog.load();
  });

  async function remove() {
    if (!a) return;
    busy = true;
    try {
      await session.tiffin.remove(a.appId);
      confirmRemove = false;
      toasts.show(`${a.title} removed. Its data stays on the Dabao.`);
      go("");
      await session.refresh();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
    }
  }

  async function stop() {
    if (!a?.pid) return;
    try {
      await session.tiffin.stop(a.pid);
      toasts.show(`${a.title} stopped until the Dabao restarts`);
    } catch (e) {
      toasts.show(message(e), "error");
    }
    await session.refresh();
  }

  // an app loaded until restart from another computer: its package file tells this browser how to use it
  async function learn(f: File | undefined) {
    if (!f) return;
    try {
      learnPkg = new Package(await readFile(f), f.name);
      installing = true;
    } catch (e) {
      toasts.show(message(e), "error");
    }
  }

  const kind = $derived(
    !a
      ? "none"
      : a.appId === AGE_APP_ID || a.host?.adapter === "age-plugin"
        ? "age"
        : a.appId === "io.github.0xakuti.tiffin.ssh"
          ? "ssh"
          : a.host?.adapter === "browser"
            ? "browser"
            : a.appId === "io.github.0xakuti.tiffin.eth"
              ? "eth"
              : a.host?.screen
                ? "screen"
                : a.host?.cli
                  ? "commands"
                  : a.host
                    ? "plain"
                    : "unknown",
  );
</script>

<a class="back" href={href("")}><Icon name="back" size={18} /> Apps</a>

{#if !a}
  {#if session.loading}
    <p class="muted">Loading…</p>
  {:else}
    <div class="card pad stack">
      <h2>This app isn't on your Dabao</h2>
      <p class="muted">It may have been removed, or the Dabao restarted and it was only loaded until then.</p>
      <a class="btn primary" href={href("")}>Your apps</a>
    </div>
  {/if}
{:else}
  <header class="apphead">
    <AppIcon appId={a.appId} title={a.title} size={72} />
    <div class="titles">
      <h1>{a.title}</h1>
      {#if a.about}<p class="muted">{a.about}</p>{/if}
      <div class="row chips">
        <span class="chip {a.state === 'running' ? (a.place === 'ram' ? 'brand' : 'ok') : a.state === 'stopped' ? 'warn' : ''}">
          <span class="dot"></span>{a.status}
        </span>
        <span class="chip">Version {a.version}</span>
        {#if a.touchLeft}<span class="chip brand"><Icon name="unlock" size={13} /> Unlocked, {minutes(a.touchLeft)}</span>{/if}
      </div>
    </div>
    {#if update}
      <button class="btn primary" onclick={() => (installing = true)}><Icon name="sparkle" size={18} /> Update to {update.version}</button>
    {/if}
  </header>

  {#if a.state !== "running"}
    <div class="notice warn">
      <Icon name="alert" />
      <span>
        {a.title} isn't running ({a.status.toLowerCase()}).
        {#if a.place === "kept"}It starts again when the Dabao restarts.{/if}
      </span>
    </div>
  {:else if kind === "age"}
    <AgePanel app={a} />
  {:else if kind === "ssh"}
    <SshPanel app={a} />
  {:else if kind === "screen" && a.host}
    <AppScreen app={a} host={a.host} />
  {:else if kind === "commands" && a.host}
    <Commands app={a} host={a.host} />
  {:else if kind === "browser"}
    <section class="card pad stack">
      <h2>Use it on websites</h2>
      <p>
        Your Dabao is a security key. When a website offers <strong>passkeys</strong> or <strong>security keys</strong>, choose
        the security key option and touch PB1 when your browser asks.
      </p>
      <ul class="steps">
        <li>Sign in with a passkey: no password, just the Dabao and a touch.</li>
        <li>Or add it as a second factor next to your password.</li>
        <li>SSH logins and git signing work too, with <code>ecdsa-sk</code> keys.</li>
      </ul>
      <p class="muted small">
        Browsers keep web pages away from security keys’ settings, so passkeys and the PIN are managed with
        <code>tiffin passkeys</code> on a computer.
      </p>
      <div class="row"><a class="btn ghost" href="https://webauthn.io" target="_blank" rel="noopener">Try it at webauthn.io <Icon name="link" size={16} /></a></div>
    </section>
  {:else if kind === "eth"}
    <section class="card pad stack">
      <h2>Use it with your wallet</h2>
      <p>
        Your recovery phrase’s Ethereum accounts live on the Dabao, the same accounts as in any other wallet. MetaMask,
        Rabby and Foundry reach it as a Ledger: connect a Ledger there, and approve each signature with a touch.
      </p>
      <p class="muted small">Contract creations and transactions of any size are shown and signed on the Dabao.</p>
    </section>
  {:else if kind === "unknown"}
    <section class="card pad stack">
      <h2>This browser doesn't know how to use {a.title} yet</h2>
      <p class="muted">
        It was loaded until restart from another computer, so the Dabao keeps no details about it. Open its package
        file and this browser can use it.
      </p>
      <div class="row">
        <button class="btn" onclick={() => fileInput?.click()}><Icon name="file" size={18} /> Open its .tfn file</button>
        <input bind:this={fileInput} type="file" accept=".tfn" hidden onchange={(e) => learn(e.currentTarget.files?.[0])} />
      </div>
    </section>
  {:else}
    <section class="card pad">
      <p class="muted">{a.title} works on its own on the Dabao; it has nothing to do from this page.</p>
    </section>
  {/if}

  <section class="about card pad">
    <h2>About this app</h2>
    {#if perms.length}
      <div>
        <h3 class="label">It can</h3>
        <ul class="perms">
          {#each perms as n (n)}<li><Icon name="check" size={16} /> {PERM_HELP[n] ?? n}</li>{/each}
        </ul>
      </div>
    {/if}
    <dl>
      {#if a.ram !== null}
        <div>
          <dt>Memory</dt>
          <dd>
            {kib(a.ram)}{a.ramLimit ? ` of ${kib(a.ramLimit)}` : ""}
            {#if a.ramLimit}<span class="meter"><span style="width:{Math.min(100, (100 * a.ram) / a.ramLimit)}%"></span></span>{/if}
            {#if a.ramPeak}<span class="faint small">most so far {kib(a.ramPeak)}</span>{/if}
          </dd>
        </div>
      {/if}
      <div><dt>Where</dt><dd>{a.place === "kept" ? "Installed: starts every time the Dabao does" : a.place === "ram" ? "Until the Dabao restarts" : "Built in"}</dd></div>
      {#if a.devKey}<div><dt>Developer</dt><dd class="mono">{a.devKey}</dd></div>{/if}
      <div><dt>Identity</dt><dd class="mono">{a.key}</dd></div>
      <div><dt>App id</dt><dd class="mono small">{a.appId}</dd></div>
    </dl>
    <div class="row manage">
      {#if a.state === "running" && a.pid !== null && a.place !== "firmware"}
        <button class="btn ghost" onclick={stop}><Icon name="stop" size={16} /> Stop until restart</button>
      {/if}
      {#if a.place !== "firmware"}
        <button class="btn danger" onclick={() => (confirmRemove = true)}><Icon name="trash" size={16} /> Remove</button>
      {/if}
    </div>
  </section>

  <Dialog bind:open={confirmRemove} title="Remove {a.title}?">
    <p>{a.title} stops and is taken off your Dabao.</p>
    <p class="muted">Its data and keys stay on the Dabao: installing {a.title} again brings them back.</p>
    {#if a.place === "kept" && !session.snapshot?.paired}
      <div class="notice warn"><Icon name="alert" /><span>Removing an installed app needs this browser paired: pair it on the Apps page first.</span></div>
    {/if}
    {#snippet actions()}
      <button class="btn ghost" onclick={() => (confirmRemove = false)}>Cancel</button>
      <button class="btn danger solid" onclick={remove} disabled={busy}>Remove</button>
    {/snippet}
  </Dialog>

  <InstallDialog bind:open={installing} entry={learnPkg ? null : (update ?? null)} pkg={learnPkg} onclose={() => (learnPkg = null)} />
{/if}

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 16px;
    color: var(--ink-2);
    text-decoration: none;
    font-weight: 600;
  }
  .back:hover {
    color: var(--ink);
  }
  .apphead {
    display: flex;
    align-items: flex-start;
    gap: 18px;
    flex-wrap: wrap;
    margin-bottom: 24px;
  }
  .titles {
    flex: 1;
    min-width: 220px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .chips {
    gap: 8px;
    margin-top: 4px;
  }
  .notice {
    margin-bottom: 16px;
  }
  section {
    margin-bottom: 16px;
  }
  .steps {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .about {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .label {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--ink-3);
    margin-bottom: 8px;
  }
  .perms {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .perms li {
    display: flex;
    gap: 8px;
  }
  .perms :global(svg) {
    color: var(--brand);
    margin-top: 3px;
    flex: none;
  }
  dl {
    margin: 0;
    display: grid;
    gap: 10px;
  }
  dl div {
    display: grid;
    grid-template-columns: 100px 1fr;
    gap: 12px;
  }
  dt {
    color: var(--ink-3);
  }
  dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
  .meter {
    width: 120px;
    height: 6px;
    border-radius: 999px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--brand);
  }
  .manage {
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
</style>
