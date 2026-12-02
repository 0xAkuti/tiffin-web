<script lang="ts">
  // Checks a package, says plainly what it can do, and installs it.
  import { session, message } from "../session.svelte";
  import { downloadEntry, type CatalogApp } from "../tiffin/catalog";
  import type { InstallPlan } from "../tiffin/core";
  import { Package } from "../tiffin/package";
  import { permNames, PERM_HELP } from "../tiffin/manifest";
  import { go } from "../router.svelte";
  import { kib } from "../format";
  import AppIcon from "./AppIcon.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let {
    open = $bindable(false),
    entry = null,
    pkg = null,
    onclose,
  }: { open?: boolean; entry?: CatalogApp | null; pkg?: Package | null; onclose?: () => void } = $props();

  type Phase = "loading" | "review" | "installing" | "done" | "error";
  let phase = $state<Phase>("loading");
  let p = $state<Package | null>(null);
  let plan = $state<InstallPlan | null>(null);
  let error = $state("");
  let accepted = $state(false);
  let done = $state(0);
  let total = $state(1);
  let keptIt = $state(true);

  const USES: Record<string, string> = {
    "age-plugin": "Encrypt and decrypt files with age, here or with the age command and age-plugin-tiffin.",
    browser: "Websites use it when you sign in with a security key or passkey.",
  };

  $effect(() => {
    if (open) void prepare();
  });

  async function prepare() {
    phase = "loading";
    error = "";
    accepted = false;
    plan = null;
    try {
      p = pkg ?? (entry ? await downloadEntry(entry) : null);
      if (!p) throw new Error("Nothing to install");
      if (session.connected) {
        plan = await session.tiffin.plan(p, entry?.developer ?? null);
      } else {
        try {
          p.check();
          plan = { what: "Install", warnings: [], blocked: null, needsForce: false };
        } catch (e) {
          plan = { what: "Install", warnings: [], blocked: message(e), needsForce: false };
        }
      }
      phase = "review";
    } catch (e) {
      error = message(e);
      phase = "error";
    }
  }

  async function install(keep: boolean) {
    if (!p) return;
    keptIt = keep;
    try {
      if (keep && !session.snapshot?.paired) await session.tiffin.pair();
      phase = "installing";
      done = 0;
      total = p.image.length + (keep ? p.hostPart().length : 0);
      await session.tiffin.install(p, {
        keep,
        source: entry ? entry.name : null,
        progress: (d, t) => {
          done = d;
          total = t;
        },
      });
      phase = "done";
      await session.refresh();
    } catch (e) {
      error = message(e);
      phase = "error";
      await session.refresh();
    }
  }

  function openApp() {
    const key = p ? Array.from(p.identity.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("") : "";
    open = false;
    go(`app/${key}`);
  }

  const perms = $derived(p ? permNames(p.permissions) : []);
  const pct = $derived(Math.round((100 * done) / Math.max(1, total)));
</script>

<Dialog bind:open {onclose} title={phase === "done" ? "Installed" : (plan?.what ?? "Install") + (p ? ` ${p.title}` : "")}>
  {#if phase === "loading"}
    <div class="center muted"><span class="spinner"></span> Downloading and checking…</div>
  {:else if phase === "error"}
    <div class="notice danger" role="alert"><Icon name="alert" /><span>{error}</span></div>
  {:else if p && plan}
    <div class="who">
      <AppIcon appId={p.appId} title={p.title} size={56} />
      <div>
        <h3>{p.title}</h3>
        <p class="muted small">Version {p.version}</p>
      </div>
    </div>
    {#if p.about}<p>{p.about}</p>{/if}

    {#if phase === "review"}
      {#if plan.blocked}
        <div class="notice danger" role="alert"><Icon name="alert" /><span>{plan.blocked}</span></div>
      {:else}
        <div class="checked"><Icon name="check" size={18} /> Signed by its developer, and unchanged since</div>
      {/if}
      {#each plan.warnings as w (w)}
        <div class="notice warn"><Icon name="alert" /><span>{w}</span></div>
      {/each}

      <section>
        <h4>It can</h4>
        <ul class="perms">
          {#each perms as n (n)}
            <li><Icon name="check" size={16} /> {PERM_HELP[n] ?? n}</li>
          {:else}
            <li class="muted">Nothing beyond running on the Dabao</li>
          {/each}
        </ul>
      </section>
      <dl class="facts">
        <div><dt>Memory</dt><dd>up to {kib(p.ram + p.span())}</dd></div>
        <div><dt>Developer</dt><dd class="mono">{p.developerHex().slice(0, 16)}</dd></div>
        {#if p.host.adapter && USES[p.host.adapter]}<div><dt>Use</dt><dd>{USES[p.host.adapter]}</dd></div>{/if}
        {#if p.host.host_tool}<div><dt>Needs</dt><dd>{p.host.host_tool.name} on your computer</dd></div>{/if}
        {#if entry}<div><dt>From</dt><dd>{entry.indexName}</dd></div>{/if}
        <div><dt>App id</dt><dd class="mono small">{p.appId}</dd></div>
      </dl>
      {#if plan.needsForce}
        <label class="accept"><input type="checkbox" bind:checked={accepted} /> I know why the developer changed; install anyway</label>
      {/if}
    {:else if phase === "installing"}
      <div class="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div style="width:{pct}%"></div>
      </div>
      <p class="muted small">Sending {p.title} to your Dabao… {pct}%</p>
    {:else if phase === "done"}
      <div class="notice brand">
        <Icon name="check" />
        <span>
          {p.title} is running on your Dabao{keptIt ? " and starts every time it does" : " until it restarts"}.
        </span>
      </div>
    {/if}
  {/if}

  {#snippet actions()}
    {#if phase === "review" && plan && !plan.blocked}
      {#if !session.connected}
        <button class="btn primary" onclick={() => session.connect()}><Icon name="usb" size={18} /> Connect to install</button>
      {:else}
        <button class="btn ghost" onclick={() => install(false)} disabled={plan.needsForce && !accepted}
          title="Runs until the Dabao restarts; no pairing needed">Try until restart</button>
        <button class="btn primary" onclick={() => install(true)} disabled={plan.needsForce && !accepted}>
          {session.snapshot?.paired ? plan.what : `Pair and ${plan.what.toLowerCase()}`}
        </button>
      {/if}
    {:else if phase === "done"}
      <button class="btn ghost" onclick={() => (open = false)}>Close</button>
      <button class="btn primary" onclick={openApp}>Open {p?.title}</button>
    {:else if phase === "error"}
      <button class="btn ghost" onclick={() => (open = false)}>Close</button>
      <button class="btn primary" onclick={prepare}>Try again</button>
    {:else if phase !== "installing"}
      <button class="btn ghost" onclick={() => (open = false)}>Cancel</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .center {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 24px 0;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .checked {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ok);
    font-weight: 600;
    font-size: 0.92rem;
  }
  h4 {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--ink-3);
    margin: 0 0 8px;
  }
  .perms {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .perms li {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }
  .perms :global(svg) {
    color: var(--brand);
    margin-top: 3px;
    flex: none;
  }
  .facts {
    margin: 0;
    display: grid;
    gap: 8px;
    padding: 12px 14px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .facts div {
    display: grid;
    grid-template-columns: 90px 1fr;
    gap: 12px;
  }
  dt {
    color: var(--ink-3);
    font-size: 0.88rem;
  }
  dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .accept {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    font-weight: 600;
  }
  .progress {
    height: 10px;
    border-radius: 999px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .progress div {
    height: 100%;
    background: var(--brand);
    transition: width 0.2s;
  }
  .spinner {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid var(--line);
    border-top-color: var(--brand);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
