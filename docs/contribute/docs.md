---
title: Write the docs
description: Where the docs live, how they are organized, the style they follow, and how to keep them current.
sidebar:
  order: 5
---

These docs are the one place Tiffin is documented. They live in `docs/` in tiffin-web, as Markdown and
MDX, and build with [Starlight](https://starlight.astro.build/).

## Keep them current

A change isn't done until the docs say what it does. In the same pull request as the change:

- A new or changed command: run `npm run docs:gen` (below) and update the pages that use it.
- A new or changed manifest field, permission or call: update [Reference](/docs/reference/cli/) and the
  [Build apps](/docs/develop/overview/) page that explains it.
- A changed manager screen or label: update the steps that name it, in the Browser tab of each task.
- A new app: add its page under `docs/apps/`, and its entry in `site/lib/showcase.ts`.

## Layout

| Folder | For | Kind of page |
| --- | --- | --- |
| `get-started/` | New users | What Tiffin is, requirements, quickstarts |
| `use/` | Users | One task per page: install, set up, pair, back up |
| `apps/` | Users | One page per app |
| `guides/` | Users | Using the Dabao with other programs |
| `develop/` | App developers | A tutorial, then one topic per page |
| `concepts/` | Everyone | How Tiffin works and why |
| `reference/` | Developers | Exact formats and commands, nothing else |
| `contribute/` | Contributors | Building and releasing Tiffin itself |

The sidebar follows the folders. Order pages with `sidebar.order` in the front matter.

## Generated pages

`reference/cli.mdx` and `reference/cargo-tiffin.mdx` are generated from the `tiffin` CLI's argument
parser and `cargo-tiffin`'s usage text. Don't edit them by hand:

```sh
npm run docs:gen
```

The script reads `../tiffin` and `../tiffin-sdk`, or `TIFFIN_REPO` and `TIFFIN_SDK_REPO`. CI fails when the
committed pages differ from what it generates.

## Style

The docs follow the [Google developer documentation style guide](https://developers.google.com/style).
In short:

- Write to the reader as "you", in the present tense and the active voice.
- Headings in sentence case. Task titles start with a verb: "Pair a computer".
- One task per page. Start with **Before you begin** if something is needed first, number the steps, and
  end with **What's next**.
- Name UI elements in bold, exactly as the manager shows them.
- Show both ways when a task can be done in the browser or on the command line, in tabs with
  `syncKey="client"`, so the reader's choice carries from page to page.
- Code blocks have a language. Commands don't have a prompt.
- Use asides for what the reader mustn't miss: `:::caution` for loss of data or keys, `:::note` for the rest.
- Link to the page that explains a term the first time you use it, not every time.
- Say what is, not what was: no history, dates or plans. Those belong in the changelog.

## Preview

```sh
npm run dev:site
```

Then open `http://localhost:4321/docs/`. Search works only in a full build (`npm run build` and
`npm run preview`).
