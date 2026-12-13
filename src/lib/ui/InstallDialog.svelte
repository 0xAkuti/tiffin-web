<script lang="ts">
  // Checks a package, says what it can do, and installs it.
  import { untrack } from "svelte";
  import { session, message } from "../session.svelte";
  import { downloadEntry, type CatalogApp } from "../tiffin/catalog";
  import type { InstallPlan } from "../tiffin/core";
  import { permNames } from "../tiffin/manifest";
  import { Package, linkText } from "../tiffin/package";
  import { catalog } from "../catalog.svelte";
  import { go } from "../router.svelte";
  import { hex } from "../tiffin/bytes";
  import { kib } from "../format";
  import AppIcon from "./AppIcon.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";
  import Permissions from "./Permissions.svelte";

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

  // again when it opens or gets another package; prepare's own reads and writes are not this
  // effect's (with a package from a file nothing awaits first, and it looped on them)
  $effect(() => {
    void [pkg, entry];
    if (open) untrack(() => void prepare());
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
        website,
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

  const fp = $derived(p ? p.footprint() : null);
  // the index's link when it vouches for this developer, else the package's own
  const website = $derived(p ? ((entry?.developer === p.developerHex() ? entry.homepage : null) ?? p.website) : null);
  // who signed it: a name an app index gives the key, else the one the package declares
  const signer = $derived.by(() => {
    if (!p) return null;
    const dev = p.developerHex();
    if (entry?.developer_name && entry.developer === dev)
      return { name: entry.developer_name, from: entry.indexName, url: entry.developer_url };
    return catalog.developer(dev, p.developerName);
  });
  const pct = $derived(Math.round((100 * done) / Math.max(1, total)));
  const title = $derived(p?.title ?? entry?.title ?? entry?.name ?? "App");
  const verb = $derived(plan?.what ?? "Install");
</script>

<Dialog bind:open {onclose} title={title} subtitle={p ? `Version ${p.version}` : ""}>
  {#snippet header()}<AppIcon appId={p?.appId ?? entry?.app_id ?? ""} devKey={p?.developerHex() ?? entry?.developer ?? ""} title={title} size={44} />{/snippet}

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
        <div class="signed" class:verified={!!signer?.from} class:unverified={signer && !signer.from} class:unknown={!signer}>
          <Icon name="shield" size={18} />
          <span class="who">
            {#if signer?.url}<a href={signer.url} target="_blank" rel="noopener noreferrer">{signer.name}</a>{:else}{signer?.name ?? "Unknown developer"}{/if}
          </span>
          <InfoTip label={signer?.from ? "Verified developer" : signer ? "Unverified name" : "Signed package"}>
            {signer?.from ? `Verified: ${signer.from} confirms who the key belongs to.` : signer ? "Not verified: the name comes from the developer." : "Not verified: the package doesn’t name its developer."}
            Signed with the developer’s key and unchanged since. Key <code>{p.developerHex().slice(0, 16)}</code>
          </InfoTip>
        </div>
      {/if}
      {#each plan.warnings as w (w)}
        <div class="callout warn"><Icon name="alert" /><span>{w}</span></div>
      {/each}
      <Permissions bits={p.permissions} wallets={p.wallets} />
      {#if session.snapshot?.usb && permNames(p.permissions).includes("ledger-hid")}
        <p class="small">Install this app and reconnect to make the whole Dabao appear as a Ledger. A temporary install cannot do this.</p>
      {/if}
      {#if session.snapshot?.usb && permNames(p.permissions).includes("fido")}
        <p class="small">Install this app and reconnect to use it as a security key. A temporary install cannot do this.</p>
      {/if}
      <dl class="facts">
        {#if fp}
          <div><dt><Icon name="memory" size={15} /> Memory</dt><dd>{kib(fp.keptRam)}</dd></div>
          <div><dt><Icon name="disk" size={15} /> Storage</dt><dd>{kib(fp.stored)}</dd></div>
        {/if}
        {#if website}
          <div><dt><Icon name="external" size={15} /> Website</dt><dd><a href={website} target="_blank" rel="noopener noreferrer">{linkText(website)}</a></dd></div>
        {/if}
        {#if entry}<div><dt><Icon name="globe" size={15} /> From</dt><dd>{entry.indexName}</dd></div>{/if}
      </dl>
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
        <p><strong>{title} {keptIt ? "is installed" : "is running"}</strong></p>
        {#if session.snapshot?.usb?.reconnect}
          <p>Unplug your Dabao and plug it back in to apply USB changes.</p>
        {/if}
        <p class="muted small">{keptIt ? "It starts with your Dabao." : "It runs until the Dabao restarts."}</p>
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
  .signed {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .signed > :global(svg) {
    flex: none;
  }
  .signed.verified > :global(svg) {
    color: var(--ok);
  }
  .signed.unverified > :global(svg) {
    color: var(--warn);
  }
  .signed.unknown > :global(svg) {
    color: var(--danger);
  }
  .who {
    font-weight: 600;
  }
  .facts {
    margin: 0;
    display: grid;
    gap: 4px;
    font-size: 0.88rem;
  }
  .facts div {
    display: grid;
    grid-template-columns: 112px 1fr;
    gap: 8px;
  }
  .facts dt {
    color: var(--ink-3);
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .facts dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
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
