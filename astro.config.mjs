// SPDX-License-Identifier: Apache-2.0
// The site: the landing page, a page per app and the docs (site/, docs/). The Dabao manager is
// its own Vite build (src/, vite.config.ts), served under /manage/ (scripts/build.mjs).
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import svelte from "@astrojs/svelte";
import { sidebar } from "./site/sidebar.mjs";
import { site, socialTags } from "./site/lib/social.mjs";

export default defineConfig({
  site,
  srcDir: "./site",
  publicDir: "./site/public",
  outDir: "./dist",
  trailingSlash: "ignore",
  integrations: [
    svelte(),
    starlight({
      title: "Tiffin",
      description: "An open platform for isolated security apps on the Dabao.",
      logo: { src: "./site/assets/logo.svg" },
      favicon: "/favicon.svg",
      head: socialTags,
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/0xAkuti/tiffin" }],
      editLink: { baseUrl: "https://github.com/0xAkuti/tiffin-web/edit/main/" },
      lastUpdated: true,
      customCss: ["@fontsource-variable/geist/wght.css", "@fontsource-variable/jetbrains-mono/wght.css", "./site/styles/docs.css"],
      components: {
        SocialIcons: "./site/components/DocsHeaderLinks.astro",
      },
      sidebar,
    }),
  ],
});
