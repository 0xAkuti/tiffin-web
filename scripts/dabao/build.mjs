// SPDX-License-Identifier: Apache-2.0
// Run the model generator in Chromium so three's exporter has a Canvas for textures.
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { build } from "vite";
import { strFromU8, unzipSync } from "fflate";

const dir = "../dabao/production/";
const archive = unzipSync(await readFile(dir+"dabao_v3c.zip"));
const layers = {positions: await readFile(dir+"positions.csv", "utf8")};
for (const [file, bytes] of Object.entries(archive)) {
  if (/\.g[bt][los]$/.test(file)) layers[file.slice(-3)] = strFromU8(bytes);
}

const bundle = await build({
  configFile: false,
  build: {
    lib: {entry: "scripts/dabao/export.js", formats: ["iife"], name: "Dabao"},
    write: false,
  },
});
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  page.on("console", msg => console.log(msg.text()));
  await page.addScriptTag({ content: bundle[0].output[0].code });
  const files = await page.evaluate(layers => Dabao.buildModel(layers), layers);
  for (const [file, data] of Object.entries(files)) {
    const bytes = Buffer.from(data.split(",")[1], "base64");
    await writeFile("src/assets/" + file, bytes);
    console.log(file, bytes.length);
  }
} finally {
  await browser.close();
}
