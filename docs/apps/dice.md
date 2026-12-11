---
title: Dice
description: Roll dice from the Dabao's random number generator, each roll signed so that nobody can fake one.
sidebar:
  order: 9
---

The Dice app (`dice`) rolls dice from the Dabao's true random number generator and signs each roll
with its own P-256 key. The page that shows the roll checks the signature itself, so neither the
computer nor whoever runs the page can make up a result.

## Install and roll

```sh
tiffin install dice
tiffin dice roll 3 6        # 3 dice with 6 sides: 4 + 2 + 6 = 12
tiffin dice key             # the key that signs the rolls
```

In the manager, open **Apps**, then **Dice**. The app's page rolls, checks every signature and says
so. The key's fingerprint is under the (i) next to **Rolls**, to compare between computers.

You can roll 1 to 10 dice, with 2 to 100 sides.

## Why a roll can't be faked

Each signed roll carries a random 16-byte nonce that the page picks. The Dabao signs the session, the
roll number, the dice and the nonce with a key only this app on this Dabao has.

- **The computer can't make up a roll.** It has no key to sign one.
- **It can't replay an old, good roll.** The old roll is signed for another nonce.
- **It can't reroll until it likes the result** without a gap in the roll numbers, which count up from
  1 in each session.

Faces are drawn by rejection sampling, so every face is equally likely.

The page is the app's own `page.html`, which the manager shows in a sandbox. See
[App pages](/docs/develop/app-pages/).
