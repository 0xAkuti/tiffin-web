<script lang="ts">
  import sheet from "./app-icons.svg?url&no-inline";
  import { appArt } from "./appArt";
  import { shownColor, shownIcon } from "../tiffin/icon";

  // `icon` and `color`: the developer's own (host.json, or an index entry), for apps without
  // Tiffin's drawings; shown only if they keep to the icon rules (tiffin/icon.ts)
  let { appId, devKey, title, size = 48, icon = null, color = null }:
    { appId: string; devKey: string; title: string; size?: number; icon?: string | null; color?: string | null } = $props();
  const art = $derived(appArt(appId, devKey));
  const own = $derived(art ? null : shownIcon(icon));
  const ownSrc = $derived(own ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(own)}` : null);
  function fallback(s: string) {
    let n = 0;
    for (const c of s) n = (n * 31 + c.charCodeAt(0)) >>> 0;
    return `oklch(0.52 0.13 ${n % 360})`;
  }
</script>

<span class="tin" style:--paint={art?.color ?? shownColor(color) ?? fallback(devKey.toLowerCase().slice(0, 16) + appId)} style:--s={size+"px"} aria-hidden="true">
  {#if art}
    <svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <use href={sheet + "#" + art.name} />
    </svg>
  {:else if ownSrc}
    <img src={ownSrc} alt="" />
  {:else}
    {(title || "?").slice(0, 1).toUpperCase()}
  {/if}
</span>

<style>
  .tin {
    flex: none;
    width: var(--s);
    height: var(--s);
    border-radius: 26%;
    display: inline-grid;
    place-items: center;
    font: 680 calc(var(--s) * .46) var(--font);
    color: white;
    background:
      radial-gradient(ellipse at 38% -20%, #ffffff60, transparent 70%),
      linear-gradient(175deg, var(--paint) 44%, color-mix(in srgb, var(--paint), #101b20 24%));
    box-shadow: inset 0 1px 1px #ffffff90, inset 0 -2px 2px #10171630,
      0 1px 2px #17212130, 0 calc(var(--s)*.06) calc(var(--s)*.12) #17212115;
  }
  svg, img {
    display: block;
    width: 100%;
    filter: drop-shadow(0 1.5px 1.5px #14262755);
  }
</style>
