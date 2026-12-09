// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ page on a real Dabao (TIFFIN_RELAY=board) and a test chain (ETHPQ_RPC: anvil, a fork of
// Sepolia say), whose impersonated account plays a browser wallet: set the chain up, add funds, send with a
// touch. Screenshots go to $SHOTS if set.
import { expect, test } from "@playwright/test";
import { addFunds, openEthPq, press, REAL, RPC, rpc, testWallet } from "./ethpq-wallet";

test.skip(!RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");

test("sends from the post-quantum account with a touch", async ({ page }, info) => {
  test.setTimeout(600_000);
  test.skip(info.project.name !== "desktop");
  await testWallet(page);
  page.on("console", (m) => m.type() === "error" && console.log("page:", m.text()));
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/ethpq-${name}.png`, fullPage: true }));

  await openEthPq(page, shot);
  await addFunds(page, REAL ? "0.002" : "0.01");
  await shot("2-funded");

  // two calls in one: ETH to someone, and an approve on Sepolia's USDC (a proxy, verified on Sourcify)
  const BEEF = "0x000000000000000000000000000000000000bEEF";
  const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  await page.locator("#pq-to-0").fill(BEEF);
  await expect(page.getByText("An account")).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Amount").fill("0.0001");
  await page.getByRole("button", { name: "Add a call" }).click();
  await page.locator("#pq-to-1").fill(USDC);
  await expect(page.getByText("FiatTokenV2_2, verified on Sourcify")).toBeVisible({ timeout: 60_000 });
  await page.locator("#pq-fn-1").selectOption("approve(address,uint256)");
  await page.getByLabel("spender").fill(BEEF);
  await page.getByLabel(/^value/).fill("5");
  await shot("3-calls");
  const before = BigInt(await rpc("eth_getBalance", BEEF, "latest"));
  press();
  await page.getByRole("button", { name: "Send with the Dabao" }).click();
  await expect(page.getByText("Sent 2 calls")).toBeVisible({ timeout: 300_000 });
  await expect(page.getByText("Sent.")).toBeVisible();
  await shot("4-sent");
  // a public RPC's nodes may be a block behind
  await expect.poll(async () => BigInt(await rpc("eth_getBalance", BEEF, "latest")), { timeout: 30_000 }).toBe(before + 10n ** 14n);
  const account = (await page.locator("code").filter({ hasText: /^0x[0-9a-fA-F]{40}$/ }).nth(1).textContent())!;
  const allowance = () => rpc("eth_call", { to: USDC, data: "0xdd62ed3e" + account.slice(2).toLowerCase().padStart(64, "0") + BEEF.slice(2).toLowerCase().padStart(64, "0") }, "latest");
  await expect.poll(async () => BigInt(await allowance()), { timeout: 30_000 }).toBe(5n);
});
