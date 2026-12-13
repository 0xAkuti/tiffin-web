<script lang="ts">
  // The Security key app. Browsers keep web pages away from security keys, so passkeys and the
  // PIN are managed in Chrome's own settings (or `tiffin passkeys`).
  import type { AppView } from "../tiffin/core";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { app: _app }: { app: AppView } = $props();
  const SETTINGS = "chrome://settings/securityKeys";

  async function copy() {
    await navigator.clipboard.writeText(SETTINGS).catch(() => undefined);
    toasts.show("Link copied. Paste it in the address bar.");
    // (a link or window.open to chrome:// is blocked for web pages: it would do nothing)
  }
</script>

<div class="key">
  <div class="row card">
    <span class="row-ico ok"><Icon name="shield" /></span>
    <span class="row-text">
      <span>Ready for websites</span>
      <span class="sub">Choose “security key” when a site asks</span>
    </span>
    <span class="row-end"><a class="btn sm" href="https://webauthn.io" target="_blank" rel="noopener">Try it <Icon name="external" size={14} /></a></span>
  </div>
  <button class="row card" onclick={copy}>
    <span class="row-ico"><Icon name="key" /></span>
    <span class="row-text">
      <span>Passkeys and PIN</span>
      <span class="sub">Manage in Chrome settings</span>
    </span>
    <span class="row-end">Copy settings link <Icon name="copy" size={16} /></span>
  </button>
</div>

<style>
  .key { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); }
  .key .row { align-items: flex-start; flex-direction: column; padding: 24px; gap: 16px; }
  .key .row-ico { width: 44px; height: 44px; border-radius: 14px; }
  .key .row-text { font-size: 1.1rem; gap: 4px; }
  .key .row-end { min-height: 32px; color: var(--brand); font-size: .88rem; }
  .ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
</style>
