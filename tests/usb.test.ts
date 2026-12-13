// SPDX-License-Identifier: Apache-2.0
import { expect, it } from "vitest";
import { deviceApps } from "../src/lib/tiffin/device";
import type { Transport } from "../src/lib/tiffin/transport";

function status(line: string) {
  const request = async () => new TextEncoder().encode(`- firmware 2026.12.13.2 default\n${line}\n- room 1024\n`);
  return deviceApps({ request } as unknown as Transport);
}

it("reads the apps' USB interfaces and whether to reconnect without creating fake apps", async () => {
  const table = await status("- usb 1\n- usbif 0 ledger 1a2b3c4d 0\n- usbif 1 security-key 5e6f7081 0\n- usbif 2 smart-card 99aabbcc 1 f054696666696e54\n- usboff 0badf00d 0 no-room");
  expect(table.usb).toEqual({
    reconnect: true,
    interfaces: [
      { interface: 0, what: "ledger", identity: "1a2b3c4d", index: 0, aid: null },
      { interface: 1, what: "security-key", identity: "5e6f7081", index: 0, aid: null },
      { interface: 2, what: "smart-card", identity: "99aabbcc", index: 1, aid: "F054696666696E54" },
    ],
    off: [{ identity: "0badf00d", index: 0, why: "no-room" }],
  });
  expect(table.apps).toHaveLength(0);
  expect(table.room).toBe(1024);
  expect((await status("- usb 0")).usb).toEqual({ reconnect: false, interfaces: [], off: [] });
  expect((await status("")).usb).toBeNull();
  // the layout masks firmware before 2026.12.13.3 sent
  expect((await status("- usb 3 3 0")).usb).toBeNull();
});
