// SPDX-License-Identifier: Apache-2.0
// The Tiffin frames interface over WebHID: a vendor HID interface (usage page 0xFF42), 64-byte
// reports both ways, no report ids (tiffin docs/usb-router.md).

import { bytes, type Bytes } from "./bytes";
import { frameFind, reportData, toReports, type Frame } from "./frames";
import { DeviceGone, NoAnswer, type Link, type OutFrame } from "./transport";

export const VENDOR_ID = 0x1d50;
export const PRODUCT_ID = 0x6197; // Xous on a Dabao (bootloader: 0x6196)
export const USAGE_PAGE = 0xff42;
// wallet mode (tiffin docs/eth.md): Ledger's ids, the frames interface
// with a Ledger's usage page; told from a real Ledger by its product name
const LEDGER_COMPAT = { vendorId: 0x2c97, productId: 0x5011, usagePage: 0xffa0 };
const LEDGER_COMPAT_PRODUCT = "Tiffin Dabao";
// with a smart card reader: ids the CCID driver lists (pid.codes, the USB armory Mk II's
// token), told apart by the product name and the frames usage page
const READER = { vendorId: 0x1209, productId: 0x2702, usagePage: USAGE_PAGE };
const READER_PRODUCT = "Dabao";

export const FILTERS: HIDDeviceFilter[] = [
  { vendorId: VENDOR_ID, productId: PRODUCT_ID, usagePage: USAGE_PAGE },
  READER,
  LEDGER_COMPAT,
];

export function webHidSupported(): boolean {
  return typeof navigator !== "undefined" && "hid" in navigator;
}

function isFramesInterface(d: HIDDevice): boolean {
  const pages = d.collections.map((c) => c.usagePage);
  if (d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID) return pages.includes(USAGE_PAGE);
  if (d.vendorId === READER.vendorId && d.productId === READER.productId)
    return d.productName === READER_PRODUCT && pages.includes(USAGE_PAGE);
  return (
    d.vendorId === LEDGER_COMPAT.vendorId &&
    d.productId === LEDGER_COMPAT.productId &&
    d.productName.includes(LEDGER_COMPAT_PRODUCT) &&
    pages.includes(LEDGER_COMPAT.usagePage)
  );
}

/** Dabao boards this site may already use (granted before), without asking. */
export async function grantedDevices(): Promise<HIDDevice[]> {
  if (!webHidSupported()) return [];
  return (await navigator.hid.getDevices()).filter(isFramesInterface);
}

/** Asks the browser for a Dabao (shows its device picker). Needs a user gesture. */
export async function chooseDevice(): Promise<HIDDevice | null> {
  const picked = await navigator.hid.requestDevice({ filters: FILTERS });
  return picked.find(isFramesInterface) ?? null;
}

export class HidLink implements Link {
  private stream: Bytes = new Uint8Array(0);
  private wake: (() => void) | null = null;
  private gone = false;
  private readonly onReport = (e: HIDInputReportEvent) => {
    const r = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
    this.stream = bytes(this.stream, reportData(r));
    this.wake?.();
  };

  private constructor(readonly device: HIDDevice) {
    device.addEventListener("inputreport", this.onReport);
  }

  static async open(device: HIDDevice): Promise<HidLink> {
    if (!device.opened) {
      try {
        await device.open();
      } catch (e) {
        throw new DeviceGone(`The browser couldn't open the Dabao (${(e as Error).message})`);
      }
    }
    return new HidLink(device);
  }

  get label(): string {
    return this.device.productName || "Dabao";
  }

  markGone(): void {
    this.gone = true;
    this.wake?.();
  }

  async exchange(frames: OutFrame[], timeoutMs: number): Promise<Frame[]> {
    const out: Frame[] = [];
    for (const f of frames) out.push(await this.one(f, timeoutMs));
    return out;
  }

  private async one(f: OutFrame, timeoutMs: number): Promise<Frame> {
    if (this.gone || !this.device.opened) throw new DeviceGone();
    this.stream = new Uint8Array(0); // drop stale input
    try {
      for (const r of toReports(f.bytes)) await this.device.sendReport(0, r);
    } catch {
      throw new DeviceGone();
    }
    const end = Date.now() + timeoutMs;
    for (;;) {
      const { frame, used } = frameFind(this.stream, f.seq);
      if (frame) {
        this.stream = this.stream.slice(used);
        return frame;
      }
      this.stream = this.stream.slice(used);
      const left = end - Date.now();
      if (left <= 0) throw new NoAnswer();
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, Math.min(left, 250));
        this.wake = () => {
          clearTimeout(t);
          resolve();
        };
      });
      this.wake = null;
      if (this.gone) throw new DeviceGone();
    }
  }

  async close(): Promise<void> {
    this.device.removeEventListener("inputreport", this.onReport);
    if (this.device.opened) await this.device.close().catch(() => undefined);
  }
}
