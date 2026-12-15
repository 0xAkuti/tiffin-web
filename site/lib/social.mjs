// Shared by the Astro layout, Starlight and the manager's Vite build.
export const site = "https://tiffin.akuti.xyz";
const image = new URL("/tiffin.jpg", site).href;
const alt = "Tiffin logo beside a Baochip Dabao board. Isolated security apps for the Dabao.";

export const socialTags = [
  { property: "og:site_name", content: "Tiffin" },
  { property: "og:image", content: image },
  { property: "og:image:type", content: "image/jpeg" },
  { property: "og:image:width", content: "1200" },
  { property: "og:image:height", content: "630" },
  { property: "og:image:alt", content: alt },
  { name: "twitter:card", content: "summary_large_image" },
  { name: "twitter:image", content: image },
  { name: "twitter:image:alt", content: alt },
].map((attrs) => ({ tag: "meta", attrs }));
