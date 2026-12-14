// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "@playwright/test";

test("appearance follows the system until overridden and survives reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("./");
  const picker = page.getByRole("combobox", { name: "Appearance" });
  // The production CSS can resolve light-dark() differently from the reported color-scheme.
  const body = page.locator("body");
  const light = "rgb(248, 247, 242)";
  const dark = "rgb(20, 24, 23)";
  await expect(picker).toHaveValue("system");
  await expect(body).toHaveCSS("background-color", dark);
  await picker.selectOption("light");
  await expect(body).toHaveCSS("background-color", light);
  await page.reload();
  await expect(picker).toHaveValue("light");
  await expect(body).toHaveCSS("background-color", light);
  await picker.selectOption("system");
  await expect(body).toHaveCSS("background-color", dark);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(body).toHaveCSS("background-color", light);
  await picker.selectOption("dark");
  await expect(body).toHaveCSS("background-color", dark);
});
