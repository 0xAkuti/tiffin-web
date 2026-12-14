// SPDX-License-Identifier: Apache-2.0
// For the Ethereum PQ pages' tests on a real Dabao: a browser wallet (EIP-6963) on a test chain (ETHPQ_RPC):
// on anvil (a fork of Sepolia, say) a new impersonated account; on a real network the account of the private
// key in ETHPQ_WALLET_KEY, whose transactions cast signs.
import { expect, type Page } from "@playwright/test";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";

export const RPC = process.env.ETHPQ_RPC;
const KEY = process.env.ETHPQ_WALLET_KEY;
/** Whether the chain is a real one (a key signs), not anvil. */
export const REAL = !!KEY;
const TIFFIN = join(import.meta.dirname, "../../tiffin");

export async function rpc(method: string, ...params: unknown[]) {
  const r = await (await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (r.error) throw new Error(r.error.message);
  return r.result;
}

/** The dev console's stand-in for a touch of PB1: it counts for the next request within 30 s (the board
 * bridge does one thing at a time, so not while the request waits). */
export const press = () => execFileSync(join(TIFFIN, "tools/board"), ["console", "press"]);

/** A wallet in the page: on anvil a new account with 10 ETH, on a real network ETHPQ_WALLET_KEY's. */
export async function testWallet(page: Page): Promise<string> {
  let me: string;
  if (KEY) {
    me = execFileSync("cast", ["wallet", "address", "--private-key", KEY], { encoding: "utf8" }).trim();
    await page.exposeFunction("signAndSend", async (tx: { to: string; value?: string; data?: string; maxFeePerGas?: string; maxPriorityFeePerGas?: string }) => {
      const n = (x: string) => BigInt(x).toString();
      // the fees the page asks for, as wallets take them
      const fees = tx.maxFeePerGas && tx.maxPriorityFeePerGas ? ["--gas-price", n(tx.maxFeePerGas), "--priority-gas-price", n(tx.maxPriorityFeePerGas)] : [];
      const args = ["send", "--async", "--rpc-url", RPC!, "--private-key", KEY, ...fees, tx.to, ...(tx.data && tx.data !== "0x" ? [tx.data] : []), ...(tx.value ? ["--value", n(tx.value)] : [])];
      return (await promisify(execFile)("cast", args, { maxBuffer: 1 << 24 })).stdout.trim();
    });
  } else {
    me = "0x" + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await rpc("anvil_setBalance", me, "0x8AC7230489E80000");
    await rpc("anvil_impersonateAccount", me);
  }
  await page.addInitScript(
    ([rpcUrl, account]) => {
      const provider = {
        async request({ method, params = [] }: { method: string; params?: unknown[] }) {
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [account];
          if (method === "wallet_switchEthereumChain") return null;
          const send = (window as unknown as { signAndSend?: (tx: unknown) => Promise<string> }).signAndSend;
          if (method === "eth_sendTransaction" && send) return send(params[0]);
          const r = await (await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
          if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
          return r.result;
        },
        on() {},
        removeListener() {},
      };
      const info = { uuid: "test", name: "Test wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><circle cx='8' cy='8' r='8' fill='%236b7280'/></svg>", rdns: "test" };
      window.addEventListener("eip6963:requestProvider", () =>
        window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) })),
      );
    },
    [RPC!, me],
  );
  return me;
}

/** Opens the Ethereum PQ page (or `app`'s, PQ Account's), connects the wallet and sets the chain up. */
export async function openEthPq(page: Page, shot: (name: string) => Promise<unknown> = async () => undefined, app = "Ethereum PQ") {
  await page.goto("/?relay#/");
  await page.getByRole("navigation", { name: "Your apps" }).getByRole("link", { name: app }).click();
  // the key first (it may still be made), then the wallet
  await page.getByRole("button", { name: "Connect", exact: true }).click({ timeout: 120_000 });
  await expect(page.getByText("Paid by Test wallet")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Sepolia").first()).toBeVisible();
  await shot("1-connected");
  const setup = page.getByRole("button", { name: "Set up on Sepolia" });
  if (await setup.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await setup.click();
    await expect(page.getByText("Ready on Sepolia")).toBeVisible({ timeout: 300_000 });
  }
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeVisible({ timeout: 60_000 });
}

export async function addFunds(page: Page, eth: string) {
  await page.getByRole("button", { name: "Add funds" }).click();
  const form = page.getByRole("dialog", { name: "Add funds" });
  await form.getByLabel("Amount").fill(eth);
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await expect(form.getByText(`Added ${eth} ETH`)).toBeVisible({ timeout: 120_000 });
  await form.getByRole("button", { name: "Done" }).click();
}

/** The chain's public node (what the page reads without a wallet) answered by the test chain. */
export async function publicNodeIsTestChain(page: Page) {
  await page.route(/publicnode\.com/, async (route) => {
    const r = await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: route.request().postData() });
    await route.fulfill({ status: r.status, body: await r.text(), headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
  });
}

/** The post-quantum account's address, as the page shows it. */
export const accountOf = async (page: Page) => (await page.locator(".hero [data-address]").first().getAttribute("data-address"))!;
