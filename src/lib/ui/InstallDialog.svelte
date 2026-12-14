<script lang="ts">
  // Checks a package, says what it can do, and installs it.
  import { untrack } from "svelte";
  import { session, message } from "../session.svelte";
  import { downloadEntry, type CatalogApp } from "../tiffin/catalog";
  import type { InstallPlan } from "../tiffin/core";
  import { Package, linkText } from "../tiffin/package";
  import { catalog } from "../catalog.svelte";
  import { go } from "../router.svelte";
  import { hex } from "../tiffin/bytes";
  import { kib } from "../format";
  import AppIcon from "./AppIcon.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import Loading from "./Loading.svelte";
  import Illustration from "./Illustration.svelte";
  import InfoTip from "./InfoTip.svelte";
  import Permissions from "./Permissions.svelte";

  let {
    open = $bindable(false),
    entry = null,
    pkg = null,
    onclose,
  }: { open?: boolean; entry?: CatalogApp | null; pkg?: Package | null; onclose?: () => void } = $props();

  type Phase = "loading" | "review" | "pairing" | "installing" | "done" | "error";
  let phase = $state<Phase>("loading");
  let p = $state<Package | null>(null);
  let plan = $state<InstallPlan | null>(null);
  let error = $state("");
  let accepted = $state(false);
  let done = $state(0);
  let total = $state(1);
  let keptIt = $state(true);
  /** the app installed, for Open */
  let installedKey = "";
  let revision = 0;
  const busy = $derived(phase === "pairing" || phase === "installing");

  // again when it opens or gets another package; prepare's own reads and writes are not this
  // effect's (with a package from a file nothing awaits first, and it looped on them). Once an
  // install has started it keeps its package until closed: an app page's update entry is gone
  // as soon as the update is in.
  let wasOpen = false;
  $effect(() => {
    void [pkg, entry];
    const isOpen = open;
    untrack(() => {
      const opening = isOpen && !wasOpen;
      wasOpen = isOpen;
      if (isOpen && (opening || (!busy && phase !== "done"))) void prepare();
    });
    return () => { revision++; };
  });

  async function prepare() {
    const request = ++revision;
    const source = entry;
    phase = "loading";
    error = "";
    accepted = false;
    plan = null;
    p = null;
    try {
      const candidate = pkg ?? (source ? await downloadEntry(source) : null);
      if (request !== revision) return;
      p = candidate;
      if (!p) throw new Error("Nothing to install");
      if (session.connected) {
        const checked = await session.tiffin.plan(p, source?.developer ?? null);
        if (request !== revision) return;
        plan = checked;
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
      if (request !== revision) return;
      error = message(e);
      phase = "error";
    }
  }

  async function install(keep: boolean) {
    if (!p || busy) return;
    const chosen = p;
    keptIt = keep;
    installedKey = hex(chosen.identity.slice(0, 8));
    try {
      if (keep && !session.snapshot?.paired) {
        phase = "pairing";
        await session.tiffin.pair();
      }
      phase = "installing";
      done = 0;
      total = p.image.length + (keep ? p.hostPart().length : 0);
      await session.during(() =>
        session.tiffin.install(chosen, {
          keep,
          website,
          source: entry ? entry.name : null,
          progress: (d, t) => {
            done = d;
            total = t;
          },
        }),
      );
      session.stoppedHere.delete(hex(p.identity.slice(0, 8)));
      await session.refresh();
      phase = "done";
    } catch (e) {
      error = message(e);
      phase = "error";
      await session.refresh();
    }
  }

  function openApp() {
    open = false;
    go(`app/${installedKey}`);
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
  const pct = $derived(Math.floor((100 * done) / Math.max(1, total)));
  const title = $derived(p?.title ?? entry?.title ?? entry?.name ?? "App");
  const verb = $derived(plan?.what ?? "Install");
  // an update ends with a message: the app is open already, or a tap away
  const updated = $derived(plan?.what === "Update");
  // an update or reinstall that can do nothing new: the version is all there is to say
  const simple = $derived(!!plan?.same && !plan.blocked && !plan.warnings.length && !plan.needsForce);
</script>

<Dialog bind:open {busy} {onclose} title={title} subtitle={p ? `Version ${p.version}` : ""}>
  {#snippet header()}<AppIcon appId={p?.appId ?? entry?.app_id ?? ""} devKey={p?.developerHex() ?? entry?.developer ?? ""} title={title} icon={p ? p.host.icon : entry?.icon} color={p ? p.host.color : entry?.color} size={54} />{/snippet}

  {#if phase === "loading"}
    <Loading kind="scan" label="Checking package…" />
  {:else if phase === "pairing"}
    <Loading kind="connect" label="Pairing this browser…" />
  {:else if phase === "error"}
    <div class="callout danger" role="alert"><Icon name="alert" /><span>{error}</span></div>
  {:else if p && plan}
    {#if phase === "review" && simple}
      <div class="same">
        {#if plan.what === "Update"}
          <p class="change">{plan.from} <Icon name="arrow" size={16} /> <strong>{p.version}</strong></p>
        {:else}
          <p class="change"><strong>{p.version}</strong>, installed again</p>
        {/if}
        <p class="muted small">No new permissions</p>
      </div>
    {:else if phase === "review"}
      {#if plan.blocked}
        <div class="callout danger" role="alert"><Icon name="alert" /><span>{plan.blocked}</span></div>
      {:else}
        <div class="signed" class:verified={!!signer?.from} class:unverified={signer && !signer.from} class:unknown={!signer}>
          <Icon name="shield" size={18} />
          <span class="who">
            {#if signer?.url}<a href={signer.url} target="_blank" rel="noopener noreferrer">{signer.name}</a>{:else}{signer?.name ?? "Unknown developer"}{/if}
          </span>
          <span class="small">{signer?.from ? "Verified by " + signer.from : signer ? "Unverified name" : "Name unavailable"}</span>
          <InfoTip label={signer?.from ? "Verified developer" : signer ? "Unverified name" : "Signed package"}>
            {signer?.from ? `Verified: ${signer.from} confirms who the key belongs to.` : signer ? "Not verified: the name comes from the developer." : "Not verified: the package doesn’t name its developer."}
            Signed with the developer’s key and unchanged since. Key <code>{p.developerHex().slice(0, 16)}</code>
          </InfoTip>
        </div>
      {/if}
      {#if p.about}<p class="about">{p.about}</p>{/if}
      {#each plan.warnings as w (w)}
        <div class="callout warn"><Icon name="alert" /><span>{w}</span></div>
      {/each}
      <section>
        <h3>Permissions</h3>
        <Permissions bits={p.permissions} wallets={p.wallets} usb={p.usb} />
      </section>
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
    {:else if phase === "installing" && pct >= 100}
      <Loading label="Starting app…" />
      <p class="muted small">Keep your Dabao connected until the app is ready.</p>
    {:else if phase === "installing"}
      <div class="transfer" role="status">
        <strong>{keptIt ? "Installing…" : "Loading until restart…"}</strong>
        <span>{pct}%</span>
      </div>
      <div class="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Installing">
        <div style="width:{pct}%"></div>
      </div>
      <p class="muted small">Keep your Dabao connected until the app is ready.</p>
    {:else if phase === "done"}
      <div class="done" role="status">
        <Illustration name="check" size={64} />
        <p><strong>{title} {updated ? "is updated" : keptIt ? "is installed" : "is running"}</strong></p>
        {#if !keptIt}<p class="muted small">It runs until the Dabao restarts.</p>{/if}
        {#if session.snapshot?.usb?.reconnect}
          <div class="callout warn replug"><Icon name="usb" /><span><strong>Unplug your Dabao and plug it back in</strong> to apply USB changes.</span></div>
        {/if}
      </div>
    {/if}
  {/if}

  {#snippet actions()}
    {#if phase === "review" && plan && !plan.blocked}
      {#if !session.connected}
        <button class="btn primary" onclick={() => session.connect()}><Icon name="usb" size={16} /> Connect to install</button>
      {:else}
        <button class="btn" onclick={() => install(false)} disabled={plan.needsForce && !accepted} title="Runs until the Dabao restarts">
          Try until restart
        </button>
        <button class="btn primary" onclick={() => install(true)} disabled={plan.needsForce && !accepted}>
          {session.snapshot?.paired ? verb : `Pair and ${verb.toLowerCase()}`}
        </button>
      {/if}
    {:else if phase === "done" && updated}
      <button class="btn primary open" onclick={() => (open = false)}>Done</button>
    {:else if phase === "done"}
      <button class="btn primary open" onclick={openApp}>Open <Icon name="arrow" size={16} /></button>
    {:else if phase === "error"}
      <button class="btn" onclick={() => (open = false)}>Close</button>
      <button class="btn primary" onclick={prepare}>Try again</button>
    {:else if !busy}
      <button class="btn" onclick={() => (open = false)}>Cancel</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .about { line-height: 1.55; }
  h3 { font-size: .9rem; margin-bottom: 8px; }
  .transfer { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
  .open { width: 100%; }
  .same { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 0 4px; text-align: center; }
  .same p { margin: 0; }
  .change { display: flex; align-items: center; gap: 8px; font-size: 1.05rem; font-variant-numeric: tabular-nums; }
  .signed {
    display: flex;
    flex-wrap: wrap;
    font-size: .9rem;
    gap: 8px;
    align-items: center;
  }
  .signed .small { color: var(--ink-3); margin-left: auto; }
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
    gap: 8px;
    font-size: 0.86rem;
  }
  .facts div {
    display: grid;
    grid-template-columns: 98px minmax(0, 1fr);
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
    height: 8px;
    border-radius: 9px;
    background: var(--surface-3);
    overflow: hidden;
    margin-top: -6px;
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
    font-size: 1rem;
    text-align: center;
  }
  .replug {
    margin-top: 12px;
    text-align: start;
  }
</style>
