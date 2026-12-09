// SPDX-License-Identifier: Apache-2.0
// When something waits for the person while they look elsewhere (another tab, another window): a
// system notification, and a count in the tab's title. The Dabao waiting for a touch counts, and so
// do requests from apps that wait to be approved on a page.

const supported = typeof Notification !== "undefined";

class Attention {
  permission = $state<NotificationPermission | "unsupported">(supported ? Notification.permission : "unsupported");
  private shown = new Map<string, Notification>();

  /** Asks to show notifications, from a click; once is enough. */
  async allow(): Promise<void> {
    if (!supported || Notification.permission !== "default") return;
    try {
      this.permission = await Notification.requestPermission();
    } catch {
      /* an old browser: no notifications */
    }
  }

  /** A notification, unless the page is in front; clicking it brings the page back, at `to` (a #/ route). */
  notify(tag: string, title: string, body: string, to?: string): void {
    if (!supported || Notification.permission !== "granted") return;
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    try {
      const n = new Notification(title, { body, tag, icon: `${import.meta.env.BASE_URL}icon-192.png` });
      n.onclick = () => {
        window.focus();
        if (to) location.hash = to;
        n.close();
      };
      this.shown.get(tag)?.close();
      this.shown.set(tag, n);
    } catch {
      /* Android Chrome shows them only from a service worker */
    }
  }

  /** Takes a notification away once it is answered. */
  clear(tag: string): void {
    this.shown.get(tag)?.close();
    this.shown.delete(tag);
  }
}

export const attention = new Attention();
