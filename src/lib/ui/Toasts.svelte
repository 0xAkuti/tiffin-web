<script lang="ts">
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each toasts.list as t (t.id)}
    <div class="toast {t.kind}">
      <span class="ic"><Icon name={t.kind === "error" ? "alert" : t.kind === "ok" ? "check-circle" : "info"} size={16} /></span>
      <span class="tx">{t.text}</span>
      {#if t.action}<a class="act" href={t.action.href} onclick={() => toasts.dismiss(t.id)}>{t.action.label}</a>{/if}
      <button class="close" aria-label="Dismiss" onclick={() => toasts.dismiss(t.id)}><Icon name="x" size={14} /></button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    z-index: 90;
    left: 50%;
    translate: -50% 0;
    bottom: calc(78px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(400px, calc(100vw - 24px));
    pointer-events: none;
  }
  @media (min-width: 960px) {
    .toasts {
      left: auto;
      right: 20px;
      translate: none;
      bottom: 20px;
    }
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 10px 10px 12px;
    border-radius: var(--r);
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-lg);
    font-size: 0.92rem;
    animation: up 0.24s var(--ease);
  }
  .ic {
    display: flex;
    margin-top: 2px;
    color: var(--ok);
  }
  .error .ic {
    color: var(--danger);
  }
  .info .ic {
    color: var(--ink-3);
  }
  .tx {
    flex: 1;
  }
  .act {
    align-self: center;
    font-weight: 600;
    font-size: 0.88rem;
    color: var(--brand);
    text-decoration: none;
    padding: 2px 6px;
    border-radius: 5px;
  }
  .act:hover {
    background: var(--surface-2);
  }
  .close {
    display: flex;
    border: 0;
    background: none;
    color: var(--ink-3);
    cursor: pointer;
    padding: 3px;
    border-radius: 5px;
  }
  .close:hover {
    background: var(--surface-2);
  }
  @keyframes up {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
</style>
