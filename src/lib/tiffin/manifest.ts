// SPDX-License-Identifier: Apache-2.0
// App manifests (tiffin docs/app-identity.md, tiffin-sdk tiffin-manifest): format 4, 976 bytes,
// signed by the developer, with the wallet paths the app may use and the USB interfaces it
// declares. An app's identity is a hash of its developer key and app id.

import { ed25519 } from "@noble/curves/ed25519.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytes, fromAscii, getU32, u32, utf8, type Bytes } from "./bytes";
import NAMES from "./wallet-paths.json";

/** The fields and the signature; the wallet paths follow (tiffin-manifest `wallet`), then the
 * USB declarations (tiffin-manifest `usb`). */
const FIELDS = 240;
const WALLET_SLOTS = 8;
const WALLET_SLOT = 28;
const WALLET_DEPTH = 6;
const WALLET_AREA = WALLET_SLOTS * WALLET_SLOT;
const USB_AREA = 512;
const USB_MAX = 4;
export const MANIFEST_LEN = FIELDS + WALLET_AREA + USB_AREA;
export const MANIFEST_FORMAT = 4;
/** How a wallet path's keys are made: BIP32 on secp256k1, SLIP-10 on ed25519 and P-256. */
export const CURVES: Record<number, string> = { 1: "secp256k1", 2: "ed25519", 3: "nist256p1" };
export const SYSTEM_PERMS = 0xff00;

export const PERMS: [string, number][] = [
  ["keys", 1],
  ["usb-frames", 2],
  ["user-presence", 4],
  ["storage", 16],
  ["usb", 64],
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
  storage: { title: "Storage", line: "Keeps private data on the Dabao", icon: "database" },
  usb: { title: "USB devices", line: "Shows up on your computer as its own USB devices", icon: "usb" },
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

/** A USB interface an app declares (tiffin docs/usb-router.md): a HID class, a smart card applet
 * (its AID, hex) or the Ledger channel. */
export type UsbKind = "security-key" | "vendor-hid" | "media-keys" | "mouse" | "keyboard" | "smart-card" | "ledger";
export interface UsbDecl {
  what: UsbKind;
  /** smart cards: the applet's AID, hex */
  aid?: string;
  /** HID: its report descriptor */
  descriptor?: Bytes;
}

const USB_CLASSES: Record<number, UsbKind> = { 1: "security-key", 2: "vendor-hid", 3: "media-keys", 4: "mouse", 5: "keyboard" };

/** What each USB interface means, in the CLI's words (tiffinlib `USB_TITLE`, `USB_HELP`).
 * Keyboard, mouse and media keys act on the computer as you would: sensitive. */
export const USB_INFO: Record<UsbKind, PermInfo> = {
  "security-key": { title: "Security key", line: "Signs you in to websites with passkeys", icon: "fingerprint" },
  "vendor-hid": { title: "Vendor HID", line: "Programs made for it can talk to it", icon: "usb" },
  "media-keys": { title: "Media keys", line: "Can press volume and media keys on your computer", icon: "keyboard", sensitive: true },
  mouse: { title: "Mouse", line: "Can move the pointer and click on your computer", icon: "pointer", sensitive: true },
  keyboard: { title: "Keyboard", line: "Can type on your computer", icon: "keyboard", sensitive: true },
  "smart-card": { title: "Smart card", line: "Programs that use smart cards can reach it", icon: "card" },
  ledger: { title: "Ledger", line: "The whole Dabao appears as a Ledger to your computer after you plug it back in", icon: "wallet" },
};

export function usbInfo(d: UsbDecl): PermInfo {
  const i = USB_INFO[d.what];
  return d.aid ? { ...i, line: `${i.line} as applet ${d.aid}` } : i;
}

/** The USB declarations, checked as tiffin-manifest and the CLI's `parse_usb` do. */
function parseUsb(area: Uint8Array): UsbDecl[] {
  const bad = () => new Error("an unsupported manifest (its USB declarations)");
  const n = area[0];
  if (n > USB_MAX || area[1] || area[2] || area[3]) throw bad();
  const out: UsbDecl[] = [];
  let at = 4;
  for (let k = 0; k < n; k++) {
    if (at + 4 > area.length) throw bad();
    const [kind, cls] = [area[at], area[at + 1]];
    const size = area[at + 2] | (area[at + 3] << 8);
    if (at + 4 + size > area.length) throw bad();
    const body = area.slice(at + 4, at + 4 + size);
    if (kind === 1 && cls in USB_CLASSES && size) out.push({ what: USB_CLASSES[cls], descriptor: body });
    else if (kind === 2 && cls === 0 && size >= 5 && size <= 16)
      out.push({ what: "smart-card", aid: Array.from(body, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase() });
    else if (kind === 3 && cls === 0 && size === 0) out.push({ what: "ledger" });
    else throw bad();
    at += 4 + size;
  }
  if (area.subarray(at).some((b) => b !== 0)) throw bad();
  return out;
}

/** A branch of the recovery phrase an app may use: a curve and m/a'/b'/..., every step hardened. */
export interface WalletPath {
  curve: string;
  path: number[];
}

/** `m/84'/0'`, `ed25519:m/44'/501'`: the curve unless it is secp256k1, then the path. */
export const walletPathString = (w: WalletPath): string =>
  (w.curve === "secp256k1" ? "" : `${w.curve}:`) + "m/" + w.path.map((i) => `${i}'`).join("/");

interface PurposeName {
  purpose: number;
  coins?: boolean;
  kind?: string;
  noun?: string;
  title?: string;
  line?: string;
}
interface CoinName {
  curve: string;
  coin: number;
  name: string;
  noun?: string;
  note?: string;
}
const PURPOSES: PurposeName[] = NAMES.purposes;
const COINS: CoinName[] = NAMES.coins;
const COIN_ICON: Record<string, string> = { Ethereum: "diamond", "Ethereum Classic": "diamond", Nostr: "broadcast" };
const PURPOSE_ICON: Record<number, string> = { 83696968: "words" };

/** What a wallet path gives an app, for people deciding whether to install it (as cargo-tiffin
 * `wallet_help`, from the same wallet-paths.json). Every wallet path reaches money or an identity:
 * always sensitive. */
export function walletInfo(w: WalletPath): PermInfo & { path: string } {
  const path = walletPathString(w);
  const [purpose, coin, account] = w.path;
  const p = PURPOSES.find((p) => p.purpose === purpose);
  if (!p) return { title: `Keys at ${path}`, line: "Uses keys of your recovery phrase at a path Tiffin doesn't know", icon: "alert", sensitive: true, path };
  if (!p.coins) return { title: p.title ?? "", line: p.line ?? "", icon: PURPOSE_ICON[purpose] ?? "key", sensitive: true, path };
  const c = COINS.find((c) => c.curve === w.curve && c.coin === coin);
  const name = c ? c.name : `Coin ${coin}`;
  const noun = c ? c.noun || p.noun || "accounts" : "keys";
  const note = c ? (c.note ? `, ${c.note}` : "") : `, a coin Tiffin doesn't know${w.curve === "secp256k1" ? "" : ` (${w.curve})`}`;
  const kind = p.kind ? ` (${p.kind})` : "";
  const icon = c ? (COIN_ICON[c.name] ?? "coins") : "alert";
  return account === undefined
    ? { title: `${name} ${noun}`, line: `Uses the ${name} ${noun}${kind} of your recovery phrase${note}`, icon, sensitive: true, path }
    : { title: `${name} account ${account}`, line: `Uses ${name} account ${account}${kind} of your recovery phrase${note}`, icon, sensitive: true, path };
}

function parseWallets(area: Uint8Array): WalletPath[] {
  const out: WalletPath[] = [];
  for (let k = 0; k < WALLET_SLOTS; k++) {
    const slot = area.subarray(k * WALLET_SLOT, (k + 1) * WALLET_SLOT);
    if (slot.every((b) => b === 0)) {
      if (area.subarray((k + 1) * WALLET_SLOT).some((b) => b !== 0)) throw new Error("an unsupported manifest (its wallet paths)");
      break;
    }
    const [curve, depth, r0, r1] = slot;
    const ix = Array.from({ length: WALLET_DEPTH }, (_, i) => getU32(slot, 4 + 4 * i));
    const ok =
      curve in CURVES &&
      r0 === 0 &&
      r1 === 0 &&
      depth >= 2 &&
      depth <= WALLET_DEPTH &&
      ix.every((i) => i < 0x8000_0000) &&
      ix.slice(depth).every((i) => i === 0);
    if (!ok) throw new Error("an unsupported manifest (a wallet path)");
    out.push({ curve: CURVES[curve], path: ix.slice(0, depth) });
  }
  const prefix = (a: WalletPath, b: WalletPath) => a.curve === b.curve && b.path.every((x, i) => a.path[i] === x);
  if (out.some((a, i) => out.slice(i + 1).some((b) => prefix(a, b) || prefix(b, a))))
    throw new Error("an unsupported manifest (its wallet paths overlap)");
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
  /** The wallet paths it may use. */
  wallets: WalletPath[];
  /** The USB interfaces it declares. */
  usb: UsbDecl[];
}

export function parseManifest(m: Uint8Array): Manifest {
  const fmt = m.length >= 4 ? getU32(m, 0) : null;
  if (fmt === 1 || fmt === 2 || fmt === 3) throw new Error("an app made for an older Tiffin: it needs rebuilding");
  if (fmt !== MANIFEST_FORMAT) throw new Error("an unsupported manifest");
  if (m.length !== MANIFEST_LEN) throw new Error(`the manifest is ${m.length} bytes, not ${MANIFEST_LEN}`);
  const version = getU32(m, 4);
  const word = getU32(m, 8);
  const idLen = getU32(m, 12);
  // permissions in the low 16 bits, the app's RAM beyond its code and data in 4 KiB pages above
  const perms = word & 0xffff;
  const ram = Math.floor(word / 0x10000) * 4096;
  const known = PERMS.reduce((s, [, b]) => s | b, 0);
  if (idLen < 1 || idLen > 64 || !ram || perms & ~known) throw new Error("an unsupported manifest");
  const id = m.slice(16, 16 + idLen);
  const devPubkey = m.slice(80, 112);
  const codeHash = m.slice(112, 176);
  // the wallet paths follow the signature and are signed after the code hash
  const area = m.slice(FIELDS, MANIFEST_LEN);
  const wallets = parseWallets(area.subarray(0, WALLET_AREA));
  const usb = parseUsb(area.subarray(WALLET_AREA));
  if (Boolean(perms & permBit("usb")) !== usb.length > 0) throw new Error("an unsupported manifest (its usb permission)");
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
    usb,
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
