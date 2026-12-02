<script lang="ts">
  // Encrypt for a Dabao without one: from a shared link (#/encrypt?to=age1...) or typed recipients.
  import { router, href } from "../lib/router.svelte";
  import { session } from "../lib/session.svelte";
  import AgeEncrypt from "../lib/ui/AgeEncrypt.svelte";
  import PageHeader from "../lib/ui/PageHeader.svelte";

  const to = $derived(router.route.query.getAll("to").filter((r) => /^age1[0-9a-z]+$/.test(r)));
  let extra = $state("");
</script>

<div class="wrap">
  <PageHeader
    title={to.length ? "Encrypt for a Dabao" : "Encrypt"}
    subtitle={to.length ? "Only that Dabao can open it. Your file stays on this computer." : "With age. Your file stays on this computer."}
    back={session.connected ? href("") : ""}
  />
  <div class="card pane">
    <AgeEncrypt
      fixed={to.map((r) => ({ label: `${r.startsWith("age1pq1") ? "PQ " : ""}${r.slice(0, 9)}…${r.slice(-5)}`, recipient: r }))}
      bind:extra
    />
  </div>
  <p class="faint small foot">Uses <a href="https://age-encryption.org" target="_blank" rel="noopener">age</a>.</p>
</div>

<style>
  .wrap {
    max-width: 620px;
    margin: 0 auto;
  }
  .pane {
    padding: 20px;
  }
  .foot {
    margin-top: 14px;
    text-align: center;
  }
</style>
