<script lang="ts">
  // The Security key app. Browsers keep web pages away from security keys, so passkeys and the
  // PIN are managed in Chrome's own settings (or `tiffin passkeys`).
  import type { AppView } from "../tiffin/core";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { app: _app }: { app: AppView } = $props();
  const SETTINGS = "chrome://settings/securityKeys";

  async function copy() {
    try {
      await navigator.clipboard.writeText(SETTINGS);
      toasts.show("Link copied. Paste it in the address bar.");
    } catch {
      toasts.show("Copy the settings address manually.", "error");
    }
    // (a link or window.open to chrome:// is blocked for web pages: it would do nothing)
  }
</script>

<div class="group tf-list">
  <div class="row">
    <span class="row-ico ok"><Icon name="shield" /></span>
    <span class="row-text">
      <span>Ready for websites</span>
      <span class="sub">Choose “security key” when a site asks you to sign in.</span>
    </span>
    <a class="btn" href="https://webauthn.io" target="_blank" rel="noopener">Try it <Icon name="external" size={14} /></a>
  </div>
  <div class="row">
    <span class="row-ico"><Icon name="key" /></span>
    <span class="row-text">
      <span>Passkeys and PIN</span>
      <span class="sub">Paste <code>{SETTINGS}</code> into Chrome’s address bar.</span>
    </span>
    <button class="btn" onclick={copy}><Icon name="copy" size={15} /> Copy settings link</button>
  </div>
</div>

<style>
  .row { padding: 18px; }
  .ok { background: var(--ok-soft); color: var(--ok); }
  code { user-select: all; }
  @media(max-width: 580px) {
    .row { display: grid; grid-template-columns: auto 1fr; align-items: start; padding: 16px; }
    .btn { grid-column: 2; justify-self: start; }
  }
</style>
