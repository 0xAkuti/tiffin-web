<script lang="ts">
  // The SSH app: its public key, for authorized_keys and for git signing.
  import { base64 } from "@scure/base";
  import { session, message } from "../session.svelte";
  import { bytes, utf8, u32 } from "../tiffin/bytes";
  import type { AppView } from "../tiffin/core";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";

  let { app }: { app: AppView } = $props();

  let key = $state("");
  let error = $state("");

  const sshString = (b: Uint8Array) => bytes(u32(b.length).reverse(), b);

  $effect(() => {
    void app.key;
    session.tiffin.t
      .request(`${app.appId}@${app.key}`, Uint8Array.of(1))
      .then((r) => {
        if (r.length !== 65 || r[0] !== 0) throw new Error("No key yet: set up the Dabao first");
        key = `ssh-ed25519 ${base64.encode(bytes(sshString(utf8("ssh-ed25519")), sshString(r.slice(1, 33))))} dabao`;
      })
      .catch((e) => (error = message(e)));
  });
</script>

<h2 class="group-title">Public key</h2>
{#if key}
  <CopyField value={key} label="Public key" wrap />
  <p class="faint small hint">Add it to a server’s <code>authorized_keys</code> or your GitHub SSH keys.</p>
{:else if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <div class="sk"></div>
{/if}

<h2 class="group-title">Sign in</h2>
<div class="group">
  <div class="row">
    <span class="row-ico"><Icon name="terminal" /></span>
    <span class="row-text">
      <span>Run <code>tiffin ssh-agent</code></span>
      <span class="sub">Logins and git signatures then ask for a touch.</span>
    </span>
  </div>
</div>

<style>
  .hint {
    margin: 8px 4px 0;
  }
  .sk {
    height: 64px;
    border-radius: var(--r);
    background: var(--surface-2);
  }
</style>
