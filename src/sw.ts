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
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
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

// network-first: always pick up app updates; fall back to cache when offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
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
