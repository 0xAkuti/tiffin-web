// SPDX-License-Identifier: Apache-2.0
// The manager's, under /manage/: offline after the first visit. Hashed build files are kept; pages
// and the app catalog are fetched fresh first (a new release arrives at once) and kept for when
// there's no network.
const CACHE = "tiffin-manage-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

async function fresh(req) {
  const c = await caches.open(CACHE);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    throw e;
  }
}

async function kept(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // firmware is large and only wanted online: straight from the network, never kept
  if (url.pathname.includes("/firmware/")) return;
  e.respondWith(url.pathname.includes("/assets/") ? kept(req) : fresh(req));
});
