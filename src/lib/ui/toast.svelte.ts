// SPDX-License-Identifier: Apache-2.0
// Short messages after something finished.

export interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error" | "info";
  /** a link to where it can be acted on */
  action?: { label: string; href: string };
}

let next = 1;

class Toasts {
  list = $state<Toast[]>([]);

  show(text: string, kind: Toast["kind"] = "ok", ms = kind === "error" ? 7000 : 3500, action?: Toast["action"]) {
    const id = next++;
    // three at most: the newest; the same message again shows once, for longer
    this.list = [...this.list.filter((t) => t.text !== text || t.kind !== kind), { id, text, kind, action }].slice(-3);
    setTimeout(() => this.dismiss(id), ms);
  }

  dismiss(id: number) {
    this.list = this.list.filter((t) => t.id !== id);
  }
}

export const toasts = new Toasts();
