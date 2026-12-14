<script lang="ts">
  import { onMount } from "svelte";
  import Sun from "@lucide/svelte/icons/sun";
  import Moon from "@lucide/svelte/icons/moon";
  import Monitor from "@lucide/svelte/icons/monitor";

  let mode = $state("system");
  onMount(() => {
    const sync = () => mode = document.documentElement.dataset.appearance ?? "system";
    sync();
    window.addEventListener("appearancechange", sync);
    return () => window.removeEventListener("appearancechange", sync);
  });
</script>

<label title={"Appearance · " + mode}>
  {#if mode === "light"}<Sun size={16} />{:else if mode === "dark"}<Moon size={16} />{:else}<Monitor size={16} />{/if}
  <select data-appearance aria-label="Appearance" value={mode}>
    <option value="system">System</option>
    <option value="light">Light</option>
    <option value="dark">Dark</option>
  </select>
</label>

<style>
  label {
    position: relative; display: flex; align-items: center; justify-content: center;
    width: 32px; height: 32px; flex: none; color: var(--ink-2); border-radius: var(--r-sm);
  }
  @media (pointer: coarse) {
    label { width: 40px; height: 40px; }
  }
  label:hover { background: var(--surface-2); color: var(--ink); }
  label:focus-within { outline: 2px solid var(--brand); outline-offset: 1px; }
  select {
    position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0;
    cursor: pointer; color: var(--ink); font: inherit;
  }
  option { background: var(--surface); color: var(--ink); }
</style>
