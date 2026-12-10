// SPDX-License-Identifier: Apache-2.0
// Manifests with wallet paths, as cargo tiffin writes them, and what people see.

import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytes, u32, utf8 } from "../src/lib/tiffin/bytes";
import { MANIFEST_LEN, parseManifest, verifyManifest, walletInfo, type WalletPath } from "../src/lib/tiffin/manifest";
import NAMES from "../src/lib/tiffin/wallet-paths.json";

const sk = new Uint8Array(32).fill(7);

/** `wallets`: [curve (1 secp256k1, 2 ed25519, 3 nist256p1), indexes]. */
function manifest(perms: number, wallets: [number, number[]][] = [], fmt = 3, areaLen = 224): Uint8Array {
  const id = utf8("com.example.btc");
  const head = bytes(u32(fmt), u32(1000), u32(perms | (16 << 16)), u32(id.length));
  const pad = new Uint8Array(64);
  pad.set(id);
  const dev = ed25519.getPublicKey(sk);
  const code = new Uint8Array(64).fill(9);
  const area = new Uint8Array(areaLen);
  wallets.forEach(([curve, ix], k) => {
    area.set([curve, ix.length, 0, 0], k * 28);
    area.set(bytes(...ix.map(u32)), k * 28 + 4);
  });
  const sig = ed25519.sign(bytes(utf8("tiffin.app.v1\0"), head, id, dev, code, area), sk);
  return bytes(head, pad, dev, code, sig, area);
}

const k1 = (...path: number[]): WalletPath => ({ curve: "secp256k1", path });

describe("wallet paths", () => {
  it("reads and verifies them, on every curve", () => {
    const m = parseManifest(manifest(3, [[1, [84, 0]], [1, [44, 60, 2]], [2, [44, 501, 0, 0]], [3, [44, 888]]]));
    expect(m.format).toBe(3);
    expect(verifyManifest(m)).toBe(true);
    expect(m.wallets).toEqual([k1(84, 0), k1(44, 60, 2), { curve: "ed25519", path: [44, 501, 0, 0] }, { curve: "nist256p1", path: [44, 888] }]);
    expect(parseManifest(manifest(3)).wallets).toEqual([]);
  });

  it("refuses bad paths and old formats", () => {
    expect(() => parseManifest(manifest(3, [[1, [84, 0]], [1, [84, 0, 1]]]))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3, [[4, [44, 0]]]))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3, [[1, [44]]]))).toThrow(/wallet/);
    expect(() => parseManifest(manifest(3, [[1, [44, 0x8000_0000]]]))).toThrow(/wallet/);
    expect(parseManifest(manifest(3, [[1, [44, 501]], [2, [44, 501]]])).wallets).toHaveLength(2);
    // the old wallet bits
    expect(() => parseManifest(manifest(3 | 64))).toThrow(/unsupported/);
    expect(() => parseManifest(manifest(3, [], 2, 0))).toThrow(/older Tiffin/);
    expect(() => parseManifest(manifest(3, [], 3, 48))).toThrow(/288 bytes, not 464/);
    expect(MANIFEST_LEN).toBe(464);
    const m = manifest(3, [[1, [84, 0]]]);
    m[8] ^= 1; // a changed permission no longer verifies
    expect(verifyManifest(parseManifest(m))).toBe(false);
    const w = manifest(3, [[1, [84, 0]]]);
    w[248] = 1; // nor a changed coin
    expect(verifyManifest(parseManifest(w))).toBe(false);
    const c = manifest(3, [[1, [84, 0]]]);
    c[240] = 2; // nor a changed curve
    expect(verifyManifest(parseManifest(c))).toBe(false);
  });

  it("names the coins and purposes", () => {
    expect(walletInfo(k1(84, 0))).toMatchObject({
      title: "Bitcoin accounts",
      line: "Uses the Bitcoin accounts (SegWit) of your recovery phrase",
      path: "m/84'/0'",
      sensitive: true,
    });
    expect(walletInfo(k1(44, 60, 2)).title).toBe("Ethereum account 2");
    expect(walletInfo(k1(44, 60)).line).toMatch(/every EVM chain/);
    expect(walletInfo(k1(44, 1237)).title).toBe("Nostr identity");
    expect(walletInfo({ curve: "ed25519", path: [44, 501] })).toMatchObject({ title: "Solana accounts", path: "ed25519:m/44'/501'" });
    expect(walletInfo({ curve: "ed25519", path: [44, 784, 3, 0, 0] }).title).toBe("Sui account 3");
    expect(walletInfo({ curve: "nist256p1", path: [44, 1729] }).line).toMatch(/tz3/);
    // a coin on the wrong curve is unknown
    expect(walletInfo(k1(44, 501))).toMatchObject({ title: "Coin 501 keys", icon: "alert" });
    expect(walletInfo({ curve: "ed25519", path: [44, 60] }).line).toMatch(/doesn't know \(ed25519\)/);
    expect(walletInfo(k1(83696968, 39)).title).toBe("Derived seeds");
    expect(walletInfo({ curve: "ed25519", path: [7, 1] })).toMatchObject({ title: "Keys at ed25519:m/7'/1'", sensitive: true });
  });

  it("uses the names the SDK and the CLI use", () => {
    for (const other of ["../tiffin-sdk/crates/tiffin-package/src/wallet-paths.json", "../tiffin/tools/tiffin_cli/wallet-paths.json"]) {
      if (existsSync(other)) expect(JSON.parse(readFileSync(other, "utf8"))).toEqual(NAMES);
    }
  });
});
