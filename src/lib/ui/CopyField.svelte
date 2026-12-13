<script lang="ts">
  import Icon from "./Icon.svelte";

  let { value, label = "Text", wrap = false }: { value: string; label?: string; wrap?: boolean } = $props();
  let copied = $state(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } catch {
      /* select the text instead */
    }
  }
</script>

<div class="copy" class:wrap>
  <code title={value}>{value}</code>
  <button class="btn sm" class:done={copied} onclick={copy} aria-label="Copy {label.toLowerCase()}">
    <Icon name={copied ? "check" : "copy"} size={14} />
    {copied ? "Copied" : "Copy"}
  </button>
</div>

<style>
  .copy {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 12px 12px 16px;
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    min-width: 0;
  }
  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.84rem;
    color: var(--ink-2);
  }
  .wrap {
    align-items: flex-start;
  }
  .wrap code {
    white-space: pre-wrap;
    word-break: break-all;
    line-height: 1.65;
    padding: 3px 0;
  }
  .done {
    color: var(--ok);
  }
</style>
