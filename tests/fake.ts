// SPDX-License-Identifier: Apache-2.0
// Test links: the tiffin CLI's own fake Dabao (tiffin/tests/cli/fake_tiffin.py), which stands in
// for the bridge's `frames` verb, and its fake age app (tiffin/tests/age/fake_device.py).

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { bytes, fromHex, hex } from "../src/lib/tiffin/bytes";
import { frameFind, type Frame } from "../src/lib/tiffin/frames";
import { Transport, type Link, type OutFrame } from "../src/lib/tiffin/transport";
import type { OwnerKey } from "../src/lib/tiffin/owner";
import type { KeyStore } from "../src/lib/tiffin/core";

export const TIFFIN = resolve(__dirname, "../../tiffin");
export const APPS = resolve(__dirname, "../../tiffin-apps/target/tiffin");
const PYTHON = "/usr/bin/python3";
/** the tiffin repo (its fake Dabao) and built tiffin-apps packages, next to this one */
export const HAVE_TIFFIN = existsSync(join(TIFFIN, "tests/cli/fake_tiffin.py"));
export const HAVE_APPS = existsSync(join(APPS, "tiffin-hello-2.1.1.tfn"));

export class ScriptLink implements Link {
  readonly label = "fake Dabao";
  constructor(
    private script: string,
    private env: Record<string, string>,
    private verb = "frames",
  ) {}

  async exchange(frames: OutFrame[]): Promise<Frame[]> {
    const out = execFileSync(PYTHON, [this.script, this.verb], {
      input: bytes(...frames.map((f) => f.bytes)),
      env: { ...process.env, ...this.env },
    }).toString();
    const lines = out.split("\n").filter((l) => l.startsWith("FRAME "));
    if (lines.length !== frames.length) throw new Error(`fake: ${lines.length} of ${frames.length} replies: ${out}`);
    return lines.map((l, i) => {
      const f = frameFind(fromHex(l.slice(6).trim()), frames[i].seq).frame;
      if (!f) throw new Error("corrupt reply from the fake");
      return f;
    });
  }

  async close() {}
}

export function fakeDabao(): { t: Transport; state: string } {
  const dir = mkdtempSync(join(tmpdir(), "tiffin-web-"));
  const state = join(dir, "state.json");
  return { t: new Transport(new ScriptLink(join(TIFFIN, "tests/cli/fake_tiffin.py"), { FAKE_STATE: state })), state };
}

export function fakeAge(env: Record<string, string> = {}): Transport {
  return new Transport(new ScriptLink(join(TIFFIN, "tests/age/fake_device.py"), env, "frame"));
}

/** An owner key in memory (Node's WebCrypto has Ed25519). */
export function memoryKeys(): KeyStore & { key: OwnerKey | null } {
  const ks = {
    key: null as OwnerKey | null,
    get: async () => ks.key,
    create: async () => {
      const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
      const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
      ks.key = {
        publicKey,
        sign: async (m) => new Uint8Array(await crypto.subtle.sign("Ed25519", pair.privateKey, m as Uint8Array<ArrayBuffer>)),
      };
      return ks.key;
    },
  };
  return ks;
}

export { hex };
