<script lang="ts">
  // Encrypt a file or a message with age. Needs only recipients: works without a Dabao.
  import { Encrypter, armor } from "age-encryption";
  import { message } from "../session.svelte";
  import { save } from "../format";
  import CopyField from "./CopyField.svelte";
  import Dropzone from "./Dropzone.svelte";
  import Icon from "./Icon.svelte";
  import Loading from "./Loading.svelte";
  import { toasts } from "./toast.svelte";

  let {
    fixed = [],
    extra = $bindable(""),
    busy = $bindable(false),
  }: {
    /** recipients always used, with a short label */
    fixed?: { label: string; recipient: string }[];
    extra?: string;
    busy?: boolean;
  } = $props();

  let mode = $state<"file" | "text">("file");
  let file = $state<File | null>(null);
  let text = $state("");
  let armored = $state("");
  let saved = $state("");
  let processed = $state(0);

  $effect(() => {
    void mode;
    void file;
    void text;
    void extra;
    saved = armored = "";
  });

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
    processed = 0;
    saved = "";
    armored = "";
    try {
      const e = new Encrypter();
      for (const r of all) e.addRecipient(r);
      if (mode === "text") {
        armored = armor.encode(await e.encrypt(text));
      } else if (file) {
        const input = file.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            processed += chunk.byteLength;
            controller.enqueue(chunk);
          },
        }));
        const out = await e.encrypt(input);
        save(new Uint8Array(await new Response(out).arrayBuffer()), `${file.name}.age`);
        saved = file.name + ".age";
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
    <button disabled={busy} role="tab" aria-selected={mode === "file"} onclick={() => (mode = "file")}>File</button>
    <button disabled={busy} role="tab" aria-selected={mode === "text"} onclick={() => (mode = "text")}>Message</button>
  </div>

  {#if mode === "file"}
    <Dropzone disabled={busy} bind:file label="Choose a file" />
  {:else}
    <label class="field"><span class="sr-only">Message</span><textarea disabled={busy} bind:value={text} rows="5" placeholder="Write a message…" aria-label="Message"></textarea></label>
  {/if}

  <div class="to">
    <span class="faint small">To</span>
    {#each fixed as f (f.recipient)}
      <span class="badge brand" title={f.recipient}><Icon name="key" size={12} /> {f.label}</span>
    {/each}
    <input
      type="text"
      disabled={busy}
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

  {#if busy}
    {#if mode === "file" && file?.size}
      <progress class="tf-progress" aria-label="Encrypting" max={file.size} value={processed}></progress>
    {:else}
      <Loading inline label="Encrypting…" />
    {/if}
  {:else if saved}
    <div class="callout ok" role="status"><Icon name="check-circle" /><span>Encrypted and sent to downloads<br /><strong>{saved}</strong></span></div>
  {:else if armored}
    <strong role="status">Encrypted message</strong>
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
  .callout { overflow-wrap: anywhere; }
  .err {
    color: var(--danger);
  }
</style>
