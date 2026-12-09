// SPDX-License-Identifier: Apache-2.0
// WalletConnect with a real app: WalletConnect's own sample dapp (react-app.walletconnect.com, their SDK)
// pairs with this page's wallet side through the real relay. Needs WC_PROJECT_ID; the Ethereum PQ page's
// test also a real Dabao and a test chain (TIFFIN_RELAY=board, ETHPQ_RPC; e2e/ethpq-wallet.ts) and the
// project ID in VITE_WC_PROJECT_ID (.env.local).
import { expect, test, type Page } from "@playwright/test";
import { WalletConnect, type Proposal, type Request } from "../src/lib/tiffin/walletconnect";
import { accountOf, addFunds, openEthPq, press, REAL, RPC, rpc, testWallet } from "./ethpq-wallet";

const PROJECT = process.env.WC_PROJECT_ID;
const DAPP = "https://react-app.walletconnect.com";

test.skip(!PROJECT, "needs WC_PROJECT_ID");

/** The dapp's wc: link for Sepolia, from its "Copy link". */
async function dappLink(page: Page): Promise<string> {
  // what the page copies
  await page.addInitScript(() => {
    const w = window as unknown as { copied: string };
    w.copied = "";
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void (w.copied = t), readText: async () => w.copied } });
  });
  await page.goto(DAPP);
  await page.getByText("Ethereum Sepolia").click();
  await page.getByRole("button", { name: "Connect" }).click();
  let link = "";
  await expect
    .poll(async () => {
      await page.getByText("Copy link").click();
      return (link = await page.evaluate(() => (window as unknown as { copied: string }).copied));
    }, { timeout: 20_000 })
    .toMatch(/^wc:[0-9a-f]{64}@2\?/);
  return link;
}

test("pairs with WalletConnect's sample dapp and answers it", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  const account = "0x37E4217190B8D6Bf0F6294cE2bd1cC2dE0bBb08A";
  const m = new Map<string, string>();
  const wc = new WalletConnect({
    projectId: PROJECT!,
    account,
    metadata: { name: "Tiffin test", description: "", url: "https://example.com", icons: [] },
    methods: ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4"],
    events: ["chainChanged", "accountsChanged"],
    storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) },
  });
  const proposal = new Promise<Proposal>((r) => (wc.onProposal = r));
  const requests: Request[] = [];
  wc.onRequest = (r) => requests.push(r);
  try {
    await wc.pair(await dappLink(page));
    const p = await proposal;
    expect(p.chains).toContain(11155111);
    await wc.approve(p, [11155111]);
    // the dapp shows the account
    await expect(page.getByText(/0x37E4/i).first()).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: test.info().outputPath("connected.png"), fullPage: true });

    // its personal_sign test asks us to sign
    await page.getByRole("button", { name: "personal_sign" }).first().click();
    await expect.poll(() => requests.length, { timeout: 30_000 }).toBeGreaterThan(0);
    const r = requests[0];
    expect(r).toMatchObject({ method: "personal_sign", chainId: 11155111 });
    await wc.respond(r, "0x00" + "ab".repeat(7740));
    await expect(page.getByText(/personal_sign/).last()).toBeVisible();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: test.info().outputPath("signed.png"), fullPage: true });
    console.log((await page.locator("body").innerText()).slice(0, 1500));
  } finally {
    wc.close();
  }
});

test("the Ethereum PQ page signs and sends for the sample dapp with the Dabao", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop" || !RPC || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board and ETHPQ_RPC");
  test.setTimeout(600_000);
  page.on("console", (m) => m.type() === "error" && console.log("page:", m.text()));
  const shot = async (p: Page, name: string) => process.env.SHOTS && (await p.screenshot({ path: `${process.env.SHOTS}/wc-${name}.png`, fullPage: true }));
  await testWallet(page);
  await openEthPq(page);
  await addFunds(page, REAL ? "0.0003" : "0.01");
  const account = await accountOf(page);

  const dapp = await context.newPage();
  // on a fork the dapp reads the chain from it too
  if (!REAL) await dapp.route(/rpc\.walletconnect\.(org|com)/, async (route) => {
    const r = await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: route.request().postData() ?? "" });
    await route.fulfill({ status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: await r.text() });
  });
  dapp.on("request", (r) => r.method() === "POST" && !/walletconnect\.(org|com)/.test(r.url()) && console.log("dapp POST", r.url()));
  const link = await dappLink(dapp);
  await page.getByRole("button", { name: "Connect app" }).first().click();
  const connect = page.getByRole("dialog", { name: "Connect app" });
  await connect.getByLabel("Its link").fill(link);
  await connect.getByRole("button", { name: "Connect", exact: true }).click();
  // what apps ask opens in a sheet
  const proposal = page.getByRole("dialog").filter({ hasText: "Wants to connect" });
  await expect(proposal).toBeVisible({ timeout: 30_000 });
  await shot(page, "1-proposal");
  await proposal.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText(/^Connected to /)).toBeVisible({ timeout: 30_000 });
  await expect(dapp.getByText(account.slice(0, 10)).first()).toBeVisible({ timeout: 30_000 });
  await shot(dapp, "2-dapp-connected");

  // a message: the request shows on the page, the Dabao signs it
  await dapp.getByRole("button", { name: "personal_sign" }).click();
  const request = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: /^Approve/ }) });
  await expect(request).toBeVisible({ timeout: 30_000 });
  await expect(request.getByText("Sign a message")).toBeVisible();
  await shot(page, "3-request");
  press();
  await request.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText(/^Signed for /)).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Done" }).click();
  await expect(dapp.getByText(account).first()).toBeVisible({ timeout: 30_000 });
  await shot(dapp, "4-dapp-signed");
  // the dapp checks it with the account's isValidSignature (EIP-1271), once the account exists
  if (await rpc("eth_getCode", account, "latest") !== "0x") expect(await dapp.locator("body").innerText()).toMatch(/valid\s+true/);
  await dapp.mouse.click(5, 5);

  // a transaction: sent from the account by the page's wallet
  const before = BigInt(await rpc("eth_getTransactionCount", account, "latest"));
  await dapp.getByRole("button", { name: "eth_sendTransaction" }).click();
  await dapp.waitForTimeout(3000);
  await shot(dapp, "5-dapp-tx");
  await expect(request).toBeVisible({ timeout: 30_000 });
  await shot(page, "5-request-tx");
  press();
  await request.getByRole("button", { name: "Approve", exact: true }).click();
  // the sheet shows how it goes, then what was sent
  await expect(page.getByRole("dialog").getByText("Check on the chain")).toBeVisible();
  await expect(page.getByText(/^Sent for /)).toBeVisible({ timeout: 300_000 });
  await expect(page.getByRole("link", { name: "View transaction" })).toBeVisible();
  await shot(page, "6-sent");
  await page.getByRole("button", { name: "Done" }).click();
  await shot(dapp, "6-dapp-sent");
  await expect.poll(() => rpc("eth_getCode", account, "latest"), { timeout: 30_000 }).not.toBe("0x");
  await expect.poll(async () => BigInt(await rpc("eth_getTransactionCount", account, "latest")), { timeout: 30_000 }).toBeGreaterThanOrEqual(before);
  await dapp.mouse.click(5, 5);

  // two transactions from the app go in one operation, with one touch
  for (const n of ["Send a transaction", "2 transactions"]) {
    await dapp.getByRole("button", { name: "eth_sendTransaction" }).click();
    await expect(request.getByText(n)).toBeVisible({ timeout: 30_000 });
    await dapp.mouse.click(5, 5);
  }
  await shot(page, "7-two-requests");
  press();
  await request.getByRole("button", { name: "Approve 2" }).click();
  await expect(page.getByText(/^Sent for /)).toBeVisible({ timeout: 300_000 });
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await shot(page, "8-sent-together");
});
