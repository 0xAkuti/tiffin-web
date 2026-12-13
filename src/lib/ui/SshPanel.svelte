<script lang="ts">
  // The SSH app: its public keys, for authorized_keys and for git signing.
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import { sshKeys, type SshKeys } from "../tiffin/ssh";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { app }: { app: AppView } = $props();

  let keys = $state<SshKeys | null>(null);
  let pq = $state(true);
  let error = $state("");

  $effect(() => {
    void app.key;
    sshKeys((p) => session.tiffin.t.request(`${app.appId}@${app.key}`, p))
      .then((k) => (keys = k))
      .catch((e) => (error = message(e)));
  });

  const key = $derived(keys && (pq && keys.pq ? keys.pq : keys.ed25519));
</script>

<h2 class="group-title">Public key</h2>
{#if keys && key}
  {#if keys.pq}
    <div class="seg" role="tablist" aria-label="Kind of key">
      <button role="tab" aria-selected={pq} onclick={() => (pq = true)}>Post-quantum</button>
      <button role="tab" aria-selected={!pq} onclick={() => (pq = false)}>Classic</button>
    </div>
  {/if}
  <h2 class="caption">Public key</h2>
  <CopyField value={key} label="Public key" wrap />
  <p class="faint small hint">
    {#if pq && keys.pq}
      Add it to a server’s <code>authorized_keys</code>.
      <InfoTip>Needs OpenSSH 10.6 or later. Safe against future quantum computers. GitHub doesn’t take it yet.</InfoTip>
    {:else}
      Add it to GitHub or a server’s <code>authorized_keys</code>.
    {/if}
  </p>
{:else if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <div class="sk"></div>
{/if}

<h2 class="group-title">Sign in</h2>
<div class="terminal">
  <div class="row">
    <span class="row-ico"><Icon name="terminal" /></span>
    <span class="row-text">
      <span>Run <code>tiffin ssh-agent</code></span>
      <span class="sub">SSH and git signing then ask for a touch</span>
    </span>
  </div>
</div>

<style>
  .caption { margin: 0 0 8px; }
  .terminal { background: #192e32; color: #fff; padding: 12px; border-radius: var(--r-lg); }
  .terminal .row-ico { color: #7de8cd; background: #28444b; }
  .terminal .sub { color: #b4ccc9; }
  .terminal code { color: #7de8cd; }
  .hint {
    margin: 8px 4px 0;
  }
  .seg {
    margin-bottom: 12px;
  }
  .sk {
    height: 64px;
    border-radius: var(--r);
    background: var(--surface-2);
  }
</style>
