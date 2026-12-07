// CCAR-F handbook offline cache. The cache name and precache list below are filled in by scripts/build_site.py.
const BUILD_HASH = "d674958542";
const CACHE = "ccarf-d674958542";
const PRECACHE = ["./", "./m1/", "./m2/", "./m3/", "./m4/", "./m5/", "./m6/", "./mock-1/", "./mock-1-key/", "./mock-2/", "./mock-2-key/", "./cheat-sheets/", "./css/content.css", "./css/layout.css", "./css/tokens.css", "./icons/apple-touch-icon.png", "./icons/icon-192.png", "./icons/icon-512.png", "./js/app.js", "./js/sw-register.js", "./manifest.webmanifest", "./vendor/mermaid.min.js"];
const MATCH = { ignoreVary: true };
// Entries are keyed by origin + pathname, so ?v=<hash> and other queries never duplicate a cached URL.
const keyOf = (req) => { const u = new URL(req.url); return u.origin + u.pathname; };
const put = (k, res) => caches.open(CACHE).then(c => c.put(k, res)).catch(() => {});
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

self.addEventListener("install", e => {
  // cache: "no-cache" revalidates with the server, so a page viewed within GitHub Pages' 10-minute max-age is not precached stale
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: "no-cache" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  // Delete only this site's older caches: CacheStorage is per origin and the origin hosts other sites too.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("ccarf-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const k = keyOf(req);
  const isHTML = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
  if (isHTML) {
    // Pages: network-first with a 4s budget, then the cached copy; an uncached page offline redirects to the hub
    // (a redirect, not hub HTML in place, so the page's relative links and assets resolve correctly).
    e.respondWith((async () => {
      let res = null;
      try { res = await withTimeout(fetch(req), 4000); } catch { res = null; }
      if (res && res.ok) { e.waitUntil(put(k, res.clone())); return res; }
      const cached = await caches.match(k, MATCH);
      if (cached) return cached;
      if (res) return res;  // e.g. a 404 or an opaque redirect: let the browser handle it
      return Response.redirect(new URL("./", self.registration.scope), 302);
    })());
    return;
  }
  // Assets: cache-first, except when the page asks for a build this worker did not precache (first navigation
  // after a deploy, while the old worker is still in control): then network-first so new HTML never gets old assets.
  // That newer asset is not written into this worker's cache: the new worker precaches its own copy and this
  // cache is deleted when it activates.
  const v = url.searchParams.get("v");
  if (v && v !== BUILD_HASH) {
    e.respondWith(fetch(req).catch(() => caches.match(k, MATCH).then(r => r || Response.error())));
  } else {
    e.respondWith(caches.match(k, MATCH).then(r => r || fetch(req).then(res => { if (res.ok) e.waitUntil(put(k, res.clone())); return res; })));
  }
});
