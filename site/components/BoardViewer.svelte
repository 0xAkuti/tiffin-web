<script lang="ts">
  import { onMount } from "svelte";
  import { heroView, pinView } from "../../src/lib/ui/boardView";
  import Board from "../../src/lib/ui/Board.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import model from "../../src/assets/dabao.glb?url";
  import front from "../../src/assets/dabao-hero.webp?url";
  import back from "../../src/assets/dabao-reverse.webp?url";

  let side = $state("Front");
  let canvas: HTMLCanvasElement;
  let live = $state(false);
  let loading = $state(false);
  // Keep the first render in place if a view button starts the download.
  let shown = $derived(loading ? "Front" : side);
  let labelsReady = $state(false);
  const guideWidth = .8;
  const guideZoom = guideWidth * heroView.width / pinView.width;
  let rig: ReturnType<typeof import("../lib/dabao").studio> | undefined;
  let observer: ResizeObserver;
  let started = false;
  let disposed = false;
  let frame = 0, last = 0;
  let flip = 0, pitch = heroView.pitch, yaw = 0, overhead = 0;
  let x = 0, y = 0;
  let drag: { id: number; top: number; angle: number } | undefined;

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function paint(time: number) {
    frame = 0;
    if (!rig || disposed) return;
    const pins = side === "Pins";
    const goal = (side === "Back" ? Math.PI : 0);
    const dx = (goal - flip) % (2*Math.PI);
    const delta = drag ? 0 : dx > Math.PI ? dx-2*Math.PI : dx < -Math.PI ? dx+2*Math.PI : dx;
    const dp = (pins ? pinView.pitch : heroView.pitch - .34*y) - pitch;
    const dy = .48*x - yaw;
    const dz = (pins ? 1 : 0) - overhead;
    const distance = Math.max(Math.abs(delta),Math.abs(dp),Math.abs(dy),Math.abs(dz));
    const moving = !reduced() && distance > .002;
    // Settle in the same time even on a software WebGL implementation.
    const step = moving ? 1 - Math.exp(-Math.max(0, time - last)/105) : 1;
    last = time;
    flip += delta*step;
    pitch += dp*step;
    yaw += dy*step;
    overhead += dz*step;
    const roll = heroView.roll + (pinView.roll - heroView.roll)*overhead;
    rig.draw(flip, pitch, yaw, roll, 1 + (guideZoom - 1)*overhead);
    // Reveal the callouts only once the holes are under their markers.
    labelsReady = pins && (!moving || distance*(1-step) < .02);
    loading = false;
    live = true;
    if (moving) frame = requestAnimationFrame(paint);
  }
  function update() {
    if (frame || !rig) return;
    last = performance.now() - 12;
    frame = requestAnimationFrame(paint);
  }

  // The hero renders immediately. Only fetch the mesh and WebGL code on interaction.
  async function activate() {
    if (started || reduced()) return;
    started = true;
    try {
      if (!canvas.getContext("webgl2", {alpha:true, antialias:true})) return;
      loading = true;
      const {loadBoard} = await import("../lib/dabao");
      rig = await loadBoard(canvas,model);
      if (disposed) { rig.dispose(); return; }
      const fit = () => {
        const w = Math.min(1100,Math.round(canvas.clientWidth*Math.max(1.5,devicePixelRatio)));
        if (!w) return;
        rig?.resize(w, Math.round(w*5/7), heroView.width);
        update();
      };
      observer = new ResizeObserver(fit);
      observer.observe(canvas);
      fit();
    } catch (error) {
      lost();
      console.warn("Showing the rendered Dabao view", error);
    }
  }
  function choose(name: string) {
    drag = undefined;
    side = name;
    x = y = 0;
    void activate();
    update();
  }
  function move(e: PointerEvent) {
    if (side === "Pins" || reduced()) return;
    if (drag && drag.id === e.pointerId) {
      flip = drag.angle + (e.clientY-drag.top)*Math.PI*1.35/canvas.clientHeight;
      side = Math.cos(flip) < 0 ? "Back" : "Front";
    } else if (e.pointerType === "mouse") {
      const rect = canvas.getBoundingClientRect();
      x = (e.clientX-rect.left)/rect.width - .5;
      y = (e.clientY-rect.top)/rect.height - .5;
    }
    update();
  }
  function release() {
    drag = undefined;
    x = y = 0;
    update();
  }
  function lost() {
    live = loading = false;
    observer?.disconnect();
    rig?.dispose();
    rig = undefined;
  }
  onMount(() => {
    const target = canvas;
    target.addEventListener("webglcontextlost", lost);
    return () => {
      disposed = true;
      target.removeEventListener("webglcontextlost", lost);
      if (frame) cancelAnimationFrame(frame);
      lost();
    };
  });
</script>

<figure>
  <div class="stage dot-field" role="presentation" onpointerenter={activate}
    onpointerdown={(e) => {
      if (!live || side === "Pins" || e.pointerType !== "mouse" || e.button !== 0) return;
      drag = { id:e.pointerId, top:e.clientY, angle:flip };
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onpointermove={move} onpointerleave={release} onlostpointercapture={release}>
    <canvas bind:this={canvas} aria-hidden="true" class:hidden={!live} class:fixed={side === "Pins"}></canvas>
    {#if shown === "Pins"}
      <div class="guide" class:visible={!live || labelsReady} style:width={guideWidth * 100 + "%"}>
        <Board labels overlay={live} />
      </div>
    {:else}
      <img class:hidden={live} src={shown === "Back" ? back : front}
        alt={shown === "Back" ? "Back of the Baochip Dabao" : "Front of the Baochip Dabao"} draggable="false" />
    {/if}
    <i></i><i></i><i></i><i></i>
  </div>
  <figcaption>
    <div role="group" aria-label="Dabao view">
      {#each ["Front", "Back", "Pins"] as name}
        <button aria-pressed={name === side} onfocus={activate} onclick={() => choose(name)}>
          {#if name === "Pins"}<Icon name="pointer" size={14} />{/if}{name}
        </button>
      {/each}
    </div>
  </figcaption>
</figure>

<style>
  figure { margin: 0; position: relative; }
  .stage {
    display: grid;
    place-items: center;
    aspect-ratio: 1.39;
    position: relative;
    user-select: none;
    background-size: 15px 15px;
  }
  i { position: absolute; width: 13px; height: 13px; color: var(--ink-3); }
  i::before, i::after { content: ""; position: absolute; background: currentColor; }
  i::before { top: 6px; width: 100%; height: 1px; }
  i::after { left: 6px; height: 100%; width: 1px; }
  i:nth-of-type(1) { top: 0; left: 0; }
  i:nth-of-type(2) { top: 0; right: 0; }
  i:nth-of-type(3) { bottom: 0; left: 0; }
  i:nth-of-type(4) { bottom: 0; right: 0; }
  .stage img, canvas {
    position: absolute;
    width: 100%;
    aspect-ratio: 7/5;
    filter: drop-shadow(0 5px 3px #16282626) drop-shadow(0 21px 14px #081e1a36);
  }
  canvas { cursor: grab; }
  canvas:active { cursor: grabbing; }
  canvas.fixed { cursor: default; }
  .hidden { opacity: 0; pointer-events: none; }
  .guide { opacity: 0; pointer-events: none; transition: opacity .16s ease; }
  .guide.visible { opacity: 1; }
  figcaption { margin-top: 21px; display: flex; justify-content: center; }
  [role="group"] {
    display: flex;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 100px;
    padding: 3px;
  }
  button {
    display: flex;
    align-items: center;
    gap: 5px;
    background: transparent;
    border: 1px solid transparent;
    color: var(--ink-2);
    padding: 6px 15px;
    cursor: pointer;
    font: 550 13px var(--font);
    border-radius: inherit;
  }
  button[aria-pressed="true"] {
    color: var(--ink);
    background: var(--surface);
    border-color: var(--line);
    box-shadow: var(--shadow-sm);
  }
  button:hover { color: var(--brand); }
  @media (max-width: 550px) {
    .stage { aspect-ratio: 1.26; }
    figcaption { margin-top: 16px; }
  }
</style>
