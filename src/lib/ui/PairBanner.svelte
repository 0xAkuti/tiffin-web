<script lang="ts">
  import { session, message } from "../session.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let busy = $state(false);

  async function pair() {
    busy = true;
    try {
      await session.tiffin.pair();
      toasts.show("This browser is paired with your Dabao");
      await session.refresh();
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
    }
  }
</script>

<div class="pair card">
  <span class="ico"><Icon name="laptop" /></span>
  <div class="text">
    <strong>Pair this browser</strong>
    <span class="muted small">Pairing lets this browser install and remove apps, and back up your Dabao. It takes a 2-second hold of PB1.</span>
  </div>
  <button class="btn primary" onclick={pair} disabled={busy}>Pair</button>
</div>

<style>
  .pair {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    padding: 16px 18px;
    margin-bottom: 16px;
  }
  .ico {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--brand-soft);
    color: var(--brand);
    flex: none;
  }
  .text {
    flex: 1;
    min-width: 200px;
    display: flex;
    flex-direction: column;
  }
</style>
