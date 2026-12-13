// SPDX-License-Identifier: Apache-2.0
// Manifests with wallet paths and USB declarations, as cargo tiffin writes them, and what people see.

import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytes, u32, utf8 } from "../src/lib/tiffin/bytes";
import { MANIFEST_LEN, parseManifest, usbInfo, verifyManifest, walletInfo, type WalletPath } from "../src/lib/tiffin/manifest";
import NAMES from "../src/lib/tiffin/wallet-paths.json";

const sk = new Uint8Array(32).fill(7);

/** `wallets`: [curve (1 secp256k1, 2 ed25519, 3 nist256p1), indexes]; `usb`: the USB area's
 * bytes after its count (kind, class, length u16le, body per entry), `n` entries. */
function manifest(perms: number, wallets: [number, number[]][] = [], fmt = 4, areaLen = 736, usb: number[] = [], n = 0): Uint8Array {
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
  if (areaLen > 224) area.set([n, 0, 0, 0, ...usb], 224);
  const sig = ed25519.sign(bytes(utf8("tiffin.app.v1\0"), head, id, dev, code, area), sk);
  return bytes(head, pad, dev, code, sig, area);
}

const k1 = (...path: number[]): WalletPath => ({ curve: "secp256k1", path });

describe("wallet paths", () => {
  it("reads and verifies them, on every curve", () => {
    const m = parseManifest(manifest(3, [[1, [84, 0]], [1, [44, 60, 2]], [2, [44, 501, 0, 0]], [3, [44, 888]]]));
    expect(m.format).toBe(4);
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
    expect(() => parseManifest(manifest(3, [], 3, 224))).toThrow(/older Tiffin/);
    expect(() => parseManifest(manifest(3, [], 4, 48))).toThrow(/288 bytes, not 976/);
    expect(MANIFEST_LEN).toBe(976);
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
    for (const other of ["../tiffin-sdk/cargo-tiffin/src/package/wallet-paths.json", "../tiffin/tools/tiffin_cli/wallet-paths.json"]) {
      if (existsSync(other)) expect(JSON.parse(readFileSync(other, "utf8"))).toEqual(NAMES);
    }
  });
});

describe("USB declarations", () => {
  const hid = (cls: number, d: number[]) => [1, cls, d.length, 0, ...d];
  const card = (aid: number[]) => [2, 0, aid.length, 0, ...aid];
  const LEDGER = [3, 0, 0, 0];
  const USB = 3 | 64;

  it("reads and verifies them, signed with the rest", () => {
    const m = parseManifest(manifest(USB, [], 4, 736, [...hid(1, [6, 0xd0, 0xf1]), ...card([0xf0, 0x54, 0x69, 0x66, 0x66]), ...LEDGER], 3));
    expect(verifyManifest(m)).toBe(true);
    expect(m.usb.map((d) => d.what)).toEqual(["security-key", "smart-card", "ledger"]);
    expect(m.usb[0].descriptor).toEqual(new Uint8Array([6, 0xd0, 0xf1]));
    expect(m.usb[1].aid).toBe("F054696666");
    const signed = manifest(USB, [], 4, 736, hid(2, [6, 0, 0xff]), 1);
    signed[240 + 224 + 5] = 5; // a changed class no longer verifies
    expect(verifyManifest(parseManifest(signed))).toBe(false);
    expect(parseManifest(manifest(3)).usb).toEqual([]);
  });

  it("refuses bad ones and a usb permission that doesn't match", () => {
    expect(() => parseManifest(manifest(3, [], 4, 736, hid(1, [6]), 1))).toThrow(/usb permission/);
    expect(() => parseManifest(manifest(USB))).toThrow(/usb permission/);
    expect(() => parseManifest(manifest(USB, [], 4, 736, hid(9, [6]), 1))).toThrow(/USB declarations/);
    expect(() => parseManifest(manifest(USB, [], 4, 736, hid(1, []), 1))).toThrow(/USB declarations/);
    expect(() => parseManifest(manifest(USB, [], 4, 736, card([1, 2, 3, 4]), 1))).toThrow(/USB declarations/);
    expect(() => parseManifest(manifest(USB, [], 4, 736, [3, 0, 1, 0, 9], 1))).toThrow(/USB declarations/);
    expect(() => parseManifest(manifest(USB, [], 4, 736, [...LEDGER, ...LEDGER, ...LEDGER, ...LEDGER, ...LEDGER], 5))).toThrow(/USB declarations/);
    expect(() => parseManifest(manifest(USB, [], 4, 736, [...LEDGER, 7], 1))).toThrow(/USB declarations/);
  });

  it("names them as the CLI does, with what acts as you would marked", () => {
    expect(usbInfo({ what: "keyboard" })).toMatchObject({ title: "Keyboard", line: "Can type on your computer", sensitive: true });
    expect(usbInfo({ what: "security-key" }).sensitive).toBeFalsy();
    expect(usbInfo({ what: "smart-card", aid: "F054696666696E54" }).line).toBe("Programs that use smart cards can reach it as applet F054696666696E54");
  });
});
