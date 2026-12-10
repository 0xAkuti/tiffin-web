// SPDX-License-Identifier: Apache-2.0
// Tiffin's own pages go to Tiffin's key, not to any app that takes one of Tiffin's ids.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isTiffinApp, isTiffinKey, TIFFIN_DEVELOPER } from "../src/lib/tiffin/official";

const NOSTR = "io.github.0xakuti.tiffin.nostr";

describe("Tiffin's own apps", () => {
  it.skipIf(!existsSync("../tiffin-apps/index.json"))("knows the key the apps catalog signs with", () => {
    const idx = JSON.parse(readFileSync("../tiffin-apps/index.json", "utf8"));
    for (const a of idx.apps.filter((x: { app_id: string }) => x.app_id.startsWith("io.github.0xakuti.tiffin.")))
      expect(a.developer).toBe(TIFFIN_DEVELOPER);
  });

  it("takes the whole key or the app table's 8-byte start, nothing shorter", () => {
    expect(isTiffinKey(TIFFIN_DEVELOPER)).toBe(true);
    expect(isTiffinKey("f8d612f1838b9601")).toBe(true);
    expect(isTiffinKey("F8D612F1838B9601")).toBe(true);
    expect(isTiffinKey("f8d612f1")).toBe(false);
    expect(isTiffinKey("")).toBe(false);
    expect(isTiffinKey(null)).toBe(false);
    expect(isTiffinKey("f8d612f1838b9602")).toBe(false);
  });

  it("needs both the id and the key", () => {
    expect(isTiffinApp({ appId: NOSTR, devKey: "f8d612f1838b9601" }, NOSTR)).toBe(true);
    expect(isTiffinApp({ appId: NOSTR, devKey: "0123456789abcdef" }, NOSTR)).toBe(false);
    expect(isTiffinApp({ appId: NOSTR, devKey: "" }, NOSTR)).toBe(false);
    expect(isTiffinApp({ appId: "io.example.nostr", devKey: "f8d612f1838b9601" }, NOSTR)).toBe(false);
    expect(isTiffinApp(null, NOSTR)).toBe(false);
  });
});
