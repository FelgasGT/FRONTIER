const cacheName = 'frontier-shell-drive-stack-v1';
const shell = ['./index.html', './style.css?v=163', './engine.js?v=80', './logistics.js?v=29', './modules.js?v=19',
  './contracts.js?v=10','./planner.js?v=6','./world-store.js?v=2','./rings.js?v=1','./art.js?v=154',
  './shipmesh.js?v=7', './hangar.js?v=6', './shipview.js?v=10', './clanbase.js?v=7', './base.js?v=29', './online.js?v=9', './dossiers.js?v=1', './audio.js?v=27', './comets.js?v=1', './catalogue.js?v=14', './combat.js?v=8', './arena.js?v=2', './ports.js?v=8', './oddities.js?v=9', './social.js?v=3', './career.js?v=4', './app.js?v=282', './manifest.webmanifest', './fitting-pathfinder-relief.webp', './fitting-pathfinder-racer.webp', './fitting-pathfinder-heavy.webp', './fitting-survey-farms.webp', './fitting-components.webp', './fitting-equipment.webp', './fitting-countermeasures.webp',
  './icon-192.png', './icon-512.png', './README.md', './skim-wind-loop-v2.wav', './cockpit-console-wide.webp', './cockpit-console-tall.webp', './cockpit-console-refinished.png', './cockpit-nav-monitor.png', './cockpit-console-dock.png', './cockpit-status-panel.png'];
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

