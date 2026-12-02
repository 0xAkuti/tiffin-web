// SPDX-License-Identifier: Apache-2.0
// age with the Dabao (tiffin docs/age.md). Encrypting needs only the app's recipients, which are
// ordinary age1... (X25519) and age1pq1... (ML-KEM-768 + X25519) recipients. Decrypting hands each
// X25519 or mlkem768x25519 stanza to the age app, which opens it after a touch and returns only
// the 16-byte file key; the file itself is decrypted here, by typage.

import { base64nopad, bech32 } from "@scure/base";
import type { Identity, Stanza } from "age-encryption";
import { bytes, hex, type Bytes } from "./bytes";
import { TOUCH_TIMEOUT, type Transport } from "./transport";

export const AGE_APP_ID = "io.github.0xakuti.tiffin.age";
const OP_RECIPIENT = 1,
  OP_UNWRAP = 2,
  OP_PQ_RECIPIENT = 3,
  OP_PQ_UNWRAP = 4;
const PQ_PK_LEN = 1216,
  PQ_ENC_LEN = 1120;
const ST_OK = 0,
  ST_NOT_MINE = 1;
const ST_NAMES: Record<number, string> = {
  3: "the age app has no key (is the Dabao set up?)",
  4: "the Dabao couldn't read this file's key",
  5: "Nobody touched the Dabao",
  6: "Refused on the Dabao",
};

export class AgeError extends Error {}

/** How a file key was approved: a tap, a hold that opened a touch window, the open window. */
export type Approval = { how: "touch" | "opened" | "window"; left: number };

export const x25519Recipient = (pk: Uint8Array): string => bech32.encodeFromBytes("age", pk);
// age's post-quantum recipients are longer than bech32's usual 90-character limit
export const pqRecipient = (pk: Uint8Array): string => bech32.encode("age1pq", bech32.toWords(pk), false);

/** age-plugin-tiffin's identity (for `age -d -i` with the tiffin CLI): the X25519 key and the
 * age app's identity. */
export const pluginIdentity = (pk: Uint8Array, appIdentity: Uint8Array): string =>
  bech32.encode("age-plugin-tiffin-", bech32.toWords(bytes(pk, appIdentity)), false).toUpperCase();

export interface Recipients {
  x25519: string;
  pq: string | null;
  /** the age app's identity (hex): the frames below go to exactly this app */
  appIdentity: string;
  plugin: string;
}

export class AgeApp {
  constructor(
    private t: Transport,
    readonly target = AGE_APP_ID,
  ) {}

  /** Pins requests to the app with this identity (hex prefix of 8-32 bytes). */
  pinned(identityHex: string): AgeApp {
    return new AgeApp(this.t, `${AGE_APP_ID}@${identityHex}`);
  }

  async recipients(): Promise<Recipients> {
    const r = await this.t.request(this.target, Uint8Array.of(OP_RECIPIENT));
    if (r.length !== 65 || r[0] !== ST_OK) throw new AgeError(status(r));
    const pk = r.slice(1, 33);
    const appIdentity = r.slice(33);
    let pq: string | null = null;
    const q = await this.t.request(`${AGE_APP_ID}@${hex(appIdentity)}`, Uint8Array.of(OP_PQ_RECIPIENT));
    if (q.length === 1 + PQ_PK_LEN + 32 && q[0] === ST_OK) pq = pqRecipient(q.slice(1, 1 + PQ_PK_LEN));
    return { x25519: x25519Recipient(pk), pq, appIdentity: hex(appIdentity), plugin: pluginIdentity(pk, appIdentity) };
  }

  /** The file key of a stanza for this Dabao (after a touch), or null if it is someone else's. */
  async unwrap(stanza: Stanza): Promise<{ key: Bytes; approval: Approval } | null> {
    const [type, arg] = stanza.args;
    let payload: Bytes;
    if (type === "X25519" && stanza.args.length === 2 && stanza.body.length === 32) {
      const share = decode(arg, 32);
      if (!share) return null;
      payload = bytes([OP_UNWRAP], share, stanza.body);
    } else if (type === "mlkem768x25519" && stanza.args.length === 2 && stanza.body.length === 32) {
      const enc = decode(arg, PQ_ENC_LEN);
      if (!enc) return null;
      payload = bytes([OP_PQ_UNWRAP], enc, stanza.body);
    } else {
      return null;
    }
    const r = await this.t.request(this.target, payload, TOUCH_TIMEOUT);
    if (r.length === 17 && r[0] === ST_OK) return { key: r.slice(1), approval: { how: "touch", left: 0 } };
    if (r.length === 20 && r[0] === ST_OK) {
      const how = (["touch", "opened", "window"] as const)[r[17]] ?? "touch";
      return { key: r.slice(1, 17), approval: { how, left: r[18] | (r[19] << 8) } };
    }
    if (r.length === 1 && r[0] === ST_NOT_MINE) return null;
    throw new AgeError(status(r));
  }

  /** A typage identity that asks this Dabao. `beforeAsk` runs before each request that may
   * wait for a touch; `approved` gets how the file key was approved. */
  identity(beforeAsk: () => void, approved?: (a: Approval) => void): Identity {
    return {
      unwrapFileKey: async (stanzas: Stanza[]) => {
        for (const s of stanzas) {
          if (s.args[0] !== "X25519" && s.args[0] !== "mlkem768x25519") continue;
          beforeAsk();
          const got = await this.unwrap(s);
          if (got) {
            approved?.(got.approval);
            return got.key;
          }
        }
        return null;
      },
    };
  }
}

function status(r: Uint8Array): string {
  if (!r.length) return "No answer from the age app";
  if (r[0] === 4 && r.length === 1) return ST_NAMES[4];
  return ST_NAMES[r[0]] ?? `The age app said no (status ${r[0]})`;
}

/** Exactly `n` bytes from unpadded base64 written the way age writes it, else null. */
function decode(s: string, n: number): Bytes | null {
  try {
    const b = base64nopad.decode(s) as Bytes;
    return b.length === n && base64nopad.encode(b) === s ? b : null;
  } catch {
    return null;
  }
}
