// Run node scripts/social-image.mjs to refresh the shared preview after a brand or board change.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const data = (file, type) => `data:${type};base64,${readFileSync(file, "base64")}`;
const font = data("node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2", "font/woff2");
const logo = data("site/assets/logo.svg", "image/svg+xml");
const board = data("src/assets/dabao-hero.webp", "image/webp");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`
    <style>
      @font-face { font-family: Geist; src: url(${font}); font-weight: 100 900 }
      body { margin: 0; background: #f8f7f2; color: #112927; font-family: Geist }
      main { position: absolute; left: 80px; top: 50%; transform: translateY(-50%) }
      header { display: flex; align-items: center; gap: 20px; font: 700 112px/1 Geist; letter-spacing: -.045em }
      h1 { margin: 38px 0 0; font: 580 54px/1.08 Geist; letter-spacing: -.04em }
      span { color: #e95019 }
      aside { position: absolute; inset: 0; background: radial-gradient(#a2b9ae 1.5px, transparent 1.5px) 0 0 / 24px 24px;
              mask-image: linear-gradient(90deg, transparent 34%, black 70%) }
      .board { position: absolute; width: 635px; right: 28px; top: 50%; transform: translateY(-50%);
               filter: drop-shadow(0 6px 4px #211d1733) drop-shadow(2px 18px 14px #221f192b) }
    </style>
    <aside></aside>
    <img class="board" src="${board}">
    <main>
      <header><img width="108" src="${logo}">Tiffin</header>
      <h1>Isolated security<br>apps for the Dabao<span>.</span></h1>
    </main>
  `);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "site/public/tiffin.jpg", quality: 94 });
} finally {
  await browser.close();
}
