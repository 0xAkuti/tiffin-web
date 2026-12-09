<script lang="ts">
  // How sending or signing goes, step by step, in the dialog it started from (ethpq.svelte.ts' progress).
  import { ethpq as pq, type Progress, type StepId } from "../ethpq.svelte";
  import { explorer } from "../tiffin/ethpq";
  import Icon from "./Icon.svelte";

  let { p }: { p: Progress } = $props();

  const label = (s: StepId) => pq.stepLabel(s, p);
  const link = $derived(p.hash ? explorer(p.chainId, "tx", p.hash) : null);
</script>

<ol class="steps" aria-label="Progress">
  {#each p.steps as s, i (s)}
    {@const state = i < p.at ? "done" : i === p.at ? (p.error ? "failed" : "now") : "todo"}
    <li class={state} aria-current={state === "now" ? "step" : undefined}>
      <span class="mark" aria-hidden="true">
        {#if state === "done"}<Icon name="check" size={13} />
        {:else if state === "failed"}<Icon name="x" size={13} />
        {:else if state === "now"}<span class="spinner"></span>{/if}
      </span>
      <span>{label(s)}</span>
    </li>
  {/each}
</ol>
{#if p.error}
  <p class="error small" role="alert">{p.error}</p>
{:else if p.done}
  <div class="callout ok" role="status">
    <Icon name="check-circle" />
    <span>
      {p.done}
      {#if link}· <a class="link" href={link} target="_blank" rel="noopener">View transaction</a>{/if}
    </span>
  </div>
{/if}

<style>
  .steps {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  li {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink-3);
  }
  li.now,
  li.failed {
    color: var(--ink);
    font-weight: 550;
  }
  li.done {
    color: var(--ink-2);
  }
  .mark {
    width: 20px;
    height: 20px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 1.5px solid var(--line-strong);
  }
  .done .mark {
    border-color: transparent;
    background: var(--ok, oklch(0.62 0.14 150));
    color: white;
  }
  .failed .mark {
    border-color: transparent;
    background: var(--danger);
    color: white;
  }
  .now .mark {
    border-color: transparent;
  }
  .spinner {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid var(--line-strong);
    border-top-color: var(--ink);
    animation: spin 0.7s linear infinite;
  }
  .error {
    margin: 0;
    color: var(--danger);
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
