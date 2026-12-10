// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ page without a wallet: the account, its balance and actions read through the chain's
// public node, and sending asks for a wallet to pay the gas. A real Dabao (TIFFIN_RELAY=board) and a test
// chain (ETHPQ_RPC) as in ethpq.spec, which here answers for the public node too. Screenshots go to $SHOTS if set.
import { expect, test } from "@playwright/test";
import { addFunds, openEthPq, publicNodeIsTestChain, RPC, testWallet } from "./ethpq-wallet";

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

  await page.getByRole("button", { name: "Add funds" }).click();
  const fund = page.getByRole("dialog", { name: "Add funds" });
  await expect(fund.getByText("Send ETH on Sepolia to")).toBeVisible();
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
});
