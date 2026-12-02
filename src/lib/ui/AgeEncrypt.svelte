<script lang="ts">
  // Encrypt a file or a message with age. Needs only recipients: works without a Dabao.
  import { Encrypter, armor } from "age-encryption";
  import { message } from "../session.svelte";
  import { save } from "../format";
  import CopyField from "./CopyField.svelte";
  import Dropzone from "./Dropzone.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let {
    fixed = [],
    extra = $bindable(""),
  }: {
    /** recipients always used, with a short label */
    fixed?: { label: string; recipient: string }[];
    extra?: string;
  } = $props();

  let mode = $state<"file" | "text">("file");
  let file = $state<File | null>(null);
  let text = $state("");
  let busy = $state(false);
  let armored = $state("");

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
</script>

<div class="enc">
  <div class="seg" role="tablist" aria-label="What to encrypt">
    <button role="tab" aria-selected={mode === "file"} onclick={() => (mode = "file")}>File</button>
    <button role="tab" aria-selected={mode === "text"} onclick={() => (mode = "text")}>Message</button>
  </div>

  {#if mode === "file"}
    <Dropzone bind:file label="Choose a file" />
  {:else}
    <label class="field"><span class="sr-only">Message</span><textarea bind:value={text} rows="5" placeholder="Write a message…" aria-label="Message"></textarea></label>
  {/if}

  <div class="to">
    <span class="faint small">To</span>
    {#each fixed as f (f.recipient)}
      <span class="badge brand" title={f.recipient}><Icon name="key" size={12} /> {f.label}</span>
    {/each}
    <input
      type="text"
      bind:value={extra}
      placeholder={fixed.length ? "Add recipients (age1…)" : "age1… or age1pq1…"}
      aria-label="Recipients"
      spellcheck="false"
      autocomplete="off"
    />
  </div>
  {#if bad.length}<p class="small err">Not an age recipient: {bad[0].slice(0, 24)}…</p>{/if}

  <div>
    <button class="btn primary" onclick={encrypt} disabled={busy || !all.length || bad.length > 0 || (mode === "file" ? !file : !text)}>
      <Icon name="lock" size={16} />
      {busy ? "Encrypting…" : mode === "file" ? "Encrypt and save" : "Encrypt"}
    </button>
  </div>

  {#if armored}
    <CopyField value={armored} label="Encrypted message" wrap />
  {/if}
</div>

<style>
  .enc {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .seg {
    align-self: flex-start;
  }
  .to {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .to input {
    flex: 1;
    min-width: 200px;
  }
  .err {
    color: var(--danger);
  }
</style>
