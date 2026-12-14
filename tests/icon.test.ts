// SPDX-License-Identifier: Apache-2.0
// icon.ts: the same rules as cargo-tiffin's package/icon.rs.
import { describe, expect, it } from "vitest";
import { iconProblem, MAX_ICON, shownColor, shownIcon } from "../src/lib/tiffin/icon";

const OK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <circle cx="32" cy="32" r="20" fill="#fff"/>
  <g transform="rotate(45 32 32)"><path d="M20 32h24" stroke="#123" stroke-width="4"/></g>
</svg>`;

describe("app icons", () => {
  it("are plain drawings", () => {
    expect(iconProblem(OK)).toBeNull();
    expect(shownIcon(OK)).toBe(OK);
    expect(shownColor("#00946e")).toBe("#00946e");
  });

  it("refuse anything else", () => {
    const inside = (x: string) => OK.replace("</svg>", `${x}</svg>`);
    for (const [x, why] of [
      ['<?xml version="1.0"?>', "only shapes"],
      ["<!-- hi -->", "only shapes"],
      ["<script>alert(1)</script>", "isn't allowed"],
      ['<text x="1">hi</text>', "isn't allowed"],
      ['<image href="https://x"/>', "isn't allowed"],
      ['<path d="M0 0" onload="x()"/>', "not an attribute"],
      ['<path d="M0 0" style="fill:red"/>', "not an attribute"],
      ['<path d="M0 0" fill="url(#g)"/>', "only numbers"],
      ['<path d="M0 0" fill="&amp;"/>', "only numbers"],
      ["<path d='M0 0'/>", "only shapes"],
      ['<path d="M0 0">', "doesn't close"],
    ]) expect(iconProblem(inside(x)), x).toContain(why);
    expect(iconProblem(OK.replace("0 0 64 64", "0 0 24 24"))).toContain("viewBox");
    expect(iconProblem(OK.replace(' xmlns="http://www.w3.org/2000/svg"', ""))).toContain("xmlns");
    expect(iconProblem(OK + OK)).toContain("only shapes");
    expect(iconProblem(inside(" ".repeat(MAX_ICON)))).toContain("at most");
    expect(shownIcon(inside("<script/>"))).toBeNull();
    expect(shownIcon(42)).toBeNull();
    expect(shownColor("red")).toBeNull();
    expect(shownColor("#12345g")).toBeNull();
  });
});
