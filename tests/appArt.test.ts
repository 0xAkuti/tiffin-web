import { expect, it } from "vitest";
import { TIFFIN_DEVELOPER } from "../src/lib/tiffin/official";
import { appAppearance, appArt } from "../src/lib/ui/appArt";

it("reserves app artwork and categories for the matching developer and ID", () => {
  const id = "io.github.0xakuti.tiffin.fido";
  expect(appArt(id, TIFFIN_DEVELOPER)?.name).toBe("fido");
  expect(appArt(id, TIFFIN_DEVELOPER.slice(0, 16))?.name).toBe("fido");
  expect(appArt(id, "0".repeat(64))).toBeNull();
  expect(appArt("example.fido", TIFFIN_DEVELOPER)).toBeNull();
  expect(appArt("io.github.0xakuti.tiffin.constructor", TIFFIN_DEVELOPER)).toBeNull();
});

it("uses the same paint for installed apps and their catalog entries", () => {
  const id = "io.github.0xakuti.tiffin.totp";
  const developer = "abcd".repeat(16);
  expect(appAppearance(id, TIFFIN_DEVELOPER.slice(0, 16), "#000000").paint).toBe(appArt(id, TIFFIN_DEVELOPER)?.color);
  expect(appAppearance(id, developer, "#bad123")).toEqual({ art: null, paint: "#bad123" });
  const fallback = appAppearance(id, developer).paint;
  expect(appAppearance(id, developer.slice(0, 16).toUpperCase(), "invalid").paint).toBe(fallback);
  expect(appAppearance("example.other", developer).paint).not.toBe(fallback);
});
