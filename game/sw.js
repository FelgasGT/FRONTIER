const cacheName = 'frontier-fleet-combat-v1';
const shell = ['./index.html', './style.css?v=213', './cockpit-layouts.css?v=32', './engine.js?v=93', './logistics.js?v=41', './modules.js?v=33',
  './contracts.js?v=11','./planner.js?v=6','./world-store.js?v=2','./rings.js?v=5','./art.js?v=182','./stellar-plasma.js?v=13',
  './shipview.js?v=21', './homebase-v2.js?v=5', './clanbase.js?v=12', './base.js?v=50', './online.js?v=10', './dossiers.js?v=1', './mixer.js?v=3', './audio.js?v=32', './comets.js?v=1', './catalogue.js?v=17', './combat.js?v=74', './ports.js?v=17', './oddities.js?v=12', './station-atlas.webp?v=1', './social.js?v=4', './party.js?v=2', './career.js?v=6', './crew.js?v=2', './cockpit-layouts.js?v=2', './landing.js?v=23', './patrols.js?v=4', './practice.js?v=4', './event-simulator.html?embedded', './docking.css?v=2', './docking-deck.webp?v=1', './settlement-buildings.webp?v=1', './settlement-terrain.webp?v=1', './metro-district.webp?v=1', './bastion-armor.webp?v=1', './port-comms.js?v=4', './discoveries.js?v=3', './discovery-ui.js?v=2', './operations.js?v=1', './fleet-ops.js?v=1', './inventory.css?v=1', './inventory.js?v=1', './app.js?v=388', './port-representatives.webp?v=2', './manifest.webmanifest', './fitting-pathfinder-relief.webp', './fitting-pathfinder-racer.webp', './fitting-pathfinder-heavy.webp', './fitting-survey-farms.webp', './fitting-components.webp', './fitting-equipment.webp', './fitting-countermeasures.webp',
  './faction-vane-krupp-tollkeeper.webp', './faction-freehold-compact-charter.webp', './faction-iron-reavers-scrapfang.webp', './faction-meridian-drift-nullwake.webp', './faction-the-fold-refractor.webp', './fitting-supercarrier.webp', './fitting-vanguard-standard.webp', './fitting-vanguard-compact.webp', './fitting-vanguard-heavy.webp', './fitting-bulk-hauler-standard.webp', './fitting-bulk-hauler-compact.webp', './fitting-bulk-hauler-heavy.webp', './fitting-bastion-standard.webp', './fitting-bastion-compact.webp', './fitting-bastion-heavy.webp', './fitting-large-weapons.webp', './fitting-mining.webp', './fitting-prospector-radar.webp', './fitting-seismic-charge.webp',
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
    event.respondWith(fetch(event.request).catch(() => caches.match(url.pathname.endsWith('/event-simulator.html') ? './event-simulator.html?embedded' : './index.html')));
  } else {
    event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
  }
});

