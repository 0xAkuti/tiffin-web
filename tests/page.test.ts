// SPDX-License-Identifier: Apache-2.0
// Packages with a page (tiffin docs/app-pages.md): page.html is the one host.json names, or the
// package is refused.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { checkHost, Package, PackageError, pageUrlOk } from "../src/lib/tiffin/package";
import { pageSources } from "../src/lib/tiffin/pages";
import { APPS } from "./fake";

const DICE = join(APPS, "tiffin-dice-1.1.0.tfn");

/** The dice package with its files changed by `edit`. */
function changed(edit: (files: Record<string, Uint8Array>) => void): Package {
  const files = unzipSync(readFileSync(DICE));
  edit(files);
  return new Package(zipSync(files), "dice.tfn");
}

describe.skipIf(!existsSync(DICE))("a package's page", () => {
  it("comes with the package, named by its hash", () => {
    const p = new Package(readFileSync(DICE), "dice.tfn");
    p.check();
    expect(p.page).not.toBeNull();
    expect(p.host.page).toMatchObject({ sha512: expect.stringMatching(/^[0-9a-f]{128}$/), bytes: p.page!.length });
    expect(p.host.page!.url).toMatch(/^https:\/\/raw\.githubusercontent\.com\/0xAkuti\/tiffin-apps\/[^/]+\/apps\/dice\/page\.html$/);
    expect(new TextDecoder().decode(p.page!)).toContain('<script id="fair">');
  });

  it("refuses another page, or none", () => {
    const other = changed((f) => (f["page.html"] = new TextEncoder().encode("<p>not the dice</p>")));
    expect(() => other.check()).toThrow(/not the page host.json names/);
    const none = changed((f) => delete f["page.html"]);
    expect(() => none.check()).toThrow(/no page.html/);
  });

  it("host.json names a page only by hash and length", () => {
    const ok = { title: "X", page: { sha512: "a".repeat(128), bytes: 10 } };
    expect(() => checkHost(ok)).not.toThrow();
    expect(() => checkHost({ title: "X", page: { ...ok.page, url: "ipfs://bafkreiabc" } })).not.toThrow();
    for (const page of [
      { sha512: "A".repeat(128), bytes: 10 },
      { sha512: "a".repeat(128), bytes: 0 },
      { sha512: "a".repeat(128), bytes: 512 * 1024 + 1 },
      { sha512: "a".repeat(128), bytes: 10, url: "http://example.com/page.html" },
      { sha512: "a".repeat(128), bytes: 10, url: 7 },
      { sha512: "a".repeat(128), bytes: 10, size: 10 },
      "page.html",
    ])
      expect(() => checkHost({ title: "X", page }), JSON.stringify(page)).toThrow(PackageError);
  });
});

describe("a page's link", () => {
  it("is https or ipfs, nothing but the address", () => {
    for (const u of ["https://raw.githubusercontent.com/o/r/v1/page.html", "ipfs://bafkreiabc", "ipfs://bafyabc/page.html"]) expect(pageUrlOk(u), u).toBe(true);
    for (const u of ["http://example.com/p", "ipfs://", "https://", "https:///x", "https://a b", "ftp://x", "javascript:alert(1)", `https://${"a".repeat(300)}`, 7])
      expect(pageUrlOk(u), String(u)).toBe(false);
  });

  it("ipfs goes through public gateways; the page's hash decides", () => {
    expect(pageSources("https://example.com/p.html")).toEqual(["https://example.com/p.html"]);
    expect(pageSources("ipfs://bafkreiabc/page.html")).toEqual(["https://ipfs.io/ipfs/bafkreiabc/page.html", "https://dweb.link/ipfs/bafkreiabc/page.html"]);
    expect(pageSources(undefined)).toEqual([]);
    expect(pageSources("http://example.com/p.html")).toEqual([]);
  });
});
