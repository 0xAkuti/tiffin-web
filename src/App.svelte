<script lang="ts">
  import { onMount } from "svelte";
  import { session, RELAY } from "./lib/session.svelte";
  import { catalog } from "./lib/catalog.svelte";
  import { router, href } from "./lib/router.svelte";
  import AppIcon from "./lib/ui/AppIcon.svelte";
  import Icon from "./lib/ui/Icon.svelte";
  import Illustration from "./lib/ui/Illustration.svelte";
  import Appearance from "./lib/ui/Appearance.svelte";
  import Logo from "./lib/ui/Logo.svelte";
  import Toasts from "./lib/ui/Toasts.svelte";
  import { toasts } from "./lib/ui/toast.svelte";
  import QuickOpen from "./lib/ui/QuickOpen.svelte";
  import TouchPrompt from "./lib/ui/TouchPrompt.svelte";
  import EthPqAsk from "./lib/ui/EthPqAsk.svelte";
  import FirmwareDialog from "./lib/ui/FirmwareDialog.svelte";
  import { firmwareFlow } from "./lib/firmware.svelte";
  import { nostrSigner } from "./lib/nostr.svelte";
  import { pqApps } from "./lib/ethpq.svelte";
  import { docsUrl } from "./lib/site";
  import HelpLink from "./lib/ui/HelpLink.svelte";
  import Landing from "./routes/Landing.svelte";
  import Apps from "./routes/Apps.svelte";
  import AppPage from "./routes/AppPage.svelte";
  import GetApps from "./routes/GetApps.svelte";
  import Dabao from "./routes/Dabao.svelte";
  import Encrypt from "./routes/Encrypt.svelte";

  let finder = $state<QuickOpen>();
  const r = $derived(router.route);
  // pages that work without a Dabao
  const open = $derived(r.name === "encrypt" || (r.name === "get" && !session.connected));
  const apps = $derived([...(session.snapshot?.apps ?? [])].sort((a, b) => a.title.localeCompare(b.title)));
  const attention = $derived(session.snapshot ? session.snapshot.origin === 0 || !session.snapshot.paired : false);

  const tabs = [
    { name: "apps", path: "", label: "Apps", icon: "grid" },
    { name: "get", path: "get", label: "Get apps", icon: "bag" },
    { name: "dabao", path: "dabao", label: "Dabao", icon: "board" },
  ] as const;
  const tab = $derived(r.name === "app" ? "apps" : r.name);

  $effect(() => {
    if (session.connected) void catalog.load();
  });

  async function bootNow() {
    try {
      await firmwareFlow.boot();
      toasts.show("Starting Tiffin…");
    } catch (e) {
      toasts.show(`Couldn't reach the bootloader: ${(e as Error).message}`, "error");
    }
  }

  onMount(() => {
    if (RELAY && new URLSearchParams(location.search).has("relay")) void session.connectRelay();
    else void session.resume();
  });

  // the Nostr signer starts again if it ran when the site was last open, once the app is there
  $effect(() => {
    void session.snapshot;
    void nostrSigner.resume();
    for (const pq of pqApps) void pq.resume();
  });

  // what waits for the person, in the tab's title: seen from other tabs
  const waiting = $derived(pqApps.reduce((n, pq) => n + pq.pending, 0) + (session.touch ? 1 : 0));
  /** what an app's post-quantum account waits for */
  const pqWaiting = (key: string) => pqApps.find((pq) => pq.app?.key === key)?.pending ?? 0;
  $effect(() => {
    document.title = waiting ? `(${waiting}) Tiffin` : "Tiffin";
  });
</script>

{#if session.connected}
  <QuickOpen {apps} bind:this={finder} />
  <div class="frame" class:inside={r.name === "app"}>
    <aside class="side" aria-label="Tiffin">
      <a class="wordmark" href={href("")}><Logo size={30} /><span>Tiffin</span></a>
      <button class="find" onclick={() => finder?.show()} aria-keyshortcuts="Meta+k Control+k">
        <Icon name="search" size={17} /> Quick open <kbd>{(/Mac|iPhone|iPad/.test(navigator.platform)) ? "⌘" : "Ctrl"} K</kbd>
      </button>
      <nav class="nav" aria-label="Main">
        <a href={href("")} class:on={r.name === "apps"} aria-current={r.name === "apps" ? "page" : undefined}><Illustration name="grid" size={22} /> Apps</a>
        <a href={href("get")} class:on={r.name === "get"} aria-current={r.name === "get" ? "page" : undefined}><Illustration name="bag" size={22} /> Get apps</a>
      </nav>
      {#if apps.length}
        <p class="label">Installed</p>
        <nav class="applist" aria-label="Your apps">
          {#each apps as a (a.key)}
            <a href={href(`app/${a.key}`)} class:on={r.name === "app" && r.arg === a.key} aria-current={r.name === "app" && r.arg === a.key ? "page" : undefined}>
              <AppIcon appId={a.appId} devKey={a.devKey} title={a.title} icon={a.host?.icon} color={a.host?.color} size={22} />
              <span class="name">{a.title}</span>
              {#if pqWaiting(a.key)}<span class="count" title="Waiting for you">{pqWaiting(a.key)}</span>
              {:else if catalog.updateFor(a)}<span class="pip brand" title="Update available"></span>
              {:else if a.state === "stopped"}<span class="pip warn" title={a.status}></span>
              {:else if a.touchLeft}<span title="Unlocked"><Icon name="unlock" size={13} /></span>{/if}
            </a>
          {/each}
        </nav>
      {/if}
      <nav class="foot" aria-label="Help and settings">
        <a href={docsUrl()} target="_blank" rel="noopener"><Icon name="book" /> Docs</a>
        <Appearance />
      </nav>
      <a class="device" href={href("dabao")} class:on={r.name === "dabao"} aria-current={r.name === "dabao" ? "page" : undefined}>
        <Illustration name="board" size={35} />
        <span class="dev-text">
          <strong>Dabao</strong>
          <span class="faint small">
            {#if session.loading && !session.snapshot}Connecting…{:else if attention}{session.snapshot?.origin === 0 ? "Not set up" : "Not paired"}{:else}Connected{/if}
          </span>
        </span>
        <span class="pip" class:ok={!attention} class:warn={attention}></span>
      </a>
    </aside>

    <header class="mbar">
      <a class="wordmark" href={href("")}><Logo size={27} /><span>Tiffin</span></a>
      <button class="btn quiet icon mobile-find" aria-label="Quick open" onclick={() => finder?.show()}><Icon name="search" /></button>
      <Appearance />
      <HelpLink page="" label="Docs" />
    </header>

    <main class="main" style="view-transition-name: main">
      {#if r.name === "encrypt"}
        <Encrypt />
      {:else if r.name === "get"}
        <GetApps />
      {:else if r.name === "app"}
        <AppPage key={r.arg} />
      {:else if r.name === "dabao"}
        <Dabao />
      {:else}
        <Apps />
      {/if}
    </main>

    <nav class="tabs" aria-label="Main">
      {#each tabs as t (t.name)}
        <a href={href(t.path)} class:on={tab === t.name} aria-current={tab === t.name ? "page" : undefined}>
          <span class="ti"><Illustration name={t.icon} size={25} />{#if t.name === "dabao" && attention}<span class="pip warn"></span>{/if}</span>
          <span>{t.label}</span>
        </a>
      {/each}
    </nav>
  </div>
{:else}
  <div class="plain">
    <header class="pbar">
      <a class="wordmark" href={href("")}><Logo /><span>Tiffin</span></a>
      <span class="pbar-end">
        <Appearance />
        <a class="btn sm quiet" aria-label="Docs" href={docsUrl()} target="_blank" rel="noopener"><Icon name="book" size={15} /> <span>Docs</span></a>
        {#if open && session.status !== "unsupported"}
          <button class="btn sm" onclick={() => session.connect()}><Icon name="usb" size={15} /> Connect</button>
        {/if}
      </span>
    </header>
    <main class="main" style="view-transition-name: main">
      {#if session.status === "lost" && !open}
        <div class="lost">
          <Illustration name="usb" size={48} />
          <h1>Dabao disconnected</h1>
          {#if firmwareFlow.bootloader}
            <p class="muted">It’s waiting in its bootloader.</p>
            <div class="lost-actions">
              <button class="btn primary" onclick={bootNow} disabled={firmwareFlow.booting}>
                {firmwareFlow.booting ? "Starting…" : "Start Tiffin"}
              </button>
              <button class="btn" onclick={() => firmwareFlow.start(false)}>Install firmware</button>
            </div>
          {:else}
            <p class="muted">Plug it back in. This page reconnects by itself.</p>
            <button class="btn" onclick={() => session.connect()}>Choose it again</button>
            <p class="small"><HelpLink page="use/troubleshooting/#the-dabao-doesnt-show-up" text="Trouble connecting?" /></p>
          {/if}
        </div>
      {:else if r.name === "encrypt"}
        <Encrypt />
      {:else if r.name === "get"}
        <GetApps />
      {:else}
        <Landing />
      {/if}
    </main>
  </div>
{/if}

<FirmwareDialog bind:open={firmwareFlow.open} fresh={firmwareFlow.fresh} />
{#each pqApps as pq (pq.f.appId)}<EthPqAsk {pq} />{/each}
<TouchPrompt />
<Toasts />

<style>
  /* --- connected: sidebar + main --- */
  .frame {
    min-height: 100dvh;
  }
  .side {
    display: none;
  }
  .mbar {
    position: sticky;
    top: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: calc(52px + env(safe-area-inset-top, 0px));
    padding: env(safe-area-inset-top, 0px) var(--gutter) 0;
    background: color-mix(in oklab, var(--bg), transparent 12%);
    backdrop-filter: saturate(1.6) blur(14px);
    border-bottom: 1px solid var(--line);
  }
  .main {
    width: 100%;
    max-width: 1040px;
    margin: 0 auto;
    padding: 24px var(--gutter) calc(96px + env(safe-area-inset-bottom, 0px));
  }
  @media (max-width: 959px) {
    .inside .mbar { display: none; }
    .inside .main { padding-top: 0; }
  }
  .tabs {
    position: fixed;
    z-index: 30;
    inset: auto 0 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
    background: color-mix(in oklab, var(--surface), transparent 10%);
    backdrop-filter: saturate(1.6) blur(14px);
    border-top: 1px solid var(--line);
  }
  .tabs a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 6px 0 4px;
    color: var(--ink-3);
    text-decoration: none;
    font-size: 0.72rem;
    font-weight: 550;
  }
  .tabs a.on {
    color: var(--brand);
  }
  .tabs a:not(.on) .ti :global(svg) { filter: grayscale(1); opacity: .78; }
  .ti {
    position: relative;
    display: flex;
  }
  .ti .pip {
    position: absolute;
    top: -1px;
    right: -3px;
  }

  @media (min-width: 960px) {
    .frame {
      display: grid;
      grid-template-columns: 252px minmax(0, 1fr);
    }
    .mbar,
    .tabs {
      display: none;
    }
    .side {
      position: sticky;
      top: 0;
      height: 100dvh;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 24px 16px 16px;
      border-right: 1px solid var(--line);
      background: var(--surface);
      overflow-y: auto;
    }
    .side .wordmark {
      padding: 4px 10px 24px;
    }
    .main {
      padding: 40px var(--gutter) 64px;
    }
  }
  .find {
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--bg);
    color: var(--ink-2);
    border: 1px solid var(--line);
    padding: 9px 10px;
    border-radius: var(--r-sm);
    font: inherit;
    margin-bottom: 14px;
    cursor: pointer;
  }
  .find:hover { border-color: var(--brand); }
  kbd { font: 500 11px var(--mono); margin-left: auto; }
  .mobile-find { margin-left: auto; margin-right: 8px; }
  .nav,
  .applist {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .nav a,
  .applist a,
  .foot a,
  .device {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    padding: 0 10px;
    border-radius: var(--r-sm);
    color: var(--ink-2);
    text-decoration: none;
    font-weight: 500;
  }
  .nav a:hover,
  .applist a:hover,
  .foot a:hover,
  .device:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .nav a.on {
    background: var(--primary);
    color: var(--primary-ink);
  }
  .applist a.on,
  .device.on {
    background: var(--brand-soft);
    color: var(--brand);
    font-weight: 620;
  }
  .label {
    margin: 18px 10px 6px;
    color: var(--ink-3);
    font: 600 0.7rem var(--mono);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: auto;
    padding-bottom: 4px;
  }
  .device {
    height: auto;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
  }
  .dev-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    line-height: 1.3;
    color: var(--ink);
  }
  .pip {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ink-3);
    flex: none;
  }
  .pip.ok {
    background: var(--ok);
    box-shadow: 0 0 0 3px var(--ok-soft);
  }
  .pip.warn {
    background: var(--accent);
  }
  .count {
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--brand);
    color: var(--surface);
    font-size: 0.72rem;
    font-weight: 650;
    display: grid;
    place-items: center;
  }
  .pip.brand {
    background: var(--brand);
  }

  /* --- not connected --- */
  .plain {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .pbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: calc(74px + env(safe-area-inset-top, 0px));
    padding: env(safe-area-inset-top, 0px) max(var(--gutter), 50% - 576px) 0;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
    width: 100%;
    margin: 0 auto;
  }
  @media (max-width: 540px) {
    .pbar {
      height: calc(62px + env(safe-area-inset-top, 0px));
    }
    .pbar-end a span { display: none; }
    .pbar-end a { padding-inline: 5px; }
    .pbar .wordmark, .mbar .wordmark {
      font-size: 1.2rem;
      gap: 6px;
    }
  }
  .plain .main {
    flex: 1;
    max-width: 1080px;
    padding-bottom: 48px;
  }
  .pbar-end {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lost {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin-top: 16vh;
    text-align: center;
    color: var(--ink-2);
  }
  .lost h1 {
    color: var(--ink);
  }
  .lost .btn {
    margin-top: 8px;
  }
  .lost-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
</style>
