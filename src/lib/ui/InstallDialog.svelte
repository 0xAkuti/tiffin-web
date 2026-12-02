<script lang="ts">
  // Checks a package, says what it can do, and installs it.
  import { session, message } from "../session.svelte";
  import { downloadEntry, type CatalogApp } from "../tiffin/catalog";
  import type { InstallPlan } from "../tiffin/core";
  import { Package } from "../tiffin/package";
  import { permNames, PERM_HELP } from "../tiffin/manifest";
  import { go } from "../router.svelte";
  import { hex } from "../tiffin/bytes";
  import { kib } from "../format";
  import AppIcon from "./AppIcon.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";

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

  $effect(() => {
    if (open) void prepare();
  });

  async function prepare() {
    phase = "loading";
    error = "";
    accepted = false;
    plan = null;
    p = null;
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
      session.stoppedHere.delete(hex(p.identity.slice(0, 8)));
      await session.refresh();
    } catch (e) {
      error = message(e);
      phase = "error";
      await session.refresh();
    }
  }

  function openApp() {
    const key = p ? hex(p.identity.slice(0, 8)) : "";
    open = false;
    go(`app/${key}`);
  }

  const perms = $derived(p ? permNames(p.permissions) : []);
  const pct = $derived(Math.round((100 * done) / Math.max(1, total)));
  const title = $derived(p?.title ?? entry?.title ?? entry?.name ?? "App");
  const verb = $derived(plan?.what ?? "Install");
</script>

<Dialog bind:open {onclose} title={title} subtitle={p ? `Version ${p.version}` : ""}>
  {#snippet header()}<AppIcon appId={p?.appId ?? entry?.app_id ?? ""} title={title} size={44} />{/snippet}

  {#if phase === "loading"}
    <div class="center"><span class="spinner"></span><span class="muted">Checking…</span></div>
  {:else if phase === "error"}
    <div class="callout danger" role="alert"><Icon name="alert" /><span>{error}</span></div>
  {:else if p && plan}
    {#if phase === "review"}
      {#if p.about}<p>{p.about}</p>{/if}
      {#if plan.blocked}
        <div class="callout danger" role="alert"><Icon name="alert" /><span>{plan.blocked}</span></div>
      {:else}
        <p class="verified"><Icon name="shield" size={16} /> Verified: signed by its developer, unchanged</p>
      {/if}
      {#each plan.warnings as w (w)}
        <div class="callout warn"><Icon name="alert" /><span>{w}</span></div>
      {/each}
      {#if perms.length}
        <ul class="perms">
          {#each perms as n (n)}<li><Icon name="check" size={15} /> {PERM_HELP[n] ?? n}</li>{/each}
        </ul>
      {/if}
      <p class="faint small facts">
        Up to {kib(p.ram + p.span())} of memory · developer <span class="mono">{p.developerHex().slice(0, 8)}</span>{entry ? ` · ${entry.indexName}` : ""}
      </p>
      {#if plan.needsForce}
        <label class="accept"><input type="checkbox" bind:checked={accepted} /> I know why the developer changed</label>
      {/if}
    {:else if phase === "installing"}
      <div class="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Installing">
        <div style="width:{pct}%"></div>
      </div>
      <p class="muted small">Installing… {pct}%</p>
    {:else if phase === "done"}
      <div class="done">
        <span class="big"><Icon name="check" size={26} /></span>
        <p><strong>{title} is ready</strong></p>
        <p class="muted small">{keptIt ? "It starts with your Dabao." : "Until the Dabao restarts."}</p>
      </div>
    {/if}
  {/if}

  {#snippet actions()}
    {#if phase === "review" && plan && !plan.blocked}
      {#if !session.connected}
        <button class="btn primary" onclick={() => session.connect()}><Icon name="usb" size={16} /> Connect to install</button>
      {:else}
        <button class="btn quiet" onclick={() => install(false)} disabled={plan.needsForce && !accepted} title="Runs until the Dabao restarts">
          Try until restart
        </button>
        <button class="btn primary" onclick={() => install(true)} disabled={plan.needsForce && !accepted}>
          {session.snapshot?.paired ? verb : `Pair and ${verb.toLowerCase()}`}
        </button>
      {/if}
    {:else if phase === "done"}
      <button class="btn" onclick={() => (open = false)}>Close</button>
      <button class="btn primary" onclick={openApp}>Open</button>
    {:else if phase === "error"}
      <button class="btn" onclick={() => (open = false)}>Close</button>
      <button class="btn primary" onclick={prepare}>Try again</button>
    {:else if phase !== "installing"}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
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
  .verified {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--ok);
    font-weight: 550;
    font-size: 0.9rem;
  }
  .perms {
    list-style: none;
    margin: 0;
    padding: 12px 14px;
    display: grid;
    gap: 7px;
    border-radius: var(--r);
    background: var(--bg-sunk);
    border: 1px solid var(--line);
  }
  .perms li {
    display: flex;
    gap: 9px;
    align-items: flex-start;
  }
  .perms :global(svg) {
    color: var(--ink-3);
    margin-top: 3px;
    flex: none;
  }
  .accept {
    display: flex;
    gap: 10px;
    align-items: center;
    font-weight: 550;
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
