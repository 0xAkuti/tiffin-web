<script lang="ts">
  // What an app may do, as a phone shows it before an install: an icon and a short title; a tap
  // shows the line under it. Wallet access is shown as the coins and accounts it reaches, with the
  // path; USB access as the devices it declares.
  import { permInfo, permNames, usbInfo, walletInfo, walletPathString, type UsbDecl, type WalletPath } from "../tiffin/manifest";
  import Icon from "./Icon.svelte";

  // `wallets`, `usb`: the manifest's wallet paths and USB declarations (an installed app's aren't known)
  let { bits, wallets = [], usb = [] }: { bits: number; wallets?: WalletPath[]; usb?: UsbDecl[] } = $props();
  const perms = $derived([
    ...permNames(bits)
      .filter((n) => n !== "usb" || !usb.length)
      .map((n) => ({ n, path: "", ...permInfo(n) })),
    ...usb.map((d, i) => ({ n: `usb${i}`, path: "", ...usbInfo(d) })),
    ...wallets.map((w) => ({ n: walletPathString(w), ...walletInfo(w) })),
  ]);
  let shown = $state<Record<string, boolean>>({});
</script>

{#if perms.length}
  <ul class="perms" aria-label="What it can do">
    {#each perms as p (p.n)}
      <li class:sensitive={p.sensitive}>
        <button class="perm" aria-expanded={!!shown[p.n]} onclick={() => (shown[p.n] = !shown[p.n])}>
          <span class="ico"><Icon name={p.icon} size={15} /></span>
          <span class="title">{p.title}{#if p.sensitive}<span class="flag">Sensitive</span>{/if}</span>
          <span class="more" class:open={shown[p.n]}><Icon name="next" size={14} /></span>
        </button>
        {#if shown[p.n]}
          <span class="text">
            <span class="line">{p.line}</span>
            {#if p.path}<code class="path">{p.path}</code>{/if}
          </span>
        {/if}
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
    padding: 2px 0;
    display: grid;
    border-radius: var(--r);
    background: var(--bg-sunk);
    border: 1px solid var(--line);
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  .perm {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 8px 12px;
    min-height: 44px;
    background: none;
    border: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: var(--r);
  }
  .perm:hover {
    background: var(--surface-2);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    flex: none;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink-2);
  }
  .sensitive .ico {
    background: var(--warn-soft, var(--surface));
    color: var(--warn, var(--ink-2));
    border-color: transparent;
  }
  .title {
    flex: 1;
    font-weight: 550;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }
  .more {
    display: grid;
    color: var(--ink-3);
    transition: transform 0.15s;
  }
  .more.open {
    transform: rotate(90deg);
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 0 12px 8px 48px;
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
    overflow-wrap: anywhere;
  }
</style>
