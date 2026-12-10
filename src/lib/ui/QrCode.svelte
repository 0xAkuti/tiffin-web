<script lang="ts">
  // A QR code of `text`, dark on white in either theme so phones read it, drawn as one SVG path.
  import QRCode from "qrcode";

  let { text, label, size = 208 }: { text: string; label: string; size?: number } = $props();

  /** the quiet zone around it, in modules */
  const QUIET = 4;

  const code = $derived.by(() => {
    const m = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
    let d = "";
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.data[y * m.size + x]) d += `M${x} ${y}h1v1h-1z`;
    return { d, n: m.size };
  });
</script>

<svg
  class="qr"
  viewBox="{-QUIET} {-QUIET} {code.n + 2 * QUIET} {code.n + 2 * QUIET}"
  width={size}
  height={size}
  role="img"
  aria-label={label}
  data-qr={text}
  shape-rendering="crispEdges"
>
  <rect x={-QUIET} y={-QUIET} width={code.n + 2 * QUIET} height={code.n + 2 * QUIET} fill="#fff" />
  <path d={code.d} fill="#000" />
</svg>

<style>
  .qr {
    display: block;
    border-radius: 12px;
  }
</style>
