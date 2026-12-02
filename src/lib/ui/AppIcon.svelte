<script lang="ts" module>
  // Tiffin's own apps get a picture; any other app gets its initial on a colour from its id.
  const KNOWN: Record<string, [string, string]> = {
    "io.github.0xakuti.tiffin.age": ["key", "#7a4fd1"],
    "io.github.0xakuti.tiffin.fido": ["shield", "#1f7a5c"],
    "io.github.0xakuti.tiffin.totp": ["clock", "#c2571f"],
    "io.github.0xakuti.tiffin.ssh": ["terminal", "#2b5fab"],
    "io.github.0xakuti.tiffin.eth": ["diamond", "#4a55b8"],
    "io.github.0xakuti.tiffin.hello": ["wave", "#b3426a"],
  };
  const HUES = ["#8a5a2b", "#2f6f8f", "#6f4ea8", "#2e7d5b", "#a8463b", "#4a5fb0", "#8d6b14", "#7a3f7a"];

  function hash(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
</script>

<script lang="ts">
  import Icon from "./Icon.svelte";

  let { appId, title, size = 48 }: { appId: string; title: string; size?: number } = $props();
  const known = $derived(KNOWN[appId]);
  const color = $derived(known?.[1] ?? HUES[hash(appId) % HUES.length]);
</script>

<div class="tin" style="--c:{color}; --s:{size}px" aria-hidden="true">
  {#if known}
    <Icon name={known[0]} size={Math.round(size * 0.5)} stroke={2} />
  {:else}
    <span>{(title || "?").slice(0, 1).toUpperCase()}</span>
  {/if}
</div>

<style>
  /* a tin: a rounded box with a lid line */
  .tin {
    position: relative;
    flex: none;
    width: var(--s);
    height: var(--s);
    border-radius: calc(var(--s) * 0.28);
    display: grid;
    place-items: center;
    color: #fff;
    background: linear-gradient(160deg, color-mix(in oklab, var(--c), #fff 18%), var(--c));
    box-shadow:
      inset 0 -2px 0 rgb(0 0 0 / 18%),
      0 1px 2px rgb(0 0 0 / 12%);
  }
  .tin::after {
    content: "";
    position: absolute;
    left: 14%;
    right: 14%;
    top: 22%;
    height: 1.5px;
    border-radius: 2px;
    background: rgb(255 255 255 / 28%);
  }
  span {
    font-weight: 700;
    font-size: calc(var(--s) * 0.44);
    line-height: 1;
  }
</style>
