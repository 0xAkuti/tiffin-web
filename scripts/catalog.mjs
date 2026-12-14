#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Builds public/catalog/: the Tiffin apps index and its packages, next to the site, because
// browsers can't download GitHub release assets (no CORS). The site checks every package in
// the browser (developer signature, and the developer the index names), exactly as the tiffin CLI
// does; this mirror is only transport.
//
//   node scripts/catalog.mjs                        # from ../tiffin-apps (index.json, target/tiffin)
//   node scripts/catalog.mjs --index URL --github   # from the published index and its GitHub releases
//
// Each entry gains `url` (the package, relative to the index), `version`, `app_version` and `title`,
// and the package's `icon` and `color` if it has them (the site checks the icon before showing it).

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../public/catalog");
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const appsRepo = resolve(here, "../../tiffin-apps");
const indexSrc = opt("--index", join(appsRepo, "index.json"));
const pkgDir = opt("--packages", join(appsRepo, "target/tiffin"));
const github = args.includes("--github");

async function get(url, accept) {
  const headers = { "User-Agent": "tiffin-web-catalog" };
  if (accept) headers.Accept = accept;
  if (process.env.GITHUB_TOKEN && url.startsWith("https://api.github.com/"))
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

function facts(data) {
  const z = unzipSync(data, { filter: (f) => ["tiffin-package.json", "host.json"].includes(f.name) });
  const meta = JSON.parse(new TextDecoder().decode(z["tiffin-package.json"]));
  const host = z["host.json"] ? JSON.parse(new TextDecoder().decode(z["host.json"])) : {};
  return { meta, host };
}

/** The newest format-3 package for `name` in a directory of .tfn files. */
function localPackage(name) {
  let best = null;
  for (const f of readdirSync(pkgDir)) {
    if (!f.startsWith(`${name}-`) || !f.endsWith(".tfn")) continue;
    const data = readFileSync(join(pkgDir, f));
    const { meta, host } = facts(data);
    if (meta.format !== 3 || meta.name !== name) continue;
    if (!best || meta.app_version > best.meta.app_version) best = { file: f, data, meta, host };
  }
  return best;
}

/** The .tfn of `name` in a GitHub source's latest release. */
async function githubPackage(source, name) {
  const m = /^github:([\w.-]+)\/([\w.-]+)(?:@([^#]+))?/.exec(source);
  if (!m) return null;
  const [, owner, repo, tag] = m;
  const rel = JSON.parse(
    new TextDecoder().decode(
      await get(
        `https://api.github.com/repos/${owner}/${repo}/releases/${tag ? `tags/${encodeURIComponent(tag)}` : "latest"}`,
        "application/vnd.github+json",
      ),
    ),
  );
  const asset = (rel.assets ?? []).find((a) => a.name.startsWith(`${name}-`) && a.name.endsWith(".tfn"));
  if (!asset) return null;
  const data = await get(asset.browser_download_url);
  const { meta, host } = facts(data);
  return { file: asset.name, data, meta, host };
}

const indexData = /^https?:/.test(indexSrc) ? await get(indexSrc) : readFileSync(indexSrc);
const index = JSON.parse(new TextDecoder().decode(indexData));
if (index.format !== 1 || !Array.isArray(index.apps)) throw new Error(`${indexSrc}: not a Tiffin app index`);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "packages"), { recursive: true });
const apps = [];
for (const a of index.apps) {
  const name = a.package ?? a.name;
  let p = null;
  try {
    p = github ? await githubPackage(a.source, name) : localPackage(name);
  } catch (e) {
    console.warn(`${a.name}: ${e.message}`);
  }
  if (!p) {
    console.warn(`${a.name}: no package found; listed without a download`);
    apps.push(a);
    continue;
  }
  if (p.meta.app_id !== a.app_id) throw new Error(`${p.file}: app id ${p.meta.app_id}, the index says ${a.app_id}`);
  writeFileSync(join(out, "packages", p.file), p.data);
  apps.push({
    ...a,
    url: `packages/${p.file}`,
    version: p.meta.version,
    app_version: p.meta.app_version,
    title: p.host.title,
    ...(typeof p.host.icon === "string" ? { icon: p.host.icon } : {}),
    ...(typeof p.host.color === "string" ? { color: p.host.color } : {}),
    sha256: createHash("sha256").update(p.data).digest("hex"),
  });
  console.log(`${a.name}: ${p.file}`);
}
writeFileSync(join(out, "index.json"), JSON.stringify({ ...index, apps }, null, 1) + "\n");
console.log(`${out}/index.json: ${apps.length} apps`);
