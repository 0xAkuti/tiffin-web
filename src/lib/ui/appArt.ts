// SPDX-License-Identifier: Apache-2.0
import { isTiffinKey } from "../tiffin/official";
import { shownColor } from "../tiffin/icon";

export const categories = ["Sign-in & keys", "Wallets & identity", "Games", "Other"] as const;
type Art = { color: string; category: typeof categories[number] };

const art = {
  fido: { color: "#00946e", category: categories[0] },
  totp: { color: "#ed591a", category: categories[0] },
  ssh: { color: "#27353f", category: categories[0] },
  passwords: { color: "#2871c6", category: categories[0] },
  age: { color: "#7448bb", category: categories[0] },
  eth: { color: "#476de3", category: categories[1] },
  ethpq: { color: "#454090", category: categories[1] },
  leanpq: { color: "#0f766e", category: categories[1] },
  nostr: { color: "#a038b0", category: categories[1] },
  dice: { color: "#d94130", category: categories[2] },
  blackjack: { color: "#096855", category: categories[2] },
  openpgp: { color: "#0e7490", category: categories[0] },
  piv: { color: "#475569", category: categories[0] },
  typer: { color: "#b45309", category: categories[3] },
  mouse: { color: "#be185d", category: categories[3] },
  media: { color: "#6d28d9", category: categories[3] },
  hello: { color: "#ea9b18", category: categories[3] },
} satisfies Record<string, Art>;

/** Only decorate the official signing key and the full, exact app ID. */
export function appArt(id: string | null, developer: string) {
  const prefix = "io.github.0xakuti.tiffin.";
  if (!id?.startsWith(prefix) || !isTiffinKey(developer)) return null;
  const name = id.slice(prefix.length) as keyof typeof art;
  return Object.hasOwn(art, name) ? { name, ...art[name] } : null;
}

// Keep the launcher and usage bars in sync, even when the device supplies
// only the first eight bytes of the developer key.
export function appAppearance(appId: string, devKey: string, color?: string | null) {
  const art = appArt(appId, devKey);
  const paint = art?.color ?? shownColor(color);
  if (paint) return { art, paint };
  let n = 0;
  for (const c of devKey.toLowerCase().slice(0, 16) + appId) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return { art, paint: `oklch(0.52 0.13 ${n % 360})` };
}
