// SPDX-License-Identifier: Apache-2.0
// Where packages come from: app indexes (tiffin docs/apps.md, format 1) and package files.
// Downloads are only transport: a package is trusted for its developer signature, checked after
// download, and the developer the index names for its app id.
//
// A browser can only download from sites that allow it (CORS). GitHub's raw files and Pages do;
// GitHub release downloads don't. So an index entry for the browser gives `url`, a package file
// on such a site (this site mirrors the Tiffin apps; scripts/catalog.mjs).

import { Package, PackageError, webLink } from "./package";

export const MAX_DOWNLOAD = 8 * 1024 * 1024;

export interface IndexEntry {
  name: string;
  app_id: string;
  developer: string;
  /** the developer's name, as the index vouches for it */
  developer_name?: string;
  /** where the developer's name links to (https), as the index vouches for it */
  developer_url?: string;
  source: string;
  description?: string;
  homepage?: string;
  package?: string;
  /** browser downloads: the package file (absolute, or relative to the index) */
  url?: string;
  /** the app's icon and tin colour (host.json `icon`, `color`), as the index copies them from the package */
  icon?: string;
  color?: string;
  /** the package's version, when the index says */
  version?: string;
  app_version?: number;
  title?: string;
  permissions?: number;
}

export interface AppIndex {
  format: 1;
  name?: string;
  apps: IndexEntry[];
}

export interface LoadedIndex {
  url: string;
  index: AppIndex | null;
  error: string | null;
}

export class SourceError extends Error {}

/** A link an index may give a developer's name or an app: https, short, nothing but the address. */
export const isDeveloperUrl = (u: unknown): u is string => webLink(u) !== null;

export function parseIndex(data: unknown): AppIndex {
  const idx = data as AppIndex;
  if (!idx || typeof idx !== "object" || idx.format !== 1 || !Array.isArray(idx.apps))
    throw new SourceError("not a Tiffin app index");
  idx.apps = idx.apps.filter(
    (a) =>
      a &&
      typeof a === "object" &&
      ["name", "app_id", "developer", "source"].every((k) => typeof (a as unknown as Record<string, unknown>)[k] === "string") &&
      /^[0-9a-f]{64}$/.test(a.developer),
  );
  for (const a of idx.apps)
    if (a.developer_name !== undefined && (typeof a.developer_name !== "string" || !a.developer_name.trim() || a.developer_name.length > 48))
      delete a.developer_name;
  for (const a of idx.apps)
    if (a.developer_url !== undefined && !(a.developer_name && isDeveloperUrl(a.developer_url))) delete a.developer_url;
  for (const a of idx.apps) if (a.homepage !== undefined && !webLink(a.homepage)) delete a.homepage;
  return idx;
}

function allowed(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    || url.origin === location.origin;
}

export async function fetchBytes(url: string, limit = MAX_DOWNLOAD): Promise<Uint8Array> {
  const u = new URL(url, location.href);
  if (!allowed(u)) throw new SourceError(`${url}: only https downloads`);
  let r: Response;
  try {
    r = await fetch(u, { credentials: "omit", cache: "no-cache" });
  } catch {
    throw new SourceError(`${u.host}: couldn't download (offline, or the site doesn't allow browsers to download from it)`);
  }
  if (!r.ok) throw new SourceError(`${u.host}: HTTP ${r.status}`);
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > limit) throw new SourceError(`${url}: larger than ${limit} bytes`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.length > limit) throw new SourceError(`${url}: larger than ${limit} bytes`);
  return b;
}

export async function loadIndex(url: string): Promise<LoadedIndex> {
  const cacheKey = `tiffin.index.${url}`;
  try {
    const data = await fetchBytes(url, 1 << 20);
    const idx = parseIndex(JSON.parse(new TextDecoder().decode(data)));
    try {
      localStorage.setItem(cacheKey, JSON.stringify(idx));
    } catch {
      /* no storage: fine */
    }
    return { url, index: idx, error: null };
  } catch (e) {
    let idx: AppIndex | null = null;
    try {
      const c = localStorage.getItem(cacheKey);
      idx = c ? parseIndex(JSON.parse(c)) : null;
    } catch {
      idx = null;
    }
    return { url, index: idx, error: (e as Error).message };
  }
}

export interface CatalogApp extends IndexEntry {
  indexUrl: string;
  indexName: string;
}

/** Every app in the indexes; an app id named by two indexes with different developers is
 * kept from the first only, and flagged. */
export function catalogApps(indexes: LoadedIndex[]): { apps: CatalogApp[]; conflicts: string[] } {
  const apps: CatalogApp[] = [];
  const conflicts: string[] = [];
  for (const { url, index } of indexes) {
    for (const a of index?.apps ?? []) {
      const prev = apps.find((x) => x.app_id === a.app_id);
      if (prev) {
        if (prev.developer !== a.developer) conflicts.push(a.app_id);
        continue;
      }
      apps.push({ ...a, indexUrl: url, indexName: index?.name ?? new URL(url, location.href).host });
    }
  }
  return { apps, conflicts };
}

export type CatalogItem = Pick<IndexEntry, "name" | "app_id" | "title" | "description" | "version" | "developer" | "icon" | "color">;

export function searchApps<T extends CatalogItem>(apps: T[], words: string): T[] {
  const ws = words.toLowerCase().split(/\s+/).filter(Boolean);
  return apps.filter((a) => {
    const text = [a.name, a.title ?? "", a.app_id, a.description ?? ""].join(" ").toLowerCase();
    return ws.every((w) => text.includes(w));
  });
}

/** The package of an index entry, downloaded and parsed (not yet checked). */
export async function downloadEntry(a: CatalogApp): Promise<Package> {
  let url = a.url ? new URL(a.url, new URL(a.indexUrl, location.href)).href : null;
  if (!url && /^https?:\/\//.test(a.source)) url = a.source;
  if (!url)
    throw new SourceError(
      `${a.title ?? a.name} is only published as a GitHub release, which browsers can't download from. ` +
        `Download its .tfn file from ${a.homepage ?? a.source} and open it here.`,
    );
  const data = await fetchBytes(url);
  try {
    return new Package(data, url.split("/").pop() ?? "package.tfn");
  } catch (e) {
    if (e instanceof PackageError) throw new SourceError(`${a.name}: ${e.message}`);
    throw e;
  }
}
