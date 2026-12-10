import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";
import { relay } from "./scripts/relay";

// what the site may load: its own files; app indexes and packages from https sites; Nostr relays
// (wss) for the remote signer; connected Ethereum apps' icons, from their own sites. In dev too,
// so the e2e tests run under it.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; " +
  "connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'; form-action 'none'";

const csp = (): Plugin => ({
  name: "tiffin-csp",
  transformIndexHtml: (html) =>
    html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

// BASE: the path the site is served under (tiffin.akuti.xyz: /)
export default defineConfig({
  base: process.env.BASE ?? "/",
  plugins: [svelte(), relay(), csp()],
  build: { target: "es2022", sourcemap: true },
});
