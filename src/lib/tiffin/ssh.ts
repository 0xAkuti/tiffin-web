// SPDX-License-Identifier: Apache-2.0
// ssh.ts: the SSH app's public keys as authorized_keys lines (Tiffin docs/ssh.md). Op 1 gives the
// ssh-ed25519 key; op 3 (app 1.3 and later) the post-quantum ssh-mldsa44-ed25519 key, ML-DSA-44
// (1312) || Ed25519 (32). Both replies end with the app's identity (32).
import { sha256 } from "@noble/hashes/sha2.js";
import { base64 } from "@scure/base";
import { bytes, u32, utf8, type Bytes } from "./bytes";

export const ED25519 = "ssh-ed25519";
export const PQ = "ssh-mldsa44-ed25519";
export const PQ_PK_LEN = 1344;

const OP_KEY = 1;
const OP_PQ_KEY = 3;
const ST_OK = 0;

const sshString = (b: Uint8Array) => bytes(u32(b.length).reverse(), b);

/** An authorized_keys line: type, base64 of string type || string key, comment. */
export const keyLine = (type: string, pk: Uint8Array, comment = "dabao"): string =>
  `${type} ${base64.encode(bytes(sshString(utf8(type)), sshString(pk)))} ${comment}`;

export interface SshKeys {
  ed25519: string;
  /** Null when the app is older than 1.3. */
  pq: string | null;
}

export class SshError extends Error {}

/** Asks the SSH app for its keys; `request` sends one frame to it. */
export async function sshKeys(request: (payload: Uint8Array) => Promise<Bytes>): Promise<SshKeys> {
  const r = await request(Uint8Array.of(OP_KEY));
  if (r.length !== 65 || r[0] !== ST_OK) throw new SshError("Set up your Dabao first.");
  const q = await request(Uint8Array.of(OP_PQ_KEY));
  const pq = q.length === 1 + PQ_PK_LEN + 32 && q[0] === ST_OK ? keyLine(PQ, q.slice(1, 1 + PQ_PK_LEN)) : null;
  return { ed25519: keyLine(ED25519, r.slice(1, 33)), pq };
}

// OpenSSH fingerprints cover the binary SSH blob, excluding the label and comment.
export function fingerprint(line: string): string {
  const blob = base64.decode(line.split(" ")[1]);
  return "SHA256:" + base64.encode(sha256(blob)).replace(/=+$/, "");
}
