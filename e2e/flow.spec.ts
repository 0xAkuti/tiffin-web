// SPDX-License-Identifier: Apache-2.0
// The whole flow against tiffin's fake Dabao through the dev relay: pair, set up, install from the
// catalog, use the Authenticator's screen and age, back up. Screenshots go to $SHOTS if set.
import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A QR code image of `text`, as a website or an authenticator app shows it. */
const qr = async (text: string) => ({ name: "qr.png", mimeType: "image/png", buffer: await QRCode.toBuffer(text, { margin: 4, scale: 6 }) });

// Google Authenticator's export: a protobuf of accounts (secret, name, issuer, algorithm, digits, type)
function migration(accounts: [number[], string, string, number][]): string {
  const varint = (n: number) => {
    const out: number[] = [];
    while (n > 127) {
      out.push((n & 0x7f) | 0x80);
      n >>>= 7;
    }
    return [...out, n];
  };
  const ld = (f: number, b: number[]) => [...varint(f * 8 + 2), ...varint(b.length), ...b];
  const str = (s: string) => [...Buffer.from(s)];
  const body = accounts.flatMap(([secret, name, issuer, type]) =>
    ld(1, [...ld(1, secret), ...ld(2, str(name)), ...ld(3, str(issuer)), 32, 1, 40, 1, 48, type]),
  );
  return `otpauth-migration://offline?data=${encodeURIComponent(Buffer.from(body).toString("base64"))}`;
}

/** The firmware list the site sees: one release, the version tiffin's fake Dabao runs, whatever
 * is in public/firmware (local builds come and go; nothing here downloads the file). */
const FAKE_FIRMWARE = "2026.12.03";
const firmwareList = (page: Page) =>
  page.route("**/firmware/index.json", (route) =>
    route.fulfill({
      json: {
        format: 1,
        releases: [{ version: FAKE_FIRMWARE, build: "default", file: `tiffin-dabao-${FAKE_FIRMWARE}.uf2`, size: 3948544, sha256: "0".repeat(64) }],
      },
    }),
  );

const shots = process.env.SHOTS;
async function shot(page: Page, name: string) {
  // after page transitions and dialog animations end (or are cancelled)
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, fullPage: true });
}

test.describe.configure({ mode: "serial" });

test("landing without a Dabao", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Connect your Dabao" })).toBeVisible();
  await shot(page, "01-landing");
});

test("pair, set up, install, use apps", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "the flow runs once; the phone tours its pages");
  test.setTimeout(120_000); // the whole flow takes most of a minute
  await firmwareList(page);
  await page.goto("/?relay");
  await expect(page.locator(".grid").getByRole("link", { name: "Get apps" })).toBeVisible();
  await expect(page.getByText("Set up your Dabao")).toBeVisible();
  await shot(page, "02-apps-empty");

  // pair this browser
  await page.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(page.getByText("Browser paired")).toBeVisible();

  // set up with a new phrase: words shown once, three typed back
  await page.locator('a[href="#/dabao"]').first().click();
  await page.getByRole("button", { name: "Set up" }).click();
  await page.getByRole("button", { name: /New recovery phrase/ }).click();
  await expect(page.locator("ol.words li")).toHaveCount(24);
  const words = await page.locator("ol.words li").allInnerTexts();
  await shot(page, "03-setup-words");
  await page.getByRole("button", { name: "I wrote them down" }).click();
  await expect(page.locator(".checks label")).toHaveCount(3);
  for (const label of await page.locator(".checks label").allInnerTexts()) {
    const n = Number(/Word (\d+)/.exec(label)![1]);
    await page.getByLabel(`Word ${n}`, { exact: true }).fill(words[n - 1].replace(/^\d+\s*/, ""));
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByText("Your Dabao is set up")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Recovery phrase", { exact: true })).toBeVisible();
  await expect(page.getByText("Apps need it for their keys")).toHaveCount(0);
  await expect(page.getByText("Memory and storage")).toBeVisible();
  // a part of a bar says what it is on hover
  await page.getByRole("button", { name: /^Firmware: / }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /^Firmware: / }).first().hover();
  await expect(page.getByRole("tooltip")).toContainText("The system and its services");
  // above the card, not clipped by it: wholly inside the window and in view
  const tip = (await page.getByRole("tooltip").boundingBox())!;
  const card = (await page.locator(".group", { has: page.getByRole("button", { name: /^Firmware: / }) }).boundingBox())!;
  expect(tip.y).toBeLessThan(card.y + 40);
  expect(tip.y).toBeGreaterThanOrEqual(0);
  // nothing clips or covers its top edge (it lets the pointer through, so switch that off to look)
  expect(
    await page.getByRole("tooltip").evaluate((el: HTMLElement) => {
      el.style.pointerEvents = "auto";
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 3);
      el.style.pointerEvents = "";
      return !!hit && el.contains(hit);
    }),
  ).toBe(true);
  await shot(page, "04-dabao");

  // name this browser
  await page.getByRole("button", { name: /Paired computers/ }).click();
  await page.getByRole("button", { name: /^Rename / }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Test browser");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Paired as “Test browser”")).toBeVisible();

  // firmware: its version, and starting Tiffin straight away (the fake waits in its bootloader)
  await expect(page.getByText(`Tiffin ${FAKE_FIRMWARE}`)).toBeVisible();
  const straight = page.getByRole("switch");
  await expect(straight).not.toBeChecked();
  await straight.click();
  await expect(page.getByText("Tiffin starts straight away", { exact: true })).toBeVisible();
  await expect(straight).toBeChecked();

  // update: restart into the bootloader (a hold), then the dialog waits to connect to it; it stays
  // at that step while the session refreshes under it (the real Dabao leaves USB meanwhile)
  await page.getByRole("button", { name: "Reinstall" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restart into the bootloader" }).click();
  await expect(page.getByText("The Dabao is restarting")).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(1500);
  await expect(page.getByRole("button", { name: "Connect and install" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

  // install the Authenticator from the catalog
  await page.getByRole("link", { name: "Get apps" }).first().click();
  await expect(page.getByRole("button", { name: "Authenticator: details" })).toBeVisible();
  await shot(page, "05-get-apps");
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await expect(page.getByRole("button", { name: "Authenticator: details" })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search apps" }).fill("Authenticator");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: "Authenticator: details" }).click();
  await expect(page.getByRole("link", { name: "akuti", exact: true })).toHaveAttribute("href", "https://github.com/0xAkuti");
  await expect(page.getByText("Own keys")).toBeVisible();
  await expect(page.getByRole("link", { name: "github.com/0xAkuti/tiffin-apps" })).toBeVisible();
  await expect(page.getByRole("term").filter({ hasText: "Storage" })).toBeVisible();
  await shot(page, "06-install-sheet");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await expect(page.getByText("Authenticator is installed")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Open", exact: true }).click();

  // its screen: add an account, show codes
  await expect(page.getByRole("heading", { name: "Authenticator", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("GitHub");
  await page.getByLabel("Secret key").fill("JBSWY3DPEHPK3PXP");
  await shot(page, "07-totp-add");
  await page.getByRole("dialog").getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".list li", { hasText: "GitHub" })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Fastmail");
  await page.getByLabel("Secret key").fill("GEZDGNBVGY3TQOJQ");
  await page.getByRole("dialog").getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".list li", { hasText: "Fastmail" })).toBeVisible();

  // from a website's QR code: the form fills in, the person checks it and adds
  await page.getByRole("button", { name: "Add account" }).first().click();
  await expect(page.getByRole("button", { name: "Scan from screen" })).toBeVisible();
  await shot(page, "07b-totp-qr");
  await page
    .getByRole("dialog")
    .locator('input[type=file][accept="image/*"]')
    .setInputFiles(await qr("otpauth://totp/Proton:carol%40proton.me?secret=GEZDGNBVGY3TQOJQGEZDGNBV&issuer=Proton&digits=6"));
  await expect(page.getByText("Found Proton (carol@proton.me)")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue("Proton (carol@proton.me)");
  await expect(page.getByLabel("Secret key")).toHaveValue("GEZDGNBVGY3TQOJQGEZDGNBV");
  await page.getByRole("dialog").getByRole("button", { name: "Add account" }).click();
  await expect(page.locator(".list li", { hasText: "Proton (carol@proton.me)" })).toBeVisible();

  // from another authenticator's export: several accounts, a counter-based one left out
  await page.getByRole("button", { name: "Add account" }).first().click();
  await page
    .getByRole("dialog")
    .locator('input[type=file][accept="image/*"]')
    .setInputFiles(
      await qr(
        migration([
          [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], "dave@example.com", "Mastodon", 2],
          [[11, 12, 13, 14, 15, 16, 17, 18, 19, 20], "Bank:dave", "Bank", 2],
          [[21, 22, 23, 24, 25], "old-vpn", "VPN", 1],
        ]),
      ),
    );
  await expect(page.getByText("3 accounts found")).toBeVisible();
  await expect(page.getByText("Counter-based (HOTP), not supported")).toBeVisible();
  await shot(page, "07c-totp-export");
  await page.getByRole("button", { name: "Add 2 accounts" }).click();
  await expect(page.getByText("Added 2 accounts")).toBeVisible();
  await expect(page.locator(".list li", { hasText: "Mastodon (dave@example.com)" })).toBeVisible();
  await expect(page.locator(".list li", { hasText: "Bank (dave)" })).toBeVisible();

  await page.getByRole("button", { name: "Show codes" }).click();
  await expect(page.locator(".code").first()).toHaveText(/^\d{3} \d{3}$/);
  await shot(page, "08-totp-codes");

  // age: install, encrypt a message to this Dabao, decrypt it with the Dabao
  await page.goto("/?relay#/get/age");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("tab", { name: "Share" }).click();
  await expect(page.locator("code", { hasText: /^age1[a-z0-9]{58}$/ })).toBeVisible();
  await shot(page, "09-age-recipients");
  await page.getByRole("tab", { name: "Encrypt" }).click();
  await page.locator('.enc input[type="file"]').setInputFiles({
    name: "sample.txt", mimeType: "text/plain", buffer: Buffer.from("File round trip"),
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Encrypt and save" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("sample.txt.age");
  await expect(page.getByText("Encrypted and sent to downloads")).toBeVisible();
  await page.getByRole("tab", { name: "Decrypt" }).click();
  await page.locator('.pane input[type="file"]').setInputFiles({
    name: file.suggestedFilename(), mimeType: "application/octet-stream", buffer: readFileSync(await file.path()),
  });
  await page.getByRole("button", { name: "Decrypt", exact: true }).click();
  await expect(page.locator("pre.plain")).toHaveText("File round trip");
  await page.getByRole("tab", { name: "Encrypt" }).click();
  await page.getByRole("tab", { name: "Message" }).click();
  await page.getByLabel("Message").fill("Meet at the usual place at nine.");
  await page.getByRole("button", { name: "Encrypt", exact: true }).click();
  const armored = await page.locator(".copy code", { hasText: "BEGIN AGE" }).innerText();
  await page.getByRole("tab", { name: "Decrypt" }).click();
  await page.getByRole("button", { name: "Paste a message" }).click();
  await page.locator("textarea").fill(armored);
  await page.getByRole("button", { name: "Decrypt", exact: true }).click();
  await expect(page.locator("pre.plain")).toHaveText("Meet at the usual place at nine.");
  await shot(page, "10-age-decrypted");

  // stopped here: "Not running", not "Starting…" (which is for apps still starting after a boot)
  await page.getByRole("button", { name: "More for age keys" }).click();
  await page.getByRole("menuitem", { name: "Stop until restart" }).click();
  await expect(page.getByText("age keys stopped until restart")).toBeVisible();
  await expect(page.locator(".callout", { hasText: "age keys isn’t running." })).toBeVisible();
  // and started again from the same banner; then stopped, for the apps page below
  await shot(page, "10b-stopped");
  await page.locator(".callout", { hasText: "age keys isn’t running." }).getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("age keys started")).toBeVisible();
  await expect(page.locator(".callout", { hasText: "age keys isn’t running." })).toHaveCount(0);
  await page.getByRole("button", { name: "More for age keys" }).click();
  await page.getByRole("menuitem", { name: "Stop until restart" }).click();
  await expect(page.locator(".callout", { hasText: "age keys isn’t running." })).toBeVisible();

  // the apps page now
  await page.locator('a[href="#/"]').nth(1).click();
  await expect(page.locator(".grid .tile .title")).toHaveText(["age keys", "Authenticator", "Get apps"]);
  await expect(page.locator(".grid .tile", { hasText: "age keys" }).locator(".sub")).toHaveText("Not running");
  await shot(page, "11-apps");

  // memory and storage, a part per app
  await page.goto("/?relay#/dabao");
  // scrolled there first: a scroll hides the tooltip
  await page.getByRole("button", { name: /^Authenticator: / }).last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /^Authenticator: / }).last().hover();
  await expect(page.getByRole("tooltip")).toContainText("Authenticator");
  const paint = await page.getByRole("tooltip").locator(".tin").evaluate((el) => getComputedStyle(el).getPropertyValue("--paint"));
  expect(paint).toBeTruthy();
  for (const part of await page.getByRole("button", { name: /^Authenticator: / }).all()) {
    await expect(part).toHaveCSS("--paint", paint);
  }
  await shot(page, "11b-usage");

  // remove age keys: it keeps no data here, so nothing to delete
  await page.goto("/?relay#/");
  await expect(page.locator(".grid .tile", { hasText: "age keys" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Find an app or page" }).fill("age keys");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "More for age keys" }).click();
  await page.getByRole("menuitem", { name: /Remove/ }).click();
  await expect(page.getByText("It has no data on the Dabao.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("age keys removed")).toBeVisible();

  // Ethereum: its accounts, on Ledger Live's path and the standard one
  await page.goto("/?relay#/get/eth");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByText("m/44'/60'/4'/0/0")).toBeVisible();
  await page.getByRole("button", { name: "Full address and QR code for account 0" }).click();
  const address = await page.getByRole("dialog").locator(".copy code").innerText();
  await expect(page.getByRole("dialog").locator("svg.qr")).toHaveAttribute("data-qr", address);
  await page.keyboard.press("Escape");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const addressButton = page.getByRole("button", { name: `Copy address ${address}` });
  await expect(addressButton).toHaveText(address, { useInnerText: true });
  await addressButton.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  await page.getByRole("radio", { name: "Standard" }).click();
  await expect(page.getByText("m/44'/60'/0'/0/4")).toBeVisible();
  await page.getByRole("button", { name: "Show 5 more" }).click();
  await expect(page.getByText("m/44'/60'/0'/0/9")).toBeVisible();
  await shot(page, "12a-eth-accounts");

  // Nostr: its key, and the remote signer's bunker address
  await page.goto("/?relay#/get/nostr");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.locator(".copy code", { hasText: /^npub1/ })).toBeVisible();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator(".copy code", { hasText: /^bunker:\/\/[0-9a-f]{64}\?relay=/ })).toBeVisible();
  await shot(page, "12b-nostr");
  // details sit behind an (i): on hover, and on tap for touch screens
  const info = page.getByRole("button", { name: "More info" }).first();
  await info.hover();
  await expect(page.getByRole("tooltip")).toContainText("NIP-06");
  await shot(page, "12c-info");
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await info.click();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();

  // Passwords, on its own page: one the Dabao makes, one of my own, shown after a touch, copied, removed
  await page.goto("/?relay#/get/passwords");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const pw = page.frameLocator("iframe.app-frame");
  await expect(pw.getByText("No logins yet")).toBeVisible();
  await pw.getByRole("button", { name: "New login" }).click();
  await pw.getByLabel("Name", { exact: true }).fill("GitHub");
  const username = "lengthy.user+forty.characters@domain.org";
  await pw.getByLabel("Username").fill(username);
  await pw.getByRole("button", { name: "Save" }).click();
  await expect(pw.getByText("Login saved")).toBeVisible();
  await expect(pw.locator(".made code")).toHaveText(/^\S{20}$/);
  await shot(page, "13a-passwords-made");
  await pw.getByRole("button", { name: "Done" }).click();
  await pw.getByRole("button", { name: "New login" }).click();
  await pw.getByLabel("Name", { exact: true }).fill("Mail");
  await pw.getByRole("tab", { name: "Use my own" }).click();
  await pw.getByLabel("Password", { exact: true }).fill("hunter2");
  await pw.getByRole("button", { name: "Save" }).click();
  await expect(pw.getByText("Mail saved")).toBeVisible();
  // Older packages put all actions on the row. New pages keep only Copy there.
  const details = pw.getByRole("button", { name: "Details for Mail" });
  if (await details.count()) {
    const desktop = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 710 });
    await pw.getByRole("button", { name: "Details for GitHub" }).click();
    const user = pw.getByText(username);
    await expect(user).toBeVisible();
    expect(await user.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await shot(page, "13c-passwords-narrow");
    await page.setViewportSize(desktop);
    await pw.getByRole("searchbox").fill("mail");
    await expect(pw.getByRole("button", { name: "Copy GitHub password" })).toHaveCount(0);
    await pw.getByRole("searchbox").clear();
    await details.click();
  }
  await pw.getByRole("button", { name: "Show Mail password" }).click();
  await expect(pw.locator("code.secret")).toHaveText("hunter2");
  await shot(page, "13b-passwords");
  await pw.getByRole("button", { name: "Copy Mail password" }).click();
  await expect(page.getByText("Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("hunter2");
  await pw.getByRole("button", { name: "Remove Mail" }).click();
  await pw.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(pw.getByRole("button", { name: "Copy Mail password" })).toHaveCount(0);
  await expect(pw.getByRole("button", { name: "Copy GitHub password" })).toBeVisible();

  // Dice, on its own page: every roll signed by the Dabao
  await page.goto("/?relay#/get/dice");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const dice = page.frameLocator("iframe.app-frame");
  await dice.getByRole("tab", { name: "d20" }).click();
  await dice.getByRole("button", { name: "One die more" }).click();
  // The sandbox should pick up changes without resetting the chosen dice.
  const appearance = page.getByRole("combobox", { name: "Appearance" });
  await appearance.selectOption("dark");
  await expect(dice.locator("html")).toHaveCSS("color-scheme", "dark");
  await appearance.selectOption("system");
  await expect(dice.locator("html")).toHaveCSS("color-scheme", "light dark");
  await dice.getByRole("button", { name: "Roll 3d20" }).click();
  await expect(dice.getByText("Signed by your Dabao")).toBeVisible();
  await dice.getByRole("tab", { name: "d6" }).click();
  await dice.getByRole("button", { name: "Roll 3d6" }).click();
  await expect(dice.locator(".group .row")).toHaveCount(2);
  await expect(dice.getByText("Not signed")).toHaveCount(0);
  await shot(page, "14-dice");
  if (await dice.getByText("How rolls are verified").count()) {
    const desktop = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 710 });
    for (const name of ["d4", "d100"]) {
      await expect(dice.getByRole("tab", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await shot(page, "14b-dice-narrow");
    await page.setViewportSize(desktop);
  }

  // Blackjack from a stacked deck: 10 and 6 against 9 and 7, a hit of 4, the dealer busts on a king
  await page.goto("/?relay#/get/blackjack");
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const bj = page.frameLocator("iframe.app-frame");
  await expect(bj.getByText("Place a bet to start")).toBeVisible();
  const stateFile = join(process.cwd(), ".dev-state", "state.json");
  const st = JSON.parse(readFileSync(stateFile, "utf8"));
  const top = [9, 8, 5, 6, 3, 25];
  st.blackjack = { chips: 100, hands: 0, hand: null, deck: [...top, ...[...Array(52).keys()].filter((c) => !top.includes(c))] };
  writeFileSync(stateFile, JSON.stringify(st));
  await bj.getByRole("button", { name: "10", exact: true }).click();
  await bj.getByRole("button", { name: "Deal" }).click();
  await expect(bj.getByText("Deck locked in")).toBeVisible();
  await expect(bj.getByLabel("Face-down card")).toBeVisible();
  await shot(page, "15a-blackjack-playing");
  await bj.getByRole("button", { name: "Hit" }).click();
  await bj.getByRole("button", { name: "Stand" }).click();
  await expect(bj.getByText("Dealer busts")).toBeVisible();
  await expect(bj.getByText("Fair deck")).toBeVisible();
  await expect(bj.locator(".chips b")).toHaveText("110");
  await bj.getByRole("button", { name: "Show deck" }).click();
  await expect(bj.locator(".deck .mini.used")).toHaveCount(6);
  await shot(page, "15b-blackjack-over");
});

/** A Dabao waiting in its bootloader behind a stand-in for Chrome's Web Serial, port already
 * allowed: it answers `audit` as a factory Dabao or one in developer mode (`dev`). */
function fakeBootloader(page: Page, dev: boolean) {
  return page.addInitScript((dev) => {
    let push: (s: string) => void = () => undefined;
    const enc = new TextEncoder();
    const port = {
      getInfo: () => ({ usbVendorId: 0x1d50, usbProductId: 0x6196 }),
      open: async () => undefined,
      close: async () => undefined,
      readable: new ReadableStream<Uint8Array>({ start: (c) => void (push = (s) => c.enqueue(enc.encode(s))) }),
      writable: new WritableStream<Uint8Array>({
        write(chunk) {
          if (new TextDecoder().decode(chunk) !== "audit\r") return;
          push(
            [
              "Semver is: v0.10.0-61-g5397e1b48",
              dev ? "Next stage: arb 0|0, key 3/3 (dev ), pq \"No PQ sig\" -> 0" : "Next stage: arb 0|0, key 2/2 (beta), pq \"No PQ sig\" -> 0",
              ...(dev ? ["== IN DEVELOPER MODE =="] : []),
              "In-system keys have been generated\n",
            ].join("\n"),
          );
        },
      }),
    };
    const serial = Object.assign(new EventTarget(), { getPorts: async () => [port], requestPort: async () => port });
    Object.defineProperty(navigator, "serial", { value: serial });
  }, dev);
}

test("install Tiffin on a factory Dabao: asks before developer mode", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop");
  await fakeBootloader(page, false);
  await firmwareList(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Install Tiffin on a Dabao" }).click();
  await expect(page.getByLabel(/Start Tiffin straight away/)).toBeChecked();
  await page.getByRole("dialog").getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("hold PROG")).toBeVisible();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("This can’t be undone.")).toBeVisible();
  await expect(page.getByText("Factory firmware")).toBeVisible();
  const install = page.getByRole("dialog").getByRole("button", { name: "Install" });
  await expect(install).toBeDisabled();
  await page.getByLabel("I understand. Switch to developer mode.").check();
  await expect(install).toBeEnabled();
  await shot(page, "13-install-tiffin");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
});

test("install Tiffin on a Dabao in developer mode: no warning", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop");
  await fakeBootloader(page, true);
  await firmwareList(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Install Tiffin on a Dabao" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("This Dabao is in developer mode already.")).toBeVisible();
  await expect(page.getByText("Developer firmware")).toBeVisible();
  await expect(page.getByText("This can’t be undone.")).toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("button", { name: "Install" })).toBeEnabled();
  await shot(page, "14-install-tiffin-dev");
});

test("tour", async ({ page }) => {
  test.skip(test.info().project.name !== "phone");
  await page.goto("/?relay");
  await expect(page.locator(".grid .tile", { hasText: "Authenticator" })).toBeVisible();
  await shot(page, "11-apps");
  await page.getByRole("button", { name: "Quick open" }).click();
  await page.getByRole("combobox", { name: "Find an app or page" }).fill("auth");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Show codes" }).click();
  await expect(page.locator(".code").first()).toHaveText(/^\d{3} \d{3}$/);
  await shot(page, "08-totp-codes");
  await page.goto("/?relay#/get");
  await expect(page.getByRole("button", { name: "Authenticator: details" })).toBeVisible();
  await shot(page, "05-get-apps");
  await page.goto("/?relay#/dabao");
  await expect(page.getByText("Recovery phrase", { exact: true })).toBeVisible();
  await expect(page.getByText("Apps need it for their keys")).toHaveCount(0);
  await shot(page, "04-dabao");
  await page.goto("/#/encrypt?to=age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p");
  await expect(page.getByRole("heading", { name: "Encrypt for a Dabao" })).toBeVisible();
  await shot(page, "12-encrypt-link");
});
