<script lang="ts">
  import logo from "../../../site/assets/logo.svg?url";

  let { size = 32 }: { size?: number } = $props();
</script>

<img src={logo} width={size} height={size} alt="" />
