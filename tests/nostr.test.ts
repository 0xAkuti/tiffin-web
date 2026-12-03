// SPDX-License-Identifier: Apache-2.0
// nostr.ts: NIP-44 v2 against its published vectors, npub, events, the Dabao's requests and the
// remote signer (NIP-46) against a stand-in for the nostr app.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { schnorr } from "@noble/curves/secp256k1.js";
import { describe, expect, it } from "vitest";
import { bytes, fromHex, hex, u16 } from "../src/lib/tiffin/bytes";
import {
  bunkerUri,
  conversationKey,
  eventId,
  newSignerState,
  nip44Decrypt,
  nip44Encrypt,
  NostrDevice,
  NostrError,
  npub,
  paddedLen,
  parseNostrconnect,
  parsePubkey,
  Signer,
  signHere,
  unsignedEvent,
  verifyEvent,
  type Activity,
  type NostrEvent,
} from "../src/lib/tiffin/nostr";
import type { Transport } from "../src/lib/tiffin/transport";

const text = readFileSync(join(__dirname, "data", "nip44.vectors.json"));
const V = JSON.parse(text.toString()).v2;

describe("nip-44 v2", () => {
  it("is the vectors file NIP-44 names", () => {
    expect(createHash("sha256").update(text).digest("hex")).toBe("269ed0f69e4c192512cc779e78c555090cebc7c785b609e338a62afc3ce25040");
  });
  it("matches the published vectors", () => {
    for (const t of V.valid.get_conversation_key) expect(hex(conversationKey(fromHex(t.sec1), fromHex(t.pub2)))).toBe(t.conversation_key);
    for (const [n, want] of V.valid.calc_padded_len) expect(paddedLen(n)).toBe(want);
    for (const t of V.valid.encrypt_decrypt) {
      const conv = fromHex(t.conversation_key);
      expect(nip44Encrypt(conv, t.plaintext, fromHex(t.nonce))).toBe(t.payload);
      expect(nip44Decrypt(conv, t.payload)).toBe(t.plaintext);
    }
    for (const t of V.invalid.decrypt) expect(() => nip44Decrypt(fromHex(t.conversation_key), t.payload), t.note).toThrow(NostrError);
  });
});

describe("keys and events", () => {
  it("writes and reads npub", () => {
    const pub = fromHex("3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d");
    const n = "npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6";
    expect(npub(pub)).toBe(n);
    expect(hex(parsePubkey(n))).toBe(hex(pub));
    expect(hex(parsePubkey(hex(pub).toUpperCase()))).toBe(hex(pub));
    for (const bad of ["npub1xyz", n.slice(0, -1) + "7", "abcd"]) expect(() => parsePubkey(bad)).toThrow(NostrError);
  });
  it("checks events to sign", () => {
    const me = "11".repeat(32);
    const e = unsignedEvent({ kind: 1, content: "hi", tags: [["t", "x"]], created_at: 5 }, me);
    expect(hex(eventId(e))).toBe(createHash("sha256").update(JSON.stringify([0, me, 5, 1, [["t", "x"]], "hi"])).digest("hex"));
    for (const bad of [{ content: "x" }, { kind: 1, tags: [[1]] }, { kind: 1, pubkey: "22".repeat(32) }, { kind: 1.5 }, null])
      expect(() => unsignedEvent(bad, me)).toThrow(NostrError);
  });
});

/** The nostr app's answers (tiffin-nostr-core `handle`), with a key held by the test. */
function fakeApp(key: Uint8Array, refuse = false) {
  const asked: number[] = [];
  const t = {
    async request(_target: string, p: Uint8Array) {
      const op = p[0];
      asked.push(op);
      if (op === 1) return bytes([0], schnorr.getPublicKey(key));
      if (refuse) return Uint8Array.of(5);
      const head = bytes([0, 1], u16(300));
      if (op === 2) return bytes(head, schnorr.sign(p.subarray(1), key));
      const conv = conversationKey(key, p.subarray(1, 33));
      if (op === 3) {
        const b64 = nip44Encrypt(conv, new TextDecoder().decode(p.subarray(33)));
        return bytes(head, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      }
      const payload = btoa(String.fromCharCode(...p.subarray(33)));
      return bytes(head, new TextEncoder().encode(nip44Decrypt(conv, payload)));
    },
  } as unknown as Transport;
  return { t, asked };
}

describe("the Dabao", () => {
  it("signs events, and encrypts and decrypts with a touch", async () => {
    const key = schnorr.utils.randomSecretKey();
    const { t } = fakeApp(key);
    const d = await NostrDevice.open(() => t, "app");
    expect(d.pubkey).toBe(hex(schnorr.getPublicKey(key)));
    const [ev, a] = await d.signEvent({ kind: 1, content: "hello", tags: [] });
    expect(verifyEvent(ev)).toBe(true);
    expect(a).toEqual({ how: "hold", secondsLeft: 300 });
    const other = schnorr.utils.randomSecretKey();
    const [ct] = await d.encrypt(schnorr.getPublicKey(other), "hi ✓");
    expect(nip44Decrypt(conversationKey(other, d.publicKey), ct)).toBe("hi ✓");
    expect((await d.decrypt(schnorr.getPublicKey(other), ct))[0]).toBe("hi ✓");
    await expect(d.encrypt(schnorr.getPublicKey(other), "x".repeat(1793))).rejects.toThrow(NostrError);
  });
  it("says why it didn't", async () => {
    const { t } = fakeApp(schnorr.utils.randomSecretKey(), true);
    const d = await NostrDevice.open(() => t, "app");
    await expect(d.signEvent({ kind: 1 })).rejects.toThrow("Refused on the Dabao");
  });
});

describe("remote signer (nip-46)", () => {
  async function setup() {
    const key = schnorr.utils.randomSecretKey();
    const { t, asked } = fakeApp(key);
    const dev = await NostrDevice.open(() => t, "app");
    const state = newSignerState(["wss://relay.example"]);
    const sent: NostrEvent[] = [];
    const log: Activity[] = [];
    const touches: (string | null)[] = [];
    const s = new Signer(state, {
      device: () => dev,
      touch: (w) => touches.push(w),
      save: () => undefined,
      activity: (a) => log.push(a),
      relayStatus: () => undefined,
    });
    (s as unknown as { publish: (e: NostrEvent) => void }).publish = (e) => sent.push(e);
    const ck = schnorr.utils.randomSecretKey();
    const request = async (method: string, params: string[], from = ck) => {
      const conv = conversationKey(from, fromHex(s.pub));
      const content = nip44Encrypt(conv, JSON.stringify({ id: "r", method, params }));
      const ev = signHere(from, { pubkey: hex(schnorr.getPublicKey(from)), created_at: 1, kind: 24133, tags: [["p", s.pub]], content });
      await s.handle(ev);
      const reply = sent.pop()!;
      expect(verifyEvent(reply)).toBe(true);
      expect(reply.pubkey).toBe(s.pub);
      expect(reply.tags).toEqual([["p", hex(schnorr.getPublicKey(from))]]);
      return JSON.parse(nip44Decrypt(conv, reply.content));
    };
    return { s, state, dev, request, asked, log, touches, ck, sent };
  }

  it("serves apps that connected with the secret", async () => {
    const { s, state, dev, request, log, touches } = await setup();
    expect(bunkerUri(state)).toBe(`bunker://${s.pub}?relay=wss://relay.example&secret=${state.secret}`);
    expect((await request("get_public_key", [])).error).toMatch(/unauthorized/);
    expect((await request("connect", [s.pub, "nope"])).error).toMatch(/unauthorized/);
    const secret = state.secret;
    expect((await request("connect", [s.pub, secret])).result).toBe("ack");
    expect(state.secret).not.toBe(secret);
    expect((await request("ping", [])).result).toBe("pong");
    expect((await request("get_public_key", [])).result).toBe(dev.pubkey);
    const signed = JSON.parse((await request("sign_event", [JSON.stringify({ kind: 7, content: "+", tags: [], created_at: 3 })])).result);
    expect(verifyEvent(signed)).toBe(true);
    expect(signed.pubkey).toBe(dev.pubkey);
    expect(touches).toContain("Sign a reaction");
    expect(touches.at(-1)).toBeNull();
    expect((await request("nip04_decrypt", ["00", "x"])).error).toMatch(/NIP-04/);
    expect(log.map((a) => [a.method, a.ok])).toContainEqual(["sign_event", true]);
    // another app can't reuse the spent secret
    expect((await request("connect", [s.pub, secret], schnorr.utils.randomSecretKey())).error).toMatch(/unauthorized/);
  });

  it("answers requests one at a time, each once", async () => {
    const { s, state, request, asked, ck } = await setup();
    await request("connect", [s.pub, state.secret]);
    const conv = conversationKey(ck, fromHex(s.pub));
    const mk = (id: string) =>
      signHere(ck, {
        pubkey: hex(schnorr.getPublicKey(ck)),
        created_at: 1,
        kind: 24133,
        tags: [["p", s.pub]],
        content: nip44Encrypt(conv, JSON.stringify({ id, method: "sign_event", params: [JSON.stringify({ kind: 1, content: id, tags: [] })] })),
      });
    const a = mk("a");
    const before = asked.length;
    await Promise.all([s.handle(a), s.handle(mk("b")), s.handle(a)]);
    expect(asked.slice(before)).toEqual([2, 2]);
  });

  it("ignores forged requests", async () => {
    const { s, sent, ck } = await setup();
    const ev = signHere(ck, { pubkey: hex(schnorr.getPublicKey(ck)), created_at: 1, kind: 24133, tags: [], content: "x" });
    expect(await s.handle({ ...ev, content: "y" })).toBeNull();
    expect(sent).toEqual([]);
  });

  it("answers an app's nostrconnect address", async () => {
    const { s, state, sent, request, ck } = await setup();
    const client = hex(schnorr.getPublicKey(ck));
    const uri = `nostrconnect://${client}?relay=wss%3A%2F%2Fother.example&secret=s3&name=Some%20App`;
    expect(parseNostrconnect(uri)).toEqual({ client, relays: ["wss://other.example"], secret: "s3", name: "Some App" });
    (s as unknown as { listen: () => void }).listen = () => undefined;
    s.connectTo(uri);
    const ev = sent.pop()!;
    expect(JSON.parse(nip44Decrypt(conversationKey(ck, fromHex(s.pub)), ev.content)).result).toBe("s3");
    expect(state.relays).toContain("wss://other.example");
    expect(state.clients[client].name).toBe("Some App");
    expect((await request("ping", [])).result).toBe("pong");
    expect(() => parseNostrconnect(`nostrconnect://${client}?secret=x`)).toThrow(NostrError);
  });
});
