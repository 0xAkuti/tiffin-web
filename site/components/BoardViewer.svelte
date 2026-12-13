<script lang="ts">
  import Board from "../../src/lib/ui/Board.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import back from "../../src/assets/dabao-back.webp?url";
  let side = $state("Front");
  let x = $state(0);
  let y = $state(0);
  function tilt(e: PointerEvent) {
    if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    x = (e.clientX - rect.left) / rect.width - .5;
    y = (e.clientY - rect.top) / rect.height - .5;
  }
</script>

<figure>
  <div class="stage dot-field" role="presentation" onpointermove={tilt} onpointerleave={() => { x = y = 0; }}>
    <div class="angle" class:flat={side === "Pins"} style:--pitch={22 - y*12+"deg"} style:--yaw={x*13+"deg"}>
      {#key side === "Back"}
        <div class="face"><Board labels={side === "Pins"} back={side === "Back" ? back : ""} /></div>
      {/key}
    </div>
    <i></i><i></i><i></i><i></i>
  </div>
  <figcaption>
    <div role="group" aria-label="Dabao view">
      {#each ["Front", "Back", "Pins"] as name}
        <button aria-pressed={name === side} onclick={() => side = name}>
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
    perspective: 1300px;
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
  .angle {
    width: 87%;
    transform: rotateX(var(--pitch)) rotateY(var(--yaw)) rotateZ(-24deg);
    transition: transform .42s var(--ease);
    filter: drop-shadow(0 22px 18px #322b201e);
  }
  .angle.flat { transform: scale(.93); }
  .face { animation: turn .34s var(--ease); }
  @keyframes turn {
    from { transform: rotateX(75deg); }
  }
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
    .angle.flat { transform: scale(.86); }
    figcaption { margin-top: 16px; }
  }
</style>
