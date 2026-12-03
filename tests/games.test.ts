// SPDX-License-Identifier: Apache-2.0
// games.ts and passwords.ts: the checks against replies the device code made
// (data/fair.vectors.txt: tiffin-fair with its test key and random numbers), and every way a
// tampered hand or roll is caught.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { p256 } from "@noble/curves/nist.js";
import { describe, expect, it } from "vitest";
import { bytes, fromHex, u32, utf8 } from "../src/lib/tiffin/bytes";
import {
  BlackjackClient,
  checkHand,
  commitment,
  diceMessage,
  DiceClient,
  fingerprint,
  handMessage,
  Outcome,
  parseTable,
  total,
  verify,
  type Hand,
} from "../src/lib/tiffin/games";
import { Passwords, PasswordsError } from "../src/lib/tiffin/passwords";
import type { Transport } from "../src/lib/tiffin/transport";

const V = Object.fromEntries(
  readFileSync(join(__dirname, "data", "fair.vectors.txt"))
    .toString()
    .trim()
    .split("\n")
    .map((l) => l.split(" ") as [string, string]),
);
const KEY = fromHex(V.BJKEY).subarray(1);

describe("blackjack replies from the device code", () => {
  it("a dealt hand hides the hole card and the deck, and is signed", () => {
    const t = parseTable(fromHex(V.BJDEAL));
    const h = t.hand!;
    expect(t.hands).toBe(1);
    expect(h.no).toBe(1);
    expect(h.bet).toBe(5);
    expect(h.outcome).toBe(Outcome.Playing);
    expect(h.dealer.length).toBe(1);
    expect(h.deck).toBeNull();
    expect(checkHand(KEY, h, new Uint8Array(16).fill(9))).toBeNull();
    expect(checkHand(KEY, h, new Uint8Array(16).fill(8))).toMatch(/another game/);
  });

  it("a finished hand is the committed deck, card by card", () => {
    const h = parseTable(fromHex(V.BJSTAND)).hand!;
    expect(h.outcome).not.toBe(Outcome.Playing);
    expect(h.deck!.length).toBe(52);
    expect(checkHand(KEY, h)).toBeNull();
    expect(total(h.dealer).total).toBeGreaterThanOrEqual(17);
  });

  it("catches every kind of tampering", () => {
    const good = parseTable(fromHex(V.BJSTAND)).hand!;
    const copy = (): Hand => ({ ...good, player: [...good.player], dealer: [...good.dealer], deck: [...good.deck!] });

    const swapped = copy();
    [swapped.deck![10], swapped.deck![11]] = [swapped.deck![11], swapped.deck![10]];
    expect(checkHand(KEY, swapped)).toMatch(/locked in/);

    const dealt = copy();
    dealt.player[1] = dealt.deck![30];
    expect(checkHand(KEY, dealt)).toMatch(/aren’t the deck’s/);

    const other = copy();
    other.no = 2;
    expect(checkHand(KEY, other)).toMatch(/signed/);

    // a deck with a card twice, committed and signed by a key that isn't this Dabao's
    const twice = copy();
    twice.deck![51] = twice.deck![0];
    twice.commit = commitment(twice.salt!, twice.deck!);
    twice.sig = p256.sign(handMessage(twice.no, twice.seed, twice.commit), new Uint8Array(32).fill(3), { format: "compact" });
    expect(checkHand(KEY, twice)).toMatch(/signed/);
    const otherKey = p256.getPublicKey(new Uint8Array(32).fill(3), false).subarray(1);
    expect(checkHand(otherKey, twice)).toMatch(/full deck/);
  });

  it("counts aces soft and hard", () => {
    expect(total([0, 12])).toEqual({ total: 21, soft: true });
    expect(total([0, 5, 12])).toEqual({ total: 17, soft: false });
    expect(total([0, 0, 8])).toEqual({ total: 21, soft: true });
  });
});

describe("dice replies from the device code", () => {
  it("verifies a roll for its nonce and number only", () => {
    const r = fromHex(V.DICE);
    const session = r.subarray(1, 9);
    const n = r[9];
    const dice = [...r.subarray(15, 18)];
    const sig = r.subarray(18);
    const nonce = new Uint8Array(16).fill(5);
    expect(verify(KEY, diceMessage(session, n, 6, dice, nonce), sig)).toBe(true);
    expect(verify(KEY, diceMessage(session, n, 6, dice, new Uint8Array(16)), sig)).toBe(false);
    expect(verify(KEY, diceMessage(session, n + 1, 6, dice, nonce), sig)).toBe(false);
    expect(verify(KEY, diceMessage(session, n, 6, [6, 6, 6], nonce), sig)).toBe(false);
  });

  it("shows a key as a short fingerprint", () => {
    expect(fingerprint(KEY)).toMatch(/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/);
  });
});

/** A transport whose app answers with `answer`. */
function stub(answer: (p: Uint8Array) => Uint8Array): Transport & { sent: Uint8Array[] } {
  const sent: Uint8Array[] = [];
  return {
    sent,
    request: async (_t: string, p: Uint8Array) => {
      sent.push(p);
      return answer(p) as never;
    },
  } as unknown as Transport & { sent: Uint8Array[] };
}

describe("clients", () => {
  const secret = new Uint8Array(32).fill(4);
  const pub = p256.getPublicKey(secret, false).subarray(1);

  it("dice: a roll signed for this request verifies, one for an earlier nonce doesn't", async () => {
    let replay: Uint8Array | null = null;
    const t = stub((p) => {
      const nonce = replay ?? p.subarray(3);
      const session = new Uint8Array(8).fill(1);
      const dice = [2, 5];
      const sig = p256.sign(diceMessage(session, 7, 6, dice, nonce), secret, { format: "compact" });
      return bytes([0], session, u32(7), [6, 2], dice, sig);
    });
    const c = new DiceClient(t, "dice");
    const r = await c.roll(2, 6, pub);
    expect(r).toMatchObject({ n: 7, sides: 6, dice: [2, 5], verified: true });
    replay = new Uint8Array(16);
    expect((await c.roll(2, 6, pub)).verified).toBe(false);
  });

  it("blackjack: error codes read as text", async () => {
    const c = new BlackjackClient(
      stub(() => Uint8Array.of(4)),
      "bj",
    );
    await expect(c.deal(500, new Uint8Array(16))).rejects.toThrow("Not enough chips");
  });

  it("passwords: requests and replies", async () => {
    const logins: Record<string, [string, string]> = {};
    const text = (s: string) => bytes([utf8(s).length], utf8(s));
    const t = stub((p) => {
      const rd = (at: number): [string, number] => [new TextDecoder().decode(p.subarray(at + 1, at + 1 + p[at])), at + 1 + p[at]];
      if (p[0] === 1) return bytes([0], ...Object.entries(logins).flatMap(([n, [u]]) => [text(n), text(u)]));
      const [name, i] = rd(1);
      if (p[0] === 2) {
        if (logins[name]) return Uint8Array.of(2);
        const [user, j] = rd(i);
        const pw = p[j] === 0 ? new TextDecoder().decode(p.subarray(j + 2)) : "x".repeat(p[j]);
        logins[name] = [user, pw];
        return bytes([0], text(pw));
      }
      if (p[0] === 3) return logins[name] ? bytes([0], text(logins[name][0]), text(logins[name][1])) : Uint8Array.of(3);
      return Uint8Array.of(1);
    });
    const pw = new Passwords(t, "pw");
    expect(await pw.add("GitHub", "akuti", { length: 20, classes: 15 })).toBe("x".repeat(20));
    expect(t.sent.at(-1)).toEqual(bytes([2], text("GitHub"), text("akuti"), [20, 15]));
    expect(await pw.add("Mail", "", { password: "pässword" })).toBe("pässword");
    expect(await pw.list()).toEqual([
      { name: "GitHub", user: "akuti" },
      { name: "Mail", user: "" },
    ]);
    expect(await pw.show("Mail")).toEqual({ user: "", password: "pässword" });
    await expect(pw.add("Mail", "", { password: "x" })).rejects.toBeInstanceOf(PasswordsError);
    await expect(pw.show("Nope")).rejects.toThrow("isn’t on the Dabao");
    await expect(pw.add("a".repeat(25), "", { password: "x" })).rejects.toThrow("too long");
    await expect(pw.add("ok", "", { password: "" })).rejects.toThrow("too short");
  });
});
