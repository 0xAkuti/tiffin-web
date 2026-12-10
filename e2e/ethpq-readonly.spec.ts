// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ page without a wallet: the account, its balance and actions read through the chain's
// public node, and sending asks for a wallet to pay the gas. A real Dabao (TIFFIN_RELAY=board) and a test
// chain (ETHPQ_RPC) as in ethpq.spec, which here answers for the public node too. Screenshots go to $SHOTS if set.
import { expect, test, type Locator } from "@playwright/test";
import jsQR from "jsqr";
import { accountOf, addFunds, openEthPq, publicNodeIsTestChain, RPC, testWallet } from "./ethpq-wallet";

/** What a QR code the page draws (an SVG) reads as, drawn on a canvas as a phone would see it. */
async function scan(svg: Locator): Promise<string | null> {
  const { w, px } = await svg.evaluate(async (el) => {
    const img = new Image();
    img.src = "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(el));
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 400;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, 400, 400);
    return { w: 400, px: Array.from(g.getImageData(0, 0, 400, 400).data) };
  });
  return jsQR(Uint8ClampedArray.from(px), w, w)?.data ?? null;
}

test.skip(!RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");

test("without a wallet: the account is shown, sending asks for one", async ({ page }, info) => {
  test.setTimeout(600_000);
  test.skip(info.project.name !== "desktop");
  await testWallet(page);
  await publicNodeIsTestChain(page);
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/ethpq-readonly-${name}.png`, fullPage: true }));
  await openEthPq(page);
  await addFunds(page, "0.01");

  await page.getByRole("button", { name: "Disconnect the wallet" }).click();
  await page.reload();
  const hero = page.locator(".hero");
  await expect(hero.getByText("Connect a wallet to pay for gas")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByLabel("Network")).toHaveValue("11155111");
  await expect(hero.locator(".balance")).toContainText("ETH", { timeout: 60_000 });
  await expect(hero.locator(".balance")).not.toContainText(/^0 ETH/);
  await expect(page.getByRole("button", { name: "Add funds" })).toBeVisible();
  await shot("1-account");

  // without a wallet, Add funds is the account's QR code, for a phone's wallet
  const account = await accountOf(page);
  await page.getByRole("button", { name: "Add funds" }).click();
  const fund = page.getByRole("dialog", { name: "Add funds" });
  const code = fund.getByRole("img", { name: /QR code of the account's address on Sepolia/ });
  await expect(code).toBeVisible();
  expect(await scan(code)).toBe(`ethereum:${account}@11155111`);
  await expect(fund.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
  await shot("2-add-funds");
  await fund.getByRole("button", { name: "Close" }).first().click();

  await page.getByRole("button", { name: "Send", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Send" });
  await expect(form.getByText("Connect a wallet to pay for gas")).toBeVisible();
  await expect(form.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
  await shot("3-send");
  await form.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(form.getByRole("button", { name: "Send", exact: true })).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByText("Paid by Test wallet")).toBeVisible();
  await form.getByRole("button", { name: "Close" }).first().click();

  // with one, Add funds is the wallet's form, the QR code a tab away; the address's QR button opens it there
  await page.getByRole("button", { name: "Add funds" }).click();
  await expect(fund.getByRole("tab", { name: "Test wallet" })).toHaveAttribute("aria-selected", "true");
  await expect(fund.getByLabel("Amount")).toBeVisible();
  await fund.getByRole("tab", { name: "QR code" }).click();
  await expect(code).toBeVisible();
  await fund.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Show the account's QR code" }).click();
  await expect(fund.getByRole("tab", { name: "QR code" })).toHaveAttribute("aria-selected", "true");
  await shot("4-qr");
});
