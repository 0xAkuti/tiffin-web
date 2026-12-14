<script lang="ts">
  // An app's own page: from this browser, else from the link host.json gives (https or ipfs),
  // else from an app index that has the package, else from a .tfn the person opens. Only the
  // page host.json names (by SHA-512) is shown.
  import { catalog } from "../catalog.svelte";
  import { message } from "../session.svelte";
  import { downloadEntry, fetchBytes } from "../tiffin/catalog";
  import type { AppView } from "../tiffin/core";
  import { MAX_PAGE, Package, pageMatches, type Host, type PageRef } from "../tiffin/package";
  import { getPage, keepPage, keepPageBytes, pageSources } from "../tiffin/pages";
  import { readFile } from "../format";
  import AppFrame from "./AppFrame.svelte";
  import Icon from "./Icon.svelte";
  import Illustration from "./Illustration.svelte";

  let { app, host }: { app: AppView; host: Host & { page: NonNullable<Host["page"]> } } = $props();

  let html = $state<string | null>(null);
  let looking = $state(true);
  let error = $state("");
  let fileInput: HTMLInputElement | undefined = $state();

  async function find(named: PageRef): Promise<Uint8Array | null> {
    const have = await getPage(named);
    if (have) return have;
    for (const url of pageSources(named.url)) {
      try {
        const page = await fetchBytes(url, MAX_PAGE);
        if (pageMatches(page, named)) {
          await keepPageBytes(named, page);
          return page;
        }
      } catch {
        /* offline, gone, or not for browsers: try the next */
      }
    }
    await catalog.load();
    for (const entry of catalog.apps.filter((c) => c.app_id === app.appId)) {
      try {
        const pkg = await downloadEntry(entry);
        pkg.check();
        if (pkg.page && pageMatches(pkg.page, named)) {
          await keepPage(pkg);
          return pkg.page;
        }
      } catch {
        /* another version, or not downloadable: try the next */
      }
    }
    return null;
  }

  // only a new page (by hash) looks again: the app's state refreshes all the time
  const pageId = $derived(JSON.stringify([host.page.sha512, host.page.bytes, host.page.url ?? null]));

  $effect(() => {
    const [sha512, bytes, url] = JSON.parse(pageId) as [string, number, string | null];
    const named: PageRef = { sha512, bytes, ...(url ? { url } : {}) };
    html = null;
    looking = true;
    error = "";
    let live = true;
    find(named).then(
      (p) => {
        if (!live) return;
        html = p ? new TextDecoder().decode(p) : null;
        looking = false;
      },
      (e) => {
        if (!live) return;
        error = message(e);
        looking = false;
      },
    );
    return () => (live = false);
  });

  async function open(f: File | undefined) {
    if (!f) return;
    try {
      const pkg = new Package(await readFile(f), f.name);
      pkg.check();
      if (!pkg.page || !pageMatches(pkg.page, host.page)) throw new Error(`This isn’t the package of ${app.title} ${app.version}`);
      await keepPage(pkg);
      html = new TextDecoder().decode(pkg.page);
      error = "";
    } catch (e) {
      error = message(e);
    }
  }
</script>

{#if html !== null}
  <AppFrame {app} {html} />
{:else if looking}
  <div class="callout"><span class="spinner"></span><span>Opening {app.title}…</span></div>
{:else}
  <div class="empty card">
    <Illustration name="package" size={48} />
    <h2>Open its package to use it here</h2>
    <p class="muted">Its page comes with the package.</p>
    {#if error}<p class="small danger-text">{error}</p>{/if}
    <button class="btn" onclick={() => fileInput?.click()}><Icon name="file" size={16} /> Open .tfn file</button>
    <input bind:this={fileInput} type="file" accept=".tfn" hidden onchange={(e) => open(e.currentTarget.files?.[0])} />
  </div>
{/if}

<style>
  .spinner {
    width: 14px;
    height: 14px;
    margin-top: 3px;
    flex: none;
    border-radius: 50%;
    border: 2px solid var(--line-strong);
    border-top-color: var(--ink-2);
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 40px 20px;
    text-align: center;
    color: var(--ink-3);
  }
  .empty h2 {
    margin: 0;
    color: var(--ink);
    font-size: 16px;
  }
  .empty p {
    margin: 0;
  }
  .danger-text {
    color: var(--danger);
  }
</style>
