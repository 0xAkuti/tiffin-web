<script lang="ts">
  let { size = 28 }: { size?: number } = $props();
</script>

<!-- a tiffin: three stacked tins and a handle -->
<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
  <path d="M11 6.5V4.8a1.8 1.8 0 0 1 1.8-1.8h6.4A1.8 1.8 0 0 1 21 4.8v1.7" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
  <rect x="6" y="7" width="20" height="7" rx="2.5" fill="var(--brand)" />
  <rect x="6" y="15.5" width="20" height="6" rx="2.5" fill="var(--accent)" />
  <rect x="6" y="23" width="20" height="6" rx="2.5" fill="var(--brand)" opacity="0.75" />
</svg>
