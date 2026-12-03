// SPDX-License-Identifier: Apache-2.0
// The firmware install (FirmwareDialog), app-wide: it outlives the pages, because the Dabao leaves
// USB on the way into its bootloader and the app shows "disconnected" meanwhile.

class FirmwareFlow {
  open = $state(false);
  /** a Dabao without Tiffin yet (asks for the developer-mode consent) */
  fresh = $state(false);

  start(fresh: boolean) {
    this.fresh = fresh;
    this.open = true;
  }
}

export const firmwareFlow = new FirmwareFlow();
