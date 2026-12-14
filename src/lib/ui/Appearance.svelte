<script lang="ts">
  import { onMount } from "svelte";
  import Sun from "@lucide/svelte/icons/sun";
  import Moon from "@lucide/svelte/icons/moon";
  import Monitor from "@lucide/svelte/icons/monitor";

  let { expanded = false }: { expanded?: boolean } = $props();
  let mode = $state("system");
  onMount(() => {
    const sync = () => mode = document.documentElement.dataset.appearance ?? "system";
    sync();
    window.addEventListener("appearancechange", sync);
    return () => window.removeEventListener("appearancechange", sync);
  });
</script>

<label class:expanded title={"Appearance · " + mode}>
  {#if mode === "light"}<Sun size={18} />{:else if mode === "dark"}<Moon size={18} />{:else}<Monitor size={18} />{/if}
  {#if expanded}<span>Appearance</span>{/if}
  <select data-appearance aria-label="Appearance" value={mode}>
    <option value="system">System</option>
    <option value="light">Light</option>
    <option value="dark">Dark</option>
  </select>
</label>

<style>
  label {
    position: relative; display: flex; align-items: center; justify-content: center;
    width: 40px; height: 40px; flex: none; color: var(--ink-2); border-radius: var(--r-sm);
  }
  label:hover { background: var(--surface-2); color: var(--ink); }
  label:focus-within { outline: 2px solid var(--brand); outline-offset: 1px; }
  select { cursor: pointer; color: var(--ink); font: inherit; }
  label:not(.expanded) select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
  .expanded { width: 100%; padding: 0 10px; gap: 10px; font-weight: 500; justify-content: start; }
  .expanded select {
    margin-left: auto; padding: 0; border: 0; width: auto; outline: none;
    color: var(--ink-3); font-size: .84rem; background: transparent;
  }
  option { background: var(--surface); color: var(--ink); }
</style>
