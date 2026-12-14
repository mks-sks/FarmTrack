const SCOPE = self.registration.scope;
const PREFIX = 'farmtrack-pwa:' + SCOPE + ':';
const CACHE_NAME = PREFIX + 'v9';
const APP_SHELL = [
  './index.html', './dashboard.html', './farm.html', './lands.html', './tracker.html', './profit.html', './reports.html', './ask.html', './account.html',
  './style.css', './app.js', './cloud-sync.js', './index.js', './dashboard.js', './farm.js', './tracker.js', './profit.js', './reports.js', './ask.js', './account.js', './supabase-js.js', './supabase-config.js', './supabase-client.js',
  './manifest.webmanifest', './icon.svg', './icon-180.png', './icon-192.png', './icon-512.png'
];

const ASSETS = new Set(APP_SHELL.map(path => new URL(path, SCOPE).href));

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(APP_SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          return (key.startsWith(PREFIX) && key !== CACHE_NAME) || /^farmtrack-pwa-v[0-8]$/.test(key) ? caches.delete(key) : Promise.resolve(false);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const asset = url.href === SCOPE ? new URL('index.html', SCOPE).href : url.href;
  // Keep API responses and URLs with user-specific parameters out of storage.
  if (!ASSETS.has(asset)) return;

  event.respondWith((async function () {
    try {
      const response = await fetch(request);
      if (response.status < 500) return response;
      return (await caches.match(asset, { cacheName: CACHE_NAME })) || response;
    } catch {
      return (await caches.match(asset, { cacheName: CACHE_NAME })) || Response.error();
    }
  })());
});
