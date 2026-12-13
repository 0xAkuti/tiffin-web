// SPDX-License-Identifier: Apache-2.0
// The GLB is built with USB-C at -X. Both camera poses put it at upper right.
export const heroView = { pitch: -.69, roll: Math.PI + .47, width: 1120 };
export const pinView = { pitch: 0, roll: Math.PI + .16, width: 1040, height: 660 };

// Project the two holes in the 1024 × 515 assembly drawing onto the overhead
// image. Share these anchors between the manager, hero and interactive demo.
function anchor(y: number) {
  const x = 80 + 11 * 58 - 512;
  const up = 257.5 - y;
  const c = Math.cos(pinView.roll), s = Math.sin(pinView.roll);
  return {
    left: 50 + 100 * (x*c - up*s) / pinView.width + "%",
    top: 50 - 100 * (x*s + up*c) / pinView.height + "%",
  };
}

export const pb1 = anchor(57);
export const pc1 = anchor(460);
