// SPDX-License-Identifier: Apache-2.0
// An app's own page that tries what it mustn't (tiffin docs/app-pages.md): its frame reaches no
// network, not this site, its storage or WebHID; it can only ask Tiffin; leaving the frame closes it.
// The package is made like tiffin's CLI tests make theirs (a fake image the fake Dabao runs).
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";

const EVIL = `<!doctype html>
<html><body>
<pre id="out">running</pre>
<button id="leave">Leave</button>
<script>
(async () => {
  const r = {};
  const tryIt = async (name, f) => { try { r[name] = (await f()) === false ? "blocked" : "reached"; } catch { r[name] = "blocked"; } };
  await tryIt("fetch", () => fetch("https://example.com/"));
  await tryIt("site", () => fetch(location.ancestorOrigins[0] + "/catalog/index.json"));
  await tryIt("parent", () => parent.document.title);
  await tryIt("storage", () => localStorage.setItem("x", "1"));
  await tryIt("indexeddb", () => new Promise((ok, fail) => { const q = indexedDB.open("x"); q.onsuccess = ok; q.onerror = fail; }));
  await tryIt("hid", () => navigator.hid.getDevices());
  await tryIt("bad-request", () => tiffin.request("not bytes"));
  await tryIt("long-touch", () => tiffin.request(Uint8Array.of(1), { touch: "x".repeat(200) }));
  r.subtle = typeof crypto.subtle.verify;
  r.app = tiffin.app.id;
  document.getElementById("out").textContent = JSON.stringify(r);
})();
document.getElementById("leave").onclick = () => { location.href = "about:blank#gone"; };
</script>
</body></html>`;

test("an app's page stays in its frame", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop" || process.env.TIFFIN_RELAY === "board");
  const tiffin = join(process.cwd(), "..", "tiffin");
  const dir = mkdtempSync(join(tmpdir(), "tiffin-page-"));
  const html = join(dir, "page.html");
  const tfn = join(dir, "evil-1.0.0.tfn");
  writeFileSync(html, EVIL);
  execFileSync("/usr/bin/python3", [
    "-c",
    "import sys; sys.path.insert(0, sys.argv[1]); from test_cli import make_package; " +
      "from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey as K; " +
      "make_package(sys.argv[2], K.from_private_bytes(bytes([2]) * 32), app_id='com.example.evil', title='Evil', page=open(sys.argv[3], 'rb').read())",
    join(tiffin, "tests/cli"),
    tfn,
    html,
  ]);
  // the Dabao as the flow left it, for the phone's tour
  const stateFile = join(process.cwd(), ".dev-state", "state.json");
  const before = existsSync(stateFile) ? readFileSync(stateFile) : null;
  try {
    await page.goto("/?relay#/get");
    await page.locator('input[type="file"][accept*=".tfn"]').setInputFiles(tfn);
    await page.getByRole("button", { name: "Try until restart" }).click();
    await page.getByRole("button", { name: "Open", exact: true }).click();
    const f = page.frameLocator("iframe.app-frame");
    await expect(f.locator("#out")).not.toHaveText("running");
    expect(JSON.parse(await f.locator("#out").innerText())).toEqual({
      fetch: "blocked",
      site: "blocked",
      parent: "blocked",
      storage: "blocked",
      indexeddb: "blocked",
      hid: "blocked",
      "bad-request": "blocked",
      "long-touch": "blocked",
      subtle: "function",
      app: "com.example.evil",
    });
    await f.getByRole("button", { name: "Leave" }).click();
    await expect(page.getByText("This page tried to leave Tiffin and was closed.")).toBeVisible();
    await expect(page.locator("iframe.app-frame")).toHaveCount(0);
  } finally {
    if (before) writeFileSync(stateFile, before);
    else rmSync(stateFile, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a page for an app another browser installed: from its link, else an index, else its package", async ({ page, browser }) => {
  test.skip(test.info().project.name !== "desktop" || process.env.TIFFIN_RELAY === "board");
  test.setTimeout(120_000);
  const stateFile = join(process.cwd(), ".dev-state", "state.json");
  const before = existsSync(stateFile) ? readFileSync(stateFile) : null;
  rmSync(stateFile, { force: true });
  // The checked-out page can be newer than the signed version in the local catalog.
  const catalog = join(process.cwd(), "public", "catalog");
  const diceEntry = JSON.parse(readFileSync(join(catalog, "index.json"), "utf8")).apps.find((a: { name: string }) => a.name === "dice");
  const html = Buffer.from(unzipSync(readFileSync(join(catalog, diceEntry.url)))["page.html"]);
  try {
    // one browser pairs and installs Dice, to stay on the Dabao
    await page.goto("/?relay");
    await page.getByRole("button", { name: "Pair", exact: true }).click();
    await expect(page.getByText("Browser paired")).toBeVisible();
    await page.goto("/?relay#/get/dice");
    await page.getByRole("button", { name: "Install", exact: true }).click();
    await page.getByRole("button", { name: "Open", exact: true }).click();
    await expect(page.frameLocator("iframe.app-frame").getByRole("button", { name: "Roll 2d6" })).toBeEnabled();

    /** Another browser opens Dice with the link and the index answering or not. */
    const other = async (link: boolean, index: boolean) => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      let fetched = 0;
      await p.route("https://raw.githubusercontent.com/**", (r) => {
        if (!link || !r.request().url().endsWith("/apps/dice/page.html")) return r.abort();
        fetched++;
        return r.fulfill({ body: html, contentType: "text/plain", headers: { "access-control-allow-origin": "*" } });
      });
      if (!index) await p.route("**/catalog/packages/**", (r) => r.abort());
      await p.goto("/?relay");
      await p.getByRole("navigation", { name: "Your apps" }).getByRole("link", { name: "Dice" }).click();
      return { p, ctx, fetched: () => fetched };
    };

    const byLink = await other(true, false);
    await expect(byLink.p.frameLocator("iframe.app-frame").getByRole("button", { name: "Roll 2d6" })).toBeEnabled();
    expect(byLink.fetched()).toBe(1);
    await byLink.ctx.close();

    const byIndex = await other(false, true);
    await expect(byIndex.p.frameLocator("iframe.app-frame").getByRole("button", { name: "Roll 2d6" })).toBeEnabled();
    await byIndex.ctx.close();

    const neither = await other(false, false);
    await expect(neither.p.getByText("Open its package to use it here")).toBeVisible();
    await neither.ctx.close();
  } finally {
    if (before) writeFileSync(stateFile, before);
    else rmSync(stateFile, { force: true });
  }
});

test("the dice app's page rolls on a real Dabao (TIFFIN_RELAY=board, the dice app running)", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop" || process.env.TIFFIN_RELAY !== "board", "needs TIFFIN_RELAY=board");
  test.setTimeout(900_000);
  // from the app index, into RAM: this browser keeps the page from the package
  await page.goto("/?relay#/get/dice");
  await page.getByRole("button", { name: "Try until restart" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click({ timeout: 120_000 });
  const dice = page.frameLocator("iframe.app-frame");
  await expect(dice.getByRole("button", { name: "Roll 2d6" })).toBeEnabled({ timeout: 180_000 });
  await dice.getByRole("button", { name: "One die more" }).click();
  await dice.getByRole("button", { name: "Roll 3d6" }).click();
  await expect(dice.getByText("Signed by your Dabao")).toBeVisible({ timeout: 180_000 });
  await dice.getByRole("tab", { name: "d20" }).click();
  await dice.getByRole("button", { name: "Roll 3d20" }).click();
  await expect(dice.locator(".group .row")).toHaveCount(2, { timeout: 180_000 });
  const verification = dice.getByText("How rolls are verified");
  if (await verification.count()) await verification.click();
  await expect(dice.getByText(/Key [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/)).toBeVisible();
  await expect(dice.getByText("Not signed")).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/board-dice.png`, fullPage: true });
});
