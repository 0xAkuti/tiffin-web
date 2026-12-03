<script lang="ts">
  // The passwords app: logins on the Dabao, each password shown or copied after a touch, new
  // ones made by the Dabao's random number generator (tiffin docs/passwords.md).
  import { onDestroy } from "svelte";
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import { byteLength, DIGITS, LOWER, MAX_NAME, MAX_PASSWORD, MAX_USER, MIN_LENGTH, Passwords, SYMBOLS, UPPER, type Login } from "../tiffin/passwords";
  import CopyField from "./CopyField.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";
  import Menu from "./Menu.svelte";
  import { toasts } from "./toast.svelte";

  let { app }: { app: AppView } = $props();

  const pw = $derived(new Passwords(session.tiffin.t, `${app.appId}@${app.key}`));

  let logins = $state<Login[]>([]);
  let loaded = $state(false);
  let error = $state("");
  let query = $state("");
  let busy = $state("");
  /** a shown password, by login name, until it hides again */
  let shown = $state<{ name: string; password: string } | null>(null);
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  const visible = $derived(
    query.trim() ? logins.filter((l) => (l.name + " " + l.user).toLowerCase().includes(query.trim().toLowerCase())) : logins,
  );

  async function load() {
    try {
      logins = (await pw.list()).sort((a, b) => a.name.localeCompare(b.name));
      error = "";
    } catch (e) {
      error = message(e);
    } finally {
      loaded = true;
    }
  }

  $effect(() => {
    void app.key;
    void load();
  });

  onDestroy(() => clearTimeout(hideTimer));

  /** Asks the Dabao for a login's password: it waits for a touch, unless the app is unlocked. */
  async function fetchPassword(l: Login): Promise<string | null> {
    busy = l.name;
    if (!app.touchLeft) session.touch = { what: `Show ${l.name}`, hold: false };
    try {
      return (await pw.show(l.name)).password;
    } catch (e) {
      toasts.show(message(e), "error");
      return null;
    } finally {
      session.touch = null;
      busy = "";
      void session.refresh();
    }
  }

  async function show(l: Login) {
    if (shown?.name === l.name) {
      shown = null;
      return;
    }
    const p = await fetchPassword(l);
    if (p === null) return;
    shown = { name: l.name, password: p };
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (shown = null), 30_000);
  }

  async function copy(l: Login) {
    const p = shown?.name === l.name ? shown.password : await fetchPassword(l);
    if (p === null) return;
    try {
      await navigator.clipboard.writeText(p);
      toasts.show("Password copied");
    } catch {
      shown = { name: l.name, password: p };
    }
  }

  // --- new login ---

  let adding = $state(false);
  let name = $state("");
  let user = $state("");
  let own = $state(false);
  let ownPassword = $state("");
  let length = $state(20);
  let digits = $state(true);
  let symbols = $state(true);
  let made = $state("");
  let saving = $state(false);

  const nameTaken = $derived(logins.some((l) => l.name === name.trim()));
  const formError = $derived(
    !name.trim()
      ? ""
      : byteLength(name.trim()) > MAX_NAME
        ? "Name is too long"
        : nameTaken
          ? "You already have a login with this name"
          : byteLength(user) > MAX_USER
            ? "Username is too long"
            : own && byteLength(ownPassword) > MAX_PASSWORD
              ? "Password is too long"
              : "",
  );
  const canSave = $derived(!!name.trim() && !formError && (!own || ownPassword.length > 0));

  function newLogin() {
    name = user = ownPassword = made = "";
    own = false;
    adding = true;
  }

  async function save() {
    saving = true;
    try {
      const n = name.trim();
      const how = own ? { password: ownPassword } : { length, classes: LOWER | UPPER | (digits ? DIGITS : 0) | (symbols ? SYMBOLS : 0) };
      const p = await pw.add(n, user.trim(), how);
      ownPassword = "";
      await load();
      if (own) {
        adding = false;
        toasts.show(`${n} saved`);
      } else {
        made = p;
      }
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      saving = false;
    }
  }

  // --- remove ---

  let removing = $state<Login | null>(null);

  async function remove() {
    const l = removing;
    if (!l) return;
    removing = null;
    session.touch = { what: `Remove ${l.name}`, hold: false };
    try {
      await pw.remove(l.name);
      if (shown?.name === l.name) shown = null;
      toasts.show(`${l.name} removed`);
      await load();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      session.touch = null;
    }
  }
</script>

<div class="bar">
  {#if logins.length > 4}
    <input type="search" placeholder="Search" bind:value={query} aria-label="Search logins" />
  {:else}
    <h2 class="group-title">
      Logins
      <InfoTip>Logins are kept on the Dabao and never on this computer. Hold PB1 for 2 seconds to show passwords without a touch for 5 minutes.</InfoTip>
    </h2>
  {/if}
  <button class="btn primary" onclick={newLogin}><Icon name="plus" size={16} /> New login</button>
</div>

{#if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{:else if loaded && !logins.length}
  <div class="empty card">
    <Icon name="password" size={28} />
    <h2>No logins yet</h2>
    <p class="muted">Your Dabao makes strong passwords and keeps them.</p>
  </div>
{:else if loaded}
  <div class="group">
    {#each visible as l (l.name)}
      {@const open = shown?.name === l.name}
      <div class="row">
        <span class="row-ico initial" aria-hidden="true">{l.name.slice(0, 1).toUpperCase()}</span>
        <span class="row-text">
          <span>{l.name}</span>
          {#if open}
            <code class="secret">{shown?.password}</code>
          {:else if l.user}
            <span class="sub">{l.user}</span>
          {/if}
        </span>
        <span class="row-end">
          {#if busy === l.name}<span class="spinner" aria-label="Waiting for the Dabao"></span>{/if}
          <button class="btn sm icon" onclick={() => show(l)} disabled={!!busy} aria-label="{open ? 'Hide' : 'Show'} {l.name} password">
            <Icon name={open ? "eye-off" : "eye"} size={15} />
          </button>
          <button class="btn sm icon" onclick={() => copy(l)} disabled={!!busy} aria-label="Copy {l.name} password">
            <Icon name="copy" size={15} />
          </button>
          <Menu
            label="More for {l.name}"
            items={[
              ...(l.user
                ? [{ label: "Copy username", icon: "users", onselect: () => navigator.clipboard.writeText(l.user).then(() => toasts.show("Username copied")) }]
                : []),
              { label: "Remove", icon: "trash", danger: true, onselect: () => (removing = l) },
            ]}
          />
        </span>
      </div>
    {:else}
      <div class="row"><span class="row-text muted">No matches</span></div>
    {/each}
  </div>
{:else}
  <div class="sk"></div>
{/if}

<Dialog bind:open={adding} title={made ? "Login saved" : "New login"} subtitle={made ? "Use this password when the site asks for a new one." : ""}>
  {#if made}
    <CopyField value={made} label="Password" />
  {:else}
    <div class="form">
      <label class="field">
        Name
        <input type="text" bind:value={name} placeholder="e.g. GitHub" autocomplete="off" spellcheck="false" />
      </label>
      <label class="field">
        Username
        <input type="text" bind:value={user} placeholder="Optional" autocomplete="off" spellcheck="false" autocapitalize="off" />
      </label>
      <div class="seg" role="tablist" aria-label="Where the password comes from">
        <button role="tab" aria-selected={!own} onclick={() => (own = false)}>Make one</button>
        <button role="tab" aria-selected={own} onclick={() => (own = true)}>Use my own</button>
      </div>
      {#if own}
        <label class="field">
          Password
          <input type="password" bind:value={ownPassword} autocomplete="off" />
        </label>
      {:else}
        <label class="field">
          <span class="len">Length <span class="faint">{length}</span></span>
          <input type="range" min={MIN_LENGTH} max={MAX_PASSWORD} bind:value={length} />
        </label>
        <div class="checks">
          <label><input type="checkbox" bind:checked={digits} /> Numbers</label>
          <label><input type="checkbox" bind:checked={symbols} /> Symbols</label>
        </div>
      {/if}
      {#if formError}<p class="small err">{formError}</p>{/if}
    </div>
  {/if}
  {#snippet actions()}
    {#if made}
      <button class="btn primary" onclick={() => (adding = false)}>Done</button>
    {:else}
      <button class="btn" onclick={() => (adding = false)}>Cancel</button>
      <button class="btn primary" onclick={save} disabled={!canSave || saving}>{saving ? "Saving…" : "Save"}</button>
    {/if}
  {/snippet}
</Dialog>

<Dialog open={!!removing} title="Remove {removing?.name ?? ''}?" subtitle="Its password is deleted from the Dabao." onclose={() => (removing = null)}>
  {#snippet actions()}
    <button class="btn" onclick={() => (removing = null)}>Cancel</button>
    <button class="btn danger solid" onclick={remove}>Remove</button>
  {/snippet}
</Dialog>

<style>
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }
  .bar .group-title {
    margin: 0 4px;
  }
  .bar input {
    max-width: 320px;
  }
  .initial {
    font-weight: 650;
    background: var(--brand-soft);
    color: var(--brand);
  }
  .secret {
    font-size: 0.9rem;
    overflow-wrap: anywhere;
    user-select: all;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 40px 20px;
    text-align: center;
    color: var(--ink-3);
  }
  .empty h2 {
    color: var(--ink);
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .form .seg {
    align-self: flex-start;
  }
  .len {
    display: flex;
    justify-content: space-between;
  }
  input[type="range"] {
    accent-color: var(--brand);
  }
  .checks {
    display: flex;
    gap: 18px;
  }
  .checks label {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .err {
    color: var(--danger);
  }
  .sk {
    height: 112px;
    border-radius: var(--r-lg);
    background: var(--surface-2);
  }
  .spinner {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid var(--line-strong);
    border-top-color: var(--ink-2);
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
