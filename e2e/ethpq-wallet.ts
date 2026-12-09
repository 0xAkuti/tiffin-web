// SPDX-License-Identifier: Apache-2.0
// For the Ethereum PQ pages' tests on a real Dabao: a test chain (ETHPQ_RPC: anvil, a fork of Sepolia say)
// whose impersonated account plays a browser wallet (EIP-6963), and the page set up with it.
import { expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export const RPC = process.env.ETHPQ_RPC;
const TIFFIN = join(import.meta.dirname, "../../tiffin");

export async function rpc(method: string, ...params: unknown[]) {
  const r = await (await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (r.error) throw new Error(r.error.message);
  return r.result;
}

/** The dev console's stand-in for a touch of PB1: it counts for the next request within 30 s (the board
 * bridge does one thing at a time, so not while the request waits). */
export const press = () => execFileSync(join(TIFFIN, "tools/board"), ["console", "press"]);

/** A wallet in the page with a new account with 10 ETH on the test chain. */
export async function testWallet(page: Page): Promise<string> {
  const me = "0x" + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await rpc("anvil_setBalance", me, "0x8AC7230489E80000");
  await rpc("anvil_impersonateAccount", me);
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
  return me;
}

/** Opens the Ethereum PQ page, connects the wallet and sets the chain up. */
export async function openEthPq(page: Page, shot: (name: string) => Promise<unknown> = async () => undefined) {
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
}

export async function addFunds(page: Page, eth: string) {
  await page.getByLabel("Add funds from your wallet").fill(eth);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`Added ${eth} ETH`)).toBeVisible({ timeout: 120_000 });
}
