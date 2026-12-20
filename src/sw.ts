/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision?: string }[];
};

const manifest = self.__WB_MANIFEST;

// cache name changes every build (hash of the injected asset manifest)
const rev = manifest.map((e) => e.revision ?? e.url).join('|');
let h = 0;
for (const ch of rev) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
const CACHE = `mybudget-${h.toString(36)}`;

const ASSETS = ['./', './index.html', ...manifest.map((e) => e.url)];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        c.addAll(ASSETS.map((u) => new Request(u, { cache: 'no-cache' })))
      )
      // if precache fails mid-update, still activate — a worker stuck in
      // waiting never fires controllerchange and the app stays stale
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

// let the page force a waiting worker to activate
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// network-first + no-cache: revalidate every request so a stale HTTP-cached
// index.html can't resurrect a previous deploy; fall back to cache offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(new Request(e.request, { cache: 'no-cache' }))
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((r) => r ?? Response.error())
      )
  );
});

export {};
