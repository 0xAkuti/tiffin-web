<script lang="ts">
  // The SSH app: its public keys, for authorized_keys and for git signing.
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import { fingerprint, sshKeys, type SshKeys } from "../tiffin/ssh";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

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
  let copied = $state("");
  async function copy(line: string) {
    try {
      await navigator.clipboard.writeText(line);
      copied = line;
      setTimeout(() => { if (copied === line) copied = ""; }, 1600);
    } catch {
      toasts.show("Open the full public key to copy it manually.", "error");
    }
  }
</script>

{#if keys && key}
  <section class="group">
    <div class="tf-toolbar">
      <h2>Public key</h2>
      {#if keys.pq}
        <div class="seg" role="tablist" aria-label="Kind of key">
          <button role="tab" aria-selected={pq} onclick={() => (pq = true)}>Post-quantum</button>
          <button role="tab" aria-selected={!pq} onclick={() => (pq = false)}>Classic</button>
        </div>
      {/if}
    </div>
    <div class="identity">
      <span class="row-ico"><Icon name="key" size={22} /></span>
      <div>
        <strong>{key.split(" ")[0]}</strong>
        <code aria-label="Key fingerprint">{fingerprint(key)}</code>
      </div>
      <button class="btn primary" onclick={() => copy(key)}>
        <Icon name={copied === key ? "check" : "copy"} size={16} />
        {copied === key ? "Copied" : "Copy public key"}
      </button>
    </div>
    <p class="tf-note">
      {#if pq && keys.pq}
        Add this key to <code>authorized_keys</code> on OpenSSH 10.6 or later. Choose Classic for GitHub.
      {:else}
        Add this key to GitHub or your server’s <code>authorized_keys</code>.
      {/if}
    </p>
    <details class="tf-disclosure">
      <summary>Full public key</summary>
      <code class="full">{key}</code>
    </details>
  </section>
{:else if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <progress class="tf-progress" aria-label="Loading public keys"></progress>
{/if}

<h2 class="group-title">Sign in and sign commits</h2>
<CopyField value="tiffin ssh-agent" label="Command" />
<p class="tf-note">Run this command in your terminal. SSH and Git will ask for a touch on your Dabao.</p>

<style>
  .group { padding: clamp(14px, 3vw, 24px); }
  .tf-toolbar h2 { font-size: 1.15rem; }
  .seg button { height: 36px; }
  .identity { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .identity > div { flex: 1 1 170px; min-width: 0; overflow-wrap: anywhere; }
  .identity .btn { flex: 1 1 auto; max-width: 16rem; }
  .row-ico { width: 44px; height: 44px; background: var(--primary); color: var(--primary-ink); }
  .identity code, .full { display: block; font-size: .84rem; margin-top: 5px; user-select: all; }
  .identity code { color: var(--ink-2); }
  .tf-disclosure { border: 0; padding: 10px 0 0; border-top: 1px solid var(--line); border-radius: 0; }
  .full { max-height: 15rem; overflow: auto; }
  @media(max-width: 660px) { .identity .btn { flex-basis: 100%; max-width: none; } }
</style>
