// SPDX-License-Identifier: Apache-2.0
// Manifests with wallet paths (format 3), as cargo tiffin writes them, and what people see.

import { describe, expect, it } from "vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytes, u32, utf8 } from "../src/lib/tiffin/bytes";
import { parseManifest, verifyManifest, walletInfo, type WalletPath } from "../src/lib/tiffin/manifest";

const sk = new Uint8Array(32).fill(7);

function manifest(perms: number, wallets?: [number, number, number | null][], fmt = wallets ? 3 : 2): Uint8Array {
  const id = utf8("com.example.btc");
  const head = bytes(u32(fmt), u32(1000), u32(perms | (16 << 16)), u32(id.length));
  const pad = new Uint8Array(64);
  pad.set(id);
  const dev = ed25519.getPublicKey(sk);
  const code = new Uint8Array(64).fill(9);
  const area = new Uint8Array(wallets ? 48 : 0);
  (wallets ?? []).forEach(([p, c, a], k) => {
    area.set([1, a === null ? 2 : 3, 0, 0], k * 16);
    area.set(bytes(u32(p), u32(c), u32(a ?? 0)), k * 16 + 4);
  });
  const sig = ed25519.sign(bytes(utf8("tiffin.app.v1\0"), head, id, dev, code, area), sk);
  return bytes(head, pad, dev, code, sig, area);
}

describe("wallet paths", () => {
  it("reads and verifies format 3", () => {
    const m = parseManifest(manifest(3, [[84, 0, null], [44, 60, 2]]));
    expect(m.format).toBe(3);
    expect(verifyManifest(m)).toBe(true);
    expect(m.wallets).toEqual([
      { purpose: 84, coin: 0, account: null },
      { purpose: 44, coin: 60, account: 2 },
    ]);
  });

  it("reads format 2's wallet permissions as paths", () => {
    const m = parseManifest(manifest(3 | 64 | 128));
    expect(verifyManifest(m)).toBe(true);
    expect(m.wallets.map((w) => walletInfo(w).path)).toEqual(["m/44'/60'", "m/44'/1237'"]);
  });

  it("refuses bad paths", () => {
    expect(() => parseManifest(manifest(3, [[84, 0, null], [84, 0, 1]]))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3 | 64, [[84, 0, null]]))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3, [[45, 0, null]]))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3, []))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3, undefined, 3))).toThrow(/240 bytes, not 288/);
    const m = manifest(3, [[84, 0, null]]);
    m[8] ^= 1; // a changed permission no longer verifies
    expect(verifyManifest(parseManifest(m))).toBe(false);
    const w = manifest(3, [[84, 0, null]]);
    w[248] = 1; // nor a changed coin
    expect(verifyManifest(parseManifest(w))).toBe(false);
  });

  it("names the coins", () => {
    const info = (w: WalletPath) => walletInfo(w);
    expect(info({ purpose: 84, coin: 0, account: null })).toMatchObject({
      title: "Bitcoin accounts",
      line: "Uses the Bitcoin accounts (SegWit) of your recovery phrase",
      path: "m/84'/0'",
      sensitive: true,
    });
    expect(info({ purpose: 44, coin: 60, account: 2 }).title).toBe("Ethereum account 2");
    expect(info({ purpose: 44, coin: 60, account: null }).line).toMatch(/every EVM chain/);
    expect(info({ purpose: 44, coin: 1237, account: null }).title).toBe("Nostr identity");
    expect(info({ purpose: 44, coin: 501, account: null })).toMatchObject({ title: "Coin 501 keys", icon: "alert" });
  });
});
