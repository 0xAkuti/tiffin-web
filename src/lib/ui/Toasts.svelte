<script lang="ts">
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each toasts.list as t (t.id)}
    <div class="toast {t.kind}">
      <Icon name={t.kind === "error" ? "alert" : t.kind === "ok" ? "check" : "info"} size={18} />
      <span>{t.text}</span>
      <button class="close" aria-label="Dismiss" onclick={() => toasts.dismiss(t.id)}><Icon name="x" size={16} /></button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    z-index: 60;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(440px, calc(100vw - 32px));
    pointer-events: none;
  }
  @media (min-width: 760px) {
    .toasts {
      bottom: calc(24px + env(safe-area-inset-bottom, 0px));
    }
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px 12px 12px 16px;
    border-radius: 14px;
    background: var(--ink);
    color: var(--bg);
    box-shadow: var(--shadow-lg);
    animation: up 0.2s ease-out;
  }
  .toast.error {
    background: var(--danger);
    color: #fff;
  }
  .toast :global(svg) {
    flex: none;
    margin-top: 2px;
  }
  span {
    flex: 1;
  }
  .close {
    border: 0;
    background: none;
    color: inherit;
    opacity: 0.7;
    cursor: pointer;
    padding: 2px;
  }
  @keyframes up {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
</style>
