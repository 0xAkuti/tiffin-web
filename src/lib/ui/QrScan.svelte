<script lang="ts">
  // Reads a QR code from the screen (another tab or window), the camera, an image (chosen,
  // dropped or pasted), or a pasted link. Everything stays in this page.
  import { onDestroy, tick } from "svelte";
  import Icon from "./Icon.svelte";

  let { onfound }: { onfound: (text: string) => void } = $props();

  type Mode = "idle" | "screen" | "camera";
  let mode = $state<Mode>("idle");
  let error = $state("");
  let video: HTMLVideoElement | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let stream: MediaStream | null = null;
  let timer = 0;
  let dragging = $state(false);

  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  const canScreen = !!md?.getDisplayMedia && !/Android|iPhone|iPad/.test(navigator.userAgent);
  const canCamera = !!md?.getUserMedia;

  type Decoder = (data: Uint8ClampedArray, w: number, h: number, o?: object) => { data: string } | null;
  let decoder: Decoder | null = null;
  async function decode(img: CanvasImageSource, w: number, h: number): Promise<string | null> {
    decoder ??= (await import("jsqr")).default as unknown as Decoder;
    // large screens: keep enough pixels for a small code on a big screen
    const scale = Math.min(1, 2400 / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    const c = new OffscreenCanvas(cw, ch);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, cw, ch);
    const r = decoder(ctx.getImageData(0, 0, cw, ch).data, cw, ch, { inversionAttempts: "attemptBoth" });
    return r?.data || null;
  }

  function stop() {
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    mode = "idle";
  }

  async function start(m: "screen" | "camera") {
    error = "";
    try {
      stream =
        m === "screen"
          ? await md!.getDisplayMedia({ video: true, audio: false })
          : await md!.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    } catch (e) {
      const n = (e as DOMException).name;
      if (n !== "NotAllowedError" && n !== "AbortError") error = `Couldn't start the ${m === "screen" ? "screen capture" : "camera"} (${n})`;
      return;
    }
    mode = m;
    stream.getVideoTracks()[0]?.addEventListener("ended", stop);
    await tick();
    if (!video) return stop();
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    let busy = false;
    timer = window.setInterval(async () => {
      if (busy || !video || !video.videoWidth) return;
      busy = true;
      try {
        const text = await decode(video, video.videoWidth, video.videoHeight);
        if (text) {
          stop();
          onfound(text);
        }
      } finally {
        busy = false;
      }
    }, 250);
  }

  async function fromImage(blob: Blob) {
    error = "";
    try {
      const bmp = await createImageBitmap(blob);
      const text = await decode(bmp, bmp.width, bmp.height);
      if (text) onfound(text);
      else error = "No QR code found in that image. Try a screenshot of just the code.";
    } catch {
      error = "That file isn't an image this browser can read";
    }
  }

  function paste(e: ClipboardEvent) {
    const items = e.clipboardData?.items ?? [];
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) {
          e.preventDefault();
          void fromImage(f);
          return;
        }
      }
    }
    const text = e.clipboardData?.getData("text") ?? "";
    if (/^\s*otpauth(-migration)?:/i.test(text)) {
      e.preventDefault();
      onfound(text.trim());
    }
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragging = false;
    const f = e.dataTransfer?.files[0];
    if (f) void fromImage(f);
  }

  onDestroy(stop);
</script>

<svelte:window onpaste={paste} />

<div class="qr" class:on={dragging} role="group" aria-label="Add from a QR code"
  ondragover={(e) => { e.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)} ondrop={drop}>
  {#if mode === "idle"}
    <p class="lbl">Scan the QR code</p>
    <div class="opts">
      {#if canScreen}
        <button type="button" class="opt" onclick={() => start("screen")}><Icon name="monitor" size={20} /><span>Scan from screen</span></button>
      {/if}
      {#if canCamera}
        <button type="button" class="opt" onclick={() => start("camera")}><Icon name="camera" size={20} /><span>Camera</span></button>
      {/if}
      <button type="button" class="opt" onclick={() => input?.click()}><Icon name="image" size={20} /><span>Image</span></button>
      <input bind:this={input} type="file" accept="image/*" hidden onchange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void fromImage(f); e.currentTarget.value = ""; }} />
    </div>
    <p class="faint small">Or paste a screenshot or <code>otpauth://</code> link.</p>
  {:else}
    <div class="view">
      <!-- svelte-ignore a11y_media_has_caption -->
      <video bind:this={video} playsinline muted></video>
      <span class="frame" aria-hidden="true"></span>
    </div>
    <div class="scanning">
      <span class="muted small">{mode === "screen" ? "Looking for a QR code on the shared screen…" : "Hold the QR code up to the camera…"}</span>
      <button type="button" class="btn sm" onclick={stop}>Cancel</button>
    </div>
  {/if}
  {#if error}<p class="err small" role="alert">{error}</p>{/if}
</div>

<style>
  .qr {
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-radius: var(--r);
    outline: 2px dashed transparent;
    outline-offset: 4px;
  }
  .qr.on {
    outline-color: var(--brand);
  }
  .lbl {
    font-weight: 550;
    font-size: 0.88rem;
  }
  .opts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 8px;
  }
  .opt {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px 8px 14px;
    border: 1px solid var(--line-strong);
    border-radius: var(--r);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 550;
    font-size: 0.88rem;
    cursor: pointer;
    transition:
      background 0.15s,
      border-color 0.15s;
  }
  .opt:hover {
    background: var(--surface-2);
    border-color: var(--ink-3);
  }
  .opt :global(svg) {
    color: var(--brand);
  }
  .view {
    position: relative;
    border-radius: var(--r);
    overflow: hidden;
    background: #000;
    aspect-ratio: 4 / 3;
    max-height: 50dvh;
  }
  video {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .frame {
    position: absolute;
    inset: 16%;
    border: 2px solid oklch(1 0 0 / 0.85);
    border-radius: 18px;
    box-shadow: 0 0 0 999px oklch(0 0 0 / 0.3);
    pointer-events: none;
  }
  .scanning {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .err {
    color: var(--danger);
  }
</style>
