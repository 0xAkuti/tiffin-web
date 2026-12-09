// SPDX-License-Identifier: Apache-2.0
// Solidity's ABI: call data from a function's signature or its ABI entry, values from what a person types,
// and contracts' ABIs from Sourcify (the ethpq page's contract calls).

import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytes, fromHex, hex, utf8, type Bytes } from "./bytes";

export type AbiType =
  | { kind: "basic"; name: string }
  | { kind: "tuple"; items: AbiType[] }
  | { kind: "array"; of: AbiType; len: number | null };

/** An entry of a contract's ABI (JSON), as far as calls need it. */
export interface AbiParam {
  name?: string;
  type: string;
  components?: AbiParam[];
}
export interface AbiFunction {
  type: string;
  name?: string;
  inputs?: AbiParam[];
  stateMutability?: string;
}

const strip = (s: string) => s.replace(/^0x/i, "");

/** Splits at the commas outside parentheses. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  if (s.length) out.push(s.slice(start));
  return out;
}

const BASIC = /^(address|bool|string|bytes([1-9]|[12][0-9]|3[0-2])?|u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?)$/;

/** A type from its canonical form, such as "(address,uint256,bytes)[]". */
export function parseType(s: string): AbiType {
  s = s.trim();
  const dims = /(\[\d*\])+$/.exec(s);
  if (dims) {
    const inner = parseType(s.slice(0, dims.index + dims[0].lastIndexOf("[")));
    const last = dims[0].slice(dims[0].lastIndexOf("[") + 1, -1);
    return { kind: "array", of: inner, len: last === "" ? null : Number(last) };
  }
  if (s.startsWith("(") && s.endsWith(")")) return { kind: "tuple", items: splitTop(s.slice(1, -1)).map(parseType) };
  if (!BASIC.test(s)) throw new Error(`unknown type ${s}`);
  return { kind: "basic", name: s === "uint" ? "uint256" : s === "int" ? "int256" : s };
}

/** The canonical type of an ABI entry's parameter. */
export function canonical(p: AbiParam): string {
  if (p.type.startsWith("tuple")) return `(${(p.components ?? []).map(canonical).join(",")})${p.type.slice(5)}`;
  return p.type;
}

/** A function's signature, such as "transfer(address,uint256)". */
export const signature = (f: AbiFunction) => `${f.name}(${(f.inputs ?? []).map(canonical).join(",")})`;

const isDynamic = (t: AbiType): boolean =>
  t.kind === "basic"
    ? t.name === "bytes" || t.name === "string"
    : t.kind === "array"
      ? t.len === null || isDynamic(t.of)
      : t.items.some(isDynamic);

const headSize = (t: AbiType): number =>
  isDynamic(t) ? 32 : t.kind === "tuple" ? t.items.reduce((n, x) => n + headSize(x), 0) : t.kind === "array" ? t.len! * headSize(t.of) : 32;

function word(n: bigint): Bytes {
  if (n < 0n || n >= 1n << 256n) throw new Error("number out of range");
  return fromHex(n.toString(16).padStart(64, "0"));
}

const pad32 = (b: Uint8Array): Bytes => bytes(b, new Uint8Array((32 - (b.length % 32)) % 32));

function encodeBasic(name: string, v: unknown): Bytes {
  if (name === "address") {
    const a = typeof v === "string" ? fromHex(strip(v)) : (v as Uint8Array);
    if (a.length !== 20) throw new Error("not an address");
    return bytes(new Uint8Array(12), a);
  }
  if (name === "bool") return word(v ? 1n : 0n);
  if (name === "bytes" || name === "string") {
    const b = name === "string" ? utf8(v as string) : (v as Uint8Array);
    return bytes(word(BigInt(b.length)), pad32(b));
  }
  if (name.startsWith("bytes")) {
    const b = v as Uint8Array;
    if (b.length !== Number(name.slice(5))) throw new Error(`${name} takes ${name.slice(5)} bytes`);
    return pad32(b);
  }
  const signed = name.startsWith("int");
  const bits = BigInt(name.slice(signed ? 3 : 4) || 256);
  const n = v as bigint;
  const [lo, hi] = signed ? [-(1n << (bits - 1n)), (1n << (bits - 1n)) - 1n] : [0n, (1n << bits) - 1n];
  if (typeof n !== "bigint" || n < lo || n > hi) throw new Error(`out of range for ${name}`);
  return word(n < 0n ? (1n << 256n) + n : n);
}

function encodeOne(t: AbiType, v: unknown): Bytes {
  if (t.kind === "basic") return encodeBasic(t.name, v);
  if (!Array.isArray(v)) throw new Error("expected a list");
  if (t.kind === "tuple") {
    if (v.length !== t.items.length) throw new Error(`expected ${t.items.length} values`);
    return encodeList(t.items, v);
  }
  if (t.len !== null && v.length !== t.len) throw new Error(`expected ${t.len} values`);
  const items = encodeList(
    v.map(() => t.of),
    v,
  );
  return t.len === null ? bytes(word(BigInt(v.length)), items) : items;
}

/** The ABI encoding of `values` as `types`, one after the other (a tuple's). */
export function encodeList(types: AbiType[], values: unknown[]): Bytes {
  const heads: Bytes[] = [];
  const tails: Bytes[] = [];
  let tail = types.reduce((n, t) => n + headSize(t), 0);
  types.forEach((t, i) => {
    const e = encodeOne(t, values[i]);
    if (isDynamic(t)) {
      heads.push(word(BigInt(tail)));
      tails.push(e);
      tail += e.length;
    } else heads.push(e);
  });
  return bytes(...heads, ...tails);
}

/** Call data of the function `sig` ("name(type,…)") with these arguments. */
export function calldata(sig: string, values: unknown[]): Bytes {
  const open = sig.indexOf("(");
  const types = splitTop(sig.slice(open + 1, -1)).map(parseType);
  if (types.length !== values.length) throw new Error(`${sig.slice(0, open)} takes ${types.length} arguments`);
  return bytes(keccak_256(utf8(sig)).subarray(0, 4), encodeList(types, values));
}

// --- values from what a person types ---

/** A value of type `t` from text: numbers in decimal or 0x hex, hex for bytes, JSON for lists and tuples. */
export function parseValue(t: AbiType, text: string): unknown {
  if (t.kind === "basic" && t.name === "string") return text;
  const s = text.trim();
  if (t.kind !== "basic") {
    let v: unknown;
    try {
      v = JSON.parse(s);
    } catch {
      throw new Error('Enter a list in JSON, such as ["0x…", 5]');
    }
    return fromJson(t, v);
  }
  return fromJson(t, s);
}

function fromJson(t: AbiType, v: unknown): unknown {
  if (t.kind !== "basic") {
    if (!Array.isArray(v)) throw new Error("Expected a list");
    return t.kind === "tuple" ? v.map((x, i) => fromJson(t.items[i] ?? t.items[0], x)) : v.map((x) => fromJson(t.of, x));
  }
  const n = t.name;
  const s = typeof v === "string" ? v.trim() : v;
  if (n === "address") {
    if (typeof s !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(s)) throw new Error("Enter an address: 0x and 40 hex digits");
    return s;
  }
  if (n === "bool") {
    if (s === true || s === "true") return true;
    if (s === false || s === "false") return false;
    throw new Error("Enter true or false");
  }
  if (n === "string") return String(v);
  if (n.startsWith("bytes")) {
    if (typeof s !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(s)) throw new Error("Enter bytes in hex, 0x…");
    return fromHex(strip(s));
  }
  if (typeof s === "number" && Number.isSafeInteger(s)) return BigInt(s);
  if (typeof s !== "string" || !/^-?(\d+|0x[0-9a-fA-F]+)$/.test(s)) throw new Error("Enter a whole number");
  return s.startsWith("-") ? -BigInt(s.slice(1)) : BigInt(s);
}

// --- Sourcify ---

export interface Verified {
  /** the contract's name (the implementation's, for a proxy) */
  name: string;
  /** functions that change state, the implementation's first for a proxy */
  functions: AbiFunction[];
}

const SOURCIFY = "https://sourcify.dev/server/v2/contract";

async function sourcify(chainId: number, address: string): Promise<{ abi?: AbiFunction[]; compilation?: { name?: string }; proxyResolution?: { isProxy?: boolean; implementations?: { address: string }[] } } | null> {
  const r = await fetch(`${SOURCIFY}/${chainId}/${address}?fields=abi,compilation.name,proxyResolution`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Sourcify answered ${r.status}`);
  return r.json();
}

/** The functions of a contract verified on Sourcify (sourcify.dev), following a proxy; null if it isn't. */
export async function lookUp(chainId: number, address: string): Promise<Verified | null> {
  const c = await sourcify(chainId, address);
  if (!c) return null;
  const writes = (abi: AbiFunction[] = []) => abi.filter((f) => f.type === "function" && f.stateMutability !== "view" && f.stateMutability !== "pure");
  let name = c.compilation?.name ?? "Contract";
  let functions = writes(c.abi);
  const impl = c.proxyResolution?.isProxy ? c.proxyResolution.implementations?.[0] : undefined;
  if (impl) {
    const i = await sourcify(chainId, impl.address).catch(() => null);
    if (i) {
      name = i.compilation?.name ?? name;
      const own = writes(i.abi);
      const seen = new Set(own.map(signature));
      functions = [...own, ...functions.filter((f) => !seen.has(signature(f)))];
    }
  }
  return { name, functions };
}

export const selectorOf = (sig: string) => "0x" + hex(keccak_256(utf8(sig)).subarray(0, 4));
