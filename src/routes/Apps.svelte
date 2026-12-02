<script lang="ts">
  import { session } from "../lib/session.svelte";
  import { href } from "../lib/router.svelte";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import PairBanner from "../lib/ui/PairBanner.svelte";
  import Updates from "../lib/ui/Updates.svelte";
  import { kib, minutes } from "../lib/format";
  import type { AppView } from "../lib/tiffin/core";

  const s = $derived(session.snapshot);
  const apps = $derived([...(s?.apps ?? [])].sort((a, b) => a.title.localeCompare(b.title)));
  const unlocked = $derived(apps.filter((a) => a.touchLeft));

  function tone(a: AppView): string {
    if (a.state === "stopped") return a.status.startsWith("Crash") || a.status.startsWith("Out") ? "danger" : "warn";
    if (a.state === "idle") return "";
    return a.place === "ram" ? "brand" : "ok";
  }

  async function lockAll() {
    await session.tiffin.lock().catch(() => undefined);
    await session.refresh();
  }
</script>

<div class="head">
  <div>
    <h1>Your apps</h1>
    {#if s}
      <p class="muted">
        {apps.length === 1 ? "1 app" : `${apps.length} apps`} on your Dabao{#if s.ramRoom !== null}
          · {kib(s.ramRoom)} of memory free{/if}
      </p>
    {/if}
  </div>
  <button class="btn ghost icon" aria-label="Refresh" onclick={() => session.refresh()} disabled={session.loading}>
    <span class:spin={session.loading}><Icon name="refresh" /></span>
  </button>
</div>

{#if session.error}
  <div class="notice danger" role="alert"><Icon name="alert" /><span>{session.error}</span></div>
{/if}

{#if s}
  {#if s.origin === 0}
    <a class="banner card" href={href("dabao")}>
      <span class="bico"><Icon name="words" /></span>
      <span class="btext">
        <strong>Set up your Dabao</strong>
        <span class="muted">Give it its keys and a recovery phrase before apps keep anything on it.</span>
      </span>
      <Icon name="next" />
    </a>
  {/if}
  {#if !s.paired}
    <PairBanner />
  {/if}
  {#if unlocked.length}
    <div class="notice brand">
      <Icon name="unlock" />
      <span class="grow">
        {unlocked.map((a) => a.title).join(", ")}
        {unlocked.length === 1 ? "is" : "are"} unlocked for {minutes(Math.max(...unlocked.map((a) => a.touchLeft ?? 0)))}: no touch needed
        until then.
      </span>
      <button class="btn small" onclick={lockAll}><Icon name="lock" size={16} /> Lock now</button>
    </div>
  {/if}

  <Updates {apps} />

  {#if apps.length}
    <ul class="grid">
      {#each apps as a (a.key)}
        <li>
          <a class="app card" href={href(`app/${a.key}`)}>
            <AppIcon appId={a.appId} title={a.title} size={52} />
            <div class="meta">
              <div class="title">
                <h2>{a.title}</h2>
                {#if a.touchLeft}<span class="chip brand" title="Unlocked"><Icon name="unlock" size={13} /></span>{/if}
              </div>
              <p class="about muted small">{a.about || a.appId}</p>
              <div class="row foot">
                <span class="chip {tone(a)}"><span class="dot"></span>{a.status}</span>
                <span class="faint small">{a.version}</span>
              </div>
            </div>
          </a>
        </li>
      {/each}
      <li>
        <a class="app add" href={href("get")}>
          <span class="plus"><Icon name="plus" size={26} /></span>
          <span><strong>Get apps</strong><br /><span class="muted small">Browse, or open a .tfn file</span></span>
        </a>
      </li>
    </ul>
  {:else}
    <div class="empty card pad">
      <div class="stackart" aria-hidden="true"><span></span><span></span><span></span></div>
      <h2>No apps yet</h2>
      <p class="muted">Your Dabao is ready for its first app: a security key, an authenticator, age keys and more.</p>
      <a class="btn primary" href={href("get")}><Icon name="bag" size={18} /> Get apps</a>
    </div>
  {/if}
{:else if session.loading}
  <ul class="grid" aria-busy="true">
    {#each [1, 2, 3] as i (i)}<li><div class="app card skeleton"></div></li>{/each}
  </ul>
{/if}

<style>
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 20px;
  }
  .head p {
    margin-top: 4px;
  }
  .spin {
    display: inline-flex;
    animation: spin 0.8s linear infinite;
  }
  .grow {
    flex: 1;
  }
  .notice {
    margin-bottom: 16px;
    align-items: center;
    flex-wrap: wrap;
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 18px;
    margin-bottom: 16px;
    color: var(--ink);
    text-decoration: none;
    border-color: color-mix(in oklab, var(--accent), transparent 50%);
    background: var(--accent-soft);
  }
  .bico {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--accent);
    color: #2b1a00;
    flex: none;
  }
  .btext {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  }
  .app {
    display: flex;
    gap: 14px;
    height: 100%;
    min-height: 124px;
    padding: 18px;
    color: inherit;
    text-decoration: none;
    transition:
      transform 0.15s,
      box-shadow 0.15s,
      border-color 0.15s;
  }
  a.app.card:hover {
    transform: translateY(-2px);
    border-color: color-mix(in oklab, var(--brand), transparent 60%);
  }
  .meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    flex: 1;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .about {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .foot {
    margin-top: auto;
    padding-top: 6px;
    gap: 8px;
  }
  .add {
    align-items: center;
    border: 2px dashed var(--line);
    border-radius: var(--radius);
    color: var(--ink-2);
  }
  .add:hover {
    border-color: var(--brand);
    color: var(--brand);
  }
  .plus {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 15px;
    background: var(--surface-2);
    flex: none;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
    padding: 48px 24px;
  }
  .empty p {
    max-width: 30em;
  }
  .stackart {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }
  .stackart span {
    width: 72px;
    height: 16px;
    border-radius: 6px;
    background: var(--surface-3);
  }
  .stackart span:nth-child(2) {
    background: var(--accent-soft);
  }
  .skeleton {
    background: linear-gradient(90deg, var(--surface) 0%, var(--surface-2) 50%, var(--surface) 100%);
    background-size: 200% 100%;
    animation: shimmer 1.2s infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes shimmer {
    to {
      background-position: -200% 0;
    }
  }
</style>
