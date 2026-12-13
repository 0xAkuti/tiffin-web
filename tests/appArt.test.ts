import { expect, it } from "vitest";
import { TIFFIN_DEVELOPER } from "../src/lib/tiffin/official";
import { appArt } from "../src/lib/ui/appArt";

it("reserves app artwork and categories for the matching developer and ID", () => {
  const id = "io.github.0xakuti.tiffin.fido";
  expect(appArt(id, TIFFIN_DEVELOPER)?.name).toBe("fido");
  expect(appArt(id, TIFFIN_DEVELOPER.slice(0, 16))?.name).toBe("fido");
  expect(appArt(id, "0".repeat(64))).toBeNull();
  expect(appArt("example.fido", TIFFIN_DEVELOPER)).toBeNull();
  expect(appArt("io.github.0xakuti.tiffin.constructor", TIFFIN_DEVELOPER)).toBeNull();
});
