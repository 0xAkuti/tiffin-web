<script lang="ts">
  import { session, message } from "../lib/session.svelte";
  import { catalog } from "../lib/catalog.svelte";
  import { href, go } from "../lib/router.svelte";

  import { Package, linkText } from "../lib/tiffin/package";
  import type { AppView } from "../lib/tiffin/core";
  import { AGE_APP_ID } from "../lib/tiffin/age";
  import { readFile, kib, minutes } from "../lib/format";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import Illustration from "../lib/ui/Illustration.svelte";
  import Dialog from "../lib/ui/Dialog.svelte";
  import Menu, { type MenuItem } from "../lib/ui/Menu.svelte";
  import PageHeader from "../lib/ui/PageHeader.svelte";
  import { appGuide } from "../lib/site";
  import InstallDialog from "../lib/ui/InstallDialog.svelte";
  import AppScreen from "../lib/ui/AppScreen.svelte";
  import Commands from "../lib/ui/Commands.svelte";
  import AgePanel from "../lib/ui/AgePanel.svelte";
  import SshPanel from "../lib/ui/SshPanel.svelte";
  import SecurityKeyPanel from "../lib/ui/SecurityKeyPanel.svelte";
  import EthPanel from "../lib/ui/EthPanel.svelte";
  import EthPqPanel from "../lib/ui/EthPqPanel.svelte";
  import { ETHPQ_APP_ID } from "../lib/tiffin/ethpq";
  import { isTiffinApp } from "../lib/tiffin/official";
  import NostrPanel from "../lib/ui/NostrPanel.svelte";
  import { NOSTR_APP_ID } from "../lib/tiffin/nostr";
  import AppOwnPage from "../lib/ui/AppOwnPage.svelte";
  import Permissions from "../lib/ui/Permissions.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  let { key }: { key: string } = $props();

  let installing = $state(false);
  // while it's being updated the Dabao may not list it for a moment: keep showing it
  let seen: AppView | null = null;
  const a = $derived.by(() => {
    const found = session.snapshot?.apps.find((x) => x.key === key) ?? null;
    if (found) seen = found;
    return found ?? (installing && seen?.key === key ? seen : null);
  });
  const update = $derived(a ? catalog.updateFor(a) : undefined);
  const website = $derived(a && a.place !== "firmware" ? catalog.website(a.appId, a.devKey) : null);
  const dev = $derived(a?.devKey ? catalog.developer(a.devKey, a.host?.developer ?? "") : null);

  let details = $state(false);
  let confirmRemove = $state(false);
  let keepData = $state(false);
  /** whether it keeps data on the Dabao: null while asking, or if the firmware doesn't say */
  let hasData = $state<boolean | null>(null);

  $effect(() => {
    if (!confirmRemove || !a) return;
    keepData = false;
    hasData = null;
    const appId = a.appId;
    session.tiffin.dataOf(appId).then(
      (d) => (hasData = d === null ? null : d.length > 0),
      () => (hasData = null),
    );
  });
  let busy = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  let learnPkg = $state<Package | null>(null);

  async function remove() {
    if (!a) return;
    busy = true;
    try {
      const wiped = await session.tiffin.remove(a.appId, keepData);
      confirmRemove = false;
      toasts.show(wiped ? `${a.title} and its data removed` : `${a.title} removed`);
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
      session.stoppedHere.add(a.key);
      toasts.show(`${a.title} stopped until restart`);
    } catch (e) {
      toasts.show(message(e), "error");
    }
    await session.refresh();
  }

  let starting = $state(false);
  async function start() {
    if (!a) return;
    starting = true;
    try {
      await session.tiffin.start(a.key);
      session.stoppedHere.delete(a.key);
      toasts.show(`${a.title} started`);
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      starting = false;
    }
    await session.refresh();
  }

  async function learn(f: File | undefined) {
    if (!f) return;
    try {
      learnPkg = new Package(await readFile(f), f.name);
      installing = true;
    } catch (e) {
      toasts.show(message(e), "error");
    }
  }

  // the pages made for Tiffin's own apps: only for apps signed with Tiffin's key, not any app
  // that takes one of their ids
  const ours = (appId: string) => isTiffinApp(a, appId);
  const guide = $derived(a ? appGuide(a.appId, a.devKey) : null);

  const kind = $derived(
    !a
      ? "none"
      : ours(AGE_APP_ID) || a.host?.adapter === "age-plugin"
        ? "age"
        : ours("io.github.0xakuti.tiffin.ssh")
          ? "ssh"
          : ours(NOSTR_APP_ID)
            ? "nostr"
          : ours(ETHPQ_APP_ID)
            ? "ethpq"
          : a.host?.adapter === "browser"
            ? "fido"
            : ours("io.github.0xakuti.tiffin.eth")
              ? "eth"
              : a.host?.page
                ? "page"
              : a.host?.screen
                ? "screen"
                : a.host?.cli
                  ? "commands"
                  : a.host
                    ? "plain"
                    : "unknown",
  );

  const items = $derived<MenuItem[]>(
    a
      ? [
          ...(update ? [{ label: "Update", icon: "update", onselect: () => (installing = true) }] : []),
          { label: "Details", icon: "info", onselect: () => (details = true) },
          ...(a.state === "running" && a.pid !== null
            ? [{ label: "Stop until restart", icon: "stop", onselect: stop }]
            : a.place === "kept" && !session.isStarting(a)
              ? [{ label: "Start", icon: "play", onselect: start }]
              : []),
          { label: "Remove", icon: "trash", danger: true, onselect: () => (confirmRemove = true) },
        ]
      : [],
  );
</script>

{#if !a}
  <PageHeader title="Not found" back={href("")} />
  {#if !session.loading}
    <p class="muted">This app isn’t on your Dabao any more.</p>
  {/if}
{:else}
  <PageHeader title={a.title} back={href("")} app>
    {#snippet lead()}<AppIcon appId={a.appId} devKey={a.devKey} title={a.title} icon={a.host?.icon} color={a.host?.color} size={44} />{/snippet}
    {#snippet actions()}
      {#if guide}
        <a class="btn quiet icon guide" href={guide} target="_blank" rel="noopener" aria-label="Guide for {a.title}" title="Guide"><Icon name="book" size={18} /></a>
      {/if}
      <Menu {items} label="More for {a.title}" />
    {/snippet}
    {#snippet below()}
      {#if a.touchLeft}
        <span class="badge brand"><Icon name="unlock" size={12} /> Unlocked · {minutes(a.touchLeft)}</span>
      {/if}
    {/snippet}
  </PageHeader>

  {#if a.state !== "running"}
    {#if session.isStarting(a)}
      <div class="callout"><span class="spinner"></span><span>Starting…</span></div>
    {:else}
      {@const plain = a.status === "Not running"}
      <div class="callout stopped" class:warn={!plain}>
        <Icon name={plain ? "stop" : "alert"} /><span>{plain ? `${a.title} isn’t running.` : a.status}</span>
        {#if a.place === "kept"}
          <button class="btn sm primary" onclick={start} disabled={starting}>{starting ? "Starting…" : "Start"}</button>
        {/if}
      </div>
    {/if}
  {:else if kind === "age"}
    <AgePanel app={a} />
  {:else if kind === "ssh"}
    <SshPanel app={a} />
  {:else if kind === "fido"}
    <SecurityKeyPanel app={a} />
  {:else if kind === "nostr"}
    <NostrPanel app={a} />
  {:else if kind === "eth"}
    <EthPanel app={a} />
  {:else if kind === "ethpq"}
    <EthPqPanel app={a} />
  {:else if kind === "page" && a.host?.page}
    <AppOwnPage app={a} host={{ ...a.host, page: a.host.page }} />
  {:else if kind === "screen" && a.host}
    <AppScreen app={a} host={a.host} />
  {:else if kind === "commands" && a.host}
    <Commands app={a} host={a.host} />
  {:else if kind === "unknown"}
    <div class="empty card">
      <Illustration name="package" size={48} />
      <h2>Open its package to use it here</h2>
      <p class="muted">It was installed from another computer.</p>
      <button class="btn" onclick={() => fileInput?.click()}><Icon name="file" size={16} /> Open .tfn file</button>
      <input bind:this={fileInput} type="file" accept=".tfn" hidden onchange={(e) => learn(e.currentTarget.files?.[0])} />
    </div>
  {:else}
    <div class="empty card"><p class="muted">{a.about || `${a.title} runs on its own.`}</p></div>
  {/if}

  <Dialog bind:open={details} title={a.title} subtitle={a.about}>
    {#snippet header()}<AppIcon appId={a.appId} devKey={a.devKey} title={a.title} icon={a.host?.icon} color={a.host?.color} size={40} />{/snippet}
    {#if a.permissions != null}
      <section>
        <h3 class="label">Permissions</h3>
        <Permissions bits={a.permissions} />
      </section>
    {/if}
    <dl class="facts">
      <div><dt>Version</dt><dd>{a.version}</dd></div>
      <div><dt>Installed</dt><dd>{a.place === "kept" ? "Starts with the Dabao" : a.place === "ram" ? "Until restart" : "Built in"}</dd></div>
      {#if a.ram !== null}
        <div>
          <dt>Memory</dt>
          <dd>
            {kib(a.ram)}{a.ramLimit ? ` of ${kib(a.ramLimit)}` : ""}
            {#if a.ramLimit}<span class="meter"><span style="width:{Math.min(100, (100 * a.ram) / a.ramLimit)}%"></span></span>{/if}
          </dd>
        </div>
      {/if}
      {#if a.devKey}
        <div>
          <dt>Developer</dt>
          <dd>
            {#if dev}
              <span>
                {#if dev.url}<a href={dev.url} target="_blank" rel="noopener noreferrer">{dev.name}</a>{:else}{dev.name}{/if}
                {#if !dev.from}<span class="faint"> (their own name)</span>{/if}
              </span>
            {/if}
            <span class="mono faint">{a.devKey}</span>
          </dd>
        </div>
      {/if}
      {#if website}
        <div><dt>Website</dt><dd><a href={website} target="_blank" rel="noopener noreferrer">{linkText(website)}</a></dd></div>
      {/if}
      <div><dt>Identity</dt><dd class="mono">{a.key}</dd></div>
      <div><dt>App id</dt><dd class="mono">{a.appId}</dd></div>
    </dl>
  </Dialog>

  <Dialog
    bind:open={confirmRemove}
    title="Remove {a.title}?"
    subtitle={hasData === false ? "It has no data on the Dabao." : keepData ? "Its data returns if you reinstall it." : "Its data is deleted too."}
  >
    {#if hasData}
      <label class="keep"><input type="checkbox" bind:checked={keepData} /> Keep its data</label>
    {/if}
    {#if (a.place === "kept" || (hasData && !keepData)) && !session.snapshot?.paired}
      <div class="callout warn"><Icon name="alert" /><span>Pair this browser first.</span></div>
    {/if}
    {#snippet actions()}
      <button class="btn" onclick={() => (confirmRemove = false)}>Cancel</button>
      <button class="btn danger solid" onclick={remove} disabled={busy}>Remove</button>
    {/snippet}
  </Dialog>

{/if}

<InstallDialog bind:open={installing} entry={learnPkg ? null : (update ?? null)} pkg={learnPkg} onclose={() => (learnPkg = null)} />

<style>

  .spinner {
    width: 14px;
    height: 14px;
    margin-top: 3px;
    flex: none;
    border-radius: 50%;
    border: 2px solid var(--line-strong);
    border-top-color: var(--ink-2);
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .stopped {
    align-items: center;
  }
  .stopped > span {
    flex: 1;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 40px 20px;
    text-align: center;
    color: var(--ink-3);
  }
  .empty h2 {
    color: var(--ink);
  }
  .empty .btn {
    margin-top: 6px;
  }
  .label {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--ink-3);
    margin-bottom: 8px;
  }
  .keep {
    display: flex;
    gap: 10px;
    align-items: center;
    font-weight: 550;
  }
  .facts {
    margin: 0;
    display: grid;
    border-top: 1px solid var(--line);
  }
  .facts div {
    display: grid;
    grid-template-columns: 96px 1fr;
    gap: 12px;
    padding: 9px 0;
    border-bottom: 1px solid var(--line);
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
    width: 96px;
    height: 5px;
    border-radius: 9px;
    background: var(--surface-3);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--brand);
  }
</style>
