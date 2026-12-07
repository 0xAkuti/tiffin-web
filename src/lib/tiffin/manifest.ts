// SPDX-License-Identifier: Apache-2.0
// App manifests (tiffin docs/app-identity.md, tiffin-sdk tiffin-manifest): 240 bytes, signed by
// the developer. An app's identity is a hash of its developer key and app id.

import { ed25519 } from "@noble/curves/ed25519.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytes, fromAscii, getU32, u32, utf8, type Bytes } from "./bytes";

export const MANIFEST_LEN = 240;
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
}

export function parseManifest(m: Uint8Array): Manifest {
  if (m.length !== MANIFEST_LEN) throw new Error(`the manifest is ${m.length} bytes, not ${MANIFEST_LEN}`);
  const fmt = getU32(m, 0);
  const version = getU32(m, 4);
  const word = getU32(m, 8);
  const idLen = getU32(m, 12);
  // permissions in the low 16 bits, the app's RAM beyond its code and data in 4 KiB pages above
  const perms = word & 0xffff;
  const ram = Math.floor(word / 0x10000) * 4096;
  if (fmt !== 2 || idLen < 1 || idLen > 64 || !ram) throw new Error("an unsupported manifest");
  const id = m.slice(16, 16 + idLen);
  const devPubkey = m.slice(80, 112);
  const codeHash = m.slice(112, 176);
  return {
    format: fmt,
    version,
    permissions: perms,
    ram,
    appId: fromAscii(id),
    devPubkey,
    codeHash,
    signature: m.slice(176, 240),
    message: bytes(utf8("tiffin.app.v1\0"), m.subarray(0, 16), id, devPubkey, codeHash),
    identity: appIdentity(devPubkey, id),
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
