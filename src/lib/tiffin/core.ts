// SPDX-License-Identifier: Apache-2.0
// Every operation on the Dabao and on this browser, for the pages (tiffin tools/tiffin_cli/ops.py).
// Nothing here asks questions: pages ask first, then call. Touch prompts go through `onTouch`.

import { randomU32, hex, fromHex, type Bytes } from "./bytes";
import * as dev from "./device";
import { encode, interpret, parseValues, command, CommandError, type Cli, type Result } from "./appcli";
import { toEntropy, toWords, normalize, Bip39Error, wordOf } from "./bip39";
import { fallbackTitle, PERMS, semver, permBit, USB_INFO, type UsbKind } from "./manifest";
import { openHostPart, Package, PackageError, type Host } from "./package";
import * as prefs from "./prefs";
import { keepPage } from "./pages";
import { compareVersions } from "./firmware";
import { createOwnerKey, ownerKey, type OwnerKey } from "./owner";
import { TOUCH_TIMEOUT, TIMEOUT, DeviceGone, type Transport } from "./transport";

export const MAX_COMPUTERS = 4;

export class TiffinError extends Error {
  constructor(
    message: string,
    readonly hint = "",
  ) {
    super(message);
  }
}

/** What the Dabao asks of the person: a touch (PB1) or a 2-second hold. */
export interface TouchPrompt {
  what: string;
  hold: boolean;
}

export type Place = "firmware" | "kept" | "ram";

export interface AppView {
  /** the app's identity prefix (16 hex digits): stable across versions and reboots */
  key: string;
  appId: string;
  title: string;
  about: string;
  version: string;
  appVersion: number;
  place: Place;
  state: "running" | "stopped" | "idle";
  status: string;
  pid: number | null;
  permissions: number | null;
  devKey: string;
  ram: number | null;
  ramLimit: number | null;
  ramPeak: number | null;
  touchLeft: number | null;
  /** the computer side, checked against the developer; null if this browser doesn't know it */
  host: Host | null;
}

/** One device the Dabao shows the computer, and the apps behind it ("tiffin": its own). */
export interface UsbDevice {
  what: string;
  title: string;
  icon: string;
  apps: UsbApp[];
}

/** An app behind a USB device: `key` for an app with its own page, null for a built-in or unknown one. */
export interface UsbApp {
  title: string;
  key: string | null;
}

const USB_OFF_TEXT: Record<string, string> = { "no-room": "No room left", conflict: "Another app has the same one" };

/** The USB devices for an overview, from the firmware's list and the apps' titles (by identity
 * prefix; `builtIn` apps have no page of their own): one row each, the smart card's applets on one
 * row (they share a reader), and the apps' devices the Dabao left off. */
export function usbDevices(
  usb: dev.UsbStatus,
  apps: { key: string; title: string }[],
  builtIn: { key: string; title: string }[] = [],
): { rows: UsbDevice[]; off: { app: UsbApp; why: string }[] } {
  const names = new Map<string, UsbApp>([
    ...builtIn.map((a): [string, UsbApp] => [a.key, { title: a.title, key: null }]),
    ...apps.map((a): [string, UsbApp] => [a.key, { title: a.title, key: a.key }]),
  ]);
  const app = (identity: string) => names.get(identity) ?? { title: "Unknown app", key: null };
  const rows: UsbDevice[] = [{ what: "tiffin", title: "Tiffin", icon: "board", apps: [] }];
  for (const i of [...usb.interfaces].sort((a, b) => a.interface - b.interface)) {
    const shared = i.what === "smart-card" ? rows.find((r) => r.what === i.what) : undefined;
    if (shared) {
      const a = app(i.identity);
      if (!shared.apps.some((x) => x.title === a.title && x.key === a.key)) shared.apps.push(a);
    } else {
      const info = USB_INFO[i.what as UsbKind];
      rows.push({ what: i.what, title: info?.title ?? i.what, icon: info?.icon ?? "usb", apps: [app(i.identity)] });
    }
  }
  return { rows, off: usb.off.map((o) => ({ app: app(o.identity), why: USB_OFF_TEXT[o.why] ?? o.why })) };
}

export interface Snapshot {
  usb: dev.UsbStatus | null;
  apps: AppView[];
  firmware: AppView[];
  storedCount: number;
  ramRoom: number | null;
  computers: string[];
  /** the paired computers' names, by key ("" if unnamed) */
  computerNames: Record<string, string>;
  thisComputer: string;
  paired: boolean;
  origin: number;
  /** Tiffin's firmware version and build, if the firmware says */
  release: { version: string; build: string; bench: boolean } | null;
  /** whether the bootloader waits at every start, if the firmware says */
  bootWait: boolean | null;
}

/** The first firmware that checks a recovery phrase (`verifyPhrase`). */
const VERIFY_FIRMWARE = "2026.12.10.1";

const PLACE_TEXT: Record<Place, string> = { kept: "Installed", ram: "Until restart", firmware: "Built in" };
const WHY_TEXT: Record<string, string> = {
  exited: "Stopped",
  crashed: "Crashed",
  "out-of-ram": "Out of memory",
  ended: "Stopped",
};
/** Why a kept app didn't start at boot (firmware 2026.12.03.3 on): the manager's status. */
const NOT_STARTED_TEXT: Record<number, string> = {
  3: "Damaged, didn’t start",
  4: "Refused at start",
  5: "Not enough memory to start",
};

export const keysText = (origin: number): string => (origin === 0 ? "Not set up" : "Recovery phrase");

function hostFor(rec: prefs.InstalledRecord | undefined, identityPrefix: string, version: number): Host | null {
  const h = rec?.host;
  return h && h.identity.slice(0, 16) === identityPrefix && h.app_version === version ? h : null;
}

export interface UsageRow extends Pick<AppView, "key" | "title" | "place" | "appId" | "devKey"> {
  icon?: string;
  color?: string;
  /** RAM it holds now (running), bytes */
  ram: number | null;
  /** the most RAM it may take (running, with a declared limit): the rest is kept for it */
  ramLimit: number | null;
  /** its code in the store */
  stored: number;
  /** its data */
  data: number;
}

export interface UsageView extends dev.Usage {
  rows: UsageRow[];
  /** data no installed app owns: whole identity (hex), bytes */
  orphans: { identity: string; data: number }[];
  /** RAM the firmware and its services hold */
  system: number;
  /** RAM a new app could be given now (the device's own count), null if it doesn't say */
  room: number | null;
}

/** What this browser calls itself when it pairs: "Chrome on Linux". */
export function defaultName(): string {
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { brands?: { brand: string }[]; platform?: string } }) | undefined;
  if (!nav) return "Browser";
  const brands = (nav.userAgentData?.brands ?? []).map((b) => b.brand).filter((b) => !/not.?a.?brand|chromium/i.test(b));
  const ua = nav.userAgent ?? "";
  const browser = brands[0] ?? (/Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : "Browser");
  const plat = nav.userAgentData?.platform || (/Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : /CrOS/.test(ua) ? "ChromeOS" : "");
  return plat ? `${browser.replace(/^Google /, "")} on ${plat}` : browser;
}

export interface InstallPlan {
  what: "Install" | "Update" | "Reinstall";
  warnings: string[];
  /** a reason the install can't go ahead */
  blocked: string | null;
  /** warnings that need the person's explicit go-ahead (developer changes) */
  needsForce: boolean;
  /** the version on the Dabao, for an update or reinstall */
  from?: string;
  /** an update or reinstall that can do nothing the installed version can't */
  same?: boolean;
}

/** Where this browser's owner key lives (IndexedDB; tests: memory). */
export interface KeyStore {
  get(): Promise<OwnerKey | null>;
  create(): Promise<OwnerKey>;
}

export class Tiffin {
  /** called with a prompt while the Dabao waits for a touch, and with null after */
  onTouch: (p: TouchPrompt | null) => void = () => undefined;

  constructor(
    private transport: () => Transport,
    /** waits for the Dabao to come back after a PROG press disconnected it */
    private reconnect: () => Promise<boolean> = async () => false,
    private keys: KeyStore = { get: ownerKey, create: createOwnerKey },
  ) {}

  get t(): Transport {
    return this.transport();
  }

  private async touching<T>(p: TouchPrompt, fn: () => Promise<T>): Promise<T> {
    this.onTouch(p);
    try {
      return await fn();
    } finally {
      this.onTouch(null);
    }
  }

  // --- what the Dabao runs ---

  async snapshot(): Promise<Snapshot> {
    const t = this.t;
    const table = await dev.deviceApps(t);
    const stored = await dev.storedApps(t);
    const named = (await dev.namedOwners(t)).map((o) => ({ key: hex(o.key), name: o.name }));
    const owners = named.map((o) => o.key);
    const origin = await dev.setupStatus(t);
    await this.learnFromDevice(stored);
    const kept = new Set(stored.map((s) => hex(s.identity).slice(0, 16)));
    const keptDev = new Map(stored.map((s) => [hex(s.identity).slice(0, 16), s.devKey]));
    const inst = prefs.installed();
    const apps: AppView[] = [];
    const firmware: AppView[] = [];
    for (const a of table.apps) {
      const rec = inst[a.appId ?? ""];
      const host = hostFor(rec, a.identity, a.version);
      const place: Place = !a.runtime ? "firmware" : kept.has(a.identity) ? "kept" : "ram";
      const v: AppView = {
        key: a.identity,
        appId: a.appId ?? "",
        title: host?.title || fallbackTitle(a.appId),
        about: host?.about ?? "",
        version: rec?.appVersion === a.version ? rec.version : semver(a.version),
        appVersion: a.version,
        place,
        state: "running",
        status: PLACE_TEXT[place] === "Installed" ? "Running" : PLACE_TEXT[place],
        pid: a.pid,
        permissions: a.permissions,
        devKey: a.devKey,
        ram: a.ram,
        ramLimit: a.ramLimit,
        ramPeak: a.ramPeak,
        touchLeft: a.touchLeft,
        host,
      };
      (place === "firmware" ? firmware : apps).push(v);
    }
    const shown = new Set(table.apps.map((a) => a.identity));
    for (const s of table.stopped) {
      if (shown.has(s.identity)) continue;
      shown.add(s.identity);
      const rec = inst[s.appId];
      const host = hostFor(rec, s.identity, s.version);
      const isKept = kept.has(s.identity);
      const why = s.why === "not-started" ? (NOT_STARTED_TEXT[s.code] ?? "Didn’t start") : (WHY_TEXT[s.why] ?? "Stopped");
      apps.push({
        key: s.identity,
        appId: s.appId,
        title: host?.title || fallbackTitle(s.appId),
        about: host?.about ?? "",
        version: rec?.appVersion === s.version ? rec.version : semver(s.version),
        appVersion: s.version,
        place: isKept ? "kept" : "ram",
        state: "stopped",
        status:
          s.restartIn !== null
            ? `${why}, restarting in ${s.restartIn} s`
            : why + ((s.why === "crashed" || s.why === "out-of-ram") && isKept ? " (failed too often)" : ""),
        pid: null,
        permissions: null,
        devKey: keptDev.get(s.identity) ?? "",
        ram: s.ram,
        ramLimit: null,
        ramPeak: null,
        touchLeft: null,
        host,
      });
    }
    for (const s of stored) {
      const ident = hex(s.identity).slice(0, 16);
      if (shown.has(ident)) continue;
      const rec = inst[s.appId];
      const host = hostFor(rec, ident, s.version);
      apps.push({
        key: ident,
        appId: s.appId,
        title: host?.title || fallbackTitle(s.appId),
        about: host?.about ?? "",
        version: rec?.appVersion === s.version ? rec.version : semver(s.version),
        appVersion: s.version,
        place: "kept",
        state: "idle",
        status: "Not running",
        pid: null,
        permissions: null,
        devKey: s.devKey,
        ram: null,
        ramLimit: null,
        ramPeak: null,
        touchLeft: null,
        host,
      });
    }
    const mine = (await this.keys.get())?.publicKey;
    const mineHex = mine ? hex(mine) : "";
    return {
      apps,
      firmware,
      storedCount: stored.length,
      ramRoom: table.room,
      computers: owners,
      computerNames: Object.fromEntries(named.map((o) => [o.key, o.name])),
      thisComputer: mineHex,
      paired: !!mineHex && owners.includes(mineHex),
      origin,
      release: table.firmware,
      usb: table.usb,
      bootWait: table.bootWait,
    };
  }

  /** Learns the computer side of installed apps from what the Dabao keeps with each (checked
   * against the app's developer). Returns the app ids learned now. */
  async learnFromDevice(stored?: dev.StoredApp[]): Promise<string[]> {
    stored ??= await dev.storedApps(this.t);
    const inst = prefs.installed();
    const learned: string[] = [];
    for (const s of stored) {
      const rec = inst[s.appId];
      if (!s.hostBytes || hostFor(rec, hex(s.identity).slice(0, 16), s.version)) continue;
      const known = prefs.trusted(s.appId);
      if (known && known !== hex(s.devPubkey)) continue; // another developer than before: leave it
      let host: Host;
      try {
        host = openHostPart(await dev.storedHostPart(this.t, s), s.devPubkey, s.identity, s.version);
      } catch (e) {
        if (e instanceof PackageError || e instanceof dev.DeviceError) continue;
        throw e;
      }
      prefs.trust(s.appId, hex(s.devPubkey));
      prefs.record(s.appId, {
        source: rec?.source ?? null,
        version: rec?.appVersion === s.version ? rec.version : semver(s.version),
        appVersion: s.version,
        developer: hex(s.devPubkey),
        place: "kept",
        host: { ...host, identity: hex(s.identity), app_version: s.version },
      });
      learned.push(s.appId);
    }
    return learned;
  }

  // --- this browser and the Dabao (pairing) ---

  async myKey(): Promise<string> {
    const k = await this.keys.get();
    return k ? hex(k.publicKey) : "";
  }

  async computers(): Promise<{ key: string; mine: boolean }[]> {
    const mine = await this.myKey();
    return (await dev.owners(this.t)).map((k) => ({ key: hex(k), mine: hex(k) === mine }));
  }

  /** Pairs this browser under `name` (a 2-second hold on the Dabao). */
  async pair(name = defaultName()): Promise<string> {
    const k = (await this.keys.get()) ?? (await this.keys.create());
    const owners = (await dev.owners(this.t)).map(hex);
    const pub = hex(k.publicKey);
    if (owners.includes(pub)) return pub;
    if (owners.length >= MAX_COMPUTERS)
      throw new TiffinError(`The Dabao is paired with ${MAX_COMPUTERS} computers already`, "Unpair one first.");
    await this.touching({ what: "Pair this browser", hold: true }, () => dev.pair(this.t, k.publicKey, name));
    return pub;
  }

  /** This browser's key, paired with the Dabao. */
  async pairedKey(): Promise<OwnerKey> {
    const k = await this.keys.get();
    const owners = (await dev.owners(this.t)).map(hex);
    if (!k || !owners.includes(hex(k.publicKey)))
      throw new TiffinError("This browser isn't paired with the Dabao", "Pair it first: it takes a 2-second hold.");
    return k;
  }

  async unpair(keyHex: string): Promise<void> {
    const k = await this.pairedKey();
    const owners = await dev.owners(this.t);
    const target = owners.find((o) => hex(o) === keyHex);
    if (!target) throw new TiffinError("No such paired computer");
    await dev.unpair(this.t, target, k.sign);
  }

  /** Names a paired computer. */
  async rename(keyHex: string, name: string): Promise<void> {
    const k = await this.pairedKey();
    if (!dev.nameBytes(name)[0]) throw new TiffinError("Give it a name");
    const target = (await dev.owners(this.t)).find((o) => hex(o) === keyHex);
    if (!target) throw new TiffinError("No such paired computer");
    await dev.rename(this.t, target, name, k.sign);
  }

  /** Whether the Dabao waits in its bootloader at every start (a 2-second hold). Off: it starts
   * Tiffin straight away, and installing firmware needs `restartIntoBootloader`. */
  async setBootWait(on: boolean): Promise<boolean> {
    const k = await this.pairedKey();
    return this.touching({ what: on ? "Wait in the bootloader at every start" : "Start Tiffin straight away", hold: true }, () =>
      dev.boot(this.t, on ? dev.BOOT_WAIT : dev.BOOT_NO_WAIT, k.sign),
    );
  }

  /** Restarts the Dabao into its bootloader, to install firmware (a 2-second hold). */
  async restartIntoBootloader(): Promise<void> {
    const k = await this.pairedKey();
    await this.touching({ what: "Restart into the bootloader to install firmware", hold: true }, () =>
      dev.boot(this.t, dev.BOOT_RESTART, k.sign),
    );
  }

  async lock(): Promise<number> {
    return dev.lock(this.t);
  }

  // --- installing ---

  /** Checks a package and says what installing it would do. */
  async plan(p: Package, pin: string | null = null): Promise<InstallPlan> {
    try {
      p.check();
    } catch (e) {
      return { what: "Install", warnings: [], blocked: (e as Error).message, needsForce: false };
    }
    const warnings: string[] = [];
    let needsForce = false;
    const devHex = p.developerHex();
    if (pin && pin !== devHex) {
      warnings.push(
        `The app index says ${p.title} is by developer ${pin.slice(0, 16)}, but this package is signed by ` +
          `${devHex.slice(0, 16)}. Someone may be impersonating it.`,
      );
      needsForce = true;
    }
    const known = prefs.trusted(p.appId);
    if (known && known !== devHex) {
      warnings.push(
        `${p.title} came from developer ${known.slice(0, 16)} before; this package is from ${devHex.slice(0, 16)}. ` +
          "It would be a different app, without the old one's data, and could pretend to be it.",
      );
      needsForce = true;
    }
    const table = await dev.deviceApps(this.t);
    const ident = hex(p.identity).slice(0, 16);
    const same = table.apps.filter((a) => a.appId === p.appId && a.identity === ident);
    if (same.some((a) => !a.runtime))
      return { what: "Install", warnings, blocked: `${p.title} is built into the Dabao's firmware`, needsForce };
    if (table.apps.some((a) => a.appId === p.appId && a.identity !== ident))
      warnings.push(`Another developer's ${p.title} is on the Dabao; remove one of them.`);
    const stored = (await dev.storedApps(this.t)).filter((s) => hex(s.identity) === hex(p.identity));
    const newest = Math.max(0, ...same.map((a) => a.version), ...stored.map((s) => s.version));
    // every version of an app has the same keys: an old version with a known bug could leak them
    if (p.appVersion < newest)
      return {
        what: "Install",
        warnings,
        blocked: `A newer ${p.title} (${semver(newest)}) is installed; Tiffin doesn't go back to ${p.version}.`,
        needsForce,
      };
    const what = !same.length && !stored.length ? "Install" : p.appVersion === newest ? "Reinstall" : "Update";
    if (what === "Install") return { what, warnings, blocked: null, needsForce };
    const sameRights = !(await dev.installNeedsHold(this.t, p.manifestBytes));
    return { what, warnings, blocked: null, needsForce, from: semver(newest), same: sameRights };
  }

  /** Installs a checked package (`plan` first). `keep`: kept in the Dabao's store, started at
   * every boot (needs this browser paired); else in RAM until the Dabao restarts. */
  async install(
    p: Package,
    opts: { keep: boolean; source: string | null; progress?: dev.Progress; website?: string | null },
  ): Promise<{ pid: number }> {
    p.check();
    const key = opts.keep ? await this.pairedKey() : null;
    const table = await dev.deviceApps(this.t);
    const ident = hex(p.identity).slice(0, 16);
    // the old version stops; the new one starts with the same identity and keys
    for (const a of table.apps) if (a.appId === p.appId && a.identity === ident && a.runtime) await dev.unloadApp(this.t, a.pid);
    // a new app, or new rights: the Dabao waits for a hold (it says so first, `touchNeeded`)
    const hold: dev.TouchFirst = (h) => this.onTouch(h === null ? null : { what: `Install ${p.title}`, hold: h });
    try {
      if (key) await dev.uploadKept(this.t, p.image, p.manifestBytes, key.sign, p.hostPart(), opts.progress, hold);
      else await dev.upload(this.t, p.image, opts.progress);
    } finally {
      this.onTouch(null);
    }
    const remember = (place: "kept" | "ram") => {
      prefs.trust(p.appId, p.developerHex());
      prefs.record(p.appId, {
        source: opts.source,
        version: p.version,
        appVersion: p.appVersion,
        developer: p.developerHex(),
        place,
        website: opts.website ?? p.website,
        host: { ...p.host, identity: hex(p.identity), app_version: p.appVersion },
      });
    };
    if (key) remember("kept"); // stored now, even if starting fails: it starts at boot
    let started: { pid: number; identity: Uint8Array };
    try {
      started = await dev.startUploaded(this.t, p.manifestBytes, key ? undefined : hold);
    } finally {
      this.onTouch(null);
    }
    if (hex(started.identity) !== hex(p.identity)) throw new TiffinError(`The Dabao started another app than ${p.title}`);
    remember(key ? "kept" : "ram");
    await keepPage(p);
    return { pid: started.pid };
  }

  /** The identities (hex) of an app's data on the Dabao, and whether the firmware says. */
  async dataOf(appId: string): Promise<string[] | null> {
    let u: dev.Usage;
    try {
      u = await dev.usage(this.t);
    } catch (e) {
      if (e instanceof dev.DeviceError) return null; // firmware from before usage
      throw e;
    }
    const stored = (await dev.storedApps(this.t)).filter((s) => s.appId === appId).map((s) => hex(s.identity));
    const rec = prefs.installed()[appId]?.host?.identity;
    const idents = new Set([...stored, ...(rec ? [rec] : [])]);
    return Object.keys(u.appData).filter((i) => idents.has(i) && u.appData[i] > 0);
  }

  /** Removes an app, and unless `keepData` its data on the Dabao (a touch). Returns whether
   * data was deleted. Keys come back on a reinstall either way: they come from the recovery phrase. */
  async remove(appId: string, keepData = false): Promise<boolean> {
    const stored = (await dev.storedApps(this.t)).filter((s) => s.appId === appId);
    const running = (await dev.deviceApps(this.t)).apps.filter((a) => a.appId === appId);
    if (!stored.length && !running.some((a) => a.runtime)) {
      if (running.length) throw new TiffinError("It's built into the Dabao's firmware");
      throw new TiffinError("It isn't on the Dabao");
    }
    const toWipe = keepData ? [] : ((await this.dataOf(appId)) ?? []);
    const key = stored.length || toWipe.length ? await this.pairedKey() : null;
    const title = prefs.installed()[appId]?.host?.title ?? appId;
    try {
      for (const s of stored)
        await dev.forgetApp(this.t, s.identity, key!.sign, (h) => this.onTouch(h === null ? null : { what: `Remove ${title}`, hold: h }));
    } finally {
      this.onTouch(null);
    }
    for (const a of running) if (a.runtime) await dev.unloadApp(this.t, a.pid);
    prefs.forget(appId);
    try {
      for (const i of toWipe) await this.wipeData(i);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      throw new TiffinError(`Removed, but its data is still on the Dabao (${why})`, "Delete it from the Dabao page.");
    }
    return toWipe.length > 0;
  }

  /** Deletes the data an app (by identity, hex) keeps on the Dabao: a touch of PB1. */
  async wipeData(identityHex: string): Promise<void> {
    const key = await this.pairedKey();
    await this.touching({ what: "Delete the app's data", hold: false }, () =>
      dev.wipeData(this.t, fromHex(identityHex), key.sign),
    );
  }

  /** What uses the Dabao's memory and storage, by app (with the firmware's share), and data
   * left by apps no longer installed. */
  async usage(snap?: Snapshot): Promise<UsageView> {
    const u = await dev.usage(this.t);
    snap ??= await this.snapshot();
    const slot = u.data?.[2] ?? 512;
    const rows: UsageRow[] = [];
    for (const a of [...snap.firmware, ...snap.apps]) {
      if (rows.some((r) => r.key === a.key)) continue;
      const full = Object.keys(u.appData).find((i) => i.startsWith(a.key));
      rows.push({
        key: a.key,
        title: a.title,
        place: a.place,
        appId: a.appId,
        devKey: a.devKey,
        icon: a.host?.icon,
        color: a.host?.color,
        ram: a.state === "running" ? a.ram : null,
        ramLimit: a.state === "running" ? a.ramLimit : null,
        stored: u.apps[a.key] ?? 0,
        data: full ? u.appData[full] * slot : 0,
      });
    }
    const orphans = Object.entries(u.appData)
      .filter(([i]) => !rows.some((r) => i.startsWith(r.key)))
      .map(([identity, n]) => ({ identity, data: n * slot }));
    const [total, free] = u.ram ?? [0, 0];
    const held = rows.reduce((n, r) => n + (r.ram ?? 0), 0);
    return { ...u, rows, orphans, system: Math.max(total - free - held, 0), room: snap.ramRoom };
  }

  /** Stops a running app until the Dabao restarts (frees its RAM). */
  async stop(pid: number): Promise<void> {
    await dev.unloadApp(this.t, pid);
  }

  /** Starts a kept app that isn't running: stopped, or ended. `key`: its identity prefix. */
  async start(key: string): Promise<void> {
    const s = (await dev.storedApps(this.t)).find((x) => hex(x.identity).startsWith(key));
    if (!s) throw new Error("It isn’t kept on the Dabao. Install it again.");
    await dev.startApp(this.t, s.identity);
  }

  // --- an app's commands (docs/app-commands.md) ---

  async runCommand(
    appId: string,
    host: Host,
    identityPrefix: string,
    name: string,
    values: Record<string, string | string[] | undefined>,
  ): Promise<Result> {
    const cli = host.cli as Cli | undefined;
    if (!cli) throw new TiffinError("This app has no commands");
    const c = command(cli, name);
    if (!c) throw new CommandError(`No command ${name}`);
    const got = parseValues(c, values);
    const payload = encode(c, got);
    const target = `${appId}@${identityPrefix}`;
    const send = () => this.t.request(target, payload, c.touch ? TOUCH_TIMEOUT : TIMEOUT);
    let r: Bytes;
    if (c.touch) {
      r = await this.touching({ what: c.label || name, hold: false }, async () => {
        try {
          return await send();
        } catch (e) {
          // a PROG press disconnects USB until it is released, and the reply is lost; the
          // device answers the repeat at once (one press, one repeat)
          if (e instanceof DeviceGone && (await this.reconnect())) return send();
          throw e;
        }
      });
    } else {
      r = await send();
    }
    return interpret(cli, c, got, r);
  }

  // --- device setup (docs/recovery.md) ---

  async setupStatus(): Promise<number> {
    return dev.setupStatus(this.t);
  }

  private async needUnset() {
    if ((await dev.setupStatus(this.t)) !== 0)
      throw new TiffinError("The Dabao is already set up", "Erasing it starts over.");
  }

  /** A new recovery phrase, made by the Dabao. Returns the words and how to keep them: the
   * person writes them down, types three back, and `confirm` keeps the keys on the Dabao. */
  async setupNew(length = 32): Promise<{ words: string[]; confirm: () => Promise<void> }> {
    await this.needUnset();
    const key = await this.pairedKey();
    const s = await dev.SetupSession.start(this.t);
    const entropy = await this.touching({ what: "Make your recovery phrase", hold: false }, () =>
      s.setup(dev.SETUP_GENERATE, key.sign, null, length),
    );
    if (!entropy) throw new TiffinError("The Dabao made no phrase");
    return { words: toWords(entropy), confirm: () => s.confirm(entropy) };
  }

  /** Sets the Dabao up from a recovery phrase. Returns the number of words. */
  async setupImport(phrase: string): Promise<number> {
    await this.needUnset();
    let entropy: Uint8Array;
    try {
      entropy = toEntropy(normalize(phrase));
    } catch (e) {
      if (e instanceof Bip39Error) throw new TiffinError(e.message, "Nothing was changed.");
      throw e;
    }
    const key = await this.pairedKey();
    const s = await dev.SetupSession.start(this.t);
    await this.touching({ what: "Use your recovery phrase", hold: false }, () => s.setup(dev.SETUP_IMPORT, key.sign, entropy));
    return (entropy.length * 3) / 4;
  }

  /** Whether `phrase` is the Dabao's recovery phrase. Changes nothing. */
  async verifyPhrase(phrase: string): Promise<boolean> {
    if ((await dev.setupStatus(this.t)) === 0) throw new TiffinError("The Dabao isn't set up yet");
    const running = (await dev.deviceApps(this.t)).firmware;
    if (!running || compareVersions(running.version, VERIFY_FIRMWARE) < 0)
      throw new TiffinError("Update the firmware to check your recovery phrase");
    let entropy: Uint8Array;
    try {
      entropy = toEntropy(normalize(phrase));
    } catch (e) {
      if (e instanceof Bip39Error) throw new TiffinError(e.message, "Check the words on your paper.");
      throw e;
    }
    const key = await this.pairedKey();
    const s = await dev.SetupSession.start(this.t);
    return this.touching({ what: "Check your recovery phrase", hold: false }, () => s.verify(key.sign, entropy));
  }

  /** Erases the Dabao's keys and all app data. */
  async reset(): Promise<void> {
    const key = await this.pairedKey();
    const s = await dev.SetupSession.start(this.t);
    await this.touching({ what: "Erase the Dabao", hold: true }, () => s.reset(key.sign));
  }

  async backup(progress?: dev.Progress): Promise<Bytes> {
    const key = await this.pairedKey();
    return dev.backupDevice(this.t, key.sign, progress);
  }

  async restore(data: Uint8Array): Promise<void> {
    dev.backupParse(data);
    const key = await this.pairedKey();
    try {
      await dev.restoreDevice(this.t, data, key.sign, () => this.onTouch({ what: "Restore the backup", hold: true }));
    } finally {
      this.onTouch(null);
    }
  }
}

/** Three distinct word positions (0-based) to check back after a new phrase. */
export function pickWords(n: number): number[] {
  const picks = new Set<number>();
  while (picks.size < 3) picks.add(randomU32() % n);
  return [...picks].sort((a, b) => a - b);
}

export { wordOf, PERMS, permBit };
