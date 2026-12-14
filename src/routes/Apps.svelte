<script lang="ts">
  import { session, message } from "../lib/session.svelte";
  import { catalog } from "../lib/catalog.svelte";
  import { href } from "../lib/router.svelte";
  import Board from "../lib/ui/Board.svelte";
  import UsageBars from "../lib/ui/UsageBars.svelte";
  import type { UsageView } from "../lib/tiffin/core";
  import { minutes, kib } from "../lib/format";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import Notice from "../lib/ui/Notice.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  const s = $derived(session.snapshot);
  const apps = $derived([...(s?.apps ?? [])].sort((a, b) => a.title.localeCompare(b.title)));
  const unlocked = $derived(apps.filter((a) => a.touchLeft));
  const updates = $derived(apps.filter((a) => catalog.updateFor(a)));
  let pairing = $state(false);

  let usage = $state<UsageView | null>(null);
  $effect(() => {
    if (!s) return;
    let active = true;
    // Older firmware only reports free RAM in the snapshot.
    session.tiffin.usage(s).catch(() => null).then(result => {
      if (active) usage = result;
    });
    return () => { active = false; };
  });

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

<h1 class="sr-only">Apps</h1>

{#if session.error}
  <div class="callout danger gap" role="alert"><Icon name="alert" /><span>{session.error}</span></div>
{/if}

{#if s?.usb?.reconnect}
  <div class="callout warn gap" role="status"><Icon name="usb" /><span><strong>Unplug your Dabao and plug it back in</strong> to apply USB changes.</span></div>
{/if}

{#if s?.release?.bench}
  <div class="callout danger gap" role="alert"><Icon name="alert" /><span>Bench firmware. Don't use it for real keys.</span></div>
{/if}

{#if s}
  <div class="notices">
    {#if !s.paired || s.origin === 0}
      <div class="group onboarding">
        {#if !s.paired}
          <div class="row">
            <span class="row-ico"><Icon name="laptop" /></span>
            <span class="row-text"><span>Pair this browser</span><span class="sub">Allow it to install apps and change settings.</span></span>
            <button class="btn sm primary" onclick={pair} disabled={pairing}>{pairing ? "Pairing…" : "Pair"}</button>
          </div>
        {/if}
        {#if s.origin === 0}
          <a class="row" href={href("dabao?setup")}>
            <span class="row-ico"><Icon name="words" /></span>
            <span class="row-text"><span>Set up your Dabao</span><span class="sub">Create or restore a recovery phrase for your keys.</span></span>
            <Icon name="next" size={17} />
          </a>
        {/if}
      </div>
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

  <div class="overview card">
    <div class="hardware dot-field">
      <div class="model"><Board angled /></div>
      <div class="device-info">
        <h2><a href={href("dabao")}>Dabao</a></h2>
        <p>Tiffin {s.release?.version ?? ""}</p>
      </div>
      <button class="btn icon refresh" aria-label="Refresh" title="Refresh" onclick={() => session.refresh()} disabled={session.loading}>
        <span class="spin" class:on={session.loading}><Icon name="refresh" size={17} /></span>
      </button>
    </div>
    <div class="stats">
      {#if usage?.ram && usage.store && usage.data && usage.rram}
        <UsageBars {usage} compact />
      {:else}
        <p>{s.storedCount} stored · {kib(s.ramRoom)} memory free</p>
      {/if}
    </div>
    <div class="more"><Icon name="next" /></div>
  </div>

  <ul class="grid">
    {#each apps as a (a.key)}
      {@const starting = session.isStarting(a)}
      <li>
        <a class="tile" href={href(`app/${a.key}`)} title={a.version ? `${a.title} · ${a.version}` : a.title}>
          <span class="icon">
            <AppIcon appId={a.appId} devKey={a.devKey} title={a.title} icon={a.host?.icon} color={a.host?.color} size={72} />
            {#if a.state !== "running" && !starting}<span class="flag warn" title={a.status}></span>
            {:else if catalog.updateFor(a)}<span class="flag brand" title="Update available"></span>{/if}
          </span>
          <span class="title">{a.title}</span>
          {#if a.state !== "running"}
            <span class="sub" class:warning={!starting}>{starting ? "Starting…" : a.status}</span>
          {:else if a.place === "ram"}
            <span class="sub">Until restart</span>
          {/if}
        </a>
      </li>
    {/each}
    <li>
      <a class="tile add" href={href("get")}>
        <span class="icon plus"><Icon name="plus" size={32} /></span>
        <span class="title">Get apps</span>
      </a>
    </li>
  </ul>
{:else if session.loading}
  <ul class="grid" aria-busy="true">
    {#each [1, 2, 3, 4] as i (i)}<li><div class="tile"><span class="sk icon-sk"></span><span class="sk line"></span></div></li>{/each}
  </ul>
{:else}
  <button class="btn" onclick={() => session.refresh()}><Icon name="refresh" /> Refresh</button>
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
  .onboarding .row { padding: 14px; }
  .onboarding .row-ico { color: var(--brand); background: var(--brand-soft); }
  .onboarding a .row-ico { color: var(--signal-ink); background: var(--accent-soft); }
  .onboarding .btn { --h: 40px; }
  .notices {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }
  .notices:empty {
    display: none;
  }
  .overview {
    position: relative;
    display: grid;
    grid-template-columns: minmax(295px, 46%) 1fr auto;
    margin-bottom: 36px;
    overflow: hidden;
  }
  .overview:has(a:hover) { border-color: var(--brand); }
  .hardware a { color: inherit; text-decoration: none; }
  .hardware a::after { content: ""; position: absolute; inset: 0; }
  .hardware a:focus-visible { outline-color: white; }
  .refresh {
    position: relative;
    --h: 40px;
    flex: none;
    margin-left: auto;
    border-radius: 50%;
    color: white;
    background: #ffffff10;
    border-color: #ffffff30;
  }
  .refresh:hover { background: #ffffff25; }
  .refresh:focus-visible { outline-color: white; }
  .hardware {
    display: flex;
    align-items: center;
    gap: 5%;
    padding: 15px 5%;
    background-color: #103c38;
    --grid-dot: #38625f;
    color: white;
  }
  .device-info { flex: none; max-width: 47%; }
  .hardware h2 { margin: 4px 0; font-size: 1.65rem; letter-spacing: -.04em; }
  .hardware p { font: 500 .75rem var(--mono); color: #d3e6e3; overflow-wrap: anywhere; }
  .model { width: 44%; min-width: 0; }
  .stats { align-self: center; padding: 22px 6%; }
  .more { align-self: center; margin-right: 14px; color: var(--ink-3); }
  @media (max-width: 670px) {
    .overview { grid-template-columns: 1fr auto; margin-bottom: 26px; }
    .hardware { grid-column: 1 / -1; padding: 14px 5%; }
    .model { max-width: 140px; }
    .stats { padding: 16px; }
  }
  .grid {
    --app-size: 72px;
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
    row-gap: 32px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 4px 2px;
    color: var(--ink);
    text-decoration: none;
    text-align: center;
    -webkit-tap-highlight-color: transparent;
  }
  .tile .icon, .icon-sk {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--app-size);
    height: var(--app-size);
    border-radius: 26%;
    transition: transform .18s var(--ease);
  }
  .tile .icon :global(.tin) {
    width: 100%;
    height: 100%;
    font-size: calc(var(--app-size) * .46);
  }
  @media (hover: hover) {
    a.tile:hover .icon { transform: translateY(-3px) scale(1.05); }
    a.tile:hover .title { color: var(--brand); }
  }
  a.tile:active .icon { transform: scale(.92); }
  .tile:focus-visible { outline: none; }
  .tile:focus-visible .icon { outline: 3px solid var(--brand); outline-offset: 4px; }
  .flag {
    position: absolute;
    top: -3px;
    right: -3px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 2px solid var(--bg);
  }
  .flag.warn { background: var(--accent); }
  .flag.brand { background: var(--brand); }
  .title {
    max-width: 100%;
    font-size: .9rem;
    font-weight: 550;
    letter-spacing: -.015em;
    line-height: 1.25;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  .sub {
    margin-top: -7px;
    font-size: .75rem;
    line-height: 1.2;
    color: var(--ink-3);
    overflow-wrap: anywhere;
  }
  .warning { color: var(--warn); }
  .plus {
    color: var(--brand);
    background: linear-gradient(160deg, var(--brand-soft), color-mix(in srgb, var(--brand-soft), var(--brand) 13%));
    box-shadow: inset 0 1px 1px #ffffff38, inset 0 -2px 2px #10171618, var(--shadow-sm);
  }
  .add .title { color: var(--brand); }
  .sk {
    display: block;
    background: var(--surface-2);
    animation: pulse 1.2s ease-in-out infinite;
  }
  .line {
    width: var(--app-size);
    height: 10px;
    border-radius: 4px;
  }
  @media (max-width: 760px) {
    .grid {
      --app-size: clamp(56px, 16vw, 66px);
      grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
      row-gap: 22px;
    }
    .tile { gap: 8px; }
    .title { font-size: .8125rem; }
    .sub { margin-top: -5px; font-size: .6875rem; }
  }
  @media (max-width: 480px) {
    .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .title { font-size: clamp(12px, 3.25vw, 13px); }
  }
  @media (max-width: 359px) {
    .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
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
