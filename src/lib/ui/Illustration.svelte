<script lang="ts">
  // Small illustrations for destinations, settings and outcomes. Icon handles inline controls.
  import sheet from "./illustrations.svg?url&no-inline";

  let { name, size = 32 }: { name: string; size?: number } = $props();
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <use href={sheet + "#" + name} />
</svg>

<style>
  svg {
    display: block;
    flex: none;
    --metal: light-dark(#104d46, #65cbb7);
  }
</style>
