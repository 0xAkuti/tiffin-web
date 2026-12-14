// SPDX-License-Identifier: Apache-2.0
// An app's icon (host.json `icon` and `color`): a small SVG drawing on the app's tin. The same
// rules as cargo-tiffin's package/icon.rs, which refuses to build an app whose icon breaks them.
// The page shows an icon only as an image (an <img> of a data: URL), where nothing in it runs; an
// icon that breaks the rules isn't shown at all (the app gets its letter).

/** Largest icon, in bytes. */
export const MAX_ICON = 1024;

const ELEMENTS = ["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"];
const ATTRIBUTES = new Set([
  "d", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points", "fill",
  "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset",
  "stroke-miterlimit", "opacity", "fill-opacity", "stroke-opacity", "fill-rule", "clip-rule", "transform",
]);
const XMLNS = "http://www.w3.org/2000/svg";

/** What is wrong with an icon, or null if it is a plain drawing as the rules want. */
export function iconProblem(svg: string): string | null {
  const size = new TextEncoder().encode(svg).length;
  if (size > MAX_ICON) return `${size} bytes, at most ${MAX_ICON}`;
  const tag = /^\s*<(\/?)([a-zA-Z0-9-]*)((?:\s+[a-zA-Z0-9-]+="[^"]*")*)\s*(\/?)>/;
  const attr = /\s+([a-zA-Z0-9-]+)="([^"]*)"/g;
  const open: string[] = [];
  let rest = svg;
  let rootDone = false;
  while (rest.trim()) {
    const m = tag.exec(rest);
    if (rootDone || !m || !m[2]) return "only shapes, one <svg> holding them";
    rest = rest.slice(m[0].length);
    const [, closing, el, attrs, selfClosing] = m;
    if (closing) {
      if (attrs || selfClosing || open.pop() !== el) return `</${el}> doesn't close the open element`;
      rootDone = open.length === 0;
      continue;
    }
    if (!ELEMENTS.includes(el) || (el === "svg") !== (open.length === 0)) return `<${el}> isn't allowed there`;
    let xmlns = false;
    let view = false;
    for (const [, a, v] of attrs.matchAll(attr)) {
      if (a === "xmlns" || a === "viewBox") {
        if (el !== "svg") return `${a} only on <svg>`;
        if (a === "xmlns" ? v !== XMLNS : v !== "0 0 64 64") return `want <svg xmlns="${XMLNS}" viewBox="0 0 64 64">`;
        if (a === "xmlns") xmlns = true;
        else view = true;
      } else if (!ATTRIBUTES.has(a)) return `<${el}> ${a}: not an attribute icons have`;
      else if (!(a === "transform" ? /^[a-zA-Z0-9 #.,\-+%()]*$/ : /^[a-zA-Z0-9 #.,\-+%]*$/).test(v))
        return `<${el}> ${a}: only numbers, colours and plain words`;
    }
    if (el === "svg" && !(xmlns && view)) return `want <svg xmlns="${XMLNS}" viewBox="0 0 64 64">`;
    if (selfClosing) rootDone = open.length === 0;
    else open.push(el);
  }
  return rootDone ? null : "want one <svg> … </svg>";
}

/** The icon if it may be shown, else null. */
export const shownIcon = (svg: unknown): string | null => (typeof svg === "string" && iconProblem(svg) === null ? svg : null);

/** A tin colour if it is #rrggbb, else null. */
export const shownColor = (c: unknown): string | null => (typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null);
