// SPDX-License-Identifier: Apache-2.0
// The page's connection to the Dabao and what it last saw there.

import { Tiffin, type AppView, type Snapshot, type TouchPrompt } from "./tiffin/core";
import { RelayLink } from "./tiffin/relay";
import { DeviceGone, Transport } from "./tiffin/transport";
import { chooseDevice, grantedDevices, HidLink, webHidSupported } from "./tiffin/webhid";

export type Status = "unsupported" | "idle" | "connecting" | "connected" | "lost";

/** Development builds can reach a fake or remote Dabao through the dev server. */
export const RELAY = import.meta.env.DEV;

class Session {
  status = $state<Status>(webHidSupported() || RELAY ? "idle" : "unsupported");
  snapshot = $state<Snapshot | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  /** why the last Connect didn't work: the Dabao couldn't be opened, or none was picked */
  problem = $state<"open" | "notpicked" | null>(null);
  touch = $state<TouchPrompt | null>(null);
  /** just after connecting, while installed apps are still starting */
  starting = $state(false);
  /** apps this page stopped (until restart): not "starting" */
  stoppedHere = new Set<string>();
  label = $state("");
  /** changes in progress (an install): no refresh nobody asked for until they end, since the
   * Dabao may show an app half-replaced */
  private busy = 0;

  private transport: Transport | null = null;
  private device: HIDDevice | null = null;
  private waiters: ((ok: boolean) => void)[] = [];
  private connectedAt = 0;
  private soon: ReturnType<typeof setTimeout> | undefined;
  readonly tiffin: Tiffin;

  constructor() {
    this.tiffin = new Tiffin(
      () => {
        if (!this.transport) throw new DeviceGone("No Dabao connected");
        return this.transport;
      },
      () => this.waitForDevice(10_000),
    );
    this.tiffin.onTouch = (p) => (this.touch = p);
    // keep what the page shows current: every 20 s while it's visible, and on coming back to it
    setInterval(() => this.quietRefresh(), 20_000);
    document.addEventListener("visibilitychange", () => this.quietRefresh());
    if (webHidSupported()) {
      navigator.hid.addEventListener("disconnect", (e) => {
        if (e.device === this.device) this.lost();
      });
      navigator.hid.addEventListener("connect", (e) => {
        if (this.status === "lost" || this.status === "idle") void this.open(e.device, true);
      });
    }
  }

  get connected(): boolean {
    return this.status === "connected";
  }

  /** Reconnects to a Dabao this site was allowed before, without asking. */
  async resume(): Promise<void> {
    if (!webHidSupported() || this.status !== "idle") return;
    const [d] = await grantedDevices();
    if (d) await this.open(d, true);
  }

  /** Asks the browser for a Dabao (its device picker). */
  async connect(): Promise<void> {
    this.error = null;
    this.problem = null;
    let d: HIDDevice | null;
    try {
      d = await chooseDevice();
    } catch (e) {
      this.error = (e as Error).message;
      return;
    }
    if (d) await this.open(d, false);
    else this.problem = "notpicked";
  }

  /** Development: the dev server's relay to a fake or remote Dabao. */
  async connectRelay(): Promise<void> {
    await this.close();
    this.transport = new Transport(new RelayLink());
    this.connectedAt = Date.now();
    this.status = "connected";
    await this.refresh();
    this.label = this.transport?.label ?? "";
  }

  private async open(d: HIDDevice, quiet: boolean): Promise<void> {
    if (this.status === "connecting") return;
    const was = this.status;
    this.status = "connecting";
    try {
      await this.close();
      const link = await HidLink.open(d);
      this.device = d;
      this.transport = new Transport(link);
      this.label = link.label;
      this.connectedAt = Date.now();
      this.stoppedHere.clear();
      this.status = "connected";
      this.error = null;
      this.problem = null;
      for (const w of this.waiters.splice(0)) w(true);
      await this.refresh();
    } catch (e) {
      this.status = was === "lost" ? "lost" : "idle";
      if (!quiet) {
        this.error = (e as Error).message;
        this.problem = "open";
      }
    }
  }

  private lost() {
    if (this.transport?.link instanceof HidLink) this.transport.link.markGone();
    this.transport = null;
    this.status = "lost";
  }

  private waitForDevice(ms: number): Promise<boolean> {
    if (this.connected) return Promise.resolve(true);
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      setTimeout(() => {
        const i = this.waiters.indexOf(resolve);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          resolve(false);
        }
      }, ms);
    });
  }

  async close(): Promise<void> {
    clearTimeout(this.soon);
    this.starting = false;
    const t = this.transport;
    this.transport = null;
    await t?.close().catch(() => undefined);
  }

  async disconnect(): Promise<void> {
    await this.close();
    const d = this.device;
    this.device = null;
    this.snapshot = null;
    this.status = webHidSupported() || RELAY ? "idle" : "unsupported";
    // forget the permission too, so the next visit asks again
    await d?.forget?.().catch(() => undefined);
  }

  /** Reads what the Dabao runs now. */
  async refresh(): Promise<void> {
    if (!this.transport) return;
    clearTimeout(this.soon);
    this.loading = true;
    try {
      this.snapshot = await this.tiffin.snapshot();
      this.error = null;
    } catch (e) {
      this.error = message(e);
      if (e instanceof DeviceGone) this.lost();
    } finally {
      this.loading = false;
    }
    // after a boot, installed apps start one after another: look again soon until they run
    const waiting = this.snapshot?.apps.some(
      (a) => (a.state === "idle" && !this.stoppedHere.has(a.key)) || (a.state === "stopped" && a.status.includes("restarting")),
    );
    this.starting = !!waiting && this.connected && Date.now() - this.connectedAt < 45_000;
    if (this.starting || (waiting && this.connected)) this.soon = setTimeout(() => this.quietRefresh(), this.starting ? 1500 : 10_000);
  }

  /** Runs `f` with no quiet refresh in between. */
  async during<T>(f: () => Promise<T>): Promise<T> {
    this.busy++;
    try {
      return await f();
    } finally {
      this.busy--;
    }
  }

  /** An installed app that hasn't started yet, just after connecting. */
  isStarting(a: AppView): boolean {
    return this.starting && a.state === "idle" && !this.stoppedHere.has(a.key);
  }

  /** A refresh nobody asked for: only when it can't get in the way. */
  private quietRefresh() {
    if (this.connected && !this.loading && !this.busy && !this.touch && document.visibilityState === "visible") void this.refresh();
  }
}

export function message(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.slice(0, 1).toUpperCase() + m.slice(1);
}

export const session = new Session();
