<script lang="ts">
  // How sending or signing goes, step by step, in the dialog it started from (ethpq.svelte.ts' progress).
  import type { PqApp, Progress, StepId } from "../ethpq.svelte";
  import { explorer } from "../tiffin/ethpq";
  import Illustration from "./Illustration.svelte";
  import Loading from "./Loading.svelte";

  let { p, pq }: { p: Progress; pq: PqApp } = $props();

  const label = (s: StepId) => pq.stepLabel(s, p);
  const link = $derived(p.hash ? explorer(p.chainId, "tx", p.hash) : null);
</script>

<ol class="steps" aria-label="Progress">
  {#each p.steps as s, i (s)}
    {@const state = i < p.at ? "done" : i === p.at ? (p.error ? "failed" : "now") : "todo"}
    <li class={state} aria-current={state === "now" ? "step" : undefined}>
      <span class="mark" aria-hidden="true">
        {#if state === "done"}<Illustration name="check" size={20} />
        {:else if state === "failed"}<Illustration name="x" size={20} />
        {:else if state === "now"}<Loading size={20} />{/if}
      </span>
      <span>{label(s)}</span>
    </li>
  {/each}
</ol>
{#if p.error}
  <p class="error small" role="alert">{p.error}</p>
{:else if p.done}
  <div class="callout ok" role="status">
    <Illustration name="check" size={22} />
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
  .done .mark, .failed .mark, .now .mark {
    border-color: transparent;
  }
  .error {
    margin: 0;
    color: var(--danger);
  }
</style>
