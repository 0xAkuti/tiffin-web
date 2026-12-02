<script lang="ts">
  // While the Dabao waits for its owner: which pad, tap or hold, and how to refuse.
  import { session } from "../session.svelte";
</script>

{#if session.touch}
  {@const p = session.touch}
  <div class="scrim" role="alertdialog" aria-modal="true" aria-labelledby="touch-title" aria-describedby="touch-how">
    <div class="panel">
      <div class="pad" class:hold={p.hold} aria-hidden="true">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="52" class="track" />
          {#if p.hold}<circle cx="60" cy="60" r="52" class="fill" />{/if}
        </svg>
        <span class="label">PB1</span>
      </div>
      <p class="what" id="touch-title">{p.what}</p>
      <h2 id="touch-how">{p.hold ? "Hold PB1 on your Dabao for 2 seconds" : "Touch PB1 on your Dabao"}</h2>
      <p class="muted small">Touch PC1 to refuse. The Dabao waits 30 seconds.</p>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(20 16 10 / 55%);
    backdrop-filter: blur(4px);
    animation: fade 0.2s ease-out;
  }
  .panel {
    width: min(400px, 100%);
    padding: 32px 24px 28px;
    border-radius: 24px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .what {
    color: var(--ink-3);
    font-weight: 600;
    font-size: 0.85rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  h2 {
    font-size: 1.3rem;
  }
  .pad {
    position: relative;
    width: 132px;
    height: 132px;
    margin-bottom: 8px;
    display: grid;
    place-items: center;
  }
  .pad::before {
    content: "";
    position: absolute;
    inset: 22px;
    border-radius: 50%;
    background: radial-gradient(circle at 40% 35%, color-mix(in oklab, var(--accent), #fff 30%), var(--accent));
    box-shadow: 0 0 0 0 color-mix(in oklab, var(--accent), transparent 40%);
    animation: pulse 1.6s ease-out infinite;
  }
  .pad svg {
    position: absolute;
    inset: 0;
    transform: rotate(-90deg);
  }
  .track {
    fill: none;
    stroke: var(--accent-soft);
    stroke-width: 6;
  }
  .fill {
    fill: none;
    stroke: var(--accent);
    stroke-width: 6;
    stroke-linecap: round;
    stroke-dasharray: 327;
    stroke-dashoffset: 327;
    animation: hold 2.4s ease-in-out infinite;
  }
  .label {
    position: relative;
    font-weight: 800;
    color: #3a2504;
    letter-spacing: 0.04em;
  }
  @keyframes pulse {
    0% {
      box-shadow: 0 0 0 0 color-mix(in oklab, var(--accent), transparent 30%);
    }
    100% {
      box-shadow: 0 0 0 24px transparent;
    }
  }
  @keyframes hold {
    0% {
      stroke-dashoffset: 327;
    }
    80%,
    100% {
      stroke-dashoffset: 0;
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
