<script lang="ts">
  import { catalog } from "../lib/catalog.svelte";
  import { session, message } from "../lib/session.svelte";
  import { router, go } from "../lib/router.svelte";
  import { searchApps, type CatalogApp } from "../lib/tiffin/catalog";
  import { Package } from "../lib/tiffin/package";
  import { indexUrls, setIndexUrls, DEFAULT_INDEX } from "../lib/tiffin/prefs";
  import { readFile } from "../lib/format";
  import AppIcon from "../lib/ui/AppIcon.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import InstallDialog from "../lib/ui/InstallDialog.svelte";
  import { toasts } from "../lib/ui/toast.svelte";

  let q = $state("");
  let dialog = $state(false);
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

  function addIndex() {
    const u = newUrl.trim();
    if (!/^https:\/\//.test(u)) {
      toasts.show("An app source's address starts with https://", "error");
      return;
    }
    if (!urls.includes(u)) urls = [...urls, u];
    setIndexUrls(urls);
    newUrl = "";
    void catalog.load(true);
  }

  function removeIndex(u: string) {
    urls = urls.filter((x) => x !== u);
    setIndexUrls(urls);
    void catalog.load(true);
  }

  function closed() {
    // only when the sheet was opened by its own address, and nothing navigated elsewhere since
    if (/^#\/get\/./.test(location.hash)) go("get");
  }
</script>

<svelte:window ondragover={(e) => { e.preventDefault(); dragging = true; }} ondragleave={(e) => { if (!e.relatedTarget) dragging = false; }} ondrop={drop} />

<div class="head">
  <div>
    <h1>Get apps</h1>
    <p class="muted">Every app is checked here before it goes near your Dabao: who signed it, and that nothing changed since.</p>
  </div>
</div>

<div class="tools">
  <label class="search">
    <Icon name="search" />
    <span class="sr-only">Search apps</span>
    <input type="search" placeholder="Search apps" bind:value={q} />
  </label>
  <button class="btn ghost" onclick={() => fileInput?.click()}><Icon name="file" size={18} /> Open a .tfn file</button>
  <input bind:this={fileInput} type="file" accept=".tfn,application/zip" hidden onchange={(e) => openFile(e.currentTarget.files?.[0])} />
</div>

{#each catalog.indexes.filter((i) => i.error) as i (i.url)}
  <div class="notice warn">
    <Icon name="alert" />
    <span>{new URL(i.url, location.href).host}: {i.error}{i.index ? " (showing the last copy)" : ""}</span>
  </div>
{/each}

{#if catalog.loading && !catalog.loaded}
  <p class="muted">Loading apps…</p>
{:else if shown.length}
  <ul class="list">
    {#each shown as a (a.app_id)}
      {@const have = onDevice(a)}
      <li class="card">
        <button class="item" onclick={() => show(a)}>
          <AppIcon appId={a.app_id} title={a.title ?? a.name} size={52} />
          <span class="meta">
            <span class="title"><strong>{a.title ?? a.name}</strong>{#if a.version}<span class="faint small">{a.version}</span>{/if}</span>
            <span class="muted small desc">{a.description ?? a.app_id}</span>
          </span>
          {#if have && catalog.updateFor(have)}
            <span class="btn small primary">Update</span>
          {:else if have}
            <span class="chip ok"><Icon name="check" size={14} /> Installed</span>
          {:else}
            <span class="btn small">Get</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
{:else if catalog.loaded}
  <p class="muted">{q ? `No app matches “${q}”.` : "Your app sources list no apps."}</p>
{/if}

<div class="drop" class:on={dragging}>
  <Icon name="upload" size={22} />
  <span>Have an app as a file? Drop the <code>.tfn</code> here, or <button class="linklike" onclick={() => fileInput?.click()}>choose it</button>.</span>
</div>

<details class="sources card pad">
  <summary><strong>App sources</strong> <span class="muted small">{urls.length === 1 ? "1 source" : `${urls.length} sources`}</span></summary>
  <p class="muted small">
    An app source is a list of apps someone publishes. The developer it names for each app is checked against every
    package from it.
  </p>
  <ul class="urls">
    {#each urls as u (u)}
      {@const i = catalog.indexes.find((x) => x.url === u)}
      <li>
        <span class="grow">
          <strong>{u === DEFAULT_INDEX ? "Tiffin apps" : (i?.index?.name ?? new URL(u, location.href).host)}</strong>
          <span class="faint small mono">{u === DEFAULT_INDEX ? "built in" : u}</span>
        </span>
        <span class="faint small">{i?.index ? `${i.index.apps.length} apps` : ""}</span>
        <button class="btn small ghost" onclick={() => removeIndex(u)} aria-label="Remove {u}"><Icon name="trash" size={16} /></button>
      </li>
    {/each}
  </ul>
  <form class="add" onsubmit={(e) => { e.preventDefault(); addIndex(); }}>
    <input type="url" placeholder="https://…/index.json" bind:value={newUrl} aria-label="App source address" />
    <button class="btn" type="submit">Add</button>
  </form>
  {#if !urls.includes(DEFAULT_INDEX)}
    <button class="linklike small" onclick={() => { urls = [DEFAULT_INDEX, ...urls]; setIndexUrls(urls); void catalog.load(true); }}>Add Tiffin apps back</button>
  {/if}
</details>

<InstallDialog bind:open={dialog} {entry} {pkg} onclose={closed} />

<style>
  .head {
    margin-bottom: 20px;
  }
  .head p {
    margin-top: 4px;
    max-width: 44em;
  }
  .tools {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  .search {
    position: relative;
    flex: 1;
    min-width: 220px;
    display: flex;
    align-items: center;
  }
  .search :global(svg) {
    position: absolute;
    left: 12px;
    color: var(--ink-3);
  }
  .search input {
    padding-left: 40px;
    border-radius: 999px;
  }
  .notice {
    margin-bottom: 12px;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
  }
  .item {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 16px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: var(--radius);
  }
  .item:hover {
    background: var(--surface-2);
  }
  .meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .desc {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .drop {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 20px 0;
    padding: 18px;
    border: 2px dashed var(--line);
    border-radius: var(--radius);
    color: var(--ink-2);
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .drop.on {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--brand);
  }
  .sources summary {
    cursor: pointer;
    display: flex;
    gap: 10px;
    align-items: baseline;
  }
  .sources[open] summary {
    margin-bottom: 12px;
  }
  .urls {
    list-style: none;
    padding: 0;
    margin: 12px 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .urls li {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .grow {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow-wrap: anywhere;
  }
  .add {
    display: flex;
    gap: 8px;
  }
</style>
