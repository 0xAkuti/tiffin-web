// SPDX-License-Identifier: Apache-2.0
// `tiffin.form`: a page asks Tiffin for a dialog with a few fields (tiffin docs/app-pages.md). The
// dialog is Tiffin's own, headed with the app's icon and name, so a page can't pass it off as
// Tiffin's: everything in it is plain text the page gave, checked here.

/** A field: text, an email address, or a password or PIN (not shown as typed). */
export interface FormField {
  name: string;
  label: string;
  type: "text" | "email" | "password";
  value: string;
  placeholder: string;
  /** length limits, in characters */
  min: number;
  max: number;
  /** a phone shows its number pad */
  numeric: boolean;
  /** may be left empty */
  optional: boolean;
  /** half the width: two such fields side by side */
  half: boolean;
}

export interface FormSpec {
  title: string;
  /** a warning above the fields */
  warn: string;
  /** a line below the fields */
  note: string;
  fields: FormField[];
  submit: string;
  /** the submit button is red: the action can't be undone */
  danger: boolean;
}

/** What a page may show after its form went through: a heading, a line, commands to copy, and
 *  one more text to copy (a public key). */
export interface FormResult {
  title: string;
  text: string;
  code: string[];
  copy: { label: string; text: string } | null;
}

export const MAX_FIELDS = 8;
export const MAX_FIELD_LENGTH = 256;
export const MAX_COPY = 4096;
const NAME = /^[a-z][a-z0-9_]{0,23}$/;

export class FormError extends Error {}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f]/;

function text(v: unknown, what: string, max: number, required = false): string {
  if (v === undefined || v === null) {
    if (required) throw new FormError(`form: ${what} is required`);
    return "";
  }
  if (typeof v !== "string" || v.length > max || CONTROL.test(v)) throw new FormError(`form: ${what} is a line of up to ${max} characters`);
  if (required && !v.trim()) throw new FormError(`form: ${what} is required`);
  return v;
}

function flag(v: unknown, what: string): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v !== "boolean") throw new FormError(`form: ${what} is true or false`);
  return v;
}

function length(v: unknown, what: string, fallback: number): number {
  if (v === undefined || v === null) return fallback;
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > MAX_FIELD_LENGTH) throw new FormError(`form: ${what} is 0 to ${MAX_FIELD_LENGTH}`);
  return v as number;
}

function only(o: Record<string, unknown>, keys: string[], what: string) {
  const extra = Object.keys(o).find((k) => !keys.includes(k));
  if (extra) throw new FormError(`form: ${what} has no ${extra.slice(0, 20)}`);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A page's form, checked; throws FormError with what's wrong. */
export function checkForm(spec: unknown): FormSpec {
  if (!isObject(spec)) throw new FormError("form: an object with a title, fields and submit");
  only(spec, ["title", "warn", "note", "fields", "submit", "danger"], "the form");
  const fields = spec.fields ?? [];
  if (!Array.isArray(fields) || fields.length > MAX_FIELDS) throw new FormError(`form: up to ${MAX_FIELDS} fields`);
  const names = new Set<string>();
  const out: FormField[] = fields.map((f: unknown, i) => {
    if (!isObject(f)) throw new FormError(`form: field ${i} is an object`);
    only(f, ["name", "label", "type", "value", "placeholder", "min", "max", "numeric", "optional", "half"], `field ${i}`);
    if (typeof f.name !== "string" || !NAME.test(f.name)) throw new FormError(`form: field ${i}'s name is lowercase letters, digits and _`);
    if (names.has(f.name)) throw new FormError(`form: two fields named ${f.name}`);
    names.add(f.name);
    const type = f.type ?? "text";
    if (type !== "text" && type !== "email" && type !== "password") throw new FormError(`form: ${f.name}'s type is text, email or password`);
    const min = length(f.min, `${f.name}'s min`, 0);
    const max = length(f.max, `${f.name}'s max`, MAX_FIELD_LENGTH);
    if (min > max) throw new FormError(`form: ${f.name}'s min is above its max`);
    return {
      name: f.name,
      label: text(f.label, `${f.name}'s label`, 40, true),
      type,
      value: text(f.value, `${f.name}'s value`, max),
      placeholder: text(f.placeholder, `${f.name}'s placeholder`, 60),
      min,
      max,
      numeric: flag(f.numeric, `${f.name}'s numeric`),
      optional: flag(f.optional, `${f.name}'s optional`),
      half: flag(f.half, `${f.name}'s half`),
    };
  });
  return {
    title: text(spec.title, "the title", 40, true),
    warn: text(spec.warn, "warn", 240),
    note: text(spec.note, "note", 240),
    fields: out,
    submit: text(spec.submit, "submit", 24, true),
    danger: flag(spec.danger, "danger"),
  };
}

/** What a page's submit handler gave back: nothing (the dialog closes) or a FormResult. */
export function checkResult(r: unknown): FormResult | null {
  if (r === undefined || r === null) return null;
  if (!isObject(r)) throw new FormError("form: the handler returns nothing or { title, text, code, copy }");
  only(r, ["title", "text", "code", "copy"], "the result");
  const code = r.code ?? [];
  if (!Array.isArray(code) || code.length > 4) throw new FormError("form: code is up to 4 lines");
  let copy: FormResult["copy"] = null;
  if (r.copy != null) {
    if (!isObject(r.copy)) throw new FormError("form: copy is { label, text }");
    only(r.copy, ["label", "text"], "copy");
    if (typeof r.copy.text !== "string" || !r.copy.text || r.copy.text.length > MAX_COPY) throw new FormError(`form: copy's text is up to ${MAX_COPY} characters`);
    copy = { label: text(r.copy.label, "copy's label", 24, true), text: r.copy.text };
  }
  return {
    title: text(r.title, "the result's title", 40, true),
    text: text(r.text, "the result's text", 240),
    code: code.map((c, i) => text(c, `code line ${i}`, 200, true)),
    copy,
  };
}

/** The values a person typed, checked against the form: a message for the first that's wrong. */
export function formProblem(spec: FormSpec, values: Record<string, string>): string | null {
  for (const f of spec.fields) {
    const v = values[f.name] ?? "";
    if (!v && !f.optional) return `${f.label}: fill this in`;
    if (v && v.length < f.min) return `${f.label}: at least ${f.min} characters`;
    if (v.length > f.max) return `${f.label}: at most ${f.max} characters`;
    if (v && f.type === "email" && !/^[^\s@]+@[^\s@]+$/.test(v)) return `${f.label}: an email address`;
  }
  return null;
}
