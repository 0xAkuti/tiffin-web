// SPDX-License-Identifier: Apache-2.0
import { expect, it } from "vitest";
import { deviceApps } from "../src/lib/tiffin/device";
import type { Transport } from "../src/lib/tiffin/transport";

function status(line: string) {
  const request = async () => new TextEncoder().encode(`- firmware 2026.12.13.2 default\n${line}\n- room 1024\n`);
  return deviceApps({ request } as unknown as Transport);
}

it("reads USB layouts and same-layout owner changes without creating fake apps", async () => {
  for (const active of [0, 1, 2, 3]) {
    const table = await status(`- usb ${active} 3 1`);
    expect(table.usb).toEqual({ active, next: 3, reconnect: true });
    expect(table.apps).toHaveLength(0);
    expect(table.room).toBe(1024);
  }
  expect((await status("- usb 3 3 0")).usb?.reconnect).toBe(false);
  expect((await status("")).usb).toBeNull();
  expect((await status("- usb 9 2 0")).usb).toBeNull();
});
