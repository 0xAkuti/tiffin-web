// SPDX-License-Identifier: Apache-2.0
// App manifests (tiffin docs/app-identity.md, tiffin-sdk tiffin-manifest): 240 bytes, signed by
// the developer, or 288 in format 3 (with wallet paths). An app's identity is a hash of its
// developer key and app id.

import { ed25519 } from "@noble/curves/ed25519.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytes, fromAscii, getU32, u32, utf8, type Bytes } from "./bytes";

export const MANIFEST_LEN = 240;
/** Format 3: format 2, then three 16-byte wallet path slots (tiffin-manifest `wallet`). */
export const MANIFEST_LEN_WALLETS = 288;
const WALLET_SLOTS = 3;
const WALLET_SLOT = 16;
const WALLET_PURPOSES = [44, 48, 49, 84, 86];
/** Format 2's wallet permissions as the paths they give. */
const LEGACY_WALLETS: [number, number, number][] = [
  [64, 44, 60],
  [128, 44, 1237],
];
export const SYSTEM_PERMS = 0xff00;

export const PERMS: [string, number][] = [
  ["keys", 1],
  ["usb-frames", 2],
  ["user-presence", 4],
  ["fido", 8],
  ["storage", 16],
  ["ledger-hid", 32],
  ["wallet-eth", 64],
  ["wallet-nostr", 128],
  ["host-console", 1 << 8],
  ["reset", 1 << 9],
  ["keystore-admin", 1 << 10],
  ["io", 1 << 11],
];

/** What each permission lets an app do, for people deciding whether to install it (the CLI's
 * tiffinlib has the same words): a short title, a line under it, an icon, and whether it is worth
 * a second look (it reaches money or every key). */
export interface PermInfo {
  title: string;
  line: string;
  icon: string;
  sensitive?: boolean;
}

export const PERM_INFO: Record<string, PermInfo> = {
  keys: { title: "Own keys", line: "Keys from your recovery phrase that only this app can use", icon: "key" },
  "usb-frames": { title: "Computer access", line: "Programs on this computer can send it requests", icon: "laptop" },
  "user-presence": { title: "Touch approval", line: "Can ask you to touch the Dabao to approve something", icon: "pointer" },
  fido: { title: "Security key", line: "Signs you in to websites with passkeys", icon: "fingerprint" },
  storage: { title: "Storage", line: "Keeps private data on the Dabao", icon: "database" },
  "ledger-hid": { title: "Wallet connection", line: "Wallet apps and websites can use it as a hardware wallet", icon: "wallet" },
  "wallet-eth": {
    title: "Ethereum accounts",
    line: "Uses the Ethereum accounts of your recovery phrase",
    icon: "diamond",
    sensitive: true,
  },
  "wallet-nostr": { title: "Nostr identity", line: "Uses the Nostr key of your recovery phrase", icon: "broadcast" },
  "host-console": { title: "Console", line: "Uses the Dabao's console (built-in apps only)", icon: "terminal" },
  reset: { title: "Restart", line: "Can restart the Dabao (built-in apps only)", icon: "power" },
  "keystore-admin": { title: "All keys", line: "Raw access to the Dabao's keys (built-in apps only)", icon: "key", sensitive: true },
  io: { title: "Pins", line: "Uses the Dabao's pins and BIO cores (built-in apps only)", icon: "board" },
};

export const permInfo = (name: string): PermInfo =>
  PERM_INFO[name] ?? { title: name, line: "A permission this site doesn't know", icon: "alert", sensitive: true };

export function permNames(bits: number): string[] {
  const names = PERMS.filter(([, b]) => bits & b).map(([n]) => n);
  const known = PERMS.reduce((s, [, b]) => s | b, 0);
  const unknown = bits & ~known;
  return unknown ? [...names, `unknown:0x${unknown.toString(16)}`] : names;
}

export const permBit = (name: string): number => PERMS.find(([n]) => n === name)?.[1] ?? 0;

/** A branch of the recovery phrase an app may use: m/purpose'/coin'[/account'], every step hardened. */
export interface WalletPath {
  purpose: number;
  coin: number;
  account: number | null;
}

/** SLIP-44 coin types whose wallets use BIP32 on secp256k1, as a wallet path does: name, what an
 * app gets, icon. Other coins (Solana, Cardano, ...) show as unknown. tiffin-package `COINS` and
 * the CLI's tiffinlib have the same list. */
const COINS: Record<number, [string, string, string]> = {
  0: ["Bitcoin", "accounts", "coins"],
  1: ["Test network", "accounts", "coins"],
  2: ["Litecoin", "accounts", "coins"],
  3: ["Dogecoin", "accounts", "coins"],
  5: ["Dash", "accounts", "coins"],
  60: ["Ethereum", "accounts", "diamond"],
  61: ["Ethereum Classic", "accounts", "diamond"],
  118: ["Cosmos", "accounts", "coins"],
  133: ["Zcash", "accounts", "coins"],
  144: ["XRP", "accounts", "coins"],
  145: ["Bitcoin Cash", "accounts", "coins"],
  195: ["Tron", "accounts", "coins"],
  1237: ["Nostr", "identity", "broadcast"],
};
const PURPOSE_KIND: Record<number, string> = { 48: " (multisig)", 49: " (nested SegWit)", 84: " (SegWit)", 86: " (Taproot)" };

export const walletPathString = (w: WalletPath): string =>
  "m/" + [w.purpose, w.coin, ...(w.account === null ? [] : [w.account])].map((i) => `${i}'`).join("/");

/** What a wallet path gives an app, for people deciding whether to install it (as tiffin-package
 * `wallet_help`). Every wallet path reaches money or an identity: always sensitive. */
export function walletInfo(w: WalletPath): PermInfo & { path: string } {
  const known = COINS[w.coin];
  const [name, noun, icon] = known ?? [`Coin ${w.coin}`, "keys", "alert"];
  const kind = PURPOSE_KIND[w.purpose] ?? "";
  const whole =
    w.coin === 60 ? ", on every EVM chain" : w.coin === 1 ? ", on every coin's test network" : known ? "" : ", a coin type Tiffin doesn't know";
  const path = walletPathString(w);
  return w.account === null
    ? { title: `${name} ${noun}`, line: `Uses the ${name} ${noun}${kind} of your recovery phrase${whole}`, icon, sensitive: true, path }
    : { title: `${name} account ${w.account}`, line: `Uses ${name} account ${w.account}${kind} of your recovery phrase${whole}`, icon, sensitive: true, path };
}

/** The wallet paths format 2's wallet permission bits give. */
export const legacyWallets = (bits: number): WalletPath[] =>
  LEGACY_WALLETS.filter(([b]) => bits & b).map(([, purpose, coin]) => ({ purpose, coin, account: null }));

function parseWallets(area: Uint8Array, perms: number): WalletPath[] {
  const out: WalletPath[] = [];
  for (let k = 0; k < WALLET_SLOTS; k++) {
    const slot = area.subarray(k * WALLET_SLOT, (k + 1) * WALLET_SLOT);
    if (slot.every((b) => b === 0)) {
      if (area.subarray((k + 1) * WALLET_SLOT).some((b) => b !== 0)) throw new Error("an unsupported manifest (its wallet paths)");
      break;
    }
    const [scheme, depth, r0, r1] = slot;
    const purpose = getU32(slot, 4);
    const coin = getU32(slot, 8);
    const account = getU32(slot, 12);
    const ok =
      scheme === 1 &&
      r0 === 0 &&
      r1 === 0 &&
      WALLET_PURPOSES.includes(purpose) &&
      coin < 0x8000_0000 &&
      ((depth === 2 && account === 0) || (depth === 3 && account < 0x8000_0000));
    if (!ok) throw new Error("an unsupported manifest (a wallet path)");
    out.push({ purpose, coin, account: depth === 3 ? account : null });
  }
  const ix = out.map((w) => [w.purpose, w.coin, ...(w.account === null ? [] : [w.account])]);
  const prefix = (a: number[], b: number[]) => b.every((x, i) => a[i] === x);
  const overlap = ix.some((a, i) => ix.slice(i + 1).some((b) => prefix(a, b) || prefix(b, a)));
  const legacy = LEGACY_WALLETS.reduce((m, [b]) => m | b, 0);
  if (!out.length || overlap || perms & legacy) throw new Error("an unsupported manifest (its wallet paths)");
  return out;
}

export interface Manifest {
  format: number;
  version: number;
  permissions: number;
  /** RAM beyond the app's code and data, bytes */
  ram: number;
  appId: string;
  devPubkey: Bytes;
  codeHash: Bytes;
  signature: Bytes;
  message: Bytes;
  identity: Bytes;
  /** The wallet paths it may use: format 3's, or those format 2's wallet permissions give. */
  wallets: WalletPath[];
}

/** The length of the manifest `m` starts with, from its format; null for another format. */
export function manifestLen(m: Uint8Array): number | null {
  if (m.length < 4) return null;
  const fmt = getU32(m, 0);
  return fmt === 2 ? MANIFEST_LEN : fmt === 3 ? MANIFEST_LEN_WALLETS : null;
}

export function parseManifest(m: Uint8Array): Manifest {
  const len = manifestLen(m);
  if (len === null) throw new Error("an unsupported manifest");
  if (m.length !== len) throw new Error(`the manifest is ${m.length} bytes, not ${len}`);
  const fmt = getU32(m, 0);
  const version = getU32(m, 4);
  const word = getU32(m, 8);
  const idLen = getU32(m, 12);
  // permissions in the low 16 bits, the app's RAM beyond its code and data in 4 KiB pages above
  const perms = word & 0xffff;
  const ram = Math.floor(word / 0x10000) * 4096;
  if (idLen < 1 || idLen > 64 || !ram) throw new Error("an unsupported manifest");
  const id = m.slice(16, 16 + idLen);
  const devPubkey = m.slice(80, 112);
  const codeHash = m.slice(112, 176);
  // format 3: the wallet paths follow the signature and are signed after the code hash
  const area = fmt === 3 ? m.slice(MANIFEST_LEN, MANIFEST_LEN_WALLETS) : new Uint8Array(0);
  const wallets = fmt === 3 ? parseWallets(area, perms) : legacyWallets(perms);
  return {
    format: fmt,
    version,
    permissions: perms,
    ram,
    appId: fromAscii(id),
    devPubkey,
    codeHash,
    signature: m.slice(176, 240),
    message: bytes(utf8("tiffin.app.v1\0"), m.subarray(0, 16), id, devPubkey, codeHash, area),
    identity: appIdentity(devPubkey, id),
    wallets,
  };
}

export function appIdentity(devPubkey: Uint8Array, appId: Uint8Array): Bytes {
  return sha512(bytes(utf8("tiffin.id.v1\0"), devPubkey, u32(appId.length), appId)).slice(0, 32);
}

export function verifySig(pubkey: Uint8Array, sig: Uint8Array, msg: Uint8Array): boolean {
  try {
    return ed25519.verify(sig, msg, pubkey);
  } catch {
    return false;
  }
}

export const verifyManifest = (m: Manifest): boolean => verifySig(m.devPubkey, m.signature, m.message);

/** 2001000 as 2.1.0 (the app_version `cargo tiffin` derives from a version). */
export function semver(v: number): string {
  if (v < 1000) return String(v); // a firmware app's plain number
  return `${Math.floor(v / 1_000_000)}.${Math.floor(v / 1000) % 1000}.${v % 1000}`;
}

/** A name for an app that doesn't give one: io.github.x.tiffin.dabao-console -> Dabao console. */
export function fallbackTitle(appId: string | null): string {
  const last = (appId ?? "?").split(".").pop()!.replace(/-/g, " ");
  return last.slice(0, 1).toUpperCase() + last.slice(1);
}
