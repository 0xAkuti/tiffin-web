// SPDX-License-Identifier: Apache-2.0
// The passwords app's requests (tiffin-apps libs/tiffin-passwords-core, tiffin docs/passwords.md):
// logins on the Dabao, a password only after a touch, new ones from its random number generator.

import { bytes, fromUtf8, utf8, type Bytes } from "./bytes";
import { TOUCH_TIMEOUT, type Transport } from "./transport";

export const PASSWORDS_APP_ID = "io.github.0xakuti.tiffin.passwords";

export const LOWER = 1;
export const UPPER = 2;
export const DIGITS = 4;
export const SYMBOLS = 8;

export const MAX_NAME = 24;
export const MAX_USER = 40;
export const MAX_PASSWORD = 64;
export const MIN_LENGTH = 8;

const ERRORS: Record<number, string> = {
  1: "The Dabao didn’t take that",
  2: "A login with this name already exists",
  3: "This login isn’t on the Dabao any more",
  4: "No room for more logins",
  5: "Nobody touched the Dabao",
  6: "Set up your Dabao first",
  7: "Refused on the Dabao",
  8: "The Dabao is waiting for another touch",
};

export class PasswordsError extends Error {
  constructor(readonly code: number) {
    super(ERRORS[code] ?? `The passwords app answered ${code}`);
  }
}

export interface Login {
  name: string;
  user: string;
}

/** Length in bytes of `s` as the Dabao keeps it. */
export const byteLength = (s: string): number => utf8(s).length;

function text(s: string, min: number, max: number, what: string): Bytes {
  const b = utf8(s);
  if (b.length < min || b.length > max) throw new Error(`${what} is too ${b.length < min ? "short" : "long"}`);
  return bytes([b.length], b);
}

/** Reads length-prefixed texts from `r`, starting at `at`, until the end. */
function texts(r: Uint8Array, at: number): string[] {
  const out: string[] = [];
  while (at < r.length) {
    const n = r[at];
    if (at + 1 + n > r.length) throw new Error("The passwords app answered something unexpected");
    out.push(fromUtf8(r.subarray(at + 1, at + 1 + n)));
    at += 1 + n;
  }
  return out;
}

export class Passwords {
  constructor(
    private t: Transport,
    private target: string,
  ) {}

  private async ask(payload: Uint8Array, timeoutMs?: number): Promise<Uint8Array> {
    const r = await this.t.request(this.target, payload, timeoutMs);
    if (!r.length) throw new Error("No answer from the passwords app");
    if (r[0] !== 0) throw new PasswordsError(r[0]);
    return r;
  }

  async list(): Promise<Login[]> {
    const t = texts(await this.ask(Uint8Array.of(1)), 1);
    const out: Login[] = [];
    for (let i = 0; i + 1 < t.length; i += 2) out.push({ name: t[i], user: t[i + 1] });
    return out;
  }

  /** Keeps a login: with `password`, or a new one of `length` characters from `classes`. Answers the password. */
  async add(name: string, user: string, how: { password: string } | { length: number; classes: number }): Promise<string> {
    const head = bytes(text(name, 1, MAX_NAME, "The name"), text(user, 0, MAX_USER, "The username"));
    const tail =
      "password" in how ? bytes([0, 0], utf8(how.password).subarray(0, MAX_PASSWORD + 1)) : bytes([how.length, how.classes]);
    if ("password" in how) text(how.password, 1, MAX_PASSWORD, "The password");
    return texts(await this.ask(bytes([2], head, tail)), 1)[0];
  }

  /** The login's username and password; the Dabao waits for a touch first. */
  async show(name: string): Promise<{ user: string; password: string }> {
    const [user, password] = texts(await this.ask(bytes([3], text(name, 1, MAX_NAME, "The name")), TOUCH_TIMEOUT), 1);
    return { user, password };
  }

  /** Removes a login; the Dabao waits for a touch first. */
  async remove(name: string): Promise<void> {
    await this.ask(bytes([4], text(name, 1, MAX_NAME, "The name")), TOUCH_TIMEOUT);
  }

  /** A new password from the Dabao's random number generator, not kept. */
  async generate(length: number, classes: number): Promise<string> {
    return texts(await this.ask(Uint8Array.of(5, length, classes)), 1)[0];
  }
}
