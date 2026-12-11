// SPDX-License-Identifier: Apache-2.0
// What this browser remembers (the CLI keeps the same in ~/.tiffin; tools/tiffin_cli/state.py):
// the developer seen at each app's first install, where installed apps came from, and the app
// indexes. Installed apps' computer sides are read back from the Dabao, so little lives here.

import type { Host } from "./package";
import { SITE_ROOT } from "../site";

export interface InstalledRecord {
  /** the index app name or URL to look for updates; null for a file */
  source: string | null;
  version: string;
  appVersion: number;
  developer: string;
  place: "kept" | "ram";
  /** the app's website or repository (https), from its index or package */
  website?: string | null;
  /** the computer side, with the identity and version it belongs to */
  host: Host & { identity: string; app_version: number };
}

const KEY = "tiffin.prefs.v1";

interface Prefs {
  trust: Record<string, string>;
  installed: Record<string, InstalledRecord>;
  indexes: string[] | null;
}

function load(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { trust: p.trust ?? {}, installed: p.installed ?? {}, indexes: p.indexes ?? null };
  } catch {
    return { trust: {}, installed: {}, indexes: null };
  }
}

function save(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private window: remembered for this page only */
  }
}

let cache: Prefs | null = null;
const prefs = () => (cache ??= load());

export const DEFAULT_INDEX = `${SITE_ROOT}catalog/index.json`;

export const trusted = (appId: string): string | undefined => prefs().trust[appId];

export function trust(appId: string, developerHex: string) {
  prefs().trust[appId] = developerHex;
  save(prefs());
}

export const installed = (): Record<string, InstalledRecord> => prefs().installed;

export function record(appId: string, rec: InstalledRecord) {
  prefs().installed[appId] = rec;
  save(prefs());
}

export function forget(appId: string) {
  delete prefs().installed[appId];
  save(prefs());
}

export const indexUrls = (): string[] => prefs().indexes ?? [DEFAULT_INDEX];

export function setIndexUrls(urls: string[]) {
  prefs().indexes = urls;
  save(prefs());
}

/** Tests: start over. */
export function resetPrefs() {
  cache = { trust: {}, installed: {}, indexes: null };
}
