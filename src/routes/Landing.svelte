<script lang="ts">
  import { session, RELAY } from "../lib/session.svelte";
  import { href } from "../lib/router.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import Board from "../lib/ui/Board.svelte";
  import CopyField from "../lib/ui/CopyField.svelte";
  import { isLinux, UDEV_COMMAND } from "../lib/platform";
  import { firmwareFlow } from "../lib/firmware.svelte";
  import HelpLink from "../lib/ui/HelpLink.svelte";

  const linux = isLinux();

</script>

{#snippet udev()}
  <div class="udev">
    <p>On Linux, run this once so the browser can use the Dabao, then replug it.</p>
    <CopyField value={UDEV_COMMAND} label="Command" wrap />
  </div>
{/snippet}

<section class="hero">
  <div class="art"><Board /></div>
  <h1>Your Dabao, in the browser</h1>
  <p class="lead muted">Install apps, use them, and keep your keys safe. Nothing to install.</p>

  {#if session.status === "unsupported"}
    <div class="callout warn note">
      <Icon name="alert" />
      <span>This browser doesn’t support USB devices. Use Chrome or Edge on a computer, or <a href={href("encrypt")}>encrypt a file</a> for a Dabao.</span>
    </div>
  {:else}
    <div class="cta">
      <button class="btn primary lg" onclick={() => session.connect()} disabled={session.status === "connecting"}>
        <Icon name="usb" />
        {session.status === "connecting" ? "Connecting…" : "Connect Dabao"}
      </button>
    </div>
    <p class="links small">
      <button class="link" onclick={() => firmwareFlow.start(true)}>Install Tiffin on a Dabao</button>
      <span aria-hidden="true">·</span>
      <a href={href("get")}>Browse apps</a>
      <span aria-hidden="true">·</span>
      <a href={href("encrypt")}>Encrypt a file</a>
      {#if RELAY}<span aria-hidden="true">·</span><button class="link" onclick={() => session.connectRelay()}>Dev relay</button>{/if}
    </p>
  {/if}

  {#if session.problem === "open"}
    <div class="help card" role="alert">
      <div class="callout danger"><Icon name="alert" /><span>{session.error}</span></div>
      {#if linux}
        {@render udev()}
        <p class="faint small">Rule already there? Another app or tab is using the Dabao.</p>
      {:else}
        <p class="muted">Another app or tab is probably using the Dabao. Close it and try again.</p>
      {/if}
      <p class="small"><HelpLink page="use/troubleshooting/#the-dabao-doesnt-show-up" text="More help" /></p>
    </div>
  {:else if session.problem === "notpicked"}
    <div class="help card">
      <h3>Dabao not in the list?</h3>
      <ul class="muted">
        <li>Use a data cable, and give it a few seconds to start.</li>
        <li>It shows up while it runs Tiffin, not in its bootloader.</li>
      </ul>
      {#if linux}{@render udev()}{/if}
      <p class="small"><HelpLink page="use/troubleshooting/#the-dabao-doesnt-show-up" text="More help" /></p>
    </div>
  {:else if session.error}
    <div class="callout danger note" role="alert"><Icon name="alert" /><span>{session.error}</span></div>
  {/if}
</section>

<style>
  .hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 14px;
    max-width: 560px;
    margin: 6vh auto 0;
  }
  .art {
    margin-bottom: 8px;
  }
  .art :global(svg) {
    width: min(220px, 56vw);
  }
  h1 {
    font-size: clamp(1.9rem, 5vw, 2.6rem);
    letter-spacing: -0.03em;
  }
  .lead {
    text-wrap: balance;
    font-size: 1.06rem;
    max-width: 30em;
  }
  .cta {
    margin-top: 10px;
  }
  .links {
    display: flex;
    gap: 8px;
    align-items: center;
    color: var(--ink-3);
  }
  .links a {
    color: var(--ink-2);
  }
  .note {
    text-align: left;
    margin-top: 8px;
  }
  .help {
    width: 100%;
    margin-top: 16px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    text-align: left;
  }
  .help ul {
    margin: 0;
    padding-left: 18px;
  }
  .udev {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
