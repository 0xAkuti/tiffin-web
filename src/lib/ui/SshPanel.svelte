<script lang="ts">
  // The SSH app: its public key, for authorized_keys and for git signing.
  import { base64 } from "@scure/base";
  import { session, message } from "../session.svelte";
  import { bytes, utf8, u32 } from "../tiffin/bytes";
  import type { AppView } from "../tiffin/core";
  import CopyField from "./CopyField.svelte";

  let { app }: { app: AppView } = $props();

  let key = $state("");
  let error = $state("");

  const sshString = (b: Uint8Array) => bytes(u32be(b.length), b);
  function u32be(n: number) {
    return u32(n).reverse();
  }

  $effect(() => {
    void app.key;
    session.tiffin.t
      .request(`${app.appId}@${app.key}`, Uint8Array.of(1))
      .then((r) => {
        if (r.length !== 65 || r[0] !== 0) throw new Error("The SSH app gave no key (is the Dabao set up?)");
        key = `ssh-ed25519 ${base64.encode(bytes(sshString(utf8("ssh-ed25519")), sshString(r.slice(1, 33))))} dabao`;
      })
      .catch((e) => (error = message(e)));
  });
</script>

<section class="card pad stack">
  <h2>Your SSH key</h2>
  {#if key}
    <p class="muted">Add this line to <code>~/.ssh/authorized_keys</code> on a server, or to GitHub’s SSH keys. The private key never leaves the Dabao.</p>
    <CopyField value={key} label="Public key" />
    <h3>Log in with it</h3>
    <p class="muted small">
      SSH reaches the Dabao through an agent on your computer: run <code>tiffin ssh-agent</code> (from the Tiffin CLI) and every login or
      git signature asks for a touch.
    </p>
  {:else if error}
    <div class="notice danger"><span>{error}</span></div>
  {:else}
    <p class="muted">Asking the Dabao…</p>
  {/if}
</section>
