const cacheName = 'frontier-shell-industrial-bridge-v1';
const shell = ['./ship-hail.css?v=1','./ship-hail.js?v=1','./surface.js?v=1','./civilian.js?v=2','./expedition-ui.js?v=1','./expedition.css?v=1','./civilian-ui.js?v=2',
  './probe-triangulation.js?v=1','./approach.js?v=1','./contact-view.js?v=4','./contact-simulator.js?v=2','./contact-simulator.css?v=1','./contact-art.js?v=6','./system-contacts.js?v=6','./local-scan.js?v=6','./crew-life.js?v=2','./derelicts.js?v=2','./derelict-ui.js?v=2','./derelicts.css?v=1','./receiver.css?v=8','./receiver.js?v=5','./receiver-ui.js?v=8','./receiver-bank.wav', './deck-icons.svg', './flight-deck.css?v=1', './bridge-status.js?v=1', './bridge-status.css?v=1', './bridge.css?v=1', './bridge-frame.png', './route-panel.css?v=1', './flight-keys.css?v=1', './world-motion.js?v=5', './industry.js?v=1', './industry-ui.js?v=1', './industry.css?v=1', './power-routing.css?v=1', './power-routing.js?v=1', './extraction.js?v=2',
  ...Array.from({length:18},(_,i)=>'./portraits/crew-'+(i+1)+'.webp'),
  ...Array.from({length:9},(_,i)=>'./portraits/merc-'+(i+1)+'.webp'),
  './index.html', './style.css?v=226', './cockpit-layouts.css?v=34', './engine.js?v=107', './logistics.js?v=49', './modules.js?v=40',
  './contracts.js?v=13','./planner.js?v=7','./world-store.js?v=2','./rings.js?v=8','./art.js?v=197','./stellar-plasma.js?v=24','./space-models.js?v=5','./space-worlds.js?v=9','./binary-orbits.js?v=2','./stellar-groups.js?v=3','./stellar-weather.js?v=3',
  './hull-geometry.js?v=1', './deckplans.js?v=7', './deck-detail.js?v=2', './crew-motion.js?v=4', './crew-art.js?v=5', './crew-camera.js?v=6', './deckplans.css?v=8', './deck-rooms.png', './watch.js?v=10', './crew-roster.js?v=4', './crew-roster.css?v=3', './watch-ui.js?v=10', './shipview.js?v=30', './homebase-v2.js?v=8', './clanbase.js?v=17', './base.js?v=59', './online.js?v=10', './dossiers.js?v=2', './mixer.js?v=3', './audio.js?v=34', './comets.js?v=1', './catalogue.js?v=34', './combat.js?v=92', './ports.js?v=24', './oddities.js?v=12', './station-atlas.webp?v=1', './social.js?v=4', './party.js?v=2', './career.js?v=7', './crew.js?v=10', './crew-comms.js?v=6', './crew-comms.css?v=3', './cockpit-layouts.js?v=2', './landing.js?v=27', './patrols.js?v=5', './practice.js?v=10', './event-simulator.html?embedded', './docking.css?v=4', './docking-deck.webp?v=1', './settlement-buildings.webp?v=1', './settlement-terrain.webp?v=1', './metro-district.webp?v=1', './bastion-armor.webp?v=1', './port-comms.js?v=6', './discoveries.js?v=8', './discovery-ui.js?v=9', './operations.js?v=4', './fleet-ops.js?v=5', './inventory.css?v=2', './inventory.js?v=3', './chart-decks.css?v=2', './deck-action.js?v=2','./chart-decks.js?v=4', './app.js?v=434', './port-representatives.webp?v=3', './manifest.webmanifest', './ship-sprites/pathfinder-ion.webp', './ship-sprites/pathfinder-racer.webp', './ship-sprites/pathfinder-heavy.webp', './fitting-survey-farms.webp', './fitting-components.webp', './fitting-equipment.webp', './fitting-countermeasures.webp',
  './faction-vane-krupp-tollkeeper.webp', './ship-sprites/charter-ion.webp', './faction-iron-reavers-scrapfang.webp', './faction-meridian-drift-nullwake.webp', './faction-the-fold-refractor.webp', './ship-sprites/vanguard-ion.webp', './ship-sprites/bulk-hauler.webp', './ship-sprites/bastion-ion.webp', './fitting-large-weapons.webp', './fitting-mining.webp', './fitting-prospector-radar.webp', './fitting-seismic-charge.webp',
  ...['dark-barnard-bok-web','dark-horsehead-ridge','emission-carina-pillars','emission-rosette-cavity','herbig-haro-hourglass-outflow','herbig-haro-pillar-breakout','herbig-haro-twin-jets','molecular-orion-spine','molecular-rho-ophiuchi','planetary-catseye-lobes','planetary-helix-knots','plerion-bowshock-comet','plerion-magnetar-cage','plerion-torus-polar-jets','reflection-iris-dust-halo','reflection-pleiades-cirrus','remnant-crab-synchrotron','remnant-cygnus-veil','wolfrayet-crescent-shell','wolfrayet-ruptured-ring','wolfrayet-thors-helmet'].map(name=>'./nebulas/'+name+'.webp'),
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

