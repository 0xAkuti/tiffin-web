// SPDX-License-Identifier: Apache-2.0
// Read-only checks against a real Dabao through tiffin's board bridge (TIFFIN_LIVE=1): what it
// runs and keeps, the computer sides it keeps, age recipients, the SSH key, an app's list. No
// touches, nothing changed on the device.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sshKeys } from "../src/lib/tiffin/ssh";
import { bytes, fromHex, hex, u32, utf8 } from "../src/lib/tiffin/bytes";
import { frameFind, type Frame } from "../src/lib/tiffin/frames";
import { Transport, type Link, type OutFrame } from "../src/lib/tiffin/transport";
import { Tiffin } from "../src/lib/tiffin/core";
import { resetPrefs } from "../src/lib/tiffin/prefs";
import { AgeApp } from "../src/lib/tiffin/age";
import { APPS, memoryKeys, TIFFIN } from "./fake";
import { Package } from "../src/lib/tiffin/package";
import { schnorr } from "@noble/curves/secp256k1.js";
import { conversationKey, nip44Decrypt, NOSTR_APP_ID, NostrDevice, npub, verifyEvent } from "../src/lib/tiffin/nostr";
import { pageFair } from "./pagefair";
import { Chain, EthPqDevice, ETHPQ_APP_ID, PqAccount, toHex, type Eip1193 } from "../src/lib/tiffin/ethpq";
import { messageHash } from "../src/lib/tiffin/eip712";
import { calldata } from "../src/lib/tiffin/abi";

class BoardLink implements Link {
  readonly label = "board bridge";
  async exchange(frames: OutFrame[]): Promise<Frame[]> {
    const out = execFileSync(join(TIFFIN, "tools/board"), [frames.length === 1 ? "frame" : "frames"], {
      input: bytes(...frames.map((f) => f.bytes)),
      timeout: 120_000,
    }).toString();
    const lines = out.split("\n").filter((l) => l.startsWith("FRAME "));
    return lines.map((l, i) => {
      const f = frameFind(fromHex(l.slice(6).trim()), frames[i].seq).frame;
      if (!f) throw new Error("corrupt reply");
      return f;
    });
  }
  async close() {}
}

describe.skipIf(!process.env.TIFFIN_LIVE)("a real Dabao (read only)", () => {
  const t = new Transport(new BoardLink());
  const tf = new Tiffin(() => t, async () => false, memoryKeys());

  it("shows what it runs, and learns each installed app's computer side from it", async () => {
    resetPrefs();
    const s = await tf.snapshot();
    console.log(
      s.apps.map((a) => `${a.title} ${a.version} ${a.place} ${a.status} host:${a.host ? "yes" : "no"} dev:${a.devKey || "?"}`).join("\n"),
      `\nfirmware: ${s.firmware.map((a) => a.title).join(", ")}; room ${s.ramRoom}; keys ${s.origin}; computers ${s.computers.length}`,
    );
    expect(s.firmware.length).toBeGreaterThan(0);
    for (const a of s.apps.filter((x) => x.place === "kept")) expect(a.host, a.appId).not.toBeNull();
  }, 300_000);

  it("says what uses its memory and storage, and names paired computers", async () => {
    const s = await tf.snapshot();
    const u = await tf.usage(s);
    console.log(u.rows.map((r) => `${r.title}: ram ${r.ram} code ${r.stored} data ${r.data}`).join("\n"), "\nsystem", u.system, u.ram, u.store, u.data);
    expect(u.ram?.[0]).toBe(2048 * 1024);
    expect(u.system).toBeGreaterThan(0);
    let compared = 0;
    for (const a of s.apps.filter((x) => x.place === "kept")) {
      const row = u.rows.find((r) => r.key === a.key)!;
      expect(row.stored, a.title).toBeGreaterThan(0);
      // the install sheet's numbers are the Dabao's: its RAM limit and the store bytes it takes
      const file = readdirSync(APPS).find((f) => f.endsWith(".tfn") && f.includes(`-${a.version}.`) && new Package(readFileSync(join(APPS, f)), f).appId === a.appId);
      if (!file) continue;
      const fp = new Package(readFileSync(join(APPS, file)), file).footprint()!;
      expect([fp.keptRam, fp.stored], a.title).toEqual([a.ramLimit, row.stored]);
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
    expect(Object.keys(s.computerNames).length).toBe(s.computers.length);
  }, 300_000);

  it("gives the age app's recipients", async () => {
    const r = await new AgeApp(t).recipients();
    console.log(r.x25519, r.pq?.slice(0, 40));
    expect(r.x25519).toMatch(/^age1[0-9a-z]{58}$/);
    expect(r.pq).toMatch(/^age1pq1/);
  }, 120_000);

  it("gives the SSH key and the Authenticator's accounts without a touch", async () => {
    const k = await sshKeys((p) => t.request("io.github.0xakuti.tiffin.ssh", p));
    expect(k.ed25519).toMatch(/^ssh-ed25519 \S+ dabao$/);
    expect(k.pq).toMatch(/^ssh-mldsa44-ed25519 \S{1828} dabao$/); // the SSH app 1.3 and later
    const s = await tf.snapshot();
    const totp = s.apps.find((a) => a.appId === "io.github.0xakuti.tiffin.totp" && a.host);
    if (totp) {
      const r = await tf.runCommand(totp.appId, totp.host!, totp.key, "list", {});
      console.log("totp accounts:", r.records?.map((x) => x.name));
      expect(Array.isArray(r.records)).toBe(true);
    }
  }, 300_000);
});

describe.skipIf(!process.env.TIFFIN_LIVE)("a real Dabao: Ethereum accounts and Nostr", () => {
  const t = new Transport(new BoardLink());
  const tf = new Tiffin(() => t, async () => false, memoryKeys());
  // the dev console's stand-in for a touch of PB1 (the next request within 30 s)
  const press = () => execFileSync(join(TIFFIN, "tools/board"), ["console", "press"]);

  it("lists the Ethereum accounts on both paths (no touch)", async () => {
    const s = await tf.snapshot();
    const eth = s.apps.find((a) => a.appId === "io.github.0xakuti.tiffin.eth" && a.host?.cli);
    expect(eth, "Ethereum 2.2 with its commands on the board").toBeTruthy();
    const live = await tf.runCommand(eth!.appId, eth!.host!, eth!.key, "accounts", { count: "2" });
    const std = await tf.runCommand(eth!.appId, eth!.host!, eth!.key, "accounts", { path: "standard", count: "2" });
    console.log(live.records, std.records);
    expect(live.records?.map((r) => r.path)).toEqual(["m/44'/60'/0'/0/0", "m/44'/60'/1'/0/0"]);
    expect(std.records?.[1].path).toBe("m/44'/60'/0'/0/1");
    // account 0 is the same key on both
    expect(live.records?.[0].address).toBe(std.records?.[0].address);
  }, 300_000);

  it("gives the Nostr key, signs an event and does NIP-44 with a touch", async () => {
    const s = await tf.snapshot();
    const a = s.apps.find((x) => x.appId === NOSTR_APP_ID && x.state === "running");
    expect(a, "the Nostr app running on the board").toBeTruthy();
    const d = await NostrDevice.open(() => t, `${a!.appId}@${a!.key}`);
    console.log("nostr:", npub(d.publicKey));
    press();
    const [ev] = await d.signEvent({ kind: 1, content: "from the web app's live test", tags: [] });
    expect(verifyEvent(ev)).toBe(true);
    const other = schnorr.utils.randomSecretKey();
    press();
    const [ct] = await d.encrypt(schnorr.getPublicKey(other), "hello");
    expect(nip44Decrypt(conversationKey(other, d.publicKey), ct)).toBe("hello");
  }, 300_000);
});

describe.skipIf(!process.env.TIFFIN_LIVE)("a real Dabao: dice, blackjack and passwords", () => {
  // the pages' own checks (tiffin-apps apps/*/page.html), with the requests the pages send
  const t = new Transport(new BoardLink());
  const tf = new Tiffin(() => t, async () => false, memoryKeys());
  const target = async (appId: string) => {
    const a = (await tf.snapshot()).apps.find((x) => x.appId === appId && x.state === "running");
    return a ? `${appId}@${a.key}` : null;
  };
  const ask = async (to: string, payload: Uint8Array) => {
    const r = await t.request(to, payload);
    expect(r[0], `the app answered ${r[0]}`).toBe(0);
    return r;
  };
  const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

  it("rolls dice this computer can verify (TIFFIN_LIVE_DICE=1: the dice app runs)", async (ctx) => {
    const to = process.env.TIFFIN_LIVE_DICE ? await target("io.github.0xakuti.tiffin.dice") : null;
    if (!to) return ctx.skip();
    const fair = pageFair("dice");
    const key = (await ask(to, Uint8Array.of(1))).slice(1);
    let last = 0;
    for (const [count, sides] of [[1, 6], [3, 6], [10, 100], [2, 20], [5, 2]]) {
      const nonce = random(16);
      const r = await fair.roll(await ask(to, bytes([2, count, sides], nonce)), count, sides, nonce, key);
      console.log(`roll ${r.n}: ${count}d${sides} ${r.dice.join(" ")} verified ${r.verified}`);
      expect(r.verified).toBe(true);
      expect(r.dice.length).toBe(count);
      expect(r.n).toBeGreaterThan(last);
      last = r.n;
    }
  }, 300_000);

  it("deals fair blackjack hands and keeps the chips (TIFFIN_LIVE_BLACKJACK=1)", async (ctx) => {
    const to = process.env.TIFFIN_LIVE_BLACKJACK ? await target("io.github.0xakuti.tiffin.blackjack") : null;
    if (!to) return ctx.skip();
    const fair = pageFair("blackjack");
    const key = (await ask(to, Uint8Array.of(1))).slice(1);
    const op = async (...p: (number[] | Uint8Array)[]) => fair.parseTable(await ask(to, bytes(...p)));
    let tb = await op([2]);
    if (tb.hand?.outcome === fair.Outcome.Playing) tb = await op([5]);
    if (tb.chips === 0) tb = await op([7]);
    for (let n = 0; n < 4; n++) {
      const before = tb.chips;
      const seed = random(16);
      tb = await op([3], u32(1), seed);
      expect(await fair.checkHand(key, tb.hand, seed)).toBeNull();
      while (tb.hand.outcome === fair.Outcome.Playing) tb = await op([fair.total(tb.hand.player).total < 17 ? 4 : 5]);
      const h = tb.hand;
      console.log(`hand ${h.no}: you ${h.player.map(fair.cardName).join(" ")}, dealer ${h.dealer.map(fair.cardName).join(" ")}, outcome ${h.outcome}, paid ${h.paid}, chips ${tb.chips}`);
      expect(await fair.checkHand(key, h, seed)).toBeNull();
      expect(tb.chips).toBe(before - h.bet + h.paid);
    }
  }, 600_000);

  it("makes passwords and lists logins without a touch (TIFFIN_LIVE_PASSWORDS=1)", async (ctx) => {
    const to = process.env.TIFFIN_LIVE_PASSWORDS ? await target("io.github.0xakuti.tiffin.passwords") : null;
    if (!to) return ctx.skip();
    const text = (r: Uint8Array) => new TextDecoder().decode(r.subarray(2, 2 + r[1]));
    const made = text(await ask(to, Uint8Array.of(5, 24, 15)));
    const list = await ask(to, Uint8Array.of(1));
    console.log(`made ${made.length} characters; list reply ${list.length} bytes`);
    expect(made).toMatch(/^[A-Za-z0-9!#$%&*+\-=?@^_]{24}$/);
    expect(made).toMatch(/[a-z]/);
    expect(made).toMatch(/[A-Z]/);
    expect(made).toMatch(/[0-9]/);
    expect(made).toMatch(/[!#$%&*+\-=?@^_]/);
    expect(text(await ask(to, Uint8Array.of(5, 8, 4)))).toMatch(/^\d{8}$/);
  }, 300_000);
});

// A test chain stands in for the browser wallet's: ETHPQ_RPC is anvil (a fork of Sepolia, say), whose
// impersonated account plays the wallet.
/** The signature an ERC-6492 one wraps: abi.decode(sig[:-32], (address, bytes, bytes))[2]. */
function decodeInner(sig: Uint8Array): Uint8Array {
  const word = (at: number) => Number(BigInt(toHex(sig.subarray(at, at + 32))));
  const at = word(64);
  return sig.subarray(at + 32, at + 32 + word(at));
}

describe.skipIf(!process.env.TIFFIN_LIVE || !process.env.ETHPQ_RPC)("a real Dabao: a post-quantum account on a test chain", () => {
  const t = new Transport(new BoardLink());
  const tf = new Tiffin(() => t, async () => false, memoryKeys());
  const press = () => execFileSync(join(TIFFIN, "tools/board"), ["console", "press"]);
  const rpc = async (method: string, ...params: unknown[]) => {
    const r = await (await fetch(process.env.ETHPQ_RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
    return r.result;
  };
  const wallet = (me: string): Eip1193 => ({
    request: ({ method, params = [] }) => (method === "eth_requestAccounts" || method === "eth_accounts" ? Promise.resolve([me]) : rpc(method, ...params)),
  });
  const someone = async (code = "0x") => {
    const a = "0x" + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await rpc("anvil_setBalance", a, "0x8AC7230489E80000");
    await rpc("anvil_impersonateAccount", a);
    if (code !== "0x") await rpc("anvil_setCode", a, code);
    return a;
  };

  it("sets the chain up, funds the account and sends from it with a touch", async () => {
    const a = (await tf.snapshot()).apps.find((x) => x.appId === ETHPQ_APP_ID && x.state === "running");
    expect(a, "the Ethereum PQ app running on the board").toBeTruthy();
    const dev = new EthPqDevice(t, `${a!.appId}@${a!.key}`);
    const key = await dev.key();
    const me = await someone();
    const chain = new Chain(wallet(me));
    const steps: string[] = [];
    await PqAccount.deploy(chain, me, (name) => steps.push(name));
    console.log("deployed:", steps.join(", ") || "nothing, it was there");
    expect(await PqAccount.missing(chain)).toEqual([]);
    const acc = await PqAccount.of(chain, key);
    await chain.receipt(await chain.send({ from: me, to: acc.address, value: 10n ** 16n }));
    const to = "0x000000000000000000000000000000000000bEEF";
    const before = await chain.balance(to);
    const sign = async (h: Uint8Array) => {
      press();
      let touched = false;
      const sig = await dev.sign(h, () => (touched = true), () => undefined);
      expect(touched).toBe(true);
      return sig;
    };
    const paid = async (tx: string) => {
      const r = await chain.receipt(tx);
      const t = await rpc("eth_getTransactionByHash", tx);
      return BigInt(r.gasUsed) * BigInt(t.gasPrice);
    };
    // a message signed before the account exists comes with how to make it (ERC-6492); what it wraps is the
    // signature the account takes once it does (EIP-1271)
    const hash = messageHash(utf8("hello from a test"));
    const early = await acc.signHash(hash, sign);
    expect(hex(early.subarray(-32))).toBe("64926492".repeat(8));
    const inner = decodeInner(early);
    // one send that makes the account, then two calls in one batch: a send, and an ERC-20 approve whose
    // call data is checked by trying it
    const token = await someone();
    await rpc("anvil_setCode", token, "0x600160005260206000f3"); // returns 1 to anything
    for (const calls of [
      [{ to, value: 10n ** 14n, data: new Uint8Array() }],
      [
        { to, value: 10n ** 14n, data: new Uint8Array() },
        { to: token, value: 0n, data: calldata("approve(address,uint256)", [to, 5n]) },
      ],
    ]) {
      const p = await acc.plan(me, calls);
      const { balance: b0 } = await acc.funds();
      const w0 = await chain.balance(me);
      const tx = await acc.send(me, p, sign, () => undefined);
      const f = await acc.funds();
      const back = (await chain.balance(me)) - w0 + (await paid(tx));
      console.log(`${calls.length} call(s) in ${tx}: gas ${p.callGas} + ${p.preGas}; the wallet paid ${await paid(tx)}, got back ${back}; deposit ${f.deposit}; tried first: ${p.tried}`);
      expect(f.balance).toBeLessThan(b0);
    }
    expect(await chain.balance(to)).toBe(before + 2n * 10n ** 14n);
    const valid = async (sig: Uint8Array) => toHex((await chain.call(acc.address, calldata("isValidSignature(bytes32,bytes)", [hash, sig]))).subarray(0, 4));
    expect(await valid(inner)).toBe("0x1626ba7e");
    expect(await valid(await acc.signHash(hash, sign))).toBe("0x1626ba7e");
    const bad = inner.slice();
    bad[50] ^= 1;
    expect(await valid(bad)).toBe("0xffffffff");
    // a call that would fail is caught before signing
    const nothing = await someone();
    await rpc("anvil_setCode", nothing, "0x60006000fd"); // reverts
    await expect(acc.plan(me, [{ to: nothing, value: 0n, data: calldata("approve(address,uint256)", [to, 5n]) }])).rejects.toThrow();
    // the EntryPoint takes no operation from an account with code
    const smart = await someone("0xef0100" + "11".repeat(20));
    const p = await acc.plan(me, [{ to, value: 1n, data: new Uint8Array() }]);
    await expect(acc.send(smart, p, async () => new Uint8Array(), () => undefined)).rejects.toThrow(/smart account/);
  }, 600_000);
});
