# tiffin-web

Tiffin's website, **https://tiffin.akuti.xyz/**:

| Path | What | Source |
| --- | --- | --- |
| `/` | The Dabao viewer, simulated touch approvals, app isolation and getting started | `site/pages/index.astro` |
| `/apps/` | A searchable catalog with setup guides and permissions for each app | `site/pages/apps/` |
| `/docs/` | The documentation: users, app developers, reference, internals | `docs/` (Starlight) |
| `/manage/` | The manager: install and use apps on a Dabao, from the browser | `src/` (Svelte) |
| `/catalog/`, `/firmware/` | Mirrors of the Tiffin apps and the newest firmware release | `npm run catalog`, `npm run firmware` |

## The manager

Manage and use the apps on a [Dabao](https://baochip.com/dabao-intro/) running Tiffin, from a web
page: plug it in, open the page, click Connect. Nothing to install on the computer.

- **Your apps**: what runs on the Dabao, memory, updates, stop and remove.
- **Get apps**: the Tiffin apps catalog, or any `.tfn` file (pick or drop). Each package is checked
  here before it goes near the Dabao: the developer's signatures over everything in it, and the
  developer the app index names, exactly as the `tiffin` CLI checks it.
- **Each app's own page**, from what its package declares (`host.json`): the Authenticator's
  accounts and codes (with QR-code import, also Google Authenticator exports), forms for an app's
  commands, and pages for Tiffin's own apps: age, SSH key, Security key, Ethereum.
- **Pages apps bring**: an app's `page.html`, in a sandboxed frame that reaches only that app
  ([App pages](https://tiffin.akuti.xyz/docs/develop/app-pages/)). Dice, Blackjack and Passwords are pages like this.
- **age**: decrypt `.age` files and messages with a touch; the file stays on the computer and only
  its 16-byte file key comes from the Dabao. Encrypt for this Dabao (X25519 or post-quantum
  `age1pq1`), and share a link that encrypts for it from any browser, with no Dabao.
- **Your Dabao**: set up its keys (a new recovery phrase shown once, or yours), pair this browser,
  back up and restore app data, lock touch windows, erase.

## How it talks to the Dabao

Over **WebHID**, to Tiffin's frames interface (vendor usage page `0xFF42`;
[Frame protocol](https://tiffin.akuti.xyz/docs/reference/frames/)): the same frames the CLI sends. The protocol, package checks, app commands and
setup are a TypeScript port of the CLI's `tiffinlib.py` and `ops.py` (`src/lib/tiffin/`), tested
against the CLI's own fake Dabao and real packages, and read-only against a real Dabao.

This browser becomes one of the Dabao's paired computers: its owner key is an Ed25519 WebCrypto
key, made non-extractable and kept in IndexedDB. Pairing takes a 2-second hold of PB1.

**Browsers**: Chrome, Edge and other Chromium browsers on a computer. Firefox and Safari have no
WebHID; there the page can still encrypt with age. **Linux**: the Dabao needs the udev rule once
(the page shows it; `tiffin doctor --udev-rule` too).

What stays with the CLI: the age plugin for the `age` command, `tiffin ssh-agent`, and passkey
management (browsers keep pages away from security keys' settings).

## App catalog

Browsers can't download GitHub release assets (no CORS), so the site serves the Tiffin apps
itself: `scripts/catalog.mjs` mirrors an index and its packages into `public/catalog/`, adding a
`url` per app. The deploy does this from the latest `tiffin-apps` release; locally it reads
`../tiffin-apps`. The mirror is only transport: every package is checked in the browser.

Any app index can be added under Get apps › App sources if its entries give a `url` on a site that
allows browsers to download (GitHub Pages, raw.githubusercontent.com).

## Develop

```sh
npm ci
npm run catalog            # public/catalog from ../tiffin-apps
npm run dev:site           # the site and the docs, http://localhost:4321
npm run dev                # the manager, http://localhost:5173; ?relay uses the dev relay instead of WebHID
npm run docs:gen           # the generated reference pages, from ../tiffin and ../tiffin-sdk
npm test                   # protocol and core against ../tiffin's fake Dabao and ../tiffin-apps packages
npm run e2e                # every page in Chromium against the fake Dabao, desktop and phone
TIFFIN_LIVE=1 npx vitest run tests/live.test.ts   # read only, a real Dabao through ../tiffin/tools/board
npm run check && npm run build   # dist/: Astro builds the site and docs, Vite the manager into dist/manage
```

To preview the site and manager together, run `npm run build` and then `npm run preview`.
Open the printed URL for the landing page, `/apps/` for the catalog and `/manage/` for the manager.
If Astro reports an existing preview server, open its URL after the build.

The dev relay (`scripts/relay.ts`, dev server only) hands frames to the CLI's fake Dabao
(`TIFFIN_RELAY=fake`, with fake age and Authenticator apps) or to a Dabao on the board bridge
(`TIFFIN_RELAY=board`). The built site has no relay; it talks WebHID only.

## Docs

The docs in `docs/` are the one place Tiffin is documented. Every change to a feature, command,
manifest field or manager screen, in any Tiffin repository, updates the matching page in the same
piece of work. `docs/reference/cli.mdx` and `cargo-tiffin.mdx` are generated (`npm run docs:gen`); CI
fails if they are out of date. Layout and style: [Write the docs](https://tiffin.akuti.xyz/docs/contribute/docs/).

## Writing UI text

Write it like a phone's settings app, not like documentation.

- **Short.** A label is a few words; a hint is one short sentence, or nothing.
- **What to do, not how it works.** Leave protocols, key derivation and storage details to the docs.
- **One idea per sentence.** No semicolons, colon-joined clauses, brackets or dashes; split into sentences.
- **Buttons are verbs** ("Start", "Edit relays"); headings are nouns ("Public key", "Activity").
- **Name the button:** "Touch PB1", "Hold PB1 for 2 seconds".
- The TUI and CLI use the same words for the same things.

## License

Apache-2.0, as Tiffin.

## Dabao model

[`src/assets/dabao.glb`](src/assets/dabao.glb) is a stylized 3D illustration of the Dabao.
The layout follows Crossbar’s [front](https://crossbar-inc.com/cdn/shop/files/dabao-front.webp)
and [back](https://crossbar-inc.com/cdn/shop/files/dabao-back.webp) reference views.
The copper, solder lands, front silkscreen and component positions come from the
[Dabao production files](https://github.com/baochip/dabao/tree/f1957a9f21be79f1a6c26d6807d0411eed38d357/production)
([CERN-OHL-W-2.0](scripts/dabao/CERN-OHL-W-2.0.txt)). The teal finish, package shapes
and Devcon edition lettering on the reverse are illustrative.

To regenerate, check out that hardware revision at `../dabao`. The generator reads
`production/dabao_v3c.zip` and `production/positions.csv` from that checkout.

Edit the geometry and silkscreen in `scripts/dabao/`. With Playwright Chromium installed,
run `npm run model` to rebuild the GLB and the three WebP renders from it. Commit the
generated assets alongside the source. Normal builds use the checked-in assets.

The landing page loads the interactive model on demand. The manager, touch guide and
browsers without WebGL use the stills. The overhead view places the USB-C connector on
the left with PB1 above PC1. Keep both pin overlays aligned if the layout changes.
