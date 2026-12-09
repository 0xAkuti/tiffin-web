// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ page when the wallet's chain doesn't answer: one toast, the page stays usable, and it
// comes back with Try again. A real Dabao (TIFFIN_RELAY=board) and a test chain (ETHPQ_RPC) as in ethpq.spec.
import { expect, test } from "@playwright/test";
import { openEthPq, RPC, testWallet } from "./ethpq-wallet";

test.skip(!RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");

test("a chain that doesn't answer", async ({ page }) => {
  test.setTimeout(300_000);
  await testWallet(page);
  await openEthPq(page);
  const host = new URL(RPC!).host;
  const dead = (u: URL) => u.host === host;
  await page.route(dead, async (route) => {
    if (route.request().postData()?.includes("eth_getCode")) await route.abort("timedout");
    else await route.continue();
  });
  await page.reload();
  await expect(page.getByText(/can’t reach|isn’t answering/)).toHaveCount(1, { timeout: 120_000 });
  await page.unroute(dead);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Add funds" })).toBeEnabled({ timeout: 60_000 });
  await page.locator("summary", { hasText: "Details" }).click();
  await expect(page.getByRole("button", { name: "Copy the account's address" })).toHaveCount(2);
});
