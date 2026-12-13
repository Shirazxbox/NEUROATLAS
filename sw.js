/* ==========================================================================
   NEUROATLAS — Versioned Service Worker (Consistent Release Caching,
   Non-Blocking Install, Safe Offline Fallback & Zero API Caching)
   ========================================================================== */

const CACHE_NAME = "neuroatlas-static-v9";

// PERF: Only precache shell essentials on install. The 11 JS files are cached
// lazily by the fetch handler (network-first) — precaching all of them here
// would (a) slow down SW install, (b) duplicate fetches already made by the
// page on first visit, and (c) download data for chapters the user may never
// open. HTML navigations are cached on demand by the navigate handler below.
const CORE_SHELL = [
  "/index.html",
  "/app.html",
  "/offline.html",
  "/manifest.webmanifest"
];

// PERF: Only icons are precached (small, needed for PWA install prompt).
// Large media (specimen images, brain.glb) is cached lazily via cache-first.
const CORE_ICONS = [
  "/assets/icon-192.png",
  "/assets/icon-512.png"
];

const INSTALL_TIMEOUT_MS = 3000;

function cacheWithTimeout(cache, url, timeoutMs) {
  return Promise.race([
    cache.add(new Request(url, { cache: "reload" })).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs))
  ]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all([
        Promise.all(CORE_SHELL.map((url) => cacheWithTimeout(cache, url, INSTALL_TIMEOUT_MS))),
        Promise.all(CORE_ICONS.map((url) => cacheWithTimeout(cache, url, INSTALL_TIMEOUT_MS)))
      ])
    ).then(() => self.skipWaiting()).catch(() => self.skipWaiting())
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

// JS/CSS strategy: race network against a 1.2s timeout. Fast networks get
// the freshest asset (avoids version mismatch); slow networks fall back to
// cache so the app still paints quickly on mobile 3G.
async function fetchJsOrCss(req) {
  const isCss = req.url.split("?")[0].endsWith(".css");
  const cached = await caches.match(req);

  const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 1200));
  const networkPromise = fetch(req).catch(() => null);

  const winner = await Promise.race([networkPromise, timeoutPromise]);

  // Network won the race and returned a valid response.
  if (winner && winner.ok) {
    const copy = winner.clone();
    caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
    return winner;
  }

  // Timeout or network failed — prefer cache if available.
  if (cached) {
    // Update cache in the background if network eventually succeeds.
    networkPromise.then((res) => {
      if (res && res.ok) {
        caches.open(CACHE_NAME).then((c) => c.put(req, res.clone())).catch(() => {});
      }
    }).catch(() => {});
    return cached;
  }

  // No cache — must wait for network.
  const finalRes = await networkPromise;
  if (finalRes && finalRes.ok) {
    const copy = finalRes.clone();
    caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
    return finalRes;
  }

  // Total failure — return empty body with correct content-type so the
  // browser doesn't try to parse CSS as JS or vice versa.
  return new Response("", {
    status: 503,
    headers: {
      "Content-Type": isCss
        ? "text/css; charset=utf-8"
        : "application/javascript; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // Never cache API calls or personal AI chat responses.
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

  // HTML navigations: network-first, always cache the fresh HTML so the next
  // offline visit has a version consistent with the JS/CSS it references.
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
        const cachedPage =
          (await caches.match(cacheTarget)) ||
          (await caches.match("/index.html")) ||
          (await caches.match("/app.html"));
        if (cachedPage) return cachedPage;
        const offlineFallback = await caches.match("/offline.html");
        return offlineFallback || new Response("Offline", { status: 503 });
      }
    })());
    return;
  }

  // JS and CSS: network-first with a short timeout, falling back to cache.
  if (url.pathname.endsWith(".js") || url.pathname.endsWith(".css")) {
    event.respondWith(fetchJsOrCss(req));
    return;
  }

  // Images, fonts, manifest & other static media: cache-first with
  // stale-while-revalidate (best perceived performance).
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