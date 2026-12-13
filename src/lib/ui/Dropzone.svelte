<script lang="ts">
  import Icon from "./Icon.svelte";

  let {
    file = $bindable(null),
    label,
    accept = "",
  }: { file?: File | null; label: string; accept?: string } = $props();

  let over = $state(false);
  let input: HTMLInputElement | undefined = $state();

  function drop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    over = false;
    const f = e.dataTransfer?.files[0];
    if (f) file = f;
  }

  const size = (n: number) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.ceil(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
</script>

<button
  type="button"
  class="dz"
  class:over
  class:has={!!file}
  ondragover={(e) => { e.preventDefault(); over = true; }}
  ondragleave={() => (over = false)}
  ondrop={drop}
  onclick={() => input?.click()}
>
  {#if file}
    <span class="fi"><Icon name="file" size={20} /></span>
    <span class="txt"><strong>{file.name}</strong><span class="faint small">{size(file.size)}</span></span>
    <span class="change faint small">Change</span>
  {:else}
    <span class="upload"><Icon name="upload" size={24} /></span>
    <span><strong>{label}</strong> <span class="faint">or drop it here</span></span>
  {/if}
</button>
<input bind:this={input} type="file" {accept} hidden onchange={(e) => (file = e.currentTarget.files?.[0] ?? file)} />

<style>
  .dz {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    min-height: 164px;
    padding: 16px;
    border: 1.5px dashed var(--line-strong);
    border-radius: var(--r-lg);
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .dz:not(.has) {
    flex-direction: column;
    background-image: radial-gradient(circle, var(--line) .8px, transparent 1px);
    background-size: 15px 15px;
  }
  .upload {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 16px;
    background: light-dark(#ebe6ff, #3a2a57);
    color: light-dark(#6032b0, #c8b3ff);
    box-shadow: var(--shadow);
  }
  .dz:not(.has):hover,
  .dz.over:not(.has) {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--ink);
  }
  .dz.has {
    justify-content: flex-start;
    min-height: 64px;
    border-style: solid;
    border-color: var(--line);
    background: var(--surface);
    color: var(--ink);
    text-align: left;
  }
  .fi {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .txt strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 550;
  }
</style>
