<script lang="ts">
  // Encrypt a file or a message with age. Needs only recipients: it works without a Dabao.
  import { Encrypter, armor } from "age-encryption";
  import { message } from "../session.svelte";
  import { save } from "../format";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let {
    fixed = [],
    extra = $bindable(""),
  }: {
    /** recipients always used, with how to show them */
    fixed?: { label: string; recipient: string }[];
    extra?: string;
  } = $props();

  let mode = $state<"file" | "text">("file");
  let file = $state<File | null>(null);
  let text = $state("");
  let busy = $state(false);
  let armored = $state("");
  let dragging = $state(false);
  let input: HTMLInputElement | undefined = $state();

  const extraList = $derived(
    extra
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("#")),
  );
  const all = $derived([...fixed.map((f) => f.recipient), ...extraList]);
  const bad = $derived(extraList.filter((r) => !/^age1[0-9a-z]+$/.test(r)));

  async function encrypt() {
    busy = true;
    armored = "";
    try {
      const e = new Encrypter();
      for (const r of all) e.addRecipient(r);
      if (mode === "text") {
        armored = armor.encode(await e.encrypt(text));
      } else if (file) {
        const out = await e.encrypt(file.stream());
        save(new Uint8Array(await new Response(out).arrayBuffer()), `${file.name}.age`);
        toasts.show(`Saved ${file.name}.age`);
      }
    } catch (e) {
      toasts.show(message(e), "error");
    } finally {
      busy = false;
    }
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const f = e.dataTransfer?.files[0];
    if (f) file = f;
  }
</script>

<div class="stack">
  <div class="seg" role="tablist" aria-label="What to encrypt">
    <button role="tab" aria-selected={mode === "file"} class:on={mode === "file"} onclick={() => (mode = "file")}>A file</button>
    <button role="tab" aria-selected={mode === "text"} class:on={mode === "text"} onclick={() => (mode = "text")}>A message</button>
  </div>

  {#if mode === "file"}
    <button
      class="drop"
      class:on={dragging}
      class:has={!!file}
      ondragover={(e) => { e.preventDefault(); dragging = true; }}
      ondragleave={() => (dragging = false)}
      ondrop={drop}
      onclick={() => input?.click()}
    >
      <Icon name={file ? "file" : "upload"} size={26} />
      {#if file}
        <strong>{file.name}</strong><span class="muted small">{Math.ceil(file.size / 1024)} KiB · choose another</span>
      {:else}
        <strong>Drop a file here</strong><span class="muted small">or click to choose one. It never leaves this computer.</span>
      {/if}
    </button>
    <input bind:this={input} type="file" hidden onchange={(e) => (file = e.currentTarget.files?.[0] ?? null)} />
  {:else}
    <label class="field">Message<textarea bind:value={text} rows="5" placeholder="Only the recipients can read this"></textarea></label>
  {/if}

  <div class="to">
    <span class="lbl">To</span>
    {#each fixed as f (f.recipient)}
      <span class="chip brand" title={f.recipient}><Icon name="key" size={13} /> {f.label}</span>
    {/each}
    <label class="field grow">
      <span class="sr-only">More recipients</span>
      <input type="text" bind:value={extra} placeholder={fixed.length ? "More recipients (age1…), optional" : "Recipients: age1… or age1pq1…"} spellcheck="false" autocomplete="off" />
    </label>
  </div>
  {#if bad.length}<p class="small" style="color:var(--danger)">Not an age recipient: {bad[0].slice(0, 24)}…</p>{/if}

  <div class="row">
    <button
      class="btn primary"
      onclick={encrypt}
      disabled={busy || !all.length || bad.length > 0 || (mode === "file" ? !file : !text)}
    >
      <Icon name="lock" size={18} />
      {busy ? "Encrypting…" : mode === "file" ? "Encrypt and save" : "Encrypt"}
    </button>
  </div>

  {#if armored}
    <CopyField value={armored} label="Encrypted message" wrap />
  {/if}
</div>

<style>
  .seg {
    display: inline-flex;
    align-self: flex-start;
    padding: 4px;
    border-radius: 999px;
    background: var(--surface-2);
  }
  .seg button {
    border: 0;
    background: none;
    padding: 6px 14px;
    border-radius: 999px;
    font: inherit;
    font-weight: 600;
    color: var(--ink-2);
    cursor: pointer;
  }
  .seg button.on {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow);
  }
  .drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 28px 16px;
    border: 2px dashed var(--line);
    border-radius: var(--radius);
    background: none;
    color: var(--ink-2);
    font: inherit;
    cursor: pointer;
    text-align: center;
  }
  .drop.on,
  .drop:hover {
    border-color: var(--brand);
    color: var(--brand);
  }
  .drop.has {
    border-style: solid;
    color: var(--ink);
  }
  .to {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .lbl {
    font-weight: 600;
    color: var(--ink-2);
  }
  .grow {
    flex: 1;
    min-width: 220px;
  }
</style>
