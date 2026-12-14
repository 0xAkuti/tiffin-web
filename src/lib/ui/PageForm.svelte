<script lang="ts">
  // The dialog a page asks for with `tiffin.form` (page/form.ts). Tiffin's own dialog with the
  // app's icon and name above the page's title, so it reads as the app's, not Tiffin's. The page
  // works while it stays open: its error shows here, and a result (commands, a key to copy) after.
  import type { AppView } from "../tiffin/core";
  import { formProblem, type FormResult, type FormSpec } from "../page/form";
  import AppIcon from "./AppIcon.svelte";
  import CopyField from "./CopyField.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";
  import { toasts } from "./toast.svelte";

  let {
    app,
    spec,
    stuck,
    onsubmit,
    onclose,
  }: {
    app: AppView;
    spec: FormSpec;
    /** the page is waiting for the Dabao: the dialog can't be closed meanwhile */
    stuck: boolean;
    onsubmit: (values: Record<string, string>) => Promise<FormResult | null | "closed">;
    onclose: (values: Record<string, string> | null) => void;
  } = $props();

  let open = $state(true);
  // svelte-ignore state_referenced_locally
  let values: Record<string, string> = $state(Object.fromEntries(spec.fields.map((f) => [f.name, f.value])));
  let busy = $state(false);
  let error = $state("");
  let result: FormResult | null = $state(null);
  let sent: Record<string, string> | null = null;
  const id = (name: string) => `page-form-${name}`;

  // rows: two half fields side by side
  const rows = $derived.by(() => {
    const out: (typeof spec.fields)[] = [];
    for (const f of spec.fields) {
      const last = out[out.length - 1];
      if (f.half && last?.length === 1 && last[0].half) last.push(f);
      else out.push([f]);
    }
    return out;
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    const v = Object.fromEntries(spec.fields.map((f) => [f.name, f.type === "password" ? values[f.name] : values[f.name].trim()]));
    const problem = formProblem(spec, v);
    if (problem) return void (error = problem);
    busy = true;
    error = "";
    try {
      const r = await onsubmit(v);
      if (r === "closed") return;
      sent = v;
      if (r) result = r;
      else open = false;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text);
    toasts.show("Copied");
  }
</script>

<Dialog bind:open busy={busy && stuck} title={result ? result.title : spec.title} subtitle={app.title} onclose={() => onclose(sent)}>
  {#snippet header()}<AppIcon appId={app.appId} devKey={app.devKey} title={app.title} icon={app.host?.icon} color={app.host?.color} size={40} />{/snippet}
  {#if result}
    {#if result.text}<p>{result.text}</p>{/if}
    {#each result.code as c, i (i)}<CopyField value={c} label="Command" />{/each}
  {:else}
    <form id="page-form" class="form" onsubmit={submit} novalidate>
      {#if spec.warn}<div class="callout warn"><Icon name="alert" /><span>{spec.warn}</span></div>{/if}
      {#each rows as row, i (i)}
        <div class="line" class:two={row.length === 2}>
          {#each row as f (f.name)}
            <label class="field" for={id(f.name)}>
              {f.label}
              <input
                id={id(f.name)}
                type={f.type === "password" ? "password" : "text"}
                inputmode={f.type === "email" ? "email" : f.numeric ? "numeric" : undefined}
                autocomplete="off"
                spellcheck="false"
                autocapitalize={f.type === "text" ? "words" : "off"}
                maxlength={f.max}
                placeholder={f.placeholder}
                disabled={busy}
                bind:value={values[f.name]}
              />
            </label>
          {/each}
        </div>
      {/each}
      {#if spec.note}<p class="muted small">{spec.note}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </form>
  {/if}
  {#snippet actions()}
    {#if result}
      {#if result.copy}{@const c = result.copy}<button class="btn" onclick={() => copyText(c.text)}><Icon name="copy" />{c.label}</button>{/if}
      <button class="btn primary" onclick={() => (open = false)}>Done</button>
    {:else}
      <button class="btn" disabled={busy && stuck} onclick={() => (open = false)}>Cancel</button>
      <button class="btn {spec.danger ? 'danger' : 'primary'}" type="submit" form="page-form" disabled={busy}>
        {spec.submit}
      </button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .line.two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  @media (max-width: 420px) {
    .line.two {
      grid-template-columns: 1fr;
    }
  }
  .error {
    margin: 0;
    color: var(--danger);
  }
</style>
