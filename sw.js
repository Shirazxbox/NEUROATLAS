/* ==========================================================================
   NEUROATLAS — Versioned Service Worker (Consistent Release Caching,
   Non-Blocking Install, Safe Offline Fallback & Zero API Caching)
   ========================================================================== */

const CACHE_NAME = "neuroatlas-static-v6";

const CORE_SHELL = [
  "/",
  "/index.html",
  "/app.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/css/layout.css",
  "/css/themes/neuroglass.css",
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

const OPTIONAL_MEDIA = [
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/specimen-tractography.webp",
  "/assets/specimen-hippocampus.webp",
  "/assets/specimen-spiny.webp",
  "/assets/specimen-cajal.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        CORE_SHELL.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      );
      await Promise.allSettled(
        OPTIONAL_MEDIA.map((url) =>
          cache.add(url).catch(() => null)
        )
      );
    }).then(() => self.skipWaiting())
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
      .then(async () => {
        const clients = await self.clients.matchAll({ type: "window" });
        clients.forEach((client) => {
          client.postMessage({ type: "NEUROATLAS_SW_UPDATED", version: CACHE_NAME });
        });
      })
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
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store"
            }
          }
        )
      )
    );
    return;
  }

  // Page navigations: network-first for exact URL (/ or /app.html) -> cached target -> offline.html
  if (req.mode === "navigate") {
    const cacheTarget = url.pathname === "/app.html" ? "/app.html" : "/index.html";
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheTarget, copy)).catch(() => {});
        }
        return res;
      } catch {
        const cachedPage = (await caches.match(cacheTarget)) || (await caches.match("/index.html"));
        if (cachedPage) return cachedPage;
        const offlineFallback = await caches.match("/offline.html");
        return offlineFallback || new Response("Offline", { status: 503 });
      }
    })());
    return;
  }

  // JS and CSS: network-first so HTML and JS/CSS never mix two different releases
  if (url.pathname.endsWith(".js") || url.pathname.endsWith(".css")) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      } catch {
        const cached = await caches.match(req);
        return cached || new Response("/* Offline asset unavailable */", { status: 503 });
      }
    })());
    return;
  }

  // Images, manifest & static media: cache-first / stale-while-revalidate (always resolves to a Response)
  event.respondWith((async () => {
    const cached = await caches.match(req);
    const networkFetch = fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => cached || new Response("", { status: 503 }));

    return cached || networkFetch;
  })());
});