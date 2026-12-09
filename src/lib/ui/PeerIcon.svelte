<script lang="ts">
  // A connected app's icon: the one it names, else its site's favicon, else its initial.
  let { name, url, icons = [], size = 32 }: { name: string; url: string; icons?: string[]; size?: number } = $props();

  const favicon = $derived.by(() => {
    try {
      const u = new URL(url);
      return u.protocol === "https:" ? `${u.origin}/favicon.ico` : "";
    } catch {
      return "";
    }
  });
  const sources = $derived([...icons, favicon].filter(Boolean));
  let failed = $state(0);
  $effect(() => {
    void sources;
    failed = 0;
  });
  const src = $derived(sources[failed] ?? "");
</script>

<span class="peer" style="--s: {size}px" aria-hidden="true">
  {#if src}
    <img {src} alt="" width={size} height={size} referrerpolicy="no-referrer" onerror={() => failed++} />
  {:else}
    {(name.trim()[0] ?? "?").toUpperCase()}
  {/if}
</span>

<style>
  .peer {
    width: var(--s);
    height: var(--s);
    flex: none;
    display: grid;
    place-items: center;
    border-radius: calc(var(--s) * 0.28);
    background: var(--surface-2);
    color: var(--ink-2);
    font-weight: 650;
    font-size: calc(var(--s) * 0.42);
    overflow: hidden;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
