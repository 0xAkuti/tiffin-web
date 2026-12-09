// SPDX-License-Identifier: Apache-2.0
// The hashes apps ask a wallet to sign: a message (EIP-191, personal_sign) and typed data (EIP-712,
// eth_signTypedData_v4).

import { keccak_256 } from "@noble/hashes/sha3.js";
import { encodeList, parseType } from "./abi";
import { bytes, fromHex, utf8, type Bytes } from "./bytes";

/** A message's bytes: hex (0x…) as personal_sign sends it, or text. */
export const messageBytes = (m: string): Bytes => (/^0x([0-9a-fA-F]{2})*$/.test(m) ? fromHex(m.slice(2)) : utf8(m));

/** The hash personal_sign signs: "\x19Ethereum Signed Message:\n" ‖ length ‖ message. */
export const messageHash = (m: Uint8Array): Bytes => keccak_256(bytes(utf8(`\x19Ethereum Signed Message:\n${m.length}`), m)) as Bytes;

export interface TypedData {
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  domain: Record<string, unknown>;
  message: Record<string, unknown>;
}

const DOMAIN_FIELDS: [string, string][] = [
  ["name", "string"],
  ["version", "string"],
  ["chainId", "uint256"],
  ["verifyingContract", "address"],
  ["salt", "bytes32"],
];

const baseOf = (t: string) => t.replace(/(\[\d*\])+$/, "");

function encodeType(types: TypedData["types"], primary: string): string {
  const deps = new Set<string>();
  const walk = (t: string) => {
    if (deps.has(t) || !types[t]) return;
    deps.add(t);
    for (const f of types[t]) walk(baseOf(f.type));
  };
  walk(primary);
  deps.delete(primary);
  return [primary, ...[...deps].sort()].map((t) => `${t}(${types[t].map((f) => `${f.type} ${f.name}`).join(",")})`).join("");
}

const number = (v: unknown): bigint => {
  if (typeof v === "bigint") return v;
  if (typeof v === "number" && Number.isSafeInteger(v)) return BigInt(v);
  if (typeof v === "string" && /^-?(\d+|0x[0-9a-fA-F]+)$/.test(v.trim())) {
    const s = v.trim();
    return s.startsWith("-") ? -BigInt(s.slice(1)) : BigInt(s);
  }
  throw new Error(`not a number: ${String(v)}`);
};

const hexBytes = (v: unknown): Bytes => {
  if (typeof v !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(v)) throw new Error(`not hex bytes: ${String(v)}`);
  return fromHex(v.slice(2));
};

/** One field's 32 bytes in encodeData. */
function encodeValue(types: TypedData["types"], type: string, v: unknown): Bytes {
  if (types[type]) return hashStruct(types, type, v as Record<string, unknown>);
  const arr = /^(.*)\[(\d*)\]$/.exec(type);
  if (arr) {
    if (!Array.isArray(v)) throw new Error(`${type} takes a list`);
    return keccak_256(bytes(...v.map((x) => encodeValue(types, arr[1], x)))) as Bytes;
  }
  if (type === "string") return keccak_256(utf8(String(v))) as Bytes;
  if (type === "bytes") return keccak_256(hexBytes(v)) as Bytes;
  const t = parseType(type);
  const value = type === "address" ? v : type === "bool" ? v === true || v === "true" : type.startsWith("bytes") ? hexBytes(v) : number(v);
  return encodeList([t], [value]);
}

function hashStruct(types: TypedData["types"], primary: string, data: Record<string, unknown>): Bytes {
  const fields = types[primary];
  return keccak_256(
    bytes(keccak_256(utf8(encodeType(types, primary))), ...fields.map((f) => encodeValue(types, f.type, data[f.name]))),
  ) as Bytes;
}

/** The hash eth_signTypedData_v4 signs: keccak256(0x1901 ‖ domain separator ‖ hashStruct(message)). */
export function typedDataHash(d: TypedData): Bytes {
  const types = { ...d.types };
  types.EIP712Domain ??= DOMAIN_FIELDS.filter(([n]) => d.domain[n] !== undefined).map(([name, type]) => ({ name, type }));
  const domain = hashStruct(types, "EIP712Domain", d.domain);
  if (d.primaryType === "EIP712Domain") return keccak_256(bytes([0x19, 0x01], domain)) as Bytes;
  return keccak_256(bytes([0x19, 0x01], domain, hashStruct(types, d.primaryType, d.message))) as Bytes;
}
