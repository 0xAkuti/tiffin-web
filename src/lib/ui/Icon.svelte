<script lang="ts" module>
  // 24-unit stroke icons
  const P: Record<string, string> = {
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    plus: "M12 5v14M5 12h14",
    bag: "M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2",
    board: "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 7h6v5H9zM8 16h.01M12 16h.01M16 16h.01",
    key: "M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2M13.2 12.8 21 20.6M17 17l2-2M19 19l2-2",
    shield: "M12 3l7 3v6c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6l7-3zM9 12l2 2 4-4",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    terminal: "M4 5h16v14H4zM8 10l3 2-3 2M13 15h3",
    diamond: "M12 2 5 12l7 10 7-10-7-10zM5 12l7 3 7-3",
    wave: "M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M7 11a1.5 1.5 0 0 0-3 0c0 6 3 10 8 10 4 0 7-3 7-8V9a1.5 1.5 0 0 0-3 0",
    lock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
    unlock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2",
    upload: "M12 16V4M7 9l5-5 5 5M5 20h14",
    download: "M12 4v12M7 11l5 5 5-5M5 20h14",
    check: "M5 12.5l4.5 4.5L19 7.5",
    x: "M6 6l12 12M18 6 6 18",
    back: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    refresh: "M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5",
    copy: "M9 9h11v11H9zM5 15V4h11",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
    stop: "M7 7h10v10H7z",
    file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5",
    alert: "M12 3 2 20h20L12 3zM12 10v4M12 17h.01",
    usb: "M12 21V5M12 5l-2.5 3h5L12 5zM12 14l-4-2.5V9M12 16l4-2.5V11M8 8.5h.01M16 10.5h.01M10.5 21h3",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
    eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    laptop: "M5 5h14v10H5zM3 19h18",
    globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z",
    words: "M4 6h7M4 10h7M4 14h7M4 18h7M14 6h6M14 10h6M14 14h6M14 18h6",
    power: "M12 3v8M7.1 6.1a8 8 0 1 0 9.8 0",
    info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
    sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z",
    hand: "M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5V4.5a1.5 1.5 0 0 1 3 0V12M14 11.5V6a1.5 1.5 0 0 1 3 0v7c0 4.4-2.6 8-7 8-3 0-4.5-1.5-6-4l-2-3.5a1.5 1.5 0 0 1 2.6-1.5L8 15",
    menu: "M4 7h16M4 12h16M4 17h16",
    link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  };
</script>

<script lang="ts">
  let { name, size = 20, stroke = 1.8 }: { name: string; size?: number; stroke?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  <path d={P[name] ?? P.info} />
</svg>
