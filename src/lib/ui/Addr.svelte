<script lang="ts">
  // An address, shortened: the whole of it on hover, a copy button and a link to the chain's explorer.
  import { explorer } from "../tiffin/ethpq";
  import { short } from "../ethpq.svelte";
  import Icon from "./Icon.svelte";

  let { address, chainId = 0, label = "the address" }: { address: string; chainId?: number; label?: string } = $props();

  let copied = $state(false);
  const link = $derived(chainId ? explorer(chainId, "address", address) : null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } catch {
      /* select it instead */
    }
  }
</script>

<span class="addr-line">
  <code title={address} data-address={address}>{short(address)}</code>
  <button class="btn sm quiet icon" onclick={copy} aria-label="Copy {label}"><Icon name={copied ? "check" : "copy"} size={13} /></button>
  {#if link}<a class="btn sm quiet icon" href={link} target="_blank" rel="noopener" aria-label="Open {label} in the explorer"><Icon name="external" size={13} /></a>{/if}
</span>

<style>
  .addr-line {
    display: inline-flex;
    align-items: center;
    gap: 0;
    min-width: 0;
  }
  code {
    font-size: 0.85rem;
    margin-right: 2px;
  }
  .btn {
    --h: 26px;
    color: var(--ink-3);
  }
</style>
