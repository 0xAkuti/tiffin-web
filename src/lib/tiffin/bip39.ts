// SPDX-License-Identifier: Apache-2.0
// BIP39 words <-> entropy (English list), for device setup (tiffin docs/recovery.md;
// tools/tiffin_cli/bip39.py). Only the entropy encoding: the device turns the entropy into its
// master with HKDF and keeps nothing else.

import { sha256 } from "@noble/hashes/sha2.js";
import { wordlist } from "@scure/bip39/wordlists/english.js";

export class Bip39Error extends Error {}

export const WORDS = wordlist;

export function toWords(entropy: Uint8Array): string[] {
  const n = entropy.length;
  if (n < 16 || n > 32 || n % 4) throw new Bip39Error("entropy must be 16, 20, 24, 28 or 32 bytes");
  const cs = (n * 8) / 32;
  const bits = [...entropy].map((b) => b.toString(2).padStart(8, "0")).join("") +
    sha256(entropy)[0].toString(2).padStart(8, "0").slice(0, cs);
  const out: string[] = [];
  for (let i = 0; i < bits.length; i += 11) out.push(wordlist[parseInt(bits.slice(i, i + 11), 2)]);
  return out;
}

/** Words of a phrase as typed: NFKD, lower case, any whitespace. */
export const normalize = (phrase: string): string[] =>
  phrase.normalize("NFKD").toLowerCase().split(/\s+/).filter(Boolean);

const index = new Map(wordlist.map((w, i) => [w, i]));
// the first four letters name a word in the English list (as on metal backups)
const prefix = new Map(wordlist.map((w, i) => [w.slice(0, 4), i]));

/** The list word a typed word names (a whole word or its first four letters), or null. */
export function wordOf(w: string): string | null {
  const i = index.get(w) ?? (w.length === 4 ? prefix.get(w) : undefined);
  return i === undefined ? null : wordlist[i];
}

export function toEntropy(words: string[]): Uint8Array {
  if (![12, 15, 18, 21, 24].includes(words.length))
    throw new Bip39Error(`${words.length} words: a recovery phrase has 12, 15, 18, 21 or 24`);
  let bits = "";
  words.forEach((w, k) => {
    const i = index.get(w) ?? (w.length === 4 ? prefix.get(w) : undefined);
    if (i === undefined) throw new Bip39Error(`Word ${k + 1} (“${w}”) isn't in the BIP39 English list`);
    bits += i.toString(2).padStart(11, "0");
  });
  const cs = bits.length / 33;
  const body = bits.slice(0, bits.length - cs);
  const entropy = new Uint8Array(body.length / 8);
  for (let i = 0; i < entropy.length; i++) entropy[i] = parseInt(body.slice(8 * i, 8 * i + 8), 2);
  const want = sha256(entropy)[0].toString(2).padStart(8, "0").slice(0, cs);
  if (bits.slice(bits.length - cs) !== want)
    throw new Bip39Error("The checksum doesn't match: a word is wrong or out of order");
  return entropy;
}
