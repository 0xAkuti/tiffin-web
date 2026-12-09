// SPDX-License-Identifier: Apache-2.0
// The Ethereum PQ page on a real Dabao (TIFFIN_RELAY=board) and a test chain (ETHPQ_RPC: anvil, a fork of
// Sepolia say), whose impersonated account plays a browser wallet: set the chain up, add funds, send with a
// touch. Screenshots go to $SHOTS if set.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const RPC = process.env.ETHPQ_RPC;
const TIFFIN = join(import.meta.dirname, "../../tiffin");

async function rpc(method: string, ...params: unknown[]) {
  const r = await (await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (r.error) throw new Error(r.error.message);
  return r.result;
}

test.skip(!RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");

test("sends from the post-quantum account with a touch", async ({ page }, info) => {
  test.setTimeout(600_000);
  test.skip(info.project.name !== "desktop");
  const me = "0x" + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await rpc("anvil_setBalance", me, "0x8AC7230489E80000");
  await rpc("anvil_impersonateAccount", me);
  // a wallet in the page (EIP-6963) that hands everything to the test chain
  await page.addInitScript(
    ([rpcUrl, account]) => {
      const provider = {
        async request({ method, params = [] }: { method: string; params?: unknown[] }) {
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [account];
          if (method === "wallet_switchEthereumChain") return null;
          const r = await (await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
          if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
          return r.result;
        },
        on() {},
        removeListener() {},
      };
      const info = { uuid: "test", name: "Test wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "test" };
      window.addEventListener("eip6963:requestProvider", () =>
        window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) })),
      );
    },
    [RPC!, me],
  );
  page.on("console", (m) => m.type() === "error" && console.log("page:", m.text()));
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/ethpq-${name}.png`, fullPage: true }));

  await page.goto("/?relay#/");
  await page.getByRole("navigation", { name: "Your apps" }).getByRole("link", { name: "Ethereum PQ" }).click();
  await expect(page.getByText(/^0x[0-9a-f]{64}$/)).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText(`Test wallet · Sepolia`)).toBeVisible({ timeout: 60_000 });
  await shot("1-connected");
  const setup = page.getByRole("button", { name: "Set up on Sepolia" });
  if (await setup.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await setup.click();
    await expect(page.getByText("Ready on Sepolia")).toBeVisible({ timeout: 300_000 });
  }
  await expect(page.getByRole("button", { name: "Send with the Dabao" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Add funds from your wallet").fill("0.01");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Added 0.01 ETH")).toBeVisible({ timeout: 120_000 });
  await shot("2-funded");

  // two calls in one: ETH to someone, and an approve on Sepolia's USDC (a proxy, verified on Sourcify)
  const BEEF = "0x000000000000000000000000000000000000bEEF";
  const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  await page.getByLabel("To").fill(BEEF);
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
  // the dev console's stand-in for a touch of PB1: it counts for the next request within 30 s (the board
  // bridge does one thing at a time, so not while the request waits)
  execFileSync(join(TIFFIN, "tools/board"), ["console", "press"]);
  await page.getByRole("button", { name: "Send with the Dabao" }).click();
  await expect(page.getByText("Sent 2 calls")).toBeVisible({ timeout: 300_000 });
  await expect(page.getByText("Sent.")).toBeVisible();
  await shot("4-sent");
  expect(BigInt(await rpc("eth_getBalance", BEEF, "latest"))).toBe(before + 10n ** 14n);
  const account = (await page.locator("code").filter({ hasText: /^0x[0-9a-fA-F]{40}$/ }).nth(1).textContent())!;
  const allowance = await rpc("eth_call", { to: USDC, data: "0xdd62ed3e" + account.slice(2).toLowerCase().padStart(64, "0") + BEEF.slice(2).toLowerCase().padStart(64, "0") }, "latest");
  expect(BigInt(allowance)).toBe(5n);
});
