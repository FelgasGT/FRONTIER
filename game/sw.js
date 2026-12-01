const cacheName = 'frontier-shell-jump-arrival-v1';
const shell = ['./index.html', './style.css?v=32', './engine.js?v=33', './logistics.js?v=17', './modules.js?v=8',
  './contracts.js?v=4','./planner.js?v=3','./world-store.js?v=2','./art.js?v=28',
  './base.js?v=14', './online.js?v=1', './dossiers.js?v=1', './audio.js?v=9', './app.js?v=63', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './README.md'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith('frontier-shell-') && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/')) return;
  if (event.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
  } else {
    event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
  }
});

