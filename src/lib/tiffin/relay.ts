// SPDX-License-Identifier: Apache-2.0
// Development only: frames through the dev server (scripts/relay.ts) instead of WebHID.

import { bytes, fromHex } from "./bytes";
import { frameFind, type Frame } from "./frames";
import { DeviceGone, type Link, type OutFrame } from "./transport";

export class RelayLink implements Link {
  label = "Dev relay";

  async exchange(frames: OutFrame[]): Promise<Frame[]> {
    const r = await fetch("/__tiffin/frames", { method: "POST", body: bytes(...frames.map((f) => f.bytes)) });
    if (!r.ok) throw new DeviceGone(`Dev relay: ${await r.text()}`);
    const { label, frames: got } = (await r.json()) as { label: string; frames: string[] };
    this.label = label;
    return got.map((h, i) => {
      const f = frameFind(fromHex(h), frames[i].seq).frame;
      if (!f) throw new DeviceGone("Dev relay: a damaged reply");
      return f;
    });
  }

  async close() {}
}
