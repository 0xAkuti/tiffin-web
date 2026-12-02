<script lang="ts" module>
  export interface MenuItem {
    label: string;
    icon?: string;
    danger?: boolean;
    disabled?: boolean;
    onselect: () => void;
  }
  let n = 0;
</script>

<script lang="ts">
  // A small menu on the popover API: light dismiss and Escape come from the browser.
  import Icon from "./Icon.svelte";

  let { items, label = "More", icon = "more" }: { items: MenuItem[]; label?: string; icon?: string } = $props();

  const id = `menu-${++n}`;
  let pop: HTMLDivElement | undefined = $state();
  let btn: HTMLButtonElement | undefined = $state();

  function place() {
    if (!pop || !btn) return;
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.top = `${Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)}px`;
    pop.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
  }

  function pick(it: MenuItem) {
    pop?.hidePopover();
    it.onselect();
  }
</script>

<button bind:this={btn} class="btn icon" popovertarget={id} aria-label={label} title={label}>
  <Icon name={icon} />
</button>
<div bind:this={pop} {id} popover="auto" class="menu" role="menu" ontoggle={(e) => e.newState === "open" && place()}>
  {#each items as it (it.label)}
    <button role="menuitem" class:danger={it.danger} disabled={it.disabled} onclick={() => pick(it)}>
      {#if it.icon}<Icon name={it.icon} size={16} />{/if}
      {it.label}
    </button>
  {/each}
</div>

<style>
  .menu {
    position: fixed;
    inset: auto;
    margin: 0;
    min-width: 200px;
    padding: 5px;
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
  }
  .menu:popover-open {
    display: flex;
    flex-direction: column;
    animation: drop 0.14s var(--ease);
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover:not(:disabled) {
    background: var(--surface-2);
  }
  .menu button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .menu button :global(svg) {
    color: var(--ink-3);
  }
  .menu .danger,
  .menu .danger :global(svg) {
    color: var(--danger);
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
</style>
