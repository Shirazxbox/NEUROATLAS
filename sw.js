/* ==========================================================================
   NEUROATLAS — Versioned Service Worker (Offline Chapters + Safe API Bypass)
   ========================================================================== */

const CACHE_NAME = "neuroatlas-static-v3";

const CORE_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/css/layout.css",
  "/css/themes/botanical.css",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/specimen-tractography.webp",
  "/assets/specimen-hippocampus.webp",
  "/assets/specimen-spiny.webp",
  "/assets/specimen-cajal.webp",
  "/js/data/neuroatlas-data.js",
  "/js/data/neuroatlas-i18n-data.js",
  "/js/data/themes-registry.js",
  "/js/data/ui-i18n.js",
  "/js/core/state.js",
  "/js/core/ui.js",
  "/js/modules/chat.js",
  "/js/modules/atlas.js",
  "/js/modules/brain3d.js",
  "/js/modules/research.js",
  "/js/modules/eeglab.js",
  "/js/modules/learn.js",
  "/js/modules/contact.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // Never cache API calls or personal AI chat responses
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(req).catch(() =>
        new Response(
          JSON.stringify({
            status: "offline",
            ai_ready: false,
            error: "You are offline. Reconnect to use live AI and PubMed."
          }),
          {
            status: 503,
            headers: { "Content-Type": "application/json; charset=utf-8" }
          }
        )
      )
    );
    return;
  }

  // Page navigations: network-first -> cached index.html -> offline.html
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
          }
          return res;
        })
        .catch(async () => {
          const cachedIndex = await caches.match("/index.html");
          if (cachedIndex) return cachedIndex;
          return caches.match("/offline.html");
        })
    );
    return;
  }

  // Static educational assets: stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});