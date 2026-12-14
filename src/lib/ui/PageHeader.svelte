<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let {
    title,
    subtitle = "",
    back = "",
    app = false,
    lead,
    actions,
    below,
  }: { title: string; app?: boolean; subtitle?: string; back?: string; lead?: Snippet; actions?: Snippet; below?: Snippet } = $props();
</script>

<header class="ph" class:app>
  {#if back}
    <a class="back" href={back} aria-label="Back"><Icon name="back" size={20} /></a>
  {/if}
  {#if lead}{@render lead()}{/if}
  <div class="titles">
    <h1>{title}</h1>
    {#if subtitle}<p class="muted">{subtitle}</p>{/if}
    {#if below}<div class="below">{@render below()}</div>{/if}
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .ph {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 24px;
    min-height: 40px;
  }
  .app {
    gap: 12px;
    padding-bottom: 20px;
    border-bottom: 1px solid var(--line);
  }
  .app h1 { white-space: normal; overflow-wrap: anywhere; font-size: 1.65rem; }
  .app .actions :global(button[popovertarget]) {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }
  .app .actions :global(button[popovertarget]:hover) { background: var(--surface-2); }
  .titles {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  h1 {
    font-size: clamp(1.55rem, 3vw, 2rem);
    letter-spacing: -.04em;
    font-weight: 650;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .below:empty { display: none; }
  .below {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 2px;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }
  .back {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-left: -6px;
    border-radius: var(--r-sm);
    color: var(--ink-2);
  }
  .back:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  @media (max-width: 959px) {
    .app {
      position: sticky;
      top: 0;
      z-index: 20;
      background: var(--surface);
      gap: 9px;
      margin: 0 calc(-1 * var(--gutter)) 18px;
      padding: calc(12px + env(safe-area-inset-top, 0px)) var(--gutter) 12px;
    }
    .app h1 { font-size: 1.25rem; }
    .app .actions { gap: 0; }
    .app :global(.tin) { width: 34px; height: 34px; }
    .app .back, .app .actions :global(.btn) { width: 40px; height: 40px; }
    .app .back { margin: 0 -4px 0 -9px; }
    .app .actions { margin-right: -6px; }
  }
  @media (min-width: 960px) {
    .back {
      display: none;
    }
  }
</style>
