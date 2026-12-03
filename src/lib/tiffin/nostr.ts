// SPDX-License-Identifier: Apache-2.0
// The Dabao's Nostr key (the nostr app, tiffin docs/nostr.md): the app holds the recovery
// phrase's key (NIP-06), signs event ids and does NIP-44 after a touch. This is the browser's
// side: events (NIP-01), npub (NIP-19), NIP-44 v2 for the signer's own channel, and a remote
// signer (NIP-46) that Nostr apps reach through relays. The CLI's tiffin_cli/nostr.py is the same.

import { schnorr, secp256k1 } from "@noble/curves/secp256k1.js";
import { chacha20 } from "@noble/ciphers/chacha.js";
import { expand, extract } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base64, bech32 } from "@scure/base";
import { bytes, equal, fromHex, fromUtf8, getU16, hex, u16, utf8, type Bytes } from "./bytes";
import { TIMEOUT, TOUCH_TIMEOUT, type Transport } from "./transport";

export const NOSTR_APP_ID = "io.github.0xakuti.tiffin.nostr";
const OP_KEY = 1;
const OP_SIGN = 2;
const OP_ENCRYPT = 3;
const OP_DECRYPT = 4;
const STATUS: Record<number, string> = {
  1: "The Nostr app refused the request",
  2: "Nobody touched the Dabao",
  3: "The Dabao has no Nostr key yet: set it up first",
  4: "The Dabao is waiting for a touch for something else",
  5: "Refused on the Dabao",
  6: "The message isn't for this key, or it was changed",
};
export const MAX_PLAINTEXT = 1792;
export const KIND_NIP46 = 24133;
export const DEFAULT_RELAYS = ["wss://relay.nsec.app", "wss://nos.lol"];

export class NostrError extends Error {}

// ---- keys and events ----

export const npub = (pub: Uint8Array): string => bech32.encode("npub", bech32.toWords(pub), 1000);

/** A public key from hex or npub. */
export function parsePubkey(s: string): Bytes {
  s = s.trim();
  try {
    if (s.startsWith("npub1")) {
      const d = bech32.decode(s as `${string}1${string}`, 1000);
      const b = Uint8Array.from(bech32.fromWords(d.words)) as Bytes;
      if (d.prefix === "npub" && b.length === 32) return b;
    } else if (/^[0-9a-f]{64}$/i.test(s)) return fromHex(s.toLowerCase());
  } catch {
    // below
  }
  throw new NostrError("A public key is 64 hex digits or an npub");
}

export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}
export type Unsigned = Omit<NostrEvent, "id" | "sig">;

export function eventId(e: Unsigned): Bytes {
  return sha256(utf8(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))) as Bytes;
}

/** A client's event to sign, checked, with this key. */
export function unsignedEvent(ev: unknown, pubkey: string): Unsigned {
  const e = ev as Partial<Unsigned> | null;
  if (!e || typeof e !== "object") throw new NostrError("An event is a JSON object");
  const { kind, content = "", tags = [], created_at = Math.floor(Date.now() / 1000) } = e;
  if (typeof kind !== "number" || !Number.isInteger(kind) || kind < 0 || kind > 65535) throw new NostrError("An event needs a kind (0-65535)");
  if (typeof content !== "string") throw new NostrError("An event's content is text");
  if (!Array.isArray(tags) || !tags.every((t) => Array.isArray(t) && t.every((x) => typeof x === "string")))
    throw new NostrError("An event's tags are lists of text");
  if (e.pubkey !== undefined && e.pubkey !== pubkey) throw new NostrError("The event is for another key");
  if (typeof created_at !== "number" || !Number.isInteger(created_at) || created_at < 0) throw new NostrError("created_at is a Unix time");
  return { pubkey, created_at, kind, tags, content };
}

// ---- NIP-44 v2 ----

export function conversationKey(secret: Uint8Array, peer: Uint8Array): Bytes {
  const shared = secp256k1.getSharedSecret(secret, bytes([2], peer)).subarray(1, 33);
  return extract(sha256, shared, utf8("nip44-v2")) as Bytes;
}

export function paddedLen(n: number): number {
  if (n <= 32) return 32;
  const next = 1 << (32 - Math.clz32(n - 1));
  const chunk = next <= 256 ? 32 : next / 8;
  return chunk * (Math.floor((n - 1) / chunk) + 1);
}

function messageKeys(conv: Uint8Array, nonce: Uint8Array) {
  const k = expand(sha256, conv, nonce, 76);
  return { key: k.subarray(0, 32), nonce: k.subarray(32, 44), mac: k.subarray(44, 76) };
}

export function nip44Encrypt(conv: Uint8Array, text: string, nonce: Uint8Array = crypto.getRandomValues(new Uint8Array(32))): string {
  const data = utf8(text);
  if (data.length < 1 || data.length > 65535) throw new NostrError("NIP-44 takes 1 to 65535 bytes");
  const k = messageKeys(conv, nonce);
  const padded = bytes(u16(data.length).reverse(), data, new Uint8Array(paddedLen(data.length) - data.length));
  const ct = chacha20(k.key, k.nonce, padded);
  return base64.encode(bytes([2], nonce, ct, hmac(sha256, k.mac, bytes(nonce, ct))));
}

export function nip44Decrypt(conv: Uint8Array, payload: string): string {
  let raw: Uint8Array;
  try {
    raw = base64.decode(payload);
  } catch {
    throw new NostrError("Not a NIP-44 message");
  }
  if (raw.length < 99 || raw[0] !== 2) throw new NostrError("Not a NIP-44 v2 message");
  const nonce = raw.subarray(1, 33);
  const ct = raw.subarray(33, raw.length - 32);
  const k = messageKeys(conv, nonce);
  if (!equal(hmac(sha256, k.mac, bytes(nonce, ct)), raw.subarray(raw.length - 32))) throw new NostrError("The message isn't for this key, or it was changed");
  const padded = chacha20(k.key, k.nonce, ct);
  const n = (padded[0] << 8) | padded[1];
  if (!n || padded.length !== 2 + paddedLen(n)) throw new NostrError("Bad NIP-44 padding");
  return fromUtf8(padded.subarray(2, 2 + n));
}

/** An event signed with a key held here (the signer's own channel key). */
export function signHere(secret: Uint8Array, e: Unsigned): NostrEvent {
  const id = eventId(e);
  return { ...e, id: hex(id), sig: hex(schnorr.sign(id, secret)) };
}

export function verifyEvent(e: NostrEvent): boolean {
  try {
    return hex(eventId(e)) === e.id && schnorr.verify(fromHex(e.sig), fromHex(e.id), fromHex(e.pubkey));
  } catch {
    return false;
  }
}

// ---- the Dabao ----

/** How a touch went: a tap, a hold that unlocked the app (seconds left), or the open window. */
export interface Approval {
  how: "tap" | "hold" | "window";
  secondsLeft: number;
}

export class NostrDevice {
  /** when the app's touch window closes, as its last answer said (0: locked) */
  unlockedUntil = 0;

  constructor(
    private t: () => Transport,
    readonly target: string,
    readonly publicKey: Bytes,
  ) {}

  static async open(t: () => Transport, target: string): Promise<NostrDevice> {
    const r = await call(t(), target, Uint8Array.of(OP_KEY), TIMEOUT);
    if (r.length !== 32) throw new NostrError("The Nostr app answered something unexpected");
    return new NostrDevice(t, target, r);
  }

  get pubkey(): string {
    return hex(this.publicKey);
  }

  private async touched(payload: Uint8Array): Promise<[Bytes, Approval]> {
    const r = await call(this.t(), this.target, payload, TOUCH_TIMEOUT);
    if (r.length < 3) throw new NostrError("The Nostr app answered something unexpected");
    const how = r[0] === 1 ? "hold" : r[0] === 2 ? "window" : "tap";
    const secondsLeft = getU16(r, 1);
    this.unlockedUntil = how === "tap" ? 0 : Date.now() + secondsLeft * 1000;
    return [r.subarray(3) as Bytes, { how, secondsLeft }];
  }

  async signEvent(ev: unknown): Promise<[NostrEvent, Approval]> {
    const e = unsignedEvent(ev, this.pubkey);
    const id = eventId(e);
    const [sig, a] = await this.touched(bytes([OP_SIGN], id));
    if (sig.length !== 64 || !schnorr.verify(sig, id, this.publicKey)) throw new NostrError("The Dabao's signature doesn't check out");
    return [{ ...e, id: hex(id), sig: hex(sig) }, a];
  }

  async encrypt(peer: Uint8Array, text: string): Promise<[string, Approval]> {
    const data = utf8(text);
    if (data.length < 1 || data.length > MAX_PLAINTEXT) throw new NostrError(`The Dabao encrypts 1 to ${MAX_PLAINTEXT} bytes`);
    const [p, a] = await this.touched(bytes([OP_ENCRYPT], peer, data));
    return [base64.encode(p), a];
  }

  async decrypt(peer: Uint8Array, payload: string): Promise<[string, Approval]> {
    let raw: Uint8Array;
    try {
      raw = base64.decode(payload);
    } catch {
      throw new NostrError("Not a NIP-44 message");
    }
    if (raw.length > 2048 - 33) throw new NostrError("Too long for the Dabao to decrypt");
    const [p, a] = await this.touched(bytes([OP_DECRYPT], peer, raw));
    return [fromUtf8(p), a];
  }
}

async function call(t: Transport, target: string, payload: Uint8Array, timeout: number): Promise<Bytes> {
  const r = await t.request(target, payload, timeout);
  if (!r.length || r[0] !== 0) throw new NostrError(STATUS[r[0]] ?? "No answer from the Nostr app");
  return r.subarray(1) as Bytes;
}

// ---- the remote signer (NIP-46) ----

export interface SignerState {
  /** the signer's channel key (hex): not the Nostr key, which stays on the Dabao */
  key: string;
  /** the secret of the bunker address; used once */
  secret: string;
  relays: string[];
  /** apps (their channel keys) allowed to send requests */
  clients: Record<string, { since: number; how: "secret" | "nostrconnect"; name?: string }>;
}

export function newSignerState(relays = DEFAULT_RELAYS): SignerState {
  return { key: hex(schnorr.utils.randomSecretKey()), secret: hex(crypto.getRandomValues(new Uint8Array(16))), relays: [...relays], clients: {} };
}

export function bunkerUri(s: SignerState): string {
  const pub = hex(schnorr.getPublicKey(fromHex(s.key)));
  // relay addresses as they are (as clients show them): only what would break the query is escaped
  const q = (r: string) => r.replace(/[%&#+\s]/g, encodeURIComponent);
  return `bunker://${pub}?${s.relays.map((r) => `relay=${q(r)}`).join("&")}&secret=${s.secret}`;
}

export function parseNostrconnect(uri: string): { client: string; relays: string[]; secret: string; name?: string } {
  let u: URL;
  try {
    u = new URL(uri.trim());
  } catch {
    throw new NostrError("Not a nostrconnect:// address");
  }
  if (u.protocol !== "nostrconnect:") throw new NostrError("Not a nostrconnect:// address");
  const client = hex(parsePubkey(u.hostname || u.pathname.replace(/^\/\//, "")));
  const relays = u.searchParams.getAll("relay");
  const secret = u.searchParams.get("secret");
  if (!relays.length || !secret) throw new NostrError("The nostrconnect address has no relay or no secret");
  return { client, relays, secret, name: u.searchParams.get("name") ?? undefined };
}

/** What a request asked and how it went, for the page's activity list. */
export interface Activity {
  at: number;
  client: string;
  method: string;
  detail: string;
  ok: boolean;
  error?: string;
}

export interface SignerHooks {
  device: () => NostrDevice | null;
  /** says what the Dabao is waiting for (null: nothing) */
  touch: (what: string | null) => void;
  save: (s: SignerState) => void;
  activity: (a: Activity) => void;
  relayStatus: (url: string, up: boolean) => void;
}

/** A NIP-46 remote signer: apps that connected with the secret (or through their nostrconnect
 * address) send requests on the relays; the Dabao answers those that need its key, after a touch. */
export class Signer {
  readonly pub: string;
  private key: Bytes;
  private sockets = new Map<string, WebSocket>();
  private seen = new Set<string>();
  private stopped = false;
  private retry = new Map<string, number>();

  constructor(
    readonly state: SignerState,
    private hooks: SignerHooks,
  ) {
    this.key = fromHex(state.key);
    this.pub = hex(schnorr.getPublicKey(this.key));
  }

  start(): void {
    this.stopped = false;
    for (const r of this.state.relays) this.listen(r);
  }

  stop(): void {
    this.stopped = true;
    for (const ws of this.sockets.values()) ws.close();
    this.sockets.clear();
  }

  private listen(url: string): void {
    if (this.stopped || this.sockets.has(url)) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.hooks.relayStatus(url, false);
      return;
    }
    this.sockets.set(url, ws);
    ws.onopen = () => {
      this.retry.set(url, 2000);
      this.hooks.relayStatus(url, true);
      ws.send(JSON.stringify(["REQ", "tiffin", { kinds: [KIND_NIP46], "#p": [this.pub], since: Math.floor(Date.now() / 1000) - 10 }]));
    };
    ws.onmessage = (m) => {
      let msg: unknown;
      try {
        msg = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (Array.isArray(msg) && msg[0] === "EVENT" && msg[2] && typeof msg[2] === "object") void this.handle(msg[2] as NostrEvent);
    };
    ws.onclose = () => {
      this.sockets.delete(url);
      this.hooks.relayStatus(url, false);
      if (this.stopped) return;
      const wait = this.retry.get(url) ?? 2000;
      this.retry.set(url, Math.min(wait * 2, 60_000));
      setTimeout(() => this.listen(url), wait);
    };
  }

  private publish(ev: NostrEvent, relays?: string[]): void {
    const msg = JSON.stringify(["EVENT", ev]);
    for (const url of relays ?? [...this.sockets.keys()]) {
      const ws = this.sockets.get(url);
      if (ws?.readyState === WebSocket.OPEN) ws.send(msg);
      else {
        // a relay this signer doesn't listen on (a nostrconnect address's): once
        const once = ws ?? new WebSocket(url);
        once.addEventListener("open", () => {
          once.send(msg);
          if (!this.sockets.has(url)) setTimeout(() => once.close(), 5000);
        });
      }
    }
  }

  private reply(client: string, id: string, result?: string, error?: string, relays?: string[]): void {
    const body: Record<string, string> = { id, result: result ?? "" };
    if (error) body.error = error;
    const content = nip44Encrypt(conversationKey(this.key, fromHex(client)), JSON.stringify(body));
    const ev = signHere(this.key, { pubkey: this.pub, created_at: Math.floor(Date.now() / 1000), kind: KIND_NIP46, tags: [["p", client]], content });
    this.publish(ev, relays);
  }

  private authorize(client: string, how: "secret" | "nostrconnect", name?: string): void {
    this.state.clients[client] = { since: Math.floor(Date.now() / 1000), how, ...(name ? { name } : {}) };
    this.hooks.save(this.state);
  }

  forget(client: string): void {
    delete this.state.clients[client];
    this.hooks.save(this.state);
  }

  /** Answers a nostrconnect:// address an app shows: it can send requests from now on. */
  connectTo(uri: string): string {
    const c = parseNostrconnect(uri);
    for (const r of c.relays) if (!this.state.relays.includes(r)) this.state.relays.push(r);
    this.authorize(c.client, "nostrconnect", c.name);
    for (const r of c.relays) this.listen(r);
    this.reply(c.client, hex(crypto.getRandomValues(new Uint8Array(8))), c.secret, undefined, c.relays);
    return c.client;
  }

  private queue: Promise<unknown> = Promise.resolve();

  /** One request, after the ones before it (one touch prompt at a time): answered on the
   * relays; returns what was answered (for tests). */
  handle(ev: NostrEvent): Promise<{ result?: string; error?: string } | null> {
    if (this.seen.has(ev.id)) return Promise.resolve(null);
    this.seen.add(ev.id);
    const p = this.queue.then(() => this.process(ev));
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async process(ev: NostrEvent): Promise<{ result?: string; error?: string } | null> {
    if (ev.kind !== KIND_NIP46 || !verifyEvent(ev)) return null;
    const client = ev.pubkey;
    let req: { id: string; method: string; params: string[] };
    try {
      req = JSON.parse(nip44Decrypt(conversationKey(this.key, fromHex(client)), ev.content));
      if (typeof req.id !== "string" || typeof req.method !== "string") return null;
    } catch {
      return null;
    }
    const params = Array.isArray(req.params) ? req.params : [];
    const known = client in this.state.clients;
    let result: string | undefined;
    let error: string | undefined;
    let detail = "";
    try {
      const dev = () => {
        const d = this.hooks.device();
        if (!d) throw new NostrError("The Dabao isn't connected");
        return d;
      };
      if (req.method === "connect") {
        if (params[1] && params[1] === this.state.secret) {
          this.authorize(client, "secret");
          this.state.secret = hex(crypto.getRandomValues(new Uint8Array(16)));
          this.hooks.save(this.state);
          result = "ack";
        } else if (known) result = "ack";
        else error = "unauthorized: use the bunker address with its secret";
      } else if (!known) error = "unauthorized: connect first";
      else if (req.method === "ping") result = "pong";
      else if (req.method === "get_public_key") result = dev().pubkey;
      else if (req.method === "sign_event") {
        const e = JSON.parse(params[0] ?? "null");
        detail = `kind ${e?.kind}`;
        this.hooks.touch(`Sign ${describeKind(e?.kind)}`);
        result = JSON.stringify((await dev().signEvent(e))[0]);
      } else if (req.method === "nip44_encrypt") {
        detail = "a message";
        this.hooks.touch("Encrypt a message");
        result = (await dev().encrypt(parsePubkey(params[0] ?? ""), params[1] ?? ""))[0];
      } else if (req.method === "nip44_decrypt") {
        detail = "a message";
        this.hooks.touch("Decrypt a message");
        result = (await dev().decrypt(parsePubkey(params[0] ?? ""), params[1] ?? ""))[0];
      } else if (req.method === "nip04_encrypt" || req.method === "nip04_decrypt") error = "NIP-04 isn't supported: use NIP-44";
      else if (req.method === "get_relays") result = JSON.stringify(Object.fromEntries(this.state.relays.map((r) => [r, { read: true, write: true }])));
      else error = `${req.method} isn't supported`;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      this.hooks.touch(null);
    }
    this.reply(client, req.id, result, error);
    if (req.method !== "ping")
      this.hooks.activity({ at: Date.now(), client, method: req.method, detail, ok: !error, ...(error ? { error } : {}) });
    return { result, error };
  }
}

/** What an event kind is, in a few words. */
export function describeKind(kind: unknown): string {
  const names: Record<number, string> = {
    0: "your profile",
    1: "a note",
    3: "your follow list",
    4: "a direct message",
    5: "a deletion",
    6: "a repost",
    7: "a reaction",
    13: "a sealed message",
    1059: "a gift-wrapped message",
    9734: "a zap request",
    10002: "your relay list",
    22242: "a relay login",
    24242: "a file upload login",
    27235: "a website login",
    30023: "an article",
  };
  return typeof kind === "number" ? (names[kind] ?? `an event of kind ${kind}`) : "an event";
}
