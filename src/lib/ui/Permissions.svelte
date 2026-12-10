<script lang="ts">
  // What an app may do, as a phone shows it before an install: an icon, a short title and a line.
  // Wallet access is shown as the coins and accounts it reaches, with the path.
  import { legacyWallets, permInfo, permNames, walletInfo, walletPathString, type WalletPath } from "../tiffin/manifest";
  import Icon from "./Icon.svelte";

  // `wallets`: the manifest's wallet paths; without them, those format 2's wallet bits give
  let { bits, wallets }: { bits: number; wallets?: WalletPath[] } = $props();
  const perms = $derived([
    ...permNames(bits)
      .filter((n) => !n.startsWith("wallet-"))
      .map((n) => ({ n, path: "", ...permInfo(n) })),
    ...(wallets ?? legacyWallets(bits)).map((w) => ({ n: walletPathString(w), ...walletInfo(w) })),
  ]);
</script>

{#if perms.length}
  <ul class="perms" aria-label="What it can do">
    {#each perms as p (p.n)}
      <li class:sensitive={p.sensitive}>
        <span class="ico"><Icon name={p.icon} size={17} /></span>
        <span class="text">
          <span class="title">{p.title}{#if p.sensitive}<span class="flag">Sensitive</span>{/if}</span>
          <span class="line">{p.line}</span>
          {#if p.path}<code class="path">{p.path}</code>{/if}
        </span>
      </li>
    {/each}
  </ul>
{:else}
  <p class="muted small">It needs no permissions.</p>
{/if}

<style>
  .perms {
    list-style: none;
    margin: 0;
    padding: 4px 0;
    display: grid;
    border-radius: var(--r);
    background: var(--bg-sunk);
    border: 1px solid var(--line);
  }
  li {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 9px 14px;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    flex: none;
    border-radius: 9px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink-2);
  }
  .sensitive .ico {
    background: var(--warn-soft, var(--surface));
    color: var(--warn, var(--ink-2));
    border-color: transparent;
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .title {
    font-weight: 600;
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .flag {
    font-size: 0.7rem;
    font-weight: 600;
    padding: 1px 7px;
    border-radius: 99px;
    background: var(--warn-soft, var(--surface-3));
    color: var(--warn, var(--ink-2));
  }
  .line {
    color: var(--ink-3);
    font-size: 0.88rem;
  }
  .path {
    color: var(--ink-3);
    font-size: 0.8rem;
  }
</style>
