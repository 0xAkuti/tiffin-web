<script lang="ts">
  // An app's own page in a sandboxed frame (tiffin docs/app-pages.md). The frame loads the site's
  // frame.html, which has its own content policy (a srcdoc frame would take the site's, which
  // runs no inline script), and the page is written into it. The page reaches the Dabao only
  // through this component: requests go to its own app (the target is built here, never from the
  // page), a touch prompt is Tiffin's own, and copying shows Tiffin's toast. A page that
  // navigates its frame away is taken down.
  import { onMount, untrack } from "svelte";
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import { MAX_PAYLOAD } from "../tiffin/frames";
  import { TIMEOUT, TOUCH_TIMEOUT } from "../tiffin/transport";
  import { FRAME_PAD, pageDocument, type PageApp } from "../page/frame";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { app, html }: { app: AppView; html: string } = $props();

  const MAX_TOUCH_TEXT = 60;
  const MAX_COPY = 4096;
  const MAX_SAVE = 65536;
  /** what a page may save: a plain name, and text kinds a computer opens as text */
  const SAVE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}\.(asc|pem|pub|txt)$/;
  const MAX_IN_FLIGHT = 8;
  /** how long the page's bridge has to answer after its frame loads */
  const PONG_TIMEOUT = 3000;
  const FRAME_SRC = `${import.meta.env.BASE_URL}frame.html`;

  const info = (a: AppView): PageApp => ({
    id: a.appId,
    identity: a.key,
    title: a.title,
    version: a.version,
    unlocked: a.touchLeft ?? 0,
  });

  // made once per app and page: a new document would reload the frame
  const doc = $derived.by(() => {
    void app.key;
    void html;
    return untrack(() => pageDocument(html, info(app)));
  });

  let frame: HTMLIFrameElement | undefined = $state();
  let height = $state(160);
  let gone = $state(false);
  let port: MessagePort | null = null;
  // one port per frame, to the first hello from its page; resolves when it's given
  let greeted = false;
  let given: (p: MessagePort) => void = () => {};
  let portGiven = new Promise<MessagePort>((r) => (given = r));
  const pongs = new Set<() => void>();
  const loads = new WeakMap<EventTarget, number>();
  let inFlight = 0;

  function onload(e: Event) {
    const el = e.currentTarget as HTMLIFrameElement;
    const n = (loads.get(el) ?? 0) + 1;
    loads.set(el, n);
    if (n === 1) {
      // frame.html: the page is written into it
      port?.close();
      port = null;
      greeted = false;
      portGiven = new Promise<MessagePort>((r) => (given = r));
      el.contentWindow?.postMessage({ tiffin: "page", html: doc }, "*");
      return;
    }
    // the page has loaded, or something else has: a document the page navigated to has no bridge
    // to answer, and is no longer the developer's signed page
    void stillThere().then((ok) => {
      if (!ok) gone = true;
    });
  }

  // Sandboxed pages may still see the OS scheme when the manager has an override.
  // Update Tiffin's colors in place so the app keeps its current state.
  function syncAppearance() {
    port?.postMessage({ op: "appearance", mode: document.documentElement.dataset.appearance });
  }

  onMount(() => {
    window.addEventListener("appearancechange", syncAppearance);
    return () => window.removeEventListener("appearancechange", syncAppearance);
  });

  function onhello(e: MessageEvent) {
    const win = frame?.contentWindow;
    if (greeted || !win || e.source !== win || e.data?.tiffin !== "hello") return;
    greeted = true;
    const ch = new MessageChannel();
    port = ch.port1;
    port.onmessage = handle;
    win.postMessage({ tiffin: 1 }, "*", [ch.port2]);
    syncAppearance();
    given(port);
  }

  function stillThere(): Promise<boolean> {
    return new Promise((ok) => {
      const done = (v: boolean) => {
        clearTimeout(t);
        pongs.delete(pong);
        ok(v);
      };
      const pong = () => done(true);
      const t = setTimeout(() => done(false), PONG_TIMEOUT);
      pongs.add(pong);
      void portGiven.then((p) => p.postMessage({ op: "ping" }));
    });
  }

  $effect(() => {
    const a = info(app);
    untrack(() => port?.postMessage({ op: "app", app: a }));
  });

  $effect(() => () => {
    port?.close();
    port = null;
  });

  const plainText = (s: unknown, max: number): s is string =>
    // eslint-disable-next-line no-control-regex
    typeof s === "string" && s.length <= max && !/[\x00-\x1f\x7f]/.test(s);

  async function request(payload: unknown, touch: unknown): Promise<Uint8Array> {
    if (!(payload instanceof Uint8Array) || payload.length > MAX_PAYLOAD) throw new Error("A request is up to 2048 bytes");
    if (touch !== null && !plainText(touch, MAX_TOUCH_TEXT)) throw new Error("touch: a short line of text");
    const asks = touch !== null && !app.touchLeft;
    if (asks) session.touch = { what: `${app.title}: ${touch}`, hold: false };
    try {
      return await session.tiffin.t.request(`${app.appId}@${app.key}`, payload, touch !== null ? TOUCH_TIMEOUT : TIMEOUT);
    } finally {
      if (asks) session.touch = null;
      // a hold may have opened a touch window: the page hears of it with the app's new state
      if (touch !== null) void session.refresh();
    }
  }

  async function copy(text: unknown): Promise<void> {
    if (typeof text !== "string" || text.length > MAX_COPY) throw new Error("copy: text up to 4096 characters");
    await navigator.clipboard.writeText(text);
    toasts.show("Copied");
  }

  function save(name: unknown, text: unknown): void {
    if (typeof name !== "string" || !SAVE_NAME.test(name)) throw new Error("save: a file name ending in .asc, .pem, .pub or .txt");
    if (typeof text !== "string" || text.length > MAX_SAVE) throw new Error("save: text up to 64 KiB");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toasts.show(`Saved ${name}`);
  }

  async function handle(e: MessageEvent) {
    const d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.op === "size") {
      if (typeof d.height === "number" && Number.isFinite(d.height)) height = Math.min(Math.max(d.height, 40), 20000);
      return;
    }
    if (d.op === "pong") {
      pongs.forEach((f) => f());
      return;
    }
    const p = port;
    if (!p || typeof d.id !== "number") return;
    const answer = (r: { ok: true; value?: unknown } | { ok: false; error: string }) => p.postMessage({ op: "reply", id: d.id, ...r });
    if (inFlight >= MAX_IN_FLIGHT) return answer({ ok: false, error: "Too many requests at once" });
    inFlight++;
    try {
      if (d.op === "request") answer({ ok: true, value: await request(d.payload, d.touch) });
      else if (d.op === "copy") answer({ ok: true, value: await copy(d.text) });
      else if (d.op === "save") answer({ ok: true, value: save(d.name, d.text) });
      else answer({ ok: false, error: `Tiffin has no ${String(d.op).slice(0, 20)}` });
    } catch (err) {
      answer({ ok: false, error: message(err) });
    } finally {
      inFlight--;
    }
  }
</script>

<svelte:window onmessage={onhello} />

{#if gone}
  <div class="callout danger"><Icon name="alert" /><span>This page tried to leave Tiffin and was closed.</span></div>
{:else}
  {#key doc}
    <iframe
      bind:this={frame}
      class="app-frame"
      title={app.title}
      sandbox="allow-scripts"
      referrerpolicy="no-referrer"
      src={FRAME_SRC}
      style="height:{height}px; --pad:{FRAME_PAD}px"
      {onload}
    ></iframe>
  {/key}
{/if}

<style>
  .app-frame {
    display: block;
    border: 0;
    width: calc(100% + 2 * var(--pad));
    margin: calc(-1 * var(--pad));
    background: transparent;
    color-scheme: inherit;
  }
</style>
