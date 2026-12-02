// SPDX-License-Identifier: Apache-2.0
// This browser's owner key (tiffin docs/app-store.md): an Ed25519 key that signs app store
// changes once the browser is paired with the Dabao. Made by WebCrypto as non-extractable, so
// page scripts can use it to sign but nothing can read the private key out; kept in IndexedDB.

import type { Bytes } from "./bytes";

const DB = "tiffin";
const STORE = "keys";
const ID = "owner";

export interface OwnerKey {
  publicKey: Bytes;
  sign(message: Uint8Array): Promise<Bytes>;
}

export function ownerKeysSupported(): Promise<boolean> {
  return crypto.subtle
    .generateKey({ name: "Ed25519" }, false, ["sign", "verify"])
    .then(() => true)
    .catch(() => false);
}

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

async function wrap(pair: CryptoKeyPair): Promise<OwnerKey> {
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {
    publicKey,
    sign: async (m) => new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, m as Bytes)),
  };
}

/** This browser's key, or null if it has none yet. */
export async function ownerKey(): Promise<OwnerKey | null> {
  try {
    const pair = await tx<CryptoKeyPair | undefined>("readonly", (s) => s.get(ID));
    return pair ? wrap(pair) : null;
  } catch {
    return null;
  }
}

export async function createOwnerKey(): Promise<OwnerKey> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
  await tx("readwrite", (s) => s.put(pair, ID));
  return wrap(pair);
}

export async function deleteOwnerKey(): Promise<void> {
  await tx("readwrite", (s) => s.delete(ID));
}
