<script lang="ts"></script>

<!-- A Dabao, drawn: the board, its chip, the USB-C plug and the two touch pads -->
<svg viewBox="0 0 320 260" class="board" role="img" aria-label="A Dabao board with touch pads PB1 and PC1">
  <defs>
    <linearGradient id="pcb" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1f2a27" />
      <stop offset="1" stop-color="#0f1614" />
    </linearGradient>
  </defs>
  <g class="float">
    <rect x="128" y="8" width="64" height="30" rx="8" fill="#a7aaa8" />
    <rect x="140" y="16" width="40" height="12" rx="5" fill="#5c605e" />
    <rect x="40" y="34" width="240" height="196" rx="26" fill="url(#pcb)" />
    <rect x="40" y="34" width="240" height="196" rx="26" fill="none" stroke="#3b4a45" stroke-width="2" />
    <g stroke="#2f5c50" stroke-width="2" fill="none" opacity="0.9">
      <path d="M160 92V62M118 120H78M202 120h40M136 150l-22 26M184 150l22 26" />
    </g>
    <rect x="124" y="88" width="72" height="64" rx="8" fill="#252525" stroke="#454545" />
    <text x="160" y="124" text-anchor="middle" class="chip">BAO</text>
    <g class="pads">
      <circle cx="104" cy="190" r="22" class="pb1" />
      <circle cx="216" cy="190" r="22" class="pc1" />
      <text x="104" y="195" text-anchor="middle">PB1</text>
      <text x="216" y="195" text-anchor="middle">PC1</text>
    </g>
    <circle cx="64" cy="58" r="5" fill="#0f1614" stroke="#5c6b66" />
    <circle cx="256" cy="58" r="5" fill="#0f1614" stroke="#5c6b66" />
  </g>
</svg>

<style>
  .board {
    width: min(360px, 80vw);
    height: auto;
    filter: drop-shadow(0 20px 30px rgb(20 30 25 / 25%));
  }
  .float {
    animation: float 6s ease-in-out infinite;
  }
  .chip {
    fill: #9a9a9a;
    font: 700 14px var(--mono);
    letter-spacing: 0.15em;
  }
  .pads text {
    fill: #1c1206;
    font: 800 11px var(--font);
    letter-spacing: 0.04em;
  }
  .pb1 {
    fill: var(--accent);
    animation: glow 2.4s ease-in-out infinite;
  }
  .pc1 {
    fill: #c9b79a;
  }
  @keyframes float {
    50% {
      transform: translateY(-6px);
    }
  }
  @keyframes glow {
    50% {
      fill: color-mix(in oklab, var(--accent), #fff 35%);
    }
  }
</style>
