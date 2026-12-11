---
title: Build the site
description: Run and build tiffin-web, the site with the landing page, the app pages, the docs and the manager.
sidebar:
  order: 4
---

tiffin-web is two programs served from one site:

| Path | What | Built with |
| --- | --- | --- |
| `/`, `/apps/` | The landing page and a page for each app | Astro, from `site/` |
| `/docs/` | These docs | Starlight, from `docs/` |
| `/manage/` | The manager | Vite and Svelte, from `src/` |
| `/catalog/`, `/firmware/` | Mirrors of the app index and the firmware release | `npm run catalog`, `npm run firmware` |

## Before you begin

- Node.js 24.
- Python 3, for the generated reference pages.
- `tiffin` and `tiffin-sdk` next to `tiffin-web`. See [Repositories](/docs/contribute/).

## Run it

1. Install the dependencies:

   ```sh
   npm ci
   ```

2. Mirror Tiffin's published apps. The app pages and the manager's app list read them:

   ```sh
   npm run catalog -- --index https://raw.githubusercontent.com/0xAkuti/tiffin-apps/main/index.json --github
   ```

   Without arguments, `npm run catalog` uses the packages built in `../tiffin-apps/target/tiffin/`.

3. Start the server you need:

   | Command | Serves |
   | --- | --- |
   | `npm run dev:site` | The landing page, the app pages and the docs, at `http://localhost:4321` |
   | `npm run dev` | The manager, at `http://localhost:5173` |

## Build it

```sh
npm run build      # everything, into dist/
npm run preview    # serves dist/
```

`npm run build` runs `scripts/build.mjs`: Astro builds the site and the docs, then Vite builds the
manager into `dist/manage/` with `BASE=/manage/`.

## Check it

```sh
npm run check      # types
npm test           # unit and protocol tests
npm run e2e        # the manager in Chromium, against the CLI's fake Dabao
```

CI runs all of these, and checks that the generated reference pages are current.

## Deploy

The `pages` workflow publishes `main` to GitHub Pages at tiffin.akuti.xyz, and refreshes the app and
firmware mirrors every six hours.

## Service workers

The manager has its own service worker at `/manage/sw.js`, so it works offline once loaded. The site's root
has a `/sw.js` that only removes the service worker older versions installed at `/`. Change the manager's
cache name in `public/sw.js` when its cached files change shape.
