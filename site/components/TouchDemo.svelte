<script lang="ts">
  import AppIcon from "../../src/lib/ui/AppIcon.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import { TIFFIN_DEVELOPER } from "../../src/lib/tiffin/official";
  import DemoDice from "./DemoDice.svelte";

  const examples = [
    { name: "Sign in", app: "fido", title: "Security key", task: "Sign in to GitHub", hint: "Try approving or refusing a passkey sign-in. On a real Dabao, you touch the pad on the device." },
    { name: "Get a code", app: "totp", title: "Authenticator", task: "Two-factor code", hint: "Approve to reveal a six-digit code for 30 seconds, or refuse to keep it hidden." },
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
        <div class="prompt">
          <span class="gesture" class:approved={answer === "yes"} class:refused={answer === "no"}>
            <Icon name={answer === "yes" ? "check" : answer ? "x" : "hand"} size={32}/>
          </span>
          <h3>{answer === "yes" ? "Approved" : answer ? "Refused" : example.app === "fido" ? "Sign in to GitHub?" : "Show your code?"}</h3>
          {#if answer}
            <button class="again" onclick={reset} aria-label="Repeat demo"><Icon name="refresh" size={16}/> Try again</button>
          {:else}
            <div class="pads">
              <button onclick={() => respond(false)}>Refuse <kbd>PC1</kbd></button>
              <button class="approve" onclick={() => respond(true)}>Approve <kbd>PB1</kbd></button>
            </div>
          {/if}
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
  .controls button:hover { color: #ffbe9d; }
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
  .prompt {
    width: min(390px, 100%); margin: 58px auto; padding: 36px 20px 24px;
    background: var(--surface); color: var(--ink); border: 1px solid var(--line);
    box-shadow: 0 16px 42px #041e1d66; border-radius: 24px;
    text-align: center;
  }
  .gesture {
    display: grid; place-items: center; margin: auto;
    border-radius: 50%; width: 68px; height: 68px;
    background: var(--brand-soft); color: var(--brand);
    box-shadow: 0 0 0 9px color-mix(in srgb, var(--brand) 8%, transparent);
  }
  .refused { color: var(--danger); background: var(--danger-soft); box-shadow: none; }
  .approved { color: var(--ok); background: var(--ok-soft); box-shadow: none; }
  h3 { margin: 26px 0; font-size: 1.4rem; letter-spacing: -.03em; }
  .pads { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .prompt button {
    display: inline-flex; gap: 8px; align-items: center; justify-content: center;
    font-weight: 580; min-height: 50px; border-radius: 13px; background: var(--surface-2);
    transition: transform .15s var(--ease);
  }
  .prompt button:focus-visible { outline-color: var(--brand); }
  .prompt button:hover { transform: translateY(-2px); }
  .prompt .approve { background: var(--primary); color: var(--primary-ink); }
  kbd { border: 1px solid color-mix(in srgb, currentColor 30%, transparent); border-radius: 5px; padding: 2px 4px; font: 550 .75rem var(--mono); }
  .again { padding: 0 18px; }
  @media (max-width: 820px) {
    .layout { grid-template-columns: 1fr; gap: 28px; }
    .copy, .sim { width: 100%; max-width: 480px; margin: auto; }
    .tabletop { padding: 24px 0; }
    .prompt { margin: 12px auto; }
    .options { gap: 16px; font-size: 14px; }
  }
  @media (max-width: 430px) {
    .prompt { padding-inline: 12px; }
    .prompt button { gap: 5px; font-size: 13px; }
    .request { padding: 12px; }
    .summary { gap: 9px; }
    .summary strong { font-size: 15px; }
    .summary p, .status { font-size: 13px; }
    .status { padding-inline: 9px; gap: 7px; }
    .digits { font-size: 18px; }
    .controls .roll { padding-inline: 6%; }
  }
</style>
