// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ page on a real Dabao (TIFFIN_RELAY=board) and a test chain (ETHPQ_RPC: anvil, a fork of
// Sepolia say), whose impersonated account plays a browser wallet: set the chain up, add funds, send with a
// touch. Screenshots go to $SHOTS if set.
import { expect, test } from "@playwright/test";
import { accountOf, addFunds, openEthPq, press, REAL, RPC, rpc, testWallet } from "./ethpq-wallet";

test.skip(!RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");

test("sends from the post-quantum account with a touch", async ({ page }, info) => {
  test.setTimeout(600_000);
  test.skip(info.project.name !== "desktop");
  await testWallet(page);
  page.on("console", (m) => m.type() === "error" && console.log("page:", m.text()));
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/ethpq-${name}.png`, fullPage: true }));

  await openEthPq(page, shot);
  await addFunds(page, REAL ? "0.0005" : "0.01");
  await shot("2-funded");

  // two calls in one: ETH to someone, and an approve
  const BEEF = "0x000000000000000000000000000000000000bEEF";
  const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Send" });
  await form.locator("#pq-to-0").fill(BEEF);
  await expect(form.getByText("An account")).toBeVisible({ timeout: 60_000 });
  await form.locator("#pq-eth-0").fill("0.0001");
  await form.getByRole("button", { name: "Add a call" }).click();
  // an approve on Sepolia's USDC (a proxy, verified on Sourcify), its amount in USDC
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
  // the dialog shows each step, then what was sent
  await expect(form.getByText("Check on the chain")).toBeVisible();
  await expect(form.getByText("Sent 2 calls")).toBeVisible({ timeout: 300_000 });
  await expect(form.getByRole("link", { name: "View transaction" })).toBeVisible();
  await shot("4-sent");
  await form.getByRole("button", { name: "Done" }).click();
  // a public RPC's nodes may be a block behind
  await expect.poll(async () => BigInt(await rpc("eth_getBalance", BEEF, "latest")), { timeout: 30_000 }).toBe(before + 10n ** 14n);
  const account = await accountOf(page);
  const allowance = () => rpc("eth_call", { to: USDC, data: "0xdd62ed3e" + account.slice(2).toLowerCase().padStart(64, "0") + BEEF.slice(2).toLowerCase().padStart(64, "0") }, "latest");
  await expect.poll(async () => BigInt(await allowance()), { timeout: 30_000 }).toBe(5_000_000n);
});

test("sends a token the account holds", async ({ page }, info) => {
  test.setTimeout(600_000);
  test.skip(info.project.name !== "desktop" || !REAL, "needs Sepolia, where the account holds USDC");
  const me = await testWallet(page);
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/ethpq-token-${name}.png`, fullPage: true }));
  const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  const usdc = async (who: string) => BigInt(await rpc("eth_call", { to: USDC, data: "0x70a08231" + who.slice(2).toLowerCase().padStart(64, "0") }, "latest"));

  await openEthPq(page);
  // a known token the account holds shows without importing it
  const row = page.getByRole("button", { name: "Send USDC" });
  await expect(row).toBeVisible({ timeout: 60_000 });
  await shot("1-tokens");
  await row.click();
  const form = page.getByRole("dialog", { name: "Send" });
  await expect(form.locator("#pq-asset-0")).toHaveValue(USDC);
  await expect(form.getByText(/^Balance [\d,.]+ USDC$/)).toBeVisible();
  await form.locator("#pq-to-0").fill(me);
  await form.getByLabel("Amount").fill("0.0123456");
  await form.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("At most 6 decimals")).toBeVisible();
  await form.getByLabel("Amount").fill("0.01");
  await shot("2-form");
  const before = await usdc(me);
  press();
  await form.getByRole("button", { name: "Send", exact: true }).click();
  await expect(form.getByText(/^Send 0\.01 USDC to /)).toBeVisible();
  await expect(form.getByText(/^Sent 0\.01 USDC to /)).toBeVisible({ timeout: 300_000 });
  await shot("3-sent");
  await form.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => usdc(me), { timeout: 30_000 }).toBe(before + 10_000n);
});
