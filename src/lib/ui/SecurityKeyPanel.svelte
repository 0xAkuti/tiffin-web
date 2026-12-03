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
    toasts.show("Copied: paste it in the address bar");
    // (a link or window.open to chrome:// is blocked for web pages: it would do nothing)
  }
</script>

<div class="group">
  <div class="row">
    <span class="row-ico ok"><Icon name="shield" /></span>
    <span class="row-text">
      <span>Ready for websites</span>
      <span class="sub">Choose “security key” or “passkey” when signing in, then touch PB1.</span>
    </span>
    <span class="row-end"><a class="btn sm" href="https://webauthn.io" target="_blank" rel="noopener">Try it <Icon name="external" size={14} /></a></span>
  </div>
  <button class="row" onclick={copy}>
    <span class="row-ico"><Icon name="key" /></span>
    <span class="row-text">
      <span>Passkeys and PIN</span>
      <span class="sub">In Chrome’s settings, <code>{SETTINGS}</code>. Websites can’t open Chrome’s own pages: copy it and paste it in the address bar.</span>
    </span>
    <span class="row-end"><Icon name="copy" size={16} /></span>
  </button>
</div>

<style>
  .ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
</style>
