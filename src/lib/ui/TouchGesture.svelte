<script lang="ts">
  import sheet from "./illustrations.svg?url&no-inline";

  // Demonstrate the gesture. The device only reports its answer, not finger contact.
  let { hold = false }: { hold?: boolean } = $props();
</script>

<svg class:hold width="80" height="80" viewBox="-7 -9 62 62" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle class="target" cx="20.5" cy="12" r="9.5" stroke="#ff672b" stroke-width="2.8" />
  {#if hold}
    <circle class="pulse" cx="20.5" cy="12" r="14" stroke="#ff9b37" stroke-width="2.2" />
  {:else}
    <path class="tap" d="M7 12H3M11 3L8 0M20.5-2V-6M30 3L33 0M34 12H38" stroke="#ffac39" stroke-width="2.5" />
  {/if}
  <use href={sheet + "#finger"} />
</svg>

<style>
  svg { display: block; }
  .pulse, .tap { transform-origin: 20.5px 12px; }

  @media (prefers-reduced-motion: no-preference) {
    use { animation: touch 1.65s ease-in-out infinite; }
    .tap { animation: ripple 1.65s ease-out infinite; }
    .hold use { animation: press 3s ease-in-out infinite; }
    .pulse { animation: breathe 3s ease-in-out infinite; }
  }

  @keyframes touch {
    0%, 62%, 100% { transform: translateY(6px); }
    23%, 33% { transform: translateY(0); }
  }
  @keyframes ripple {
    0%, 20% { transform: scale(.65); opacity: 0; }
    26% { opacity: 1; }
    56%, 100% { transform: scale(1.15); opacity: 0; }
  }
  /* Two seconds of contact in each three-second demonstration. */
  @keyframes press {
    0%, 92%, 100% { transform: translateY(6px); }
    13.33%, 80% { transform: translateY(0); }
  }
  @keyframes breathe {
    0%, 13.33%, 46.67%, 80%, 100% { transform: scale(.85); opacity: .4; }
    30%, 63.33% { transform: scale(1.25); opacity: 1; }
  }
</style>
