// Renders the PNG app icons from public/icon*.svg (run when the icon changes).
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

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
