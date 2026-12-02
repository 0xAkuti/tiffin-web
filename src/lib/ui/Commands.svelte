<script lang="ts">
  // An app's declared commands, each as a card with its form and its answer.
  import { session, message } from "../session.svelte";
  import { render, type Command, type Record_ } from "../tiffin/appcli";
  import type { AppView } from "../tiffin/core";
  import type { Host } from "../tiffin/package";
  import CommandForm from "./CommandForm.svelte";
  import CopyField from "./CopyField.svelte";
  import Icon from "./Icon.svelte";

  let { app, host }: { app: AppView; host: Host } = $props();

  const cmds = $derived(host.cli?.commands ?? []);
  let values = $state<Record<string, Record<string, string>>>({});
  let results = $state<Record<string, { text: string[]; error?: string }>>({});
  let busy = $state<string | null>(null);

  const title = (c: Command) => c.label || c.name.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase());
  const help = (c: Command) => (c.help ?? "").replace(/^./, (x) => x.toUpperCase());

  function show(c: Command, recs: Record_[]): string[] {
    if (!recs.length) return [c.reply?.empty ?? "Nothing"];
    return recs.map((r) =>
      c.reply?.show ? render(c.reply.show, r).trim() : Object.entries(r).map(([k, v]) => `${k}: ${v}`).join("  "),
    );
  }

  async function run(c: Command) {
    busy = c.name;
    try {
      const r = await session.tiffin.runCommand(app.appId, host, app.key, c.name, values[c.name] ?? {});
      results[c.name] = { text: r.records ? show(c, r.records) : [r.done ? r.done.replace(/^./, (x) => x.toUpperCase()) : "Done"] };
    } catch (e) {
      results[c.name] = { text: [], error: message(e) };
    } finally {
      busy = null;
    }
  }
</script>

<div class="cmds">
  {#each cmds as c (c.name)}
    <form class="card cmd" onsubmit={(e) => { e.preventDefault(); void run(c); }}>
      <div class="top">
        <h3>{title(c)}</h3>
        {#if c.touch}<span class="chip warn" title="Asks for a touch on the Dabao"><Icon name="hand" size={13} /> Touch</span>{/if}
      </div>
      {#if c.help}<p class="muted small">{help(c)}</p>{/if}
      {#if (c.args ?? []).some((a) => !a.many)}
        <CommandForm command={c} bind:values={() => (values[c.name] ??= {}), (v) => (values[c.name] = v)} idPrefix={c.name} />
      {/if}
      <div class="row">
        <button class="btn primary small" type="submit" disabled={busy !== null}>{busy === c.name ? "Working…" : title(c)}</button>
      </div>
      {#if results[c.name]}
        {@const r = results[c.name]}
        {#if r.error}
          <div class="notice danger"><Icon name="alert" /><span>{r.error}</span></div>
        {:else}
          {#each r.text as line, i (i)}
            {#if line.length > 40 && /^[0-9a-f]+$/.test(line)}
              <CopyField value={line} label="Result" wrap />
            {:else}
              <output class="out">{line}</output>
            {/if}
          {/each}
        {/if}
      {/if}
    </form>
  {/each}
</div>

<style>
  .cmds {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
    margin-bottom: 16px;
    align-items: start;
  }
  .cmd {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .out {
    display: block;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-family: var(--mono);
    font-size: 0.9rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
