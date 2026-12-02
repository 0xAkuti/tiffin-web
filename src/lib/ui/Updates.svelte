<script lang="ts">
  import { catalog } from "../catalog.svelte";
  import { href } from "../router.svelte";
  import type { AppView } from "../tiffin/core";
  import Icon from "./Icon.svelte";

  let { apps }: { apps: AppView[] } = $props();

  $effect(() => {
    void catalog.load();
  });

  const updates = $derived(apps.map((a) => ({ a, c: catalog.updateFor(a) })).filter((x) => x.c));
</script>

{#if updates.length}
  <div class="updates card">
    <span class="ico"><Icon name="sparkle" /></span>
    <div class="text">
      <strong>{updates.length === 1 ? "An update is ready" : `${updates.length} updates are ready`}</strong>
      <span class="list">
        {#each updates as { a, c }, i (a.key)}
          <a href={href(`app/${a.key}`)}>{a.title} {c?.version}</a>{i < updates.length - 1 ? ", " : ""}
        {/each}
      </span>
    </div>
  </div>
{/if}

<style>
  .updates {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 18px;
    margin-bottom: 16px;
  }
  .ico {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--brand-soft);
    color: var(--brand);
    flex: none;
  }
  .text {
    display: flex;
    flex-direction: column;
  }
</style>
