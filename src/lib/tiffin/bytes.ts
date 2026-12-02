// SPDX-License-Identifier: Apache-2.0
// Byte helpers shared by the protocol code.

export type Bytes = Uint8Array<ArrayBuffer>;

export function bytes(...parts: (Uint8Array | number[])[]): Bytes {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export const u8 = (v: number): Bytes => Uint8Array.of(v & 0xff);

export function u16(v: number): Bytes {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, v, true);
  return b;
}

export function u32(v: number): Bytes {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v >>> 0, true);
  return b;
}

export function getU16(b: Uint8Array, at: number): number {
  return b[at] | (b[at + 1] << 8);
}

export function getU32(b: Uint8Array, at: number): number {
  return (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;
}

export const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");
const ascii = new TextDecoder("latin1");

export const utf8 = (s: string): Bytes => enc.encode(s) as Bytes;
export const fromUtf8 = (b: Uint8Array): string => dec.decode(b);
export const fromAscii = (b: Uint8Array): string => ascii.decode(b);

export function hex(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}

export function fromHex(s: string): Bytes {
  if (s.length % 2 || /[^0-9a-fA-F]/.test(s)) throw new Error("not valid hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export function randomU32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
