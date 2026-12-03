// SPDX-License-Identifier: Apache-2.0
// Read-only checks against a real Dabao through tiffin's board bridge (TIFFIN_LIVE=1): what it
// runs and keeps, the computer sides it keeps, age recipients, the SSH key, an app's list. No
// touches, nothing changed on the device.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bytes, fromHex } from "../src/lib/tiffin/bytes";
import { frameFind, type Frame } from "../src/lib/tiffin/frames";
import { Transport, type Link, type OutFrame } from "../src/lib/tiffin/transport";
import { Tiffin } from "../src/lib/tiffin/core";
import { resetPrefs } from "../src/lib/tiffin/prefs";
import { AgeApp } from "../src/lib/tiffin/age";
import { APPS, memoryKeys, TIFFIN } from "./fake";
import { Package } from "../src/lib/tiffin/package";

class BoardLink implements Link {
  readonly label = "board bridge";
  async exchange(frames: OutFrame[]): Promise<Frame[]> {
    const out = execFileSync(join(TIFFIN, "tools/board"), [frames.length === 1 ? "frame" : "frames"], {
      input: bytes(...frames.map((f) => f.bytes)),
      timeout: 120_000,
    }).toString();
    const lines = out.split("\n").filter((l) => l.startsWith("FRAME "));
    return lines.map((l, i) => {
      const f = frameFind(fromHex(l.slice(6).trim()), frames[i].seq).frame;
      if (!f) throw new Error("corrupt reply");
      return f;
    });
  }
  async close() {}
}

describe.skipIf(!process.env.TIFFIN_LIVE)("a real Dabao (read only)", () => {
  const t = new Transport(new BoardLink());
  const tf = new Tiffin(() => t, async () => false, memoryKeys());

  it("shows what it runs, and learns each installed app's computer side from it", async () => {
    resetPrefs();
    const s = await tf.snapshot();
    console.log(
      s.apps.map((a) => `${a.title} ${a.version} ${a.place} ${a.status} host:${a.host ? "yes" : "no"}`).join("\n"),
      `\nfirmware: ${s.firmware.map((a) => a.title).join(", ")}; room ${s.ramRoom}; keys ${s.origin}; computers ${s.computers.length}`,
    );
    expect(s.firmware.length).toBeGreaterThan(0);
    for (const a of s.apps.filter((x) => x.place === "kept")) expect(a.host, a.appId).not.toBeNull();
  }, 300_000);

  it("says what uses its memory and storage, and names paired computers", async () => {
    const s = await tf.snapshot();
    const u = await tf.usage(s);
    console.log(u.rows.map((r) => `${r.title}: ram ${r.ram} code ${r.stored} data ${r.data}`).join("\n"), "\nsystem", u.system, u.ram, u.store, u.data);
    expect(u.ram?.[0]).toBe(2048 * 1024);
    expect(u.system).toBeGreaterThan(0);
    let compared = 0;
    for (const a of s.apps.filter((x) => x.place === "kept")) {
      const row = u.rows.find((r) => r.key === a.key)!;
      expect(row.stored, a.title).toBeGreaterThan(0);
      // the install sheet's numbers are the Dabao's: its RAM limit and the store bytes it takes
      const file = readdirSync(APPS).find((f) => f.endsWith(".tfn") && f.includes(`-${a.version}.`) && new Package(readFileSync(join(APPS, f)), f).appId === a.appId);
      if (!file) continue;
      const fp = new Package(readFileSync(join(APPS, file)), file).footprint()!;
      expect([fp.keptRam, fp.stored], a.title).toEqual([a.ramLimit, row.stored]);
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
    expect(Object.keys(s.computerNames).length).toBe(s.computers.length);
  }, 300_000);

  it("gives the age app's recipients", async () => {
    const r = await new AgeApp(t).recipients();
    console.log(r.x25519, r.pq?.slice(0, 40));
    expect(r.x25519).toMatch(/^age1[0-9a-z]{58}$/);
    expect(r.pq).toMatch(/^age1pq1/);
  }, 120_000);

  it("gives the SSH key and the Authenticator's accounts without a touch", async () => {
    const k = await t.request("io.github.0xakuti.tiffin.ssh", Uint8Array.of(1));
    expect([k.length, k[0]]).toEqual([65, 0]);
    const s = await tf.snapshot();
    const totp = s.apps.find((a) => a.appId === "io.github.0xakuti.tiffin.totp" && a.host);
    if (totp) {
      const r = await tf.runCommand(totp.appId, totp.host!, totp.key, "list", {});
      console.log("totp accounts:", r.records?.map((x) => x.name));
      expect(Array.isArray(r.records)).toBe(true);
    }
  }, 300_000);
});
