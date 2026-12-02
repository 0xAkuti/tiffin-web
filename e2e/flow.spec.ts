// SPDX-License-Identifier: Apache-2.0
// The whole flow against tiffin's fake Dabao through the dev relay: pair, set up, install from the
// catalog, use the Authenticator's screen and age, back up. Screenshots go to $SHOTS if set.
import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS;
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, fullPage: true });
}

test.describe.configure({ mode: "serial" });

test("landing without a Dabao", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Your Dabao’s apps/ })).toBeVisible();
  await shot(page, "01-landing");
});

test("pair, set up, install, use apps", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "the flow runs once; the phone tours its pages");
  await page.goto("/?relay");
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeVisible();
  await expect(page.getByText("Set up your Dabao")).toBeVisible();
  await shot(page, "02-apps-empty");

  // pair this browser
  await page.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(page.getByText("This browser is paired with your Dabao")).toBeVisible();

  // set up with a new phrase: words shown once, three typed back
  await page.getByRole("link", { name: "Your Dabao" }).first().click();
  await page.getByRole("button", { name: "Set up" }).click();
  await page.getByRole("button", { name: "Make my phrase" }).click();
  await expect(page.locator("ol.words li")).toHaveCount(24);
  const words = await page.locator("ol.words li").allInnerTexts();
  await shot(page, "03-setup-words");
  await page.getByRole("button", { name: "I wrote them down" }).click();
  await expect(page.locator(".checks label")).toHaveCount(3);
  for (const label of await page.locator(".checks label").allInnerTexts()) {
    const n = Number(/Word (\d+)/.exec(label)![1]);
    await page.getByLabel(`Word ${n}`, { exact: true }).fill(words[n - 1].replace(/^\d+\s*/, ""));
  }
  await page.getByRole("button", { name: "Save keys on the Dabao" }).click();
  await expect(page.getByText("Your Dabao is set up")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Recovery phrase", { exact: true })).toBeVisible();
  await shot(page, "04-dabao");

  // install the Authenticator from the catalog
  await page.getByRole("link", { name: "Get apps" }).first().click();
  await expect(page.getByRole("button", { name: /Authenticator/ })).toBeVisible();
  await shot(page, "05-get-apps");
  await page.getByRole("button", { name: /Authenticator/ }).click();
  await expect(page.getByText("Signed by its developer, and unchanged since")).toBeVisible();
  await shot(page, "06-install-sheet");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await expect(page.getByText(/is running on your Dabao and starts every time/)).toBeVisible();
  await page.getByRole("button", { name: "Open Authenticator" }).click();

  // its screen: add an account, show codes
  await expect(page.getByRole("heading", { name: "Authenticator", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  await page.getByLabel("Name").fill("GitHub");
  await page.getByLabel("Secret key").fill("JBSWY3DPEHPK3PXP");
  await shot(page, "07-totp-add");
  await page.getByRole("dialog").getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".rows li", { hasText: "GitHub" })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  await page.getByLabel("Name").fill("Fastmail");
  await page.getByLabel("Secret key").fill("GEZDGNBVGY3TQOJQ");
  await page.getByRole("dialog").getByRole("button", { name: "Add account" }).click();
  await page.getByRole("button", { name: "Show codes" }).click();
  await expect(page.locator(".code").first()).toHaveText(/^\d{3} \d{3}$/);
  await shot(page, "08-totp-codes");

  // age: install, encrypt a message to this Dabao, decrypt it with the Dabao
  await page.goto("/?relay#/get/age");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open age keys" }).click();
  await page.getByRole("tab", { name: "Your recipients" }).click();
  await expect(page.locator("code", { hasText: /^age1[a-z0-9]{58}$/ })).toBeVisible();
  await shot(page, "09-age-recipients");
  await page.getByRole("tab", { name: "Encrypt" }).click();
  await page.getByRole("tab", { name: "A message" }).click();
  await page.getByLabel("Message").fill("Meet at the usual place at nine.");
  await page.getByRole("button", { name: "Encrypt", exact: true }).click();
  const armored = await page.locator(".copy code", { hasText: "BEGIN AGE" }).innerText();
  await page.getByRole("tab", { name: "Decrypt" }).click();
  await page.getByText("Or paste an encrypted message").click();
  await page.locator("textarea").fill(armored);
  await page.getByRole("button", { name: "Decrypt", exact: true }).click();
  await expect(page.locator("pre.plain")).toHaveText("Meet at the usual place at nine.");
  await shot(page, "10-age-decrypted");

  // the apps page now
  await page.getByRole("link", { name: "Apps" }).first().click();
  await expect(page.locator(".grid .app h2")).toHaveText(["age keys", "Authenticator"]);
  await shot(page, "11-apps");
});

test("tour", async ({ page }) => {
  test.skip(test.info().project.name !== "phone");
  await page.goto("/?relay");
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeVisible();
  await shot(page, "11-apps");
  await page.locator(".grid .app", { hasText: "Authenticator" }).click();
  await page.getByRole("button", { name: "Show codes" }).click();
  await expect(page.locator(".code").first()).toHaveText(/^\d{3} \d{3}$/);
  await shot(page, "08-totp-codes");
  await page.goto("/?relay#/get");
  await expect(page.getByRole("button", { name: /Authenticator/ })).toBeVisible();
  await shot(page, "05-get-apps");
  await page.goto("/?relay#/dabao");
  await expect(page.getByText("Recovery phrase", { exact: true })).toBeVisible();
  await shot(page, "04-dabao");
  await page.goto("/#/encrypt?to=age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p");
  await expect(page.getByRole("heading", { name: "Encrypt for a Dabao" })).toBeVisible();
  await shot(page, "12-encrypt-link");
});
