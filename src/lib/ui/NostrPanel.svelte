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
  import InfoTip from "./InfoTip.svelte";
  import { toasts } from "./toast.svelte";
  import { attention } from "../attention.svelte";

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
    void attention.allow();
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
      toasts.show("App connected");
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
      toasts.show("Relay addresses start with wss://", "error");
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

<div class="group signer">
  <div class="row">
    <span class="row-ico"><Icon name="broadcast" /></span>
    <span class="row-text">
      <span>
        Remote signer
        <InfoTip label="About remote signing">Nostr apps send requests through relays. Touch PB1 to approve each one, or hold it for 2 seconds to approve all for 5 minutes.</InfoTip>
      </span>
      <span class="sub">
        {#if ns.running}
          <span class="dot" class:up={relaysUp > 0}></span>
          {relaysUp ? `Connected to ${relaysUp} of ${Object.keys(ns.relays).length} relays` : "Connecting…"}
        {:else}
          Works while this tab is open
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
  <p class="label">
    Paste this into your Nostr app’s bunker login
    <InfoTip label="About bunker addresses">Each address works for one app. A new one appears after an app connects.</InfoTip>
  </p>
  <CopyField value={ns.uri} label="Bunker address" wrap />

  <form
    class="connect"
    onsubmit={(e) => {
      e.preventDefault();
      void connect();
    }}
  >
    <label class="label" for="nc">Or paste a <code>nostrconnect://</code> link from the app</label>
    <div class="line">
      <input id="nc" type="text" bind:value={connectUri} placeholder="nostrconnect://…" autocomplete="off" spellcheck="false" />
      <button class="btn" disabled={!connectUri.startsWith("nostrconnect://")}>Connect</button>
    </div>
  </form>
{/if}

<h2 class="group-title">
  Public key
  <InfoTip>Made from your recovery phrase (NIP-06), so other apps with that phrase show the same key. The private key never leaves the Dabao.</InfoTip>
</h2>
{#if npubText}
  <CopyField value={npubText} label="Public key" wrap />
{:else if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else}
  <div class="sk"></div>
{/if}

{#if clients.length}
  <h2 class="group-title">Connected apps</h2>
  <div class="group">
    {#each clients as [key, c] (key)}
      <div class="row">
        <span class="row-ico"><Icon name="link" /></span>
        <span class="row-text">
          <span>{c.name ?? `App ${key.slice(0, 8)}`}</span>
          <span class="sub">Connected {new Date(c.since * 1000).toLocaleDateString()}</span>
        </span>
        <span class="row-end"><button class="btn sm" onclick={() => ns.forget(key)}>Forget</button></span>
      </div>
    {/each}
  </div>
{/if}

{#if ns.activity.length}
  <h2 class="group-title">Activity</h2>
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

<details class="tf-disclosure more">
  <summary>Relays</summary>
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
        }}><Icon name="pencil" size={14} /> Edit relays</button
      >
      <button class="btn sm" onclick={() => ns.renew()}><Icon name="refresh" size={14} /> New address</button>
    </div>
    <p class="faint small">A new address disconnects all apps.</p>
  {/if}
</details>

<style>
  .signer .row { padding: 20px 16px; }
  .signer .row-ico {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    color: light-dark(#812790, #e1a3ef);
    background: light-dark(#f5e5fb, #40234c);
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
