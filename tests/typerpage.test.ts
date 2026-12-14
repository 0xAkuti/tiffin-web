// SPDX-License-Identifier: Apache-2.0
// The typer app's page (tiffin-apps apps/typer/page.html): the key presses it works out for a
// keyboard layout, in <script id="typer">, run here as in the page.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APPS_REPO } from "./pagefair";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function typer(): any {
  const html = readFileSync(join(APPS_REPO, "apps", "typer", "page.html"), "utf8");
  const src = html.match(/<script id="typer">([\s\S]*?)<\/script>/)![1];
  const g = globalThis as { typer?: unknown };
  delete g.typer;
  new Function(src)();
  return g.typer;
}

describe("typer page", () => {
  const T = typer();
  const pairs = (k: number[]) => k.reduce<number[][]>((a, x, i) => (i % 2 ? a : [...a, [x, k[i + 1]]]), []);

  it("guesses the layout from the browser's languages", () => {
    expect(T.guess(["de-DE", "en"])).toBe("de");
    expect(T.guess(["en-GB"])).toBe("uk");
    expect(T.guess(["fr-FR", "en-US"])).toBe("us");
    expect(T.guess(["ja"])).toBe("us");
  });

  it("types US keys as the app's own table does", () => {
    // as tiffin-hid-input keyboard::key: a, Z (Shift), 1, ! (Shift 1), Enter
    expect(pairs(T.keys("aZ1!\n", "us"))).toEqual([[0, 0x04], [2, 0x1d], [0, 0x1e], [2, 0x1e], [0, 0x28]]);
    expect(pairs(T.keys("?\t ", "us"))).toEqual([[2, 0x38], [0, 0x2b], [0, 0x2c]]);
    for (let c = 0x20; c < 0x7f; c++) expect(() => T.keys(String.fromCharCode(c), "us")).not.toThrow();
  });

  it("types German keys: Y and Z swapped, AltGr, dead keys with a space", () => {
    // z is the key US calls Y (0x1C), y the one it calls Z
    expect(pairs(T.keys("zy", "de"))).toEqual([[0, 0x1c], [0, 0x1d]]);
    expect(pairs(T.keys("@€{|", "de"))).toEqual([[0x40, 0x14], [0x40, 0x08], [0x40, 0x24], [0x40, 0x64]]);
    expect(pairs(T.keys("äÖß?", "de"))).toEqual([[0, 0x34], [2, 0x33], [0, 0x2d], [2, 0x2d]]);
    expect(pairs(T.keys("^`", "de"))).toEqual([[0, 0x35], [0, 0x2c], [2, 0x2e], [0, 0x2c]]);
    expect(pairs(T.keys('"#', "de"))).toEqual([[2, 0x1f], [0, 0x32]]);
    for (let c = 0x20; c < 0x7f; c++) expect(() => T.keys(String.fromCharCode(c), "de")).not.toThrow();
  });

  it("types UK keys and says which character a layout lacks", () => {
    expect(pairs(T.keys('"£@#\\', "uk"))).toEqual([[2, 0x1f], [2, 0x20], [2, 0x34], [0, 0x32], [0, 0x64]]);
    expect(() => T.keys("ok é", "de")).toThrow("“é” isn’t on a Deutsch keyboard");
    expect(() => T.keys("ü", "us")).toThrow(/English \(US\)/);
  });
});
