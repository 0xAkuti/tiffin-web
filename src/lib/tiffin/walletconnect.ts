// SPDX-License-Identifier: Apache-2.0
// WalletConnect v2, the wallet's side, written from its specs and reference code (no SDK): an app shows
// a wc: link, the wallet pairs with it through the relay, and the app then sends requests that the wallet
// answers. Everything between the two is encrypted with keys only they have (x25519, HKDF-SHA256,
// ChaCha20-Poly1305); the relay sees topics. The relay (relay.walletconnect.org) needs a project ID from
// Reown's dashboard, and a JWT signed with this client's own Ed25519 key.

import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { base58, base64, base64urlnopad } from "@scure/base";
import { bytes, fromHex, fromUtf8, hex, utf8, type Bytes } from "./bytes";

export const RELAY_URL = "wss://relay.walletconnect.org";

// --- keys and envelopes ---

/** The key two sides share: HKDF-SHA256 (no salt or info) of their x25519 secret. */
/** The app's icon: the first https one it names, kept with the session. */
const iconOf = (icons: unknown): string[] => {
  const i = Array.isArray(icons) ? icons.find((x) => typeof x === "string" && x.length < 512 && /^https:\/\/[^\s"'<>]+$/.test(x)) : undefined;
  return i ? [i] : [];
};

export const sharedKey = (secret: Uint8Array, peer: Uint8Array): Bytes =>
  hkdf(sha256, x25519.getSharedSecret(secret, peer), undefined, undefined, 32) as Bytes;

/** The topic of a key: its SHA-256, in hex. */
export const topicOf = (key: Uint8Array): string => hex(sha256(key));

/** A type 0 envelope, base64: 0x00 ‖ iv ‖ ChaCha20-Poly1305 of the text. */
export function seal(key: Uint8Array, text: string, iv: Uint8Array = randomBytes(12)): string {
  return base64.encode(bytes([0], iv, chacha20poly1305(key, iv).encrypt(utf8(text))));
}

/** The text of a type 0 envelope. */
export function unseal(key: Uint8Array, message: string): string {
  const b = base64.decode(message);
  if (b[0] !== 0) throw new Error(`envelope type ${b[0]} isn't supported`);
  return fromUtf8(chacha20poly1305(key, b.subarray(1, 13)).decrypt(b.subarray(13)));
}

export interface PairingUri {
  topic: string;
  key: Bytes;
  /** in seconds since 1970 */
  expiry: number;
}

/** The pairing in an app's link: wc:TOPIC@2?relay-protocol=irn&symKey=KEY&expiryTimestamp=… */
export function parseUri(uri: string): PairingUri {
  const m = /^wc:(?:\/\/)?([0-9a-f]{64})@(\d+)\?(.*)$/i.exec(uri.trim());
  if (!m) throw new Error("That isn’t a WalletConnect link (wc:…)");
  if (m[2] !== "2") throw new Error("That link is for an old WalletConnect version");
  const q = new URLSearchParams(m[3]);
  const key = q.get("symKey") ?? "";
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error("The link has no key");
  const protocol = q.get("relay-protocol");
  if (protocol && protocol !== "irn") throw new Error(`The link uses an unknown relay (${protocol})`);
  const expiry = Number(q.get("expiryTimestamp") ?? 0) || Math.floor(Date.now() / 1000) + 300;
  if (expiry * 1000 < Date.now()) throw new Error("The link has expired; get a new one from the app");
  return { topic: m[1].toLowerCase(), key: fromHex(key), expiry };
}

/** The relay's login: a JWT (EdDSA) from did:key of this client's Ed25519 key, for `aud` (the relay URL). */
export function relayJwt(seed: Uint8Array, aud: string, now = Date.now()): string {
  const iss = "did:key:z" + base58.encode(bytes([0xed, 0x01], ed25519.getPublicKey(seed)));
  const iat = Math.floor(now / 1000);
  const part = (o: object) => base64urlnopad.encode(utf8(JSON.stringify(o)));
  const data = `${part({ alg: "EdDSA", typ: "JWT" })}.${part({ iss, sub: hex(randomBytes(32)), aud, iat, exp: iat + 86400 })}`;
  return `${data}.${base64urlnopad.encode(ed25519.sign(utf8(data), seed))}`;
}

/** A JSON-RPC id between the two sides, as the SDK makes them: milliseconds × 1000 and a counter. */
let counter = 0;
const newId = () => Date.now() * 1000 + (counter++ % 1000);
/** The relay's own ids are bigger than JavaScript numbers (milliseconds × 10⁶ and a counter): kept as text. */
const relayId = () => (BigInt(Date.now()) * 1_000_000n + BigInt(counter++ % 65536)).toString();
/** JSON with the relay's ids as strings. */
const parseRelay = (text: string) => JSON.parse(text.replace(/"id":\s*(\d{16,})/g, '"id":"$1"'));

// --- what each message is published with (tag, time to live) ---

type Opts = { tag: number; ttl: number; prompt?: boolean };
const DAY = 86400;
const REQ: Record<string, Opts> = {
  wc_sessionSettle: { tag: 1102, ttl: 300 },
  wc_sessionUpdate: { tag: 1104, ttl: DAY },
  wc_sessionExtend: { tag: 1106, ttl: DAY },
  wc_sessionEvent: { tag: 1110, ttl: 300, prompt: true },
  wc_sessionDelete: { tag: 1112, ttl: DAY },
  wc_sessionPing: { tag: 1114, ttl: 30 },
};
const RES: Record<string, Opts> = {
  wc_pairingDelete: { tag: 1001, ttl: DAY },
  wc_pairingPing: { tag: 1003, ttl: 30 },
  wc_sessionPropose: { tag: 1101, ttl: 300 },
  wc_sessionUpdate: { tag: 1105, ttl: DAY },
  wc_sessionExtend: { tag: 1107, ttl: DAY },
  wc_sessionRequest: { tag: 1109, ttl: 300 },
  wc_sessionEvent: { tag: 1111, ttl: 300 },
  wc_sessionDelete: { tag: 1113, ttl: DAY },
  wc_sessionPing: { tag: 1115, ttl: 30 },
};
const REJECT_PROPOSAL: Opts = { tag: 1120, ttl: 300 };

export const ERRORS = {
  rejected: { code: 5000, message: "User rejected." },
  chains: { code: 5100, message: "Unsupported chains." },
  methods: { code: 5101, message: "Unsupported methods." },
  namespaces: { code: 5104, message: "Unsupported namespace key." },
  disconnected: { code: 6000, message: "User disconnected." },
};

// --- the relay ---

export type SocketFactory = (url: string) => WebSocket;

interface RelayHandlers {
  message(topic: string, message: string): void;
  state(up: boolean): void;
}

/** One websocket to the relay: JSON-RPC requests (irn_*), and messages on the topics it is subscribed to. */
export class Relay {
  private ws: WebSocket | null = null;
  private opening: Promise<WebSocket> | null = null;
  private pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private subs = new Map<string, string>();
  private closed = false;
  private retry = 0;

  constructor(
    private readonly url: string,
    private readonly projectId: string,
    private readonly seed: Uint8Array,
    private readonly on: RelayHandlers,
    private readonly socket: SocketFactory = (u) => new WebSocket(u),
  ) {}

  private open(): Promise<WebSocket> {
    if (this.closed) return Promise.reject(new Error("WalletConnect is off"));
    if (this.ws?.readyState === 1) return Promise.resolve(this.ws);
    this.opening ??= new Promise<WebSocket>((resolve, reject) => {
      const q = new URLSearchParams({ auth: relayJwt(this.seed, this.url), ua: "wc-2/tiffin-1/browser", projectId: this.projectId });
      const ws = this.socket(`${this.url}?${q}`);
      ws.onopen = () => {
        this.ws = ws;
        this.opening = null;
        this.retry = 0;
        this.on.state(true);
        resolve(ws);
      };
      ws.onmessage = (e) => this.receive(String(e.data));
      ws.onerror = () => undefined;
      ws.onclose = (e) => {
        const was = this.ws === ws;
        if (was) this.ws = null;
        if (this.opening && !was) {
          this.opening = null;
          reject(new Error(e.code === 1006 ? "Can’t reach the WalletConnect relay (check the project ID)" : `The relay closed (${e.code})`));
        }
        for (const p of this.pending.values()) p.reject(new Error("The relay connection closed"));
        this.pending.clear();
        this.on.state(false);
        if (was && !this.closed && this.subs.size) this.reconnect();
      };
    });
    return this.opening;
  }

  private reconnect() {
    const wait = Math.min(30_000, 1000 * 2 ** this.retry++);
    setTimeout(() => {
      if (this.closed) return;
      const topics = [...this.subs.keys()];
      this.subs.clear();
      Promise.all(topics.map((t) => this.subscribe(t))).catch(() => {
        if (!this.ws) this.reconnect();
      });
    }, wait);
  }

  private receive(text: string) {
    let m: { id?: string | number; method?: string; params?: { data?: { topic: string; message: string } }; result?: unknown; error?: { message?: string } };
    try {
      m = parseRelay(text);
    } catch {
      return;
    }
    if (m.method === "irn_subscription" && m.params?.data) {
      this.ws?.send(`{"id":${m.id},"jsonrpc":"2.0","result":true}`);
      this.on.message(m.params.data.topic, m.params.data.message);
      return;
    }
    const p = m.id !== undefined ? this.pending.get(String(m.id)) : undefined;
    if (!p) return;
    this.pending.delete(String(m.id));
    if (m.error) p.reject(new Error(m.error.message ?? "The relay refused it"));
    else p.resolve(m.result);
  }

  async request<T>(method: string, params: object): Promise<T> {
    const ws = await this.open();
    const id = relayId();
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("The relay didn’t answer"));
      }, 15_000);
      this.pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v as T)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      ws.send(`{"id":${id},"jsonrpc":"2.0","method":${JSON.stringify(method)},"params":${JSON.stringify(params)}}`);
    });
  }

  async subscribe(topic: string): Promise<void> {
    if (this.subs.has(topic)) return;
    this.subs.set(topic, await this.request<string>("irn_subscribe", { topic }));
  }

  async unsubscribe(topic: string): Promise<void> {
    const id = this.subs.get(topic);
    if (id === undefined) return;
    this.subs.delete(topic);
    await this.request("irn_unsubscribe", { topic, id }).catch(() => undefined);
  }

  publish(topic: string, message: string, o: Opts): Promise<unknown> {
    return this.request("irn_publish", { topic, message, ttl: o.ttl, tag: o.tag, ...(o.prompt ? { prompt: true } : {}) });
  }

  close() {
    this.closed = true;
    this.subs.clear();
    this.ws?.close();
    this.ws = null;
  }
}

// --- sessions ---

export interface Metadata {
  name: string;
  description: string;
  url: string;
  icons: string[];
}

/** An app asking to connect. */
export interface Proposal {
  id: number;
  pairing: string;
  peer: Metadata;
  peerKey: string;
  /** the EVM chains it asks for (eip155), and of those the ones it needs */
  chains: number[];
  required: number[];
  methods: string[];
  events: string[];
  /** why it can't be accepted, if so: it needs more than EVM chains */
  unsupported: string;
}

export interface Session {
  topic: string;
  key: string;
  peer: Metadata;
  account: string;
  chains: number[];
  methods: string[];
  events: string[];
  /** in seconds since 1970 */
  expiry: number;
}

/** A request from a connected app. */
export interface Request {
  id: number;
  topic: string;
  peer: Metadata;
  method: string;
  params: unknown;
  chainId: number;
}

interface Stored {
  seed: string;
  sessions: Session[];
}

export interface Options {
  projectId: string;
  metadata: Metadata;
  /** the account the sessions are for */
  account: string;
  /** methods and events this wallet answers */
  methods: string[];
  events: string[];
  relayUrl?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
  socket?: SocketFactory;
}

const STORE = "tiffin.walletconnect";
const WEEK = 7 * DAY;

type Rpc = { id: number; jsonrpc: "2.0"; method?: string; params?: unknown; result?: unknown; error?: { code: number; message: string } };

/** The eip155 chains of a namespace map, such as { eip155: { chains: ["eip155:1"] }, "eip155:10": {…} }. */
function chainsOf(ns: Record<string, { chains?: string[]; methods?: string[]; events?: string[] }> | undefined) {
  const chains = new Set<number>();
  const methods = new Set<string>();
  const events = new Set<string>();
  const other: string[] = [];
  for (const [k, v] of Object.entries(ns ?? {})) {
    const [space, ref] = k.split(":");
    if (space !== "eip155") {
      other.push(space);
      continue;
    }
    for (const c of ref ? [k] : (v.chains ?? [])) {
      const n = Number(c.split(":")[1]);
      if (Number.isSafeInteger(n) && n > 0) chains.add(n);
    }
    v.methods?.forEach((x) => methods.add(x));
    v.events?.forEach((x) => events.add(x));
  }
  return { chains: [...chains], methods: [...methods], events: [...events], other };
}

/** The wallet: pairs with apps, keeps their sessions (in localStorage) and passes on their requests. */
export class WalletConnect {
  sessions: Session[] = [];
  onProposal: (p: Proposal) => void = () => undefined;
  onRequest: (r: Request) => void = () => undefined;
  onSessions: (s: Session[]) => void = () => undefined;
  onRelay: (up: boolean) => void = () => undefined;

  private relay: Relay;
  private seed: Bytes;
  private storage: Options["storage"];
  /** pairing topics and their keys */
  private pairings = new Map<string, Bytes>();
  private seen = new Set<string>();

  /** the account it connects apps to */
  get account(): string {
    return this.o.account;
  }

  constructor(private readonly o: Options) {
    this.storage = o.storage ?? (typeof localStorage !== "undefined" ? localStorage : undefined);
    let stored: Stored | null = null;
    try {
      stored = JSON.parse(this.storage?.getItem(STORE) ?? "null");
    } catch {
      stored = null;
    }
    this.seed = stored?.seed && /^[0-9a-f]{64}$/.test(stored.seed) ? fromHex(stored.seed) : (randomBytes(32) as Bytes);
    const now = Date.now() / 1000;
    this.sessions = (stored?.sessions ?? []).filter((s) => s.expiry > now && s.account.toLowerCase() === o.account.toLowerCase());
    this.relay = new Relay(o.relayUrl ?? RELAY_URL, o.projectId, this.seed, { message: (t, m) => void this.receive(t, m), state: (up) => this.onRelay(up) }, o.socket);
    this.save();
  }

  /** Listens for the sessions it has. */
  async start(): Promise<void> {
    await Promise.all(this.sessions.map((s) => this.relay.subscribe(s.topic)));
  }

  close() {
    this.relay.close();
  }

  private save() {
    // other accounts' sessions stay
    let all: Session[] = [];
    try {
      all = (JSON.parse(this.storage?.getItem(STORE) ?? "null") as Stored | null)?.sessions ?? [];
    } catch {
      all = [];
    }
    const mine = (s: Session) => s.account.toLowerCase() === this.o.account.toLowerCase();
    const now = Date.now() / 1000;
    this.storage?.setItem(STORE, JSON.stringify({ seed: hex(this.seed), sessions: [...all.filter((s) => !mine(s) && s.expiry > now), ...this.sessions] }));
    this.onSessions([...this.sessions]);
  }

  /** Pairs with an app's wc: link; its proposal comes to onProposal. */
  async pair(uri: string): Promise<void> {
    const p = parseUri(uri);
    this.pairings.set(p.topic, p.key);
    await this.relay.subscribe(p.topic);
  }

  private key(topic: string): Bytes | undefined {
    const s = this.sessions.find((x) => x.topic === topic);
    return s ? fromHex(s.key) : this.pairings.get(topic);
  }

  private async send(topic: string, payload: Rpc, o: Opts) {
    const key = this.key(topic);
    if (!key) throw new Error("Not connected to that app");
    await this.relay.publish(topic, seal(key, JSON.stringify(payload)), o);
  }

  private async receive(topic: string, message: string) {
    const h = hex(sha256(utf8(topic + message)));
    if (this.seen.has(h)) return;
    this.seen.add(h);
    const key = this.key(topic);
    if (!key) return;
    let m: Rpc;
    try {
      m = JSON.parse(unseal(key, message));
    } catch {
      return;
    }
    if (!m.method) return; // answers: the app's to our settle and events need nothing
    const answer = (result: unknown) => (RES[m.method!] ? this.send(topic, { id: m.id, jsonrpc: "2.0", result }, RES[m.method!]).catch(() => undefined) : undefined);
    switch (m.method) {
      case "wc_sessionPropose":
        return this.proposal(topic, m);
      case "wc_sessionRequest": {
        const s = this.sessions.find((x) => x.topic === topic);
        const p = m.params as { request?: { method?: string; params?: unknown }; chainId?: string };
        if (!s || !p?.request?.method) return;
        return this.onRequest({ id: m.id, topic, peer: s.peer, method: p.request.method, params: p.request.params, chainId: Number(String(p.chainId).split(":")[1]) });
      }
      case "wc_sessionDelete":
        await answer(true);
        return this.forget(topic);
      case "wc_pairingDelete":
        await answer(true);
        this.pairings.delete(topic);
        return this.relay.unsubscribe(topic);
      case "wc_sessionPing":
      case "wc_pairingPing":
      case "wc_sessionEvent":
        return answer(true);
    }
  }

  private proposal(pairing: string, m: Rpc) {
    const p = m.params as {
      proposer?: { publicKey?: string; metadata?: Partial<Metadata> };
      requiredNamespaces?: Record<string, { chains?: string[]; methods?: string[]; events?: string[] }>;
      optionalNamespaces?: Record<string, { chains?: string[]; methods?: string[]; events?: string[] }>;
    };
    if (!p?.proposer?.publicKey || !/^[0-9a-f]{64}$/i.test(p.proposer.publicKey)) return;
    const req = chainsOf(p.requiredNamespaces);
    const opt = chainsOf(p.optionalNamespaces);
    const md = p.proposer.metadata ?? {};
    this.onProposal({
      id: m.id,
      pairing,
      peer: { name: String(md.name ?? "An app"), description: String(md.description ?? ""), url: String(md.url ?? ""), icons: iconOf(md.icons) },
      peerKey: p.proposer.publicKey.toLowerCase(),
      chains: [...new Set([...req.chains, ...opt.chains])],
      required: req.chains,
      methods: [...new Set([...req.methods, ...opt.methods])],
      events: [...new Set([...req.events, ...opt.events])],
      unsupported: req.other.length ? `It needs ${req.other.join(", ")} too` : "",
    });
  }

  /** Accepts an app's proposal for the account, on the chains it asked for (or `fallback`). */
  async approve(p: Proposal, fallback: number[]): Promise<Session> {
    if (p.unsupported) throw new Error(p.unsupported);
    const secret = x25519.utils.randomSecretKey();
    const mine = hex(x25519.getPublicKey(secret));
    const key = sharedKey(secret, fromHex(p.peerKey));
    const topic = topicOf(key);
    const chains = p.chains.length ? p.chains : fallback;
    const methods = [...new Set([...this.o.methods, ...p.methods])];
    const events = [...new Set([...this.o.events, ...p.events])];
    const expiry = Math.floor(Date.now() / 1000) + WEEK;
    const s: Session = { topic, key: hex(key), peer: p.peer, account: this.o.account, chains, methods, events, expiry };
    const settle = {
      relay: { protocol: "irn" },
      namespaces: { eip155: { chains: chains.map((c) => `eip155:${c}`), accounts: chains.map((c) => `eip155:${c}:${this.o.account}`), methods, events } },
      controller: { publicKey: mine, metadata: this.o.metadata },
      expiry,
    };
    const pairingKey = this.pairings.get(p.pairing);
    if (!pairingKey) throw new Error("The app’s link is no longer open; get a new one");
    this.sessions.push(s);
    try {
      await this.relay.subscribe(topic);
      // the answer to the proposal on the pairing topic and the session's settle request on its own, together
      const answer = seal(pairingKey, JSON.stringify({ id: p.id, jsonrpc: "2.0", result: { relay: { protocol: "irn" }, responderPublicKey: mine } }));
      const settleMsg = seal(key, JSON.stringify({ id: newId(), jsonrpc: "2.0", method: "wc_sessionSettle", params: settle }));
      await this.relay
        .request("wc_approveSession", { sessionTopic: topic, pairingTopic: p.pairing, sessionProposalResponse: answer, sessionSettlementRequest: settleMsg, ttl: 300 })
        .catch(async () => {
          // a relay without it: one after the other
          await this.relay.publish(p.pairing, answer, RES.wc_sessionPropose);
          await this.relay.publish(topic, settleMsg, REQ.wc_sessionSettle);
        });
    } catch (e) {
      this.sessions = this.sessions.filter((x) => x !== s);
      await this.relay.unsubscribe(topic);
      throw e;
    }
    this.save();
    this.pairings.delete(p.pairing);
    void this.relay.unsubscribe(p.pairing);
    return s;
  }

  async reject(p: Proposal): Promise<void> {
    await this.send(p.pairing, { id: p.id, jsonrpc: "2.0", error: ERRORS.rejected }, REJECT_PROPOSAL).catch(() => undefined);
    this.pairings.delete(p.pairing);
    await this.relay.unsubscribe(p.pairing);
  }

  respond(r: Request, result: unknown): Promise<void> {
    return this.send(r.topic, { id: r.id, jsonrpc: "2.0", result }, RES.wc_sessionRequest);
  }

  fail(r: Request, error: { code: number; message: string }): Promise<void> {
    return this.send(r.topic, { id: r.id, jsonrpc: "2.0", error }, RES.wc_sessionRequest);
  }

  /** Tells the apps on `chainId` that it is the chain now. */
  async chainChanged(chainId: number): Promise<void> {
    await Promise.all(
      this.sessions
        .filter((s) => s.chains.includes(chainId) && s.events.includes("chainChanged"))
        .map((s) =>
          this.send(s.topic, { id: newId(), jsonrpc: "2.0", method: "wc_sessionEvent", params: { event: { name: "chainChanged", data: chainId }, chainId: `eip155:${chainId}` } }, REQ.wc_sessionEvent).catch(() => undefined),
        ),
    );
  }

  async disconnect(topic: string): Promise<void> {
    await this.send(topic, { id: newId(), jsonrpc: "2.0", method: "wc_sessionDelete", params: ERRORS.disconnected }, REQ.wc_sessionDelete).catch(() => undefined);
    await this.forget(topic);
  }

  private async forget(topic: string) {
    this.sessions = this.sessions.filter((s) => s.topic !== topic);
    this.save();
    await this.relay.unsubscribe(topic);
  }
}
