// SPDX-License-Identifier: Apache-2.0
// Help when connecting doesn't work, with a stand-in navigator.hid: the Linux permission rule only
// on Linux, and only after the Dabao couldn't be opened or wasn't in the list.
import { expect, test, type Page } from "@playwright/test";

async function fakeHid(page: Page, platform: "Linux" | "Windows", picker: "fails-to-open" | "empty") {
  await page.addInitScript(
    ({ platform, picker }) => {
      Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform }) });
      const device = {
        vendorId: 0x1d50,
        productId: 0x6197,
        productName: "Dabao",
        collections: [{ usagePage: 0xff42 }],
        opened: false,
        open: () => Promise.reject(new DOMException("Failed to open the device.", "NotAllowedError")),
        addEventListener() {},
        removeEventListener() {},
      };
      Object.defineProperty(navigator, "hid", {
        get: () => ({
          getDevices: async () => [],
          requestDevice: async () => (picker === "empty" ? [] : [device]),
          addEventListener() {},
        }),
      });
    },
    { platform, picker },
  );
  await page.goto("/");
}

const RULE = "Linux lets the browser use the Dabao only with a permission rule";

test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop"));

test("nothing about Linux before connecting", async ({ page }) => {
  await fakeHid(page, "Linux", "fails-to-open");
  await expect(page.getByRole("button", { name: "Connect your Dabao" })).toBeVisible();
  await expect(page.getByText(RULE)).toHaveCount(0);
});

test("Linux: the Dabao couldn't be opened, so the rule", async ({ page }) => {
  await fakeHid(page, "Linux", "fails-to-open");
  await page.getByRole("button", { name: "Connect your Dabao" }).click();
  await expect(page.getByText("The browser couldn't open the Dabao")).toBeVisible();
  await expect(page.getByText(RULE)).toBeVisible();
  await expect(page.locator(".copy code")).toContainText("70-dabao.rules");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/connect-linux-open.png` });
});

test("Windows: the Dabao couldn't be opened, no rule", async ({ page }) => {
  await fakeHid(page, "Windows", "fails-to-open");
  await page.getByRole("button", { name: "Connect your Dabao" }).click();
  await expect(page.getByText("Another program or tab is probably using the Dabao")).toBeVisible();
  await expect(page.getByText(RULE)).toHaveCount(0);
});

test("Linux: nothing picked, tips and the rule", async ({ page }) => {
  await fakeHid(page, "Linux", "empty");
  await page.getByRole("button", { name: "Connect your Dabao" }).click();
  await expect(page.getByText("Didn’t see your Dabao in the list?")).toBeVisible();
  await expect(page.getByText(RULE)).toBeVisible();
});

test("Windows: nothing picked, tips only", async ({ page }) => {
  await fakeHid(page, "Windows", "empty");
  await page.getByRole("button", { name: "Connect your Dabao" }).click();
  await expect(page.getByText("Didn’t see your Dabao in the list?")).toBeVisible();
  await expect(page.getByText(RULE)).toHaveCount(0);
});
