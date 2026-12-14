// SPDX-License-Identifier: Apache-2.0
// The core against the tiffin CLI's fake Dabao: the same device model the CLI's tests use.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Encrypter, Decrypter } from "age-encryption";
import { hex } from "../src/lib/tiffin/bytes";
import { Tiffin, type TouchPrompt } from "../src/lib/tiffin/core";
import { Package } from "../src/lib/tiffin/package";
import { resetPrefs } from "../src/lib/tiffin/prefs";
import { AgeApp } from "../src/lib/tiffin/age";
import { APPS, HAVE_APPS, HAVE_TIFFIN, fakeAge, fakeDabao, memoryKeys } from "./fake";

// The newest build of a package, so app version bumps don't break these tests.
const pkg = (name: string) => {
  const file = readdirSync(APPS)
    .filter((f) => f.endsWith(".tfn") && /^\d/.test(f.slice(name.length + 1)) && f.startsWith(`${name}-`))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .pop();
  if (!file) throw new Error(`no ${name} package in ${APPS}`);
  return new Package(readFileSync(join(APPS, file)), file);
};

describe.skipIf(!HAVE_APPS || !HAVE_TIFFIN)("the core against the fake Dabao", () => {
  let tf: Tiffin;
  let keys: ReturnType<typeof memoryKeys>;
  let touches: (TouchPrompt | null)[];
  let state: string;

  beforeEach(() => {
    resetPrefs();
    const fake = fakeDabao();
    const t = fake.t;
    state = fake.state;
    keys = memoryKeys();
    tf = new Tiffin(() => t, async () => false, keys);
    touches = [];
    tf.onTouch = (p) => touches.push(p);
  });

  it("sees a fresh Dabao: firmware only, not set up, nobody paired", async () => {
    const s = await tf.snapshot();
    expect(s.apps).toEqual([]);
    expect(s.firmware.map((a) => a.appId)).toEqual(["io.github.0xakuti.tiffin.dabao-console"]);
    expect(s.origin).toBe(0);
    expect(s.paired).toBe(false);
  });

  it("pairs with a hold, installs, learns the app back from the Dabao, runs its commands, removes it", async () => {
    await tf.pair();
    expect(touches).toEqual([{ what: "Pair this browser", hold: true }, null]);
    const p = pkg("tiffin-hello");
    const plan = await tf.plan(p, p.developerHex());
    expect(plan).toMatchObject({ what: "Install", blocked: null, warnings: [] });
    let progressed = 0;
    await tf.install(p, { keep: true, source: "hello", progress: (d) => (progressed = d) });
    expect(progressed).toBe(p.image.length + p.hostPart().length);

    // a second browser: knows nothing, learns the computer side from the Dabao
    resetPrefs();
    const s = await tf.snapshot();
    expect(s.paired).toBe(true);
    const hello = s.apps.find((a) => a.appId === p.appId)!;
    expect(hello).toMatchObject({ title: "Hello", place: "kept", state: "running", key: hex(p.identity).slice(0, 16) });
    expect(hello.host?.cli?.name).toBe("hello");

    const r = await tf.runCommand(hello.appId, hello.host!, hello.key, "hello", {});
    expect(r.records?.[0].greeting).toBe("hello");

    expect((await tf.plan(p)).what).toBe("Reinstall");

    await tf.remove(p.appId);
    expect((await tf.snapshot()).apps).toEqual([]);
  });

  it("says when an update or reinstall can do nothing the installed version can't", async () => {
    await tf.pair();
    const p = pkg("tiffin-hello");
    await tf.install(p, { keep: true, source: "hello" });
    expect(await tf.plan(p)).toMatchObject({ what: "Reinstall", from: p.version, same: true });
    // the stored version without permissions: the same package now adds them, and the Dabao
    // would want a hold for it
    const st = JSON.parse(readFileSync(state, "utf8"));
    for (const e of st.store) {
      if (!e) continue;
      const m = Buffer.from(e.manifest, "hex");
      m.writeUInt32LE(m.readUInt32LE(8) & 0xffff0000, 8);
      e.manifest = m.toString("hex");
    }
    writeFileSync(state, JSON.stringify(st));
    expect(await tf.plan(p)).toMatchObject({ what: "Reinstall", same: false });
  });

  it("names computers, removes an app with its data or keeps it, and says what uses the Dabao", async () => {
    await tf.pair("Work laptop");
    let s = await tf.snapshot();
    expect(s.computerNames[s.thisComputer]).toBe("Work laptop");
    await tf.rename(s.thisComputer, "Home desk");
    expect((await tf.snapshot()).computerNames[s.thisComputer]).toBe("Home desk");

    const p = pkg("tiffin-hello");
    await tf.install(p, { keep: true, source: null });
    const ident = hex(p.identity);
    const withData = (n: number) => {
      const st = JSON.parse(readFileSync(state, "utf8"));
      st.app_data = { [ident]: n };
      writeFileSync(state, JSON.stringify(st));
    };
    withData(3);
    const u = await tf.usage();
    expect(u.ram).toEqual([2048 * 1024, 600 * 1024]);
    const row = u.rows.find((r) => r.key === ident.slice(0, 16))!;
    expect([row.title, row.data, row.stored > 0]).toEqual(["Hello", 3 * 512, true]);
    expect(u.orphans).toEqual([]);
    // free for a new app: less what Hello may still take up to its limit and the system's 64 KiB
    expect(row.ramLimit).not.toBeNull();
    expect(u.room).toBe(600 * 1024 - Math.max(row.ramLimit! - row.ram!, 0) - 64 * 1024);

    // kept: it is listed as a removed app's data, and can be deleted with a touch
    expect(await tf.remove(p.appId, true)).toBe(false);
    expect((await tf.usage()).orphans).toEqual([{ identity: ident, data: 3 * 512 }]);
    touches = [];
    await tf.wipeData(ident);
    expect(touches).toEqual([{ what: "Delete the app's data", hold: false }, null]);
    expect((await tf.usage()).orphans).toEqual([]);

    // by default the data goes with the app
    await tf.install(p, { keep: true, source: null });
    withData(2);
    expect(await tf.remove(p.appId)).toBe(true);
    expect(JSON.parse(readFileSync(state, "utf8")).app_data).toEqual({});
    s = await tf.snapshot();
    expect(s.apps).toEqual([]);
  });

  it("says its firmware and changes how it starts with a hold", async () => {
    await tf.pair();
    let s = await tf.snapshot();
    expect([s.release, s.bootWait]).toEqual([{ version: "2026.12.03", build: "ledger", bench: false }, true]);
    touches = [];
    expect(await tf.setBootWait(false)).toBe(false);
    expect(touches).toEqual([{ what: "Start Tiffin straight away", hold: true }, null]);
    s = await tf.snapshot();
    expect(s.bootWait).toBe(false);
    await tf.restartIntoBootloader();
    expect(JSON.parse(readFileSync(state, "utf8")).restarted_into_boot1).toBe(true);
  });

  it("asks for a hold to install an app and to remove one with wallet paths", async () => {
    await tf.pair();
    const eth = pkg("tiffin-eth");
    touches = [];
    await tf.install(eth, { keep: true, source: null });
    // the prompt closes once the Dabao has its answer (first null), before the upload goes on
    expect(touches).toEqual([{ what: `Install ${eth.title}`, hold: true }, null, null, null]);
    // the same app again, nothing new: no touch
    touches = [];
    await tf.install(eth, { keep: true, source: null });
    expect(touches.filter((t) => t)).toEqual([]);
    touches = [];
    await tf.remove(eth.appId, true);
    expect(touches).toEqual([{ what: `Remove ${eth.title}`, hold: true }, null, null]);
  });

  it("says when the firmware is a bench build", async () => {
    expect((await tf.snapshot()).release?.bench).toBe(false);
    const st = JSON.parse(readFileSync(state, "utf8"));
    st.bench = true;
    writeFileSync(state, JSON.stringify(st));
    expect((await tf.snapshot()).release?.bench).toBe(true);
  });

  it("says an installed app that isn't running is not running", async () => {
    await tf.pair();
    const p = pkg("tiffin-totp");
    const { pid } = await tf.install(p, { keep: true, source: null });
    await tf.stop(pid);
    const a = (await tf.snapshot()).apps.find((x) => x.appId === p.appId)!;
    expect([a.state, a.status, a.place]).toEqual(["idle", "Not running", "kept"]);
  });

  it("installs until restart without pairing", async () => {
    const p = pkg("tiffin-totp");
    await tf.install(p, { keep: false, source: null });
    const s = await tf.snapshot();
    expect(s.apps.map((a) => [a.title, a.place, a.status])).toEqual([["Authenticator", "ram", "Until restart"]]);
    expect(s.paired).toBe(false);
  });

  it("refuses to keep an app for a browser that isn't paired", async () => {
    await expect(tf.install(pkg("tiffin-totp"), { keep: true, source: null })).rejects.toThrow(/isn't paired/);
  });

  it("warns when the developer differs from the index's", async () => {
    const p = pkg("tiffin-hello");
    const plan = await tf.plan(p, "00".repeat(32));
    expect(plan.needsForce).toBe(true);
    expect(plan.warnings[0]).toMatch(/impersonating/);
  });

  it("sets up with new words, backs up and restores, erases", async () => {
    await tf.pair();
    const { words, confirm } = await tf.setupNew(16);
    expect(words).toHaveLength(12);
    await confirm();
    expect(await tf.setupStatus()).not.toBe(0);
    await expect(tf.setupNew()).rejects.toThrow(/already set up/);
    const backup = await tf.backup();
    expect(new TextDecoder().decode(backup.subarray(0, 4))).toBe("TFNB");
    await tf.restore(backup);
    await expect(tf.verifyPhrase(words.join(" "))).rejects.toThrow(/Update the firmware/);
    const st = JSON.parse(readFileSync(state, "utf8"));
    st.firmware = "2026.12.10.1";
    writeFileSync(state, JSON.stringify(st));
    expect(await tf.verifyPhrase(words.join(" "))).toBe(true);
    expect(await tf.verifyPhrase("abandon ".repeat(11) + "about")).toBe(false);
    await expect(tf.verifyPhrase("abandon ".repeat(12))).rejects.toThrow(/checksum/i);
    await tf.reset();
    await expect(tf.verifyPhrase(words.join(" "))).rejects.toThrow(/isn't set up/);
    expect(await tf.setupStatus()).toBe(0);
    expect(await tf.setupImport(words.join(" "))).toBe(12);
  });

  it("unpairs this browser", async () => {
    const me = await tf.pair();
    expect((await tf.computers()).map((c) => [c.key, c.mine])).toEqual([[me, true]]);
    await tf.unpair(me);
    expect(await tf.computers()).toEqual([]);
  });
});

describe.skipIf(!HAVE_TIFFIN)("age with the fake age app", () => {
  it("encrypts to the Dabao's recipient and decrypts through it", async () => {
    const app = new AgeApp(fakeAge());
    const r = await app.recipients();
    expect(r.x25519).toMatch(/^age1/);
    expect(r.plugin).toMatch(/^AGE-PLUGIN-TIFFIN-1/);
    const e = new Encrypter();
    e.addRecipient(r.x25519);
    const ct = await e.encrypt("a secret for the Dabao");
    const d = new Decrypter();
    let asked = 0;
    d.addIdentity(app.identity(() => asked++));
    expect(await d.decrypt(ct, "text")).toBe("a secret for the Dabao");
    expect(asked).toBe(1);
  });

  it("says when a file isn't for this Dabao", async () => {
    const app = new AgeApp(fakeAge());
    const e = new Encrypter();
    e.addRecipient("age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p");
    const d = new Decrypter();
    d.addIdentity(app.identity(() => undefined));
    await expect(d.decrypt(await e.encrypt("x"))).rejects.toThrow();
  });
});
