<script lang="ts">
  // The dice app: the Dabao rolls with its random number generator and signs every roll for a
  // number this page picks, so a roll can't be made up or played back (tiffin docs/games.md).
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import { DiceClient, fingerprint, type Roll } from "../tiffin/games";
  import type { Bytes } from "../tiffin/bytes";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { app }: { app: AppView } = $props();

  const DICE = [4, 6, 8, 10, 12, 20, 100];
  const client = $derived(new DiceClient(session.tiffin.t, `${app.appId}@${app.key}`));

  let key = $state<Bytes | null>(null);
  let error = $state("");
  let sides = $state(6);
  let count = $state(2);
  let rolling = $state(false);
  let last = $state<Roll | null>(null);
  let history = $state<Roll[]>([]);
  /** bumps on every roll, to replay the tumble */
  let spin = $state(0);

  $effect(() => {
    void app.key;
    key = null;
    client.key().then(
      (k) => ((key = k), (error = "")),
      (e) => (error = message(e)),
    );
  });

  async function roll() {
    if (!key) return;
    rolling = true;
    try {
      const r = await client.roll(count, sides, key);
      last = r;
      spin++;
      history = [r, ...history].slice(0, 12);
    } catch (e) {
      error = message(e);
    } finally {
      rolling = false;
    }
  }

  const sum = (r: Roll) => r.dice.reduce((a, b) => a + b, 0);
  const label = (r: Roll) => `${r.dice.length}d${r.sides}`;
  const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
</script>

{#if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{/if}

<div class="table card">
  <div class="pick">
    <div class="seg" role="tablist" aria-label="Dice">
      {#each DICE as d (d)}
        <button role="tab" aria-selected={sides === d} onclick={() => (sides = d)}>d{d}</button>
      {/each}
    </div>
    <div class="count" role="group" aria-label="How many dice">
      <button class="btn sm icon" onclick={() => (count = Math.max(1, count - 1))} disabled={count <= 1} aria-label="One die less">−</button>
      <span><b>{count}</b> {count === 1 ? "die" : "dice"}</span>
      <button class="btn sm icon" onclick={() => (count = Math.min(10, count + 1))} disabled={count >= 10} aria-label="One die more">+</button>
    </div>
  </div>

  <div class="felt" aria-live="polite">
    {#if last}
      {#key spin}
        <div class="dice">
          {#each last.dice as d, i (i)}
            <span class="die" class:pips={last.sides === 6} style="--i:{i}" aria-label={String(d)}>
              {#if last.sides === 6}
                {#each Array(9) as _, p (p)}<span class:on={PIPS[d].includes(p)}></span>{/each}
              {:else}
                {d}
              {/if}
            </span>
          {/each}
        </div>
      {/key}
      <p class="total">
        {#if last.dice.length > 1}<b>{sum(last)}</b>{/if}
        {#if last.verified}
          <span class="badge ok"><Icon name="badge-check" size={13} /> Signed by your Dabao</span>
        {:else}
          <span class="badge danger"><Icon name="alert" size={13} /> Not signed by your Dabao</span>
        {/if}
      </p>
    {:else}
      <p class="faint">Pick your dice and roll</p>
    {/if}
  </div>

  <button class="btn brand lg roll" onclick={roll} disabled={!key || rolling}>
    <Icon name="dice" size={18} />
    {rolling ? "Rolling…" : `Roll ${count}d${sides}`}
  </button>
</div>

{#if history.length}
  <h2 class="group-title">
    Rolls
    <InfoTip>
      Each roll is signed by this Dabao for a code this page picks. A roll can’t be faked or replayed.
      {#if key}<br />Key {fingerprint(key)}{/if}
    </InfoTip>
  </h2>
  <div class="group">
    {#each history as r (r.session + r.n)}
      <div class="row">
        <span class="row-ico num">{r.n}</span>
        <span class="row-text">
          <span>{r.dice.join(" · ")}{#if r.dice.length > 1}<span class="faint">{` = ${sum(r)}`}</span>{/if}</span>
          <span class="sub">{label(r)}</span>
        </span>
        <span class="row-end">
          {#if r.verified}<Icon name="badge-check" size={16} />{:else}<span class="badge danger">Not signed</span>{/if}
        </span>
      </div>
    {/each}
  </div>
{/if}

<style>
  .table {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    padding: 18px;
  }
  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    justify-content: center;
    align-items: center;
  }
  .count {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink-2);
  }
  .count span {
    min-width: 58px;
    text-align: center;
  }
  .felt {
    width: 100%;
    min-height: 180px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    border-radius: var(--r-lg);
    background: radial-gradient(ellipse at 50% 30%, oklch(0.5 0.09 160), oklch(0.36 0.07 165));
    padding: 22px 12px;
  }
  .felt .faint {
    color: oklch(1 0 0 / 0.7);
  }
  .dice {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
  }
  .die {
    width: 56px;
    height: 56px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    background: linear-gradient(160deg, white, oklch(0.93 0.01 85));
    color: oklch(0.22 0.01 85);
    font-size: 1.4rem;
    font-weight: 700;
    box-shadow:
      0 3px 0 oklch(0.8 0.01 85),
      0 6px 14px oklch(0 0 0 / 0.3);
    animation: tumble 0.5s var(--ease) both;
    animation-delay: calc(var(--i) * 45ms);
  }
  .die.pips {
    grid-template: repeat(3, 1fr) / repeat(3, 1fr);
    padding: 9px;
    gap: 2px;
  }
  .die.pips span {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    place-self: center;
  }
  .die.pips span.on {
    background: oklch(0.22 0.01 85);
  }
  @keyframes tumble {
    from {
      opacity: 0;
      transform: translateY(-26px) rotate(-200deg) scale(0.6);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  .total {
    display: flex;
    align-items: center;
    gap: 10px;
    color: white;
  }
  .total b {
    font-size: 1.6rem;
  }
  .roll {
    min-width: 200px;
  }
  .num {
    font-weight: 650;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }
  .row-end {
    color: var(--ok);
  }
</style>
