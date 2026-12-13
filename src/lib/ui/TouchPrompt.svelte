<script lang="ts">
  // While the Dabao waits for its owner: which pad, tap or hold, and how to refuse. A modal
  // <dialog> of its own: opened after any other dialog, the browser stacks it on top of them
  // (the top layer goes by the order they open, not by z-index).
  import Board from "./Board.svelte";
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
      <p class="caption">On your Dabao</p>
      <h2 id="touch-title">{p.hold ? "Hold PB1 for 2 seconds" : "Touch PB1"}</h2>
      <p id="touch-what" class="muted">{p.what}</p>
      <div class="diagram dot-field"><Board focus /></div>
      <p class="muted">Touch PC1 to refuse</p>
    </div>
  {/if}
</dialog>

<style>
  .scrim {
    margin: auto;
    padding: 16px;
    border: 0;
    background: transparent;
    max-height: 100dvh;
    overflow: auto;
    max-width: 100vw;
  }
  .scrim::backdrop {
    background: oklch(0.15 0.01 85 / 0.45);
    backdrop-filter: blur(6px);
    animation: fade 0.2s var(--ease);
  }
  .panel {
    width: min(400px, 100%);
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
    margin-top: 6px;
    font-size: 1.15rem;
  }
  .diagram {
    margin: 14px 0 10px;
    width: 100%;
    padding: 52px 7%;
    border-radius: var(--r);
    background-color: var(--bg);
  }
  #touch-what { overflow-wrap: anywhere; }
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
