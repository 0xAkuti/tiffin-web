<script lang="ts">
  // The Dabao's memory and storage as two bars, a part per app: hover (or tap) a part for what
  // that app takes. One colour per app in both bars; the firmware grey, free space the track.
  // A running app's RAM up to its declared limit is kept for it (striped): free memory is what a
  // new app could be given, as the Dabao counts it.
  import type { UsageView } from "../tiffin/core";
  import { size } from "../format";
  import AppIcon from "./AppIcon.svelte";
  import { appAppearance } from "./appArt";
  import Icon from "./Icon.svelte";

  let { usage, compact = false }: { usage: UsageView; compact?: boolean } = $props();

  interface Part {
    key: string;
    /** the parts of one app light up together */
    group: string;
    title: string;
    bytes: number;
    tone: "fw" | "orphan" | "app";
    app?: (typeof apps)[number];
    /** kept for it, not taken yet */
    held?: boolean;
    lines: string[];
  }

  const apps = $derived(usage.rows
    .filter((r) => r.place !== "firmware")
    .map((r) => ({ ...r, paint: appAppearance(r.appId, r.devKey, r.color).paint })));
  const builtIn = $derived(usage.rows.filter((r) => r.place === "firmware"));
  const builtInRam = $derived(builtIn.reduce((n, r) => n + (r.ram ?? 0), 0));
  const place = (r: (typeof apps)[number]) =>
    r.place === "ram" ? "Until restart" : r.ram === null ? "Installed, not running" : "Installed, running";

  const memory = $derived.by(() => {
    const [total, free] = usage.ram ?? [0, 0];
    const running = apps.filter((r) => r.ram);
    const heldFor = (r: (typeof apps)[number]) => Math.max((r.ramLimit ?? 0) - (r.ram ?? 0), 0);
    const held = running.reduce((n, r) => n + heldFor(r), 0);
    const room = Math.min(usage.room ?? Math.max(free - held, 0), free);
    // free pages the system keeps for itself, beyond what's kept for the apps
    const reserve = Math.max(free - held - room, 0);
    function allocation(used: Part, reserved: number): Part[] {
      if (!reserved) return [used];
      return [used, { ...used, key: `${used.key}:held`, bytes: reserved, held: true }];
    }
    const parts: Part[] = [
      ...allocation({
        key: "fw",
        group: "fw",
        title: "Firmware",
        bytes: usage.system + builtInRam,
        tone: "fw",
        lines: [
          `The system and its services ${size(usage.system)}`,
          ...(reserve ? [`Reserved ${size(reserve)}`] : []),
          ...builtIn.map((r) => `${r.title} (built in) ${size(r.ram)}`),
        ],
      }, reserve),
      ...running.flatMap((r) => {
        const reserved = heldFor(r);
        const lines = reserved ? [`Using ${size(r.ram)}`, `Reserved ${size(reserved)}`, place(r)] : [place(r)];
        return allocation({ key: r.key, group: r.key, title: r.title, bytes: r.ram!, tone: "app", app: r, lines }, reserved);
      }),
    ];
    return { total, used: total - room, free: room, parts };
  });

  const storage = $derived.by(() => {
    const [total, firmware] = usage.rram ?? [0, 0];
    const parts: Part[] = [
      { key: "fw", group: "fw", title: "Firmware", bytes: firmware, tone: "fw", lines: [`Reserved for the system and built-in apps`] },
      ...apps
        .filter((r) => r.stored || r.data)
        .map((r) => ({
          key: r.key,
          group: r.key,
          title: r.title,
          bytes: r.stored + r.data,
          tone: "app" as const,
          app: r,
          lines: r.data ? [`App ${size(r.stored)}`, `Data ${size(r.data)}`, place(r)] : [place(r)],
        })),
    ];
    const left = usage.orphans.reduce((n, o) => n + o.data, 0);
    if (left)
      parts.push({ key: "orphans", group: "orphans", title: "Removed apps' data", bytes: left, tone: "orphan", lines: [`${size(left)}: delete it below`] });
    const used = parts.reduce((n, p) => n + p.bytes, 0);
    return { total, used, free: Math.max(total - used, 0), parts };
  });

  // the part whose details show: by bar and key
  // placed by the window (position: fixed), so the card around the bars can't clip it
  let shown = $state<{ bar: string; key: string; group: string; x: number; top: number; bottom: number } | null>(null);
  let tipHeight = $state(0);

  // it would stay put while the page scrolls under it
  $effect(() => {
    const hide = () => (shown = null);
    document.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", hide, { capture: true });
  });

  function show(bar: string, p: Part, e: Event) {
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(r.left + r.width / 2, 130), window.innerWidth - 130);
    shown = { bar, key: p.key, group: p.group, x, top: r.top, bottom: r.bottom };
  }

  const pct = (n: number, total: number) => (100 * n) / Math.max(total, 1);
</script>

{#snippet bar(name: string, icon: string, b: { total: number; used: number; free: number; parts: Part[] })}
  <div class="block">
    <div class="head">
      <span><Icon name={icon} size={16} /> {name}</span>
      <span class="faint">{size(b.used)} of {size(b.total)} used</span>
    </div>
    <div class="bar-wrap">
      <div class="bar" role="group" aria-label="{name}: {size(b.used)} of {size(b.total)} used">
        {#each b.parts.filter((p) => p.bytes > 0) as p (p.key)}
          {#if compact}
            <span class="part {p.tone}" class:held={p.held} style:--paint={p.app?.paint} style="flex-basis:{pct(p.bytes, b.total)}%"></span>
          {:else}
          <button
            type="button"
            class="part {p.tone}"
            class:held={p.held}
            class:on={shown?.group === p.group}
            style:--paint={p.app?.paint}
            style="flex-basis:{pct(p.bytes, b.total)}%"
            aria-label="{p.title}: {p.held ? 'reserved ' : ''}{size(p.bytes)}"
            onpointerenter={(e) => show(name, p, e)}
            onpointerleave={() => (shown = null)}
            onfocus={(e) => show(name, p, e)}
            onblur={() => (shown = null)}
            onclick={(e) => show(name, p, e)}
          ></button>
          {/if}
        {/each}
        <span class="part free" style="flex-basis:{pct(b.free, b.total)}%" aria-hidden="true"></span>
      </div>
      {#if shown?.bar === name}
        {@const p = b.parts.find((x) => x.key === shown?.key)}
        {#if p}
          {@const below = shown.top < tipHeight + 12}
          <div class="tip" class:below bind:offsetHeight={tipHeight} style="left:{shown.x}px; top:{below ? shown.bottom : shown.top}px" role="tooltip">
            <span class="tip-title">
              {#if p.app}
                <AppIcon appId={p.app.appId} devKey={p.app.devKey} title={p.title} icon={p.app.icon} color={p.app.color} size={26} />
              {:else}
                <i class={p.tone}></i>
              {/if}
              {p.title}
              <span class="tip-size">{size(b.parts.filter((x) => x.group === p.group).reduce((n, x) => n + x.bytes, 0))}</span>
            </span>
            {#each p.lines as l (l)}<span>{l}</span>{/each}
          </div>
        {/if}
      {/if}
    </div>
  </div>
{/snippet}

<div class="usage" class:compact>
  {@render bar("Memory", "memory", memory)}
  {@render bar("Storage", "disk", storage)}
  {#if !compact}
  <div class="legend">
    <span><i class="fw"></i>Firmware</span>
    {#each apps as r (r.key)}
      <span class:on={shown?.group === r.key}><i class="app" style:--paint={r.paint}></i>{r.title}</span>
    {/each}
    {#if memory.parts.some((p) => p.held)}<span><i class="held"></i>Reserved</span>{/if}
    {#if usage.orphans.length}<span><i class="orphan"></i>Removed apps' data</span>{/if}
    <span><i class="free"></i>Free</span>
  </div>
  {/if}
</div>

<style>
  .usage {
    display: grid;
    gap: 18px;
    padding: 18px 16px;
  }
  .usage:not(.compact) {
    display: flex;
    flex-wrap: wrap;
    gap: 16px 24px;
  }
  .usage:not(.compact) .block { flex: 1 1 285px; min-width: 0; }
  .legend {
    flex-basis: 100%;
    border-top: 1px solid var(--line);
    padding-top: 12px;
    overflow-wrap: anywhere;
  }
  .usage:not(.compact) .bar { height: 16px; }
  .usage:not(.compact) .head { font-variant-numeric: tabular-nums; gap: 4px 8px; }
  .usage:not(.compact) .part:is(button) { cursor: help; }
  .legend span.on { color: var(--ink); }
  .compact { gap: 14px; padding: 0; }
  .compact .head { font-size: .82rem; gap: 3px 8px; margin-bottom: 6px; }
  .compact .bar { height: 8px; }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 8px;
    font-size: 0.9rem;
  }
  .head > span:first-child {
    display: flex;
    gap: 7px;
    align-items: center;
    font-weight: 600;
  }
  .bar-wrap {
    position: relative;
  }
  /* one bar, rounded only at its two ends; its parts are cut straight, a hairline apart */
  .bar {
    display: flex;
    gap: 2px;
    height: 14px;
    border-radius: 7px;
    overflow: hidden;
  }
  .part {
    border: 0;
    padding: 0;
    border-radius: 0;
    font: inherit;
    min-width: 3px;
    flex-grow: 0;
    flex-shrink: 1;
    cursor: default;
    outline: none;
    transition: filter 0.15s var(--ease);
  }
  .part.free {
    flex-grow: 1;
    min-width: 0;
  }
  .part.on,
  .part:focus-visible {
    filter: brightness(1.15) saturate(1.1);
    box-shadow: inset 0 0 0 2px oklch(1 0 0 / 0.55);
  }
  .tip {
    position: fixed;
    transform: translate(-50%, calc(-100% - 8px));
    z-index: 5;
    width: max-content;
    min-width: 192px;
    max-width: min(240px, 94vw);
    overflow-wrap: anywhere;
    padding: 8px 11px;
    border-radius: var(--r);
    background: var(--ink);
    color: var(--surface);
    font-size: 0.8rem;
    display: flex;
    flex-direction: column;
    gap: 2px;
    pointer-events: none;
    box-shadow: var(--shadow-lg);
  }
  .tip.below { transform: translate(-50%, 8px); }
  .tip-size {
    white-space: nowrap;
    margin-left: auto;
    padding-left: 12px;
    font-weight: 500;
    opacity: 0.75;
  }
  .tip-title {
    margin-bottom: 4px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    font-size: 0.8rem;
    color: var(--ink-3);
  }
  .legend span {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  i {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    display: inline-block;
    flex: none;
  }
  .fw { background: var(--ink-3); }
  .app {
    /* Keep dark tins such as SSH visible against a dark track. */
    background: light-dark(var(--paint), color-mix(in srgb, var(--paint) 78%, white));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 15%, transparent);
  }
  .free {
    background: var(--surface-3);
  }
  i.free {
    border: 1px solid var(--line-strong);
  }
  .orphan {
    background: repeating-linear-gradient(135deg, var(--warn) 0 3px, var(--warn-soft) 3px 6px);
  }
  /* The stripe keeps the underlying app or firmware colour visible. */
  .part.held, i.held {
    background-image: repeating-linear-gradient(135deg, transparent 0 3px, color-mix(in srgb, var(--surface) 72%, transparent) 3px 6px);
  }
  i.held { background-color: var(--ink-3); }
</style>
