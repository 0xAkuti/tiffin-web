// SPDX-License-Identifier: Apache-2.0
// The manager's service worker lived here while the manager was the whole site; it is under
// /manage/ now. This one takes the old one's place, clears its cache and removes itself.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      await caches.delete("tiffin-v1");
      await self.registration.unregister();
      for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url);
    })(),
  ),
);
