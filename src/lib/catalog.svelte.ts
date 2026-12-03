// SPDX-License-Identifier: Apache-2.0
// The app indexes this browser follows, loaded once per visit.

import { catalogApps, loadIndex, type CatalogApp, type LoadedIndex } from "./tiffin/catalog";
import type { AppView } from "./tiffin/core";
import { indexUrls, installed } from "./tiffin/prefs";

/** A developer's name: from an app index (it vouches for the key), or as a package gives it. */
export interface DevName {
  name: string;
  /** the index that names the key; null when only the developer's own package says so */
  from: string | null;
  /** where the name links to: only an index gives one */
  url?: string;
}

class Catalog {
  indexes = $state<LoadedIndex[]>([]);
  loading = $state(false);
  loaded = $state(false);

  apps = $derived(catalogApps(this.indexes).apps);
  conflicts = $derived(catalogApps(this.indexes).conflicts);

  async load(force = false) {
    if ((this.loaded && !force) || this.loading) return;
    this.loading = true;
    try {
      this.indexes = await Promise.all(indexUrls().map(loadIndex));
      this.loaded = true;
    } finally {
      this.loading = false;
    }
  }

  /** The name of the developer with this key (hex, or its first 8 bytes as the app table gives). */
  developer(key: string, pkgName = ""): DevName | null {
    if (!key) return null;
    const hit = this.apps.find((a) => a.developer_name && a.developer.startsWith(key));
    if (hit?.developer_name) return { name: hit.developer_name, from: hit.indexName, url: hit.developer_url };
    const said = pkgName || Object.values(installed()).find((r) => r.developer.startsWith(key) && r.host?.developer)?.host.developer;
    return said ? { name: said, from: null } : null;
  }

  /** An installed app's website: from the index that lists it with the same developer, else
   * what was recorded at install. `devKey`: the developer key, or its start. */
  website(appId: string, devKey: string): string | null {
    const c = this.apps.find((x) => x.app_id === appId && devKey && x.developer.startsWith(devKey));
    return c?.homepage ?? installed()[appId]?.website ?? null;
  }

  byName(name: string): CatalogApp | undefined {
    return this.apps.find((a) => a.name === name || a.app_id === name);
  }

  /** A newer release of an installed app, from the developer it came from. */
  updateFor(a: AppView): CatalogApp | undefined {
    if (a.place === "firmware") return undefined;
    const c = this.apps.find((x) => x.app_id === a.appId);
    if (!c || !c.app_version || c.app_version <= a.appVersion) return undefined;
    // the app table gives the developer key's first 8 bytes
    if (a.devKey && !c.developer.startsWith(a.devKey)) return undefined;
    return c;
  }
}

export const catalog = new Catalog();
