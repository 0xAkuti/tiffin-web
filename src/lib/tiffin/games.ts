// SPDX-License-Identifier: Apache-2.0
// The dice and blackjack apps (tiffin-apps libs/tiffin-fair, tiffin docs/games.md), and the
// checks that make them fair: every roll and every deck is signed with the app's P-256 key on
// the Dabao, and a blackjack hand's cards must come off the deck it committed to, in order.

import { p256 } from "@noble/curves/nist.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytes, equal, getU32, hex, u32, utf8, type Bytes } from "./bytes";
import type { Transport } from "./transport";

export const DICE_APP_ID = "io.github.0xakuti.tiffin.dice";
export const BLACKJACK_APP_ID = "io.github.0xakuti.tiffin.blackjack";

const DICE_DOMAIN = utf8("tiffin.dice.v1\0");
const DECK_DOMAIN = utf8("tiffin.deck.v1\0");
const SIGN_DOMAIN = utf8("tiffin.blackjack.v1\0");

export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

/** Whether `sig` (r ‖ s) is the app key's signature of SHA-256(`msg`). */
export function verify(key: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean {
  try {
    return p256.verify(sig, msg, bytes([4], key), { lowS: false });
  } catch {
    return false;
  }
}

/** A short, readable fingerprint of an app key, to compare between computers. */
export const fingerprint = (key: Uint8Array): string =>
  hex(sha256(key).subarray(0, 6))
    .toUpperCase()
    .replace(/(.{4})(?!$)/g, "$1 ");

async function ask(t: Transport, target: string, payload: Uint8Array, errors: Record<number, string>): Promise<Uint8Array> {
  const r = await t.request(target, payload);
  if (!r.length) throw new Error("No answer from the app");
  if (r[0] !== 0) throw new Error(errors[r[0]] ?? `The app answered ${r[0]}`);
  return r;
}

async function appKey(t: Transport, target: string, errors: Record<number, string>): Promise<Bytes> {
  const r = await ask(t, target, Uint8Array.of(1), errors);
  if (r.length !== 65) throw new Error("The app answered something unexpected");
  return r.slice(1);
}

// --- dice ---

const DICE_ERRORS: Record<number, string> = { 1: "The Dabao didn’t take that roll", 2: "Set up your Dabao first" };

export interface Roll {
  session: string;
  n: number;
  sides: number;
  dice: number[];
  /** signed by the app's key, for the nonce this computer chose */
  verified: boolean;
}

export const diceMessage = (session: Uint8Array, n: number, sides: number, dice: number[], nonce: Uint8Array): Bytes =>
  bytes(DICE_DOMAIN, session, u32(n), [sides, dice.length], dice, [nonce.length], nonce);

export class DiceClient {
  constructor(
    private t: Transport,
    private target: string,
  ) {}

  key(): Promise<Bytes> {
    return appKey(this.t, this.target, DICE_ERRORS);
  }

  async roll(count: number, sides: number, key: Uint8Array): Promise<Roll> {
    const nonce = random(16);
    const r = await ask(this.t, this.target, bytes([2, count, sides], nonce), DICE_ERRORS);
    if (r.length !== 1 + 14 + count + 64 || r[13] !== sides || r[14] !== count)
      throw new Error("The dice app answered something unexpected");
    const session = r.subarray(1, 9);
    const n = getU32(r, 9);
    const dice = [...r.subarray(15, 15 + count)];
    const sig = r.subarray(15 + count);
    const fair = dice.every((d) => d >= 1 && d <= sides);
    return { session: hex(session), n, sides, dice, verified: fair && verify(key, diceMessage(session, n, sides, dice, nonce), sig) };
  }
}

// --- blackjack ---

const BJ_ERRORS: Record<number, string> = {
  1: "The Dabao didn’t take that",
  2: "Finish this hand first",
  3: "No hand is being played",
  4: "Not enough chips",
  5: "Set up your Dabao first",
  6: "Set up your Dabao first",
};

export const enum Outcome {
  Playing = 0,
  Win = 1,
  Blackjack = 2,
  Push = 3,
  Lose = 4,
}

export interface Hand {
  no: number;
  bet: number;
  outcome: Outcome;
  paid: number;
  seed: Bytes;
  commit: Bytes;
  sig: Bytes;
  player: number[];
  /** only the up card while the player plays */
  dealer: number[];
  /** once the hand is over */
  salt: Bytes | null;
  deck: number[] | null;
}

export interface Table {
  chips: number;
  hands: number;
  hand: Hand | null;
}

export function parseTable(r: Uint8Array): Table {
  const bad = () => new Error("The blackjack app answered something unexpected");
  if (r.length < 10) throw bad();
  const t: Table = { chips: getU32(r, 1), hands: getU32(r, 5), hand: null };
  const phase = r[9];
  if (phase === 0) return t;
  if (r.length < 137) throw bad();
  let i = 135;
  const np = r[i];
  const player = [...r.subarray(i + 1, i + 1 + np)];
  i += 1 + np;
  const nd = r[i];
  const dealer = [...r.subarray(i + 1, i + 1 + nd)];
  i += 1 + nd;
  const over = phase === 2;
  if (r.length !== i + (over ? 68 : 0) || player.length !== np || dealer.length !== nd) throw bad();
  t.hand = {
    no: getU32(r, 10),
    bet: getU32(r, 14),
    outcome: r[18] as Outcome,
    paid: getU32(r, 19),
    seed: r.slice(23, 39),
    commit: r.slice(39, 71),
    sig: r.slice(71, 135),
    player,
    dealer,
    salt: over ? r.slice(i, i + 16) : null,
    deck: over ? [...r.subarray(i + 16, i + 68)] : null,
  };
  return t;
}

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const SUITS = ["♠", "♥", "♦", "♣"];
export const cardName = (c: number): string => RANKS[c % 13] + SUITS[Math.floor(c / 13)];
export const isRed = (c: number): boolean => Math.floor(c / 13) === 1 || Math.floor(c / 13) === 2;

/** The best total of `cards`, and whether an ace counts 11 in it. */
export function total(cards: number[]): { total: number; soft: boolean } {
  let t = 0;
  let ace = false;
  for (const c of cards) {
    const r = c % 13;
    ace ||= r === 0;
    t += r === 0 ? 1 : r >= 9 ? 10 : r + 1;
  }
  return ace && t + 10 <= 21 ? { total: t + 10, soft: true } : { total: t, soft: false };
}

export const handMessage = (no: number, seed: Uint8Array, commit: Uint8Array): Bytes => bytes(SIGN_DOMAIN, u32(no), seed, commit);
export const commitment = (salt: Uint8Array, deck: number[]): Bytes => sha256(bytes(DECK_DOMAIN, salt, deck)) as Bytes;

/** Why a hand isn't fair, or null. While it is played, only the signature can be checked. */
export function checkHand(key: Uint8Array, h: Hand, seed?: Uint8Array): string | null {
  if (!verify(key, handMessage(h.no, h.seed, h.commit), h.sig)) return "The deck isn’t signed by this Dabao";
  if (seed && !equal(seed, h.seed)) return "The deck was made for another game";
  if (!h.deck || !h.salt) return null;
  if (!equal(commitment(h.salt, h.deck), h.commit)) return "The deck isn’t the one locked in";
  if ([...h.deck].sort((a, b) => a - b).some((c, i) => c !== i)) return "The deck isn’t a full deck";
  const d = h.deck;
  const hits = h.player.length - 2;
  const dealt = [h.player[0], h.dealer[0], h.player[1], h.dealer[1], ...h.player.slice(2), ...h.dealer.slice(2)];
  if (hits < 0 || h.dealer.length < 2 || dealt.some((c, i) => c !== d[i])) return "The cards dealt aren’t the deck’s";
  return null;
}

export class BlackjackClient {
  constructor(
    private t: Transport,
    private target: string,
  ) {}

  key(): Promise<Bytes> {
    return appKey(this.t, this.target, BJ_ERRORS);
  }

  private async op(payload: Uint8Array): Promise<Table> {
    return parseTable(await ask(this.t, this.target, payload, BJ_ERRORS));
  }

  state = () => this.op(Uint8Array.of(2));
  deal = (bet: number, seed: Uint8Array) => this.op(bytes([3], u32(bet), seed));
  hit = () => this.op(Uint8Array.of(4));
  stand = () => this.op(Uint8Array.of(5));
  double = () => this.op(Uint8Array.of(6));
  refill = () => this.op(Uint8Array.of(7));
}
