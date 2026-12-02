// SPDX-License-Identifier: Apache-2.0
// Short messages after something finished.

export interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error" | "info";
}

let next = 1;

class Toasts {
  list = $state<Toast[]>([]);

  show(text: string, kind: Toast["kind"] = "ok", ms = kind === "error" ? 7000 : 3500) {
    const id = next++;
    // three at most: the newest
    this.list = [...this.list, { id, text, kind }].slice(-3);
    setTimeout(() => this.dismiss(id), ms);
  }

  dismiss(id: number) {
    this.list = this.list.filter((t) => t.id !== id);
  }
}

export const toasts = new Toasts();
