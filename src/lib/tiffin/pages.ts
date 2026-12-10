// SPDX-License-Identifier: Apache-2.0
// Apps' own pages (page.html, tiffin docs/app-pages.md), kept in this browser by their SHA-512.
// The Dabao keeps only an app's host.json, which names its page by hash: a browser shows a page
// it has from a package (installed here, opened here, or from an app index) that matches it.

import { pageMatches, pageUrlOk, type Package, type PageRef } from "./package";

/** Public IPFS gateways that let browsers download; the page's hash decides, not the gateway. */
export const IPFS_GATEWAYS = ["https://ipfs.io/ipfs/", "https://dweb.link/ipfs/"];

/** Where to download a page its link names: the https link, or an ipfs:// one through gateways. */
export function pageSources(url: string | undefined): string[] {
  if (!pageUrlOk(url)) return [];
  if (url.startsWith("ipfs://")) return IPFS_GATEWAYS.map((g) => g + url.slice(7));
  return [url];
}

const DB = "tiffin-pages";
const STORE = "pages";
const memory = new Map<string, Uint8Array>();

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = fn(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const stored = typeof indexedDB !== "undefined";

/** The page with this SHA-512 (hex), if this browser has it. */
export async function getPage(named: PageRef): Promise<Uint8Array | null> {
  let p = memory.get(named.sha512) ?? null;
  if (!p && stored) {
    try {
      const v = await tx("readonly", (s) => s.get(named.sha512));
      p = v instanceof Uint8Array ? v : null;
    } catch {
      p = null;
    }
  }
  if (!p || !pageMatches(p, named)) return null;
  memory.set(named.sha512, p);
  return p;
}

/** Keeps a page that matches what names it. */
export async function keepPageBytes(named: PageRef, page: Uint8Array): Promise<void> {
  if (!pageMatches(page, named)) return;
  memory.set(named.sha512, page);
  if (!stored) return;
  try {
    await tx("readwrite", (s) => s.put(page, named.sha512));
  } catch {
    /* private browsing or full: this visit still has it */
  }
}

/** Keeps a checked package's page, if it has one. */
export async function keepPage(pkg: Package): Promise<void> {
  if (pkg.page && pkg.host.page) await keepPageBytes(pkg.host.page, pkg.page);
}
