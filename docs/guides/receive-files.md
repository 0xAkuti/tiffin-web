---
title: Receive encrypted files
description: Let anyone encrypt files that only your Dabao can decrypt, with age or a link that works in any browser.
sidebar:
  order: 5
---

With the [age keys](/docs/apps/age/) app, anyone can send you files that only your Dabao can decrypt.
The sender needs nothing from Tiffin.

## Before you begin

- Install the age app: `tiffin install age`.

## Give the sender a link

1. In the [manager](/manage/), open **Apps**, then **age keys**.
2. Copy the **Share link** and send it.

The sender opens the link in any browser, including Firefox, Safari and phones, picks a file or types
a message, and gets an `.age` file back. The encryption happens in their browser, with no upload.

## Or give the sender your recipient

Copy your recipient from the age page, or print it:

```sh
age-plugin-tiffin --identity > dabao.txt     # the recipients are printed on stderr
```

The sender encrypts with age:

```sh
age -r age1pq1... -o report.pdf.age report.pdf
```

Prefer the post-quantum `age1pq1…` recipient when the sender has age 1.3 or later.

## Decrypt

Open the file in the manager's age page, or run:

```sh
age -d -i dabao.txt report.pdf.age > report.pdf     # tap PB1
```
