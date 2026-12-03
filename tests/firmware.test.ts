// SPDX-License-Identifier: Apache-2.0
// Installing firmware: the boot1 client against a stand-in for the Dabao's bootloader, and the
// firmware list (the same checks as the CLI's boot1.py and firmware list).
import { describe, expect, it } from "vitest";
import { Boot1, defaultStart, FirmwareError, parseAudit, uf2Blocks, type LineLink } from "../src/lib/tiffin/boot1";
import { latest, isNewer, parseFirmwareIndex } from "../src/lib/tiffin/firmware";

function uf2(blocks = 3, family = 0xa7d76373, addr = 0x6006_0000): Uint8Array {
  const out = new Uint8Array(512 * blocks);
  const v = new DataView(out.buffer);
  for (let i = 0; i < blocks; i++) {
    const o = 512 * i;
    [0x0a324655, 0x9e5d5157, 0x2000, addr + 256 * i, 256, i, blocks, family].forEach((w, k) => v.setUint32(o + 4 * k, w, true));
    out.fill(i, o + 32, o + 32 + 256);
    v.setUint32(o + 508, 0x0ab16f30, true);
  }
  return out;
}

/** boot1's console: `uf2 <base64>` -> `Wrote n to 0xaddr`, bootwait, boot; `drop`: blocks whose
 * first answer gets lost */
class FakeBoot1 implements LineLink {
  inbox = "";
  out = "";
  written = new Map<number, number>();
  wait = true;
  booted = false;
  /** what `audit` prints */
  auditText = "";
  /** every command line it got */
  lines: string[] = [];
  constructor(
    private drop = new Set<number>(),
    /** blocks it never answers */
    private never = new Set<number>(),
  ) {}
  async write(text: string) {
    this.inbox += text;
    let i;
    while ((i = this.inbox.indexOf("\r")) >= 0) {
      const line = this.inbox.slice(0, i);
      this.inbox = this.inbox.slice(i + 1);
      this.lines.push(line);
      if (line.startsWith("uf2 ")) {
        const b = Uint8Array.from(atob(line.slice(4)), (c) => c.charCodeAt(0));
        const v = new DataView(b.buffer);
        const [addr, size, n] = [v.getUint32(12, true), v.getUint32(16, true), v.getUint32(20, true)];
        if (this.drop.delete(n) || this.never.has(n)) continue;
        this.written.set(addr, b[32]);
        this.out += `Wrote ${size} to 0x${addr.toString(16).padStart(8, "0")}\n`;
      } else if (line === "bootwait enable" || line === "bootwait disable") this.wait = line.endsWith("enable");
      else if (line === "bootwait check") this.out += `bootwait is ${this.wait ? "Enable" : "Disable"}\n`;
      else if (line === "boot") this.booted = true;
      else if (line === "audit") this.out += this.auditText;
    }
  }
  async read() {
    const got = this.out;
    this.out = "";
    return got;
  }
  async close() {}
}

/** boot1's audit, trimmed to the lines around the ones read (a factory Dabao, then after Tiffin) */
const audit = (dev: boolean, next = dev ? "Next stage: arb 0|0, key 3/3 (dev ), pq \"No PQ sig\" -> 0" : "Next stage: arb 0|0, key 2/2 (beta), pq \"No PQ sig\" -> 0") =>
  [
    "Board type reads as: Dabao",
    "Semver is: v0.10.0-61-g5397e1b48",
    "Boot1: arb 0, key 2/2 (beta), pq \"No PQ sig\" -> 0",
    next,
    `Erase proof: ${dev ? "erased" : "not erased"}`,
    ...(dev ? ["== IN DEVELOPER MODE =="] : []),
    "In-system keys have been generated",
    "CM7 & debug confirmed fused off",
    "",
  ].join("\n");

describe("boot1's audit", () => {
  it("tells a factory Dabao from one in developer mode, and what it runs", () => {
    expect(parseAudit(audit(false))).toEqual({ developerMode: false, firmware: "factory", version: "v0.10.0-61-g5397e1b48" });
    expect(parseAudit(audit(true))).toEqual({ developerMode: true, firmware: "developer", version: "v0.10.0-61-g5397e1b48" });
    expect(parseAudit(audit(true, "Next stage did not validate: InvalidSignature"))?.firmware).toBe("none");
  });

  it("says nothing when the answer is cut short", () => {
    expect(parseAudit(audit(true).split("== IN")[0])).toBeNull();
    expect(parseAudit("")).toBeNull();
  });

  it("keeps how a Dabao in developer mode starts; a factory one starts straight away", async () => {
    const fake = new FakeBoot1();
    const b = new Boot1(fake);
    fake.wait = true;
    expect(await defaultStart(b, parseAudit(audit(true)))).toBe(false);
    fake.wait = false;
    expect(await defaultStart(b, parseAudit(audit(true)))).toBe(true);
    expect(await defaultStart(b, parseAudit(audit(false)))).toBe(true);
    expect(await defaultStart(b, null)).toBe(true);
    expect(fake.lines.some((l) => /bootwait (enable|disable)/.test(l))).toBe(false);
  });

  it("leaves the setting alone when the bootloader doesn't say", async () => {
    const silent: LineLink = { write: async () => undefined, read: async () => "", close: async () => undefined };
    expect(await defaultStart(new Boot1(silent), parseAudit(audit(true)))).toBeNull();
  });

  it("asks the bootloader", async () => {
    const fake = new FakeBoot1();
    fake.auditText = audit(true);
    const b = new Boot1(fake);
    await b.start();
    expect((await b.audit())?.developerMode).toBe(true);
  });
});

describe("boot1", () => {
  it("installs every block (again when an answer is lost), chooses how it starts, boots", async () => {
    const fake = new FakeBoot1(new Set([1]));
    const b = new Boot1(fake);
    await b.start();
    const seen: number[] = [];
    await b.flash(uf2Blocks(uf2(20)), (d) => seen.push(d));
    expect(fake.written.size).toBe(20);
    expect(fake.written.get(0x6006_0000 + 256)).toBe(1);
    expect(seen.at(-1)).toBe(20);
    expect(await b.bootWait(false)).toBe(false);
    await b.boot();
    expect(fake.booted).toBe(true);
  });

  it("stops before booting if a block never takes", async () => {
    const fake = new FakeBoot1(new Set(), new Set([1]));
    await expect(new Boot1(fake).flash(uf2Blocks(uf2(2)))).rejects.toThrow(/block 2 of 2/);
    expect(fake.booted).toBe(false);
  });

  it("checks a file before anything reaches the board", () => {
    expect(() => uf2Blocks(uf2(1, 0xe48bff56))).toThrow(/another chip/);
    expect(() => uf2Blocks(uf2(1, 0xa7d76373, 0x6000_0000))).toThrow(/boot code/);
    expect(() => uf2Blocks(uf2(1).slice(0, 511))).toThrow(FirmwareError);
  });
});

describe("the firmware list", () => {
  it("keeps well-formed releases and finds the newest of a build", () => {
    const sha = "ab".repeat(32);
    const rel = parseFirmwareIndex({
      format: 1,
      releases: [
        { version: "2026.12.03", build: "ledger", file: "a.uf2", size: 10, sha256: sha },
        { version: "2027.01.02", build: "ledger", file: "b.uf2", size: 10, sha256: sha },
        { version: "2027.02.01", build: "default", file: "c.uf2", size: 10, sha256: sha },
        { version: "2028.1.1", build: "ledger", file: "d.uf2", size: 10, sha256: sha },
        { version: "2029.01.01", build: "ledger", file: "../e.uf2", size: 10, sha256: sha },
      ],
    });
    expect(rel.map((r) => r.file)).toEqual(["a.uf2", "b.uf2", "c.uf2"]);
    expect(latest(rel, "ledger")?.version).toBe("2027.01.02");
    expect(isNewer(latest(rel, "ledger")!, "2026.12.03")).toBe(true);
    expect(isNewer(latest(rel, "ledger")!, "2027.01.02")).toBe(false);
    expect(isNewer(latest(rel, "ledger")!, null)).toBe(true);
  });

  it("orders later builds of the same day", () => {
    const sha = "ab".repeat(32);
    const rel = parseFirmwareIndex({
      format: 1,
      releases: ["2026.12.03", "2026.12.03.9", "2026.12.03.10", "2026.12.03.x"].map((version) => ({ version, build: "ledger", file: `${version}.uf2`, size: 10, sha256: sha })),
    });
    expect(rel.map((r) => r.version)).toEqual(["2026.12.03", "2026.12.03.9", "2026.12.03.10"]);
    expect(latest(rel, "ledger")?.version).toBe("2026.12.03.10");
    expect(isNewer(rel[1], "2026.12.03")).toBe(true);
    expect(isNewer(rel[1], "2026.12.03.10")).toBe(false);
  });
});
