// SPDX-License-Identifier: Apache-2.0
// What the Dabao's router, app manager and app store answer (tiffin tools/tiffinlib.py; docs
// usb-router.md, hot-install.md, app-store.md, recovery.md). Every call here is one or a few
// frames to the router ("-").

import { gcmsiv } from "@noble/ciphers/aes.js";
import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { bytes, fromAscii, fromHex, getU16, getU32, hex, u16, u32, utf8, type Bytes } from "./bytes";
import { ROUTER } from "./frames";
import { TIMEOUT, TOUCH_TIMEOUT, type Transport } from "./transport";

export class DeviceError extends Error {}

// --- the router's app table ---

export interface DeviceApp {
  pid: number;
  status: string;
  appId: string | null;
  version: number;
  permissions: number;
  /** hex prefix (16 digits) of the app's identity */
  identity: string;
  devKey: string;
  /** loaded by the app manager (installed or until restart), not built into the firmware */
  runtime: boolean;
  ram: number | null;
  ramLimit: number | null;
  ramPeak: number | null;
  /** seconds left in its touch window, or null if none is open */
  touchLeft: number | null;
}

export interface StoppedApp {
  appId: string;
  version: number;
  why: string;
  ram: number;
  code: number;
  identity: string;
  restartIn: number | null;
}

/** The USB interfaces apps declared that the device has now (tiffin docs/usb-router.md), those
 * it gave nothing, and whether the stored apps now declare a different device. */
export interface UsbStatus {
  interfaces: { interface: number; what: string; identity: string; index: number; aid: string | null }[];
  off: { identity: string; index: number; why: string }[];
  reconnect: boolean;
}

export interface AppTable {
  usb: UsbStatus | null;
  apps: DeviceApp[];
  stopped: StoppedApp[];
  /** Tiffin's firmware version (a date) and build, if it says; `bench`: a development build whose
   *  serial console can fake touches (docs: Build the firmware) */
  firmware: { version: string; build: string; bench: boolean } | null;
  /** whether the bootloader waits at every start, if the firmware says */
  bootWait: boolean | null;
  /** RAM a new app could be given now (bytes), if the device says */
  room: number | null;
}

export async function deviceApps(t: Transport): Promise<AppTable> {
  const text = fromAscii(await t.request(ROUTER, utf8("apps")));
  const out: AppTable = { usb: null, apps: [], stopped: [], room: null, firmware: null, bootWait: null };
  const usb: UsbStatus = { interfaces: [], off: [], reconnect: false };
  let usbSeen = false;
  for (const line of text.split(/\r?\n/)) {
    const f = line.split(" ");
    if (f[0] === "-" && f[1] === "firmware" && (f.length === 4 || f.length === 5)) {
      out.firmware = { version: f[2], build: f[3], bench: f[4] === "bench" };
      continue;
    }
    if (/^- usb [01]$/.test(line)) {
      usb.reconnect = f[2] === "1";
      usbSeen = true;
      continue;
    }
    if (f[0] === "-" && f[1] === "usbif" && (f.length === 6 || f.length === 7) && /^\d+$/.test(f[2]) && /^\d+$/.test(f[5])) {
      usb.interfaces.push({ interface: Number(f[2]), what: f[3], identity: f[4], index: Number(f[5]), aid: f.length === 7 ? f[6].toUpperCase() : null });
      usbSeen = true;
      continue;
    }
    if (f[0] === "-" && f[1] === "usboff" && f.length === 5 && /^\d+$/.test(f[3])) {
      usb.off.push({ identity: f[2], index: Number(f[3]), why: f[4] });
      continue;
    }
    if (f[0] === "-" && f[1] === "bootwait" && f.length === 3) {
      out.bootWait = f[2] === "1";
      continue;
    }
    if (f[0] === "-" && f[1] === "room" && f.length === 3) {
      out.room = Number(f[2]);
      continue;
    }
    if (f[0] === "-" && f[1] === "stopped" && f.length === 9) {
      out.stopped.push({
        appId: f[2],
        version: Number(f[3]),
        why: f[4],
        ram: Number(f[5]),
        code: Number(f[6]),
        identity: f[7],
        restartIn: f[8].startsWith("restart:") ? Number(f[8].slice(8)) : null,
      });
      continue;
    }
    // optional `name:value` fields after the 7 or 8 fixed ones
    const extra: Record<string, string> = {};
    while (f.length > 7 && f[f.length - 1].includes(":")) {
      const kv = f.pop()!;
      const i = kv.indexOf(":");
      extra[kv.slice(0, i)] = kv.slice(i + 1);
    }
    if (f.length !== 7 && f.length !== 8) continue;
    const a: DeviceApp = {
      pid: Number(f[0]),
      status: f[1],
      appId: f[2] === "-" ? null : f[2],
      version: Number(f[3]),
      permissions: parseInt(f[4], 16),
      identity: f[5],
      devKey: f[6],
      runtime: f.length === 8 && f[7] === "runtime",
      ram: null,
      ramLimit: null,
      ramPeak: null,
      touchLeft: /^\d+$/.test(extra.touch ?? "") ? Number(extra.touch) : null,
    };
    if ("ram" in extra) {
      const r = extra.ram.split(":");
      a.ram = Number(r[0]);
      a.ramLimit = r[1] === "-" ? null : Number(r[1]);
      a.ramPeak = r.length > 2 && Number(r[2]) ? Number(r[2]) : null;
    }
    out.apps.push(a);
  }
  if (usbSeen) out.usb = usb;
  return out;
}

// --- app manager (docs/hot-install.md) ---

const MGR_BEGIN = 0x10,
  MGR_CHUNK = 0x11,
  MGR_COMMIT = 0x12,
  MGR_UNLOAD = 0x13,
  MGR_LOCK = 0x27;
const MGR_STATUS: Record<number, string> = {
  1: "The Dabao couldn't read the request",
  2: "The app is too large for the Dabao",
  3: "The app is damaged (its code doesn't match)",
  4: "The Dabao refused the app (its signature, or it is already running)",
  5: "Not enough memory on the Dabao: stop an app first",
  6: "That app can't be stopped",
  8: "Nobody touched the Dabao",
  9: "The Dabao is already waiting for a touch",
  10: "Refused on the Dabao",
  11: "Another app on the Dabao already uses this wallet",
};
export const CHUNK = 2043; // frame payload 2048 minus op and offset

function mgrReply(r: Uint8Array): Bytes {
  if (!r.length || r[0] !== 0) throw new DeviceError(MGR_STATUS[r.length ? r[0] : -1] ?? "No answer from the Dabao");
  return r.slice(1);
}

export async function unloadApp(t: Transport, pid: number): Promise<void> {
  mgrReply(await t.request(ROUTER, Uint8Array.of(MGR_UNLOAD, pid)));
}

const MGR_START = 0x2d;
const MGR_TOUCH_CHECK = 0x2e;

/** What the Dabao would wait for before it runs `request` (a manager request): 0 nothing, 1 a
 *  touch, 2 a hold of PB1 (firmware 2026.12.12.2 on: installing an app it doesn't have, an update
 *  with new rights, removing an app with wallet paths). Older firmware: 0. */
export async function touchNeeded(t: Transport, request: Uint8Array): Promise<number> {
  const r = await t.request(ROUTER, bytes([MGR_TOUCH_CHECK], request));
  return r.length === 2 && r[0] === 0 ? r[1] : 0;
}

/** Whether keeping `manifest`'s app would need a hold of PB1: an app the Dabao doesn't have, or an
 *  update that adds a permission, wallet path or USB device. The Dabao reads only the manifest of
 *  the install request it's asked about. */
export async function installNeedsHold(t: Transport, manifest: Uint8Array): Promise<boolean> {
  return (await touchNeeded(t, bytes([MGR_PERSIST_STREAM], new Uint8Array(128), manifest, u32(0), u32(0)))) === 2;
}

/** Called before a request the Dabao waits for a touch on (`hold`: a hold of PB1), and with
 * null once it has its answer. */
export type TouchFirst = (hold: boolean | null) => void;

/** Sends `request`, telling `touch` first if the Dabao will wait for a touch, and when it's done. */
async function touched(t: Transport, request: Uint8Array, touch?: TouchFirst): Promise<Uint8Array> {
  const need = touch ? await touchNeeded(t, request) : 0;
  if (need) touch!(need === 2);
  try {
    return await t.request(ROUTER, request, need ? TOUCH_TIMEOUT : TIMEOUT);
  } finally {
    if (need) touch!(null);
  }
}

/** Starts a kept app that isn't running (firmware 2026.12.03.3 on): its whole identity (32).
 *  Returns its PID. Older firmware doesn't know the request. */
export async function startApp(t: Transport, identity: Bytes): Promise<number> {
  const r = await t.request(ROUTER, bytes([MGR_START], identity));
  if (r.length === 1 && r[0] === 1) throw new DeviceError("Update the firmware to start apps from here");
  if (r.length === 1 && r[0] === 4) throw new DeviceError("It’s already running");
  return mgrReply(r)[0];
}

/** Closes every touch window (docs/touch.md); returns how many were open. */
export async function lock(t: Transport): Promise<number> {
  return mgrReply(await t.request(ROUTER, Uint8Array.of(MGR_LOCK)))[0];
}

// --- app store (docs/app-store.md) ---

const MGR_CHALLENGE = 0x15,
  MGR_FORGET = 0x16,
  MGR_STORE_LIST = 0x17,
  MGR_PAIR = 0x18,
  MGR_OWNER = 0x19,
  MGR_UNPAIR = 0x25,
  MGR_STORE_READ = 0x26,
  MGR_PERSIST_STREAM = 0x28,
  MGR_RENAME = 0x29,
  MGR_WIPE_DATA = 0x2a,
  MGR_USAGE = 0x2b,
  MGR_BOOT = 0x2c;
/** how the Dabao starts (`boot`): boot1 boots straight on, waits at every start, or restart into it now */
export const BOOT_NO_WAIT = 0,
  BOOT_WAIT = 1,
  BOOT_RESTART = 2;
const STORE_STATUS: Record<number, string> = {
  1: "This browser isn't paired with the Dabao",
  2: "No computer is paired with the Dabao yet",
  3: "Already paired",
  4: "The Dabao refused the app (its signature doesn't check out)",
  5: "A newer version is installed",
  6: "No room on the Dabao for this app: remove one first",
  7: "The Dabao couldn't read the request",
  8: "Out of order; try again",
  9: "The upload was damaged; try again",
  10: "The Dabao's storage failed",
  11: "Not installed",
  12: "The Dabao is already set up",
  13: "The words didn't match; nothing was changed",
  14: "The Dabao isn't set up yet",
  15: "This backup belongs to another Dabao, or is damaged",
  16: "That isn't this Dabao's recovery phrase",
  17: "Another app on the Dabao already uses this wallet",
  18: "Another installed app already provides this USB connection",
};
/** Store answer to `SETUP_VERIFY`: not the device's phrase. */
const WRONG_PHRASE = 16;
export const OWNER_PERSIST = 1,
  OWNER_REMOVE = 2,
  OWNER_SETUP = 3,
  OWNER_RESET = 4,
  OWNER_BACKUP = 5,
  OWNER_RESTORE = 6,
  OWNER_UNPAIR = 7,
  OWNER_RENAME = 8,
  OWNER_WIPE_DATA = 9,
  OWNER_BOOT = 10,
  OWNER_VERIFY_PHRASE = 11;
/** A paired computer's name on the Dabao: UTF-8, zero-padded. */
export const NAME_LEN = 32;
export const MAX_HOST_PART = 8192;
const STORE_READ_MAX = 1024;

/** Signs an owner message with this browser's key (paired with the Dabao). */
export type Signer = (message: Bytes) => Promise<Bytes>;

export function ownerMessage(op: number, challenge: Uint8Array, digest: Uint8Array): Bytes {
  return bytes(utf8("tiffin.owner.v1\0"), [op], challenge, digest);
}

/** The key service said no: `code` is its store answer. */
export class StoreError extends DeviceError {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

/** The payload of an app store (or setup) reply, or a DeviceError saying what went wrong. */
export function storeReply(r: Uint8Array): Bytes {
  if (r[0] === 7 && r.length === 5) {
    const code = getU32(r, 1);
    throw new StoreError(code, STORE_STATUS[code] ?? `The Dabao said no (store error ${code})`);
  }
  return mgrReply(r);
}

const store = async (t: Transport, payload: Uint8Array, timeout = TIMEOUT) =>
  storeReply(await t.request(ROUTER, payload, timeout));

const challenge = async (t: Transport) => (await store(t, Uint8Array.of(MGR_CHALLENGE))).slice(0, 32);

/** The paired computers' public keys. */
export async function owners(t: Transport): Promise<Bytes[]> {
  return (await namedOwners(t)).map((o) => o.key);
}

/** The paired computers' public keys and names ("" if none, or firmware without names). */
export async function namedOwners(t: Transport): Promise<{ key: Bytes; name: string }[]> {
  const r = await store(t, Uint8Array.of(MGR_OWNER));
  const at = 4 + 32 * 4;
  return Array.from({ length: r[0] }, (_, i) => ({
    key: r.slice(4 + 32 * i, 36 + 32 * i),
    name: nameOf(r.subarray(at + NAME_LEN * i, at + NAME_LEN * (i + 1))),
  }));
}

function nameOf(b: Uint8Array): string {
  const end = b.indexOf(0);
  return new TextDecoder().decode(end < 0 ? b : b.subarray(0, end));
}

/** A computer's name as the Dabao keeps it: at most 32 bytes of UTF-8 (cut at a character),
 * zero-padded, no control characters. */
export function nameBytes(name: string): Bytes {
  let text = [...name.trim()].filter((c) => !/\p{Cc}/u.test(c)).join("");
  let b = utf8(text);
  while (b.length > NAME_LEN) {
    text = [...text].slice(0, -1).join("");
    b = utf8(text);
  }
  const out = new Uint8Array(NAME_LEN);
  out.set(b);
  return out;
}

/** Pairs a computer under a name; the device waits for a 2-second hold of PB1. */
export async function pair(t: Transport, pubkey: Uint8Array, name = ""): Promise<void> {
  try {
    await store(t, bytes([MGR_PAIR], pubkey, nameBytes(name)), TOUCH_TIMEOUT);
  } catch (e) {
    if (!(e instanceof DeviceError) || e.message !== MGR_STATUS[1]) throw e;
    await store(t, bytes([MGR_PAIR], pubkey), TOUCH_TIMEOUT); // firmware from before names
  }
}

/** Names a paired computer (signed by a paired computer). */
export async function rename(t: Transport, pubkey: Uint8Array, name: string, sign: Signer): Promise<void> {
  const nb = nameBytes(name);
  const c = await challenge(t);
  const sig = await sign(ownerMessage(OWNER_RENAME, c, sha512(bytes(pubkey, nb))));
  await store(t, bytes([MGR_RENAME], pubkey, nb, sig));
}

/** Deletes an app's data on the Dabao (signed, then a touch of PB1). The app must not run. */
export async function wipeData(t: Transport, identity: Uint8Array, sign: Signer): Promise<void> {
  const c = await challenge(t);
  const sig = await sign(ownerMessage(OWNER_WIPE_DATA, c, sha512(identity)));
  await store(t, bytes([MGR_WIPE_DATA], identity, sig), TOUCH_TIMEOUT);
}

/** Changes how the Dabao starts (signed, then a 2-second hold of PB1). Returns whether boot1
 * now waits. `BOOT_RESTART`: the Dabao restarts into boot1 a moment after answering. */
export async function boot(t: Transport, mode: number, sign: Signer): Promise<boolean> {
  const c = await challenge(t);
  const sig = await sign(ownerMessage(OWNER_BOOT, c, sha512(bytes(utf8("tiffin.boot.v1"), [mode]))));
  return (await store(t, bytes([MGR_BOOT, mode], sig), TOUCH_TIMEOUT))[0] === 1;
}

export interface Usage {
  /** RAM: total and free (bytes) */
  ram: [number, number] | null;
  /** storage: total, and what the boot code, firmware and built-in apps have */
  rram: [number, number] | null;
  /** the app store: total and used */
  store: [number, number] | null;
  /** app data: slots, used, bytes a slot */
  data: [number, number, number] | null;
  /** store bytes per installed app, by identity prefix (16 hex digits) */
  apps: Record<string, number>;
  /** app data slots per owner, by whole identity (hex) */
  appData: Record<string, number>;
}

/** What uses the Dabao's RAM and storage. */
export async function usage(t: Transport): Promise<Usage> {
  const out: Usage = { ram: null, rram: null, store: null, data: null, apps: {}, appData: {} };
  for (const line of fromAscii(await store(t, Uint8Array.of(MGR_USAGE))).split(/\r?\n/)) {
    const f = line.split(" ");
    if (f.length === 3 && f[0] === "app") out.apps[f[1]] = Number(f[2]);
    else if (f.length === 3 && f[0] === "appdata") out.appData[f[1]] = Number(f[2]);
    else if (["ram", "rram", "store"].includes(f[0]) && f.length === 3)
      (out as unknown as Record<string, number[]>)[f[0]] = [Number(f[1]), Number(f[2])];
    else if (f[0] === "data" && f.length === 4) out.data = [Number(f[1]), Number(f[2]), Number(f[3])];
  }
  return out;
}

export async function unpair(t: Transport, pubkey: Uint8Array, sign: Signer): Promise<void> {
  const c = await challenge(t);
  const sig = await sign(ownerMessage(OWNER_UNPAIR, c, sha512(pubkey)));
  await store(t, bytes([MGR_UNPAIR], pubkey, sig));
}

function chunks(data: Uint8Array): [string, Uint8Array][] {
  const out: [string, Uint8Array][] = [];
  for (let off = 0; off < data.length; off += CHUNK)
    out.push([ROUTER, bytes([MGR_CHUNK], u32(off), data.subarray(off, off + CHUNK))]);
  return out;
}

export type Progress = (done: number, total: number) => void;

async function sendChunks(t: Transport, data: Uint8Array, check: (r: Uint8Array) => void, progress?: Progress) {
  const all = chunks(data);
  // a few chunks per call, so progress moves and a cancelled page stops soon
  for (let i = 0; i < all.length; i += 8) {
    for (const r of await t.requestMany(all.slice(i, i + 8))) check(r);
    progress?.(Math.min((i + 8) * CHUNK, data.length), data.length);
  }
}

/** Uploads an image to load into RAM until the next restart (`startUploaded`). */
export async function upload(t: Transport, image: Uint8Array, progress?: Progress): Promise<void> {
  mgrReply(await t.request(ROUTER, bytes([MGR_BEGIN], u32(image.length), u32(image.length))));
  await sendChunks(t, image, mgrReply, progress);
}

/** Uploads an app straight into the Dabao's store, signed by this browser's owner key. `touch`:
 *  told first if the Dabao waits for a hold (a new app, or new rights). */
export async function uploadKept(
  t: Transport,
  image: Uint8Array,
  manifest: Uint8Array,
  sign: Signer,
  host: Uint8Array,
  progress?: Progress,
  touch?: TouchFirst,
): Promise<void> {
  const data = bytes(image, host);
  const c = await challenge(t);
  const digest = sha512(bytes(manifest, data));
  const sig = await sign(ownerMessage(OWNER_PERSIST, c, digest));
  const req = bytes([MGR_PERSIST_STREAM], sig, digest, manifest, u32(data.length), u32(image.length));
  storeReply(await touched(t, req, touch));
  await sendChunks(t, data, storeReply, progress);
}

/** Starts the uploaded app: (pid, identity). `touch`: as in `uploadKept`, for an app loaded into RAM. */
export async function startUploaded(
  t: Transport,
  manifest: Uint8Array,
  touch?: TouchFirst,
): Promise<{ pid: number; identity: Bytes }> {
  const req = bytes([MGR_COMMIT], manifest);
  const r = mgrReply(await touched(t, req, touch));
  return { pid: r[0], identity: r.slice(1, 33) };
}

/** Removes an app from the store. `touch`: as in `uploadKept` (an app with wallet paths). */
export async function forgetApp(t: Transport, identity: Uint8Array, sign: Signer, touch?: TouchFirst): Promise<void> {
  const c = await challenge(t);
  const sig = await sign(ownerMessage(OWNER_REMOVE, c, sha512(identity)));
  const req = bytes([MGR_FORGET], identity, sig);
  storeReply(await touched(t, req, touch));
}

export interface StoredApp {
  slot: number;
  appId: string;
  version: number;
  identity: Bytes;
  devPubkey: Bytes;
  devKey: string;
  bytes: number;
  hostBytes: number;
}

export async function storedApps(t: Transport): Promise<StoredApp[]> {
  const out: StoredApp[] = [];
  let first = 0;
  for (;;) {
    // a reply that didn't fit in one frame ends with "+": ask again after the last slot
    const lines = fromAscii(await store(t, Uint8Array.of(MGR_STORE_LIST, first)))
      .split(/\r?\n/)
      .filter((l) => l !== "");
    for (const line of lines) {
      const f = line.split(" ");
      if (f.length !== 7) continue;
      out.push({
        slot: Number(f[0]),
        appId: f[1],
        version: Number(f[2]),
        identity: fromHex(f[3]),
        devPubkey: fromHex(f[4]),
        devKey: f[4].slice(0, 16),
        bytes: Number(f[5]),
        hostBytes: Number(f[6]),
      });
    }
    const last = out[out.length - 1];
    if (!lines.length || lines[lines.length - 1] !== "+" || !last || last.slot + 1 <= first) return out;
    first = last.slot + 1;
  }
}

/** The host part (host.sig || host.json) the device keeps with a stored app; empty if none. */
export async function storedHostPart(t: Transport, entry: StoredApp): Promise<Bytes> {
  const off = entry.bytes;
  const end = entry.bytes + Math.min(entry.hostBytes, MAX_HOST_PART);
  const reqs: [string, Uint8Array][] = [];
  for (let o = off; o < end; o += STORE_READ_MAX) reqs.push([ROUTER, bytes([MGR_STORE_READ, entry.slot], u32(o))]);
  if (!reqs.length) return new Uint8Array(0);
  const parts = (await t.requestMany(reqs)).map((r) => {
    if (!r.length || r[0] !== 0) throw new DeviceError("Couldn't read the app's details from the Dabao");
    return r.subarray(1);
  });
  return bytes(...parts).slice(0, end - off);
}

// --- device setup: the master secret and recovery words (docs/recovery.md) ---

const MGR_SETUP_STATUS = 0x1a,
  MGR_SETUP_START = 0x1b,
  MGR_SETUP = 0x1c,
  MGR_SETUP_CONFIRM = 0x1d,
  MGR_RESET = 0x1e;
export const SETUP_GENERATE = 1,
  SETUP_IMPORT = 2,
  SETUP_VERIFY = 3;

/** How the device's keys were made: 0 not set up, 2 or 3 a recovery phrase. */
export async function setupStatus(t: Transport): Promise<number> {
  return (await store(t, Uint8Array.of(MGR_SETUP_STATUS)))[0];
}

/** One setup, reset, backup or restore: the device's challenge and one-time key, and ours. */
export class SetupSession {
  private sk: Bytes;
  readonly hostKey: Bytes;
  private key: Bytes | null = null;

  private constructor(
    private t: Transport,
    readonly challenge: Bytes,
    readonly deviceKey: Bytes,
  ) {
    this.sk = x25519.utils.randomSecretKey();
    this.hostKey = x25519.getPublicKey(this.sk);
  }

  static async start(t: Transport): Promise<SetupSession> {
    const r = await store(t, Uint8Array.of(MGR_SETUP_START));
    return new SetupSession(t, r.slice(0, 32), r.slice(32, 64));
  }

  private sessionKey(): Bytes {
    if (!this.key) {
      const shared = x25519.getSharedSecret(this.sk, this.deviceKey);
      this.key = hkdf(sha256, shared, utf8("tiffin.setup.v1"), bytes(this.deviceKey, this.hostKey), 32);
    }
    return this.key;
  }

  /** Signs and sends the setup (the device asks for a touch). Generate returns the device's
   * entropy (not kept until `confirm`); import returns null. */
  async setup(mode: number, sign: Signer, entropy: Uint8Array | null = null, length = 32): Promise<Bytes | null> {
    let sealed: Uint8Array = new Uint8Array(0);
    if (mode === SETUP_IMPORT || mode === SETUP_VERIFY) {
      if (!entropy) throw new Error("import and verify need the phrase's entropy");
      length = entropy.length;
      sealed = gcmsiv(this.sessionKey(), new Uint8Array(12)).encrypt(entropy);
    }
    const signed = bytes([mode, length], this.hostKey, this.deviceKey, sealed);
    const op = mode === SETUP_VERIFY ? OWNER_VERIFY_PHRASE : OWNER_SETUP;
    const sig = await sign(ownerMessage(op, this.challenge, sha512(signed)));
    const padded = new Uint8Array(48);
    padded.set(sealed);
    const r = await setupCall(this.t, bytes([MGR_SETUP, mode, length], this.hostKey, padded, sig), TOUCH_TIMEOUT);
    if (mode !== SETUP_GENERATE) return null;
    const n = r[0];
    if (n !== length || r.length < 1 + n + 16) throw new DeviceError("The Dabao's answer to setup is malformed");
    const nonce = new Uint8Array(12);
    nonce[0] = 1;
    return gcmsiv(this.sessionKey(), nonce).decrypt(r.slice(1, 1 + n + 16));
  }

  /** Whether `entropy` is the device's recovery phrase (the device asks for a touch). Changes
   * nothing on the device. */
  async verify(sign: Signer, entropy: Uint8Array): Promise<boolean> {
    try {
      await this.setup(SETUP_VERIFY, sign, entropy);
      return true;
    } catch (e) {
      if (e instanceof StoreError && e.code === WRONG_PHRASE) return false;
      throw e;
    }
  }

  /** Keeps the generated master on the device: proves we opened its phrase. */
  async confirm(entropy: Uint8Array): Promise<void> {
    const proof = hkdf(sha256, entropy, this.sessionKey(), utf8("tiffin.setup.confirm"), 32);
    await setupCall(this.t, bytes([MGR_SETUP_CONFIRM], proof));
  }

  /** Erases the master and all app data (the device asks for a hold). */
  async reset(sign: Signer): Promise<void> {
    const sig = await sign(ownerMessage(OWNER_RESET, this.challenge, sha512(utf8("tiffin.reset.v1"))));
    await setupCall(this.t, bytes([MGR_RESET], sig), TOUCH_TIMEOUT);
  }
}

async function setupCall(t: Transport, payload: Uint8Array, timeout = TIMEOUT): Promise<Bytes> {
  return storeReply(await t.request(ROUTER, payload, timeout));
}

// --- app data backup (docs/recovery.md) ---

const MGR_BACKUP_BEGIN = 0x20,
  MGR_BACKUP_READ = 0x21,
  MGR_RESTORE_BEGIN = 0x22,
  MGR_RESTORE_WRITE = 0x23,
  MGR_RESTORE_COMMIT = 0x24;
const BACKUP_HEADER = 28,
  BACKUP_CHUNK = 1024 + 16;

/** The chunk count of a backup file, or an error. */
export function backupParse(data: Uint8Array): number {
  if (data.length < BACKUP_HEADER || fromAscii(data.subarray(0, 4)) !== "TFNB")
    throw new DeviceError("This isn't a Tiffin backup file");
  const version = getU16(data, 4);
  const count = getU16(data, 6);
  const chunk = getU16(data, 8);
  if (version !== 1 || chunk + 16 !== BACKUP_CHUNK || data.length !== BACKUP_HEADER + count * BACKUP_CHUNK)
    throw new DeviceError("A Tiffin backup of another version, or cut short");
  return count;
}

/** The device's app data, sealed for this device: the backup file's bytes. */
export async function backupDevice(t: Transport, sign: Signer, progress?: Progress): Promise<Bytes> {
  const s = await SetupSession.start(t);
  const sig = await sign(ownerMessage(OWNER_BACKUP, s.challenge, sha512(utf8("tiffin.backup.v1"))));
  const header = (await setupCall(t, bytes([MGR_BACKUP_BEGIN], sig))).slice(0, BACKUP_HEADER);
  const count = getU16(header, 6);
  const out: Uint8Array[] = [header];
  for (let i = 0; i < count; i += 8) {
    const reqs: [string, Uint8Array][] = [];
    for (let j = i; j < Math.min(count, i + 8); j++) reqs.push([ROUTER, bytes([MGR_BACKUP_READ], u16(j))]);
    for (const r of await t.requestMany(reqs)) {
      if (r[0] !== 0 || r.length !== 1 + BACKUP_CHUNK)
        throw new DeviceError(MGR_STATUS[r.length ? r[0] : -1] ?? "The Dabao gave a bad answer");
      out.push(r.subarray(1));
    }
    progress?.(Math.min(i + 8, count), count);
  }
  const data = bytes(...out);
  backupParse(data);
  return data;
}

/** Replaces the device's app data with a backup's (the device asks for a hold). */
export async function restoreDevice(t: Transport, data: Uint8Array, sign: Signer, beforeTouch?: () => void) {
  const count = backupParse(data);
  await setupCall(t, bytes([MGR_RESTORE_BEGIN], data.subarray(0, BACKUP_HEADER)));
  const reqs: [string, Uint8Array][] = [];
  for (let i = 0; i < count; i++)
    reqs.push([
      ROUTER,
      bytes(
        [MGR_RESTORE_WRITE],
        u16(i),
        data.subarray(BACKUP_HEADER + i * BACKUP_CHUNK, BACKUP_HEADER + (i + 1) * BACKUP_CHUNK),
      ),
    ]);
  for (const r of await t.requestMany(reqs)) storeReply(r);
  const s = await SetupSession.start(t);
  const sig = await sign(ownerMessage(OWNER_RESTORE, s.challenge, sha512(data)));
  beforeTouch?.();
  await setupCall(t, bytes([MGR_RESTORE_COMMIT], sig), TOUCH_TIMEOUT);
}

export { hex };
