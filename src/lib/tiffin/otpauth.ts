// SPDX-License-Identifier: Apache-2.0
// What authenticator QR codes hold: an otpauth:// link (one account, Google's Key Uri Format, as
// websites show it) or Google Authenticator's export (otpauth-migration://offline?data=..., a
// protobuf with many accounts). Read here, in the page; the secret goes only to the Dabao.

import { base32, base64 } from "@scure/base";
import { utf8 } from "./bytes";

export interface OtpAccount {
  type: "totp" | "hotp";
  issuer: string;
  account: string;
  /** base32, no padding */
  secret: string;
  algorithm: "sha1" | "sha256" | "sha512" | "md5";
  digits: number;
  period: number;
}

export class OtpError extends Error {}

const ALGOS = ["sha1", "sha256", "sha512", "md5"] as const;

/** One or more accounts from a QR code's text. */
export function parseOtp(text: string): OtpAccount[] {
  const t = text.trim();
  if (/^otpauth-migration:/i.test(t)) return parseMigration(t);
  if (/^otpauth:/i.test(t)) return [parseUri(t)];
  throw new OtpError("This QR code isn't for an authenticator (no otpauth:// link in it)");
}

export function parseUri(uri: string): OtpAccount {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    throw new OtpError("The otpauth:// link is damaged");
  }
  const type = u.hostname.toLowerCase() || u.pathname.replace(/^\/\//, "").split("/")[0].toLowerCase();
  if (type !== "totp" && type !== "hotp") throw new OtpError(`An unknown kind of code (${type})`);
  // the label: /Issuer:account, or /account
  const path = decodeURIComponent(u.pathname.replace(/^\/+/, "").replace(/^(totp|hotp)\//i, ""));
  const colon = path.indexOf(":");
  const labelIssuer = colon >= 0 ? path.slice(0, colon).trim() : "";
  const account = (colon >= 0 ? path.slice(colon + 1) : path).trim();
  const q = u.searchParams;
  const secret = (q.get("secret") ?? "").replace(/[\s=-]/g, "").toUpperCase();
  if (!secret) throw new OtpError("The link has no secret");
  try {
    base32.decode(secret + "=".repeat((8 - (secret.length % 8)) % 8));
  } catch {
    throw new OtpError("The link's secret isn't valid base32");
  }
  const algorithm = (q.get("algorithm") ?? "sha1").toLowerCase() as OtpAccount["algorithm"];
  if (!ALGOS.includes(algorithm)) throw new OtpError(`An unknown algorithm (${algorithm})`);
  const digits = Number(q.get("digits") ?? 6);
  const period = Number(q.get("period") ?? 30);
  return {
    type,
    issuer: (q.get("issuer") ?? labelIssuer).trim(),
    account,
    secret: secret.replace(/=+$/, ""),
    algorithm,
    digits: Number.isInteger(digits) ? digits : 6,
    period: Number.isInteger(period) && period > 0 ? period : 30,
  };
}

// --- Google Authenticator's export: MigrationPayload { repeated OtpParameters otp_parameters = 1 }
// OtpParameters { bytes secret = 1; string name = 2; string issuer = 3; Algorithm algorithm = 4;
// DigitCount digits = 5; OtpType type = 6; int64 counter = 7 }

type Field = { n: number; wire: number; v: number | Uint8Array };

function* fields(b: Uint8Array): Generator<Field> {
  let i = 0;
  const varint = () => {
    let v = 0,
      mul = 1;
    for (;;) {
      if (i >= b.length) throw new OtpError("The export is damaged");
      const x = b[i++];
      v += (x & 0x7f) * mul;
      if (!(x & 0x80)) return v;
      mul *= 128;
    }
  };
  while (i < b.length) {
    const key = varint();
    const n = Math.floor(key / 8);
    const wire = key & 7;
    if (wire === 0) yield { n, wire, v: varint() };
    else if (wire === 2) {
      const len = varint();
      if (i + len > b.length) throw new OtpError("The export is damaged");
      yield { n, wire, v: b.subarray(i, i + len) };
      i += len;
    } else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else throw new OtpError("The export is damaged");
  }
}

export function parseMigration(uri: string): OtpAccount[] {
  let data: Uint8Array;
  try {
    const raw = new URL(uri).searchParams.get("data") ?? "";
    // URLSearchParams turns "+" into " "; base64 wants it back
    const b64 = raw.replace(/ /g, "+").replace(/-/g, "+").replace(/_/g, "/");
    data = base64.decode(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  } catch {
    throw new OtpError("The export QR code is damaged");
  }
  const dec = new TextDecoder();
  const out: OtpAccount[] = [];
  for (const f of fields(data)) {
    if (f.n !== 1 || f.wire !== 2) continue;
    const a: OtpAccount = { type: "totp", issuer: "", account: "", secret: "", algorithm: "sha1", digits: 6, period: 30 };
    for (const g of fields(f.v as Uint8Array)) {
      if (g.n === 1 && g.wire === 2) a.secret = base32.encode(g.v as Uint8Array).replace(/=+$/, "");
      else if (g.n === 2 && g.wire === 2) {
        // the name is often "Issuer:account"
        const name = dec.decode(g.v as Uint8Array);
        const c = name.indexOf(":");
        a.account = (c >= 0 ? name.slice(c + 1) : name).trim();
        if (c >= 0 && !a.issuer) a.issuer = name.slice(0, c).trim();
      } else if (g.n === 3 && g.wire === 2) a.issuer = dec.decode(g.v as Uint8Array).trim();
      else if (g.n === 4 && g.wire === 0) a.algorithm = ({ 2: "sha256", 3: "sha512", 4: "md5" } as const)[g.v as number] ?? "sha1";
      else if (g.n === 5 && g.wire === 0) a.digits = g.v === 2 ? 8 : 6;
      else if (g.n === 6 && g.wire === 0) a.type = g.v === 1 ? "hotp" : "totp";
    }
    if (a.secret) out.push(a);
  }
  if (!out.length) throw new OtpError("The export holds no accounts");
  return out;
}

/** A short name for an account, at most `max` bytes: "GitHub (alice)", or the part that fits. */
export function accountName(a: OtpAccount, max = 32): string {
  const fits = (s: string) => utf8(s).length <= max;
  const both = a.issuer && a.account && a.issuer !== a.account ? `${a.issuer} (${a.account})` : a.issuer || a.account || "Account";
  if (fits(both)) return both;
  const one = a.issuer || a.account;
  if (fits(one)) return one;
  let s = one;
  while (!fits(s + "…")) s = s.slice(0, -1);
  return s + "…";
}

/** Names for several accounts, made unique ("GitHub", "GitHub 2"). */
export function uniqueNames(accounts: OtpAccount[], taken: string[] = [], max = 32): string[] {
  const used = new Set(taken);
  return accounts.map((a) => {
    let n = accountName(a, max);
    for (let k = 2; used.has(n); k++) n = `${accountName(a, max - 3)} ${k}`;
    used.add(n);
    return n;
  });
}
