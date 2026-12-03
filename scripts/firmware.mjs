#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Builds public/firmware/: Tiffin's firmware list and its UF2 files, next to the site (the site
// installs firmware through the Dabao's bootloader). Each file is checked against the list's size
// and SHA-256 here, and again in the browser before anything is written.
//
//   node scripts/firmware.mjs [DIR]     # from ../tiffin/dist/firmware (tiffin tools/firmware-release)

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../public/firmware");
const src = resolve(process.argv[2] ?? join(here, "../../tiffin/dist/firmware"));
if (!existsSync(join(src, "index.json"))) {
  console.log(`${src}: no firmware list (tiffin tools/firmware-release makes one); skipped`);
  process.exit(0);
}
const index = JSON.parse(readFileSync(join(src, "index.json"), "utf8"));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const r of index.releases) {
  const data = readFileSync(join(src, r.file));
  const sha = createHash("sha256").update(data).digest("hex");
  if (data.length !== r.size || sha !== r.sha256) throw new Error(`${r.file} doesn't match the list`);
  writeFileSync(join(out, r.file), data);
  console.log(`${r.version} ${r.build}: ${r.file}`);
}
writeFileSync(join(out, "index.json"), JSON.stringify(index, null, 1) + "\n");
