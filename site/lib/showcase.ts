// SPDX-License-Identifier: Apache-2.0
// What the site says about each of Tiffin's apps, beyond what its package declares: a tagline,
// a few points, what it works with, and its guide in the docs. Keyed by the app's name in the
// index; the order here is the order on the site.

export interface Showcase {
  tagline: string;
  points: { icon: string; title: string; text: string }[];
  /** programs and standards it works with, as people know them */
  worksWith?: string[];
  /** its guide, under /docs/ */
  guide?: string;
  group: "keys" | "crypto" | "fair" | "more";
}


export const SHOWCASE: Record<string, Showcase> = {
  fido: {
    tagline: "A FIDO2 security key with passkeys. Sign in to websites, log in over SSH and unlock disks.",
    group: "keys",
    guide: "apps/security-key/",
    worksWith: ["Chrome", "Edge", "Firefox", "Safari", "OpenSSH", "systemd-cryptenroll", "Bitwarden"],
    points: [
      { icon: "fingerprint", title: "Passkeys and second factor", text: "Works with any site that takes a security key. Set a PIN, and passkeys sign you in without a password." },
      { icon: "terminal", title: "SSH and signed commits", text: "OpenSSH uses it as an ecdsa-sk key. No extra software on the computer." },
      { icon: "disk", title: "Unlock disks and vaults", text: "The hmac-secret extension gives LUKS, systemd-homed and Bitwarden a key only your Dabao makes." },
    ],
  },
  ssh: {
    tagline: "An SSH key that never leaves the Dabao, including a post-quantum one for OpenSSH 10.6.",
    group: "keys",
    guide: "apps/ssh-key/",
    worksWith: ["OpenSSH", "git"],
    points: [
      { icon: "key", title: "ssh-ed25519 everywhere", text: "A plain key for servers and services that don't take security keys." },
      { icon: "shield", title: "Post-quantum logins", text: "ssh-mldsa44-ed25519 holds as long as either ML-DSA-44 or Ed25519 does." },
      { icon: "unlock", title: "One hold for a rebase", text: "Hold the touch pad for 2 seconds and the next 5 minutes of signatures need no touch." },
    ],
  },
  totp: {
    tagline: "Two-factor codes from the Dabao. Accounts stay on the device and every code needs a touch.",
    group: "keys",
    guide: "apps/authenticator/",
    worksWith: ["Any site with an authenticator app option", "Google Authenticator export"],
    points: [
      { icon: "qr", title: "Scan to add", text: "Scan a site's QR code or a Google Authenticator export in the browser." },
      { icon: "pointer", title: "A touch for codes", text: "A program on the computer can't collect codes behind your back." },
      { icon: "clock", title: "A clock it checks", text: "The Dabao refuses requests for codes far in the future." },
    ],
  },
  passwords: {
    tagline: "Logins kept on the Dabao, with passwords made by its true random number generator.",
    group: "keys",
    guide: "apps/passwords/",
    points: [
      { icon: "sparkle", title: "Made on the device", text: "New passwords come from the chip's random number generator, not the computer." },
      { icon: "eye", title: "Shown after a touch", text: "Names and usernames are listed freely. A password needs a touch." },
      { icon: "copy", title: "Copy in one step", text: "Copy a password from the web app, or pipe it from the command line." },
    ],
  },
  age: {
    tagline: "Decrypt age files with a key that never leaves the Dabao. Post-quantum recipients too.",
    group: "keys",
    guide: "apps/age/",
    worksWith: ["age 1.1 or later", "rage"],
    points: [
      { icon: "file", title: "Plain age", text: "Anyone encrypts to your recipient with age itself. Decrypting needs your Dabao." },
      { icon: "shield", title: "Post-quantum", text: "age1pq1 recipients use ML-KEM-768 with X25519, as in age 1.3." },
      { icon: "link", title: "Share a link", text: "Send someone a link that encrypts files for your Dabao in any browser." },
    ],
  },
  eth: {
    tagline: "The Ethereum accounts of your recovery phrase. Wallets use the Dabao as a Ledger.",
    group: "crypto",
    guide: "apps/ethereum/",
    worksWith: ["MetaMask", "Rabby", "Frame", "Foundry cast"],
    points: [
      { icon: "wallet", title: "Works as a Ledger", text: "Wallets that support a Ledger see the Dabao as one. Nothing new to install." },
      { icon: "words", title: "Your phrase's accounts", text: "The same addresses as any wallet that uses your recovery phrase." },
      { icon: "pointer", title: "A touch per signature", text: "Every transaction and message waits for PB1. PC1 refuses." },
    ],
  },
  leanpq: {
    tagline: "A post-quantum Ethereum smart account. The Dabao signs with leanSPHINCS, as ethereum/lean-sphincs specifies it.",
    group: "crypto",
    guide: "apps/pq-account/",
    worksWith: ["ERC-4337 smart accounts", "WalletConnect", "MetaMask", "Rabby", "Sepolia"],
    points: [
      { icon: "shield", title: "Hash-based signatures", text: "Nothing but Keccak and SHAKE, so a quantum computer has nothing to break." },
      { icon: "board", title: "Signed in about 2 seconds", text: "The SHA-3 engine, the BIO cores and the CPU hash together. The Dabao counts every signature." },
      { icon: "globe", title: "Send from the browser", text: "Check the balance, send tokens and call contracts from the web app." },
    ],
  },
  ethpq: {
    tagline: "A post-quantum key for an Ethereum smart account, signing with leanSPHINCS on the Dabao.",
    group: "crypto",
    guide: "apps/ethereum-pq/",
    worksWith: ["ERC-4337 smart accounts", "MetaMask", "Rabby", "Sepolia"],
    points: [
      { icon: "shield", title: "Hash-based signatures", text: "leanSPHINCS uses nothing but Keccak-256, so a quantum computer has nothing to break." },
      { icon: "board", title: "The whole chip at work", text: "The SHA-3 engine, three BIO cores and the CPU sign together, in about 2 seconds." },
      { icon: "globe", title: "Send from the browser", text: "Check the balance, send tokens and call contracts from the web app." },
    ],
  },
  nostr: {
    tagline: "Your Nostr key on the Dabao. Nostr apps log in through a remote signer and ask for a touch.",
    group: "crypto",
    guide: "apps/nostr/",
    worksWith: ["NIP-46 remote signing", "NIP-06 keys", "NIP-44 encryption"],
    points: [
      { icon: "broadcast", title: "Remote signer", text: "Run the signer in the web app or the command line, then log in to any app that supports one." },
      { icon: "words", title: "From your recovery phrase", text: "The same key as other Nostr apps make from the phrase." },
      { icon: "unlock", title: "Hold for a burst", text: "Likes and follows add up. A 2-second hold approves the next 5 minutes." },
    ],
  },
  dice: {
    tagline: "Dice from the Dabao's random number generator, each roll signed so nobody can fake one.",
    group: "fair",
    guide: "apps/dice/",
    points: [
      { icon: "dice", title: "Signed rolls", text: "Every roll carries a signature the page checks itself." },
      { icon: "shield", title: "No replays", text: "The page sends a fresh nonce, so an old roll can't be passed off as a new one." },
    ],
  },
  blackjack: {
    tagline: "Blackjack against the Dabao. It locks in the shuffled deck before the first card.",
    group: "fair",
    guide: "apps/blackjack/",
    points: [
      { icon: "spade", title: "A deck it commits to", text: "The Dabao signs a commitment to the deck before dealing, and reveals it after the hand." },
      { icon: "check-circle", title: "Checked card by card", text: "The page checks every card against the commitment." },
    ],
  },
  hello: {
    tagline: "The SDK's example app. Start here to see what a Tiffin app is made of.",
    group: "more",
    guide: "develop/first-app/",
    points: [
      { icon: "wave", title: "Say hello", text: "A command, the app's verified identity and a sealed note, in a few lines of Rust." },
    ],
  },
};
