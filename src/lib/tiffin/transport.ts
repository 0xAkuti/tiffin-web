// SPDX-License-Identifier: Apache-2.0
// How requests reach the Dabao's USB router. A Link moves whole frames; the Transport numbers
// requests, keeps one exchange at a time, and turns `err` replies into RouterErrors.

import { fromAscii, randomU32, type Bytes } from "./bytes";
import { FRAME_ERR, FRAME_REQUEST, frameEncode, type Frame } from "./frames";

export const TIMEOUT = 15_000;
export const TOUCH_TIMEOUT = 40_000; // the device waits 30 s for a touch

const REASONS: Record<string, string> = {
  noapp: "that app isn't running on the Dabao",
  ambiguous: "two apps claim this id",
  app: "the app ended before it answered",
  busy: "the Dabao is busy; try again",
  badframe: "the Dabao couldn't read the request",
  toolarge: "the request is too large",
  notready: "the Dabao is still starting",
};

export class RouterError extends Error {
  constructor(readonly reason: string) {
    super(REASONS[reason] ?? `the Dabao's router said ${reason}`);
  }
}

/** The device went away (unplugged, or a PROG press disconnected USB). */
export class DeviceGone extends Error {
  constructor(message = "The Dabao was disconnected") {
    super(message);
  }
}

export class NoAnswer extends Error {
  constructor() {
    super("No answer from the Dabao");
  }
}

export interface OutFrame {
  seq: number;
  bytes: Bytes;
}

export interface Link {
  /** Sends the frames in order and returns their replies, in order. */
  exchange(frames: OutFrame[], timeoutMs: number): Promise<Frame[]>;
  close(): Promise<void>;
  readonly label: string;
}

export class Transport {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly link: Link) {}

  get label(): string {
    return this.link.label;
  }

  request(target: string, payload: Uint8Array, timeoutMs = TIMEOUT): Promise<Bytes> {
    return this.requestMany([[target, payload]], timeoutMs).then((r) => r[0]);
  }

  /** Sends (target, payload) requests in order; returns their reply payloads. */
  requestMany(items: [string, Uint8Array][], timeoutMs = TIMEOUT): Promise<Bytes[]> {
    const run = async () => {
      const frames = items.map(([t, p]) => {
        const seq = randomU32();
        return { seq, bytes: frameEncode(FRAME_REQUEST, seq, t, p) };
      });
      const replies = await this.link.exchange(frames, timeoutMs);
      return replies.map((f) => {
        if (f.kind === FRAME_ERR) throw new RouterError(fromAscii(f.payload));
        return f.payload;
      });
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  close(): Promise<void> {
    return this.link.close();
  }
}
