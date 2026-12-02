<script lang="ts">
  // Encrypt for a Dabao without one: from a shared link (#/encrypt?to=age1...) or typed recipients.
  import { router, href } from "../lib/router.svelte";
  import { session } from "../lib/session.svelte";
  import AgeEncrypt from "../lib/ui/AgeEncrypt.svelte";
  import Icon from "../lib/ui/Icon.svelte";

  const to = $derived(router.route.query.getAll("to").filter((r) => /^age1[0-9a-z]+$/.test(r)));
  let extra = $state("");
</script>

<div class="wrap">
  {#if session.connected}<a class="back" href={href("")}><Icon name="back" size={18} /> Apps</a>{/if}
  <div class="head">
    <span class="ico"><Icon name="lock" size={26} /></span>
    <div>
      <h1>{to.length ? "Encrypt for a Dabao" : "Encrypt with age"}</h1>
      <p class="muted">
        {#if to.length}
          Only the Dabao {to.length > 1 ? "these recipients belong" : "this recipient belongs"} to can open what you encrypt here. Your file never
          leaves this computer.
        {:else}
          Encrypt a file or a message for one or more age recipients. Your file never leaves this computer.
        {/if}
      </p>
    </div>
  </div>

  <section class="card pad">
    <AgeEncrypt
      fixed={to.map((r) => ({ label: `${r.startsWith("age1pq1") ? "Post-quantum " : ""}${r.slice(0, 10)}…${r.slice(-6)}`, recipient: r }))}
      bind:extra
    />
  </section>

  <p class="faint small foot">
    Encrypted with <a href="https://age-encryption.org" target="_blank" rel="noopener">age</a>. Decrypt with the Dabao, here or with
    <code>age -d -i tiffin.txt</code>.
  </p>
</div>

<style>
  .wrap {
    max-width: 680px;
    margin: 0 auto;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 16px;
    color: var(--ink-2);
    text-decoration: none;
    font-weight: 600;
  }
  .head {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    margin-bottom: 20px;
  }
  .head p {
    margin-top: 6px;
  }
  .ico {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    flex: none;
    border-radius: 15px;
    background: #7a4fd1;
    color: #fff;
  }
  .foot {
    margin-top: 16px;
    text-align: center;
  }
</style>
