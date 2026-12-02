// SPDX-License-Identifier: Apache-2.0
// The app indexes this browser follows, loaded once per visit.

import { catalogApps, loadIndex, type CatalogApp, type LoadedIndex } from "./tiffin/catalog";
import type { AppView } from "./tiffin/core";
import { indexUrls } from "./tiffin/prefs";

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
