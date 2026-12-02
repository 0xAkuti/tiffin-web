<script lang="ts">
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { value, label = "Text", wrap = false }: { value: string; label?: string; wrap?: boolean } = $props();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toasts.show(`${label} copied`);
    } catch {
      toasts.show("Couldn't copy: select the text instead", "error");
    }
  }
</script>

<div class="copy" class:wrap>
  <code title={value}>{value}</code>
  <button class="btn small ghost" onclick={copy} aria-label="Copy {label.toLowerCase()}"><Icon name="copy" size={16} /> Copy</button>
</div>

<style>
  .wrap code {
    white-space: pre-wrap;
    word-break: break-all;
    overflow: visible;
  }
  .wrap {
    align-items: flex-start;
  }
</style>
