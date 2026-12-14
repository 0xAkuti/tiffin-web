---
title: App pages
description: Ship one HTML page with your app, which the manager shows in a sandbox that reaches only your app.
sidebar:
  order: 11
---

An app can bring its own page for the manager: one HTML file, `page.html`, in its package. The manager
shows it in a sandboxed frame under your app's name, and the page reaches the Dabao only through a
small API that sends requests to **your app**. Tiffin's Dice, Blackjack and Passwords pages use nothing
else.

A page fills the gap between declared commands, which run no code of yours but can't check a signature
or draw a card, and a program of your own.

## Add a page

```toml title="Cargo.toml"
[package.metadata.tiffin]
page = "page.html"
page-url = "https://raw.githubusercontent.com/you/notes/{ref}/page.html"
```

`cargo tiffin build` puts the file in the package and names it in `host.json` by its SHA-512 and size.
Your signature covers `host.json`, so the page is yours through its hash. The file is UTF-8 HTML of at
most 512 KiB.

## Write the page

```html title="page.html"
<button class="btn primary" id="hello">Say hello</button>
<p id="out" class="muted"></p>
<script>
  document.getElementById("hello").onclick = async () => {
    const answer = await tiffin.request(Uint8Array.of(1));      // what your app's handler gets
    document.getElementById("out").textContent = new TextDecoder().decode(answer);
  };
</script>
```

The manager adds a content policy, Tiffin's styles and `window.tiffin` before anything of yours:

| API | What it does |
| --- | --- |
| `tiffin.app` | `{ id, identity, title, version, unlocked }`; `unlocked` is the seconds left in a touch window |
| `await tiffin.request(bytes)` | Sends a `Uint8Array` to your app and returns its answer |
| `await tiffin.request(bytes, { touch: "Show GitHub" })` | The same, while the manager shows "Touch PB1" and your line |
| `await tiffin.copy(text)` | Copies to the clipboard, and the manager says "Copied" |
| `await tiffin.save(name, text)` | Saves text as a file, such as a public key: a plain name ending in `.asc`, `.pem`, `.pub` or `.txt`, up to 64 KiB. Older managers don't have it: check `tiffin.save` first |
| `await tiffin.form(spec, onsubmit)` | Asks for a PIN, a name or other short text in the manager's own dialog, headed with your app's icon and name. See [Forms](#forms). Older managers don't have it: check `tiffin.form` first |
| `tiffin.onapp((app) => ...)` | Called when the app's state changes, such as a touch window opening |

- Requests go to your app by app ID and identity; the manager names the target, never the page. Up to
  2048 bytes, 8 at once.
- Errors reject with an `Error` whose message reads like the rest of the manager.
- The frame grows with the page; the page has no scroll bar of its own.
- `crypto.subtle` is available, with P-256, Ed25519 and SHA-2. Dice and Blackjack check the Dabao's
  signatures with it.

### Forms

A page's frame grows with the page, so a dialog drawn by the page itself could open out of sight.
`tiffin.form` asks the manager for one instead: centred on a computer, a sheet from the bottom on a
phone, the same as the manager's own.

```js
await tiffin.form(
  {
    title: "Change PIN",
    fields: [
      { name: "old", label: "Current PIN", type: "password" },
      { name: "new", label: "New PIN", type: "password", min: 6, half: true },
      { name: "again", label: "New PIN again", type: "password", half: true },
    ],
    submit: "Change",
  },
  async (v) => {
    if (v.new !== v.again) throw new Error("The new PINs don't match");
    await changePin(v.old, v.new); // a wrong PIN throws: its message shows in the dialog
  },
);
```

- A form has a `title`, up to 8 `fields`, a `submit` label, and optionally a `warn`ing above the
  fields, a `note` below them, and `danger: true` for a red button.
- A field has a `name` (lowercase letters, digits and `_`), a `label`, a `type` (`text`, `email` or
  `password`), and optionally a `value`, `placeholder`, `min` and `max` length, `optional: true`,
  `numeric: true` for a phone's number pad, and `half: true` to sit beside the next half field.
- All of it is plain text. The manager checks the lengths and that each required field is filled in
  before your handler runs. Text and email fields are trimmed; passwords aren't.
- The dialog stays open while `onsubmit` runs, with any touch prompt on top. An error it throws shows in
  the dialog, so the person can correct a PIN and try again. When it returns, the dialog closes.
- `onsubmit` may return what to show next instead: `{ title, text, code, copy }`, with up to 4 `code`
  lines the person can copy and one `copy: { label, text }` button, such as a public key.
- `tiffin.form` resolves with the submitted values, or `null` if the person closed the dialog. One
  form at a time. Right after a form is cancelled, another resolves `null` at once, so a page can't keep
  one open.
- While your handler waits for the Dabao, the dialog can't be closed.

### Styles

Tiffin's classes work as in the manager, in light and dark: `btn` (with `primary`, `brand`, `danger`,
`sm`, `lg`, `icon`), `card`, `group` with `row`s (`row-ico`, `row-text`, `sub`, `row-end`),
`group-title`, `badge`, `callout`, `field`, `seg`, `muted`, `faint`, `small`, and the colour variables
such as `--brand`, `--ok`, `--danger` and `--surface`.

For the shared app controls, opt into version 1 in the head of your HTML page.
The manager adds the versioned styles after the base styles and before your own CSS.

```html
<meta name="tiffin-ui" content="1">
```

| Pattern | Markup |
| --- | --- |
| Search and primary action | `.tf-toolbar` with an `input[type=search]` and `.btn.primary` |
| Grouped list | `.group.tf-list` containing `.row` elements with `.row-text` and `.row-end` |
| Copyable value | `.tf-value` containing `code` and a button calling `tiffin.copy` |
| Inline confirmation | `.tf-actions` containing Cancel followed by the primary or destructive action |
| Secondary information | `details.tf-disclosure` with a descriptive `summary` |
| Empty or loading state | `.tf-empty` with a heading and action, or `progress.tf-progress` with an accessible label |
| Feedback | `.tf-note` for context, `.badge` for status and `.callout` for errors |

The toolbar, actions and list use larger button targets on narrow screens and touch devices.
These classes style ordinary HTML. Your page still handles interaction, focus and announcements.
Pages with no version or an unknown version get the base styles. Keep the markup usable
with those styles alone for older managers. Incompatible changes will use a new version.
Check the layout at 320px and with long labels. Content wider than the frame can be clipped.

Open dialogs in place in the page: a modal in a frame sized to its content has no room.

## What a page can't do

The frame is `sandbox="allow-scripts"`, with an opaque origin and this content policy:

```text
default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;
media-src data: blob:; font-src <the site>; form-action 'none'; base-uri 'none'
```

- **No network.** Put scripts, styles and images (as `data:` URLs) in the one file.
- **Nothing of the manager's**: its pages, storage, pairing key, WebHID or other apps. The page has no
  storage of its own; keep data on the Dabao.
- **No popups, form submissions or navigation.** A page that navigates its frame is no longer the signed
  page, and the manager closes it. Ask for input with `tiffin.form`, or in the page.
- **No installs, pairing or touch windows.** Those stay in the manager's own screens.

The sandbox doesn't hide what people type into the page or what your app answers. Browsers have ways out
that a content policy doesn't close, such as WebRTC, so users trust your page as they trust your app.
The manager's header above the frame always shows your app's name and icon, and the touch prompt is
the manager's. A form's dialog is the manager's, but its title and fields are yours, and it says so
with your app's icon and name.

## How browsers find the page

The Dabao keeps your app's `host.json`, not the page. A browser looks for a page with that hash in this
order:

1. its own copy, from an install or a `.tfn` opened there;
2. `page-url`: an `https://` link on a site that allows downloads from other sites, such as
   raw.githubusercontent.com or GitHub Pages, or `ipfs://CID`, through public gateways;
3. an app index that lists your package;
4. otherwise, the manager asks for the `.tfn`.

The hash decides, so a link is only transport. Use one that never changes: a release tag (`{ref}`,
filled from `cargo tiffin build --ref REF`, else `--tag`), `{version}`, or an IPFS CID. Without a ref or
tag, the package has no link.

## What's next

- Read Dice's [page.html](https://github.com/0xAkuti/tiffin-apps/blob/main/apps/dice/page.html), a short
  and complete example.
