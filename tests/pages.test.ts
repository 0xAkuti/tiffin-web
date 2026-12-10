// SPDX-License-Identifier: Apache-2.0
// The dice and blackjack pages' checks against replies the device code made
// (data/fair.vectors.txt: tiffin-fair with its test key and random numbers), and every way a
// tampered hand or roll is caught.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { p256 } from "@noble/curves/nist.js";
import { describe, expect, it } from "vitest";
import { bytes, fromHex, u32 } from "../src/lib/tiffin/bytes";
import { pageFair } from "./pagefair";

const V = Object.fromEntries(
  readFileSync(join(__dirname, "data", "fair.vectors.txt"))
    .toString()
    .trim()
    .split("\n")
    .map((l) => l.split(" ") as [string, string]),
);
const KEY = fromHex(V.BJKEY).subarray(1);
const bj = pageFair("blackjack");
const dice = pageFair("dice");

describe("blackjack page: replies from the device code", () => {
  it("a dealt hand hides the hole card and the deck, and is signed", async () => {
    const t = bj.parseTable(fromHex(V.BJDEAL));
    const h = t.hand;
    expect(t.hands).toBe(1);
    expect(h.no).toBe(1);
    expect(h.bet).toBe(5);
    expect(h.outcome).toBe(bj.Outcome.Playing);
    expect(h.dealer.length).toBe(1);
    expect(h.deck).toBeNull();
    expect(await bj.checkHand(KEY, h, new Uint8Array(16).fill(9))).toBeNull();
    expect(await bj.checkHand(KEY, h, new Uint8Array(16).fill(8))).toMatch(/another game/);
  });

  it("a finished hand is the committed deck, card by card", async () => {
    const h = bj.parseTable(fromHex(V.BJSTAND)).hand;
    expect(h.outcome).not.toBe(bj.Outcome.Playing);
    expect(h.deck.length).toBe(52);
    expect(await bj.checkHand(KEY, h)).toBeNull();
    expect(bj.total(h.dealer).total).toBeGreaterThanOrEqual(17);
  });

  it("catches every kind of tampering", async () => {
    const good = bj.parseTable(fromHex(V.BJSTAND)).hand;
    const copy = () => ({ ...good, player: [...good.player], dealer: [...good.dealer], deck: [...good.deck] });

    const swapped = copy();
    [swapped.deck[10], swapped.deck[11]] = [swapped.deck[11], swapped.deck[10]];
    expect(await bj.checkHand(KEY, swapped)).toMatch(/locked in/);

    const dealt = copy();
    dealt.player[1] = dealt.deck[30];
    expect(await bj.checkHand(KEY, dealt)).toMatch(/aren’t the deck’s/);

    const other = copy();
    other.no = 2;
    expect(await bj.checkHand(KEY, other)).toMatch(/signed/);

    // a deck with a card twice, committed and signed by a key that isn't this Dabao's
    const twice = copy();
    twice.deck[51] = twice.deck[0];
    twice.commit = await bj.commitment(twice.salt, twice.deck);
    twice.sig = p256.sign(bj.handMessage(twice.no, twice.seed, twice.commit), new Uint8Array(32).fill(3), { format: "compact" });
    expect(await bj.checkHand(KEY, twice)).toMatch(/signed/);
    const otherKey = p256.getPublicKey(new Uint8Array(32).fill(3), false).subarray(1);
    expect(await bj.checkHand(otherKey, twice)).toMatch(/full deck/);
  });

  it("counts aces soft and hard", () => {
    expect(bj.total([0, 12])).toEqual({ total: 21, soft: true });
    expect(bj.total([0, 5, 12])).toEqual({ total: 17, soft: false });
    expect(bj.total([0, 0, 8])).toEqual({ total: 21, soft: true });
  });

  it("names cards", () => {
    expect(bj.cardName(0)).toBe("A♠");
    expect(bj.cardName(25)).toBe("K♥");
    expect(bj.isRed(25)).toBe(true);
    expect(bj.isRed(51)).toBe(false);
  });
});

describe("dice page: replies from the device code", () => {
  it("verifies a roll for its nonce and number only", async () => {
    const r = fromHex(V.DICE);
    const session = r.subarray(1, 9);
    const n = r[9];
    const d = [...r.subarray(15, 18)];
    const sig = r.subarray(18);
    const nonce = new Uint8Array(16).fill(5);
    expect(await dice.verify(KEY, dice.diceMessage(session, n, 6, d, nonce), sig)).toBe(true);
    expect(await dice.verify(KEY, dice.diceMessage(session, n, 6, d, new Uint8Array(16)), sig)).toBe(false);
    expect(await dice.verify(KEY, dice.diceMessage(session, n + 1, 6, d, nonce), sig)).toBe(false);
    expect(await dice.verify(KEY, dice.diceMessage(session, n, 6, [6, 6, 6], nonce), sig)).toBe(false);
    expect((await dice.roll(r, 3, 6, nonce, KEY)).verified).toBe(true);
    expect((await dice.roll(r, 3, 6, new Uint8Array(16), KEY)).verified).toBe(false);
  });

  it("a roll signed for this request verifies, one for an earlier nonce doesn't", async () => {
    const secret = new Uint8Array(32).fill(4);
    const pub = p256.getPublicKey(secret, false).subarray(1);
    const nonce = new Uint8Array(16).fill(1);
    const session = new Uint8Array(8).fill(1);
    const reply = (signedFor: Uint8Array) =>
      bytes([0], session, u32(7), [6, 2], [2, 5], p256.sign(dice.diceMessage(session, 7, 6, [2, 5], signedFor), secret, { format: "compact" }));
    expect(await dice.roll(reply(nonce), 2, 6, nonce, pub)).toMatchObject({ n: 7, sides: 6, dice: [2, 5], verified: true });
    expect((await dice.roll(reply(new Uint8Array(16)), 2, 6, nonce, pub)).verified).toBe(false);
    await expect(dice.roll(reply(nonce), 3, 6, nonce, pub)).rejects.toThrow("unexpected");
  });

  it("shows a key as a short fingerprint", async () => {
    expect(await dice.fingerprint(KEY)).toMatch(/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/);
  });
});
