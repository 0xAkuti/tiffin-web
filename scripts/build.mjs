// SPDX-License-Identifier: Apache-2.0
// Builds the whole site into dist/:
//   /            the landing page, /apps/ a page per app, /docs/ the docs (Astro, site/ and docs/)
//   /manage/     the Dabao manager (Vite, src/)
//   /catalog/, /firmware/   the mirrors npm run catalog and npm run firmware made in public/,
//                served from the root: the manager and the tiffin CLI read them there
import { execFileSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });

rmSync(dist, { recursive: true, force: true });
run("npx", ["astro", "build"]);
run("npx", ["vite", "build", "--configLoader", "bundle", "--outDir", "dist/manage", "--emptyOutDir"], {
  BASE: "/manage/",
  VITE_SITE_ROOT: "/",
});
for (const dir of ["catalog", "firmware"]) {
  const from = resolve(dist, "manage", dir);
  if (existsSync(from)) renameSync(from, resolve(dist, dir));
}
