// SPDX-License-Identifier: Apache-2.0
// Every operation on the Dabao and on this browser, for the pages (tiffin tools/tiffin_cli/ops.py).
// Nothing here asks questions: pages ask first, then call. Touch prompts go through `onTouch`.

import { randomU32, hex, type Bytes } from "./bytes";
import * as dev from "./device";
import { encode, interpret, parseValues, command, CommandError, type Cli, type Result } from "./appcli";
import { toEntropy, toWords, normalize, Bip39Error, wordOf } from "./bip39";
import { fallbackTitle, PERMS, semver, permBit } from "./manifest";
import { openHostPart, Package, PackageError, type Host } from "./package";
import * as prefs from "./prefs";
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

export interface Snapshot {
  apps: AppView[];
  firmware: AppView[];
  storedCount: number;
  ramRoom: number | null;
  computers: string[];
  thisComputer: string;
  paired: boolean;
  origin: number;
}

const PLACE_TEXT: Record<Place, string> = { kept: "Installed", ram: "Until restart", firmware: "Built in" };
const WHY_TEXT: Record<string, string> = {
  exited: "Stopped",
  crashed: "Crashed",
  "out-of-ram": "Out of memory",
  ended: "Stopped",
};

export const keysText = (origin: number): string => (origin === 0 ? "Not set up" : "Recovery phrase");

function hostFor(rec: prefs.InstalledRecord | undefined, identityPrefix: string, version: number): Host | null {
  const h = rec?.host;
  return h && h.identity.slice(0, 16) === identityPrefix && h.app_version === version ? h : null;
}

export interface InstallPlan {
  what: "Install" | "Update" | "Reinstall";
  warnings: string[];
  /** a reason the install can't go ahead */
  blocked: string | null;
  /** warnings that need the person's explicit go-ahead (developer changes) */
  needsForce: boolean;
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
    const owners = (await dev.owners(t)).map(hex);
    const origin = await dev.setupStatus(t);
    await this.learnFromDevice(stored);
    const kept = new Set(stored.map((s) => hex(s.identity).slice(0, 16)));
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
      const why = WHY_TEXT[s.why] ?? "Stopped";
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
        devKey: "",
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
        status: "Starts when the Dabao restarts",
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
      thisComputer: mineHex,
      paired: !!mineHex && owners.includes(mineHex),
      origin,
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

  /** Pairs this browser (a 2-second hold on the Dabao). */
  async pair(): Promise<string> {
    const k = (await this.keys.get()) ?? (await this.keys.create());
    const owners = (await dev.owners(this.t)).map(hex);
    const pub = hex(k.publicKey);
    if (owners.includes(pub)) return pub;
    if (owners.length >= MAX_COMPUTERS)
      throw new TiffinError(`The Dabao is paired with ${MAX_COMPUTERS} computers already`, "Unpair one first.");
    await this.touching({ what: "Pair this browser", hold: true }, () => dev.pair(this.t, k.publicKey));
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
    return { what, warnings, blocked: null, needsForce };
  }

  /** Installs a checked package (`plan` first). `keep`: kept in the Dabao's store, started at
   * every boot (needs this browser paired); else in RAM until the Dabao restarts. */
  async install(
    p: Package,
    opts: { keep: boolean; source: string | null; progress?: dev.Progress },
  ): Promise<{ pid: number }> {
    p.check();
    const key = opts.keep ? await this.pairedKey() : null;
    const table = await dev.deviceApps(this.t);
    const ident = hex(p.identity).slice(0, 16);
    // the old version stops; the new one starts with the same identity and keys
    for (const a of table.apps) if (a.appId === p.appId && a.identity === ident && a.runtime) await dev.unloadApp(this.t, a.pid);
    if (key) await dev.uploadKept(this.t, p.image, p.manifestBytes, key.sign, p.hostPart(), opts.progress);
    else await dev.upload(this.t, p.image, opts.progress);
    const remember = (place: "kept" | "ram") => {
      prefs.trust(p.appId, p.developerHex());
      prefs.record(p.appId, {
        source: opts.source,
        version: p.version,
        appVersion: p.appVersion,
        developer: p.developerHex(),
        place,
        host: { ...p.host, identity: hex(p.identity), app_version: p.appVersion },
      });
    };
    if (key) remember("kept"); // stored now, even if starting fails: it starts at boot
    const started = await dev.startUploaded(this.t, p.manifestBytes);
    if (hex(started.identity) !== hex(p.identity)) throw new TiffinError(`The Dabao started another app than ${p.title}`);
    remember(key ? "kept" : "ram");
    return { pid: started.pid };
  }

  /** Removes an app (its data stays on the Dabao: installing it again brings it back). */
  async remove(appId: string): Promise<void> {
    const stored = (await dev.storedApps(this.t)).filter((s) => s.appId === appId);
    const running = (await dev.deviceApps(this.t)).apps.filter((a) => a.appId === appId);
    if (!stored.length && !running.some((a) => a.runtime)) {
      if (running.length) throw new TiffinError("It's built into the Dabao's firmware");
      throw new TiffinError("It isn't on the Dabao");
    }
    if (stored.length) {
      const key = await this.pairedKey();
      for (const s of stored) await dev.forgetApp(this.t, s.identity, key.sign);
    }
    for (const a of running) if (a.runtime) await dev.unloadApp(this.t, a.pid);
    prefs.forget(appId);
  }

  /** Stops a running app until the Dabao restarts (frees its RAM). */
  async stop(pid: number): Promise<void> {
    await dev.unloadApp(this.t, pid);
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
