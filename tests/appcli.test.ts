// SPDX-License-Identifier: Apache-2.0
// appcli.ts: arguments of declared commands (tiffin docs/app-commands.md).
import { describe, expect, it } from "vitest";
import { CommandError, parseArg, validate, type Arg } from "../src/lib/tiffin/appcli";

describe("text arguments", () => {
  it("are empty only when the app allows it with min = 0", () => {
    expect(parseArg({ name: "user", type: "text", min: 0, max: 4 } as Arg, "")).toEqual([new Uint8Array(0), ""]);
    expect(() => parseArg({ name: "n", type: "text" } as Arg, "")).toThrow(CommandError);
    expect(() => parseArg({ name: "n", type: "text", min: 1, max: 4 } as Arg, "")).toThrow("1-4 bytes");
    expect(() => parseArg({ name: "n", type: "text", min: 0, max: 4 } as Arg, "hello")).toThrow("0-4 bytes");
  });
});

describe("many values", () => {
  it("only filter the reply, they are never sent", () => {
    const cmd = { name: "type", request: [{ u8: 1 }, { bytes: "text" }], args: [{ name: "text", type: "text", many: true }] };
    expect(() => validate({ name: "typer", commands: [cmd] })).toThrow("only filter the reply");
  });
});
