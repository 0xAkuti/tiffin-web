<script lang="ts">
  import Illustration from "./Illustration.svelte";

  let {
    file = $bindable(null),
    label,
    accept = "",
    disabled = false,
  }: { file?: File | null; label: string; disabled?: boolean; accept?: string } = $props();

  let over = $state(false);
  let input: HTMLInputElement | undefined = $state();

  function drop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    over = false;
    if (disabled) return;
    const f = e.dataTransfer?.files[0];
    if (f) file = f;
  }

  const size = (n: number) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.ceil(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
</script>

<button
  type="button"
  {disabled}
  class="dz"
  class:over
  class:has={!!file}
  ondragover={(e) => { e.preventDefault(); over = !disabled; }}
  ondragleave={() => (over = false)}
  ondrop={drop}
  onclick={() => input?.click()}
>
  {#if file}
    <Illustration name="file" size={44} />
    <span class="txt"><strong>{file.name}</strong><span class="faint small">{size(file.size)}</span></span>
    <span class="change faint small">Change</span>
  {:else}
    <Illustration name="upload" size={52} />
    <span><strong>{label}</strong> <span class="faint">or drop it here</span></span>
  {/if}
</button>
<input {disabled} bind:this={input} type="file" {accept} hidden onchange={(e) => (file = e.currentTarget.files?.[0] ?? file)} />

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
  .dz:not(.has):hover,
  .dz.over:not(.has) {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--ink);
  }
  .dz.has {
    justify-content: flex-start;
    min-height: 106px;
    border-style: solid;
    border-color: var(--line);
    background: var(--surface);
    color: var(--ink);
    text-align: left;
  }
  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .dz:disabled { cursor: progress; }
  .change { color: var(--brand); font-weight: 580; }
  .txt strong {
    overflow-wrap: anywhere;
    font-weight: 550;
  }
</style>
