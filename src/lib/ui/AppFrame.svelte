<script lang="ts">
  // An app's own page in a sandboxed frame (tiffin docs/app-pages.md). The frame loads the site's
  // frame.html, which has its own content policy (a srcdoc frame would take the site's, which
  // runs no inline script), and the page is written into it. The page reaches the Dabao only
  // through this component: requests go to its own app (the target is built here, never from the
  // page), a touch prompt is Tiffin's own, copying shows Tiffin's toast, and a form is Tiffin's
  // dialog with the app's name on it. A page that navigates its frame away is taken down.
  import { onMount, untrack } from "svelte";
  import { session, message } from "../session.svelte";
  import type { AppView } from "../tiffin/core";
  import { MAX_PAYLOAD } from "../tiffin/frames";
  import { TIMEOUT, TOUCH_TIMEOUT } from "../tiffin/transport";
  import { FRAME_PAD, pageDocument, type PageApp } from "../page/frame";
  import { checkForm, checkResult, type FormResult, type FormSpec } from "../page/form";
  import Icon from "./Icon.svelte";
  import PageForm from "./PageForm.svelte";
  import { toasts } from "./toast.svelte";

  let { app, html }: { app: AppView; html: string } = $props();

  const MAX_TOUCH_TEXT = 60;
  const MAX_COPY = 4096;
  const MAX_SAVE = 65536;
  /** what a page may save: a plain name, and text kinds a computer opens as text */
  const SAVE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}\.(asc|pem|pub|txt)$/;
  const MAX_IN_FLIGHT = 8;
  /** after a form is cancelled, how long before the page may open another: a page can't keep
   *  one open against the person's will */
  const FORM_PAUSE = 1000;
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
  // requests waiting for the Dabao: an open form can't be closed meanwhile
  let requesting = $state(0);
  let form: { spec: FormSpec; id: number; handled: boolean; done: (v: Record<string, string> | null) => void } | null = $state(null);
  let formClosedAt = 0;
  let submitSeq = 0;
  const submits = new Map<number, (d: { ok: boolean; result?: unknown; error?: unknown }) => void>();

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
    form?.done(null);
    form = null;
  });

  const plainText = (s: unknown, max: number): s is string =>
    // eslint-disable-next-line no-control-regex
    typeof s === "string" && s.length <= max && !/[\x00-\x1f\x7f]/.test(s);

  async function request(payload: unknown, touch: unknown): Promise<Uint8Array> {
    if (!(payload instanceof Uint8Array) || payload.length > MAX_PAYLOAD) throw new Error("A request is up to 2048 bytes");
    if (touch !== null && !plainText(touch, MAX_TOUCH_TEXT)) throw new Error("touch: a short line of text");
    const asks = touch !== null && !app.touchLeft;
    if (asks) session.touch = { what: `${app.title}: ${touch}`, hold: false };
    requesting++;
    try {
      return await session.tiffin.t.request(`${app.appId}@${app.key}`, payload, touch !== null ? TOUCH_TIMEOUT : TIMEOUT);
    } finally {
      requesting--;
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

  /** Opens the page's form; resolves with what was submitted when it closes, null if cancelled. */
  function openForm(spec: unknown, id: unknown, handled: unknown): Promise<Record<string, string> | null> {
    const s = checkForm(spec);
    if (typeof id !== "number") throw new Error("form: bad call");
    if (form) throw new Error("A form is open already");
    // just cancelled: as if cancelled again
    if (Date.now() - formClosedAt < FORM_PAUSE) return Promise.resolve(null);
    return new Promise((done) => (form = { spec: s, id, handled: handled === true, done }));
  }

  /** The person submitted the form: the page's handler runs; its error stays in the dialog. */
  function submitForm(values: Record<string, string>): Promise<FormResult | null | "closed"> {
    const f = form;
    const p = port;
    if (!f || !f.handled || !p) return Promise.resolve(null);
    const sid = ++submitSeq;
    return new Promise((ok, fail) => {
      submits.set(sid, (d) => {
        submits.delete(sid);
        if (form !== f) return ok("closed");
        if (!d.ok) return fail(new Error(String(d.error ?? "The page failed").slice(0, 240)));
        try {
          ok(checkResult(d.result));
        } catch (err) {
          fail(err);
        }
      });
      p.postMessage({ op: "submit", form: f.id, sid, values });
    });
  }

  function closeForm(values: Record<string, string> | null) {
    const f = form;
    form = null;
    if (!values) formClosedAt = Date.now();
    f?.done(values);
  }

  async function handle(e: MessageEvent) {
    const d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.op === "submitted") {
      if (typeof d.sid === "number") submits.get(d.sid)?.(d);
      return;
    }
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
      else if (d.op === "form") answer({ ok: true, value: await openForm(d.spec, d.form, d.handled) });
      else answer({ ok: false, error: `Tiffin has no ${String(d.op).slice(0, 20)}` });
    } catch (err) {
      answer({ ok: false, error: message(err) });
    } finally {
      inFlight--;
    }
  }
</script>

<svelte:window onmessage={onhello} />

{#if form}
  {#key form.id}
    <PageForm {app} spec={form.spec} stuck={requesting > 0} onsubmit={submitForm} onclose={closeForm} />
  {/key}
{/if}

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
