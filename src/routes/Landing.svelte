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

<section class="welcome">
  <div class="connect card">
    <div class="art dot-field">
      <div class="photo"><Board /></div>
      <span class="caption"><span>Baochip Dabao</span><span>USB-C</span></span>
    </div>
    <div class="intro">
      <p class="status" role="status">
        <span class="dot"></span>
        {session.status === "unsupported" ? "USB unavailable" : session.status === "connecting" ? "Connecting…" : "Not connected"}
      </p>
      <h1>Connect your Dabao</h1>
      {#if session.status === "unsupported"}
        <div class="callout warn">
          <Icon name="alert" />
          <span>This browser doesn’t support USB devices. Use Chrome or Edge on a computer to connect your Dabao.</span>
        </div>
      {:else}
        <p class="lead muted">Plug in your board with a USB data cable. Choose your Dabao in the browser to manage apps and keys.</p>
        <button class="btn primary lg" onclick={() => session.connect()} disabled={session.status === "connecting"}>
          <Icon name="usb" size={20} />
          {session.status === "connecting" ? "Connecting…" : "Connect Dabao"}
        </button>
      {/if}
    </div>
  </div>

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

  <nav class="links" aria-label="More options">
    {#if session.status !== "unsupported"}
      <button class="card install" onclick={() => firmwareFlow.start(true)}>
        <span class="ico"><Icon name="download" size={20} /></span>
        <span><strong>Install Tiffin on a Dabao</strong><span class="muted">Set up a new board</span></span>
        <Icon name="next" size={18} />
      </button>
    {/if}
    <a class="card" href={href("get")}>
      <span class="ico"><Icon name="grid" size={20} /></span>
      <span><strong>Browse apps</strong><span class="muted">Explore the app catalog</span></span>
      <Icon name="next" size={18} />
    </a>
    <a class="card encrypt" href={href("encrypt")}>
      <span class="ico"><Icon name="lock" size={20} /></span>
      <span><strong>Encrypt a file</strong><span class="muted">Use a recipient’s public key</span></span>
      <Icon name="next" size={18} />
    </a>
  </nav>

  {#if RELAY && session.status !== "unsupported"}
    <button class="link relay" onclick={() => session.connectRelay()}>Dev relay</button>
  {/if}
</section>

<style>
  .welcome {
    max-width: 980px;
    margin: clamp(0px, 16vh - 60px, 110px) auto 0;
  }
  .connect {
    display: grid;
    grid-template-columns: 47% 1fr;
    overflow: clip;
    border-radius: var(--r-xl);
    box-shadow: var(--shadow);
  }
  .art {
    position: relative;
    display: grid;
    place-items: center;
    background-color: #103c38;
    --grid-dot: #51827a;
    padding: 21% 10% 24%;
    overflow: clip;
  }
  .photo {
    transform: rotate(-16deg);
    filter: drop-shadow(0 16px 10px #001c1a70);
  }
  .art .caption {
    position: absolute;
    inset: auto 24px 20px;
    display: flex;
    justify-content: space-between;
    color: #c6ded3;
  }
  .art .caption span:first-child::before {
    content: "";
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 9px;
    background: #ff753c;
  }
  .intro {
    justify-content: center;
    padding: clamp(28px, 4vw, 52px);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
  }
  .status {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink-3);
    font: 550 12px var(--mono);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .dot {
    box-shadow: 0 0 0 4px var(--surface-2);
    margin-left: 4px;
    background: var(--signal);
  }
  h1 {
    font-size: clamp(2rem, 3.2vw, 2.6rem);
    letter-spacing: -0.05em;
    font-weight: 680;
    line-height: 1.08;
    max-width: 12ch;
  }
  .lead {
    font-size: 1rem;
    line-height: 1.6;
  }
  .btn {
    margin-top: 8px;
    --h: 48px;
    width: 100%;
    border-radius: 10px;
    gap: 10px;
  }
  .links {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 18px;
    margin-top: 20px;
  }
  .links > :is(a, button) {
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
    text-decoration: none;
    padding: 20px 16px;
    transition: border-color .15s, box-shadow .15s;
  }
  .links > :is(a, button):hover {
    border-color: var(--brand);
    box-shadow: var(--shadow);
  }
  .links strong {
    display: block;
    font-size: .94rem;
    letter-spacing: -0.02em;
    font-weight: 620;
  }
  .links .ico {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    flex: none;
    border-radius: var(--r);
    background: var(--brand-soft);
    color: var(--brand);
  }
  .links > :is(a, button) > :global(svg) {
    margin-left: auto;
    flex: none;
    color: var(--ink-3);
  }
  .install .ico {
    background: color-mix(in srgb, var(--signal) 12%, var(--surface));
    color: var(--signal-ink);
  }
  .encrypt .ico {
    background: light-dark(#ebe9fd, #302a48);
    color: light-dark(#5145a4, #c1b6ff);
  }
  @media (max-width: 950px) {
    .links { grid-auto-flow: row; gap: 12px; }
    .links > :is(a, button) { padding: 12px 16px; }
  }
  .relay {
    display: block;
    margin: 20px auto;
  }
  @media (max-width: 760px) {
    .welcome {
      max-width: 500px;
      margin-top: 0;
    }
    .connect, .links {
      grid-template-columns: 1fr;
    }
    .art {
      padding: 42px max(32px, 50% - 122px) 60px;
    }
    .art .caption {
      inset: auto 16px 12px;
      font-size: .63rem;
    }
    .intro {
      padding: 24px 20px;
      align-items: center;
      text-align: center;
      gap: 14px;
    }
    h1 {
      font-size: 1.9rem;
      max-width: none;
    }
    .lead {
      font-size: .94rem;
    }
    .links {
      gap: 12px;
      margin-top: 14px;
    }
    .links > :is(a, button) {
      gap: 12px;
      font-size: .86rem;
      padding: 14px;
    }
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
