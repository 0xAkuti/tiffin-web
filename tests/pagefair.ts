// SPDX-License-Identifier: Apache-2.0
// The fairness checks of the dice and blackjack apps' pages (tiffin-apps apps/*/page.html): each
// page keeps them in <script id="fair">, which runs here as it runs in the page.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const APPS_REPO = join(__dirname, "..", "..", "tiffin-apps");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Fair = Record<string, any>;

export function pageFair(app: "dice" | "blackjack"): Fair {
  const html = readFileSync(join(APPS_REPO, "apps", app, "page.html"), "utf8");
  const src = html.match(/<script id="fair">([\s\S]*?)<\/script>/)?.[1];
  if (!src) throw new Error(`${app}: no <script id="fair">`);
  const g = globalThis as { fair?: Fair };
  delete g.fair;
  new Function(src)();
  const fair = g.fair!;
  delete g.fair;
  return fair;
}
