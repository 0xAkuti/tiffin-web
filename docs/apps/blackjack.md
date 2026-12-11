---
title: Blackjack
description: Play blackjack against the Dabao, which commits to a shuffled deck before the first card.
sidebar:
  order: 10
---

The Blackjack app (`blackjack`) deals from a deck it shuffles and locks in before the first card. When
the hand ends, it reveals the deck, and the page checks every card against what the Dabao committed to.
Your chips are kept on the Dabao.

## Install and play

```sh
tiffin install blackjack
tiffin blackjack chips       # your chips and how many hands were dealt
```

Play in the manager: open **Apps**, then **Blackjack**. While a hand is played, the page shows **Deck
locked in**. After it, the page shows **Fair deck**, and **Show deck** lists the deck with the dealt
cards marked. If a check fails, the page says which one, and not to trust the hand.

## Why the dealer can't cheat

Before the first card, the Dabao:

1. shuffles one deck with its true random number generator;
2. commits to it with a hash of a random salt and the deck;
3. signs the hand number, a random seed the page picked for this hand, and the commitment.

Cards come off the deck in order. When the hand ends, the Dabao reveals the salt and the deck, and the
page checks that:

- the signature is the app's, for this hand and seed;
- the salt and deck match the commitment;
- the deck has each of the 52 cards once;
- every card shown was the next card of that deck.

So the Dabao can't change the next card after seeing what you do. The page never sees the hole card or
the next card while the hand is played.

## What this doesn't prove

That the shuffle was random. The Dabao sees the page's seed before it shuffles, so a dishonest app
could pick a deck it likes. It couldn't change the deck afterwards.
