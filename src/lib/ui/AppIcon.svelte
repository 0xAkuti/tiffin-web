<script lang="ts" module>
  // Tiffin's own apps get a picture; any other app its initial on a hue from its developer and id.
  const KNOWN: Record<string, [string, number]> = {
    "io.github.0xakuti.tiffin.age": ["key", 295],
    "io.github.0xakuti.tiffin.fido": ["shield", 160],
    "io.github.0xakuti.tiffin.totp": ["clock", 45],
    "io.github.0xakuti.tiffin.ssh": ["terminal", 250],
    "io.github.0xakuti.tiffin.eth": ["diamond", 275],
    "io.github.0xakuti.tiffin.nostr": ["broadcast", 330],
    "io.github.0xakuti.tiffin.hello": ["wave", 0],
    "io.github.0xakuti.tiffin.passwords": ["password", 215],
    "io.github.0xakuti.tiffin.dice": ["dice", 20],
    "io.github.0xakuti.tiffin.blackjack": ["spade", 150],
  };

  function hue(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0) % 360;
  }
</script>

<script lang="ts">
  import Icon from "./Icon.svelte";
  import { isTiffinKey } from "../tiffin/official";

  // devKey: the developer's key, whole or its start; only Tiffin's own key gets a picture
  let { appId, devKey, title, size = 48 }: { appId: string; devKey: string; title: string; size?: number } = $props();
  const known = $derived(isTiffinKey(devKey) ? KNOWN[appId] : undefined);
  const h = $derived(known?.[1] ?? hue(devKey.toLowerCase().slice(0, 16) + appId));
</script>

<span class="tin" style="--h:{h}; --s:{size}px" aria-hidden="true">
  {#if known}
    <Icon name={known[0]} size={Math.round(size * 0.48)} stroke={size < 32 ? 2 : 1.9} />
  {:else}
    <span class="ch">{(title || "?").slice(0, 1).toUpperCase()}</span>
  {/if}
</span>

<style>
  /* a tin: a squircle in the app's hue, lit from above */
  .tin {
    position: relative;
    flex: none;
    width: var(--s);
    height: var(--s);
    border-radius: calc(var(--s) * 0.29);
    display: inline-grid;
    place-items: center;
    color: white;
    background: linear-gradient(180deg, oklch(0.7 0.14 var(--h)), oklch(0.56 0.15 var(--h)));
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.3),
      inset 0 -1px 0 oklch(0 0 0 / 0.15),
      0 1px 2px oklch(0.2 0.05 var(--h) / 0.25);
  }
  .ch {
    font-weight: 650;
    font-size: calc(var(--s) * 0.44);
    line-height: 1;
  }
</style>
