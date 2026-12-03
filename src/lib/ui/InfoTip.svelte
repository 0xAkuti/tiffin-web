<script lang="ts">
  // An (i) next to a label: the detail most people don't need, on hover, focus or tap.
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let { label = "More info", children }: { label?: string; children: Snippet } = $props();

  let btn: HTMLButtonElement | undefined = $state();
  let open = $state(false);
  let pinned = $state(false);
  let pos = $state({ x: 0, y: 0, above: false });
  const id = `tip-${Math.random().toString(36).slice(2, 9)}`;
  const WIDTH = 260;

  function place() {
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const x = Math.max(8, Math.min(r.left + r.width / 2 - WIDTH / 2, innerWidth - WIDTH - 8));
    const above = r.bottom + 120 > innerHeight && r.top > 140;
    pos = { x, y: above ? r.top - 6 : r.bottom + 6, above };
  }
  function show() {
    place();
    open = true;
  }
  function hide() {
    if (!pinned) open = false;
  }
  function toggle(e: MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    pinned = !pinned;
    if (pinned) show();
    else open = false;
  }
  function close() {
    pinned = false;
    open = false;
  }
</script>

<svelte:window
  onkeydown={(e) => e.key === "Escape" && open && close()}
  onclick={() => pinned && close()}
  onscroll={() => open && close()}
/>

<button
  bind:this={btn}
  type="button"
  class="info"
  aria-label={label}
  aria-describedby={open ? id : undefined}
  aria-expanded={open}
  onmouseenter={show}
  onmouseleave={hide}
  onfocus={show}
  onblur={close}
  onclick={toggle}><Icon name="info" size={15} /></button
>
{#if open}
  <span {id} role="tooltip" class="tip" class:above={pos.above} style="left:{pos.x}px; top:{pos.y}px; width:{WIDTH}px">
    {@render children()}
  </span>
{/if}

<style>
  .info {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin: -4px 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--ink-3);
    cursor: help;
    vertical-align: middle;
  }
  .info:hover,
  .info:focus-visible,
  .info[aria-expanded="true"] {
    color: var(--ink);
    background: var(--surface-3);
  }
  .tip {
    position: fixed;
    z-index: 100;
    padding: 9px 11px;
    border-radius: 10px;
    background: var(--ink);
    color: var(--surface);
    font-size: 0.8rem;
    font-weight: 450;
    line-height: 1.45;
    text-align: left;
    white-space: normal;
    box-shadow: var(--shadow-lg);
    pointer-events: none;
  }
  .tip.above {
    transform: translateY(-100%);
  }
  .tip :global(code) {
    color: inherit;
    background: color-mix(in oklch, var(--surface) 18%, transparent);
  }
</style>
