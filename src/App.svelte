<script lang="ts">
  import { onMount } from "svelte";
  import { session, RELAY } from "./lib/session.svelte";
  import { router, href } from "./lib/router.svelte";
  import Icon from "./lib/ui/Icon.svelte";
  import Logo from "./lib/ui/Logo.svelte";
  import Toasts from "./lib/ui/Toasts.svelte";
  import TouchPrompt from "./lib/ui/TouchPrompt.svelte";
  import Landing from "./routes/Landing.svelte";
  import Apps from "./routes/Apps.svelte";
  import AppPage from "./routes/AppPage.svelte";
  import GetApps from "./routes/GetApps.svelte";
  import Dabao from "./routes/Dabao.svelte";
  import Encrypt from "./routes/Encrypt.svelte";

  const tabs = [
    { name: "apps", path: "", label: "Apps", icon: "grid" },
    { name: "get", path: "get", label: "Get apps", icon: "bag" },
    { name: "dabao", path: "dabao", label: "Your Dabao", icon: "board" },
  ] as const;

  const active = $derived(router.route.name === "app" ? "apps" : router.route.name);
  // pages that work without a Dabao
  const open = $derived(router.route.name === "encrypt" || (router.route.name === "get" && !session.connected));

  onMount(() => {
    if (RELAY && new URLSearchParams(location.search).has("relay")) void session.connectRelay();
    else void session.resume();
  });
</script>

<div class="shell" class:withnav={session.connected}>
  <header class="top">
    <div class="bar">
      <a class="brand" href={href("")} aria-label="Tiffin: your apps"><Logo /> <span>Tiffin</span></a>
      {#if session.connected}
        <nav class="tabs" aria-label="Main">
          {#each tabs as t (t.name)}
            <a href={href(t.path)} class:on={active === t.name} aria-current={active === t.name ? "page" : undefined}>{t.label}</a>
          {/each}
        </nav>
      {/if}
      <div class="device">
        {#if session.connected}
          <a class="pill ok" href={href("dabao")} title={session.label}>
            <span class="dot"></span>
            <span class="pill-text">{session.snapshot?.paired === false ? "Connected" : "Dabao"}</span>
          </a>
        {:else if session.status === "lost"}
          <span class="pill warn"><span class="dot"></span><span class="pill-text">Reconnecting…</span></span>
        {:else if session.status === "connecting"}
          <span class="pill"><span class="dot"></span><span class="pill-text">Connecting…</span></span>
        {:else if session.status !== "unsupported"}
          <button class="btn primary small" onclick={() => session.connect()}><Icon name="usb" size={16} /> Connect</button>
        {/if}
      </div>
    </div>
  </header>

  <main class="main">
    {#if session.status === "lost" && !open}
      <div class="lost card pad">
        <Icon name="usb" size={28} />
        <div>
          <h2>The Dabao was disconnected</h2>
          <p class="muted">Plug it back in; this page picks it up again by itself.</p>
        </div>
        <button class="btn ghost" onclick={() => session.connect()}>Choose it again</button>
      </div>
    {:else if !session.connected && !open}
      <Landing />
    {:else if router.route.name === "encrypt"}
      <Encrypt />
    {:else if router.route.name === "get"}
      <GetApps />
    {:else if router.route.name === "app"}
      <AppPage key={router.route.arg} />
    {:else if router.route.name === "dabao"}
      <Dabao />
    {:else}
      <Apps />
    {/if}
  </main>

  {#if session.connected}
    <nav class="bottom" aria-label="Main">
      {#each tabs as t (t.name)}
        <a href={href(t.path)} class:on={active === t.name} aria-current={active === t.name ? "page" : undefined}>
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </a>
      {/each}
    </nav>
  {/if}
</div>

<TouchPrompt />
<Toasts />

<style>
  .shell {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .top {
    position: sticky;
    top: 0;
    z-index: 40;
    padding-top: env(safe-area-inset-top, 0px);
    background: color-mix(in oklab, var(--bg), transparent 15%);
    backdrop-filter: saturate(1.4) blur(12px);
    border-bottom: 1px solid var(--line);
  }
  .bar {
    max-width: 1120px;
    margin: 0 auto;
    height: var(--header);
    padding: 0 var(--gutter);
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink);
    text-decoration: none;
    font-weight: 750;
    font-size: 1.15rem;
    letter-spacing: -0.01em;
  }
  .tabs {
    display: none;
    gap: 4px;
  }
  .tabs a {
    padding: 8px 14px;
    border-radius: 999px;
    color: var(--ink-2);
    text-decoration: none;
    font-weight: 600;
  }
  .tabs a:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .tabs a.on {
    background: var(--ink);
    color: var(--bg);
  }
  .device {
    margin-left: auto;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--ink-2);
    font-weight: 600;
    font-size: 0.9rem;
    text-decoration: none;
  }
  .pill.ok .dot {
    color: var(--ok);
    box-shadow: 0 0 0 3px var(--ok-soft);
  }
  .pill.warn .dot {
    color: var(--warn);
    animation: blink 1s infinite alternate;
  }
  .main {
    flex: 1;
    width: 100%;
    max-width: 1120px;
    margin: 0 auto;
    padding: clamp(20px, 4vw, 40px) var(--gutter) 48px;
  }
  .withnav .main {
    padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px));
  }
  .bottom {
    position: fixed;
    z-index: 40;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
    background: color-mix(in oklab, var(--surface), transparent 8%);
    backdrop-filter: saturate(1.4) blur(12px);
    border-top: 1px solid var(--line);
  }
  .bottom a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 4px;
    border-radius: 12px;
    color: var(--ink-3);
    text-decoration: none;
    font-size: 0.75rem;
    font-weight: 600;
  }
  .bottom a.on {
    color: var(--brand);
  }
  .lost {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    max-width: 640px;
    margin: 8vh auto 0;
    color: var(--ink-2);
  }
  .lost div {
    flex: 1;
    min-width: 200px;
  }
  .lost h2 {
    color: var(--ink);
  }
  @media (min-width: 760px) {
    .tabs {
      display: flex;
    }
    .bottom {
      display: none;
    }
    .withnav .main {
      padding-bottom: 48px;
    }
  }
  @media (max-width: 420px) {
    .pill-text {
      display: none;
    }
    .pill {
      padding: 0 11px;
    }
  }
  @keyframes blink {
    to {
      opacity: 0.3;
    }
  }
</style>
