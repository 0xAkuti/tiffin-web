<script lang="ts">
  let { size = 24 }: { size?: number } = $props();
  // its own gradient id: a copy in a hidden sidebar must not be the one others point at
  const uid = $props.id();
  const id = `logo-${uid}`;
</script>

<!-- a tiffin: three stacked tins and a handle -->
<svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
  <defs>
    <linearGradient {id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1f8f84" />
      <stop offset="1" stop-color="#0d6159" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#{id})" />
  <path d="M196 140v-22a26 26 0 0 1 26-26h68a26 26 0 0 1 26 26v22" fill="none" stroke="#fff" stroke-width="28" stroke-linecap="round" opacity=".9" />
  <rect x="132" y="146" width="248" height="82" rx="26" fill="#fff" />
  <rect x="132" y="240" width="248" height="72" rx="26" fill="#f2b24a" />
  <rect x="132" y="324" width="248" height="72" rx="26" fill="#fff" opacity=".75" />
</svg>
