<script lang="ts">
  // While the Dabao waits for its owner: which pad, tap or hold, and how to refuse. A modal
  // <dialog> of its own: opened after any other dialog, the browser stacks it on top of them
  // (the top layer goes by the order they open, not by z-index).
  import Icon from "./Icon.svelte";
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
<dialog bind:this={el} role="alertdialog" aria-labelledby="touch-title" aria-describedby="touch-how touch-refuse" oncancel={(e) => e.preventDefault()}>
  {#if session.touch}
    {@const p = session.touch}
    <div class="panel" aria-live="polite">
      <span class="gesture" aria-hidden="true"><Icon name="hand" size={30} /></span>
      <h2 id="touch-title">{p.what}</h2>
      <p id="touch-how">
        {p.hold ? "Hold" : "Touch"} <strong>PB1</strong>{p.hold ? " for 2 seconds" : ""} on your Dabao to approve.
      </p>
      <p id="touch-refuse">Touch <strong>PC1</strong> to refuse.</p>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(370px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-xl);
    color: var(--ink);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
  }
  dialog::backdrop {
    background: #04161480;
    backdrop-filter: blur(6px);
  }
  .panel { padding: 32px 24px 22px; text-align: center; animation: pop .2s var(--ease); }
  .gesture {
    width: 64px; height: 64px; margin: 0 auto 24px;
    display: grid; place-items: center; border-radius: 50%;
    color: var(--brand); background: var(--brand-soft);
    animation: pulse 2s ease-out infinite;
  }
  h2 { font-size: 1.3rem; text-wrap: balance; overflow-wrap: anywhere; }
  p { text-wrap: balance; color: var(--ink-2); }
  #touch-how { font-size: 1.02rem; margin: 12px auto 20px; line-height: 1.7; }
  #touch-refuse { padding-top: 16px; border-top: 1px solid var(--line); }
  strong { font: 700 1em var(--mono); color: var(--ink); }
  #touch-how strong { color: var(--brand); }
  @keyframes pulse {
    from { box-shadow: 0 0 0 0 color-mix(in srgb, var(--brand) 24%, transparent); }
    to { box-shadow: 0 0 0 14px transparent; }
  }
  @keyframes pop { from { opacity: 0; transform: scale(.97); } }
</style>
