// SPDX-License-Identifier: Apache-2.0
// The Dabao's bootloader (boot1) over its USB serial port: install firmware and choose whether it
// waits at every start (tiffin docs/firmware.md). boot1 takes one 512-byte UF2 block per line,
// `uf2 <base64>`, and answers `Wrote <bytes> to 0x<address>` (xous-core bao1x-boot/uf2send.py);
// the checks on a file are the bridge's (tiffin bridge/gate `validate_uf2`).

import { getU32 } from "./bytes";

export const BOOT1_FILTER = { usbVendorId: 0x1d50, usbProductId: 0x6196 };
const UF2_BLOCK = 512;
const UF2_MAGIC = [0x0a324655, 0x9e5d5157];
const UF2_MAGIC_END = 0x0ab16f30;
const UF2_MAX_PAYLOAD = 476;
const BAOCHIP_1X_FAMILY = 0xa7d76373;
/** where boot1 lets firmware go: the loader's start to the end of RRAM storage */
const RRAM_WRITE_LOW = 0x6006_0000;
const RRAM_WRITE_HIGH = 0x6000_0000 + 0x3d_a000;
const ANSWER_MS = 1000;
/** the audit hashes the boot partitions first */
const AUDIT_MS = 5000;
const TRIES = 3;

export class FirmwareError extends Error {}

export interface Uf2Block {
  bytes: Uint8Array;
  address: number;
  size: number;
}

/** Every block of a UF2 file for the Dabao, checked before anything reaches the board. */
export function uf2Blocks(data: Uint8Array): Uf2Block[] {
  if (!data.length || data.length % UF2_BLOCK) throw new FirmwareError("Not a firmware file (its size isn't whole UF2 blocks)");
  const out: Uf2Block[] = [];
  for (let off = 0; off < data.length; off += UF2_BLOCK) {
    const b = data.subarray(off, off + UF2_BLOCK);
    const n = off / UF2_BLOCK;
    if (getU32(b, 0) !== UF2_MAGIC[0] || getU32(b, 4) !== UF2_MAGIC[1] || getU32(b, UF2_BLOCK - 4) !== UF2_MAGIC_END)
      throw new FirmwareError(`Not a firmware file (block ${n})`);
    if (getU32(b, 28) !== BAOCHIP_1X_FAMILY) throw new FirmwareError(`Firmware for another chip (block ${n})`);
    const address = getU32(b, 12);
    const size = getU32(b, 16);
    if (!size || size > UF2_MAX_PAYLOAD) throw new FirmwareError(`A damaged firmware file (block ${n})`);
    if (address < RRAM_WRITE_LOW || address + size > RRAM_WRITE_HIGH)
      throw new FirmwareError(`Firmware that would overwrite the boot code (block ${n})`);
    out.push({ bytes: b, address, size });
  }
  return out;
}

/** A line-based link to boot1: the browser's serial port, or a test's fake. */
export interface LineLink {
  write(text: string): Promise<void>;
  /** waits until `done(text so far)` or the time is up; returns what came, and forgets it */
  read(done: (text: string) => boolean, ms: number): Promise<string>;
  close(): Promise<void>;
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

export interface Boot1Audit {
  /** the one-way DEVELOPER_MODE counter is set: the factory secrets are gone already */
  developerMode: boolean;
  /** the firmware boot1 starts, by its signing key: slot 3 is the public developer key */
  firmware: "none" | "developer" | "factory";
  /** boot1's own version */
  version: string | null;
}

/** boot1's `audit` output (xous-core bao1x-boot/boot1/src/audit.rs). */
export function parseAudit(text: string): Boot1Audit | null {
  if (!/In-system keys have/.test(text)) return null;
  const key = /Next stage:.*?key (\d)\//.exec(text);
  return {
    developerMode: /== IN DEVELOPER MODE ==/.test(text),
    firmware: key ? (key[1] === "3" ? "developer" : "factory") : "none",
    version: /Semver is: (\S+)/.exec(text)?.[1] ?? null,
  };
}

export class Boot1 {
  constructor(private link: LineLink) {}

  /** Echo off (twice: the first line after connecting can be mangled), as uf2send.py does. */
  async start(): Promise<void> {
    for (let i = 0; i < 2; i++) for (const c of "localecho off\r") await this.link.write(c);
    await this.link.read(() => false, 150);
  }

  /** Writes every block, each checked against boot1's answer (three tries). */
  async flash(blocks: Uf2Block[], progress?: (done: number, total: number) => void): Promise<void> {
    for (let i = 0; i < blocks.length; i++) {
      const { bytes, address, size } = blocks[i];
      const want = new RegExp(`Wrote\\s+${size}\\s+to\\s+0x0*${address.toString(16)}\\b`, "i");
      let ok = false;
      for (let t = 0; t < TRIES && !ok; t++) {
        await this.link.write(`uf2 ${b64(bytes)}\r`);
        ok = want.test(await this.link.read((s) => want.test(s), ANSWER_MS));
      }
      if (!ok) throw new FirmwareError(`The Dabao didn't take block ${i + 1} of ${blocks.length}; nothing has started yet, try again`);
      if (i % 16 === 15 || i === blocks.length - 1) progress?.(i + 1, blocks.length);
    }
  }

  /** Whether boot1 waits at every start; with `set`, makes it so first. */
  async bootWait(set?: boolean): Promise<boolean> {
    if (set !== undefined) {
      await this.link.write(`bootwait ${set ? "enable" : "disable"}\r`);
      await this.link.read(() => false, 300);
    }
    await this.link.write("bootwait check\r");
    const got = await this.link.read((s) => /bootwait is (Enable|Disable)/.test(s), ANSWER_MS);
    const m = /bootwait is (Enable|Disable)/.exec(got);
    if (!m) throw new FirmwareError("The Dabao's bootloader didn't say how it starts");
    return m[1] === "Enable";
  }

  /** What boot1's `audit` says about the chip; null when its answer can't be read (an unknown
   * boot1: assume production mode). */
  async audit(): Promise<Boot1Audit | null> {
    await this.link.write("audit\r");
    // boot1 checks developer mode before "In-system keys have [NOT ]been generated"
    return parseAudit(await this.link.read((s) => /In-system keys have/.test(s), AUDIT_MS));
  }

  /** Starts the firmware (the serial port goes away). */
  async boot(): Promise<void> {
    await this.link.write("localecho on\r");
    await this.link.write("boot\r");
    await this.link.read(() => false, 200).catch(() => "");
    await this.link.close().catch(() => undefined);
  }

  async close(): Promise<void> {
    await this.link.close();
  }
}

/** How Tiffin should start after an install when nobody has said (no running Tiffin to ask): a
 * Dabao still in production mode gets a first install and the recommended start; one in
 * developer mode keeps boot1's setting. `true`: straight away; null: boot1 didn't say, leave it. */
export async function defaultStart(b: Boot1, audit: Boot1Audit | null): Promise<boolean | null> {
  if (!audit?.developerMode) return true;
  const wait = await b.bootWait().catch(() => null);
  return wait === null ? null : !wait;
}

/** boot1's serial port in this browser (Chrome's Web Serial); asks the person to pick it. */
export async function openBoot1(): Promise<Boot1> {
  if (!("serial" in navigator)) throw new FirmwareError("This browser can't reach the Dabao's bootloader: use Chrome or Edge on a computer");
  const ports = await navigator.serial.getPorts();
  const port =
    ports.find((p) => {
      const i = p.getInfo();
      return i.usbVendorId === BOOT1_FILTER.usbVendorId && i.usbProductId === BOOT1_FILTER.usbProductId;
    }) ?? (await navigator.serial.requestPort({ filters: [BOOT1_FILTER] }));
  await port.open({ baudRate: 1_000_000 });
  return new Boot1(new SerialLink(port));
}

class SerialLink implements LineLink {
  private buf = "";
  private wake: (() => void) | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private closed = false;

  constructor(private port: SerialPort) {
    this.writer = port.writable!.getWriter();
    this.reader = port.readable!.getReader();
    void this.pump();
  }

  private async pump() {
    const dec = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await this.reader!.read();
        if (done) break;
        this.buf += dec.decode(value, { stream: true });
        this.wake?.();
      }
    } catch {
      // the port went away (boot, unplug)
    }
    this.closed = true;
    this.wake?.();
  }

  async write(text: string) {
    await this.writer.write(new TextEncoder().encode(text));
  }

  async read(done: (text: string) => boolean, ms: number): Promise<string> {
    const end = Date.now() + ms;
    while (!done(this.buf) && !this.closed && Date.now() < end) {
      await new Promise<void>((r) => {
        this.wake = r;
        setTimeout(r, Math.max(0, end - Date.now()));
      });
      this.wake = null;
    }
    const got = this.buf;
    this.buf = "";
    return got;
  }

  async close() {
    try {
      await this.reader?.cancel();
      this.reader?.releaseLock();
      this.writer.releaseLock();
    } catch {
      // already gone
    }
    this.reader = null;
    await this.port.close().catch(() => undefined);
  }
}
