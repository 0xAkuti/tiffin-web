<script lang="ts">
  import { onMount } from "svelte";
  import Board from "../../src/lib/ui/Board.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import model from "../../src/assets/dabao.glb?url";
  import front from "../../src/assets/dabao-hero.webp?url";
  import back from "../../src/assets/dabao-reverse.webp?url";

  let side = $state("Front");
  let canvas: HTMLCanvasElement;
  let live = $state(false);
  let rig: ReturnType<typeof import("../lib/dabao").studio> | undefined;
  let observer: ResizeObserver;
  let started = false;
  let disposed = false;
  let frame = 0, last = 0;
  let flip = 0, pitch = -.69, yaw = 0;
  let x = 0, y = 0;
  let drag: { id: number; top: number; angle: number } | undefined;

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function paint(time: number) {
    frame = 0;
    if (!rig || side === "Pins" || disposed) return;
    const goal = (side === "Back" ? Math.PI : 0);
    const dx = (goal - flip) % (2*Math.PI);
    const delta = drag ? 0 : dx > Math.PI ? dx-2*Math.PI : dx < -Math.PI ? dx+2*Math.PI : dx;
    const dp = -.69 - .34*y - pitch;
    const dy = .48*x - yaw;
    const moving = !reduced() && Math.max(Math.abs(delta),Math.abs(dp),Math.abs(dy)) > .002;
    // Settle in the same time even on a software WebGL implementation.
    const step = moving ? 1 - Math.exp(-(time - last)/85) : 1;
    last = time;
    flip += delta*step;
    pitch += dp*step;
    yaw += dy*step;
    rig.draw(flip,pitch,yaw);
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
    if (started || reduced() || side === "Pins") return;
    started = true;
    try {
      if (!canvas.getContext("webgl2", {alpha:true, antialias:true})) return;
      const {loadBoard} = await import("../lib/dabao");
      rig = await loadBoard(canvas,model);
      if (disposed) { rig.dispose(); return; }
      const fit = () => {
        const w = Math.min(1100,Math.round(canvas.clientWidth*Math.max(1.5,devicePixelRatio)));
        if (!w) return;
        rig?.resize(w, Math.round(w*5/7), 1120);
        update();
      };
      flip = side === "Back" ? Math.PI : 0;
      observer = new ResizeObserver(fit);
      observer.observe(canvas);
      fit();
    } catch (error) {
      console.warn("Showing the rendered Dabao view", error);
    }
  }
  function choose(name: string) {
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
    live = false;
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
    {#if side === "Pins"}
      <div class="guide"><Board labels /></div>
    {:else}
      <img class:hidden={live} src={side === "Back" ? back : front}
        alt={side === "Back" ? "Back of the Baochip Dabao" : "Front of the Baochip Dabao"} draggable="false" />
    {/if}
    <canvas bind:this={canvas} aria-hidden="true" class:hidden={!live || side === "Pins"}></canvas>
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
  .hidden { opacity: 0; pointer-events: none; }
  .guide { width: 80%; }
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
    .guide { width: 76%; }
    figcaption { margin-top: 16px; }
  }
</style>
