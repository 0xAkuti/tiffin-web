<script lang="ts">
  import AppIcon from "../../src/lib/ui/AppIcon.svelte";
  import Icon from "../../src/lib/ui/Icon.svelte";
  import { TIFFIN_DEVELOPER } from "../../src/lib/tiffin/official";

  const layers = [
    { id: "fido", name: "Security key", detail: "Passkeys", text: "The security key app can use its own passkeys. Another app can’t read them, even if it copies the same app name.", color: "#117769" },
    { id: "totp", name: "Authenticator", detail: "Two-factor codes", text: "Account secrets live in the Authenticator’s own storage. Other apps can’t look inside its memory or generate its codes.", color: "#ce481c" },
    { id: "ssh", name: "SSH key", detail: "SSH signatures", text: "The key service signs for the SSH app. The private key stays in that service, even when the app is running.", color: "#244a46" },
  ];
  let active = $state(0);
</script>

<div class="isolation wrap">
  <div class="tins" aria-hidden="true">
    {#each layers as layer,i}
      <div class="tray" class:out={i===active} style:--paint={layer.color} style:z-index={3-i}>
        {#if !i}<span class="handle"></span>{/if}
        <div class="rim"></div>
        <div class="face">
          <AppIcon appId={"io.github.0xakuti.tiffin."+layer.id} devKey={TIFFIN_DEVELOPER} title={layer.name} size={44} />
          <span>{layer.detail}</span>
          <Icon name="lock" size={16}/>
        </div>
      </div>
    {/each}
  </div>
  <div class="text">
    <p class="caption">How isolation works</p>
    <h2>Every app in its own tin.</h2>
    <p class="muted">Like the compartments of a tiffin, apps share one board while keeping their memory, data and keys separate.</p>
    {#each layers as layer,i}
      <button onclick={() => active = active === i ? -1 : i} aria-expanded={active === i} aria-controls={"tin-"+layer.id}>
        <span class="caption">0{i+1}</span> {layer.name} <Icon name={active === i ? "chevron-down" : "next"} />
      </button>
      <p hidden={active !== i} id={"tin-"+layer.id} class="muted description">{layer.text}</p>
    {/each}
  </div>
</div>

<style>
  .isolation { display: grid; grid-template-columns: 1fr 1fr; gap: 8%; align-items: center; }
  h2 { font-size: clamp(34px, 3.6vw, 52px); letter-spacing: -.055em; line-height: 1.06; margin: 16px 0; }
  h2 + p { font-size: 17px; line-height: 1.6; margin-bottom: 28px; }
  button {
    display: flex; align-items: center; gap: 18px; text-align: left;
    background: none; border: 0; border-top: 1px solid var(--line-strong); color: inherit;
    width: 100%; padding: 16px 0; font: 600 18px var(--font); cursor: pointer;
  }
  button :global(svg) { margin-left: auto; }
  button:hover,button[aria-expanded=true] .caption { color: var(--signal-ink); }
  .description { padding: 0 15px 20px 34px; font-size: 16px; }
  .tins { position: relative; padding-top: 48px; }
  .tins::after {
    content: ""; display: block; height: 38px; width: 66%; margin: -18px auto 0;
    background: #06120f44; filter: blur(15px); border-radius: 100%;
  }
  .tray {
    position: relative; width: min(74%, 312px); margin: auto;
    color: white; transition: transform .42s var(--ease);
    filter: drop-shadow(0 13px 10px #02141338);
  }
  .tray + .tray { margin-top: 18px; }
  .tray.out { transform: translate(10%, -8px); }
  .tray.out + .tray { transform: translateY(8px); }
  .handle {
    position: absolute; left: 30%; top: -55px; width: 40%; height: 54px;
    border: 14px solid #213936; border-radius: 24px 24px 0 0; box-shadow: inset 0 3px #8f9e96;
  }
  .rim {
    position: absolute; inset: -18px 0 auto; height: 50px; border-radius: 50%;
    background: radial-gradient(ellipse, #ffffff1c 61%, #0003 63%, #ffffff38 65%,transparent 68%),var(--paint);
    border: 2px solid #fff7;
  }
  .face {
    position: relative; display: flex; align-items: center; justify-content: center; gap: 12px; font-size: clamp(14px,1.3vw,17px); font-weight: 560;
    border-radius: 50% / 18%; height: 102px; padding-top: 9px;
    background: linear-gradient(90deg, #0005, #fff2 14%, transparent 33%, #0001 68%, #0005 98%), var(--paint);
    box-shadow: inset 0 4px #fff3, inset 0 -7px #0003, inset 0 -10px #fff3, 0 2px 0 #08161445;
  }

  @media(max-width: 820px) {
    .isolation { grid-template-columns: 1fr; gap: 32px; }
    .tins { order: 2; }
    .tray { width: min(85%, 290px); }
    .face { height: 86px; }
  }
</style>
