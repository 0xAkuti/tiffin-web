<script lang="ts">
  // One line that asks for something: an icon, a few words, one action.
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let {
    icon,
    tone = "",
    title,
    text = "",
    href,
    children,
  }: { icon: string; tone?: string; title: string; text?: string; href?: string; children?: Snippet } = $props();
</script>

{#if href}
  <a class="notice {tone}" {href}>
    <span class="ico"><Icon name={icon} size={17} /></span>
    <span class="txt"><strong>{title}</strong>{#if text}<span class="muted">{` ${text}`}</span>{/if}</span>
    <Icon name="next" size={16} />
  </a>
{:else}
  <div class="notice {tone}">
    <span class="ico"><Icon name={icon} size={17} /></span>
    <span class="txt"><strong>{title}</strong>{#if text}<span class="muted">{` ${text}`}</span>{/if}</span>
    {#if children}<span class="act">{@render children()}</span>{/if}
  </div>
{/if}

<style>
  .notice {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 8px 10px 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    color: var(--ink);
    text-decoration: none;
    box-shadow: var(--shadow-sm);
  }
  a.notice:hover {
    border-color: var(--line-strong);
  }
  a.notice > :global(svg:last-child) {
    color: var(--ink-3);
    flex: none;
  }
  .ico {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: 9px;
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .accent .ico {
    background: var(--accent-soft);
    color: var(--warn);
  }
  .brand .ico {
    background: var(--brand-soft);
    color: var(--brand);
  }
  .txt {
    flex: 1;
    min-width: 0;
    font-size: 0.93rem;
  }
  .act {
    flex: none;
  }
</style>
