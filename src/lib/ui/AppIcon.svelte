<script lang="ts">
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
      {#if art.name === "fido"}
        <path d="M32 10Q41 16 51 17V32Q51 49 32 57Q13 49 13 32V17Q23 16 32 10" fill="#aedbd0"/>
        <path d="M32 8Q41 14 51 15V30Q51 47 32 55Q13 47 13 30V15Q23 14 32 8" fill="#f3fff9"/>
        <path d="M32 13L46 19V30Q46 42 32 49Z" fill="#d2ede6"/>
        <path d="M24 30l6 6 11-12" stroke="#097962" stroke-width="4.5"/>
      {:else if art.name === "ssh"}
        <rect x="7" y="12" width="50" height="41" rx="7" fill="#0c1419" stroke="#94a1a7" stroke-width="1.7"/>
        <path d="M8 21h48" stroke="#5b686f"/>
        {#each ["#fa745b","#ffca59","#59d1a2"] as color,i}
          <circle cx={14+5*i} cy="17" r="1.55" fill={color}/>
        {/each}
        <path d="M17 29l8 7-8 7" stroke="white" stroke-width="4"/>
        <path d="M32 43h12" stroke="#73efb7" stroke-width="4"/>
      {:else if art.name === "totp"}
        <circle cx="32" cy="33" r="23" fill="#a93809"/>
        <circle cx="32" cy="31" r="22.5" fill="#fff9ee" stroke="#ffcca7" stroke-width="2"/>
        {#each Array(12) as _,i}
          <path d="M32 12v3" transform={`rotate(${i*30} 32 31)`} stroke="#a49b8e" stroke-width="1.6"/>
        {/each}
        <path d="M24 24l8 7 11-10" stroke="#183432" stroke-width="3.7"/>
        <path d="M32 31v14" stroke="#fc5622" stroke-width="2"/>
        <circle cx="32" cy="31" r="3" fill="#e24f1a"/>
      {:else if art.name === "passwords"}
        <rect x="10" y="10" width="44" height="45" rx="9" stroke="#143f79" stroke-width="2" fill="#afc7dc"/>
        <rect x="11" y="10" width="42" height="41" rx="8" fill="#f2f8ff"/>
        <circle cx="32" cy="31" r="15" fill="#224769" stroke="#acc3d6" stroke-width="2"/>
        {#each Array(12) as _,i}
          <path d="M32 19v2" transform={`rotate(${30*i} 32 31)`} stroke="#dae7f6" stroke-width="1.4"/>
        {/each}
        <circle cx="32" cy="31" r="8" fill="#bed5e8"/>
        <path d="M32 31l4-5" stroke="#142f46" stroke-width="3"/>
        <path d="M11 19v6m0 12v6" stroke="#8ba9c9" stroke-width="4"/>
      {:else if art.name === "age"}
        <path d="M30 33a13 13 0 1 1 7 6L23 53h-11v-9h6v-6h7z" fill="#d49831" transform="translate(0 3)"/>
        <path d="M30 33a13 13 0 1 1 7 6L23 53h-11v-9h6v-6h7z" fill="#ffe299" stroke="#fff1ba" stroke-width="2"/>
        <circle cx="44" cy="22" r="5" fill="#7647a1"/>
        <path d="M18 49l14-14" stroke="#e8aa3f" stroke-width="2"/>
      {:else if art.name === "eth" || art.name === "ethpq"}
        <path d="M32 6L15 33l17 10 17-10Z" fill="#fff"/>
        <path d="M32 6v37l17-10z" fill="#bcd1ff"/>
        <path d="M15 33l17-8 17 8-17 10z" fill="#2b4eaf" opacity=".45"/>
        <path d="M15 36l17 21 17-21-17 10z" fill="#fff"/>
        <path d="M32 46v11l17-21z" fill="#aac6ff"/>
        {#if art.name === "ethpq"}<path d="M48 9v12m-6-6h12" stroke="#ffcd69" stroke-width="4"/>{/if}
      {:else if art.name === "nostr"}
        <path d="M17 12a22 22 0 0 0 0 34m30-34a22 22 0 0 1 0 34" stroke="#ebbeff" stroke-width="4"/>
        <path d="M23 19a13 13 0 0 0 0 20m18-20a13 13 0 0 1 0 20M24 53l8-24 8 24m-13-7h10" stroke="white" stroke-width="4"/>
        <circle cx="32" cy="29" r="6" fill="#ffe383"/>
      {:else if art.name === "dice"}
        <g transform="rotate(-14 32 32)">
          <rect x="12" y="14" width="40" height="40" rx="9" fill="#ecbba3"/>
          <rect x="12" y="10" width="40" height="40" rx="9" fill="#fff9ea"/>
          {#each [[21,19],[43,19],[32,30],[21,41],[43,41]] as [cx,cy]}<circle {cx} {cy} r="3.7" fill="#c33d2c"/>{/each}
        </g>
      {:else if art.name === "openpgp" || art.name === "piv"}
        <rect x="8" y="17" width="48" height="34" rx="5" fill={art.name === "piv" ? "#27313d" : "#0a4d60"}/>
        <rect x="8" y="14" width="48" height="34" rx="5" fill={art.name === "piv" ? "#f4f7fa" : "#effbff"}/>
        <rect x="14" y="21" width="12" height="10" rx="2" fill="#f2c14e"/>
        <path d="M14 26h12M20 21v10" stroke="#b8891f" stroke-width="1.2"/>
        {#if art.name === "piv"}
          <circle cx="42" cy="25" r="5" fill="#475569"/>
          <path d="M34 41q8-13 16 0z" fill="#475569"/>
          <path d="M14 39h12" stroke="#a6b3c2" stroke-width="2.5"/>
        {:else}
          <path d="M38 29v-3a4 4 0 0 1 8 0v3" stroke="#0e7490" stroke-width="2.5"/>
          <rect x="35" y="29" width="14" height="11" rx="2" fill="#0e7490"/>
          <path d="M14 39h12" stroke="#9cc7d4" stroke-width="2.5"/>
        {/if}
      {:else if art.name === "typer"}
        <rect x="7" y="21" width="50" height="28" rx="6" fill="#7a3606"/>
        <rect x="7" y="18" width="50" height="28" rx="6" fill="#fff8f0"/>
        <path d="M13 26h38M13 32.5h38" stroke="#d6a77d" stroke-width="4" stroke-linecap="butt" stroke-dasharray="4 2.4"/>
        <path d="M21 39.5h22" stroke="#b45309" stroke-width="4"/>
      {:else if art.name === "mouse"}
        <rect x="19" y="12" width="26" height="44" rx="13" fill="#7a0f3a"/>
        <rect x="19" y="9" width="26" height="44" rx="13" fill="#fff5f8"/>
        <path d="M19.5 25h25M32 9.5v15.5" stroke="#efc3d4" stroke-width="2"/>
        <rect x="30" y="14" width="4" height="7" rx="2" fill="#be185d"/>
      {:else if art.name === "media"}
        <circle cx="32" cy="35" r="21" fill="#3b1286"/>
        <circle cx="32" cy="32" r="21" fill="#f7f2ff"/>
        <path d="M27 22.5l13 9.5-13 9.5z" fill="#6d28d9" stroke="#6d28d9" stroke-width="4"/>
      {:else if art.name === "blackjack"}
        <g transform="rotate(-15 25 32)">
          <rect x="10" y="11" width="28" height="39" rx="4" fill="#fff4e3"/>
          <path d="M19 18l5 8-5 8-5-8z" fill="#dc3f22"/>
        </g>
        <g transform="rotate(13 39 34)">
          <rect x="24" y="13" width="29" height="41" rx="4" fill="white" stroke="#c4d2cd"/>
          <path d="M38 23c-3 5-9 7-9 12a5 5 0 0 0 8 4l-3 5h9l-3-5a5 5 0 0 0 8-4c0-5-6-7-10-12" fill="#213531"/>
        </g>
      {:else}
        <path d="M10 15h44v30H33L20 54v-9H10z" fill="white" stroke="white" stroke-width="4"/>
        <path d="M24 25v3m16-3v3m-14 7q6 6 12 0" stroke="#754c17" stroke-width="3.5"/>
      {/if}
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
