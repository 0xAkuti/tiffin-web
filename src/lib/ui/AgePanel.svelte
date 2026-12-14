<script lang="ts">
  // The age app: decrypt with a touch, encrypt for this Dabao (and others), share its recipient.
  import { Decrypter, armor } from "age-encryption";
  import { session, message } from "../session.svelte";
  import { AgeApp, type Approval, type Recipients } from "../tiffin/age";
  import type { AppView } from "../tiffin/core";
  import { save } from "../format";
  import AgeEncrypt from "./AgeEncrypt.svelte";
  import CopyField from "./CopyField.svelte";
  import Dropzone from "./Dropzone.svelte";
  import Icon from "./Icon.svelte";
  import Loading from "./Loading.svelte";
  import Illustration from "./Illustration.svelte";
  import InfoTip from "./InfoTip.svelte";

  let { app }: { app: AppView } = $props();

  let tab = $state<"decrypt" | "encrypt" | "share">("decrypt");
  let rec = $state<Recipients | null>(null);
  let recError = $state("");
  let pq = $state(true);

  let file = $state<File | null>(null);
  let pasting = $state(false);
  let pasted = $state("");
  let busy = $state(false);
  let plain = $state<{ name: string; text: string | null; bytes: Uint8Array } | null>(null);
  let decError = $state("");
  let approval = $state<Approval | null>(null);

  const age = () => new AgeApp(session.tiffin.t, `${app.appId}@${app.key}`);

  $effect(() => {
    void app.key;
    age()
      .recipients()
      .then((r) => (rec = r))
      .catch((e) => (recError = message(e)));
  });

  $effect(() => {
    void file;
    void pasted;
    void pasting;
    void tab;
    plain = null;
    decError = "";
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
      if (file && !pasting) {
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
      void session.refresh();
    } catch (e) {
      const m = message(e);
      decError = /no identity matched/i.test(m)
        ? "Not encrypted for this Dabao."
        : /armor|header|intro/i.test(m)
          ? "Not an age-encrypted file."
          : m;
    } finally {
      busy = false;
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

<div class="seg tabs" role="tablist" aria-label="age">
  <button disabled={busy} role="tab" aria-selected={tab === "decrypt"} onclick={() => (tab = "decrypt")}><Icon name="unlock" size={15} /> Decrypt</button>
  <button disabled={busy} role="tab" aria-selected={tab === "encrypt"} onclick={() => (tab = "encrypt")}><Icon name="lock" size={15} /> Encrypt</button>
  <button disabled={busy} role="tab" aria-selected={tab === "share"} onclick={() => (tab = "share")}><Icon name="link" size={15} /> Share</button>
</div>

{#if tab === "decrypt"}
  <div class="pane">
    {#if pasting}
      <textarea disabled={busy} bind:value={pasted} rows="6" placeholder={BEGIN} spellcheck="false" class="mono" aria-label="Encrypted message"></textarea>
    {:else}
      <Dropzone disabled={busy} bind:file label="Choose an .age file" />
    {/if}
    <div class="actions">
      <button class="btn primary" onclick={decrypt} disabled={busy || (pasting ? !pasted.trim() : !file)}>
        <Icon name="unlock" size={16} /> {busy ? "Decrypting…" : "Decrypt"}
      </button>
      <button disabled={busy} class="btn quiet" onclick={() => (pasting = !pasting)}>{pasting ? "Use a file" : "Paste a message"}</button>
      <span class="grow"></span>
      {#if app.touchLeft}<span class="badge brand"><Icon name="unlock" size={12} /> No touch needed now</span>{/if}
    </div>
    {#if busy}
      <Loading inline label="Decrypting…" />
    {/if}
    {#if decError}<div class="callout danger" role="alert"><Icon name="alert" /><span>{decError}</span></div>{/if}
    {#if plain}
      <div class="result">
        <div class="rhead">
          <div role="status">
            <span class="okline"><Illustration name="check" size={20} /> Decrypted{approval?.how === "opened" ? " · unlocked for 5 min" : ""}</span>
            <strong>{plain.name}</strong>
          </div>
          <button class="btn sm" onclick={() => plain && save(plain.bytes, plain.name)}><Icon name="download" size={14} /> Save</button>
        </div>
        {#if plain.text !== null}<pre class="plain">{plain.text}</pre>{/if}
      </div>
    {/if}
  </div>
{:else if tab === "encrypt"}
  <div class="pane">
    {#if rec}
      <AgeEncrypt bind:busy fixed={[{ label: "This Dabao", recipient: mine }]} />
    {:else if recError}
      <p class="muted">{recError}</p>
    {:else}
      <Loading kind="data" label="Loading recipient…" />
    {/if}
  </div>
{:else}
  <div class="pane">
    {#if rec}
      {#if rec.pq}
        <div class="seg" role="tablist" aria-label="Kind of recipient">
          <button disabled={busy} role="tab" aria-selected={pq} onclick={() => (pq = true)}>Post-quantum</button>
          <button disabled={busy} role="tab" aria-selected={!pq} onclick={() => (pq = false)}>Classic</button>
        </div>
      {/if}
      <div class="field">
        <span>Recipient <InfoTip>{pq && rec.pq ? "Needs age 1.3 or later. Safe against future quantum computers." : "Works with every age version."}</InfoTip></span>
        <CopyField value={mine} label="Recipient" />
      </div>
      <div class="field">
        <span>Share link <InfoTip>Anyone with this link can encrypt files for this Dabao in their browser.</InfoTip></span>
        <CopyField value={shareLink} label="Link" />
      </div>
      <div class="group">
        <button class="row" onclick={() => rec && save(identityFile(rec), "tiffin.txt", "text/plain")}>
          <Illustration name="terminal" />
          <span class="row-text"><span>Identity file</span><span class="sub">For the <code>age</code> command line</span></span>
          <span class="row-end"><Icon name="download" size={16} /></span>
        </button>
      </div>
    {:else if recError}
      <p class="muted">{recError}</p>
    {:else}
      <Loading kind="data" label="Loading recipient…" />
    {/if}
  </div>
{/if}

<style>
  .tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    margin-bottom: 20px;
    padding: 5px;
  }
  .tabs button { justify-content: center; padding: 0 4px; height: 38px; }
  @media(max-width: 360px) { .tabs button { font-size: .79rem; gap: 3px; } }
  .tabs button[aria-selected="true"] { color: light-dark(#6032b0, #c8b3ff); }
  .pane {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .grow {
    flex: 1;
  }
  .mono {
    font-family: var(--mono);
    font-size: 0.82rem;
  }
  .result {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--surface);
    overflow: hidden;
  }
  .rhead {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 8px 8px 14px;
    border-bottom: 1px solid var(--line);
  }
  .rhead strong { display: block; overflow-wrap: anywhere; }
  .okline {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ok);
    font-weight: 550;
  }
  .plain {
    margin: 0;
    max-height: 360px;
    overflow: auto;
    padding: 14px;
    font: 0.88rem/1.6 var(--mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
