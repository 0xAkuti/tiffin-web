// SPDX-License-Identifier: Apache-2.0
// The firmware install (FirmwareDialog), app-wide: it outlives the pages, because the Dabao leaves
// USB on the way into its bootloader and the app shows "disconnected" meanwhile.

import { BOOT1_FILTER, openBoot1 } from "./tiffin/boot1";

const isBoot1 = (p: SerialPort) => {
  const i = p.getInfo();
  return i.usbVendorId === BOOT1_FILTER.usbVendorId && i.usbProductId === BOOT1_FILTER.usbProductId;
};

class FirmwareFlow {
  open = $state(false);
  /** a Dabao waiting in its bootloader is plugged in: only known once this site was allowed its
   * port (Chrome tells a page about ports it may use, and only those) */
  bootloader = $state(false);

  constructor() {
    const serial = typeof navigator !== "undefined" ? navigator.serial : undefined;
    if (!serial) return;
    const check = () => serial.getPorts().then((ps) => (this.bootloader = ps.some(isBoot1)), () => undefined);
    serial.addEventListener("connect", check);
    serial.addEventListener("disconnect", check);
    void check();
  }
  /** a Dabao without Tiffin yet (asks for the developer-mode consent) */
  fresh = $state(false);

  booting = $state(false);

  /** Tells the waiting bootloader to start the firmware (as PROG does); the page reconnects to
   * Tiffin by itself. Its wait setting stays as it is. */
  async boot(): Promise<void> {
    this.booting = true;
    try {
      const b = await openBoot1();
      await b.boot();
    } finally {
      this.booting = false;
    }
  }

  start(fresh: boolean) {
    this.fresh = fresh;
    this.open = true;
  }
}

export const firmwareFlow = new FirmwareFlow();
