<script lang="ts">
  import AppIcon from "../../src/lib/ui/AppIcon.svelte";
  import { pb1, pc1 } from "../../src/lib/ui/boardView";
  import Board from "../../src/lib/ui/Board.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import { TIFFIN_DEVELOPER } from "../../src/lib/tiffin/official";
  import DemoDice from "./DemoDice.svelte";

  const examples = [
    { name: "Sign in", app: "fido", title: "Security key", task: "Sign in to GitHub", hint: "Touch PB1 to sign in to GitHub with a passkey, or PC1 to refuse the request." },
    { name: "Get a code", app: "totp", title: "Authenticator", task: "Two-factor code", hint: "Touch PB1 to reveal a six-digit code for 30 seconds, or PC1 to keep it hidden." },
    { name: "Roll dice", app: "dice", title: "Dice", task: "Roll six-sided dice", hint: "Choose how many dice to roll. A real Dabao signs each roll so you can verify it." },
  ];
  let example = $state.raw(examples[0]);
  let answer = $state<"yes" | "no" | null>(null);
  let code = $state("");
  let seconds = $state(30);
  let dice = $state.raw([3,5,4]);

  function reset() {
    answer = null;
    code = "";
    seconds = 30;
  }

  function respond(approve: boolean) {
    answer = approve ? "yes" : "no";
    if (approve && example.app === "totp") {
      // Only a local example. No device, account or TOTP secret is involved.
      code = String(Math.floor(Math.random()*1_000_000)).padStart(6,"0");
    }
  }

  $effect(() => {
    if (!code) return;
    const expires = Date.now() + 30_000;
    const timer = setInterval(() => {
      seconds = Math.max(0, Math.ceil((expires - Date.now())/1000));
      if (!seconds) {
        code = "";
        answer = null;
      }
    }, 250);
    return () => clearInterval(timer);
  });

  function roll(count = dice.length) {
    dice = Array.from({ length: count }, () => 1 + Math.floor(Math.random()*6));
  }
</script>

<section class="demo" id="demo" aria-label="Interactive demo">
  <div class="wrap layout">
    <div class="copy">
      <h2>Try a few apps.</h2>
      <p>These simulations run in your browser. {example.hint}</p>
      <div class="options" role="group" aria-label="Example app">
        {#each examples as e}
          <button aria-pressed={e === example} onclick={() => { example = e; reset(); }}>{e.name}</button>
        {/each}
      </div>
      <div class="request">
        <div class="summary">
          <AppIcon appId={"io.github.0xakuti.tiffin." + example.app} devKey={TIFFIN_DEVELOPER} title={example.title} size={44}/>
          <div>
            <strong>{example.task}</strong>
            <p>{example.title}</p>
          </div>
          {#if answer}
            <button class="repeat" aria-label="Repeat demo" onclick={reset}><Icon name="refresh" /></button>
          {/if}
        </div>
        {#if example.app === "dice"}
          <div class="controls">
            <div role="group" aria-label="Number of dice">
              {#each [1,2,3] as n}
                <button aria-pressed={dice.length === n} onclick={() => roll(n)}>{n}</button>
              {/each}
            </div>
            <button class="roll" onclick={() => roll()}><Icon name="dice" /> Roll</button>
          </div>
        {:else}
          <div class="status" class:denied={answer === "no"} class:success={answer === "yes"} role="status">
            {#if answer === "no"}
              <Icon name="x"/> Request refused
            {:else if example.app === "totp"}
              <span class="digits" role="img" aria-label={code ? code.split("").join(" ") : "Code hidden"}>
                {#each (code || "••••••").split("") as digit}
                  <span>{digit}</span>
                {/each}
              </span>
              {#if code}
                <span class="timer" aria-live="off" style:--time={seconds/30*360+"deg"}>{seconds}s</span>
              {:else}
                <span class="locked">{seconds ? "Locked" : "Expired"}</span>
              {/if}
            {:else if answer}
              <Icon name="check-circle" size={23}/> Signed in with your passkey
            {:else}
              <span class="key"><Icon name="key" size={20}/></span>
              <span class="route"></span>
              <Icon name="fingerprint" size={24}/>
              Waiting for touch
            {/if}
          </div>
        {/if}
      </div>
    </div>
    <div class="sim dot-field">
      {#if example.app === "dice"}
        <div class="tabletop">
          <DemoDice values={dice} roll={() => roll()} />
          <output aria-live="polite">
            {#if dice.length > 1}{dice.join(" + ")} ={/if}
            <strong>{dice.reduce((sum,n) => sum+n, 0)}</strong>
          </output>
        </div>
      {:else}
        <div class="device">
          <Board />
          {#each ["yes","no"] as response}
            {@const approve = response === "yes"}
            {@const pin = approve ? pb1 : pc1}
            <button style:left={pin.left} style:top={pin.top} class="pin" class:approve class:selected={answer === response}
              disabled={answer !== null} onclick={() => respond(approve)}>
              <span>{approve ? "PB1 · Approve" : "PC1 · Refuse"}</span>
            </button>
          {/each}
        </div>
      {/if}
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
  h2 { font-size: clamp(36px,4vw,54px); letter-spacing: -.05em; margin: 0 0 14px; }
  h2 + p { color: #d3ded8; font-size: 17px; line-height: 1.6; min-height: 4.8em; }
  button { background: none; border: 0; color: inherit; font: inherit; cursor: pointer; }
  button:focus-visible { outline-color: white; }
  .options { display: flex; gap: 22px; margin-top: 16px; border-bottom: 1px solid #ffffff36; }
  .options button { padding: 10px 0; margin-bottom: -1px; border-bottom: 2px solid transparent; font-weight: 550; color: #bbcecb; }
  .options button[aria-pressed=true],.options button:hover { color: white; border-color: #ff7441; }
  .request { margin-top: 20px; padding: 18px; background: #ffffff0f; border: 1px solid #ffffff29; border-radius: 18px; }
  .summary { display: flex; align-items: center; gap: 14px; }
  .summary strong { font-size: 17px; font-weight: 600; }
  .summary p { color: #bbcecb; margin-top: 2px; font-size: 14px; }
  .repeat { display: grid; place-items: center; padding: 10px; margin-left: auto; }
  .status, .controls {
    display: flex; align-items: center; justify-content: center; gap: 10px;
    min-height: 64px; margin-top: 16px; font-size: 15px; font-weight: 550;
  }
  .status { padding: 10px 14px; background: #0e2b29; border-radius: 12px; color: #ffcaab; }
  .success { background: #0b3831; color: #acf7d8; }
  .denied { color: #ffc0a6; background: #412c25; }
  .key { display: grid; place-items: center; background: #ffe5d4; color: #ad3b12; border-radius: 50%; width: 34px; height: 34px; }
  .route { flex: 1; background: repeating-linear-gradient(90deg, #ffcaab88 0 5px, transparent 5px 10px); height: 2px; }
  .digits { display: flex; flex: 1; gap: 4px; font: 600 22px var(--mono); color: #ddebe6; }
  .digits span { flex: 1; text-align: center; background: #ffffff14; padding-block: 6px; border-radius: 6px; }
  .digits span:nth-child(3) { margin-right: 6px; }
  .success .digits span { color: #15322e; background: #e4fff2; }
  .locked, .timer { font-size: 12px; }
  .timer {
    display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%;
    background: radial-gradient(closest-side, #0b3831 83%, transparent 85%), conic-gradient(#93f5ca var(--time), #ffffff22 0);
  }
  .controls { justify-content: space-between; gap: 6px; }
  .controls div { display: flex; padding: 3px; border-radius: 12px; background: #0e2b29; }
  .controls button { min-width: 42px; height: 44px; border-radius: 9px; }
  .controls button:hover, .repeat:hover { color: #ffbe9d; }
  .controls button[aria-pressed=true] { color: #15322e; background: #e4fff2; }
  .controls .roll { background: #ff804a; color: #112725; font-weight: 650; display: flex; align-items: center; justify-content: center; gap: 8px; padding-inline: 8%; }
  .controls .roll:hover { color: #102f2d; background: #ffa878; }
  .sim { display: grid; place-items: center; }
  .tabletop { width: 100%; text-align: center; }
  output {
    display: inline-flex; gap: 12px; align-items: center; padding: 8px 18px;
    border-radius: 40px; background: #071f1d; color: #c6e8df; font: 500 18px var(--mono);
  }
  output strong { color: #ff996b; font-size: 24px; }
  .device { width: 82%; position: relative; margin: 86px 0; }
  .pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 44px;
    height: 44px;
    --pin: #f5f4ed;
  }
  .approve { --pin: #ff7847; }
  .pin::before, .pin::after, .pin span { position: absolute; content: ""; left: 50%; }
  .pin::before {
    width: 19px; height: 19px; top: 50%;
    transform: translate(-50%,-50%); border-radius: 50%; border: 3px solid #fff;
    background: var(--pin); box-shadow: 0 0 0 5px #11201c77;
  }
  .pin::after { top: calc(50% + 10px); height: 43px; width: 2px; margin-left: -1px; background: var(--pin); }
  .pin:not(.approve)::after { top: auto; bottom: calc(50% + 10px); }
  .pin span {
    top: calc(50% + 51px); transform: translateX(-50%); white-space: nowrap;
    padding: 10px 18px; border-radius: 30px; background: var(--pin); color: #142422; font-weight: 640;
  }
  .pin:not(.approve) span { top: auto; bottom: calc(50% + 51px); }
  .pin:disabled { cursor: default; }
  .pin:disabled:not(.selected) { opacity: .42; }
  .pin:is(:hover,:focus-visible):enabled span { box-shadow: 0 0 0 5px #ffffff42; }
  .pin:enabled::before { animation: pulse 2s 2; }
  @keyframes pulse { from { box-shadow: 0 0 0 0 #ffffffbf; } to { box-shadow: 0 0 0 14px #ffffff00; } }
  @media (max-width: 820px) {
    .layout { grid-template-columns: 1fr; gap: 28px; }
    .copy, .sim { width: 100%; max-width: 480px; margin: auto; }
    .tabletop { padding: 24px 0; }
    .device { width: 93%; margin: 82px 0; }
    .options { gap: 16px; font-size: 14px; }
  }
  @media (max-width: 430px) {
    .request { padding: 12px; }
    .summary { gap: 9px; }
    .summary strong { font-size: 15px; }
    .summary p, .status { font-size: 13px; }
    .status { padding-inline: 9px; gap: 7px; }
    .digits { font-size: 18px; }
    .controls .roll { padding-inline: 6%; }
  }
</style>
