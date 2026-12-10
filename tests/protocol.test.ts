// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bytes, hex } from "../src/lib/tiffin/bytes";
import { FRAME_OK, frameEncode, frameFind, reportData, toReports } from "../src/lib/tiffin/frames";
import { Package, PackageError } from "../src/lib/tiffin/package";
import { toEntropy, toWords, normalize } from "../src/lib/tiffin/bip39";
import { APPS, HAVE_APPS, HAVE_TIFFIN, TIFFIN } from "./fake";
import { parseIndex } from "../src/lib/tiffin/catalog";

const pkg = (name: string) => new Package(readFileSync(join(APPS, name)), name);

describe("frames", () => {
  it("round-trips through 64-byte reports, past noise and other frames", () => {
    const payload = new Uint8Array(300).map((_, i) => i);
    const f = frameEncode(FRAME_OK, 7, "-", payload);
    const other = frameEncode(FRAME_OK, 8, "-", Uint8Array.of(1));
    const stream = bytes(...[...toReports(other), ...toReports(f)].map(reportData));
    const noisy = bytes([0x42, 0x46, 9, 9, 1], stream);
    const { frame, used } = frameFind(noisy, 7);
    expect(frame?.payload).toEqual(payload);
    expect(used).toBe(noisy.length);
  });

  it.skipIf(!HAVE_TIFFIN)("matches the CLI's encoding", () => {
    const f = frameEncode(1, 0x01020304, "io.github.0xakuti.tiffin.age", Uint8Array.of(1, 2, 3));
    const py = execFileSync("/usr/bin/python3", [
      "-c",
      `import sys; sys.path.insert(0, "${TIFFIN}/tools"); import tiffinlib; ` +
        `print(tiffinlib.frame_encode(1, 0x01020304, "io.github.0xakuti.tiffin.age", bytes([1,2,3])).hex())`,
    ])
      .toString()
      .trim();
    expect(hex(f)).toBe(py);
  });

  it("drops a frame with a bad CRC", () => {
    const f = frameEncode(FRAME_OK, 5, "-", Uint8Array.of(1, 2));
    f[f.length - 1] ^= 1;
    expect(frameFind(f, 5).frame).toBeNull();
  });
});

describe.skipIf(!HAVE_APPS || !HAVE_TIFFIN)("packages", () => {
  for (const name of ["tiffin-hello-2.1.1.tfn", "tiffin-totp-2.2.1.tfn", "tiffin-age-2.4.1.tfn"]) {
    it(`checks ${name} as the CLI does`, () => {
      const p = pkg(name);
      p.check();
      const py = JSON.parse(
        execFileSync("/usr/bin/python3", [
          "-c",
          `import sys, json; sys.path.insert(0, "${TIFFIN}/tools"); from tiffin_cli.package import Package, image_span, app_footprint; ` +
            `p = Package(sys.argv[1]); p.check(); fp = app_footprint(p.image, p.ram, len(p.host_part())); ` +
            `print(json.dumps({"identity": p.identity.hex(), "title": p.title, ` +
            `"version": p.version, "ram": p.ram, "perms": p.permissions, "span": image_span(p.image), ` +
            `"fp": {"keptRam": fp["kept_ram"], "ramRam": fp["ram_ram"], "stored": fp["stored"]}, "website": p.website}))`,
          join(APPS, name),
        ]).toString(),
      );
      expect({
        identity: hex(p.identity),
        title: p.title,
        version: p.version,
        ram: p.ram,
        perms: p.permissions,
        span: p.span(),
        fp: p.footprint(),
        website: p.website,
      }).toEqual(py);
      expect(p.website).toBe("https://github.com/0xAkuti/tiffin-apps");
      // installed, its code runs from the store: less RAM than loaded until restart
      expect(p.footprint()!.keptRam).toBeLessThan(p.footprint()!.ramRam);
    });
  }

  it("refuses a package changed after signing", () => {
    const p = pkg("tiffin-hello-2.1.1.tfn");
    p.image[100] ^= 1;
    expect(() => p.check()).toThrow(PackageError);
  });

  it("refuses something that isn't a package", () => {
    expect(() => new Package(new Uint8Array(100))).toThrow(PackageError);
  });
});

describe("bip39", () => {
  it("round-trips, and reads four-letter prefixes", () => {
    const e = new Uint8Array(32).map((_, i) => i * 7);
    const words = toWords(e);
    expect(words).toHaveLength(24);
    expect(toEntropy(words)).toEqual(e);
    expect(toEntropy(normalize(words.map((w) => w.slice(0, 4).toUpperCase()).join("  ")))).toEqual(e);
  });

  it("knows the standard test vector", () => {
    const w = toWords(new Uint8Array(16));
    expect(w.join(" ")).toBe("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
    expect(() => toEntropy([...w.slice(0, 11), "abandon"])).toThrow(/checksum/);
  });
});

// a package from before format 3: only in a local tiffin-apps build, not in a release
describe.skipIf(!existsSync(join(APPS, "tiffin-hello-1.0.0.tfn")))("old packages", () => {
  it("say their format is not read here", () => {
    expect(() => pkg("tiffin-hello-1.0.0.tfn")).toThrow(/package format/);
  });
});

describe("app indexes", () => {
  it("keep a developer's name and https link, and drop anything else", () => {
    const dev = "ab".repeat(32);
    const idx = parseIndex({
      format: 1,
      apps: [
        { name: "a", app_id: "x.a", developer: dev, source: "s", developer_name: "akuti", developer_url: "https://github.com/0xAkuti" },
        { name: "b", app_id: "x.b", developer: dev, source: "s", developer_name: "b", developer_url: "javascript:alert(1)" },
        { name: "c", app_id: "x.c", developer: dev, source: "s", developer_url: "https://example.com" },
        { name: "d", app_id: "x.d", developer: dev, source: "s", developer_name: "x".repeat(49) },
      ],
    });
    expect(idx.apps.map((a) => [a.developer_name, a.developer_url])).toEqual([
      ["akuti", "https://github.com/0xAkuti"],
      ["b", undefined],
      [undefined, undefined],
      [undefined, undefined],
    ]);
  });
});
