<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let {
    title,
    subtitle = "",
    back = "",
    lead,
    actions,
    below,
  }: { title: string; subtitle?: string; back?: string; lead?: Snippet; actions?: Snippet; below?: Snippet } = $props();
</script>

<header class="ph">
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
  .titles {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  h1 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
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
  @media (min-width: 960px) {
    .back {
      display: none;
    }
  }
</style>
