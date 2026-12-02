<script lang="ts">
  // An app's declared commands: each one a small form with its answer below.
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
    <form class="cmd card" onsubmit={(e) => { e.preventDefault(); void run(c); }}>
      <div class="head">
        <span class="t">
          <h3>{title(c)}</h3>
          {#if c.help}<span class="faint small">{help(c)}</span>{/if}
        </span>
        {#if c.touch}<span class="badge warn" title="Asks for a touch"><Icon name="hand" size={12} /></span>{/if}
      </div>
      {#if (c.args ?? []).some((a) => !a.many)}
        <CommandForm command={c} bind:values={() => (values[c.name] ??= {}), (v) => (values[c.name] = v)} idPrefix={c.name} />
      {/if}
      <div>
        <button class="btn" type="submit" disabled={busy !== null}>{busy === c.name ? "Working…" : "Run"}</button>
      </div>
      {#if results[c.name]}
        {@const r = results[c.name]}
        {#if r.error}
          <div class="callout danger"><Icon name="alert" /><span>{r.error}</span></div>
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
    gap: 12px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    align-items: start;
  }
  .cmd {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
  }
  .head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .t {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .out {
    display: block;
    padding: 10px 12px;
    border-radius: var(--r-sm);
    background: var(--bg-sunk);
    border: 1px solid var(--line);
    font-family: var(--mono);
    font-size: 0.86rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
