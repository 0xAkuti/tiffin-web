<script lang="ts">
  let { values, roll }: { values: number[]; roll: () => void } = $props();

  // Each face's rotation from the front and its pips on a 3 × 3 grid.
  // Opposite faces add up to seven.
  const sides = [
    { x: 0, y: 0, dots: [5] },
    { x: 0, y: 90, dots: [1,9] },
    { x: 90, y: 0, dots: [1,5,9] },
    { x: -90, y: 0, dots: [1,3,7,9] },
    { x: 0, y: -90, dots: [1,3,5,7,9] },
    { x: 0, y: 180, dots: [1,3,4,6,7,9] },
  ];
</script>

<button class="dice" onclick={roll} aria-label="Roll the dice again">
  {#each values as value,i}
    {@const face = sides[value-1]}
    <span class="die" aria-hidden="true">
      {#key values}
        <span class="cube" style:--x={-face.x + "deg"} style:--y={-face.y + "deg"} style:animation-delay={i*40+"ms"}>
          {#each sides as side,j}
            <span class="side" class:front={j === value-1}
              style:transform={'rotateX('+side.x+'deg) rotateY('+side.y+'deg) translateZ(var(--radius))'}>
              {#each side.dots as dot}
                <span style:grid-column={1+(dot-1)%3} style:grid-row={Math.ceil(dot/3)}></span>
              {/each}
            </span>
          {/each}
        </span>
      {/key}
    </span>
  {/each}
</button>

<style>
  .dice {
    width: 100%; display: flex; align-items: center; justify-content: center;
    gap: 10%; padding: 14% 0; border: 0; background: none; cursor: pointer;
    container-type: inline-size;
  }
  .die {
    --radius: 10cqw;
    --face: #fffcf0;
    --ink: #173c36;
    width: calc(2 * var(--radius)); aspect-ratio: 1;
    perspective: 130cqw;
    transform: translateY(12%) rotate(-12deg);
    filter: drop-shadow(0 3cqw 1cqw #041c19a6);
  }
  .die:nth-child(2), .die:only-child {
    --face: #ff804a;
    --ink: #412010;
    transform: translateY(-24%) rotate(9deg);
  }
  .die:nth-child(3) { --face: #8fe6ca; transform: translateY(22%) rotate(17deg); }
  .cube {
    display: block; position: relative; height: 100%; transform-style: preserve-3d;
    transform: rotateX(28deg) rotateY(-23deg) rotateX(var(--x)) rotateY(var(--y));
    animation: tumble .58s cubic-bezier(.15,.55,.3,1) backwards;
  }
  .side {
    position: absolute; inset: 0; display: grid;
    grid-template: repeat(3, 1fr) / repeat(3, 1fr); place-items: center;
    background: var(--face); border-radius: 9%; padding: 10%; backface-visibility: hidden;
    box-shadow: 0 0 0 .22cqw var(--face), inset 0 0 0 .4cqw #ffffff50, inset 0 -1cqw 1.6cqw #25160a21;
    filter: brightness(.76);
  }
  .front { filter: none; }
  .side span {
    width: 60%; aspect-ratio: 1; background: var(--ink); border-radius: 50%;
    box-shadow: inset 0 .5cqw .4cqw #0009, 0 .3cqw .1cqw #fff8;
  }
  @keyframes tumble {
    from { transform: translateY(-60%) rotateX(260deg) rotateY(-340deg); }
    74% { transform: translateY(9%) rotateX(23deg) rotateY(-28deg) rotateX(var(--x)) rotateY(var(--y)); }
  }
  @media (prefers-reduced-motion: reduce) { .cube { animation: none; } }
</style>
