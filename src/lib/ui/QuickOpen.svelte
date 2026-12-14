<script lang="ts">
  import { tick } from "svelte";
  import { href } from "../router.svelte";
  import type { AppView } from "../tiffin/core";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import AppIcon from "./AppIcon.svelte";

  let { apps }: { apps: AppView[] } = $props();
  let open = $state(false);
  let input: HTMLInputElement;
  let query = $state("");
  let index = $state(0);
  const pages = [
    { title: "Apps", icon: "grid", path: "" },
    { title: "Get apps", icon: "bag", path: "get" },
    { title: "Dabao settings", icon: "board", path: "dabao" },
    { title: "Encrypt a file", icon: "lock", path: "encrypt" },
  ];
  const matches = $derived([
    ...apps.map(app => ({ title: app.title, path: `app/${app.key}`, app })),
    ...pages,
  ].filter(item => item.title.toLowerCase().includes(query.trim().toLowerCase())));

  export async function show() {
    if (document.querySelector("dialog[open]")) return;
    query = "";
    index = 0;
    open = true;
    await tick();
    input?.focus();
  }

  function shortcut(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      void show();
    }
  }

  function go(path: string) {
    open = false;
    location.hash = href(path);
  }

  function select(e: KeyboardEvent) {
    if (e.isComposing || !matches.length) return;
    if (e.key === "Enter" && matches[index]) go(matches[index].path);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    index = (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
    document.getElementById(`match-${index}`)?.scrollIntoView({ block: "nearest" });
  }
</script>

<svelte:window onkeydown={shortcut} />
<Dialog title="Quick open" bind:open>
  <input bind:this={input} bind:value={query} role="combobox" aria-expanded="true" aria-controls="matches"
    aria-activedescendant={matches[index] ? `match-${index}` : undefined}
    aria-label="Find an app or page" placeholder="Find an app or page…" autocomplete="off"
    oninput={() => index = 0} onkeydown={select} />
  <div id="matches" role="listbox" aria-label="Apps and pages">
    {#each matches as item, i (item.path)}
      <button role="option" aria-selected={i === index} tabindex="-1" id="match-{i}" onclick={() => go(item.path)}>
        {#if "app" in item}
          <AppIcon appId={item.app.appId} devKey={item.app.devKey} title={item.title} icon={item.app.host?.icon} color={item.app.host?.color} size={26} />
        {:else}
          <span><Icon name={item.icon} size={19} /></span>
        {/if}
        {item.title}
      </button>
    {/each}
  </div>
  {#if !matches.length}<p class="muted" role="status">No matching apps or pages.</p>{/if}
</Dialog>

<style>
  input { width: 100%; padding: 12px; font: inherit; border: 1px solid var(--line); border-radius: var(--r); color: var(--ink); background: var(--bg); }
  #matches { display: grid; margin-top: 12px; overflow-y: auto; max-height: 46dvh; }
  button { display: flex; align-items: center; gap: 12px; border: 0; background: none; padding: 10px; text-align: left; font: inherit; font-weight: 550; color: var(--ink); cursor: pointer; border-radius: var(--r-sm); overflow-wrap: anywhere; }
  span { width: 26px; display: grid; place-items: center; }
  button:hover { background: var(--surface-2); }
  [aria-selected=true] { background: var(--brand-soft); color: var(--brand); }
</style>
