<script lang="ts">
  // The blackjack app: the Dabao deals from a deck it shuffles, signs and locks in before the
  // first card, and shows after the hand. This page checks every card against that deck
  // (tiffin docs/games.md). The chips are kept on the Dabao.
  import { session, message } from "../session.svelte";
  import type { Bytes } from "../tiffin/bytes";
  import type { AppView } from "../tiffin/core";
  import { BlackjackClient, cardName, checkHand, fingerprint, isRed, Outcome, random, total, type Table } from "../tiffin/games";
  import Icon from "./Icon.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { app }: { app: AppView } = $props();

  const client = $derived(new BlackjackClient(session.tiffin.t, `${app.appId}@${app.key}`));

  let key = $state<Bytes | null>(null);
  let table = $state<Table | null>(null);
  let error = $state("");
  let busy = $state(false);
  let bet = $state(10);
  let showDeck = $state(false);
  /** the seed this page sent for a hand, by hand number: proves the signature is fresh */
  let seeds = $state<Record<number, Bytes>>({});

  const hand = $derived(table?.hand ?? null);
  const playing = $derived(hand?.outcome === Outcome.Playing);
  const chips = $derived(table?.chips ?? 0);
  const problem = $derived(hand && key ? checkHand(key, hand, seeds[hand.no]) : null);
  const canDouble = $derived(playing && hand?.player.length === 2 && chips >= (hand?.bet ?? 0));

  $effect(() => {
    void app.key;
    Promise.all([client.key(), client.state()]).then(
      ([k, t]) => {
        key = k;
        table = t;
        error = "";
      },
      (e) => (error = message(e)),
    );
  });

  $effect(() => {
    if (table && !playing) bet = Math.max(1, Math.min(bet, table.chips || 1));
  });

  async function act(f: () => Promise<Table>) {
    busy = true;
    try {
      table = await f();
      error = "";
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }

  function deal() {
    showDeck = false;
    const seed = random(16);
    return act(async () => {
      const t = await client.deal(bet, seed);
      if (t.hand) seeds[t.hand.no] = seed;
      return t;
    });
  }

  const result = $derived.by(() => {
    if (!hand || playing) return null;
    const net = hand.paid - hand.bet;
    switch (hand.outcome) {
      case Outcome.Blackjack:
        return { text: "Blackjack!", sub: `+${net}`, tone: "win" };
      case Outcome.Win:
        return { text: total(hand.dealer).total > 21 ? "Dealer busts" : "You win", sub: `+${net}`, tone: "win" };
      case Outcome.Push:
        return { text: "Push", sub: "Bet returned", tone: "push" };
      default:
        return { text: total(hand.player).total > 21 ? "Bust" : "Dealer wins", sub: `−${hand.bet}`, tone: "lose" };
    }
  });

  const dealt = $derived.by(() => {
    if (!hand?.deck) return new Map<number, string>();
    const order = [hand.player[0], hand.dealer[0], hand.player[1], hand.dealer[1], ...hand.player.slice(2), ...hand.dealer.slice(2)];
    return new Map(order.map((c) => [c, hand.player.includes(c) ? "Yours" : "Dealer’s"]));
  });

  const QUICK = [5, 10, 25, 50];
</script>

{#snippet card(c: number | null, i: number)}
  {#if c === null}
    <span class="pc back" style="--i:{i}" aria-label="Face-down card"></span>
  {:else}
    {@const n = cardName(c)}
    <span class="pc" class:red={isRed(c)} style="--i:{i}" aria-label={n}>
      <span class="corner">{n.slice(0, -1)}<br />{n.slice(-1)}</span>
      <span class="pip">{n.slice(-1)}</span>
    </span>
  {/if}
{/snippet}

{#if error}
  <div class="callout danger"><Icon name="alert" /><span>{error}</span></div>
{/if}

<div class="top">
  <span class="chips"><span class="chip" aria-hidden="true"></span><b>{chips}</b> chips</span>
  {#if hand}<span class="faint small">Hand {hand.no}</span>{/if}
</div>

<div class="felt card">
  {#if hand}
    {#key hand.no}
      <div class="side">
        <div class="who">Dealer {#if !playing}<span class="tot">{total(hand.dealer).total}</span>{/if}</div>
        <div class="cards">
          {#each hand.dealer as c, i (i)}{@render card(c, i)}{/each}
          {#if playing}{@render card(null, 1)}{/if}
        </div>
      </div>
      <div class="side">
        <div class="who">You <span class="tot">{total(hand.player).soft && total(hand.player).total < 21 && playing ? `${total(hand.player).total - 10} / ` : ""}{total(hand.player).total}</span></div>
        <div class="cards">
          {#each hand.player as c, i (i)}{@render card(c, i)}{/each}
        </div>
      </div>
    {/key}
    {#if result}
      <div class="result {result.tone}" role="status"><b>{result.text}</b><span>{result.sub}</span></div>
    {/if}
  {:else if table}
    <p class="hello">Place a bet to start</p>
  {:else}
    <p class="hello">…</p>
  {/if}
</div>

<div class="controls">
  {#if playing}
    <button class="btn lg primary" onclick={() => act(client.hit)} disabled={busy}>Hit</button>
    <button class="btn lg" onclick={() => act(client.stand)} disabled={busy}>Stand</button>
    <button class="btn lg" onclick={() => act(client.double)} disabled={busy || !canDouble}>Double</button>
  {:else if table && chips === 0}
    <button class="btn lg brand" onclick={() => act(client.refill)} disabled={busy}>Get 100 chips</button>
  {:else if table}
    <div class="bet">
      <button class="btn icon" onclick={() => (bet = Math.max(1, bet - 1))} disabled={bet <= 1} aria-label="Lower the bet">−</button>
      <span class="amount"><b>{bet}</b><span class="faint small">bet</span></span>
      <button class="btn icon" onclick={() => (bet = Math.min(chips, bet + 1))} disabled={bet >= chips} aria-label="Raise the bet">+</button>
    </div>
    <div class="quick">
      {#each QUICK.filter((q) => q < chips) as q (q)}<button class="btn sm" onclick={() => (bet = q)}>{q}</button>{/each}
      <button class="btn sm" onclick={() => (bet = chips)}>All in</button>
    </div>
    <button class="btn lg brand deal" onclick={deal} disabled={busy || !key}><Icon name="spade" size={17} /> Deal</button>
  {/if}
</div>

{#if hand && key}
  <h2 class="group-title">
    Fair play
    <InfoTip>
      Before the first card, the Dabao shuffles a deck, locks it in and signs it. After the hand it shows the whole deck. This page checks that every card came from it, in order.
      <br />Key {fingerprint(key)}
    </InfoTip>
  </h2>
  <div class="group">
    <div class="row">
      {#if problem}
        <span class="row-ico bad"><Icon name="alert" /></span>
        <span class="row-text"><span>{problem}</span><span class="sub">Don’t trust this hand</span></span>
      {:else if playing}
        <span class="row-ico"><Icon name="lock" /></span>
        <span class="row-text"><span>Deck locked in</span><span class="sub">Signed by your Dabao before dealing</span></span>
      {:else}
        <span class="row-ico good"><Icon name="badge-check" /></span>
        <span class="row-text"><span>Fair deck</span><span class="sub">Every card came from the deck it locked in</span></span>
        <span class="row-end"><button class="btn sm" onclick={() => (showDeck = !showDeck)}>{showDeck ? "Hide deck" : "Show deck"}</button></span>
      {/if}
    </div>
  </div>
  {#if showDeck && hand.deck}
    <div class="deck" aria-label="The deck, in order">
      {#each hand.deck as c, i (i)}
        <span class="mini" class:red={isRed(c)} class:used={dealt.has(c)} title={dealt.get(c) ?? `Card ${i + 1}`}>{cardName(c)}</span>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 0 4px 10px;
  }
  .chips {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .chips b {
    font-size: 1.2rem;
    font-variant-numeric: tabular-nums;
  }
  .chip {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: oklch(0.6 0.17 25);
    border: 3px dashed oklch(0.95 0.02 85);
    box-shadow: 0 0 0 1.5px oklch(0.6 0.17 25);
  }
  .felt {
    position: relative;
    min-height: 300px;
    display: flex;
    flex-direction: column;
    justify-content: space-around;
    gap: 18px;
    padding: 20px;
    background: radial-gradient(ellipse at 50% 20%, oklch(0.5 0.09 160), oklch(0.34 0.07 165));
    border: 0;
    color: white;
    overflow: hidden;
  }
  .hello {
    text-align: center;
    color: oklch(1 0 0 / 0.75);
  }
  .who {
    font-size: 0.82rem;
    font-weight: 600;
    color: oklch(1 0 0 / 0.75);
    margin-bottom: 8px;
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .tot {
    padding: 1px 8px;
    border-radius: 99px;
    background: oklch(0 0 0 / 0.25);
    color: white;
    font-variant-numeric: tabular-nums;
  }
  .cards {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-height: 92px;
  }
  .pc {
    position: relative;
    width: 64px;
    height: 90px;
    border-radius: 8px;
    background: white;
    color: oklch(0.2 0.01 85);
    box-shadow: 0 4px 10px oklch(0 0 0 / 0.3);
    animation: deal 0.35s var(--ease) both;
    animation-delay: calc(var(--i) * 70ms);
  }
  .pc.red {
    color: oklch(0.55 0.2 25);
  }
  .pc.back {
    background:
      repeating-linear-gradient(45deg, oklch(0.5 0.12 250) 0 6px, oklch(0.44 0.12 250) 6px 12px);
    border: 4px solid white;
  }
  .corner {
    position: absolute;
    top: 5px;
    left: 7px;
    font-weight: 700;
    font-size: 0.9rem;
    line-height: 1.05;
    text-align: center;
  }
  .pip {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: 1.9rem;
  }
  @keyframes deal {
    from {
      opacity: 0;
      transform: translate(40px, -30px) rotate(8deg);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  .result {
    position: absolute;
    right: 16px;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 18px;
    border-radius: var(--r);
    background: oklch(0 0 0 / 0.45);
    backdrop-filter: blur(4px);
    animation: pop 0.3s var(--ease) both 0.25s;
  }
  .result b {
    font-size: 1.2rem;
  }
  .result.win span {
    color: oklch(0.85 0.17 150);
  }
  .result.lose span {
    color: oklch(0.8 0.13 25);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(-50%) scale(0.85);
    }
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin-top: 16px;
  }
  .bet {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .amount {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 48px;
    line-height: 1.1;
  }
  .amount b {
    font-size: 1.3rem;
    font-variant-numeric: tabular-nums;
  }
  .quick {
    display: flex;
    gap: 6px;
  }
  .deal {
    min-width: 120px;
  }
  .row-ico.good {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .row-ico.bad {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .deck {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
    gap: 4px;
    margin-top: 10px;
  }
  .mini {
    padding: 4px 0;
    border-radius: 5px;
    background: var(--surface-2);
    text-align: center;
    font-size: 0.8rem;
    font-weight: 600;
    opacity: 0.55;
  }
  .mini.red {
    color: var(--danger);
  }
  .mini.used {
    opacity: 1;
    background: var(--surface);
    box-shadow: 0 0 0 1.5px var(--brand);
  }
</style>
