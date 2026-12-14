// SPDX-License-Identifier: Apache-2.0
// `tiffin.form` (tiffin docs/app-pages.md): what a page may put in Tiffin's dialog, and what may
// come back from its submit handler.
import { describe, expect, it } from "vitest";
import { checkForm, checkResult, formProblem, FormError, MAX_FIELDS } from "../src/lib/page/form";

const pin = { title: "Change PIN", submit: "Change", fields: [{ name: "old", label: "Current PIN", type: "password" }] };

describe("a page's form", () => {
  it("takes plain text and the known field kinds", () => {
    const f = checkForm({
      ...pin,
      warn: "Careful",
      fields: [
        { name: "name", label: "Name", value: "Ada", max: 39, half: true },
        { name: "email", label: "Email", type: "email", optional: true, half: true },
        { name: "pin", label: "PIN", type: "password", min: 6, max: 8, numeric: true },
      ],
    });
    expect(f.fields.map((x) => [x.name, x.type, x.half, x.optional])).toEqual([
      ["name", "text", true, false],
      ["email", "email", true, true],
      ["pin", "password", false, false],
    ]);
    expect(f).toMatchObject({ title: "Change PIN", warn: "Careful", note: "", danger: false });
  });

  it("refuses markup's ways in: unknown keys, other types, control characters, long text", () => {
    expect(() => checkForm({ ...pin, html: "<b>x</b>" })).toThrow(FormError);
    expect(() => checkForm({ ...pin, fields: [{ name: "x", label: "X", type: "file" }] })).toThrow(/text, email or password/);
    expect(() => checkForm({ ...pin, fields: [{ name: "x", label: "X", onclick: "f" }] })).toThrow(/has no onclick/);
    expect(() => checkForm({ ...pin, title: "a\nb" })).toThrow(/title/);
    expect(() => checkForm({ ...pin, title: "x".repeat(41) })).toThrow(/title/);
    expect(() => checkForm({ ...pin, submit: "" })).toThrow(/submit/);
    expect(() => checkForm({ ...pin, fields: [{ name: "Bad-Name", label: "X" }] })).toThrow(/name/);
    expect(() => checkForm({ ...pin, fields: [pin.fields[0], pin.fields[0]] })).toThrow(/two fields/);
    expect(() => checkForm({ ...pin, fields: Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({ name: `f${i}`, label: "F" })) })).toThrow(/up to/);
    expect(() => checkForm({ ...pin, fields: [{ name: "x", label: "X", min: 9, max: 8 }] })).toThrow(/above its max/);
    expect(() => checkForm("<form>")).toThrow(FormError);
  });

  it("checks what was typed before the page hears of it", () => {
    const f = checkForm({
      ...pin,
      fields: [
        { name: "pin", label: "PIN", type: "password", min: 6 },
        { name: "email", label: "Email", type: "email", optional: true },
      ],
    });
    expect(formProblem(f, { pin: "", email: "" })).toBe("PIN: fill this in");
    expect(formProblem(f, { pin: "123", email: "" })).toBe("PIN: at least 6 characters");
    expect(formProblem(f, { pin: "123456", email: "nope" })).toBe("Email: an email address");
    expect(formProblem(f, { pin: "123456", email: "" })).toBeNull();
    expect(formProblem(f, { pin: "123456", email: "a@b.org" })).toBeNull();
  });
});

describe("a form's result", () => {
  it("is nothing, or a title with a line, commands and one text to copy", () => {
    expect(checkResult(undefined)).toBeNull();
    expect(checkResult(null)).toBeNull();
    expect(checkResult({ title: "Public key saved", code: ["gpg --import k.asc"], copy: { label: "Copy key", text: "-----BEGIN" } })).toEqual({
      title: "Public key saved",
      text: "",
      code: ["gpg --import k.asc"],
      copy: { label: "Copy key", text: "-----BEGIN" },
    });
  });

  it("refuses anything else", () => {
    expect(() => checkResult("done")).toThrow(FormError);
    expect(() => checkResult({ title: "x", html: "<b>" })).toThrow(/has no html/);
    expect(() => checkResult({ title: "x", code: ["a", "b", "c", "d", "e"] })).toThrow(/4 lines/);
    expect(() => checkResult({ title: "x", copy: { label: "c", text: "x".repeat(5000) } })).toThrow(/4096/);
    expect(() => checkResult({ text: "no title" })).toThrow(/title/);
  });
});
