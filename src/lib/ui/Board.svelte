<script lang="ts">
  // Front view with USB at the top. Pin 12 (PC1) and pin 29 (PB1) are opposite each other.
  let { labels = true }: { labels?: boolean } = $props();
  const parts = [
    [40, 55], [40, 68], [42, 133], [80, 146], [97, 146], [130, 80], [150, 80],
    [130, 122], [149, 122], [130, 135], [149, 135], [45, 217], [155, 201], [155, 214],
    [87, 241], [103, 241], [119, 241], [45, 269], [45, 282], [45, 295], [77, 302],
    [138, 261], [138, 274], [138, 287], [142, 324],
  ];
  // Map vertical distances back into the board plane. After the SVG matrix
  // projects the plane, every raised edge points straight up on the screen.
  const [a, b, c, d] = [0.83, 0.36, -0.64, 0.76];
  const det = a * d - b * c;
  const lift = (h: number) => `translate(${c * h / det} ${-a * h / det})`;
  function wall(x1: number, y1: number, x2: number, y2: number, height: number) {
    const dx = -c * height / det;
    const dy = a * height / det;
    return `M${x1} ${y1}L${x2} ${y2}l${-dx} ${-dy}L${x1-dx} ${y1-dy}Z`;
  }
</script>

{#snippet block(w: number, d: number, h: number, top: string, front: string, side: string)}
  <path d={wall(0, d, w, d, h)} fill={front}/>
  <path d={wall(w, 0, w, d, h)} fill={side}/>
  <g transform={lift(h)}>
    <rect width={w} height={d} fill={top}/>
    <path d={`M0 ${d}V0H${w}`} stroke="#fff" opacity=".55" fill="none"/>
    <path d={`M0 ${d}H${w}V0`} stroke="#fff" opacity=".22" fill="none"/>
  </g>
{/snippet}

<div class="drawing">
  <svg viewBox="0 0 560 460" role="img" aria-label={labels ? "Dabao board. USB-C at the top, PC1 on the left to refuse, PB1 on the right to approve." : "Baochip Dabao board"}>
    <defs>
      <linearGradient id="pcb" x2=".8" y2="1">
        <stop stop-color="#118273"/><stop offset=".48" stop-color="#06584e"/><stop offset="1" stop-color="#093934"/>
      </linearGradient>
      <linearGradient id="gold" x2=".8" y2="1">
        <stop stop-color="#ffecac"/><stop offset=".45" stop-color="#efbd61"/><stop offset=".85" stop-color="#c88a37"/><stop offset="1" stop-color="#ffdc90"/>
      </linearGradient>
      <linearGradient id="metal">
        <stop stop-color="#7f8e93"/><stop offset=".06" stop-color="#eef3ef"/><stop offset=".16" stop-color="#bbc7c5"/>
        <stop offset=".58" stop-color="#f8faf6"/><stop offset=".9" stop-color="#a4b2b5"/><stop offset="1" stop-color="#e0e9e9"/>
      </linearGradient>
      <linearGradient id="chip" x2=".3" y2="1">
        <stop stop-color="#414749"/><stop offset="1" stop-color="#131a1c"/>
      </linearGradient>
      <g id="contact">
        <path d="M0-8h18q6 0 6 6v4q0 6-6 6H0v-3a5 5 0 0 0 0-10z" fill="url(#gold)" stroke="#ffe2a0" stroke-width=".6"/>
        <circle cx="15" r="5.6" fill="#94642d" stroke="#ffe7a2"/>
        <circle cx="15" cy="1" r="4.5" fill="#08231e"/>
        <path d="M0-6v10" stroke="#935a21" stroke-width="2"/>
      </g>
      <linearGradient id="steelSide" x2="0" y2="1">
        <stop stop-color="#303e43"/><stop offset=".2" stop-color="#657176"/>
        <stop offset=".72" stop-color="#87999d"/><stop offset="1" stop-color="#39484f"/>
      </linearGradient>
      <linearGradient id="steelFront">
        <stop stop-color="#808d92"/><stop offset=".22" stop-color="#d8dfdf"/>
        <stop offset=".5" stop-color="#899698"/><stop offset=".94" stop-color="#6c787b"/><stop offset="1" stop-color="#bdcacc"/>
      </linearGradient>
      <linearGradient id="edge">
        <stop stop-color="#1b5649"/><stop offset="1" stop-color="#0b4037"/>
      </linearGradient>
      <radialGradient id="cap" cx=".28" cy=".35" r=".72">
        <stop stop-color="#ffe4a0"/><stop offset=".78" stop-color="#ffbf4a"/><stop offset="1" stop-color="#db8e26"/>
      </radialGradient>
      <g id="switch">
        <rect x="-18" y="-25" width="48" height="51" rx="9" fill="#001613" opacity=".65"/>
        <path d="M-21-26h6v52h-6zm36 0h6v52h-6z" fill="url(#metal)"/>
        <path d={wall(-24,12,-12,24,10)} fill="#7e8d90"/>
        <path d={wall(-12,24,12,24,10)} fill="url(#steelFront)"/>
        <path d={wall(12,24,24,12,10)} fill="#48575b"/>
        <path d={wall(24,12,24,-12,10)} fill="url(#steelSide)"/>
        <g transform={lift(10)}>
          <path d="M-12-24h24l12 12v24l-12 12h-24l-12-12v-24z" fill="url(#metal)" stroke="#fafff8"/>
          <circle r="19" fill="#616f70" stroke="#fff"/>
          <circle r="16.5" fill="#132021"/>
          <circle r="12" fill="#90531a"/>
          <circle r="12" transform={lift(2)} fill="#b46f20"/>
          <circle r="12" transform={lift(4)} fill="#d78a29"/>
          <circle r="12" transform={lift(6)} fill="url(#cap)" stroke="#ffe0a2"/>
        </g>
      </g>
      <g id="smd">
        <g transform="translate(-7 -3.5)">
          <rect x="1" y="-1" width="15" height="9" fill="#031e1b"/>
          {@render block(14, 7, 3, "url(#metal)", "#919f9d", "#46535a")}
          <path d={wall(3, 7, 11, 7, 3)} fill="#252626"/>
          <rect x="3" width="8" height="7" transform={lift(3)} fill="currentColor"/>
        </g>
      </g>
    </defs>

    <g class="device">
      <g transform={`matrix(${a} ${b} ${c} ${d} 324 42)`}>
        <!-- Board edge, traces and plated holes -->
        <g transform={lift(-10)}>
          <path d={wall(0,392,200,392,10)} fill="url(#edge)"/>
          <path d={wall(200,0,200,392,10)} fill="#062621"/>
          {#each Array(16) as _, i}
            <path d={wall(200,9+24*i,200,17+24*i,10)} fill="#946730"/>
          {/each}
        </g>
        <rect width="200" height="392" fill="url(#pcb)" stroke="#498e79" stroke-width="1.25"/>
        <g fill="none" stroke="#5fc0a1" opacity=".42" stroke-width="1.25">
          {#each [0, 1, 2, 3, 4] as n}
            <path d={`M18 ${13 + 24*n}h${9+4*n}l6 6v${123-21*n}l${38-4*n} ${38-4*n}h30`}/>
            <path d={`M182 ${378 - 24*n}h${-17-n*5}l-6-6v${-112+n*20}l${-42+n*5} ${-42+n*5}h-17`}/>
            <path d={`M${71+n*6} 191v${30+n*3}l${-37+n*3} ${37-n*3}v${50+n*7}l-14 14`}/>
            <path d={`M${109+n*6} 196v${-43+n*4}l${49-n*6} ${-49+n*6}V${43+n*11}l14-14`}/>
          {/each}
          <path d="M21 205h30l20-20m-54 44h30l32-32m2-159v43l24 24v75m-18-142v41l24 24v73m-65 200v-36l18-18v-73l32-32m5 5-31 31v77l-18 17v30m52-159v51l20 20v84"/>
        </g>
        {#each [0, 200] as x}
          <g transform={x ? "translate(200) scale(-1 1)" : undefined}>
            {#each Array(16) as _, i}
              <use href="#contact" y={13 + 24*i}/>
            {/each}
            {#each [19, 372] as y}
              <circle cx="41" cy={y} r="11.5" fill="#09221f" stroke="#54958a"/>
              <circle cx="41" cy={y+2} r="9" fill="#031311"/>
            {/each}
          </g>
        {/each}
        <!-- USB-C shell, rear contacts and crimped tabs -->
        <g transform="translate(57 -5)">
          <path d="M0 0h96v63H0z" fill="#051d1a" opacity=".65"/>
          {#each Array(12) as _, i}
            <rect x={13+i*5.2} y="52" width="3" height="17" rx=".7" fill="url(#metal)"/>
          {/each}
          {@render block(86, 60, 19, "url(#metal)", "url(#steelFront)", "url(#steelSide)")}
          <path d={wall(12,60,74,60,12)} fill="#223133"/>
          <path d={wall(86,10,86,20,10)} fill="#ced7d5"/>
          <path d={wall(86,40,86,50,10)} fill="#ced7d5"/>
          <g transform={lift(19)}>
            <path d="M0 3h86M0 57h86" stroke="#f8ffff" stroke-width="2"/>
            <path d="M0 5h86M0 54h86M6 9v38m74-38v38" fill="none" stroke="#758184" stroke-width="1.25"/>
            <path d="M16 14h12v10H16zm42 0h12v10H58z" fill="#263336" stroke="#fff"/>
            <path d="M18 18h10v6H18zm42 0h10v6H60z" fill="#788487"/>
            <path d="M8 37h15v6H8m70-6H63v6h15" fill="none" stroke="#889498" stroke-width="1.5"/>
          </g>
        </g>
        <use href="#switch" x="66" y="106"/>
        <use href="#switch" x="100" y="363"/>
        {#each parts as [x, y], i}
          <use href="#smd" {x} {y} color={i % 3 ? "#ae8864" : "#293134"}/>
        {/each}
        {#each [[138, 101], [70, 272]] as [x, y]}
          <g transform={`translate(${x-17} ${y-10})`}>
            <rect x="3" y="-2" width="36" height="24" rx="3" fill="#001a16" opacity=".75"/>
            {#each [3, 14, 25] as pin}
              <rect x={pin} y="-8" width="6" height="36" rx="1" fill="url(#metal)"/>
              <path d={wall(pin, 24, pin+6, 24, 4)} fill="url(#steelFront)"/>
            {/each}
            {@render block(34, 20, 7, "url(#chip)", "#171e20", "#060c0e")}
            <circle cx="4" cy="4" r="1.6" transform={lift(7)} fill="#889394"/>
          </g>
        {/each}
        <g transform="translate(35 168)">
          {@render block(22, 38, 6, "url(#metal)", "#929d9e", "#475354")}
          <rect transform={lift(6)} x="2" y="2" width="18" height="34" rx="4" fill="none" stroke="#869394"/>
        </g>
        <g transform="translate(66 157)">
          <rect x="3" y="-2" width="74" height="74" rx="4" fill="#001614" opacity=".72"/>
          {@render block(70, 70, 7, "url(#chip)", "#181d20", "#060b0d")}
          <g transform={lift(7)} text-anchor="middle" fill="#dde0df" font-family="var(--mono)">
            <circle cx="6" cy="6" r="2" fill="#929c9c"/>
            <text x="35" y="35" font-size="12" font-weight="650">BAOCHIP</text>
            <text x="35" y="48" font-size="8" letter-spacing="2">1X</text>
          </g>
        </g>
        <g text-anchor="middle" fill="#e1eddf" font-family="var(--mono)">
          <text x="99" y="326" font-size="20" font-weight="700" letter-spacing="2">DABAO</text>
          <text x="31" y="280" font-size="8" text-anchor="start">PC1</text>
          <text x="168" y="280" font-size="8" text-anchor="end">PB1</text>
        </g>
      </g>
    </g>
    {#if labels}
      <g class="labels">
        <path d="M411 55l30-30h94M159 258l-48-48H16m284 110 48 48h170" fill="none" stroke="currentColor" stroke-width="1.25"/>
        <text x="535" y="16" text-anchor="end">USB-C</text>
        <text x="16" y="199">PC1</text>
        <text class="action" x="16" y="235">Refuse</text>
        <text x="518" y="357" text-anchor="end">PB1</text>
        <text class="action" x="518" y="393" text-anchor="end">Approve</text>
        {#each [[411,55],[159,258],[300,320]] as [cx,cy]}
          <circle {cx} {cy} r="9" fill="currentColor" stroke="white" stroke-width="2"/>
          <circle {cx} {cy} r="3" fill="white"/>
        {/each}
      </g>
    {/if}
  </svg>
</div>

<style>
  .drawing {
    position: relative;
    isolation: isolate;
  }
  .drawing::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: -10%;
    background:
      radial-gradient(circle, var(--grid-dot) 0.9px, transparent 1.1px) center / 18px 18px,
      radial-gradient(ellipse, var(--brand-soft), transparent 70%);
    mask-image: radial-gradient(ellipse closest-side, #000 35%, transparent);
  }
  svg {
    display: block;
    width: 100%;
    overflow: visible;
  }
  .device {
    filter: drop-shadow(3px 6px 4px #062e2633) drop-shadow(10px 24px 16px #04292142);
  }
  .labels {
    color: var(--brand);
    fill: currentColor;
    font: 650 16px var(--mono);
  }
  .action {
    font-family: var(--font);
    font-weight: 500;
    fill: var(--ink-2);
  }
  @media (max-width: 860px) {
    .labels {
      font-size: 21px;
    }
  }
</style>
