<script lang="ts">
  // The Nostr app: its key (npub), and a remote signer (NIP-46) in this tab that Nostr apps
  // log in with. The signer is app-wide (nostr.svelte.ts): it keeps going on other pages.
  import { message } from "../session.svelte";
  import { nostrSigner as ns } from "../nostr.svelte";
  import { describeKind, npub } from "../tiffin/nostr";
  import { fromHex } from "../tiffin/bytes";
  import type { AppView } from "../tiffin/core";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { app }: { app: AppView } = $props();

  let error = $state("");
  let connectUri = $state("");
  let relayText = $state("");
  let editingRelays = $state(false);
  let starting = $state(false);

  const npubText = $derived(ns.pubkey ? npub(fromHex(ns.pubkey)) : "");
  const clients = $derived(Object.entries(ns.clients).sort((a, b) => b[1].since - a[1].since));
  const relaysUp = $derived(Object.values(ns.relays).filter(Boolean).length);

  $effect(() => {
    void app.key;
    ns.open().catch((e) => (error = message(e)));
  });

  async function start() {
    starting = true;
    try {
      if (!(await ns.open())) throw new Error("The Nostr app isn’t running");
      ns.start();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      starting = false;
    }
  }

  async function connect() {
    try {
      if (!(await ns.open())) throw new Error("The Nostr app isn’t running");
      ns.connect(connectUri);
      connectUri = "";
      toasts.show("Connected: the app can ask the Dabao to sign now");
    } catch (e) {
      toasts.show(message(e), "error");
    }
  }

  function saveRelays() {
    const list = relayText
      .split(/[\s,]+/)
      .map((r) => r.trim())
      .filter(Boolean);
    if (!list.length || list.some((r) => !/^wss?:\/\/[^\s/]+/.test(r))) {
      toasts.show("Relays are wss:// addresses", "error");
      return;
    }
    ns.setRelays([...new Set(list)]);
    editingRelays = false;
  }

  const ago = (t: number) => {
    const s = Math.round((Date.now() - t) / 1000);
    return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(t).toLocaleTimeString();
  };
  const what = (a: { method: string; detail: string }) =>
    a.method === "sign_event"
      ? `Signed ${describeKind(Number(a.detail.replace("kind ", "")))}`
      : a.method === "nip44_encrypt"
        ? "Encrypted a message"
        : a.method === "nip44_decrypt"
          ? "Decrypted a message"
          : a.method === "connect"
            ? "Connected"
            : a.method === "get_public_key"
              ? "Read your public key"
              : a.method;
</script>

<h2 class="group-title">Your Nostr public key</h2>
{#if npubText}
  <CopyField value={npubText} label="Public key" wrap />
  <p class="faint small hint">
    Share it so people can find and follow you. It belongs to a private key made from your recovery phrase (NIP-06), so Nostr apps that take a recovery phrase make the same one. The private key never leaves the Dabao.
  </p>
{:else if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <div class="sk"></div>
{/if}

<h2 class="group-title">Use it in Nostr apps</h2>
<div class="group">
  <div class="row">
    <span class="row-ico"><Icon name="broadcast" /></span>
    <span class="row-text">
      <span>Signer in this tab</span>
      <span class="sub">
        {#if ns.running}
          <span class="dot" class:up={relaysUp > 0}></span>
          {relaysUp ? `Listening on ${relaysUp} of ${Object.keys(ns.relays).length} relays` : "Connecting to relays…"}
        {:else}
          Nostr apps send it what to sign; the Dabao signs after a touch. Keep this tab open.
        {/if}
      </span>
    </span>
    <span class="row-end">
      {#if ns.running}
        <button class="btn" onclick={() => ns.stop()}>Stop</button>
      {:else}
        <button class="btn primary" onclick={start} disabled={starting || !ns.pubkey}>Start</button>
      {/if}
    </span>
  </div>
</div>

{#if ns.running}
  <p class="label">Log in to a Nostr app with a remote signer (“bunker”) and paste this address:</p>
  <CopyField value={ns.uri} label="Bunker address" wrap />
  <p class="faint small hint">It works for one app: after an app connects, a new address shows here for the next.</p>

  <form
    class="connect"
    onsubmit={(e) => {
      e.preventDefault();
      void connect();
    }}
  >
    <label class="label" for="nc">Or, if the app shows a <code>nostrconnect://</code> address, paste it here:</label>
    <div class="line">
      <input id="nc" type="text" bind:value={connectUri} placeholder="nostrconnect://…" autocomplete="off" spellcheck="false" />
      <button class="btn" disabled={!connectUri.startsWith("nostrconnect://")}>Connect</button>
    </div>
  </form>
{/if}

<div class="callout touch">
  <Icon name="pointer" />
  <span>
    Every signature and decryption waits for a touch of PB1. Hold it for 2 seconds to approve the next 5 minutes at once (likes,
    follows and relay logins add up); touch PC1 to lock again.
  </span>
</div>

{#if clients.length}
  <h2 class="group-title">Connected apps</h2>
  <div class="group">
    {#each clients as [key, c] (key)}
      <div class="row">
        <span class="row-ico"><Icon name="link" /></span>
        <span class="row-text">
          <span>{c.name ?? `App ${key.slice(0, 8)}`}</span>
          <span class="sub">Since {new Date(c.since * 1000).toLocaleDateString()} · {c.how === "secret" ? "bunker address" : "nostrconnect"}</span>
        </span>
        <span class="row-end"><button class="btn sm" onclick={() => ns.forget(key)}>Forget</button></span>
      </div>
    {/each}
  </div>
{/if}

{#if ns.activity.length}
  <h2 class="group-title">Recent requests</h2>
  <div class="group">
    {#each ns.activity as a (a.at + a.method + a.client)}
      <div class="row">
        <span class="row-ico" class:bad={!a.ok}><Icon name={a.ok ? "check" : "x"} /></span>
        <span class="row-text">
          <span>{a.ok ? what(a) : `${what(a)}: ${a.error}`}</span>
          <span class="sub">{ns.clients[a.client]?.name ?? `App ${a.client.slice(0, 8)}`} · {ago(a.at)}</span>
        </span>
      </div>
    {/each}
  </div>
{/if}

<details class="more">
  <summary>Relays and the signer’s address</summary>
  {#if editingRelays}
    <textarea rows="3" bind:value={relayText}></textarea>
    <div class="line">
      <button class="btn" onclick={() => (editingRelays = false)}>Cancel</button>
      <button class="btn primary" onclick={saveRelays}>Save</button>
    </div>
  {:else}
    <ul>
      {#each ns.relayList as r (r)}<li><code>{r}</code>{#if ns.running}<span class="dot" class:up={ns.relays[r]}></span>{/if}</li>{/each}
    </ul>
    <div class="line">
      <button
        class="btn sm"
        onclick={() => {
          relayText = ns.relayList.join("\n");
          editingRelays = true;
        }}><Icon name="pencil" size={14} /> Change relays</button
      >
      <button class="btn sm" onclick={() => ns.renew()}><Icon name="refresh" size={14} /> New signer address</button>
    </div>
    <p class="faint small">
      A new address forgets every connected app. The signer’s own key (for talking to apps) is kept in this browser; your Nostr key
      stays on the Dabao. Also on the command line: <code>tiffin nostr signer</code>.
    </p>
  {/if}
</details>

<style>
  .hint {
    margin: 8px 4px 0;
  }
  .sk {
    height: 64px;
    border-radius: var(--r);
    background: var(--surface-2);
  }
  .label {
    font-size: 0.85rem;
    color: var(--ink-3);
    margin: 14px 4px 6px;
    display: block;
  }
  .connect {
    margin-top: 6px;
  }
  .line {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 8px;
  }
  .line input {
    flex: 1 1 220px;
    min-width: 0;
  }
  .touch {
    margin-top: 18px;
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--line-strong);
    margin: 0 6px 1px 6px;
  }
  .dot.up {
    background: var(--ok);
  }
  .bad {
    color: var(--danger);
  }
  .more {
    margin-top: 22px;
  }
  .more summary {
    cursor: pointer;
    color: var(--ink-3);
    font-size: 0.9rem;
  }
  .more ul {
    margin: 8px 0;
    padding-left: 18px;
  }
  textarea {
    width: 100%;
    margin-top: 8px;
    font-family: var(--mono, monospace);
  }
</style>
