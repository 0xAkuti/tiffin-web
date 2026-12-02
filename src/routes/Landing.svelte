<script lang="ts">
  import { session, RELAY } from "../lib/session.svelte";
  import { href } from "../lib/router.svelte";
  import Icon from "../lib/ui/Icon.svelte";
  import Board from "../lib/ui/Board.svelte";
  import CopyField from "../lib/ui/CopyField.svelte";
  import { isLinux, UDEV_COMMAND } from "../lib/platform";

  const linux = isLinux();
</script>

{#snippet udev()}
  <div class="stack tight">
    <p>
      <strong>Linux lets the browser use the Dabao only with a permission rule.</strong>
      Run this once, then unplug the Dabao and plug it back in:
    </p>
    <CopyField value={UDEV_COMMAND} label="Command" wrap />
    <p class="faint small">It’s the rule <code>tiffin doctor --udev-rule</code> writes, if you use the Tiffin CLI.</p>
  </div>
{/snippet}

<section class="hero">
  <div class="intro">
    <p class="eyebrow">Tiffin for Dabao</p>
    <h1>Your Dabao’s apps, right in the browser.</h1>
    <p class="lead">
      Install apps, use them, and look after your keys. Every app runs sealed off from the others, and
      nothing secret happens without a touch on the Dabao.
    </p>

    {#if session.status === "unsupported"}
      <div class="notice warn">
        <Icon name="alert" />
        <div>
          <strong>This browser can’t reach USB devices.</strong>
          Open this page in Chrome, Edge or another Chromium browser on a computer. Firefox and Safari don’t
          support WebHID. You can still <a href={href("encrypt")}>encrypt a file for a Dabao</a> here.
        </div>
      </div>
    {:else}
      <div class="row cta">
        <button class="btn primary big" onclick={() => session.connect()} disabled={session.status === "connecting"}>
          <Icon name="usb" />
          {session.status === "connecting" ? "Connecting…" : "Connect your Dabao"}
        </button>
        <a class="btn ghost big" href={href("get")}>Browse apps</a>
      </div>
      {#if RELAY}
        <button class="linklike small dev" onclick={() => session.connectRelay()}>Development: use the dev server’s relay</button>
      {/if}
      <p class="faint small">Plug the Dabao in with USB and let it start, then pick it in the list your browser shows.</p>
    {/if}

    {#if session.problem === "open"}
      <div class="help card pad stack" role="alert">
        <div class="notice danger"><Icon name="alert" /><span>{session.error}</span></div>
        {#if linux}
          {@render udev()}
          <p class="muted small">Already set up? Then another program or tab is using the Dabao: close it and connect again.</p>
        {:else}
          <p>Another program or tab is probably using the Dabao (the Tiffin CLI, or this page in another tab). Close it and connect again.</p>
        {/if}
      </div>
    {:else if session.problem === "notpicked"}
      <div class="help card pad stack">
        <h3>Didn’t see your Dabao in the list?</h3>
        <ul class="tips">
          <li>Check it’s plugged in with a data cable, and give it a few seconds to start.</li>
          <li>It shows up only while it runs Tiffin, not while it waits in its bootloader.</li>
        </ul>
        {#if linux}{@render udev()}{/if}
      </div>
    {:else if session.error}
      <div class="notice danger" role="alert"><Icon name="alert" /><span>{session.error}</span></div>
    {/if}
  </div>
  <div class="art"><Board /></div>
</section>

<section class="features">
  <article>
    <span class="ico"><Icon name="grid" /></span>
    <h3>Each app in its own tin</h3>
    <p class="muted">Apps can’t read each other’s memory or keys, even a malicious one.</p>
  </article>
  <article>
    <span class="ico"><Icon name="hand" /></span>
    <h3>A touch to approve</h3>
    <p class="muted">Codes, signatures and decryptions wait for PB1 on the Dabao. PC1 refuses.</p>
  </article>
  <article>
    <span class="ico"><Icon name="key" /></span>
    <h3>Keys stay on the Dabao</h3>
    <p class="muted">This page only ever sees what an app chooses to answer.</p>
  </article>
  <article>
    <span class="ico"><Icon name="lock" /></span>
    <h3>Encrypt for any Dabao</h3>
    <p class="muted">No Dabao needed: <a href={href("encrypt")}>encrypt a file</a> with age for someone who has one.</p>
  </article>
</section>


<style>
  .hero {
    display: grid;
    gap: 32px;
    align-items: center;
    grid-template-columns: 1fr;
    padding: 4vh 0 32px;
  }
  @media (min-width: 860px) {
    .hero {
      grid-template-columns: 1.2fr 1fr;
      gap: 48px;
      padding-top: 8vh;
    }
  }
  .intro {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .eyebrow {
    color: var(--brand);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    font-size: 0.8rem;
  }
  h1 {
    font-size: clamp(2rem, 5vw, 3.1rem);
    letter-spacing: -0.025em;
    line-height: 1.08;
    text-wrap: balance;
  }
  .lead {
    font-size: 1.1rem;
    color: var(--ink-2);
    max-width: 36em;
  }
  .cta {
    margin-top: 6px;
  }
  .art {
    display: grid;
    place-items: center;
  }
  .features {
    display: grid;
    gap: 16px;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    margin: 24px 0;
  }
  .features article {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 20px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    margin-bottom: 6px;
    border-radius: 12px;
    background: var(--brand-soft);
    color: var(--brand);
  }
  .help {
    box-shadow: none;
  }
  .dev {
    align-self: flex-start;
  }
  .tight {
    gap: 8px;
  }
  .tips {
    margin: 0;
    padding-left: 20px;
    color: var(--ink-2);
  }
</style>
