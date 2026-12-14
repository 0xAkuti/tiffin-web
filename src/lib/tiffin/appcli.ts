// SPDX-License-Identifier: Apache-2.0
// Declared app commands and screens (tiffin docs/app-commands.md; tools/tiffin_cli/appcli.py).
// A package declares the commands its app answers: how each argument is read, how it is encoded
// into a frame, and how the reply is shown. No developer code runs here.

import { base32 } from "@scure/base";
import { bytes, fromHex, fromUtf8, hex, utf8, type Bytes } from "./bytes";

const NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;
const FIELD_RE = /^[a-z_][a-z0-9_]{0,31}$/;
const ARG_TYPES = ["text", "int", "base32", "hex", "choice"];
const NUMBER_SIZES: Record<string, number> = { u8: 1, u16: 2, u32: 4, u64: 8, i64: 8 };
const ENCODINGS = ["u8", "u16", "u32", "u64", "i64", "str8", "bytes8", "bytes"];
const REPLY_ENCODINGS = [...ENCODINGS, "text"];
const NOW = "@now";
const TEMPLATE_RE = /\{([a-z_][a-z0-9_]*)(?::([<>]?)(0?)([0-9]{1,2}|[a-z_][a-z0-9_]*))?\}/g;
const MAX_COMMANDS = 32,
  MAX_ARGS = 16,
  MAX_ITEMS = 32,
  MAX_TEXT = 300,
  MAX_PAYLOAD = 2048;

export class SchemaError extends Error {}
export class CommandError extends Error {}

export interface Arg {
  name: string;
  type: "text" | "int" | "base32" | "hex" | "choice";
  help?: string;
  label?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  option?: boolean;
  many?: boolean;
  secret?: boolean;
  choices?: Record<string, number>;
  default?: string | number;
  filter?: string;
}

export type Item = Record<string, unknown>;

export interface Reply {
  each?: Item[];
  one?: Item[];
  show?: string;
  empty?: string;
}

export interface Command {
  name: string;
  label?: string;
  help?: string;
  touch?: boolean;
  args?: Arg[];
  request: Item[];
  reply?: Reply;
  done?: string;
}

export interface Cli {
  name: string;
  about?: string;
  errors?: Record<string, string>;
  commands: Command[];
}

export interface ScreenRef {
  command: string;
  label?: string;
}

export interface Screen {
  list: string | ScreenRef;
  key: string;
  columns: { field: string; label?: string; countdown?: boolean; pad?: string }[];
  refresh?: ScreenRef;
  add?: string | ScreenRef;
  actions?: { command: string; arg: string; label?: string; confirm?: string }[];
  empty?: string;
}

export type Value = string | number;
export type Record_ = Record<string, Value>;

function text(v: unknown, what: string, limit = MAX_TEXT): string {
  // eslint-disable-next-line no-control-regex
  if (typeof v !== "string" || v.length > limit || /[\x00-\x1f]/.test(v))
    throw new SchemaError(`${what}: want a line of text (up to ${limit} characters)`);
  return v;
}

function item(it: unknown, what: string, allowed: string[]): [string, unknown, Record<string, unknown>] {
  if (!it || typeof it !== "object" || Array.isArray(it))
    throw new SchemaError(`${what}: want a table such as {u8 = "name"}`);
  const keys = Object.keys(it).filter((k) => allowed.includes(k));
  if (keys.length !== 1) throw new SchemaError(`${what}: want exactly one of ${allowed.join(", ")}`);
  const extras: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(it)) if (k !== keys[0]) extras[k] = v;
  return [keys[0], (it as Record<string, unknown>)[keys[0]], extras];
}

function template(t: unknown, fields: Set<string>, what: string) {
  const s = text(t, what);
  for (const m of s.matchAll(TEMPLATE_RE)) {
    for (const name of [m[1], m[4]]) {
      if (name && !/^\d+$/.test(name) && !fields.has(name))
        throw new SchemaError(`${what}: {${name}} is not a field here`);
    }
  }
  const rest = s.replace(TEMPLATE_RE, "");
  if (rest.includes("{") || rest.includes("}"))
    throw new SchemaError(`${what}: fields look like {name}, {name:24} or {name:0digits}`);
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Checks a declared command set; throws SchemaError. */
export function validate(cli: unknown): Cli {
  const c0 = cli as Cli;
  if (!c0 || typeof c0 !== "object") throw new SchemaError("cli: want a table");
  if (typeof c0.name !== "string" || !NAME_RE.test(c0.name))
    throw new SchemaError('cli.name: want a short lowercase name, such as "totp"');
  text(c0.about ?? "", "cli.about");
  const errors = c0.errors ?? {};
  if (typeof errors !== "object" || !Object.keys(errors).every((k) => /^\d+$/.test(k) && +k >= 1 && +k <= 255))
    throw new SchemaError("cli.errors: want status numbers 1-255 to messages");
  for (const [k, v] of Object.entries(errors)) text(v, `cli.errors.${k}`);
  const cmds = c0.commands;
  if (!Array.isArray(cmds) || cmds.length < 1 || cmds.length > MAX_COMMANDS)
    throw new SchemaError(`cli.commands: want 1-${MAX_COMMANDS} commands`);
  const seen = new Set<string>();
  for (const c of cmds) {
    if (!c || typeof c.name !== "string" || !NAME_RE.test(c.name))
      throw new SchemaError('cli.commands: each needs a name such as "add"');
    const what = `command ${c.name}`;
    if (seen.has(c.name) || c.name === "help") throw new SchemaError(`${what}: named twice (or "help")`);
    seen.add(c.name);
    text(c.help ?? "", `${what}.help`);
    text(c.label ?? "", `${what}.label`, 24);
    if (typeof (c.touch ?? false) !== "boolean") throw new SchemaError(`${what}.touch: want true or false`);
    const args = c.args ?? [];
    if (!Array.isArray(args) || args.length > MAX_ARGS) throw new SchemaError(`${what}.args: want up to ${MAX_ARGS}`);
    const names = new Set<string>();
    args.forEach((a, i) => {
      if (!a || typeof a.name !== "string" || !FIELD_RE.test(a.name))
        throw new SchemaError(`${what}.args: each needs a name such as "account"`);
      const aw = `${what}, argument ${a.name}`;
      if (names.has(a.name)) throw new SchemaError(`${aw}: named twice`);
      names.add(a.name);
      if (!ARG_TYPES.includes(a.type)) throw new SchemaError(`${aw}: type is one of ${ARG_TYPES.join(", ")}`);
      text(a.help ?? "", `${aw}.help`);
      text(a.label ?? "", `${aw}.label`, 32);
      text(a.placeholder ?? "", `${aw}.placeholder`, 60);
      for (const k of ["min", "max"] as const)
        if (k in a && (!isInt(a[k]) || a[k]! < 0)) throw new SchemaError(`${aw}.${k}: want a number`);
      for (const k of ["option", "many", "secret"] as const)
        if (typeof (a[k] ?? false) !== "boolean") throw new SchemaError(`${aw}.${k}: want true or false`);
      if (a.type === "choice") {
        const ch = a.choices;
        if (
          !ch ||
          typeof ch !== "object" ||
          !Object.keys(ch).length ||
          !Object.entries(ch).every(([k, v]) => NAME_RE.test(k) && isInt(v) && v >= 0)
        )
          throw new SchemaError(`${aw}.choices: want names to numbers`);
      }
      if (a.many && (a.option || i !== args.length - 1 || a.type !== "text"))
        throw new SchemaError(`${aw}: only the last argument, a text one, can take many values`);
      if ("default" in a) {
        try {
          parseArg(a, String(a.default));
        } catch (e) {
          throw new SchemaError(`${aw}.default: ${(e as Error).message}`);
        }
      }
      if ("filter" in a && !a.many) throw new SchemaError(`${aw}.filter: only an argument with many = true filters the reply`);
    });
    const req = c.request;
    if (!Array.isArray(req) || req.length < 1 || req.length > MAX_ITEMS)
      throw new SchemaError(`${what}.request: want 1-${MAX_ITEMS} fields`);
    req.forEach((it, j) => {
      const [e, val] = item(it, `${what}.request`, ENCODINGS);
      if (typeof val === "boolean" || !(isInt(val) || typeof val === "string"))
        throw new SchemaError(`${what}.request: a field is a number or an argument name`);
      if (isInt(val) && !(e in NUMBER_SIZES))
        throw new SchemaError(`${what}.request: a number goes in u8, u16, u32, u64 or i64`);
      if (typeof val === "string" && val !== NOW && !names.has(val))
        throw new SchemaError(`${what}.request: ${JSON.stringify(val)} is not an argument`);
      if (typeof val === "string" && args.some((a) => a.name === val && a.many))
        throw new SchemaError(`${what}.request: ${JSON.stringify(val)} takes many values, which only filter the reply`);
      if (val === NOW && e !== "u64" && e !== "i64")
        throw new SchemaError(`${what}.request: @now (the time) goes in u64 or i64`);
      if (e === "bytes" && j !== req.length - 1) throw new SchemaError(`${what}.request: bytes (the rest) must be last`);
    });
    const filters = new Set(args.filter((a) => "filter" in a).map((a) => a.filter!));
    const reply = c.reply;
    const fields = new Set<string>();
    if (reply != null) {
      if (typeof reply !== "object" || ("each" in reply) === ("one" in reply))
        throw new SchemaError(`${what}.reply: want each = [...] or one = [...]`);
      const items = reply.each ?? reply.one;
      if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS)
        throw new SchemaError(`${what}.reply: want 1-${MAX_ITEMS} fields`);
      items.forEach((it, k) => {
        const [e, val, extras] = item(it, `${what}.reply`, REPLY_ENCODINGS);
        if ((e === "bytes" || e === "text") && (k !== items.length - 1 || "each" in reply))
          throw new SchemaError(`${what}.reply: bytes and text (the rest) come last, in one = [...]`);
        if (typeof val !== "string" || !FIELD_RE.test(val) || fields.has(val))
          throw new SchemaError(`${what}.reply: each field needs its own name`);
        const unknown = Object.keys(extras).filter((x) => x !== "names");
        if (unknown.length) throw new SchemaError(`${what}.reply: unknown keys ${unknown.sort().join(", ")}`);
        if ("names" in extras) {
          const n = extras.names as Record<string, unknown>;
          if (!(e in NUMBER_SIZES) || !n || typeof n !== "object" || !Object.keys(n).every((x) => /^\d+$/.test(x)))
            throw new SchemaError(`${what}.reply: names map numbers to words, on a number field`);
          for (const v of Object.values(n)) text(v, `${what}.reply.names`, 32);
        }
        fields.add(val);
      });
      template(reply.show ?? "", fields, `${what}.reply.show`);
      text(reply.empty ?? "", `${what}.reply.empty`);
    }
    for (const f of filters)
      if (!fields.has(f) || !reply || !("each" in reply))
        throw new SchemaError(`${what}: filter ${JSON.stringify(f)} is not a field of the reply`);
    template(c.done ?? "", names, `${what}.done`);
  }
  return c0;
}

export const command = (cli: Cli, name: string): Command | undefined => cli.commands.find((c) => c.name === name);

const fieldName = (it: Item): string => Object.entries(it).find(([k]) => k !== "names")![1] as string;

/** Field names of a command's `each` reply records, or null. */
export function eachFields(c: Command): string[] | null {
  const items = c.reply?.each;
  return items ? items.map(fieldName) : null;
}

export const requiredArgs = (c: Command): string[] =>
  (c.args ?? []).filter((a) => !("default" in a) && !a.many).map((a) => a.name);

export const refName = (r: string | ScreenRef | undefined): string | undefined =>
  typeof r === "string" ? r : r?.command;

/** Checks an app screen against its commands (tiffin-sdk cli.rs validate_screen). */
export function validateScreen(screen: unknown, cli: Cli): Screen {
  const s = screen as Screen;
  if (!s || typeof s !== "object") throw new SchemaError("screen: want a table");
  const cmd = (k: keyof Screen) => {
    const name = refName(s[k] as string | ScreenRef);
    const c = typeof name === "string" ? command(cli, name) : undefined;
    if (!c) throw new SchemaError(`screen.${k}: no command ${JSON.stringify(name)}`);
    return c;
  };
  const lst = cmd("list");
  let fields = eachFields(lst);
  if (fields === null || requiredArgs(lst).length)
    throw new SchemaError("screen.list: its command must reply with each = [...] and need no arguments");
  if (!fields.includes(s.key)) throw new SchemaError("screen.key: want a field of the list's records");
  fields = [...fields];
  if ("refresh" in s) {
    const r = cmd("refresh");
    const rf = eachFields(r);
    if (rf === null || !rf.includes(s.key) || requiredArgs(r).length)
      throw new SchemaError("screen.refresh: its records need the key field, and it can't need arguments");
    text(typeof s.refresh === "object" ? (s.refresh.label ?? "") : "", "screen.refresh.label", 24);
    fields.push(...rf);
  }
  const cols = s.columns;
  if (!Array.isArray(cols) || cols.length < 1 || cols.length > 8) throw new SchemaError("screen.columns: want 1-8 columns");
  for (const c of cols) {
    if (!c || !fields.includes(c.field)) throw new SchemaError(`screen.columns: ${c?.field} is not a field of the rows`);
    text(c.label ?? "", "screen.columns.label", 24);
    if (typeof (c.countdown ?? false) !== "boolean" || !fields.includes(c.pad ?? fields[0]))
      throw new SchemaError("screen.columns: countdown is true or false; pad names a field");
  }
  if ("add" in s) cmd("add");
  for (const a of s.actions ?? []) {
    const c = a && typeof a === "object" ? command(cli, a.command) : undefined;
    if (!c) throw new SchemaError("screen.actions: each needs a command");
    if (!(c.args ?? []).some((x) => x.name === a.arg) || requiredArgs(c).some((r) => r !== a.arg))
      throw new SchemaError(`screen.actions: ${c.name} must take ${a.arg} and need nothing else`);
    text(a.label ?? "", "screen.actions.label", 24);
    template(a.confirm ?? "", new Set(fields), "screen.actions.confirm");
  }
  text(s.empty ?? "", "screen.empty");
  return s;
}

/** An argument's value: [value for the frame, value to show]. */
export type Parsed = [Bytes | number, string];

export function parseArg(a: Arg, raw: string): Parsed {
  const { type: t, min: lo, max: hi, name } = a;
  if (t === "text") {
    const b = utf8(raw);
    // empty only when the app says so (min = 0), e.g. an optional username
    if ((lo != null && b.length < lo) || (hi != null && b.length > hi) || (!b.length && lo !== 0))
      throw new CommandError(`${a.label || name}: ${lo ?? 1}-${hi ?? 255} bytes`);
    return [b, raw];
  }
  if (t === "int") {
    const s = raw.trim();
    const v = /^0x[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : /^-?\d+$/.test(s) ? Number(s) : NaN;
    if (!Number.isSafeInteger(v)) throw new CommandError(`${a.label || name}: want a number`);
    if ((lo != null && v < lo) || (hi != null && v > hi)) throw new CommandError(`${a.label || name}: ${lo}–${hi}`);
    return [v, raw];
  }
  if (t === "choice") {
    if (!a.choices || !(raw in a.choices))
      throw new CommandError(`${a.label || name}: one of ${Object.keys(a.choices ?? {}).join(", ")}`);
    return [a.choices[raw], raw];
  }
  let b: Bytes;
  if (t === "base32") {
    const s = raw.trim().replace(/[ -]/g, "").toUpperCase();
    try {
      b = base32.decode(s + "=".repeat((8 - (s.length % 8)) % 8)) as Bytes;
    } catch {
      throw new CommandError(`${a.label || name}: not valid base32`);
    }
  } else {
    try {
      b = fromHex(raw.trim());
    } catch {
      throw new CommandError(`${a.label || name}: not valid hex`);
    }
  }
  if ((lo != null && b.length < lo) || (hi != null && b.length > hi))
    throw new CommandError(`${a.label || name}: ${lo || 0}-${hi} bytes`);
  return [b, a.secret ? "(given)" : raw];
}

function packNumber(e: string, v: number, what: string): Bytes {
  const n = NUMBER_SIZES[e];
  const out = new Uint8Array(n);
  const dv = new DataView(out.buffer);
  const big = BigInt(v);
  const ok =
    e === "i64" ? big >= -(1n << 63n) && big < 1n << 63n : big >= 0n && big < 1n << BigInt(8 * n);
  if (!ok) throw new CommandError(`${what}: too large for ${e}`);
  if (e === "u8") dv.setUint8(0, v);
  else if (e === "u16") dv.setUint16(0, v, true);
  else if (e === "u32") dv.setUint32(0, v, true);
  else if (e === "u64") dv.setBigUint64(0, big, true);
  else dv.setBigInt64(0, big, true);
  return out;
}

export function encode(c: Command, got: Record<string, Parsed | Parsed[]>, now?: number): Bytes {
  const parts: Uint8Array[] = [];
  for (const it of c.request) {
    const [e, val] = item(it, "request", ENCODINGS);
    let v: Bytes | number;
    if (typeof val === "number") v = val;
    else if (val === NOW) v = Math.floor(now ?? Date.now() / 1000);
    else {
      const g = got[val as string];
      if (g === undefined || Array.isArray(g[0])) throw new CommandError(`${val}: not given`);
      v = (g as Parsed)[0];
    }
    if (e in NUMBER_SIZES) {
      if (typeof v !== "number") throw new CommandError(`${val}: not a number`);
      parts.push(packNumber(e, v, String(val)));
    } else {
      let b = typeof v === "number" ? utf8(String(v)) : v;
      if (e === "str8" || e === "bytes8") {
        if (b.length > 255) throw new CommandError(`${val}: more than 255 bytes`);
        b = bytes([b.length], b);
      }
      parts.push(b);
    }
  }
  const out = bytes(...parts);
  if (out.length > MAX_PAYLOAD) throw new CommandError("the request is larger than a frame");
  return out;
}

/** One record of `items` from `data`, and the rest. */
export function decode(items: Item[], data: Uint8Array): [Record_, Uint8Array] {
  const rec: Record_ = {};
  for (const it of items) {
    const [e, nameV, extras] = item(it, "reply", REPLY_ENCODINGS);
    const name = nameV as string;
    if (e === "bytes" || e === "text") {
      rec[name] = e === "text" ? fromUtf8(data) : hex(data);
      data = new Uint8Array(0);
    } else if (e in NUMBER_SIZES) {
      const n = NUMBER_SIZES[e];
      if (data.length < n) throw new CommandError("the app's reply is shorter than its commands say");
      const dv = new DataView(data.buffer, data.byteOffset, n);
      const v =
        e === "u8"
          ? dv.getUint8(0)
          : e === "u16"
            ? dv.getUint16(0, true)
            : e === "u32"
              ? dv.getUint32(0, true)
              : Number(e === "u64" ? dv.getBigUint64(0, true) : dv.getBigInt64(0, true));
      data = data.subarray(n);
      const names = (extras.names ?? {}) as Record<string, string>;
      rec[name] = names[String(v)] ?? v;
    } else {
      if (!data.length || data.length < 1 + data[0]) throw new CommandError("the app's reply is shorter than its commands say");
      const b = data.subarray(1, 1 + data[0]);
      data = data.subarray(1 + data[0]);
      rec[name] = e === "str8" ? fromUtf8(b) : hex(b);
    }
  }
  return [rec, data];
}

export function render(tpl: string, values: Record<string, unknown>): string {
  return tpl.replace(TEMPLATE_RE, (_m, name: string, align: string, zero: string, width: string | undefined) => {
    const v = values[name] ?? "";
    if (width === undefined) return String(v);
    let w = /^\d+$/.test(width) ? Number(width) : values[width];
    w = typeof w === "number" && w >= 0 && w <= 64 ? w : 0;
    const s = String(v);
    if (zero && typeof v === "number") return s.padStart(w as number, "0");
    if (align === ">" || (!align && typeof v === "number")) return s.padStart(w as number);
    return s.padEnd(w as number);
  });
}

/** Form values {arg: text, or a list for a `many` argument} as the frame and shown values. */
export function parseValues(c: Command, values: Record<string, string | string[] | undefined>) {
  const got: Record<string, Parsed | Parsed[]> = {};
  for (const a of c.args ?? []) {
    const v = values[a.name];
    if (a.many) got[a.name] = ((v as string[] | undefined) ?? []).map((x) => parseArg(a, x));
    else if (v != null && v !== "") got[a.name] = parseArg(a, String(v));
    else if ("default" in a) got[a.name] = parseArg(a, String(a.default));
    else throw new CommandError(`${a.label || a.name} is needed`);
  }
  return got;
}

export type Result = { records: Record_[]; done?: undefined } | { records?: undefined; done: string };

/** The result of a command's reply (status byte first). */
export function interpret(cli: Cli, c: Command, got: Record<string, Parsed | Parsed[]>, r: Uint8Array): Result {
  if (!r.length) throw new CommandError("No answer from the app");
  if (r[0] !== 0) throw new CommandError(cli.errors?.[String(r[0])] ?? `The app said no (status ${r[0]})`);
  let data = r.subarray(1);
  const reply = c.reply;
  if (!reply) {
    const shown: Record<string, unknown> = {};
    // a `many` argument is a list of parsed values; it shows as the list
    for (const [k, v] of Object.entries(got)) shown[k] = v.length === 0 || Array.isArray(v[0]) ? v : (v as Parsed)[1];
    return { done: c.done ? render(c.done, shown) : "" };
  }
  if (reply.one) return { records: [decode(reply.one, data)[0]] };
  const recs: Record_[] = [];
  while (data.length) {
    const [rec, rest] = decode(reply.each!, data);
    recs.push(rec);
    data = rest;
  }
  for (const a of c.args ?? []) {
    const want = got[a.name] as Parsed[] | undefined;
    if (a.filter && want?.length) {
      const names = want.map((x) => x[1]);
      const have = new Set(recs.map((x) => x[a.filter!]));
      const missing = names.filter((n) => !have.has(n));
      if (missing.length) throw new CommandError(`Not found: ${missing.join(", ")}`);
      return { records: recs.filter((x) => names.includes(String(x[a.filter!]))) };
    }
  }
  return { records: recs };
}
