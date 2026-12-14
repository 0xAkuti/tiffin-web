// SPDX-License-Identifier: Apache-2.0
// The PQ Account page (lean-sphincs) on a real Dabao (TIFFIN_RELAY=board) and a test chain (ETHPQ_RPC: anvil, a
// fork of Sepolia say), whose impersonated account plays a browser wallet: set the chain up, add funds, send
// with a touch, sign a message an app checks with the account (ERC-1271). Screenshots go to $SHOTS if set.
import { expect, test } from "@playwright/test";
import { accountOf, addFunds, openEthPq, press, REAL, RPC, rpc, testWallet } from "./ethpq-wallet";

test.skip(!RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");

test("sends from the PQ Account with a touch", async ({ page }, info) => {
  test.setTimeout(600_000);
  test.skip(info.project.name !== "desktop");
  await testWallet(page);
  page.on("console", (m) => m.type() === "error" && console.log("page:", m.text()));
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/leanpq-${name}.png`, fullPage: true }));

  await openEthPq(page, shot, "PQ Account");
  await addFunds(page, REAL ? "0.0005" : "0.01");
  await shot("2-funded");

  // two calls in one: ETH to someone, and an approve of Sepolia's USDC
  const BEEF = "0x000000000000000000000000000000000000bEEF";
  const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Send" });
  await form.locator("#pq-to-0").fill(BEEF);
  await expect(form.getByText("An account")).toBeVisible({ timeout: 60_000 });
  await form.locator("#pq-eth-0").fill("0.0001");
  await form.getByRole("button", { name: "Add a call" }).click();
  await form.locator("#pq-asset-1").selectOption("call");
  await form.locator("#pq-to-1").fill(USDC);
  await expect(form.getByText("USDC token, verified on Sourcify")).toBeVisible({ timeout: 60_000 });
  await form.locator("#pq-fn-1").selectOption("approve(address,uint256)");
  await form.getByLabel("spender").fill(BEEF);
  await form.getByLabel(/^value/).fill("5");
  await shot("3-calls");
  const before = BigInt(await rpc("eth_getBalance", BEEF, "latest"));
  press();
  await form.getByRole("button", { name: "Send", exact: true }).click();
  await expect(form.getByText("Check on the chain")).toBeVisible();
  await expect(form.getByText("Sent 2 calls")).toBeVisible({ timeout: 300_000 });
  await shot("4-sent");
  await form.getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => BigInt(await rpc("eth_getBalance", BEEF, "latest")), { timeout: 30_000 }).toBe(before + 10n ** 14n);
  const account = await accountOf(page);
  const allowance = () => rpc("eth_call", { to: USDC, data: "0xdd62ed3e" + account.slice(2).toLowerCase().padStart(64, "0") + BEEF.slice(2).toLowerCase().padStart(64, "0") }, "latest");
  await expect.poll(async () => BigInt(await allowance()), { timeout: 30_000 }).toBe(5_000_000n);

  // the count of signatures, in the details
  await page.locator("summary", { hasText: "Details" }).click();
  await expect(page.getByText(/^[\d,]+ left$/)).toBeVisible();
  await shot("5-details");
});
