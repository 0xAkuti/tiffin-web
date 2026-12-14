// SPDX-License-Identifier: Apache-2.0
// Development only (`npm run dev`): a stand-in for WebHID that hands frames to a fake Dabao or
// to a remote one, so the pages can be worked on without a Dabao in this browser. The built site
// talks to the Dabao over WebHID only.
//
//   TIFFIN_RELAY=fake  (default) tiffin's fake Dabao (tests/cli/fake_tiffin.py), plus fake age and
//                      Authenticator apps
//   TIFFIN_RELAY=board ../tiffin/tools/board frames: a Dabao on the board bridge

import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";
import { bytes, fromAscii, fromHex, getU16, getU32, hex, u16, u32, utf8 } from "../src/lib/tiffin/bytes";
import { FRAME_OK, FRAME_REQUEST, frameEncode, frameFind } from "../src/lib/tiffin/frames";

const root = resolve(__dirname, "..");
const tiffin = resolve(root, "../tiffin");
const AGE = "io.github.0xakuti.tiffin.age";
const TOTP = "io.github.0xakuti.tiffin.totp";

interface Req {
  seq: number;
  target: string;
  payload: Uint8Array;
  raw: Uint8Array;
}

function split(data: Uint8Array): Req[] {
  const out: Req[] = [];
  for (let i = 0; i + 12 <= data.length; ) {
    const tlen = data[i + 8];
    const plen = getU16(data, i + 10);
    const n = 12 + tlen + plen + 4;
    out.push({
      seq: getU32(data, i + 4),
      target: fromAscii(data.subarray(i + 12, i + 12 + tlen)),
      payload: data.slice(i + 12 + tlen, i + 12 + tlen + plen),
      raw: data.slice(i, i + n),
    });
    i += n;
  }
  return out;
}

function run(cmd: string, args: string[], input: Uint8Array, env: Record<string, string> = {}): Uint8Array[] {
  const out = execFileSync(cmd, args, { input, env: { ...process.env, ...env }, maxBuffer: 1 << 24 }).toString();
  return out
    .split("\n")
    .filter((l) => l.startsWith("FRAME "))
    .map((l) => fromHex(l.slice(6).trim()));
}

// --- fake apps the CLI's fake Dabao doesn't have ---

const accounts = new Map<string, { algo: number; digits: number; period: number }>();
let touches = 0;

function totp(p: Uint8Array): Uint8Array {
  const op = p[0];
  if (op === 1) {
    const n = p[1];
    const name = new TextDecoder().decode(p.subarray(2, 2 + n));
    if (accounts.has(name)) return Uint8Array.of(2);
    accounts.set(name, { algo: p[2 + n], digits: p[3 + n], period: getU16(p, 4 + n) });
    return Uint8Array.of(0);
  }
  if (op === 2)
    return bytes(
      [0],
      ...[...accounts].map(([k, a]) => bytes([utf8(k).length], utf8(k), [a.algo, a.digits], u16(a.period))),
    );
  if (op === 3) {
    const name = new TextDecoder().decode(p.subarray(2, 2 + p[1]));
    return Uint8Array.of(accounts.delete(name) ? 0 : 3);
  }
  if (op === 4) {
    touches++;
    const now = Math.floor(Date.now() / 1000);
    return bytes(
      [0],
      ...[...accounts].map(([k, a], i) =>
        bytes([utf8(k).length], utf8(k), u32((now * 7919 + i * 104729 + touches) % 10 ** a.digits), [a.digits], u16(a.period - (now % a.period))),
      ),
    );
  }
  return Uint8Array.of(1);
}

// the OpenPGP and PIV card apps' pages: [1, APDU…] to tiffin-apps' virtual card (tiffin-vicc
// --stdio, `cargo build -p tiffin-vicc`), one process for the dev server so PINs verified in one
// request count in the next, with its records in .dev-state
const CARDS = ["io.github.0xakuti.tiffin.openpgp", "io.github.0xakuti.tiffin.piv"];
let vicc: { p: ChildProcessWithoutNullStreams; queue: Promise<unknown>; buf: Buffer; waiting: ((r: Uint8Array) => void) | null } | null = null;

function cardApdu(apdu: Uint8Array): Promise<Uint8Array> {
  if (!vicc) {
    const bin = resolve(root, "../tiffin-apps/target/debug/tiffin-vicc");
    if (!existsSync(bin)) return Promise.resolve(new Uint8Array());
    const p = spawn(bin, ["--stdio"], { env: { ...process.env, TIFFIN_VICC_RECORDS: join(root, ".dev-state", "cards") } });
    const v = { p, queue: Promise.resolve() as Promise<unknown>, buf: Buffer.alloc(0), waiting: null as ((r: Uint8Array) => void) | null };
    p.stdout.on("data", (d: Buffer) => {
      v.buf = Buffer.concat([v.buf, d]);
      if (v.waiting && v.buf.length >= 2 && v.buf.length >= 2 + v.buf.readUInt16BE(0)) {
        const n = v.buf.readUInt16BE(0);
        const r = new Uint8Array(v.buf.subarray(2, 2 + n));
        v.buf = v.buf.subarray(2 + n);
        const w = v.waiting;
        v.waiting = null;
        w(r);
      }
    });
    p.on("exit", () => (vicc = null));
    vicc = v;
  }
  const v = vicc;
  const r = v.queue.then(
    () =>
      new Promise<Uint8Array>((ok) => {
        v.waiting = ok;
        v.p.stdin.write(Buffer.concat([Buffer.from([apdu.length >> 8, apdu.length & 255]), Buffer.from(apdu)]));
      }),
  );
  v.queue = r.catch(() => undefined);
  return r;
}

// the keyboard, mouse and media keys apps' pages: they press nothing here; the mouse app counts
// its keep-awake time down
const INPUT = ["io.github.0xakuti.tiffin.typer", "io.github.0xakuti.tiffin.mouse", "io.github.0xakuti.tiffin.media"];
let awakeUntil = 0;

function input(app: string, p: Uint8Array): Uint8Array {
  if (app.endsWith(".mouse")) {
    if (p[0] === 2) awakeUntil = Date.now() + getU16(p, 1) * 60_000;
    if (p[0] === 3) awakeUntil = 0;
    if (p[0] === 4) return bytes([0], u32(Math.max(0, Math.round((awakeUntil - Date.now()) / 1000))));
  }
  return Uint8Array.of(0);
}

async function fakeFrames(data: Uint8Array): Promise<Uint8Array[]> {
  const dir = join(root, ".dev-state");
  mkdirSync(dir, { recursive: true });
  const env = { FAKE_STATE: join(dir, "state.json") };
  const out: Uint8Array[] = [];
  let batch: Req[] = [];
  const flush = () => {
    if (!batch.length) return;
    out.push(...run("/usr/bin/python3", [join(tiffin, "tests/cli/fake_tiffin.py"), "frames"], bytes(...batch.map((r) => r.raw)), env));
    batch = [];
  };
  for (const r of split(data)) {
    const app = r.target.split("@")[0];
    if (app === AGE) {
      flush();
      // the fake age app answers its own id; the pin names the installed package's identity
      const req = frameEncode(FRAME_REQUEST, r.seq, AGE, r.payload);
      out.push(...run("/usr/bin/python3", [join(tiffin, "tests/age/fake_device.py"), "frame"], req, { FAKE_AGE_HOW: "0 0" }));
    } else if (app === TOTP) {
      flush();
      out.push(frameEncode(FRAME_OK, r.seq, "", totp(r.payload)));
    } else if (INPUT.includes(app)) {
      flush();
      out.push(frameEncode(FRAME_OK, r.seq, "", input(app, r.payload)));
    } else if (CARDS.includes(app)) {
      flush();
      const answer = r.payload[0] === 1 ? await cardApdu(r.payload.subarray(1)) : new Uint8Array();
      out.push(frameEncode(FRAME_OK, r.seq, "", answer));
    } else {
      batch.push(r);
    }
  }
  flush();
  return out;
}

function boardFrames(data: Uint8Array): Uint8Array[] {
  const reqs = split(data);
  return run(join(tiffin, "tools/board"), [reqs.length === 1 ? "frame" : "frames"], data);
}

export function relay(): Plugin {
  const mode = process.env.TIFFIN_RELAY ?? "fake";
  return {
    name: "tiffin-relay",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__tiffin/frames", (req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", async () => {
          try {
            const data = new Uint8Array(Buffer.concat(chunks));
            const frames = mode === "board" ? boardFrames(data) : await fakeFrames(data);
            // each reply checked like the device's own
            for (const [i, r] of split(data).entries())
              if (!frames[i] || !frameFind(frames[i], r.seq).frame) throw new Error("a reply is missing or damaged");
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ label: mode === "board" ? "Dabao (board bridge)" : "Fake Dabao", frames: frames.map(hex) }));
          } catch (e) {
            res.statusCode = 502;
            res.end((e as Error).message);
          }
        });
      });
    },
  };
}
