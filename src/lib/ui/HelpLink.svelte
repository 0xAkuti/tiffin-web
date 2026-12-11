<script lang="ts">
  // A link to a page of the docs, opened in a new tab so the Dabao stays connected here.
  // button: an icon button for page headers; inline: a small icon beside a section title;
  // text: a plain link with `text`.
  import Icon from "./Icon.svelte";
  import { docsUrl } from "../site";

  let {
    page,
    label = "Help",
    text = "",
    kind = text ? "text" : "button",
  }: { page: string; label?: string; text?: string; kind?: "button" | "inline" | "text" } = $props();
</script>

{#if kind === "text"}
  <a class="link" href={docsUrl(page)} target="_blank" rel="noopener">{text}</a>
{:else if kind === "inline"}
  <a class="inline" href={docsUrl(page)} target="_blank" rel="noopener" aria-label={label} title={label}><Icon name="book" size={13} /></a>
{:else}
  <a class="btn quiet icon help" href={docsUrl(page)} target="_blank" rel="noopener" aria-label={label} title={label}><Icon name="book" size={16} /></a>
{/if}

<style>
  .help,
  .inline {
    color: var(--ink-3);
  }
  .help:hover,
  .inline:hover {
    color: var(--ink);
  }
  .inline {
    display: inline-flex;
    vertical-align: -2px;
    margin-left: 6px;
    padding: 2px;
    border-radius: 4px;
  }
</style>
