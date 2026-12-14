<script lang="ts">
  import { sha256 } from "@noble/hashes/sha2.js";

  let { address, size = 38 }: { address: string; size?: number } = $props();

  // A local visual cue for comparing accounts. Case variants share a pattern.
  const hash = $derived(sha256(new TextEncoder().encode(address.toLowerCase())));
  const hue = $derived(hash[0] * 360 / 256);
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 42 42">
  <rect width="42" height="42" rx="13" fill={'hsl('+hue+' 65% 91%)'} />
  <g fill={'hsl('+hue+' 60% 36%)'}>
    {#each Array(25) as _, i}
      {@const x = i % 5}
      {@const y = Math.floor(i / 5)}
      {#if hash[1 + 3*y + Math.min(x,4-x)] >= 128}
        <rect x={6+x*6} y={6+y*6} width="6" height="6" rx="1" />
      {/if}
    {/each}
  </g>
</svg>

<style>
  svg { flex: none; }
</style>
