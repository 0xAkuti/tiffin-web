<script lang="ts">
  // Gives the Dabao its keys: a new recovery phrase (made by the Dabao, shown once, checked back)
  // or the person's own phrase (tiffin docs/recovery.md).
  import { session, message } from "../session.svelte";
  import { normalize, wordOf, WORDS } from "../tiffin/bip39";
  import { pickWords } from "../tiffin/core";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";
  import HelpLink from "./HelpLink.svelte";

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
          ? "The words still don’t match. Nothing was saved, so start again for new words."
          : `Word${wrong.length > 1 ? "s" : ""} ${wrong.map((i) => i + 1).join(", ")} ${wrong.length > 1 ? "don’t" : "doesn’t"} match.`;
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
    if (step === "words" || step === "check") toasts.show("Setup cancelled. Nothing was saved.", "info");
    words = [];
    phrase = "";
  }

  const titles: Record<Step, string> = {
    choose: "Set up your Dabao",
    words: "Write down these words",
    check: "Check your words",
    import: "Enter your recovery phrase",
    done: "All set",
  };
  const subs: Record<Step, string> = {
    choose: "Your keys come from a recovery phrase. Have pen and paper ready.",
    words: "In order. They’re shown only once.",
    check: "Type these from your paper.",
    import: "12 to 24 words. The first four letters of each are enough.",
    done: "",
  };
</script>

<Dialog bind:open title={titles[step]} subtitle={subs[step]} wide={step === "words"} onclose={close}>
  {#if step === "choose"}
    <div class="choices">
      <button class="choice" onclick={makeNew} disabled={busy}>
        <span class="cico"><Icon name="sparkle" /></span>
        <span class="ct"><strong>New recovery phrase</strong><span class="faint small">Made by the Dabao</span></span>
        <Icon name="next" size={16} />
      </button>
      <button class="choice" onclick={() => (step = "import")}>
        <span class="cico"><Icon name="words" /></span>
        <span class="ct"><strong>I have a phrase</strong><span class="faint small">From this or another Dabao</span></span>
        <Icon name="next" size={16} />
      </button>
    </div>
    <div class="len">
      <span class="faint small">New phrase length</span>
      <div class="seg" role="tablist" aria-label="Phrase length">
        <button role="tab" aria-selected={length === 32} onclick={() => (length = 32)}>24 words</button>
        <button role="tab" aria-selected={length === 16} onclick={() => (length = 16)}>12 words</button>
      </div>
    </div>
  {:else if step === "words"}
    <ol class="words">
      {#each words as w, i (i)}<li><span class="n">{i + 1}</span>{w}</li>{/each}
    </ol>
    <p class="callout warn small"><Icon name="alert" size={16} /><span>Anyone with these words can make your keys.</span></p>
    <p class="small"><HelpLink page="use/set-up/#keep-the-phrase-safe" text="Keep the phrase safe" /></p>
  {:else if step === "check"}
    <form id="check-form" class="checks" onsubmit={(e) => { e.preventDefault(); void check(); }}>
      {#each picks as p, j (p)}
        <label class="field">Word {p + 1}<input type="text" bind:value={typed[j]} autocomplete="off" autocapitalize="off" spellcheck="false" list="bip39" /></label>
      {/each}
    </form>
    <datalist id="bip39">{#each WORDS as w (w)}<option value={w}></option>{/each}</datalist>
  {:else if step === "import"}
    <label class="field">
      <span class="sr-only">Recovery phrase</span>
      <textarea bind:value={phrase} rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="word1 word2 word3 …" aria-label="Recovery phrase"></textarea>
      <span class="hint">{importWords.length} words{unknown.length ? ` · unknown: ${unknown.slice(0, 3).join(", ")}` : ""}</span>
    </label>
  {:else if step === "done"}
    <div class="done">
      <span class="big"><Icon name="check" size={28} /></span>
      <p><strong>Your Dabao is set up</strong></p>
      <p class="muted small">Keep the paper somewhere safe.</p>
    </div>
  {/if}

  {#if error}<div class="callout danger" role="alert"><Icon name="alert" /><span>{error}</span></div>{/if}

  {#snippet actions()}
    {#if step === "words"}
      <button class="btn primary" onclick={() => { step = "check"; error = ""; }}>I wrote them down</button>
    {:else if step === "check"}
      <button class="btn" onclick={() => (step = "words")}>Show words</button>
      <button class="btn primary" type="submit" form="check-form" disabled={busy}>Finish</button>
    {:else if step === "import"}
      <button class="btn" onclick={() => (step = "choose")}>Back</button>
      <button class="btn primary" onclick={doImport} disabled={busy || !countOk || unknown.length > 0}>Set up</button>
    {:else if step === "done"}
      <button class="btn primary" onclick={() => (open = false)}>Done</button>
    {:else if !session.snapshot?.paired}
      <span class="faint small pairnote">This pairs the browser first</span>
    {/if}
  {/snippet}
</Dialog>

<style>
  .choices {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px;
    border: 1px solid var(--line-strong);
    border-radius: var(--r);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .choice:hover:not(:disabled) {
    background: var(--surface-2);
  }
  .choice > :global(svg) {
    color: var(--ink-3);
  }
  .cico {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--brand-soft);
    color: var(--brand);
  }
  .ct {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .ct strong {
    font-weight: 550;
  }
  .len {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .words {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
    grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
    counter-reset: w;
  }
  .words li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 7px 10px;
    border-radius: var(--r-sm);
    background: var(--bg-sunk);
    border: 1px solid var(--line);
    font: 550 0.92rem var(--mono);
  }
  .n {
    width: 1.6em;
    text-align: right;
    color: var(--ink-3);
    font-size: 0.76rem;
  }
  .checks {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  }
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
  .pairnote {
    margin-right: auto;
  }
</style>
