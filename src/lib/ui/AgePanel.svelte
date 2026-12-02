<script lang="ts">
  // The age app: decrypt with a touch, encrypt for this Dabao (and others), share recipients.
  import { Decrypter, armor } from "age-encryption";
  import { session, message } from "../session.svelte";
  import { AgeApp, type Approval, type Recipients } from "../tiffin/age";
  import type { AppView } from "../tiffin/core";
  import { save, minutes } from "../format";
  import AgeEncrypt from "./AgeEncrypt.svelte";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";
  import { href } from "../router.svelte";

  let { app }: { app: AppView } = $props();

  let tab = $state<"decrypt" | "encrypt" | "keys">("decrypt");
  let rec = $state<Recipients | null>(null);
  let recError = $state("");
  let pq = $state(true);

  let file = $state<File | null>(null);
  let pasted = $state("");
  let busy = $state(false);
  let plain = $state<{ name: string; text: string | null; bytes: Uint8Array } | null>(null);
  let decError = $state("");
  let approval = $state<Approval | null>(null);
  let dragging = $state(false);
  let input: HTMLInputElement | undefined = $state();

  const age = () => new AgeApp(session.tiffin.t, `${app.appId}@${app.key}`);

  $effect(() => {
    void app.key;
    age()
      .recipients()
      .then((r) => (rec = r))
      .catch((e) => (recError = message(e)));
  });

  const BEGIN = "-----BEGIN AGE ENCRYPTED FILE-----";

  async function decrypt() {
    busy = true;
    plain = null;
    decError = "";
    approval = null;
    try {
      let data: Uint8Array;
      let name = "message.txt";
      if (file) {
        data = new Uint8Array(await file.arrayBuffer());
        name = file.name.replace(/\.age$/, "") || "decrypted";
        const head = new TextDecoder().decode(data.subarray(0, 64)).trimStart();
        if (head.startsWith(BEGIN)) data = armor.decode(new TextDecoder().decode(data));
      } else {
        data = armor.decode(pasted.trim());
      }
      const d = new Decrypter();
      d.addIdentity(
        age().identity(
          () => {
            if (!app.touchLeft) session.touch = { what: "Decrypt", hold: false };
          },
          (a) => (approval = a),
        ),
      );
      let out: Uint8Array;
      try {
        out = await d.decrypt(data);
      } finally {
        session.touch = null;
      }
      let text: string | null = null;
      if (out.length < 200_000) {
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(out);
        } catch {
          text = null;
        }
      }
      plain = { name, text, bytes: out };
      if (!file && text === null) save(out, name);
      void session.refresh();
    } catch (e) {
      const m = message(e);
      decError = /no identity matched/i.test(m)
        ? "This file wasn't encrypted to this Dabao."
        : /armor|header|intro/i.test(m)
          ? "This isn't an age-encrypted file."
          : m;
    } finally {
      busy = false;
    }
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const f = e.dataTransfer?.files[0];
    if (f) {
      file = f;
      plain = null;
      decError = "";
    }
  }

  function identityFile(r: Recipients): string {
    return [
      `# created: ${new Date().toISOString()}`,
      `# app: ${app.appId}@${r.appIdentity}`,
      `# recipient: ${r.x25519}`,
      ...(r.pq ? [`# post-quantum recipient: ${r.pq}`] : []),
      r.plugin,
      "",
    ].join("\n");
  }

  const mine = $derived(rec ? (pq && rec.pq ? rec.pq : rec.x25519) : "");
  const shareLink = $derived(mine ? `${location.origin}${location.pathname}#/encrypt?to=${mine}` : "");
</script>

<section class="card age">
  <div class="tabs" role="tablist" aria-label="age">
    <button role="tab" aria-selected={tab === "decrypt"} class:on={tab === "decrypt"} onclick={() => (tab = "decrypt")}><Icon name="unlock" size={18} /> Decrypt</button>
    <button role="tab" aria-selected={tab === "encrypt"} class:on={tab === "encrypt"} onclick={() => (tab = "encrypt")}><Icon name="lock" size={18} /> Encrypt</button>
    <button role="tab" aria-selected={tab === "keys"} class:on={tab === "keys"} onclick={() => (tab = "keys")}><Icon name="key" size={18} /> Your recipients</button>
  </div>

  <div class="body">
    {#if tab === "decrypt"}
      <div class="stack">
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
            <strong>Drop an .age file here</strong><span class="muted small">or click to choose one. The file stays on this computer; only its key is opened on the Dabao.</span>
          {/if}
        </button>
        <input bind:this={input} type="file" hidden onchange={(e) => { file = e.currentTarget.files?.[0] ?? null; plain = null; decError = ""; }} />
        {#if !file}
          <details>
            <summary class="muted">Or paste an encrypted message</summary>
            <textarea bind:value={pasted} rows="5" placeholder={BEGIN} spellcheck="false" class="mono"></textarea>
          </details>
        {/if}
        <div class="row">
          <button class="btn primary" onclick={decrypt} disabled={busy || (!file && !pasted.trim())}>
            <Icon name="unlock" size={18} /> {busy ? "Decrypting…" : "Decrypt"}
          </button>
          {#if app.touchLeft}
            <span class="chip brand"><Icon name="unlock" size={13} /> Unlocked for {minutes(app.touchLeft)}: no touch needed</span>
          {:else}
            <span class="faint small">Asks for a touch. Hold PB1 for 2 s to skip touches for 5 minutes.</span>
          {/if}
        </div>
        {#if decError}<div class="notice danger" role="alert"><Icon name="alert" /><span>{decError}</span></div>{/if}
        {#if plain}
          <div class="result">
            <div class="row spread">
              <span class="ok"><Icon name="check" size={18} /> Decrypted{approval?.how === "opened" ? " · the Dabao is unlocked for age for 5 minutes" : ""}</span>
              <button class="btn small" onclick={() => plain && save(plain.bytes, plain.name)}><Icon name="download" size={16} /> Save {plain.name}</button>
            </div>
            {#if plain.text !== null}
              <pre class="plain">{plain.text}</pre>
            {/if}
          </div>
        {/if}
      </div>
    {:else if tab === "encrypt"}
      {#if rec}
        <AgeEncrypt fixed={[{ label: "This Dabao", recipient: mine }]} />
      {:else}
        <p class="muted">{recError || "Asking the Dabao for its recipients…"}</p>
      {/if}
    {:else}
      <div class="stack">
        {#if rec}
          <p class="muted">
            Anyone can encrypt for this Dabao with these recipients, using age or this site. Only this Dabao can open what
            they encrypt.
          </p>
          {#if rec.pq}
            <div class="stack tight">
              <h3>Post-quantum <span class="chip ok">recommended</span></h3>
              <p class="muted small">ML-KEM-768 and X25519: safe against future quantum computers. Needs age 1.3 or later.</p>
              <CopyField value={rec.pq} label="Post-quantum recipient" />
            </div>
          {/if}
          <div class="stack tight">
            <h3>Classic</h3>
            <p class="muted small">X25519, for any age version.</p>
            <CopyField value={rec.x25519} label="Recipient" />
          </div>
          <div class="stack tight">
            <h3>Share a link</h3>
            <p class="muted small">A page that encrypts files for this Dabao, in any browser, no Dabao needed.</p>
            {#if rec.pq}<label class="pqtoggle small"><input type="checkbox" bind:checked={pq} /> Post-quantum</label>{/if}
            <CopyField value={shareLink} label="Link" />
            <a class="small" href={href(`encrypt?to=${mine}`)}>Open it</a>
          </div>
          <div class="stack tight">
            <h3>On the command line</h3>
            <p class="muted small">
              With the Tiffin CLI installed, <code>age -d -i tiffin.txt file.age</code> decrypts with this Dabao.
            </p>
            <div class="row">
              <button class="btn small" onclick={() => rec && save(identityFile(rec), "tiffin.txt", "text/plain")}>
                <Icon name="download" size={16} /> Save tiffin.txt
              </button>
            </div>
          </div>
        {:else}
          <p class="muted">{recError || "Asking the Dabao for its recipients…"}</p>
        {/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .age {
    margin-bottom: 16px;
    overflow: hidden;
  }
  .tabs {
    display: flex;
    gap: 4px;
    padding: 8px 8px 0;
    border-bottom: 1px solid var(--line);
    overflow-x: auto;
  }
  .tabs button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px 12px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .tabs button.on {
    color: var(--brand);
    border-bottom-color: var(--brand);
  }
  .body {
    padding: clamp(16px, 3vw, 24px);
  }
  .tight {
    gap: 8px;
  }
  .drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 32px 16px;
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
  details summary {
    cursor: pointer;
    margin-bottom: 8px;
  }
  .mono {
    font-family: var(--mono);
    font-size: 0.85rem;
  }
  .result {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border-radius: var(--radius-sm);
    background: var(--ok-soft);
  }
  .ok {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ok);
    font-weight: 650;
  }
  .plain {
    margin: 0;
    max-height: 320px;
    overflow: auto;
    padding: 12px;
    border-radius: 8px;
    background: var(--surface);
    font: 0.9rem/1.5 var(--mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .pqtoggle {
    display: flex;
    gap: 8px;
    align-items: center;
  }
</style>
