<script lang="ts">
  // A modal: centred on wide screens, a sheet from the bottom on phones.
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let {
    open = $bindable(false),
    title,
    subtitle = "",
    wide = false,
    busy = false,
    onclose,
    children,
    actions,
    header,
  }: {
    open?: boolean;
    title: string;
    subtitle?: string;
    wide?: boolean;
    busy?: boolean;
    onclose?: () => void;
    children?: Snippet;
    actions?: Snippet;
    header?: Snippet;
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

<dialog
  bind:this={el}
  class:wide
  onclose={closed}
  oncancel={(e) => { if (busy) e.preventDefault(); }}
  onclick={(e) => !busy && e.target === el && el?.close()}
  aria-label={title}
>
  {#if open}
    <div class="inner">
      <header>
        {#if header}{@render header()}{/if}
        <div class="titles">
          <h2>{title}</h2>
          {#if subtitle}<p class="muted small">{subtitle}</p>{/if}
        </div>
        <button class="btn quiet icon close" disabled={busy} aria-label="Close" onclick={() => el?.close()}><Icon name="x" /></button>
      </header>
      {#if children}<div class="body">{@render children()}</div>{:else}<div class="gap"></div>{/if}
      {#if actions}
        <footer>{@render actions()}</footer>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(460px, calc(100vw - 32px));
    max-height: min(760px, calc(100dvh - 48px));
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-xl);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
    overflow: hidden;
  }
  dialog.wide {
    width: min(620px, calc(100vw - 32px));
  }
  dialog::backdrop {
    background: oklch(0.15 0.01 85 / 0.4);
    backdrop-filter: blur(3px);
  }
  dialog[open] {
    animation: pop 0.22s var(--ease);
  }
  dialog[open]::backdrop {
    animation: fade 0.22s var(--ease);
  }
  @media (max-width: 640px) {
    dialog,
    dialog.wide {
      width: 100vw;
      max-width: 100vw;
      margin: auto 0 0;
      border-radius: var(--r-xl) var(--r-xl) 0 0;
      border-bottom: 0;
      max-height: 94dvh;
    }
    dialog[open] {
      animation: sheet 0.28s var(--ease);
    }
    .inner {
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .inner::before {
      content: "";
      display: block;
      width: 36px;
      height: 4px;
      margin: 8px auto 0;
      border-radius: 4px;
      background: var(--line-strong);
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
    gap: 12px;
    padding: 18px 16px 14px 22px;
    flex: none;
  }
  .titles {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .close {
    flex: none;
    color: var(--ink-2);
    background: var(--surface-2);
    border-radius: 50%;
    --h: 32px;
  }
  .body {
    padding: 10px 22px 20px;
    overflow: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .gap {
    height: 14px;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    padding: 14px 22px 18px;
    border-top: 1px solid var(--line);
    flex: none;
  }
  footer:empty { display: none; }
  @media (max-width: 640px) {
    header { padding: 15px 16px 10px; }
    .body { padding: 10px 16px 18px; }
    footer { padding: 12px 16px 16px; }
    footer :global(.btn) { flex: 1 1 auto; --h: 44px; }
    .close { --h: 38px; }
  }
  @keyframes pop {
    from {
      transform: translateY(8px) scale(0.98);
      opacity: 0;
    }
  }
  @keyframes sheet {
    from {
      transform: translateY(100%);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
