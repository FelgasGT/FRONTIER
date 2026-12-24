const cacheName = 'frontier-radio-v1';
const shell = ['./receiver.css?v=1','./receiver.js?v=1','./receiver-ui.js?v=1','./receiver-bank.wav', './deck-icons.svg', './flight-deck.css?v=1', './route-panel.css?v=1', './flight-keys.css?v=1', './world-motion.js?v=3', './industry.js?v=1', './industry-ui.js?v=1', './industry.css?v=1', './power-routing.css?v=1', './power-routing.js?v=1', './extraction.js?v=1',
  './index.html', './style.css?v=215', './cockpit-layouts.css?v=32', './engine.js?v=95', './logistics.js?v=43', './modules.js?v=34',
  './contracts.js?v=12','./planner.js?v=6','./world-store.js?v=2','./rings.js?v=6','./art.js?v=187','./stellar-plasma.js?v=17','./space-models.js?v=3','./space-worlds.js?v=1',
  './shipview.js?v=21', './homebase-v2.js?v=6', './clanbase.js?v=13', './base.js?v=52', './online.js?v=10', './dossiers.js?v=1', './mixer.js?v=3', './audio.js?v=33', './comets.js?v=1', './catalogue.js?v=22', './combat.js?v=78', './ports.js?v=18', './oddities.js?v=12', './station-atlas.webp?v=1', './social.js?v=4', './party.js?v=2', './career.js?v=7', './crew.js?v=3', './cockpit-layouts.js?v=2', './landing.js?v=23', './patrols.js?v=4', './practice.js?v=4', './event-simulator.html?embedded', './docking.css?v=3', './docking-deck.webp?v=1', './settlement-buildings.webp?v=1', './settlement-terrain.webp?v=1', './metro-district.webp?v=1', './bastion-armor.webp?v=1', './port-comms.js?v=4', './discoveries.js?v=5', './discovery-ui.js?v=4', './operations.js?v=3', './fleet-ops.js?v=3', './inventory.css?v=2', './inventory.js?v=3', './app.js?v=397', './port-representatives.webp?v=2', './manifest.webmanifest', './fitting-pathfinder-relief.webp', './fitting-pathfinder-racer.webp', './fitting-pathfinder-heavy.webp', './fitting-survey-farms.webp', './fitting-components.webp', './fitting-equipment.webp', './fitting-countermeasures.webp',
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

