<script lang="ts">
  import front from "../../assets/dabao-front.webp?url";

  // With the USB connector on the left, PB1 is above PC1. Keep the
  // markers registered to the photo even while the viewer tilts it.
  let { labels = false, focus = false, back = "" }: {
    labels?: boolean;
    focus?: boolean;
    back?: string;
  } = $props();
</script>

<div class="board">
  <img src={back || front} alt={back ? "Back of the Baochip Dabao" : "Baochip Dabao with USB-C connector on the left"} width="1024" height="515" />
  {#if !back && (labels || focus)}
    <div class="pin pb" class:focus><span>PB1 · Approve</span></div>
    <div class="pin pc"><span>PC1 · Refuse</span></div>
  {/if}
</div>

<style>
  .board {
    position: relative;
    width: 100%;
    isolation: isolate;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    filter: drop-shadow(0 1px 0 #30271f) drop-shadow(0 2px 0 #242220)
      drop-shadow(0 5px 3px #211d1733) drop-shadow(2px 13px 10px #221f192b);
  }
  .pin {
    position: absolute;
    left: 70.5%;
    width: max(5.2%, 15px);
    aspect-ratio: 1;
    transform: translate(-50%, -50%);
    background: var(--signal);
    border: 2px solid #fff;
    box-shadow: 0 0 0 2px #29140180;
    border-radius: 50%;
  }
  .pb { top: 11%; }
  .pc { top: 90%; background: #394b4b; }
  .pin span {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    color: var(--ink);
    font: 600 12px var(--mono);
    white-space: nowrap;
  }
  .pb span { bottom: calc(100% + 1.65rem); }
  .pc span { top: calc(100% + 1.65rem); }
  .pin::after {
    content: "";
    position: absolute;
    height: 1.3rem;
    left: 50%;
    width: 1px;
    background: var(--ink);
  }
  .pb::after { bottom: 100%; }
  .pc::after { top: 100%; }
  .focus {
    animation: pulse 1.7s ease-out infinite;
  }
  @keyframes pulse {
    from { box-shadow: 0 0 0 0 #ff6a2a; }
    to { box-shadow: 0 0 0 18px #ff6a2a00; }
  }
</style>
