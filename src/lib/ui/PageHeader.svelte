<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let {
    title,
    subtitle = "",
    back = "",
    accent,
    lead,
    actions,
    below,
  }: { title: string; accent?: string; subtitle?: string; back?: string; lead?: Snippet; actions?: Snippet; below?: Snippet } = $props();
</script>

<header class="ph" class:app={!!accent} style:--paint={accent}>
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
    padding: 22px 18px 22px 24px;
    background: linear-gradient(110deg, color-mix(in srgb, var(--paint) 13%, var(--surface)), var(--surface) 72%);
    border: 1px solid color-mix(in srgb, var(--paint) 18%, var(--line));
    border-radius: var(--r-lg);
  }
  .app h1 { white-space: normal; overflow-wrap: anywhere; }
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
  @media (max-width: 660px) {
    .app { display: grid; grid-template-columns: auto 1fr auto; padding: 12px 14px; gap: 8px; }
    .app .titles { grid-row: 2; grid-column: 1 / -1; }
    .app .actions { grid-column: 3; gap: 4px; }
    .app .back { margin-left: -6px; }
  }
  @media (min-width: 960px) {
    .back {
      display: none;
    }
  }
</style>
