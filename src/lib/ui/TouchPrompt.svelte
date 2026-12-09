<script lang="ts">
  // While the Dabao waits for its owner: which pad, tap or hold, and how to refuse. A modal
  // <dialog> of its own: opened after any other dialog, the browser stacks it on top of them
  // (the top layer goes by the order they open, not by z-index).
  import { session } from "../session.svelte";
  import { attention } from "../attention.svelte";

  let el: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!el) return;
    if (session.touch && !el.open) el.showModal();
    if (!session.touch && el.open) el.close();
  });

  // someone looking at another tab or window hears that the Dabao waits
  $effect(() => {
    const t = session.touch;
    if (t) attention.notify("touch", t.hold ? "Hold PB1 on the Dabao" : "Touch PB1 on the Dabao", t.what);
    else attention.clear("touch");
  });
</script>

<!-- Escape can't dismiss it: the Dabao is still waiting (PC1 refuses) -->
<dialog bind:this={el} class="scrim" aria-labelledby="touch-title" aria-describedby="touch-what" oncancel={(e) => e.preventDefault()}>
  {#if session.touch}
    {@const p = session.touch}
    <div class="panel" role="alertdialog" aria-modal="true">
      <div class="pad" class:hold={p.hold} aria-hidden="true">
        <svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" class="track" />
          {#if p.hold}<circle cx="50" cy="50" r="46" class="fill" />{/if}
        </svg>
        <span class="knob">PB1</span>
      </div>
      <h2 id="touch-title">{p.hold ? "Hold PB1 for 2 seconds" : "Touch PB1"}</h2>
      <p id="touch-what" class="muted">{p.what}</p>
      <p class="faint small">PC1 to refuse</p>
    </div>
  {/if}
</dialog>

<style>
  .scrim {
    margin: auto;
    padding: 16px;
    border: 0;
    background: transparent;
    overflow: visible;
    max-width: 100vw;
  }
  .scrim::backdrop {
    background: oklch(0.15 0.01 85 / 0.45);
    backdrop-filter: blur(6px);
    animation: fade 0.2s var(--ease);
  }
  .panel {
    width: min(320px, 100%);
    padding: 28px 24px 22px;
    border-radius: var(--r-xl);
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-lg);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    animation: pop 0.25s var(--ease);
  }
  h2 {
    margin-top: 14px;
    font-size: 1.15rem;
  }
  .pad {
    position: relative;
    width: 104px;
    height: 104px;
    display: grid;
    place-items: center;
  }
  .knob {
    position: relative;
    display: grid;
    place-items: center;
    width: 68px;
    height: 68px;
    border-radius: 50%;
    background: radial-gradient(circle at 40% 32%, oklch(0.9 0.11 82), var(--accent));
    color: oklch(0.3 0.06 60);
    font-weight: 700;
    font-size: 0.8rem;
    letter-spacing: 0.04em;
    box-shadow: 0 6px 18px oklch(0.7 0.15 70 / 0.35);
    animation: press 1.6s var(--ease) infinite;
  }
  .hold .knob {
    animation: none;
  }
  svg {
    position: absolute;
    inset: 0;
    transform: rotate(-90deg);
  }
  .track {
    fill: none;
    stroke: var(--accent-soft);
    stroke-width: 4;
  }
  .fill {
    fill: none;
    stroke: var(--accent);
    stroke-width: 4;
    stroke-linecap: round;
    stroke-dasharray: 289;
    stroke-dashoffset: 289;
    animation: hold 2.6s var(--ease) infinite;
  }
  @keyframes press {
    0%,
    100% {
      transform: scale(1);
      box-shadow: 0 6px 18px oklch(0.7 0.15 70 / 0.35), 0 0 0 0 oklch(0.78 0.15 70 / 0.35);
    }
    50% {
      transform: scale(0.94);
      box-shadow: 0 2px 8px oklch(0.7 0.15 70 / 0.3), 0 0 0 16px oklch(0.78 0.15 70 / 0);
    }
  }
  @keyframes hold {
    0% {
      stroke-dashoffset: 289;
    }
    75%,
    100% {
      stroke-dashoffset: 0;
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes pop {
    from {
      transform: scale(0.96);
      opacity: 0;
    }
  }
</style>
