// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "@playwright/test";

test("appearance follows the system until overridden and survives reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const picker = page.getByRole("combobox", { name: "Appearance" });
  const root = page.locator("html");
  await expect(picker).toHaveValue("system");
  await expect(root).toHaveCSS("color-scheme", "light dark");
  await picker.selectOption("light");
  await page.reload();
  await expect(picker).toHaveValue("light");
  await expect(root).toHaveCSS("color-scheme", "light");
  await picker.selectOption("system");
  await expect(root).toHaveCSS("color-scheme", "light dark");
});
