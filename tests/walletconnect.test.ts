// SPDX-License-Identifier: Apache-2.0
// WalletConnect's wallet side: its crypto against vectors from Python's cryptography, and a whole session
// with an app through a relay in memory.
import { describe, expect, it } from "vitest";
import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { base58, base64urlnopad } from "@scure/base";
import { fromHex, fromUtf8, hex, utf8 } from "../src/lib/tiffin/bytes";
import { messageBytes, messageHash, typedDataHash } from "../src/lib/tiffin/eip712";
import { parseUri, Relay, RELAY_URL, relayJwt, seal, sharedKey, topicOf, unseal, WalletConnect, type Proposal, type Request, type Session } from "../src/lib/tiffin/walletconnect";

describe("walletconnect crypto", () => {
  it("derives keys, topics and envelopes as the reference does", () => {
    const pub = x25519.getPublicKey(new Uint8Array(32).fill(2));
    expect(hex(pub)).toBe("ce8d3ad1ccb633ec7b70c17814a5c76ecd029685050d344745ba05870e587d59");
    const key = sharedKey(new Uint8Array(32).fill(1), pub);
    expect(hex(key)).toBe("cfe64b3a58371451aa931b549552ee76ba01b9e87e196eb7fe91ad4594913244");
    expect(topicOf(key)).toBe("7ea0d8e3085cce12bf0ce3d9f6e832632dce2a10232d8b950c3ff9fee3fd9732");
    const iv = Uint8Array.from({ length: 12 }, (_, i) => i);
    expect(seal(key, '{"a":1}', iv)).toBe("AAABAgMEBQYHCAkKC1kU2uWyvKpOQNT4IH8Aj8hjS61cA4EI");
    expect(unseal(key, seal(key, "héllo"))).toBe("héllo");
    expect(() => unseal(new Uint8Array(32), seal(key, "x"))).toThrow();
  });

  it("reads wc: links", () => {
    const t = "a".repeat(64);
    const k = "b".repeat(64);
    const later = Math.floor(Date.now() / 1000) + 200;
    const p = parseUri(`wc:${t}@2?relay-protocol=irn&symKey=${k}&expiryTimestamp=${later}`);
    expect(p.topic).toBe(t);
    expect(hex(p.key)).toBe(k);
    expect(p.expiry).toBe(later);
    expect(() => parseUri(`wc:${t}@1?bridge=x&key=${k}`)).toThrow(/old/);
    expect(() => parseUri("https://example.com")).toThrow(/WalletConnect/);
    expect(() => parseUri(`wc:${t}@2?symKey=${k}&expiryTimestamp=1000`)).toThrow(/expired/);
  });

  it("signs the relay's JWT with a did:key", () => {
    const seed = new Uint8Array(32).fill(7);
    const jwt = relayJwt(seed, "wss://relay.walletconnect.org", 1_700_000_000_000);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(fromUtf8(base64urlnopad.decode(h)))).toEqual({ alg: "EdDSA", typ: "JWT" });
    const claims = JSON.parse(fromUtf8(base64urlnopad.decode(p)));
    expect(claims).toMatchObject({ aud: "wss://relay.walletconnect.org", iat: 1_700_000_000, exp: 1_700_086_400 });
    expect(claims.iss).toMatch(/^did:key:z6Mk/);
    const key = base58.decode(claims.iss.slice(9));
    expect([...key.subarray(0, 2)]).toEqual([0xed, 0x01]);
    expect(ed25519.verify(base64urlnopad.decode(s), utf8(`${h}.${p}`), key.subarray(2))).toBe(true);
  });
});

describe("what apps ask to sign", () => {
  it("hashes messages (EIP-191) as cast does", () => {
    expect(hex(messageHash(messageBytes("hello")))).toBe("50b2c43fd39106bafbba0da34fc430e1f91e3c96ea2acee2bc34119f92b37750");
    expect(hex(messageHash(messageBytes("0x68656c6c6f")))).toBe("50b2c43fd39106bafbba0da34fc430e1f91e3c96ea2acee2bc34119f92b37750");
  });

  it("hashes typed data (EIP-712's example)", () => {
    const mail = {
      types: {
        EIP712Domain: [
          { name: "name", type: "string" },
          { name: "version", type: "string" },
          { name: "chainId", type: "uint256" },
          { name: "verifyingContract", type: "address" },
        ],
        Person: [
          { name: "name", type: "string" },
          { name: "wallet", type: "address" },
        ],
        Mail: [
          { name: "from", type: "Person" },
          { name: "to", type: "Person" },
          { name: "contents", type: "string" },
        ],
      },
      primaryType: "Mail",
      domain: { name: "Ether Mail", version: "1", chainId: 1, verifyingContract: "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" },
      message: {
        from: { name: "Cow", wallet: "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826" },
        to: { name: "Bob", wallet: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" },
        contents: "Hello, Bob!",
      },
    };
    expect(hex(typedDataHash(mail))).toBe("be609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2");
    // without EIP712Domain in types, from the domain's fields
    const { EIP712Domain: _, ...types } = mail.types;
    expect(hex(typedDataHash({ ...mail, types }))).toBe("be609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2");
  });
});

// --- a relay in memory: topics, a mailbox for each, and subscribers ---

type Sock = { send(s: string): void; close(): void; onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: (e: { code: number }) => void; onerror?: () => void; readyState: number };

class MemoryRelay {
  mail = new Map<string, string[]>();
  subs = new Map<string, Set<Sock>>();
  urls: string[] = [];
  methods: string[] = [];
  ids: string[] = [];

  socket = (url: string): WebSocket => {
    this.urls.push(url);
    const s: Sock = {
      readyState: 0,
      send: (text) => this.handle(s, JSON.parse(text.replace(/"id":(\d{16,})/g, '"id":"$1"'))),
      close: () => {
        for (const set of this.subs.values()) set.delete(s);
        s.readyState = 3;
        s.onclose?.({ code: 1000 });
      },
    };
    setTimeout(() => {
      s.readyState = 1;
      s.onopen?.();
    }, 0);
    return s as unknown as WebSocket;
  };

  /** To the topic's subscribers but the sender; kept until one listens if there are none. */
  publish(topic: string, message: string, from?: Sock) {
    const subs = [...(this.subs.get(topic) ?? [])].filter((x) => x !== from);
    if (subs.length) for (const s of subs) s.onmessage?.({ data: JSON.stringify({ id: Date.now(), jsonrpc: "2.0", method: "irn_subscription", params: { id: "sub", data: { topic, message, publishedAt: Date.now() } } }) });
    else this.mail.set(topic, [...(this.mail.get(topic) ?? []), message]);
  }

  handle(s: Sock, m: { id: string; method?: string; params: Record<string, string> }) {
    if (!m.method) return;
    this.methods.push(m.method);
    this.ids.push(m.id);
    const reply = (result: unknown) => setTimeout(() => s.onmessage?.({ data: `{"id":${m.id},"jsonrpc":"2.0","result":${JSON.stringify(result)}}` }), 0);
    const p = m.params;
    if (m.method === "irn_subscribe") {
      this.subs.set(p.topic, (this.subs.get(p.topic) ?? new Set()).add(s));
      reply("sub-" + p.topic.slice(0, 6));
      const waiting = this.mail.get(p.topic) ?? [];
      this.mail.delete(p.topic);
      setTimeout(() => waiting.forEach((w) => s.onmessage?.({ data: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "irn_subscription", params: { id: "sub", data: { topic: p.topic, message: w } } }) })), 1);
    } else if (m.method === "irn_unsubscribe") {
      this.subs.get(p.topic)?.delete(s);
      reply(true);
    } else if (m.method === "irn_publish") {
      this.publish(p.topic, p.message, s);
      reply(true);
    } else if (m.method === "wc_approveSession") {
      this.publish(p.pairingTopic, p.sessionProposalResponse, s);
      this.publish(p.sessionTopic, p.sessionSettlementRequest, s);
      reply(true);
    }
  }
}

/** The app's side, as far as the test needs it. */
class App {
  pairingKey = new Uint8Array(32).fill(9);
  pairing = topicOf(this.pairingKey);
  secret = new Uint8Array(32).fill(3);
  inbox: { topic: string; m: Record<string, unknown> }[] = [];
  sessionKey: Uint8Array | null = null;
  constructor(readonly relay: MemoryRelay) {
    const sock = {
      readyState: 1,
      send: () => undefined,
      close: () => undefined,
      onmessage: (e: { data: string }) => {
        const d = JSON.parse(e.data).params.data;
        const key = d.topic === this.pairing ? this.pairingKey : this.sessionKey!;
        this.inbox.push({ topic: d.topic, m: JSON.parse(unseal(key, d.message)) });
      },
    };
    relay.subs.set(this.pairing, new Set([sock as unknown as Sock]));
    this.sock = sock as unknown as Sock;
  }
  sock: Sock;
  uri = () => `wc:${this.pairing}@2?expiryTimestamp=${Math.floor(Date.now() / 1000) + 300}&relay-protocol=irn&symKey=${hex(this.pairingKey)}`;
  propose() {
    // published before the wallet listens: the relay keeps it
    this.relay.subs.delete(this.pairing);
    const params = {
      relays: [{ protocol: "irn" }],
      proposer: { publicKey: hex(x25519.getPublicKey(this.secret)), metadata: { name: "Test app", description: "", url: "https://app.example", icons: ["javascript:alert(1)", "https://app.example/icon.png"] } },
      requiredNamespaces: {},
      optionalNamespaces: { eip155: { chains: ["eip155:11155111", "eip155:1"], methods: ["eth_sendTransaction", "personal_sign"], events: ["chainChanged"] } },
    };
    this.relay.publish(this.pairing, seal(this.pairingKey, JSON.stringify({ id: 1, jsonrpc: "2.0", method: "wc_sessionPropose", params })));
    this.relay.subs.set(this.pairing, new Set([this.sock]));
  }
  listen(topic: string) {
    this.relay.subs.set(topic, (this.relay.subs.get(topic) ?? new Set()).add(this.sock));
  }
  send(topic: string, m: object) {
    this.relay.publish(topic, seal(this.sessionKey!, JSON.stringify(m)), this.sock);
  }
}

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const ACCOUNT = "0x37E4217190B8D6Bf0F6294cE2bd1cC2dE0bBb08A";

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("a session through a relay", () => {
  it("pairs, settles, answers a request and disconnects", async () => {
    const relay = new MemoryRelay();
    const app = new App(relay);
    const storage = memoryStorage();
    const make = () =>
      new WalletConnect({
        projectId: "p1",
        account: ACCOUNT,
        metadata: { name: "Tiffin", description: "", url: "https://tiffin.example", icons: [] },
        methods: ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4"],
        events: ["chainChanged", "accountsChanged"],
        storage,
        socket: relay.socket,
      });
    const wc = make();
    const proposals: Proposal[] = [];
    const requests: Request[] = [];
    let sessions: Session[] = [];
    wc.onProposal = (p) => proposals.push(p);
    wc.onRequest = (r) => requests.push(r);
    wc.onSessions = (s) => (sessions = s);

    app.propose();
    await wc.pair(app.uri());
    await tick();
    expect(relay.ids.every((x) => /^\d{19}$/.test(x))).toBe(true);
    expect(relay.urls[0]).toMatch(/^wss:\/\/relay\.walletconnect\.org\?auth=.*&projectId=p1$/);
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ id: 1, peer: { name: "Test app", url: "https://app.example", icons: ["https://app.example/icon.png"] }, chains: [11155111, 1], unsupported: "" });

    const s = await wc.approve(proposals[0], [11155111]);
    await tick();
    expect(sessions).toHaveLength(1);
    // the app: the answer on the pairing topic gives it the session's key
    const answer = app.inbox.find((x) => x.topic === app.pairing)!.m as { id: number; result: { responderPublicKey: string } };
    expect(answer.id).toBe(1);
    app.sessionKey = sharedKey(app.secret, fromHex(answer.result.responderPublicKey));
    expect(topicOf(app.sessionKey)).toBe(s.topic);
    // the settle request was kept for it until it listened
    app.listen(s.topic);
    const settle = relay.mail.get(s.topic)!.map((x) => JSON.parse(unseal(app.sessionKey!, x)))[0];
    relay.mail.delete(s.topic);
    expect(settle.method).toBe("wc_sessionSettle");
    expect(settle.params.namespaces.eip155.accounts).toEqual([`eip155:11155111:${ACCOUNT}`, `eip155:1:${ACCOUNT}`]);
    expect(settle.params.namespaces.eip155.methods).toContain("eth_signTypedData_v4");
    expect(relay.methods).toContain("wc_approveSession");

    app.send(s.topic, { id: 42, jsonrpc: "2.0", method: "wc_sessionRequest", params: { request: { method: "personal_sign", params: ["0x68656c6c6f", ACCOUNT] }, chainId: "eip155:11155111" } });
    await tick();
    expect(requests).toEqual([{ id: 42, topic: s.topic, peer: s.peer, method: "personal_sign", params: ["0x68656c6c6f", ACCOUNT], chainId: 11155111 }]);
    await wc.respond(requests[0], "0x00ff");
    await tick();
    expect(app.inbox.at(-1)!.m).toEqual({ id: 42, jsonrpc: "2.0", result: "0x00ff" });

    // a ping is answered by itself
    app.send(s.topic, { id: 43, jsonrpc: "2.0", method: "wc_sessionPing", params: {} });
    await tick();
    expect(app.inbox.at(-1)!.m).toEqual({ id: 43, jsonrpc: "2.0", result: true });

    // the session is kept for the next visit
    wc.close();
    const again = make();
    expect(again.sessions.map((x) => x.topic)).toEqual([s.topic]);
    await again.start();
    await again.disconnect(s.topic);
    await tick();
    expect(again.sessions).toEqual([]);
    expect(app.inbox.at(-1)!.m).toMatchObject({ method: "wc_sessionDelete", params: { code: 6000 } });
    expect(JSON.parse(storage.m.get("tiffin.walletconnect")!).sessions).toEqual([]);
    again.close();
  });

  it("refuses an app that needs another kind of chain", async () => {
    const relay = new MemoryRelay();
    const app = new App(relay);
    const wc = new WalletConnect({ projectId: "p", account: ACCOUNT, metadata: { name: "T", description: "", url: "", icons: [] }, methods: [], events: [], storage: memoryStorage(), socket: relay.socket });
    let got: Proposal | null = null;
    wc.onProposal = (p) => (got = p);
    const params = { proposer: { publicKey: hex(x25519.getPublicKey(app.secret)), metadata: { name: "Sol app" } }, requiredNamespaces: { solana: { chains: ["solana:x"], methods: [], events: [] } } };
    relay.subs.delete(app.pairing);
    relay.publish(app.pairing, seal(app.pairingKey, JSON.stringify({ id: 5, jsonrpc: "2.0", method: "wc_sessionPropose", params })));
    relay.subs.set(app.pairing, new Set([app.sock]));
    await wc.pair(app.uri());
    await tick();
    expect(got!.unsupported).toMatch(/solana/);
    await expect(wc.approve(got!, [1])).rejects.toThrow(/solana/);
    await wc.reject(got!);
    await tick();
    expect(app.inbox.at(-1)!.m).toMatchObject({ id: 5, error: { code: 5000 } });
    wc.close();
  });
});

// The real relay, with a project ID in WC_PROJECT_ID: the wallet and an app (this test, with the same
// envelopes) pair, settle and answer a request through relay.walletconnect.org.
describe.skipIf(!process.env.WC_PROJECT_ID)("a session through the real relay", () => {
  it("pairs, settles and answers a request", async () => {
    const projectId = process.env.WC_PROJECT_ID!;
    const got: { topic: string; m: Record<string, unknown> }[] = [];
    const pairingKey = crypto.getRandomValues(new Uint8Array(32));
    const pairing = topicOf(pairingKey);
    const secret = crypto.getRandomValues(new Uint8Array(32));
    let sessionKey: Uint8Array | null = null;
    const app: Relay = new Relay(RELAY_URL, projectId, crypto.getRandomValues(new Uint8Array(32)), {
      message: (topic, message) => got.push({ topic, m: JSON.parse(unseal(topic === pairing ? pairingKey : sessionKey!, message)) }),
      state: () => undefined,
    });
    await app.subscribe(pairing);
    const params = {
      relays: [{ protocol: "irn" }],
      proposer: { publicKey: hex(x25519.getPublicKey(secret)), metadata: { name: "Relay test", description: "", url: "https://example.com", icons: [] } },
      requiredNamespaces: {},
      optionalNamespaces: { eip155: { chains: ["eip155:11155111"], methods: ["personal_sign"], events: ["chainChanged"] } },
    };
    await app.request("wc_proposeSession", { pairingTopic: pairing, sessionProposal: seal(pairingKey, JSON.stringify({ id: 7, jsonrpc: "2.0", method: "wc_sessionPropose", params })), ttl: 300 });

    const wc = new WalletConnect({ projectId, account: ACCOUNT, metadata: { name: "Tiffin test", description: "", url: "https://example.com", icons: [] }, methods: ["personal_sign"], events: ["chainChanged"], storage: memoryStorage() });
    const proposal = new Promise<Proposal>((r) => (wc.onProposal = r));
    const request = new Promise<Request>((r) => (wc.onRequest = r));
    await wc.pair(`wc:${pairing}@2?relay-protocol=irn&symKey=${hex(pairingKey)}&expiryTimestamp=${Math.floor(Date.now() / 1000) + 300}`);
    const p = await proposal;
    expect(p.peer.name).toBe("Relay test");
    const s = await wc.approve(p, [11155111]);

    const until = async (f: () => boolean) => {
      for (let i = 0; i < 100 && !f(); i++) await tick(100);
      expect(f()).toBe(true);
    };
    await until(() => got.some((x) => x.topic === pairing && "result" in x.m));
    const answer = got.find((x) => x.topic === pairing && "result" in x.m)!.m as { result: { responderPublicKey: string } };
    sessionKey = sharedKey(secret, fromHex(answer.result.responderPublicKey));
    expect(topicOf(sessionKey)).toBe(s.topic);
    await app.subscribe(s.topic);
    await until(() => got.some((x) => x.m.method === "wc_sessionSettle"));

    await app.publish(s.topic, seal(sessionKey, JSON.stringify({ id: 8, jsonrpc: "2.0", method: "wc_sessionRequest", params: { request: { method: "personal_sign", params: ["0x68656c6c6f", ACCOUNT] }, chainId: "eip155:11155111" } })), { tag: 1108, ttl: 300 });
    const r = await request;
    expect(r.method).toBe("personal_sign");
    await wc.respond(r, "0x00" + "ab".repeat(7740));
    await until(() => got.some((x) => x.m.id === 8 && "result" in x.m));
    expect((got.find((x) => x.m.id === 8 && "result" in x.m)!.m.result as string).length).toBe(2 + 2 * 7741);
    await wc.disconnect(s.topic);
    wc.close();
    app.close();
  }, 60_000);
});
