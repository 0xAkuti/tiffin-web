<script lang="ts">
  // Gives the Dabao its keys: a new recovery phrase (made by the Dabao, shown once, checked back)
  // or the person's own phrase (tiffin docs/recovery.md).
  import { session, message } from "../session.svelte";
  import { normalize, wordOf, WORDS } from "../tiffin/bip39";
  import { pickWords } from "../tiffin/core";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  type Step = "choose" | "words" | "check" | "import" | "done";
  let step = $state<Step>("choose");
  let length = $state<16 | 32>(32);
  let words = $state<string[]>([]);
  let confirmFn: (() => Promise<void>) | null = null;
  let picks = $state<number[]>([]);
  let typed = $state<string[]>(["", "", ""]);
  let phrase = $state("");
  let busy = $state(false);
  let error = $state("");
  let tries = $state(0);

  $effect(() => {
    if (open) {
      step = "choose";
      words = [];
      phrase = "";
      error = "";
      tries = 0;
    }
  });

  async function ensurePaired() {
    if (!session.snapshot?.paired) await session.tiffin.pair();
  }

  async function makeNew() {
    busy = true;
    error = "";
    try {
      await ensurePaired();
      const r = await session.tiffin.setupNew(length);
      words = r.words;
      confirmFn = r.confirm;
      picks = pickWords(words.length);
      typed = ["", "", ""];
      step = "words";
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }

  async function check() {
    const wrong = picks.filter((i, j) => wordOf(normalize(typed[j] || "-")[0] ?? "") !== words[i]);
    if (wrong.length) {
      tries++;
      error =
        tries >= 3
          ? "Still not matching, so nothing was saved. Start again for new words."
          : `Word${wrong.length > 1 ? "s" : ""} ${wrong.map((i) => i + 1).join(", ")} ${wrong.length > 1 ? "don’t" : "doesn’t"} match: check your paper.`;
      if (tries >= 3) {
        step = "choose";
        words = [];
      }
      return;
    }
    busy = true;
    error = "";
    try {
      await confirmFn?.();
      words = [];
      step = "done";
      await session.refresh();
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }

  const importWords = $derived(normalize(phrase));
  const unknown = $derived(importWords.filter((w) => !wordOf(w)));
  const countOk = $derived([12, 15, 18, 21, 24].includes(importWords.length));

  async function doImport() {
    busy = true;
    error = "";
    try {
      await ensurePaired();
      await session.tiffin.setupImport(phrase);
      phrase = "";
      step = "done";
      await session.refresh();
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }

  function close() {
    if (step === "words" || step === "check") {
      toasts.show("Setup stopped: nothing was saved", "info");
    }
    words = [];
    phrase = "";
  }
</script>

<Dialog bind:open title="Set up your Dabao" wide onclose={close}>
  {#if step === "choose"}
    <p class="muted">
      Your Dabao makes every app’s keys from one secret. A recovery phrase is that secret as words: with it you can bring the
      keys back on a new Dabao.
    </p>
    <div class="choices">
      <div class="choice card">
        <Icon name="sparkle" size={24} />
        <h3>Make a new recovery phrase</h3>
        <p class="muted small">The Dabao makes it. You write it down on paper; it is shown once.</p>
        <div class="row">
          <label class="small"><input type="radio" bind:group={length} value={32} /> 24 words</label>
          <label class="small"><input type="radio" bind:group={length} value={16} /> 12 words</label>
        </div>
        <button class="btn primary" onclick={makeNew} disabled={busy}>Make my phrase</button>
      </div>
      <div class="choice card">
        <Icon name="words" size={24} />
        <h3>I have a recovery phrase</h3>
        <p class="muted small">Use the words you wrote down for this or another Dabao (BIP39, 12 to 24 words).</p>
        <button class="btn" onclick={() => (step = "import")}>Use my phrase</button>
      </div>
    </div>
    {#if !session.snapshot?.paired}
      <p class="faint small">This browser pairs with the Dabao first: a 2-second hold of PB1.</p>
    {/if}
  {:else if step === "words"}
    <div class="notice warn">
      <Icon name="alert" />
      <span><strong>Write these words on paper, in order.</strong> They are shown only now. Anyone with them can make your keys.</span>
    </div>
    <ol class="words">
      {#each words as w, i (i)}<li><span class="n">{i + 1}</span>{w}</li>{/each}
    </ol>
  {:else if step === "check"}
    <p>Type these words from your paper, to be sure they’re right.</p>
    <form id="check-form" class="checks" onsubmit={(e) => { e.preventDefault(); void check(); }}>
      {#each picks as p, j (p)}
        <label class="field">Word {p + 1}<input type="text" bind:value={typed[j]} autocomplete="off" autocapitalize="off" spellcheck="false" list="bip39" /></label>
      {/each}
    </form>
    <datalist id="bip39">{#each WORDS as w (w)}<option value={w}></option>{/each}</datalist>
  {:else if step === "import"}
    <label class="field">
      Your recovery phrase
      <textarea bind:value={phrase} rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="word1 word2 word3 …"></textarea>
      <span class="hint">
        {importWords.length} words{#if unknown.length} · not in the list: {unknown.slice(0, 3).join(", ")}{/if}. The first four letters of a word are enough.
      </span>
    </label>
    <p class="faint small">The words go to the Dabao sealed for it; this page doesn’t keep them.</p>
  {:else if step === "done"}
    <div class="done">
      <span class="big"><Icon name="check" size={32} /></span>
      <h3>Your Dabao is set up</h3>
      <p class="muted">Its apps now have keys of their own, made from your recovery phrase. Keep the paper somewhere safe.</p>
    </div>
  {/if}

  {#if error}<div class="notice danger" role="alert"><Icon name="alert" /><span>{error}</span></div>{/if}

  {#snippet actions()}
    {#if step === "words"}
      <button class="btn primary" onclick={() => { step = "check"; error = ""; }}>I wrote them down</button>
    {:else if step === "check"}
      <button class="btn ghost" onclick={() => (step = "words")}>Show the words again</button>
      <button class="btn primary" type="submit" form="check-form" disabled={busy}>Save keys on the Dabao</button>
    {:else if step === "import"}
      <button class="btn ghost" onclick={() => (step = "choose")}>Back</button>
      <button class="btn primary" onclick={doImport} disabled={busy || !countOk || unknown.length > 0}>Set up with these words</button>
    {:else if step === "done"}
      <button class="btn primary" onclick={() => (open = false)}>Done</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .choices {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  }
  .choice {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 18px;
    box-shadow: none;
  }
  .choice :global(svg) {
    color: var(--brand);
  }
  .choice .btn {
    margin-top: auto;
    align-self: flex-start;
  }
  .words {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  }
  .words li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--surface-2);
    font: 600 0.95rem var(--mono);
  }
  .n {
    width: 1.6em;
    text-align: right;
    color: var(--ink-3);
    font-size: 0.8rem;
  }
  .checks {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }
  .done {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 12px 0;
  }
  .big {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--ok-soft);
    color: var(--ok);
  }
</style>
