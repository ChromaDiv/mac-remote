// Offline-first service worker. The app shell (HTML + every JS/CSS chunk it needs) is cached,
// so the Home Screen app opens instantly even while Tailscale on the phone is still connecting.
// It never touches the WebSocket to the Mac.
const CACHE = "macremote-v10";
const SHELL = "/";

// Cache the page and everything it references, so a cold start needs no network at all.
async function cacheShell(res) {
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
  await Promise.all(
    [...new Set(assets)].map(async (a) => {
      if (await cache.match(a)) return;
      const r = await fetch(a).catch(() => null);
      if (r && r.ok) await cache.put(a, r);
    }),
  );
  // Store the page only once its assets are in, so the cached shell is never half-complete.
  await cache.put(SHELL, res);
}

async function refreshShell() {
  const res = await fetch(SHELL, { cache: "no-store" });
  if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) await cacheShell(res);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(["/manifest.webmanifest", "/icons/apple-touch-icon.png?v=5"]).catch(() => {});
      await refreshShell().catch(() => {});
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigations: cached shell immediately, refreshed in the background (new builds show next open).
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cached = await caches.match(SHELL);
        const network = refreshShell();
        event.waitUntil(network.catch(() => {}));
        if (cached) return cached;
        // First ever open: wait for the network, but never forever.
        try {
          return await Promise.race([fetch(req), timeout(8000)]);
        } catch {
          return (await caches.match(SHELL)) || Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed static assets: cache first. Only successful responses are cached.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/splash/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
