// SPDX-License-Identifier: Apache-2.0
// The site's root. The manager is served under /manage/ (scripts/build.mjs); the app catalog,
// the firmware list and the docs are served from the root, next to the landing page.
import { isTiffinKey } from "./tiffin/official";

export const SITE_ROOT: string = import.meta.env?.VITE_SITE_ROOT ?? "/";

/** A page of the docs (tiffin-web/docs), such as `use/backup/` or `use/troubleshooting/#touches`. */
export const docsUrl = (path = "") => `${SITE_ROOT}docs/${path.replace(/^\//, "")}`;

/** The guide of each of Tiffin's own apps, by app id. */
const GUIDES: Record<string, string> = {
  "io.github.0xakuti.tiffin.age": "apps/age/",
  "io.github.0xakuti.tiffin.fido": "apps/security-key/",
  "io.github.0xakuti.tiffin.totp": "apps/authenticator/",
  "io.github.0xakuti.tiffin.ssh": "apps/ssh-key/",
  "io.github.0xakuti.tiffin.passwords": "apps/passwords/",
  "io.github.0xakuti.tiffin.eth": "apps/ethereum/",
  "io.github.0xakuti.tiffin.ethpq": "apps/ethereum-pq/",
  "io.github.0xakuti.tiffin.leanpq": "apps/pq-account/",
  "io.github.0xakuti.tiffin.nostr": "apps/nostr/",
  "io.github.0xakuti.tiffin.dice": "apps/dice/",
  "io.github.0xakuti.tiffin.blackjack": "apps/blackjack/",
  "io.github.0xakuti.tiffin.hello": "apps/hello/",
};

/** The docs page for an app, only for Tiffin's own apps (an app id alone proves nothing). */
export function appGuide(appId: string | null | undefined, devKey: string | null | undefined): string | null {
  const g = appId && isTiffinKey(devKey) ? GUIDES[appId] : undefined;
  return g ? docsUrl(g) : null;
}
