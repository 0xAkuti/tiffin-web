// SPDX-License-Identifier: Apache-2.0
// An app's own page (tiffin docs/app-pages.md), made ready for a sandboxed frame: a content
// policy that lets it load nothing from the network, Tiffin's styles, and `window.tiffin`, the
// page's only way to the Dabao. The frame (AppFrame.svelte) has an opaque origin: no cookies,
// storage, WebHID or this site's keys. The page says hello to its parent and is given a
// MessagePort: everything it asks for goes through it to AppFrame, which sends requests to the
// page's own app only.

import uiV1 from "./ui-v1.css?raw";
import siteCss from "../../app.css?raw";
import geistUrl from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import monoUrl from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";

/** What a page knows about its app. */
export interface PageApp {
  id: string;
  /** the app's identity (16 hex digits) */
  identity: string;
  title: string;
  version: string;
  /** seconds left in a touch window opened with a hold of PB1, else 0 */
  unlocked: number;
}

/** The space around a page inside its frame, so shadows and focus rings aren't cut off. */
export const FRAME_PAD = 6;

function fontsOrigin(): string {
  return new URL(geistUrl, location.href).origin;
}

/** Nothing from the network; fonts only from this site. */
export function policy(): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "media-src data: blob:",
    `font-src ${fontsOrigin()}`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}

function css(): string {
  const font = (family: string, url: string) =>
    `@font-face{font-family:"${family}";font-style:normal;font-display:swap;font-weight:100 900;` +
    `src:url(${JSON.stringify(new URL(url, location.href).href)}) format("woff2-variations");}`;
  return [
    font("Geist Variable", geistUrl),
    font("JetBrains Mono Variable", monoUrl),
    siteCss.replace(/^@import[^;]*;$/gm, ""),
    `html,body{background:transparent}body{padding:${FRAME_PAD}px;overflow:hidden}`,
  ].join("\n");
}

/** Runs first in the page: `window.tiffin`. Kept to plain ES2020 and its own names; `__TIFFIN_APP__` is replaced. */
function bridge(): void {
  const app = { ...(__TIFFIN_APP__ as PageApp) };
  const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
  const listeners = new Set<(a: PageApp) => void>();
  // the submit handlers of open forms
  const forms = new Map<number, (values: Record<string, string>) => unknown>();
  let formSeq = 0;
  let port: MessagePort | null = null;
  let seq = 0;
  let opened = () => {};
  const ready = new Promise<void>((r) => (opened = r));

  const first = (e: MessageEvent) => {
    if (port || e.source !== parent || !e.ports[0]) return;
    removeEventListener("message", first);
    port = e.ports[0];
    port.onmessage = (m: MessageEvent) => {
      const d = m.data;
      if (d && d.op === "reply" && pending.has(d.id)) {
        const p = pending.get(d.id)!;
        pending.delete(d.id);
        if (d.ok) p.ok(d.value);
        else p.fail(new Error(String(d.error)));
      } else if (d && d.op === "submit") {
        const h = forms.get(d.form);
        const reply = (r: Record<string, unknown>) => {
          try {
            port!.postMessage({ op: "submitted", sid: d.sid, ...r });
          } catch (e) {
            port!.postMessage({ op: "submitted", sid: d.sid, ok: false, error: "The form's result isn't plain data" });
          }
        };
        Promise.resolve()
          .then(() => (h ? h({ ...d.values }) : undefined))
          .then(
            (r) => reply({ ok: true, result: r === undefined ? null : r }),
            (e) => reply({ ok: false, error: String((e && e.message) || e) }),
          );
      } else if (d && d.op === "ping") {
        port!.postMessage({ op: "pong" });
      } else if (d && d.op === "appearance") {
        document.documentElement.dataset.appearance = d.mode === "light" || d.mode === "dark" ? d.mode : "system";
      } else if (d && d.op === "app") {
        Object.assign(app, d.app);
        listeners.forEach((f) => f({ ...app }));
      }
    };
    opened();
    size();
  };
  addEventListener("message", first);
  parent.postMessage({ tiffin: "hello" }, "*");

  const call = async (op: string, args: Record<string, unknown>) => {
    await ready;
    const id = ++seq;
    return new Promise((ok, fail) => {
      pending.set(id, { ok, fail });
      port!.postMessage({ op, id, ...args });
    });
  };

  const size = () => {
    if (port) port.postMessage({ op: "size", height: Math.ceil(document.documentElement.getBoundingClientRect().height) });
  };
  new ResizeObserver(size).observe(document.documentElement);

  const tiffin = {
    get app() {
      return { ...app };
    },
    request(bytes: Uint8Array, opts?: { touch?: string }): Promise<Uint8Array> {
      if (!(bytes instanceof Uint8Array)) return Promise.reject(new TypeError("tiffin.request wants a Uint8Array"));
      return call("request", { payload: bytes.slice(), touch: opts && opts.touch != null ? String(opts.touch) : null }) as Promise<Uint8Array>;
    },
    copy(text: string): Promise<void> {
      return call("copy", { text: String(text) }) as Promise<void>;
    },
    save(name: string, text: string): Promise<void> {
      return call("save", { name: String(name), text: String(text) }) as Promise<void>;
    },
    form(spec: unknown, onsubmit?: (values: Record<string, string>) => unknown): Promise<Record<string, string> | null> {
      const id = ++formSeq;
      const handled = typeof onsubmit === "function";
      if (handled) forms.set(id, onsubmit!);
      return (call("form", { spec, form: id, handled }) as Promise<Record<string, string> | null>).finally(() => forms.delete(id));
    },
    onapp(f: (a: PageApp) => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
  Object.defineProperty(window, "tiffin", { value: Object.freeze(tiffin), enumerable: true });
}
declare const __TIFFIN_APP__: unknown;

/** `html`, the app's page, with Tiffin's part first in its head. */
export function pageDocument(html: string, app: PageApp): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = doc.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = policy();
  const style = doc.createElement("style");
  // Keep the original stylesheet for pages that did not opt in. New sets
  // are additive and precede the signed page's own overrides.
  const version = doc.head.querySelector('meta[name="tiffin-ui"]')?.getAttribute("content");
  style.textContent = version === "1" ? css() + "\n" + uiV1 : css();
  const script = doc.createElement("script");
  const appJson = JSON.stringify(app).replace(/</g, "\\u003c");
  script.textContent = `(${bridge.toString()})()`.replace("__TIFFIN_APP__", () => appJson);
  doc.head.prepend(meta, style, script);
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}
