<script lang="ts">
  import sheet from "./illustrations.svg?url&no-inline";

  // A standalone status, or just the animation beside an existing label.
  let { kind = "stack", label, inline = false, size = inline ? 24 : 56 }: {
    kind?: "stack" | "connect" | "scan" | "data";
    label?: string;
    inline?: boolean;
    size?: number;
  } = $props();
</script>

{#snippet artwork()}
  <svg aria-hidden="true" fill="none" class:compact={size <= 32}
    viewBox={kind === "connect" ? "0 0 112 64" : "0 0 64 64"}
    width={kind === "connect" ? size * 1.75 : size} height={size}>
    {#if kind === "connect"}
      <use href={sheet + "#laptop"} transform="translate(-1 10) scale(.93)" stroke-linecap="round" />
      <use href={sheet + "#board"} transform="translate(68 10) scale(.94)" stroke-linecap="round" />
      <path d="M44 31H66" stroke="#24b79a" stroke-dasharray=".1 5.4" stroke-linecap="round" stroke-width="3"/>
      <circle class="signal" cx="44" cy="31" r="3.6" fill="#ff672b"/>
    {:else if kind === "scan"}
      <path class="frame" d="M6 17V11Q6 6 11 6H17M47 6H53Q58 6 58 11V17M58 47V53Q58 58 53 58H47M17 58H11Q6 58 6 53V47" stroke-width="3.5" stroke-linecap="round"/>
      <use href={sheet + "#package"} x="8" y="9" />
      <g class="beam" stroke-linecap="round">
        <path d="M8 32H56" stroke="#00574e" opacity=".16" stroke-width="8"/>
        <path d="M6 32H58" stroke="#24b79a" stroke-width="5"/>
        <path d="M6 31H58" stroke="#d4fff1" stroke-width="1.8"/>
      </g>
    {:else if kind === "data"}
      <path fill="#104d46" d="M7 39H57V48Q57 52 53 53L35 58Q32 59 29 58L11 53Q7 52 7 48Z"/>
      <path fill="#ff672b" d="M7 38H57V45L35 51Q32 52 29 51L7 45Z"/>
      <path fill="#008470" d="M7 34H57V40L35 46Q32 47 29 46L7 40Z"/>
      <path fill="#003e3b" opacity=".28" d="M32 34H57V48Q57 52 53 53L35 58L32 58.5Z"/>
      <path fill="#24b79a" d="M7 34Q7 33 11 32L29 27Q32 26 35 27L53 32Q61 34 53 36L35 41Q32 42 29 41L11 36Q7 35 7 34Z"/>
      <path fill="#07584f" d="M14 34L32 29 50 34 32 39Z"/>
      <g class="tile">
        <rect x="13" y="20" width="10" height="11" rx="3" fill="#07584f"/>
        <rect x="13" y="18" width="10" height="10" rx="3" fill="#24b79a"/>
      </g>
      <g class="tile middle">
        <rect x="27" y="22" width="10" height="11" rx="3" fill="#bf4619"/>
        <rect x="27" y="20" width="10" height="10" rx="3" fill="#ff8a39"/>
      </g>
      <g class="tile last">
        <rect x="41" y="20" width="10" height="11" rx="3" fill="#07584f"/>
        <rect x="41" y="18" width="10" height="10" rx="3" fill="#24b79a"/>
      </g>
    {:else}
      <ellipse class="shadow" cx="32" cy="60" rx="19" ry="2.5" fill="#042d28" opacity=".14"/>
      <g class="bottom">
        <path class="base" d="M7 46h50v4q0 4-4 5l-18 4.5q-3 .8-6 0L11 55q-4-1-4-5Z"/>
        <path fill="#003e3b" opacity=".36" d="M32 46h25v4q0 4-4 5l-18 4.5-3 .4Z"/>
        <path fill="#278c7d" d="M7 46q0-1.6 4-2.6L29 39q3-.8 6 0l18 4.4q4 1 4 2.6v.8l-22 5.6q-3 .8-6 0L7 46.8Z"/>
      </g>
      <g class="tray">
        <path fill="#ff672b" d="M7 35h50v8l-22 5.6q-3 .8-6 0L7 43Z"/>
        <path fill="#bc441a" d="M32 35h25v8l-22 5.6-3 .4Z"/>
        <path fill="#ffb356" d="M7 35q0-1.6 4-2.6L29 28q3-.8 6 0l18 4.4q4 1 4 2.6v.8l-22 5.6q-3 .8-6 0L7 35.8Z"/>
      </g>
      <g class="lid">
        <path fill="#077e6e" d="M7 24h50v8l-22 5.6q-3 .8-6 0L7 32Z"/>
        <path fill="#076056" d="M32 24h25v8l-22 5.6-3 .4Z"/>
        <path fill="#24b79a" d="M7 24q0-1.6 4-2.6L29 17q3-.8 6 0l18 4.4q4 1 4 2.6v.8l-22 5.6q-3 .8-6 0L7 24.8Z"/>
        <path fill="#077e6e" d="M19 21l5-1.3 5 1.3-5 1.4zm16 4 5-1.3 5 1.3-5 1.4z"/>
        <path class="handle" d="M22 21v-7q0-5.3 5.4-4l10 2.5Q42 13.7 42 18v7l-4 1v-8q0-1.3-1.6-1.7L27 14q-1-.3-1 1v6l-2 .6Z"/>
      </g>
      <path class="glint" fill="#ff9a37" d="M53 1q.8 5.2 6 6-5.2.8-6 6-.8-5.2-6-6 5.2-.8 6-6"/>
    {/if}
  </svg>
{/snippet}

{#if label}
  <span class="loading" class:inline role="status">{@render artwork()}{label}</span>
{:else}
  {@render artwork()}
{/if}

<style>
  svg { display: block; flex: none; }
  .loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 20px 0;
    color: var(--ink-2);
    font-weight: 500;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .inline {
    display: inline-flex;
    flex-direction: row;
    gap: 8px;
    padding: 0;
    vertical-align: middle;
    text-align: start;
  }

  .handle { fill: light-dark(#07584f, #76dfc6); }
  .base { fill: light-dark(#104d46, #168976); }
  .frame { stroke: light-dark(#008470, #76dfc6); }
  .compact .glint, .compact .shadow { display: none; }
  @media (prefers-reduced-motion: no-preference) {
    /* The lid lifts first. Each tray settles on the one below it. */
    .lid, .tray, .bottom, .shadow, .glint {
      animation: 1.65s cubic-bezier(.36, 0, .24, 1) infinite;
    }
    .lid { animation-name: lift }
    .tray { animation-name: follow }
    .bottom { animation-name: rock }
    .shadow, .glint { transform-box: fill-box; transform-origin: center }
    .shadow { animation-name: shade }
    .glint { animation-name: shine }
    @keyframes lift {
      0%, 88%, 100% { transform: translateY(0) }
      32% { transform: translateY(-9px) }
      48% { transform: translateY(-8px) }
      72% { transform: translateY(0) }
      79% { transform: translateY(-1.5px) }
    }
    @keyframes follow {
      0%, 10%, 65%, 80%, 100% { transform: translateY(0) }
      40% { transform: translateY(-5px) }
      72% { transform: translateY(-.8px) }
    }
    @keyframes rock {
      0%, 22%, 58%, 100% { transform: translateY(0) }
      42% { transform: translateY(-1.5px) }
    }
    @keyframes shade {
      0%, 22%, 58%, 100% { transform: scaleX(1); opacity: .14 }
      42% { transform: scaleX(.78); opacity: .07 }
    }
    @keyframes shine {
      0%, 16%, 64%, 100% { transform: scale(0) }
      38% { transform: scale(1) }
    }

    .signal { animation: signal 1.8s ease-in-out infinite }
    @keyframes signal {
      0%, 12%, 100% { transform: translateX(0); fill: #ff672b }
      46%, 60% { transform: translateX(22px); fill: #ffb846 }
      66% { fill: #24b79a }
    }

    .beam { animation: scan 1.9s ease-in-out infinite }
    @keyframes scan {
      0%, 100% { transform: translateY(-17px) }
      50% { transform: translateY(17px) }
    }

    .tile { animation: hop 1.35s cubic-bezier(.36, 0, .24, 1) infinite }
    .middle { animation-delay: .14s }
    .last { animation-delay: .28s }
    @keyframes hop {
      0%, 52%, 100% { transform: translateY(0) }
      24% { transform: translateY(-12px) }
      42% { transform: translateY(1px) }
    }
  }
</style>
