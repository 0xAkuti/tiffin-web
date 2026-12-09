<script lang="ts">
  // What apps ask of the post-quantum account, one at a time in a sheet over any page: to connect, to
  // sign, to send. Sends from one app on one chain wait together and go as one operation (one touch).
  // Closed, it waits until something new comes; the Ethereum PQ page can open it again.
  import { asks, callsOf, ethpq as pq, typedOf } from "../ethpq.svelte";
  import { chainName, formatEth, toHex, type Call } from "../tiffin/ethpq";
  import { message } from "../session.svelte";
  import Addr from "./Addr.svelte";
  import Dialog from "./Dialog.svelte";
  import PeerIcon from "./PeerIcon.svelte";

  /** one at a time, even where sends could go together */
  let apart = $state(false);

  const proposal = $derived(pq.proposals[0] ?? null);
  const request = $derived(proposal ? null : (pq.requests[0] ?? null));
  const group = $derived(request ? (apart ? [request] : pq.together(request)) : []);
  const peer = $derived(proposal?.peer ?? request?.peer ?? null);
  const chainId = $derived(request ? request.chainId || pq.chainId : pq.chainId);
  const open = $derived(!!peer && !pq.later);
  /** what waits, counting sends that go together as one */
  const count = $derived(pq.pending - Math.max(group.length - 1, 0));

  /** the calls of what is sent, or why they can't be */
  const sends = $derived.by((): { calls: Call[]; error: string } | null => {
    if (!request || (request.method !== "eth_sendTransaction" && request.method !== "wallet_sendCalls")) return null;
    try {
      return { calls: group.flatMap((r) => callsOf(r, pq.address)), error: "" };
    } catch (e) {
      return { calls: [], error: message(e) };
    }
  });
  const signs = $derived(request && !sends ? asks(request, pq.address) : null);
  const typed = $derived.by(() => {
    try {
      return request?.method === "eth_signTypedData_v4" ? typedOf(request) : null;
    } catch {
      return null;
    }
  });

  // the key, to answer from any page
  $effect(() => {
    if (open) void pq.loadKey();
  });
  // a new app or request starts grouped again
  $effect(() => {
    void request?.topic;
    apart = false;
  });

  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const selector = (c: Call) => toHex(c.data.subarray(0, 4));

  function reject() {
    if (proposal) pq.rejectApp(proposal);
    else for (const r of group) pq.reject(r);
  }
  function approve() {
    if (proposal) void pq.approveApp(proposal);
    else void pq.approve(group);
  }
</script>

<Dialog open={open} title={peer?.name ?? ""} subtitle={peer ? host(peer.url) + (count > 1 ? ` · 1 of ${count}` : "") : ""} onclose={() => (pq.later = true)}>
  {#snippet header()}
    {#if peer}<PeerIcon name={peer.name} url={peer.url} icons={peer.icons} size={40} />{/if}
  {/snippet}

  {#if proposal}
    <div class="what">
      <strong>Wants to connect</strong>
      {#if proposal.chains.length}<span class="faint small">{proposal.chains.map(chainName).join(", ")}</span>{/if}
    </div>
    {#if pq.address}
      <div class="row-kv"><span class="muted small">Account</span><Addr address={pq.address} {chainId} label="the account" /></div>
    {/if}
    {#if proposal.unsupported}<p class="error small">{proposal.unsupported}</p>{/if}
  {:else if sends}
    <div class="what">
      <strong>{sends.calls.length > 1 ? `${sends.calls.length} transactions` : "Send a transaction"}</strong>
      <span class="badge">{chainName(chainId)}</span>
    </div>
    {#if sends.error}
      <p class="error small">{sends.error}</p>
    {:else}
      <ol class="calls">
        {#each sends.calls as c, i (i)}
          <li>
            <span>
              {#if c.data.length}Call <code>{selector(c)}</code>{#if c.value} with {formatEth(c.value)} ETH{/if}
              {:else}Send {formatEth(c.value)} ETH{/if}
            </span>
            <span class="to"><span class="faint small">to</span> <Addr address={c.to} {chainId} label="call {i + 1}'s address" /></span>
          </li>
        {/each}
      </ol>
      {#if group.length > 1}
        <p class="faint small">
          Sent together: if one fails, none happens.
          <button class="link" onclick={() => (apart = true)}>One at a time</button>
        </p>
      {/if}
    {/if}
  {:else if signs}
    <div class="what">
      <strong>{signs.title}</strong>
      {#if typed?.domain?.chainId}<span class="badge">{chainName(Number(typed.domain.chainId))}</span>{/if}
    </div>
    {#if signs.detail}<pre class="detail">{signs.detail}</pre>{/if}
  {/if}

  {#snippet actions()}
    <button class="btn" onclick={reject} disabled={!proposal && pq.busy === "send"}>Reject</button>
    <button class="btn primary" onclick={approve} disabled={proposal ? !!proposal.unsupported : !!pq.busy || !pq.key || !!sends?.error}>
      {proposal ? "Connect" : sends && sends.calls.length > 1 ? `Approve ${sends.calls.length}` : "Approve"}
    </button>
  {/snippet}
</Dialog>

<style>
  .what {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 1.05rem;
  }
  .what .badge {
    margin-left: auto;
  }
  .row-kv {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .calls {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .calls li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 10px 12px;
  }
  .calls li + li {
    border-top: 1px solid var(--line);
  }
  .to {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .error {
    margin: 0;
    color: var(--danger);
  }
  p {
    margin: 0;
  }
  .detail {
    margin: 0;
    max-height: 16rem;
    overflow: auto;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--bg-sunk);
    border: 1px solid var(--line);
    font-size: 0.8rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
