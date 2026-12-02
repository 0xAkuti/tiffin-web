<script lang="ts">
  // A form for one of an app's declared commands: a field per argument, options folded away.
  import type { Arg, Command } from "../tiffin/appcli";

  let {
    command,
    values = $bindable({}),
    idPrefix = "f",
  }: { command: Command; values?: Record<string, string>; idPrefix?: string } = $props();

  const args = $derived((command.args ?? []).filter((a) => !a.many));
  const main = $derived(args.filter((a) => !a.option));
  const options = $derived(args.filter((a) => a.option));

  $effect(() => {
    for (const a of args) if (values[a.name] === undefined) values[a.name] = a.default !== undefined ? String(a.default) : "";
  });

  const label = (a: Arg) => a.label || a.name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
</script>

{#snippet field(a: Arg)}
  <label class="field" for="{idPrefix}-{a.name}">
    {label(a)}
    {#if a.type === "choice"}
      <select id="{idPrefix}-{a.name}" bind:value={values[a.name]}>
        {#each Object.keys(a.choices ?? {}) as c (c)}<option value={c}>{c}</option>{/each}
      </select>
    {:else if a.type === "int"}
      <input id="{idPrefix}-{a.name}" type="number" inputmode="numeric" min={a.min} max={a.max} bind:value={values[a.name]} placeholder={a.placeholder} />
    {:else if (a.type === "text" && (a.max ?? 0) > 64) || a.type === "hex"}
      <textarea id="{idPrefix}-{a.name}" rows="3" bind:value={values[a.name]} placeholder={a.placeholder} spellcheck="false" class:mono={a.type === "hex"}></textarea>
    {:else}
      <input
        id="{idPrefix}-{a.name}"
        type={a.secret ? "password" : "text"}
        autocomplete="off"
        spellcheck="false"
        autocapitalize={a.type === "base32" ? "characters" : "off"}
        bind:value={values[a.name]}
        placeholder={a.placeholder}
      />
    {/if}
    {#if a.help}<span class="hint">{a.help}</span>{/if}
  </label>
{/snippet}

<div class="form">
  {#each main as a (a.name)}{@render field(a)}{/each}
  {#if options.length}
    <details>
      <summary>More options</summary>
      <div class="opts">
        {#each options as a (a.name)}{@render field(a)}{/each}
      </div>
    </details>
  {/if}
</div>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  details summary {
    cursor: pointer;
    color: var(--ink-2);
    font-weight: 600;
  }
  .opts {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    margin-top: 12px;
  }
  .mono {
    font-family: var(--mono);
  }
</style>
