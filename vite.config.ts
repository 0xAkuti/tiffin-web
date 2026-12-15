import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";
import { relay } from "./scripts/relay";
import { site, socialTags } from "./site/lib/social.mjs";

// what the site may load: its own files; app indexes and packages from https sites; Nostr relays
// (wss) for the remote signer; connected Ethereum apps' icons, from their own sites. In dev too,
// so the e2e tests run under it.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; " +
  "connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'; form-action 'none'";

// in dev also a local test chain (anvil), which the e2e tests' wallet reaches from the page
const DEV_CSP = CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:* http://127.0.0.1:*");

const managerHead = (): Plugin => ({
  name: "tiffin-manager-head",
  transformIndexHtml: (html, ctx) => ({
    html: html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${ctx.server ? DEV_CSP : CSP}" />`),
    // Append these so the CSP and charset stay at the start of the document.
    tags: [
      { tag: "meta", attrs: { property: "og:url", content: new URL("/manage/", site).href } },
      ...socialTags,
    ].map((tag) => ({ ...tag, injectTo: "head" as const })),
  }),
});

// BASE: the path the manager is served under (/manage/ on the site, scripts/build.mjs)
export default defineConfig({
  base: process.env.BASE ?? "/",
  plugins: [svelte(), relay(), managerHead()],
  build: {
    target: "es2022",
    sourcemap: true,
    // fonts as files: the content policy allows no data: fonts
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
  },
});
