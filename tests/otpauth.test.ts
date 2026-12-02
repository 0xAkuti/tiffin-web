// SPDX-License-Identifier: Apache-2.0
import { base64 } from "@scure/base";
import { describe, expect, it } from "vitest";
import { accountName, parseOtp, uniqueNames, OtpError } from "../src/lib/tiffin/otpauth";
import { bytes, utf8 } from "../src/lib/tiffin/bytes";

describe("otpauth links", () => {
  it("reads a website's QR code", () => {
    const [a] = parseOtp("otpauth://totp/GitHub:alice%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub");
    expect(a).toEqual({
      type: "totp",
      issuer: "GitHub",
      account: "alice@example.com",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "sha1",
      digits: 6,
      period: 30,
    });
    expect(accountName(a)).toBe("GitHub (alice@example.com)");
  });

  it("reads the algorithm, digits and period, and an issuer only in the label", () => {
    const [a] = parseOtp("otpauth://totp/ACME%20Co:john?secret=jbsw%20y3dp&algorithm=SHA256&digits=8&period=60");
    expect(a).toMatchObject({ issuer: "ACME Co", account: "john", secret: "JBSWY3DP", algorithm: "sha256", digits: 8, period: 60 });
  });

  it("refuses what isn't an authenticator code", () => {
    expect(() => parseOtp("https://example.com")).toThrow(OtpError);
    expect(() => parseOtp("otpauth://totp/x?secret=not-base32!")).toThrow(/base32/);
    expect(() => parseOtp("otpauth://totp/x")).toThrow(/no secret/);
  });

  it("keeps names to the app's 32 bytes, and unique", () => {
    const long = { type: "totp" as const, issuer: "Example", account: "a.very.long.address@example.com", secret: "A", algorithm: "sha1" as const, digits: 6, period: 30 };
    expect(accountName(long)).toBe("Example");
    expect(uniqueNames([long, long], ["Example"])).toEqual(["Example 2", "Example 3"]);
  });
});

// a protobuf as Google Authenticator writes its export
const varint = (n: number) => {
  const out: number[] = [];
  while (n > 127) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return out;
};
const ld = (field: number, b: Uint8Array) => bytes(varint(field * 8 + 2), varint(b.length), b);
const vi = (field: number, v: number) => bytes(varint(field * 8), varint(v));

describe("Google Authenticator's export", () => {
  it("reads every account in it", () => {
    const acct = (secret: number[], name: string, issuer: string, algo: number, digits: number, type: number) =>
      ld(1, bytes(ld(1, Uint8Array.from(secret)), ld(2, utf8(name)), ld(3, utf8(issuer)), vi(4, algo), vi(5, digits), vi(6, type)));
    const payload = bytes(
      acct([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef], "GitHub:alice", "GitHub", 1, 1, 2),
      acct([1, 2, 3, 4, 5], "bob@example.com", "", 2, 2, 2),
      acct([9, 9, 9, 9, 9], "counter", "Old", 1, 1, 1),
      vi(2, 1),
      vi(3, 1),
    );
    const uri = `otpauth-migration://offline?data=${encodeURIComponent(base64.encode(payload))}`;
    const got = parseOtp(uri);
    expect(got.map((a) => [a.type, a.issuer, a.account, a.secret, a.algorithm, a.digits])).toEqual([
      ["totp", "GitHub", "alice", "JBSWY3DPEHPK3PXP", "sha1", 6],
      ["totp", "", "bob@example.com", "AEBAGBAF", "sha256", 8],
      ["hotp", "Old", "counter", "BEEQSCIJ", "sha1", 6],
    ]);
  });
});
