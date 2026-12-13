<script lang="ts" generics="T extends CatalogItem">
  import type { Snippet } from "svelte";
  import { searchApps, type CatalogItem } from "../tiffin/catalog";
  import { appArt, categories } from "./appArt";
  import AppIcon from "./AppIcon.svelte";
  import Icon from "./Icon.svelte";

  // Public cards link to the app guide. The manager supplies the install sheet and device actions.
  let { apps, details, action }: {
    apps: T[];
    details?: (app: T) => void;
    action?: Snippet<[T]>;
  } = $props();

  let q = $state("");
  let category = $state("All");
  const group = (a: T) => appArt(a.app_id, a.developer)?.category ?? "Other";
  const shown = $derived(searchApps(apps, q).filter(a => category === "All" || group(a) === category));
</script>

<div class="filters">
  <label>
    <Icon name="search" size={18} />
    <input type="search" aria-label="Search apps" placeholder="Search apps" bind:value={q} />
  </label>
  <div role="group" aria-label="Categories">
    {#each ["All", ...categories] as name}
      <button aria-pressed={category === name} onclick={() => category = name}>{name}</button>
    {/each}
  </div>
</div>

<ul class="catalog">
  {#each shown as a (a.app_id)}
    {@const title = a.title ?? a.name}
    <li class="card">
      <AppIcon appId={a.app_id} devKey={a.developer} {title} size={52} />
      <div>
        <h2>
          {#if details}
            <button onclick={() => details?.(a)} aria-label="{title}: details">{title}</button>
          {:else}
            <a href={`/apps/${a.name}/`}>{title}</a>
          {/if}
        </h2>
        <span class="byline">{group(a)}{a.version ? " · " + a.version : ""}</span>
      </div>
      {#if action}<span class="action">{@render action(a)}</span>
      {:else}<Icon name="arrow" size={18} />{/if}
      <p class="muted">{a.description || a.app_id}</p>
    </li>
  {/each}
</ul>
{#if !shown.length}
  <div class="empty card">
    <p role="status">{apps.length ? "No apps match your search and category." : "No apps in your sources."}</p>
    {#if apps.length}
      <button class="link" onclick={() => { q = ""; category = "All"; }}>Clear filters</button>
    {/if}
  </div>
{/if}

<style>
  .filters { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-bottom: 22px; }
  label { position: relative; display: flex; align-items: center; flex: 1 1 200px; }
  label :global(svg) { position: absolute; left: 13px; color: var(--ink-3); pointer-events: none; }
  input[type=search] { padding-left: 40px; height: 42px; border-radius: var(--r); background: var(--surface); }
  [role=group] { display: flex; flex-wrap: wrap; gap: 5px; }
  button, a { color: inherit; font: inherit; cursor: pointer; background: none; border: 0; padding: 0; text-align: left; text-decoration: none; }
  [aria-pressed] { border-radius: 30px; padding: 9px 13px; font-size: .85rem; font-weight: 550; color: var(--ink-2); }
  [aria-pressed=false]:hover { background: var(--surface-3); }
  [aria-pressed=true] { color: var(--primary-ink); background: var(--primary); }
  .catalog {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
    gap: 16px;
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    align-content: start;
    gap: 16px;
    padding: 22px;
    overflow-wrap: anywhere;
    transition: box-shadow .15s, border-color .15s;
  }
  li:hover, li:focus-within { border-color: var(--brand); box-shadow: var(--shadow); }
  h2 { font-size: 1.1rem; letter-spacing: -.025em; margin: 0 0 3px; }
  h2 :is(button,a)::after { content: ""; position: absolute; inset: 0; border-radius: var(--r-lg); }
  .byline { color: var(--ink-3); font-size: .78rem; }
  .action { position: relative; }
  p { grid-column: 1 / -1; line-height: 1.55; font-size: .9rem; }
  .empty { text-align: center; padding: 44px 20px; }
  .empty button { margin-top: 10px; color: var(--brand); }
  @media (max-width: 580px) {
    li { padding: 16px; gap: 11px; }
    [aria-pressed] { padding: 8px 10px; font-size: .8rem; }
    .filters { margin-bottom: 16px; }
    [role=group] { justify-content: center; }
    .catalog { gap: 12px; }
  }
</style>
