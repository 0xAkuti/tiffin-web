<script lang="ts">
  import { session, message } from "../lib/session.svelte";
  import { catalog } from "../lib/catalog.svelte";
  import { href } from "../lib/router.svelte";
  import { minutes } from "../lib/format";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import Notice from "../lib/ui/Notice.svelte";
  import PageHeader from "../lib/ui/PageHeader.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  const s = $derived(session.snapshot);
  const apps = $derived([...(s?.apps ?? [])].sort((a, b) => a.title.localeCompare(b.title)));
  const unlocked = $derived(apps.filter((a) => a.touchLeft));
  const updates = $derived(apps.filter((a) => catalog.updateFor(a)));
  let pairing = $state(false);

  async function pair() {
    pairing = true;
    try {
      await session.tiffin.pair();
      toasts.show("Browser paired");
      await session.refresh();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      pairing = false;
    }
  }

  async function lockAll() {
    await session.tiffin.lock().catch(() => undefined);
    toasts.show("Locked");
    await session.refresh();
  }
</script>

<PageHeader title="Apps" subtitle={s ? `${apps.length} ${apps.length === 1 ? "app" : "apps"} on your Dabao` : ""}>
  {#snippet actions()}
    <button class="btn quiet icon" aria-label="Refresh" title="Refresh" onclick={() => session.refresh()} disabled={session.loading}>
      <span class="spin" class:on={session.loading}><Icon name="refresh" size={17} /></span>
    </button>
  {/snippet}
</PageHeader>

{#if session.error}
  <div class="callout danger gap" role="alert"><Icon name="alert" /><span>{session.error}</span></div>
{/if}

{#if s?.usb?.reconnect}
  <div class="callout gap" role="status"><Icon name="board" /><span>Unplug your Dabao and plug it back in to apply USB changes.</span></div>
{/if}

{#if s?.release?.bench}
  <div class="callout danger gap" role="alert"><Icon name="alert" /><span>Bench firmware. Don't use it for real keys.</span></div>
{/if}

{#if s}
  <div class="notices">
    {#if s.origin === 0}
      <Notice icon="words" tone="accent" title="Set up your Dabao" text="to give apps their keys." href={href("dabao?setup")} />
    {/if}
    {#if !s.paired}
      <Notice icon="laptop" tone="brand" title="Pair this browser" text="to install and remove apps.">
        <button class="btn sm primary" onclick={pair} disabled={pairing}>Pair</button>
      </Notice>
    {/if}
    {#if updates.length}
      <Notice
        icon="sparkle"
        tone="brand"
        title={updates.length === 1 ? `${updates[0].title} has an update` : `${updates.length} updates`}
        href={href(`app/${updates[0].key}`)}
      />
    {/if}
    {#if unlocked.length}
      <Notice icon="unlock" title="Unlocked" text={`${unlocked.map((a) => a.title).join(", ")} · ${minutes(Math.max(...unlocked.map((a) => a.touchLeft ?? 0)))}`}>
        <button class="btn sm" onclick={lockAll}>Lock</button>
      </Notice>
    {/if}
  </div>

  <ul class="grid">
    {#each apps as a (a.key)}
      <li>
        <a class="tile" href={href(`app/${a.key}`)}>
          <span class="icon">
            <AppIcon appId={a.appId} devKey={a.devKey} title={a.title} size={56} />
            {#if a.state !== "running" && !session.isStarting(a)}<span class="flag warn" title={a.status}></span>
            {:else if catalog.updateFor(a)}<span class="flag brand" title="Update available"></span>{/if}
          </span>
          <span class="title">{a.title}</span>
          <span class="sub">{a.state === "running" ? (a.place === "ram" ? "Until restart" : a.version) : session.isStarting(a) ? "Starting…" : a.status}</span>
        </a>
      </li>
    {/each}
    <li>
      <a class="tile add" href={href("get")}>
        <span class="icon plus"><Icon name="plus" size={24} /></span>
        <span class="title">Get apps</span>
        <span class="sub">&nbsp;</span>
      </a>
    </li>
  </ul>
{:else if session.loading}
  <ul class="grid" aria-busy="true">
    {#each [1, 2, 3, 4] as i (i)}<li><div class="tile"><span class="sk icon-sk"></span><span class="sk line"></span></div></li>{/each}
  </ul>
{/if}

<style>
  .gap {
    margin-bottom: 16px;
  }
  .spin {
    display: inline-flex;
  }
  .spin.on {
    animation: spin 0.8s linear infinite;
  }
  .notices {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 28px;
  }
  .notices:empty {
    display: none;
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 22px 10px;
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-sm);
    border-radius: var(--r-lg);
    color: var(--ink);
    text-decoration: none;
    text-align: center;
    transition: border-color .15s, box-shadow .15s;
  }
  @media (max-width: 520px) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
  }
  .tile.add {
    background: transparent;
    border: 1px dashed var(--line-strong);
    box-shadow: none;
  }
  a.tile:hover {
    border-color: var(--brand);
    box-shadow: var(--shadow);
  }
  a.tile:active .icon {
    transform: scale(0.95);
  }
  .icon {
    position: relative;
    margin-bottom: 7px;
    transition: transform 0.15s var(--ease);
  }
  .flag {
    position: absolute;
    top: -3px;
    right: -3px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2.5px solid var(--bg);
  }
  .flag.warn {
    background: var(--accent);
  }
  .flag.brand {
    background: var(--brand);
  }
  .title {
    font-weight: 550;
    font-size: 0.9rem;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub {
    color: var(--ink-3);
    font-size: 0.78rem;
  }
  .plus {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: 16px;
    background: var(--brand-soft);
    color: var(--brand);
  }
  .add .title {
    color: var(--ink-2);
  }
  .sk {
    display: block;
    background: var(--surface-2);
    animation: pulse 1.2s ease-in-out infinite;
  }
  .icon-sk {
    width: 56px;
    height: 56px;
    border-radius: 16px;
    margin-bottom: 10px;
  }
  .line {
    width: 60px;
    height: 10px;
    border-radius: 4px;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes pulse {
    50% {
      opacity: 0.5;
    }
  }
</style>
