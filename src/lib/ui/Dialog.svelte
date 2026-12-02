<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let {
    open = $bindable(false),
    title,
    wide = false,
    onclose,
    children,
    actions,
  }: {
    open?: boolean;
    title: string;
    wide?: boolean;
    onclose?: () => void;
    children: Snippet;
    actions?: Snippet;
  } = $props();

  let el: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  });

  function closed() {
    open = false;
    onclose?.();
  }
</script>

<dialog bind:this={el} class:wide onclose={closed} onclick={(e) => e.target === el && el?.close()}>
  <div class="inner">
    <header>
      <h2>{title}</h2>
      <button class="btn icon ghost" aria-label="Close" onclick={() => el?.close()}><Icon name="x" /></button>
    </header>
    <div class="body">{@render children()}</div>
    {#if actions}
      <footer>{@render actions()}</footer>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(480px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
  }
  dialog.wide {
    width: min(640px, calc(100vw - 32px));
  }
  dialog::backdrop {
    background: rgb(20 16 10 / 45%);
    backdrop-filter: blur(2px);
  }
  dialog[open] {
    animation: pop 0.18s ease-out;
  }
  @media (max-width: 600px) {
    dialog {
      width: 100vw;
      max-width: 100vw;
      margin: auto 0 0;
      border-radius: 20px 20px 0 0;
      max-height: 92dvh;
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    dialog[open] {
      animation: sheet 0.22s ease-out;
    }
  }
  .inner {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 16px 8px 24px;
  }
  .body {
    padding: 8px 24px 16px;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 24px 20px;
    border-top: 1px solid var(--line);
  }
  @keyframes pop {
    from {
      transform: scale(0.97);
      opacity: 0;
    }
  }
  @keyframes sheet {
    from {
      transform: translateY(40px);
      opacity: 0;
    }
  }
</style>
