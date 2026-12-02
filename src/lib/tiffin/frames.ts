// SPDX-License-Identifier: Apache-2.0
// USB router frames (tiffin docs/usb-router.md), as tiffinlib.py encodes them:
//
//   "BF" | version 1 | kind | seq u32le | target len | 0 | payload len u16le | target | payload | crc32
//
// The frames interface carries them in 64-byte HID reports: byte 0 is the number of valid bytes
// (1-63), then the data, zero padded.

import { bytes, getU16, getU32, u16, u32, utf8, type Bytes } from "./bytes";

export const FRAME_REQUEST = 1;
export const FRAME_OK = 2;
export const FRAME_ERR = 3;
export const ROUTER = "-";
export const MAX_PAYLOAD = 2048;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function frameEncode(kind: number, seq: number, target: string, payload: Uint8Array): Bytes {
  // requests name their target; replies carry none
  if (!/^[\x21-\x7e]{0,255}$/.test(target) || (kind === FRAME_REQUEST && !target))
    throw new Error(`bad frame target ${JSON.stringify(target)}`);
  if (payload.length > MAX_PAYLOAD) throw new Error("the request is larger than a frame");
  const t = utf8(target);
  const body = bytes([0x42, 0x46, 1, kind], u32(seq), [t.length, 0], u16(payload.length), t, payload);
  return bytes(body, u32(crc32(body)));
}

export interface Frame {
  kind: number;
  seq: number;
  payload: Bytes;
}

/** The reply frame for `seq` in `buf`, and how many bytes of `buf` are used up. Skips noise,
 * stale and corrupt frames (the decoder resynchronises at the next magic). */
export function frameFind(buf: Uint8Array, seq: number): { frame: Frame | null; used: number } {
  let i = 0;
  for (;;) {
    i = indexOfMagic(buf, i);
    if (i < 0) return { frame: null, used: Math.max(0, buf.length - 1) };
    if (buf.length - i < 12) return { frame: null, used: i };
    const tlen = buf[i + 8];
    const plen = getU16(buf, i + 10);
    const n = 12 + tlen + plen + 4;
    if (buf.length - i < n) return { frame: null, used: i };
    const f = buf.subarray(i, i + n);
    const ok = crc32(f.subarray(0, n - 4)) === getU32(f, n - 4);
    if (ok && f[2] === 1 && (f[3] === FRAME_OK || f[3] === FRAME_ERR) && getU32(f, 4) === seq) {
      return { frame: { kind: f[3], seq, payload: f.slice(12 + tlen, n - 4) }, used: i + n };
    }
    i += ok ? n : 2;
  }
}

function indexOfMagic(b: Uint8Array, from: number): number {
  for (let i = from; i + 1 < b.length; i++) if (b[i] === 0x42 && b[i + 1] === 0x46) return i;
  return -1;
}

/** A frame cut into 64-byte reports. */
export function toReports(frame: Uint8Array): Bytes[] {
  const out: Bytes[] = [];
  for (let i = 0; i < frame.length; i += 63) {
    const c = frame.subarray(i, i + 63);
    const r = new Uint8Array(64);
    r[0] = c.length;
    r.set(c, 1);
    out.push(r);
  }
  return out;
}

/** The data bytes of one 64-byte report (empty for a bad length byte). */
export function reportData(report: Uint8Array): Uint8Array {
  const n = report[0];
  return n >= 1 && n <= 63 && report.length >= 1 + n ? report.subarray(1, 1 + n) : new Uint8Array(0);
}
