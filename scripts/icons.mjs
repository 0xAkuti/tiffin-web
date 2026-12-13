// Regenerate both builds’ icons from the shared Tiffin mark.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";

const mark = readFileSync("site/assets/logo.svg", "utf8");
for (const dir of ["public", "site/public"]) writeFileSync(`${dir}/favicon.svg`, mark);
for (const [file, radius] of [["icon", 16], ["icon-maskable", 0]]) {
  const size = radius ? 52 : 42;
  const offset = (72 - size) / 2;
  const inset = mark.replace("<svg ", `<svg x="${offset}" y="${offset}" width="${size}" height="${size}" `);
  writeFileSync(`public/${file}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72">
  <rect width="72" height="72" rx="${radius}" fill="#f8f7f2"/>
  ${inset}</svg>
`);
}

const b = await chromium.launch();
const page = await b.newPage();
for (const [src, out, size] of [
  ["public/icon.svg", "public/icon-192.png", 192],
  ["public/icon.svg", "public/icon-512.png", 512],
  ["public/icon-maskable.svg", "public/icon-maskable-512.png", 512],
  ["public/icon-maskable.svg", "public/apple-touch-icon.png", 180],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${readFileSync(src).toString("base64")}" width=${size} height=${size}>`);
  await page.screenshot({ path: out, omitBackground: true });
}
await b.close();
for (const name of ["icon-192", "icon-512", "apple-touch-icon"]) {
  copyFileSync(`public/${name}.png`, `site/public/${name}.png`);
}
