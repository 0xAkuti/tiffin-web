// SPDX-License-Identifier: Apache-2.0
// The Nostr remote signer (NIP-46), app-wide: it keeps answering Nostr apps while the person
// uses other pages, for as long as this tab is open. Its channel key and the apps that connected
// stay in this browser (localStorage); the Nostr key stays on the Dabao.

import { session } from "./session.svelte";
import type { AppView } from "./tiffin/core";
import { bunkerUri, newSignerState, NOSTR_APP_ID, NostrDevice, Signer, type Activity, type SignerState } from "./tiffin/nostr";
import { isTiffinApp } from "./tiffin/official";

const STORE = "tiffin.nostr.signer";

function load(): (SignerState & { on?: boolean }) | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null");
    return s && typeof s.key === "string" && Array.isArray(s.relays) ? s : null;
  } catch {
    return null;
  }
}

function save(s: SignerState, on: boolean): void {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...s, on }));
  } catch {
    /* no storage: the address changes with every visit */
  }
}

class NostrSigner {
  running = $state(false);
  /** relay -> connected */
  relays = $state<Record<string, boolean>>({});
  activity = $state<Activity[]>([]);
  clients = $state<SignerState["clients"]>({});
  uri = $state("");
  pubkey = $state("");
  error = $state("");

  private state: SignerState;
  private signer: Signer | null = null;
  private device: NostrDevice | null = null;
  private deviceFor = "";
  private wasOn: boolean;

  constructor() {
    const s = typeof localStorage !== "undefined" ? load() : null;
    this.wasOn = !!s?.on;
    this.state = s ?? newSignerState();
    this.sync();
  }

  private sync() {
    this.uri = bunkerUri(this.state);
    this.clients = { ...this.state.clients };
  }

  /** The Nostr app on the Dabao, if it runs. */
  app(): AppView | null {
    return session.snapshot?.apps.find((a) => isTiffinApp(a, NOSTR_APP_ID) && a.state === "running") ?? null;
  }

  /** The app's key (no touch), once per app instance. */
  async open(): Promise<NostrDevice | null> {
    const a = this.app();
    if (!a || !session.connected) return null;
    const target = `${a.appId}@${a.key}`;
    if (this.device && this.deviceFor === target) return this.device;
    this.device = await NostrDevice.open(() => session.tiffin.t, target);
    this.deviceFor = target;
    this.pubkey = this.device.pubkey;
    return this.device;
  }

  start(): void {
    if (this.running) return;
    this.error = "";
    this.signer = new Signer(this.state, {
      device: () => this.device,
      touch: (what) => {
        // no prompt while the app is unlocked (a hold opened its window)
        if (what && this.device && this.device.unlockedUntil > Date.now()) return;
        session.touch = what ? { what, hold: false } : null;
      },
      save: (s) => {
        save(s, this.running);
        this.sync();
      },
      activity: (a) => (this.activity = [a, ...this.activity].slice(0, 30)),
      relayStatus: (url, up) => (this.relays = { ...this.relays, [url]: up }),
    });
    this.relays = Object.fromEntries(this.state.relays.map((r) => [r, false]));
    this.running = true;
    save(this.state, true);
    this.signer.start();
  }

  stop(): void {
    this.signer?.stop();
    this.signer = null;
    this.running = false;
    this.relays = {};
    save(this.state, false);
  }

  /** Starts again if it ran when the page was last open (once the Nostr app is there). */
  async resume(): Promise<void> {
    if (!this.wasOn || this.running || !this.app()) return;
    this.wasOn = false;
    try {
      if (await this.open()) this.start();
    } catch {
      /* the page shows it */
    }
  }

  connect(uri: string): void {
    if (!this.signer) this.start();
    this.signer!.connectTo(uri);
    this.relays = { ...Object.fromEntries(this.state.relays.map((r) => [r, this.relays[r] ?? false])) };
    this.sync();
  }

  forget(client: string): void {
    if (this.signer) this.signer.forget(client);
    else {
      delete this.state.clients[client];
      save(this.state, false);
    }
    this.sync();
  }

  /** A new channel key: every app has to connect again. */
  renew(): void {
    const on = this.running;
    this.stop();
    this.state = newSignerState(this.state.relays);
    save(this.state, false);
    this.sync();
    if (on) this.start();
  }

  setRelays(relays: string[]): void {
    const on = this.running;
    this.stop();
    this.state.relays = relays;
    save(this.state, false);
    this.sync();
    if (on) this.start();
  }

  get relayList(): string[] {
    return this.state.relays;
  }
}

export const nostrSigner = new NostrSigner();
