<script lang="ts"></script>

<!-- A Dabao: the board, its chip, the USB-C plug and the two touch pads -->
<svg viewBox="0 0 240 220" class="board" role="img" aria-label="A Dabao with touch pads PB1 and PC1">
  <defs>
    <linearGradient id="pcb" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="oklch(0.32 0.03 175)" />
      <stop offset="1" stop-color="oklch(0.2 0.02 175)" />
    </linearGradient>
    <radialGradient id="pad" cx="0.4" cy="0.35" r="0.7">
      <stop offset="0" stop-color="oklch(0.88 0.12 80)" />
      <stop offset="1" stop-color="oklch(0.74 0.15 68)" />
    </radialGradient>
  </defs>
  <rect x="96" y="6" width="48" height="26" rx="8" fill="oklch(0.78 0.005 85)" />
  <rect x="106" y="13" width="28" height="10" rx="4" fill="oklch(0.5 0.005 85)" />
  <rect x="28" y="28" width="184" height="184" rx="34" fill="url(#pcb)" />
  <rect x="28.5" y="28.5" width="183" height="183" rx="33.5" fill="none" stroke="oklch(1 0 0 / 0.12)" />
  <g stroke="oklch(0.55 0.06 175 / 0.6)" stroke-width="1.5" fill="none" stroke-linecap="round">
    <path d="M120 74V50M92 96H58M148 96h34M106 124l-18 22M134 124l18 22" />
  </g>
  <rect x="94" y="72" width="52" height="50" rx="9" fill="oklch(0.2 0.005 85)" stroke="oklch(0.36 0.005 85)" />
  <text x="120" y="101.5" text-anchor="middle" class="chip">BAO</text>
  <circle cx="80" cy="166" r="20" fill="url(#pad)" class="pb1" />
  <circle cx="160" cy="166" r="20" fill="oklch(0.82 0.03 80)" />
  <text x="80" y="170" text-anchor="middle" class="pad">PB1</text>
  <text x="160" y="170" text-anchor="middle" class="pad">PC1</text>
</svg>

<style>
  .board {
    height: auto;
    filter: drop-shadow(0 18px 28px oklch(0.25 0.03 175 / 0.25));
  }
  .chip {
    fill: oklch(0.65 0.005 85);
    font: 600 11px var(--mono);
    letter-spacing: 0.18em;
  }
  .pad {
    fill: oklch(0.25 0.04 60);
    font: 700 10px var(--font);
  }
  .pb1 {
    animation: glow 2.6s ease-in-out infinite;
    transform-origin: 80px 166px;
  }
  @keyframes glow {
    50% {
      transform: scale(1.06);
    }
  }
</style>
