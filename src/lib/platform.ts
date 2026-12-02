// SPDX-License-Identifier: Apache-2.0
// What the page needs to know about the computer it runs on.

interface UAData {
  platform?: string;
}

/** Desktop Linux (not Android, not ChromeOS): USB devices need a udev rule for the browser. */
export function isLinux(): boolean {
  const p = (navigator as Navigator & { userAgentData?: UAData }).userAgentData?.platform;
  if (p) return p === "Linux";
  const ua = navigator.userAgent;
  return /Linux/.test(ua) && !/Android|CrOS/.test(ua);
}

/** The rule `tiffin doctor --udev-rule` writes: the person logged in may use a Dabao running
 * Tiffin (and its ledger-compat build). */
export const UDEV_COMMAND =
  "printf '%s\\n' " +
  `'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1d50", ATTRS{idProduct}=="6197", TAG+="uaccess"' ` +
  `'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="2c97", ATTRS{idProduct}=="5011", TAG+="uaccess"' ` +
  "| sudo tee /etc/udev/rules.d/70-dabao.rules && sudo udevadm control --reload && sudo udevadm trigger";
