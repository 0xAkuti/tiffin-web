// SPDX-License-Identifier: Apache-2.0
// Hash routes, so the site works from any static host:
//   #/              your apps            #/get        get apps
//   #/app/KEY       one app              #/get/NAME   one app in the catalog
//   #/dabao         your Dabao           #/encrypt    encrypt a file for a Dabao (no Dabao needed)

import { tick } from "svelte";

export interface Route {
  name: "apps" | "app" | "get" | "dabao" | "encrypt";
  arg: string;
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, q = ""] = raw.split("?");
  const [head = "", ...rest] = path.split("/");
  const arg = decodeURIComponent(rest.join("/"));
  const query = new URLSearchParams(q);
  switch (head) {
    case "app":
      return { name: "app", arg, query };
    case "get":
      return { name: "get", arg, query };
    case "dabao":
      return { name: "dabao", arg, query };
    case "encrypt":
      return { name: "encrypt", arg, query };
    default:
      return { name: "apps", arg: "", query };
  }
}

class Router {
  route = $state<Route>(parse());

  constructor() {
    addEventListener("hashchange", () => {
      const next = parse();
      const update = async () => {
        this.route = next;
        await tick();
        window.scrollTo({ top: 0 });
      };
      // pages cross-fade where the browser can (View Transitions); a change of query alone doesn't
      const samePage = next.name === this.route.name && next.arg === this.route.arg;
      if (!samePage && "startViewTransition" in document && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        document.startViewTransition(update);
      else void update();
    });
  }
}

export const router = new Router();

export function go(path: string) {
  location.hash = `#/${path.replace(/^\//, "")}`;
}

export const href = (path: string) => `#/${path.replace(/^\//, "")}`;
