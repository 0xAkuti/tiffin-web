// SPDX-License-Identifier: Apache-2.0
// ssh.ts: the SSH app's keys as authorized_keys lines, against a stand-in for the app.
import { base64 } from "@scure/base";
import { describe, expect, it } from "vitest";
import { bytes, utf8, type Bytes } from "../src/lib/tiffin/bytes";
import { fingerprint, keyLine, PQ, PQ_PK_LEN, sshKeys } from "../src/lib/tiffin/ssh";

const ed = Uint8Array.from({ length: 32 }, (_, i) => i);
const pq = Uint8Array.from({ length: PQ_PK_LEN }, (_, i) => (i * 7) & 0xff);
const identity = new Uint8Array(32).fill(0xaa);

/** The SSH app: op 1 always, op 3 only from 1.3 on. */
const app =
  (withPq: boolean) =>
  async (p: Uint8Array): Promise<Bytes> => {
    if (p[0] === 1) return bytes([0], ed, identity);
    if (p[0] === 3 && withPq) return bytes([0], pq, identity);
    return Uint8Array.of(1);
  };

/** string type, string key out of an authorized_keys line. */
function parse(line: string): [string, Uint8Array] {
  const [type, b64, comment] = line.split(" ");
  expect(comment).toBe("dabao");
  const b = base64.decode(b64);
  const v = new DataView(b.buffer, b.byteOffset);
  const n = v.getUint32(0);
  expect(new TextDecoder().decode(b.slice(4, 4 + n))).toBe(type);
  const m = v.getUint32(4 + n);
  expect(b.length).toBe(8 + n + m);
  return [type, b.slice(8 + n)];
}

describe("ssh keys", () => {
  it("matches ssh-keygen -lf for the public key regardless of comment", () => {
    expect(fingerprint(keyLine("ssh-ed25519", ed, "other name"))).toBe("SHA256:ZkAslGjFiUHdGf/WUL8rQvkib4PTvQatUV0OUQSncCA");
  });

  it("formats an ssh-ed25519 line as OpenSSH does", () => {
    // ssh-keygen's line for the key 00 01 … 1f
    expect(keyLine("ssh-ed25519", ed)).toBe("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4f dabao");
  });

  it("reads both keys from a 1.3 app", async () => {
    const k = await sshKeys(app(true));
    expect(parse(k.ed25519)).toEqual(["ssh-ed25519", ed]);
    expect(k.pq).not.toBeNull();
    expect(parse(k.pq!)).toEqual([PQ, pq]);
    expect(k.pq!.startsWith(`${PQ} ${base64.encode(bytes([0, 0, 0, 19], utf8(PQ), [0, 0, 5, 0x40]))}`)).toBe(true);
  });

  it("has no post-quantum key on an older app", async () => {
    expect((await sshKeys(app(false))).pq).toBeNull();
  });

  it("asks to set up the Dabao when the app can't answer", async () => {
    await expect(sshKeys(async () => Uint8Array.of(3))).rejects.toThrow("Set up your Dabao first.");
  });
});
