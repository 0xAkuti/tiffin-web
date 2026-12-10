<script lang="ts">
  // Checks the person's recovery phrase against the Dabao's (tiffin docs/recovery.md). The Dabao
  // asks for a touch and only says match or no match; nothing changes.
  import { session, message } from "../session.svelte";
  import { normalize, wordOf } from "../tiffin/bip39";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let phrase = $state("");
  let busy = $state(false);
  let error = $state("");
  let matched = $state(false);

  $effect(() => {
    if (open) {
      phrase = "";
      error = "";
      matched = false;
    }
  });

  const words = $derived(normalize(phrase));
  const unknown = $derived(words.filter((w) => !wordOf(w)));
  const countOk = $derived([12, 15, 18, 21, 24].includes(words.length));

  async function check() {
    busy = true;
    error = "";
    try {
      if (!session.snapshot?.paired) await session.tiffin.pair();
      matched = await session.tiffin.verifyPhrase(phrase);
      if (matched) phrase = "";
      else error = "That isn’t this Dabao’s recovery phrase. Check the words and their order.";
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  title={matched ? "It matches" : "Check your recovery phrase"}
  subtitle={matched ? "" : "Type the words from your paper."}
  onclose={() => (phrase = "")}
>
  {#if matched}
    <div class="done">
      <span class="big"><Icon name="check" size={28} /></span>
      <p><strong>Your recovery phrase matches this Dabao</strong></p>
    </div>
  {:else}
    <form id="verify-form" onsubmit={(e) => { e.preventDefault(); void check(); }}>
      <label class="field">
        <span class="sr-only">Recovery phrase</span>
        <textarea bind:value={phrase} rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="word1 word2 word3 …" aria-label="Recovery phrase"></textarea>
        <span class="hint">{words.length} words{unknown.length ? ` · unknown: ${unknown.slice(0, 3).join(", ")}` : ""}</span>
      </label>
    </form>
  {/if}

  {#if error}<div class="callout danger" role="alert"><Icon name="alert" /><span>{error}</span></div>{/if}

  {#snippet actions()}
    {#if matched}
      <button class="btn primary" onclick={() => (open = false)}>Done</button>
    {:else}
      <button class="btn primary" type="submit" form="verify-form" disabled={busy || !countOk || unknown.length > 0}>Check</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .done {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 4px;
    padding: 8px 0;
  }
  .big {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 8px;
    border-radius: 50%;
    background: var(--ok-soft);
    color: var(--ok);
  }
</style>
