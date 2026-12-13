<script lang="ts">
  import AppIcon from "../../src/lib/ui/AppIcon.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import { TIFFIN_DEVELOPER } from "../../src/lib/tiffin/official";

  const layers = [
    { id: "fido", name: "Security key", detail: "Passkeys", text: "The security key app can use its own passkeys. Another app can’t read them, even if it copies the same app name.", color: "#117769" },
    { id: "totp", name: "Authenticator", detail: "Two-factor codes", text: "Account secrets live in the Authenticator’s own storage. Other apps can’t look inside its memory or generate its codes.", color: "#ce481c" },
    { id: "ssh", name: "SSH key", detail: "SSH signatures", text: "The key service signs for the SSH app. The private key stays in that service, even when the app is running.", color: "#244a46" },
  ];
  let active = $state(0);
  let hovered = $state(-1);

  function hover(event: PointerEvent, index: number) {
    if (event.pointerType !== "touch") hovered = index;
  }
</script>

<div class="isolation wrap">
  <div class="tins">
    <svg class="materials" aria-hidden="true" width="0" height="0">
      <defs>
        <linearGradient id="enamel">
          <stop stop-color="#021511" stop-opacity=".46"/>
          <stop offset=".09" stop-color="#fff" stop-opacity=".04"/>
          <stop offset=".17" stop-color="#fff" stop-opacity=".16"/>
          <stop offset=".36" stop-color="#fff" stop-opacity=".03"/>
          <stop offset=".65" stop-color="#001614" stop-opacity=".03"/>
          <stop offset=".94" stop-color="#001614" stop-opacity=".38"/>
          <stop offset="1" stop-color="#001614" stop-opacity=".53"/>
        </linearGradient>
        <linearGradient id="steel">
          <stop stop-color="#5a726e"/><stop offset=".08" stop-color="#bdcdc5"/>
          <stop offset=".16" stop-color="#f8fff8"/><stop offset=".32" stop-color="#92a9a4"/>
          <stop offset=".62" stop-color="#e0eae5"/><stop offset=".83" stop-color="#849c96"/>
          <stop offset=".96" stop-color="#546a68"/><stop offset="1" stop-color="#9daea7"/>
        </linearGradient>
        <linearGradient id="lid" x1="0" y1="0" x2=".6" y2="1">
          <stop stop-color="#3eac95"/><stop offset="1" stop-color="#14826e"/>
        </linearGradient>
        <linearGradient id="inside" x2="0" y2="1">
          <stop stop-color="#0e2625" stop-opacity=".6"/><stop offset="1" stop-color="#0e2625" stop-opacity=".14"/>
        </linearGradient>
      </defs>
    </svg>
    {#each layers as layer,i}
      <button class="tray" style:z-index={layers.length-i}
        aria-label={"Show " + layer.name + " details"} aria-controls={"tin-"+layer.id}
        onpointerenter={(event) => hover(event,i)} onpointerleave={() => hovered = -1}
        onclick={() => active = i}>
        <span class="vessel" class:out={i === hovered} aria-hidden="true">
          <!-- All rims share a 160 × 25 radius with the body. The barrel
               follows the front half of each ellipse, including at the base. -->
          <svg class="shell" viewBox="0 0 340 142" fill={layer.color}>
            <path d="M10 28a160 25 0 0 0 320 0v80a160 25 0 0 1-320 0Z"/>
            <path d="M10 28a160 25 0 0 0 320 0v80a160 25 0 0 1-320 0Z" fill="url(#enamel)"/>
            <path d="M10 101a160 25 0 0 0 320 0v7a160 25 0 0 1-320 0Z" fill="url(#steel)"/>
            <path d="M10 99a160 25 0 0 0 320 0" fill="none" stroke="#001615" stroke-opacity=".22" stroke-width="3"/>
            <path d="M10 28a160 25 0 0 0 320 0v12a160 25 0 0 1-320 0Z" fill="#001815" opacity=".23"/>
            <path d="M8 28a162 25 0 0 0 324 0v7a162 25 0 0 1-324 0Z" fill="url(#steel)"/>
            <ellipse cx="170" cy="28" rx="162" ry="25" fill="#cedcd7" stroke="#f7fcf6" stroke-width="1.5"/>
            {#if i === 0}
              <ellipse cx="170" cy="27" rx="154" ry="22" fill="url(#lid)"/>
              <ellipse cx="170" cy="27" rx="136" ry="17" fill="none" stroke="#0a534a" stroke-opacity=".45" stroke-width="2"/>
              <path d="M34 28a136 17 0 0 0 272 0" stroke="#effffb" stroke-opacity=".32" fill="none"/>
              <ellipse cx="181" cy="31" rx="73" ry="6" fill="#08362f" opacity=".27"/>
              {#each [114,226] as x}
                <ellipse cx={x} cy="27" rx="18" ry="5" fill="#124b40"/>
                <ellipse cx={x} cy="25" rx="18" ry="5" fill="url(#steel)"/>
              {/each}
              <path d="M114 24V-6Q114-24 132-24H208Q226-24 226-6V24" fill="none" stroke="#142f2d" stroke-width="15"/>
              <path d="M109 19V-7Q109-29 132-29H208Q229-29 229-7V19" fill="none" stroke="#54716c" stroke-width="3"/>
              {#each [114,226] as x}
                <rect x={x-11} y="14" width="22" height="12" rx="3" fill="url(#steel)"/>
                <circle cx={x} cy="20" r="2.7" fill="#465f58"/>
              {/each}
            {:else}
              <ellipse cx="170" cy="28" rx="153" ry="21"/>
              <ellipse cx="170" cy="28" rx="153" ry="21" fill="url(#inside)"/>
            {/if}
            <defs>
              <path id={"curve-"+layer.id} d="M10 76a160 25 0 0 0 320 0"/>
            </defs>
            <text fill="white" text-anchor="middle" font-size="17" font-weight="600">
              <textPath href={"#curve-"+layer.id} startOffset="53%">{layer.detail}</textPath>
            </text>
          </svg>
          <span class="emblem">
            <AppIcon appId={"io.github.0xakuti.tiffin."+layer.id} devKey={TIFFIN_DEVELOPER} title={layer.name} size={44} />
          </span>
          <span class="lock"><Icon name="lock" size={16}/></span>
        </span>
      </button>
    {/each}
  </div>
  <div class="text">
    <h2>Every app in its own tin.</h2>
    <p class="muted">Like the compartments of a tiffin, apps share one board while keeping their memory, data and keys separate.</p>
    {#each layers as layer,i}
      <button onpointerenter={(event) => hover(event,i)} onpointerleave={() => hovered = -1}
        onclick={() => active = active === i ? -1 : i} aria-expanded={active === i} aria-controls={"tin-"+layer.id}>
        <span class="caption">0{i+1}</span> {layer.name} <Icon name={active === i ? "chevron-down" : "next"} />
      </button>
      <p hidden={active !== i} id={"tin-"+layer.id} class="muted description">{layer.text}</p>
    {/each}
  </div>
</div>

<style>
  .isolation { display: grid; grid-template-columns: 1fr 1fr; gap: 8%; align-items: center; }
  h2 { font-size: clamp(34px, 3.6vw, 52px); letter-spacing: -.055em; line-height: 1.06; margin: 0 0 16px; }
  h2 + p { font-size: 17px; line-height: 1.6; margin-bottom: 28px; }
  .text button {
    display: flex; align-items: center; gap: 18px; text-align: left;
    background: none; border: 0; border-top: 1px solid var(--line-strong); color: inherit;
    width: 100%; padding: 16px 0; font: 600 18px var(--font); cursor: pointer;
  }
  .text button :global(svg) { margin-left: auto; }
  .text button:hover,.text button[aria-expanded=true] .caption { color: var(--signal-ink); }
  .description { padding: 0 15px 20px 34px; font-size: 16px; }
  .tins { position: relative; width: min(81%, 340px); margin: auto; container-type: inline-size; }
  .materials { position: absolute; }
  .tins::before { content: ""; display: block; padding-top: 26%; }
  .tins::after {
    content: ""; position: absolute; left: 7%; bottom: -1%; height: 7%; width: 86%;
    background: #051d1952; filter: blur(13px); border-radius: 50%; pointer-events: none;
  }
  /* Each stationary hit area covers one 80-unit tier. The other 52 units
     above the face form the lid, tucked under the preceding tin. */
  .tray {
    display: block; position: relative; width: 100%; aspect-ratio: 340/80;
    border: 0; padding: 0; background: none; color: white; font: inherit; cursor: pointer;
  }
  .tray::after { content: ""; position: absolute; inset: 0; }
  .tray:first-of-type::after { top: -64%; }
  .tray:has(.out)::after { right: -15%; }
  .vessel {
    position: absolute; top: -65%; left: 0; width: 100%; pointer-events: none;
    filter: drop-shadow(0 3px 2px #02141350);
    transition: transform .32s var(--ease);
  }
  .out { transform: translateX(15%); }
  .shell { display: block; width: 100%; overflow: visible; }
  .emblem, .lock { position: absolute; top: 62%; display: grid; }
  .emblem { left: 19%; transform: translate(-50%, -50%) rotate(7deg); }
  .emblem :global(.tin) { width: 12cqw; height: 12cqw; }
  .lock { left: 83%; transform: translate(-50%, -50%) rotate(-7deg); }
  .lock :global(svg) { width: 5cqw; height: 5cqw; }
  @media(max-width: 820px) {
    .isolation { grid-template-columns: 1fr; gap: 32px; }
    .tins { order: 2; max-width: 300px; }
  }
</style>
