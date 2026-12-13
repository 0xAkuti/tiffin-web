<script lang="ts">
  import AppIcon from "../../src/lib/ui/AppIcon.svelte";
  import Board from "../../src/lib/ui/Board.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import { TIFFIN_DEVELOPER } from "../../src/lib/tiffin/official";

  const examples = [
    { name: "Sign in", app: "fido", title: "Security key", task: "Sign in to GitHub", result: "Signed in with your passkey" },
    { name: "Get a code", app: "totp", title: "Authenticator", task: "Show a two-factor code", result: "Example code · 246 810" },
    { name: "Sign a commit", app: "ssh", title: "SSH key", task: "Sign a Git commit", result: "Commit signed with your SSH key" },
  ];
  let example = $state.raw(examples[0]);
  let answer = $state<"yes" | "no" | null>(null);
</script>

<section class="demo" id="demo" aria-label="Interactive demo">
  <div class="wrap layout">
    <div class="copy">
      <p class="caption"><span></span> Interactive demo</p>
      <h2>A touch decides.</h2>
      <p>On a real Dabao, you touch a pin to answer a request. Try the highlighted pins in this simulation.</p>
      <div class="options" role="group" aria-label="Example request">
        {#each examples as e}
          <button aria-pressed={e === example} onclick={() => { example = e; answer = null; }}>{e.name}</button>
        {/each}
      </div>
      <div class="request" aria-live="polite">
        <AppIcon appId={"io.github.0xakuti.tiffin." + example.app} devKey={TIFFIN_DEVELOPER} title={example.title} size={46}/>
        <div>
          <strong>{answer === "no" ? "Request refused" : answer ? example.result : example.task}</strong>
          <p>{example.title} · {answer ? "Demo complete" : "Waiting for touch"}</p>
        </div>
        {#if answer}
          <button class="repeat" aria-label="Repeat demo" onclick={() => answer = null}><Icon name="refresh" /></button>
        {/if}
      </div>
    </div>
    <div class="sim dot-field">
      <div class="device">
        <Board />
        {#each ["yes","no"] as response}
          {@const approve = response === "yes"}
          <button class="pin" class:approve class:selected={answer === response}
            disabled={answer !== null} onclick={() => answer = approve ? "yes" : "no"}>
            <span>{approve ? "PB1 · Approve" : "PC1 · Refuse"}</span>
          </button>
        {/each}
      </div>
    </div>
  </div>
</section>

<style>
  .demo {
    background: #102f2d;
    color: #fffdf6;
    --grid-dot: #57756f;
    scroll-margin-top: 78px;
  }
  .layout { display: grid; align-items: center; grid-template-columns: 1fr 1.1fr; gap: 7%; }
  .copy { max-width: 470px; }
  .caption { color: #bfdbd3; display: flex; align-items: center; gap: 10px; }
  .caption span { display: block; width: 7px; height: 7px; background: #ff7441; border-radius: 50%; }
  h2 { font-size: clamp(36px,4vw,54px); letter-spacing: -.05em; margin: 14px 0; }
  h2 + p { color: #d3ded8; font-size: 17px; line-height: 1.6; }
  button { background: none; border: 0; color: inherit; font: inherit; cursor: pointer; }
  button:focus-visible { outline-color: white; }
  .options { display: flex; gap: 22px; margin-top: 30px; border-bottom: 1px solid #ffffff36; }
  .options button { padding: 10px 0; margin-bottom: -1px; border-bottom: 2px solid transparent; font-weight: 550; color: #bbcecb; }
  .options button[aria-pressed=true],.options button:hover { color: white; border-color: #ff7441; }
  .request { margin-top: 20px; display: flex; align-items: center; gap: 14px; padding: 17px; background: #ffffff0f; border: 1px solid #ffffff29; border-radius: 16px; }
  .request strong { font-size: 17px; font-weight: 550; }
  .request p { color: #c1d1ce; margin-top: 3px; }
  .repeat { display: grid; place-items: center; padding: 10px; margin-left: auto; }
  .sim { display: grid; place-items: center; padding: 86px 0; }
  .device { width: 82%; position: relative; }
  .pin {
    position: absolute;
    top: 90%;
    left: 70.5%;
    transform: translate(-50%, -50%);
    width: 44px;
    height: 44px;
    --pin: #f5f4ed;
  }
  .approve { --pin: #ff7847; top: 11%; }
  .pin::before, .pin::after, .pin span { position: absolute; content: ""; left: 50%; }
  .pin::before {
    width: 19px; height: 19px; top: 50%;
    transform: translate(-50%,-50%); border-radius: 50%; border: 3px solid #fff;
    background: var(--pin); box-shadow: 0 0 0 5px #11201c77;
  }
  .pin::after { top: calc(50% + 10px); height: 43px; width: 2px; margin-left: -1px; background: var(--pin); }
  .approve::after { top: auto; bottom: calc(50% + 10px); }
  .pin span {
    top: calc(50% + 51px); transform: translateX(-50%); white-space: nowrap;
    padding: 10px 18px; border-radius: 30px; background: var(--pin); color: #142422; font-weight: 640;
  }
  .approve span { top: auto; bottom: calc(50% + 51px); }
  .pin:disabled { cursor: default; }
  .pin:disabled:not(.selected) { opacity: .42; }
  .pin:is(:hover,:focus-visible):enabled span { box-shadow: 0 0 0 5px #ffffff42; }
  .pin:enabled::before { animation: pulse 2s infinite; }
  @keyframes pulse { from { box-shadow: 0 0 0 0 #ffffffbf; } to { box-shadow: 0 0 0 14px #ffffff00; } }
  @media (max-width: 820px) {
    .layout { grid-template-columns: 1fr; gap: 28px; }
    .copy, .sim { width: 100%; max-width: 480px; margin: auto; }
    .sim { padding: 82px 0; }
    .device { width: 93%; }
    .options { gap: 16px; font-size: 14px; }
    .request { padding: 12px; }
    .request strong { font-size: 15px; }
    .request p { font-size: 13px; }
  }
</style>
