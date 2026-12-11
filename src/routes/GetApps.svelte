<script lang="ts">
  import { catalog } from "../lib/catalog.svelte";
  import { session, message } from "../lib/session.svelte";
  import { router, go, href } from "../lib/router.svelte";
  import { searchApps, type CatalogApp } from "../lib/tiffin/catalog";
  import { Package } from "../lib/tiffin/package";
  import { indexUrls, setIndexUrls, DEFAULT_INDEX } from "../lib/tiffin/prefs";
  import { readFile } from "../lib/format";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Dialog from "../lib/ui/Dialog.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import InstallDialog from "../lib/ui/InstallDialog.svelte";
  import Menu from "../lib/ui/Menu.svelte";
  import PageHeader from "../lib/ui/PageHeader.svelte";
  import HelpLink from "../lib/ui/HelpLink.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  let q = $state("");
  let dialog = $state(false);
  let sources = $state(false);
  let entry = $state<CatalogApp | null>(null);
  let pkg = $state<Package | null>(null);
  let dragging = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  let urls = $state(indexUrls());
  let newUrl = $state("");

  $effect(() => {
    void catalog.load();
  });

  // #/get/NAME opens that app's sheet
  $effect(() => {
    const name = router.route.arg;
    if (name && catalog.loaded) {
      const a = catalog.byName(name);
      if (a) show(a);
    }
  });

  const shown = $derived(searchApps(catalog.apps, q));
  const onDevice = (a: CatalogApp) => session.snapshot?.apps.find((x) => x.appId === a.app_id);

  function show(a: CatalogApp) {
    entry = a;
    pkg = null;
    dialog = true;
  }

  async function openFile(f: File | undefined) {
    if (!f) return;
    try {
      pkg = new Package(await readFile(f), f.name);
      entry = null;
      dialog = true;
    } catch (e) {
      toasts.show(`${f.name}: ${message(e)}`, "error");
    }
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    void openFile(e.dataTransfer?.files[0]);
  }

  function setUrls(next: string[]) {
    urls = next;
    setIndexUrls(next);
    void catalog.load(true);
  }

  function addIndex(e: SubmitEvent) {
    e.preventDefault();
    const u = newUrl.trim();
    if (!/^https:\/\//.test(u)) {
      toasts.show("An app source starts with https://", "error");
      return;
    }
    if (!urls.includes(u)) setUrls([...urls, u]);
    newUrl = "";
  }

  function closed() {
    // only when the sheet was opened by its own address, and nothing navigated elsewhere since
    if (/^#\/get\/./.test(location.hash)) go("get");
  }

  const sourceName = (u: string) =>
    u === DEFAULT_INDEX ? "Tiffin apps" : (catalog.indexes.find((x) => x.url === u)?.index?.name ?? new URL(u, location.href).host);
</script>

<svelte:window
  ondragover={(e) => { e.preventDefault(); dragging = true; }}
  ondragleave={(e) => { if (!e.relatedTarget) dragging = false; }}
  ondrop={drop}
/>

<PageHeader title="Get apps">
  {#snippet actions()}
    <button class="btn" onclick={() => fileInput?.click()}><Icon name="file" size={16} /><span class="hide-sm">Open file</span></button>
    <Menu items={[{ label: "App sources", icon: "globe", onselect: () => (sources = true) }]} />
  {/snippet}
</PageHeader>
<input bind:this={fileInput} type="file" accept=".tfn,application/zip" hidden onchange={(e) => { void openFile(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />

<label class="search">
  <Icon name="search" size={17} />
  <span class="sr-only">Search apps</span>
  <input type="search" placeholder="Search" bind:value={q} />
</label>

{#each catalog.indexes.filter((i) => i.error) as i (i.url)}
  <div class="callout warn gap"><Icon name="alert" /><span>{sourceName(i.url)}: {i.error}{i.index ? " (showing the last copy)" : ""}</span></div>
{/each}

{#if catalog.loading && !catalog.loaded}
  <div class="group">{#each [1, 2, 3] as i (i)}<div class="row"><span class="sk"></span></div>{/each}</div>
{:else if shown.length}
  <ul class="group list">
    {#each shown as a (a.app_id)}
      {@const have = onDevice(a)}
      <li class="row">
        <button class="hit" onclick={() => show(a)} aria-label="{a.title ?? a.name}: details"></button>
        <AppIcon appId={a.app_id} devKey={a.developer} title={a.title ?? a.name} size={44} />
        <span class="row-text">
          <span>{a.title ?? a.name}</span>
          <span class="sub desc">{a.description ?? a.app_id}</span>
        </span>
        <span class="row-end">
          {#if have && catalog.updateFor(have)}
            <button class="btn sm brand" onclick={() => show(a)}>Update</button>
          {:else if have}
            <a class="btn sm" href={href(`app/${have.key}`)}>Open</a>
          {:else}
            <button class="btn sm" onclick={() => show(a)}>Get</button>
          {/if}
        </span>
      </li>
    {/each}
  </ul>
{:else if catalog.loaded}
  <p class="muted empty">{q ? `No apps match “${q}”.` : "No apps in your sources."}</p>
{/if}

{#if dragging}
  <div class="dropping" aria-hidden="true"><Icon name="upload" size={28} /><span>Drop a .tfn file to install it</span></div>
{/if}

<InstallDialog bind:open={dialog} {entry} {pkg} onclose={closed} />

<Dialog bind:open={sources} title="App sources">
  <div class="group">
    {#each urls as u (u)}
      {@const i = catalog.indexes.find((x) => x.url === u)}
      <div class="row">
        <span class="row-text">
          <span>{sourceName(u)}</span>
          <span class="sub mono">{u === DEFAULT_INDEX ? "built in" : u}{i?.index ? ` · ${i.index.apps.length} apps` : ""}</span>
        </span>
        <button class="btn quiet icon" onclick={() => setUrls(urls.filter((x) => x !== u))} aria-label="Remove {sourceName(u)}"><Icon name="trash" size={16} /></button>
      </div>
    {:else}
      <div class="row"><span class="muted">No sources.</span></div>
    {/each}
  </div>
  <form class="add" onsubmit={addIndex}>
    <input type="url" placeholder="https://…/index.json" bind:value={newUrl} aria-label="App source address" />
    <button class="btn" type="submit">Add</button>
  </form>
  {#if !urls.includes(DEFAULT_INDEX)}
    <button class="link small" onclick={() => setUrls([DEFAULT_INDEX, ...urls])}>Add Tiffin apps back</button>
  {/if}
  <p class="small faint"><HelpLink page="use/manage-apps/#app-sources" text="About app sources" /></p>
</Dialog>

<style>
  .search {
    position: relative;
    display: flex;
    align-items: center;
    margin-bottom: 16px;
  }
  .search :global(svg) {
    position: absolute;
    left: 12px;
    color: var(--ink-3);
    pointer-events: none;
  }
  .search input {
    height: 40px;
    padding-left: 38px;
    border-radius: var(--r);
    background: var(--surface);
  }
  .gap {
    margin-bottom: 12px;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list .row {
    position: relative;
    min-height: 68px;
  }
  .list .row:hover {
    background: var(--surface-2);
  }
  .hit {
    position: absolute;
    inset: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  .row-end {
    position: relative;
  }
  .desc {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sk {
    height: 14px;
    width: 50%;
    border-radius: 4px;
    background: var(--surface-2);
  }
  .empty {
    padding: 24px 4px;
  }
  .dropping {
    position: fixed;
    inset: 12px;
    z-index: 50;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    border: 2px dashed var(--brand);
    border-radius: var(--r-xl);
    background: color-mix(in oklab, var(--brand-soft), transparent 10%);
    color: var(--brand);
    font-weight: 600;
    pointer-events: none;
  }
  .add {
    display: flex;
    gap: 8px;
  }
  .mono {
    overflow-wrap: anywhere;
  }
  @media (max-width: 520px) {
    .hide-sm {
      display: none;
    }
  }
</style>
