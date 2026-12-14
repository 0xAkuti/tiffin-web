// SPDX-License-Identifier: Apache-2.0
// core.ts usbDevices: the Dabao page's USB devices section.
import { describe, expect, it } from "vitest";
import { usbDevices } from "../src/lib/tiffin/core";

describe("USB devices", () => {
  it("name the apps behind each device, applets on one reader, and what is off", () => {
    const card = { interface: 2, what: "smart-card", identity: "cd".repeat(8), index: 0, aid: "A000000308" };
    const usb = {
      reconnect: false,
      interfaces: [card, { ...card, identity: "ce".repeat(8), aid: "D27600012401" },
                   { interface: 1, what: "keyboard", identity: "ab".repeat(8), index: 0, aid: null }],
      off: [{ identity: "12".repeat(8), index: 0, why: "no-room" }],
    };
    const apps = [{ key: "cd".repeat(8), title: "PIV card" }, { key: "12".repeat(8), title: "Media keys" }];
    const builtIn = [{ key: "ce".repeat(8), title: "OpenPGP card" }];
    const { rows, off } = usbDevices(usb, apps, builtIn);
    // installed apps link to their page; built-in and unknown ones don't
    expect(rows.map((r) => [r.title, r.apps])).toEqual([
      ["Tiffin", []],
      ["Keyboard", [{ title: "Unknown app", key: null }]],
      ["Smart card", [{ title: "PIV card", key: "cd".repeat(8) }, { title: "OpenPGP card", key: null }]],
    ]);
    expect(off).toEqual([{ app: { title: "Media keys", key: "12".repeat(8) }, why: "No room left" }]);
  });
});
