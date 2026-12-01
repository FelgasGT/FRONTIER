'use strict';
const F = Frontier;
const $ = id => document.getElementById(id);
const saveKey = 'frontier.flight.v2';
let state = F.create();
let serverReady=false, serverRevision=0, commandBusy=false, refreshing=false;
logistics.init(state);
F.modules.sync(state);
state.hullHP??=state.battle?.hull??F.modules.stats(state).hull;
let selected = state.location;
let view = 'chart';
let slot = 'drive';
let fitCell=0;
let fitPoint=0;
let moving=null;
let puzzle = null;
let itinerary = null;
const mass = star => star.mass >= 1e6 ? (star.mass / 1e6).toFixed(1) + 'M' : star.mass.toFixed(2);
const materials = amounts => amounts.map((amount, i) => amount ? amount + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).join(' · ');
const surveyedAt = id => F.surveys(state).includes(id);
const fuelSymbol = '<span class="fuel-symbol" role="img" aria-label="Fuel collection available" title="Fuel collection available"></span>';
const button = (label, action, value, reason = '', extra = '') =>
  '<button data-action="' + action + '" data-value="' + value + '" ' + extra +
    (reason ? ' disabled title="' + reason + '"' : '') + '>' + label + '</button>';

function saveFlight() {
  // Emergency local cache never overwrites the original browser save.
  try { localStorage.setItem('frontier.server-cache.v1',JSON.stringify(state)); } catch (_) {}
  $('save-status').textContent='Saved on server';
}
let passengerNoticeTimer, passengerLock = null;
function passengerDestinations(flightState) {
  const destinations = new Map();
  for (const group of flightState.passengerGroups || []) {
    if (!Number.isSafeInteger(group.people) || group.people <= 0) continue;
    destinations.set(group.target, (destinations.get(group.target) || 0) + group.people);
  }
  return destinations;
}
function passengerCount(destinations) {
  return [...destinations.values()].reduce((total, people) => total + people, 0);
}
function passengerStop(flightState, id) {
  return F.recordAt(flightState.seed, id)?.name || 'Unknown destination';
}
function announceRescue(previous, arrival) {
  const before = passengerDestinations(previous);
  const after = passengerDestinations(arrival);
  const added = [...after]
    .map(([id, people]) => [id, people - (before.get(id) || 0)]).filter(([, people]) => people > 0);
  if (!added.length) return;
  const notice = $('passenger-notice');
  notice.hidden = false;
  notice.textContent = added.map(([id, people]) => people + (people === 1 ? ' survivor boarded. ' : ' survivors boarded. ') +
    'Drop off at ' + passengerStop(arrival, id) + '.').join(' ');
  clearTimeout(passengerNoticeTimer);
  passengerNoticeTimer = setTimeout(() => { notice.hidden = true; notice.textContent = ''; }, 8500);
}
function lockedPassengerTarget() {
  const record = F.recordAt(state.seed, passengerLock);
  if (!record) return null;
  const { galaxy, sector } = F.address(record.id);
  return galaxy === state.galaxy && sector === state.sector ? record.id : null;
}

function passengerNavigation(flightState) {
  const destinations = [...passengerDestinations(flightState)].map(([id,people]) => ({id,people,quick:false}));
  const quickStops = new Map();
  for (const group of flightState.passengerGroups || []) {
    if (!F.quickRescueTarget(flightState, group)) continue;
    const stop = quickStops.get(group.quickTarget) || {id:group.quickTarget,people:0,quick:true};
    stop.people += group.people;
    quickStops.set(stop.id,stop);
  }
  return [...destinations,...quickStops.values()];
}
function rescueDecision(offer) {
  const space = F.modules.stats(state).people-F.peopleAboard(state);
  return '<div class="rescue-decision"><p>' + offer.people + (offer.people===1?' survivor is':' survivors are') +
    ' waiting. Requested destination: ' + offer.name + (offer.quickSite && F.quickRescueTarget(state,offer) ? ' · Nearby safe port: ' + offer.quickSite : '') +
    '.</p><div class="actions">' +
    button('Take aboard','rescue-choice','take|'+offer.id,space<offer.people?'Not enough passenger seats.':'','class="primary"') +
    button('Leave them','rescue-choice','leave|'+offer.id) + '</div>' +
    '<p class="detail-note">Leaving them salvages emergency supplies and lowers Frontier Standing.</p></div>';
}
function renderSystemSites(star) {
  const hidden = (state.rescueIntel || []).some(lead=>lead.system===star.id);
  const localSites = F.sitesAt(state.seed,star,hidden);
  if (!localSites.length) return '';
  return '<section class="local-sites"><h3>Settlements and ports</h3>' + localSites.map(site =>
    '<div class="signal-row"><div><strong>' + site.name + '</strong><p>' + F.factionNames[site.ownerFaction] + ' · ' +
    site.lawLevel + '</p><p>' + F.siteDefinitions[site.subtype][0] +
    (site.services.includes('passenger_dropoff') ? ' · Passenger transfer' : '') + '</p></div>' +
    (star.id===state.location && !state.battle ? ['refuel','repair'].filter(service=>site.services.includes(service)).map(service=>{
      const quote = F.portService(state,site,service);
      return button((service==='refuel'?'Refuel':'Repair hull')+' · '+quote.cost+' alloy','port-service',service+'|'+site.id,quote.error);
    }).join('') : '') + '</div>').join('') + '</section>';
}

function renderPassengerHud() {
  const destinations = passengerDestinations(state);
  const survivors = passengerCount(destinations);
  const crew = F.peopleAboard(state) - survivors;
  const telemetry = $('telemetry');
  const summary = document.createElement('span');
  summary.className = 'crew-readout';
  summary.textContent = crew + ' crew · ' + survivors + (survivors === 1 ? ' survivor' : ' survivors');
  telemetry.append(summary);
  if (!survivors) return;
  const dropoffs = document.createElement('span');
  dropoffs.className = 'passenger-destinations';
  const stops = passengerNavigation(state);
  for (const {id,people,quick} of stops) {
    const control = document.createElement('button');
    control.type = 'button';
    control.id = 'dropoff-' + id + (quick ? '-quick' : '');
    control.dataset.passengerTarget = id;
    control.disabled = !F.recordAt(state.seed, id);
    control.setAttribute('aria-pressed', String(passengerLock === id));
    control.title = passengerLock === id ? 'Release destination lock' : 'Lock this destination on the nav chart';
    control.textContent = (quick ? 'Quick drop at ' : id === state.location ? 'Drop off here at ' : 'Drop off at ') + passengerStop(state, id) +
      (stops.length > 1 ? ' (' + people + ')' : '');
    dropoffs.append(control);
  }
  telemetry.append(dropoffs);
}

function acceptServer(data) {
  if (serverReady) announceRescue(state, data.state);
  state=data.state;serverRevision=data.revision;
  if (passengerLock && !passengerNavigation(state).some(stop=>stop.id===passengerLock)) {
    if (selected === passengerLock) selected = state.location;
    passengerLock = null;
  }
  worldStore.hydrate(state.seed,data.systems);saveFlight();
}
async function refreshServer() {
  if(!serverReady||commandBusy||refreshing||puzzle)return;
  refreshing=true;
  try { const data=await FrontierOnline.refresh();const changed=JSON.stringify(state)!==JSON.stringify(data.state);acceptServer(data);if(changed)render(); }
  catch(e){$('save-status').textContent=e.status===401?'Session expired · reload to sign in':'Server unavailable · actions require connection';}
  finally{refreshing=false;}
}
const commandSounds = Object.freeze({
  scan: 'lock', deep: 'lock', faint: 'contact',
  investigate: 'contact', 'passenger-drop':'service', mine: 'salvage', refuel: 'service',
  'scoop-finish': 'service', 'base-dock': 'service', 'base-found': 'service'
});
let pulsarListening = null;
function updatePulsarControl() {
  const control = $('listen-pulsar');
  if (!control) return;
  control.textContent = pulsarListening ? 'Stop pulsar audio' : 'Listen to pulsar';
  control.setAttribute('aria-pressed',String(Boolean(pulsarListening)));
  control.disabled = !FlightAudio.supported || !FlightAudio.enabled;
  control.title = FlightAudio.enabled ? 'Listen to the synthesized pulse' : 'Turn on sound effects to listen';
}
function stopPulsarListening() {
  if (!pulsarListening) return;
  FlightAudio.stopPulsar();
  pulsarListening = null;
  updatePulsarControl();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPulsarListening();
});

function renderSoundControl() {
  const control = $('sound-toggle');
  control.hidden = !FlightAudio.supported;
  control.textContent = FlightAudio.enabled ? 'Sound on' : 'Sound off';
  control.setAttribute('aria-pressed', String(FlightAudio.enabled));
  const cabin = $('cabin-toggle');
  cabin.hidden = !FlightAudio.supported;
  cabin.textContent = FlightAudio.cabinEnabled ? 'Ambience on' : 'Ambience off';
  cabin.setAttribute('aria-pressed',String(FlightAudio.cabinEnabled));
}
renderSoundControl();
document.addEventListener('pointerdown', FlightAudio.unlock, { passive: true });
document.addEventListener('keydown', FlightAudio.unlock);

function jumpTiming(ly, drive) {
  const driveSpeed = [1, 1.28, 1.62, 2.05][drive] ?? 1;
  return { charge: Math.min(3500, Math.round((450 + 480 * Math.log1p(ly / 7)) / driveSpeed)),
    transit: Math.min(3600, Math.round((950 + 560 * Math.log1p(ly / 8)) / Math.sqrt(driveSpeed))) };
}

async function change(command) {
  if(!serverReady||commandBusy||refreshing)return false;
  const isJump = command.type === 'jump' || command.type === 'route';
  if (isJump && flight) return false;
  const quote = command.type === 'jump' ? F.jumpQuote(state,command.target) :
    command.type === 'route' ? F.route(state,command.direction) : null;
  const drive = F.modules.stats(state).drive;
  const timing = quote && !quote.error ? jumpTiming(quote.ly,drive) : null;
  commandBusy = true;
  if (timing) {
    if(command.type==='jump' && view==='chart' && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      const target = F.recordAt(state.seed,command.target);
      const from = F.worldPoint(F.originFor(state));
      const to = F.worldPoint(target);
      mobileDetails=false;
      $('chart').classList.remove('mobile-details-open');
      const revealArrival = !state.visited.includes(target.id) &&
        !surveyedAt(target.id) && !state.deepScans?.[target.id] && target.type !== 'Rogue system';
      flight={from,to,targetId:target.id,revealArrival,approachFrom:mapCenter||from,phase:'approach',start:performance.now(),duration:330,
        center:mapCenter||from,zoom:mapZoom};
      requestAnimationFrame(animateJump);
      await new Promise(resolve=>setTimeout(resolve,330));
      if(flight){flight.phase='charge';flight.start=performance.now();}
    }
    $('save-status').textContent = 'Charging ' + F.drives[drive].name + ' · ' + quote.ly.toFixed(1) + ' LY';
    FlightAudio.play('jump-charge', timing.charge / 1000);
    await new Promise(resolve => setTimeout(resolve,timing.charge));
  }
  $('save-status').textContent = 'Saving action…';
  let result;
  try { result=await FrontierOnline.command(command,serverRevision,FrontierOnline.requestId()); }
  catch(e){finishJumpCamera();$('feedback').textContent=e.message;$('save-status').textContent='Action not confirmed · reconnecting';commandBusy=false;await refreshServer();return false;}
  commandBusy=false;
  $('feedback').textContent = result.error || result.message;
  if (result.error) {
    finishJumpCamera();
    $('save-status').textContent = 'Saved on server';
    if (timing) FlightAudio.play('miss');
    const status = $('puzzle-status');
    if (status) {
      status.textContent = result.error;
      if (!timing) FlightAudio.play('miss');
    }
    return false;
  }
  if(state.location!==result.state.location){
    mapCenter=null;
    if (flight && view==='chart') {
      flight.phase='transit';
      flight.start=performance.now();
      flight.duration=timing.transit;
      flight.progress=0;
    }
  }
  FlightAudio.play(isJump ? 'jump-burst' : commandSounds[command.type]);
  acceptServer(result);
  if(result.scanned)worldStore.put(state.seed,result.scanned);
  if (command.type === 'module-move') moving=null;
  if (command.type === 'base-place' || command.type === 'base-build') {
    floorMoving=false;
    floorCatalog=false;
    floorBay=null;
  }
  if (command.type !== 'scoop-finish') puzzle = null;
  if (command.type === 'route' || command.type === 'jump') selected = lockedPassengerTarget() || state.location;
  if (command.type === 'base-found') view = 'homebase';
  saveFlight();
  render();
  return true;
}

function canvas(id) {
  const element = typeof id === 'string' ? $(id) : id;
  if (!element || !element.clientWidth) return null;
  const width = element.clientWidth, height = element.clientHeight;
  const pixelRatio = Math.min(2, devicePixelRatio || 1);
  element.width = width * pixelRatio;
  element.height = height * pixelRatio;
  const ctx = element.getContext('2d');
  ctx.scale(pixelRatio, pixelRatio);
  return { ctx, width, height };
}
function disc(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}
function glow(ctx, x, y, radius, color) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  disc(ctx, x, y, radius, gradient);
}
function backdrop(ctx, width, height, count, key) {
  const dust = ctx.createLinearGradient(0, 0, width, height);
  dust.addColorStop(0, '#08101d');
  dust.addColorStop(.52, '#17152c');
  dust.addColorStop(1, '#080f20');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, width, height);
  glow(ctx, width * .69, height * .2, width * .44, '#44316368');
  glow(ctx, width * .24, height * .76, width * .38, '#16415a58');
  for (let i = 0; i < count; i += 1) {
    const roll = tag => F.random(key + '/' + i + '/' + tag);
    ctx.globalAlpha = .10 + roll('a') * .55;
    disc(ctx, roll('x') * width, roll('y') * height, .35 + roll('r') ** 4 * 1.1, i % 4 ? '#bccdff' : '#ffe0c0');
  }
  ctx.globalAlpha = 1;
}
let mapCenter=null;
let mapZoom=1;
let mobileDetails=false;
let flight=null;
let lastFlightFrame=0;
let mapDrag=null;
let mapFrame=0;
let suppressMapClick=false;
const fogLayer=document.createElement('canvas');
const baseChartScale=(width,height)=>Math.min(width/72,height/60);
function chartScale(width,height){return baseChartScale(width,height)*mapZoom;}
function chartZoomFloor(){
  const {clientWidth:width,clientHeight:height}=mapSurface;
  if (!width || !height) return .28;
  return Math.min(width,height)/(2*(F.revealRange+5)*baseChartScale(width,height));
}
function setChartZoom(zoom){
  mapZoom=Math.max(chartZoomFloor(),Math.min(2.5,zoom));
  renderMap();
}
function finishJumpCamera(){
  if(!flight)return;
  flight=null;
  $('jump-art').hidden=true;
  if(view==='chart')renderMap();
}
const easeJump = t => t*t*(3-2*t);
function animateJump(now){
  if(!flight)return;
  const {from,to,phase,start,duration}=flight;
  const progress=Math.min(1,Math.max(0,(now-start)/duration));
  if(view!=='chart'||(phase==='transit'&&progress>=1)){finishJumpCamera();return;}
  if(now-lastFlightFrame>=32){
    const closeZoom=Math.max(mapZoom*1.35,1.9);
    const blend=phase==='approach'?easeJump(progress):phase==='transit'?1-easeJump(Math.max(0,(progress-.73)/.27)):1;
    const startPoint=phase==='approach'?flight.approachFrom:from;
    const endPoint=phase==='transit'?to:from;
    const t=phase==='charge'?0:easeJump(progress);
    flight.center={x:startPoint.x+(endPoint.x-startPoint.x)*t,y:startPoint.y+(endPoint.y-startPoint.y)*t};
    flight.zoom=mapZoom+(closeZoom-mapZoom)*blend;
    flight.progress=progress;
    lastFlightFrame=now;
    renderMap();
  }
  requestAnimationFrame(animateJump);
}
function paintJumpShip({ctx,width,height},flight){
  const x=width/2,y=height/2;
  const charging=flight.phase!=='transit';
  const power=charging?.55+.26*Math.sin(performance.now()/90):1;
  const heading=Math.atan2(flight.to.y-flight.from.y,flight.to.x-flight.from.x);
  ctx.save();
  if (!charging && flight.revealArrival) {
    ctx.globalAlpha = 1 - easeJump(Math.max(0, (flight.progress - .8) / .2));
  }
  glow(ctx,x,y,charging?24+power*15:30,'#8af2d5a0');
  ctx.translate(x,y);ctx.rotate(heading);
  if(!charging){
    const trail=ctx.createLinearGradient(-90,0,-8,0);
    trail.addColorStop(0,'#ffd3a100');trail.addColorStop(1,'#ffd3a1de');
    ctx.fillStyle=trail;ctx.fillRect(-90,-2,83,4);
  }
  ctx.fillStyle='#edfff8';ctx.beginPath();
  ctx.moveTo(14,0);ctx.lineTo(-9,-7);ctx.lineTo(-5,0);ctx.lineTo(-9,7);ctx.closePath();ctx.fill();
  ctx.restore();
}
function paintChartCloud(ctx,patch,x,y,scale){
  const radius=patch.radius*scale;
  ctx.save();ctx.translate(x(patch),y(patch));ctx.rotate(patch.rotation);ctx.scale(1,patch.aspect);
  ctx.beginPath();
  for(let i=0;i<=72;i++){
    const angle=i*Math.PI/36;
    const edge=F.nebulaEdge(patch,angle)*scale;
    ctx.lineTo(Math.cos(angle)*edge,Math.sin(angle)*edge);
  }
  ctx.closePath();
  ctx.save();ctx.clip();
  ctx.fillStyle=patch.color+'54';ctx.fillRect(-radius*1.2,-radius*1.2,radius*2.4,radius*2.4);
  glow(ctx,-radius*.24,radius*.16,radius,patch.haze+'a3');
  glow(ctx,radius*.42,-radius*.22,radius*.65,patch.haze+'83');
  ctx.restore();
  ctx.strokeStyle=patch.haze+'cc';ctx.setLineDash([4,4]);ctx.stroke();ctx.restore();
  ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.fillStyle='#ffe0cf';
  ctx.fillText(patch.name,x(patch),y(patch)-radius*.55);
}
function moveMap(center){
  const here=F.worldPoint(F.originFor(state));
  const dx=center.x-here.x,dy=center.y-here.y;
  const span=Math.hypot(dx,dy);
  const factor=span>F.revealRange?F.revealRange/span:1;
  mapCenter={x:here.x+dx*factor,y:here.y+dy*factor};
  if(!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;if(view==='chart')renderMap();});
}
function renderMap(){
  const surface=canvas('map-art');
  if(!surface)return;
  const {ctx,width,height}=surface;
  const here=F.originFor(state);
  const origin=F.worldPoint(here);
  const center=flight?.center || mapCenter || origin;
  const scale=baseChartScale(width,height)*(flight?.zoom ?? mapZoom);
  $('zoom-out-map').disabled=Boolean(flight)||mapZoom<=chartZoomFloor()+.001;
  $('zoom-in-map').disabled=Boolean(flight)||mapZoom>=2.499;
  const x=point=>width/2+(point.x-center.x)*scale;
  const y=point=>height/2+(point.y-center.y)*scale;
  const radius=Math.hypot(width,height)/2/scale+3;
  const origins=F.exploredOrigins(state).filter(point=>F.distance(point,center)<=radius+F.revealRange);
  if(!origins.length)origins.push(origin);
  const viewport=F.visibleCatalog(state,center,radius,origins).filter(star=>{
    const point=F.worldPoint(star);
    return x(point)>-16&&x(point)<width+16&&y(point)>-16&&y(point)<height+16;
  });
  backdrop(ctx,width,height,265,[state.seed,state.galaxy,state.sector].join('/'));
  const clouds = new Map();
  const cells = new Set(viewport.map(star => F.address(star.id).cell));
  for (const cell of cells) {
    const cloud = F.nebulaPatch(state.seed, state.galaxy, state.sector, cell);
    if (cloud) clouds.set(cloud.name, cloud);
  }
  for (const cloud of clouds.values()) paintChartCloud(ctx, cloud, x, y, scale);
  ctx.strokeStyle='#859cdd29';ctx.beginPath();
  const grid=scale*10,mod=(n,d)=>(n%d+d)%d;
  for(let a=mod(x({x:0}),grid);a<width;a+=grid){ctx.moveTo(a,0);ctx.lineTo(a,height);}
  for(let a=mod(y({y:0}),grid);a<height;a+=grid){ctx.moveTo(0,a);ctx.lineTo(width,a);}
  ctx.stroke();
  // Clip fog on a separate layer so the stars and grid stay intact.
  if(fogLayer.width!==Math.ceil(width)||fogLayer.height!==Math.ceil(height)){
    fogLayer.width=Math.ceil(width);fogLayer.height=Math.ceil(height);
  }
  const fog=fogLayer.getContext('2d');
  fog.clearRect(0,0,width,height);
  fog.fillStyle='#050914e0';fog.fillRect(0,0,width,height);
  fog.globalCompositeOperation='destination-out';
  fog.fillStyle='#fff';
  for(const point of origins){
    fog.beginPath();fog.arc(x(point),y(point),F.revealRange*scale,0,Math.PI*2);fog.fill();
  }
  fog.globalCompositeOperation='source-over';
  ctx.drawImage(fogLayer,0,0,width,height);
  const nodes = $('nodes');
  nodes.hidden = Boolean(flight);
  if(flight){
    $('jump-art').hidden=false;
    const overlay=canvas('jump-art');
    if(overlay)paintJumpShip(overlay,flight);
    for(const star of viewport) {
      if (flight.revealArrival && star.id === flight.targetId) continue;
      const point=F.worldPoint(star);
      disc(ctx,x(point),y(point),2,surveyedAt(star.id)?F.classes[star.type]:'#a8b8d5');
    }
    if (flight.revealArrival && flight.phase === 'transit' && flight.progress > .55) {
      const arrival = easeJump((flight.progress - .55) / .45);
      const starRadius = .7 + 11.3 * arrival;
      ctx.save();
      ctx.globalAlpha = arrival;
      glow(ctx, x(flight.to), y(flight.to), starRadius * 5, '#a6bafaac');
      disc(ctx, x(flight.to), y(flight.to), starRadius, '#edf3ff');
      ctx.restore();
    }
    $('map-offset').textContent=flight.phase==='transit'?'In transit':flight.phase==='charge'?'Charging jump drive':'Focusing on Pathfinder';
    return;
  }
  const jumpRange=F.range(state), scanRange=F.deepScanRange(state), harvestTier=F.modules.stats(state).scoop;
  $('jump-range').textContent = F.debugJumps(state) ? 'Jump · Unlimited' : 'Jump · ' + jumpRange + ' ly';
  $('deep-scan-range').textContent='Deep scan · '+scanRange+' ly';
  ctx.save();
  if(!flight){
    ctx.setLineDash([2,4]);ctx.strokeStyle='#ccafff';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x(origin),y(origin),scanRange*scale,0,Math.PI*2);ctx.stroke();
    if (!F.debugJumps(state)) {
      ctx.setLineDash([5,6]);ctx.strokeStyle='#85dfcc';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(x(origin),y(origin),jumpRange*scale,0,Math.PI*2);ctx.stroke();
    }
  }
  const drawLeg = (from, to) => {
    ctx.beginPath();
    ctx.moveTo(x(from), y(from));
    ctx.lineTo(x(to), y(to));
    ctx.stroke();
  };
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#83c8edbb';
  for (const leg of Array.isArray(state.recentJumps) ? state.recentJumps.slice(-5) : []) {
    const from = F.recordAt(state.seed, leg?.from), to = F.recordAt(state.seed, leg?.to);
    if (!from || !to) continue;
    const onChart = record => {
      const { galaxy, sector } = F.address(record.id);
      return galaxy === state.galaxy && sector === state.sector;
    };
    if (onChart(from) && onChart(to)) drawLeg(F.worldPoint(from), F.worldPoint(to));
  }
  const target = F.recordAt(state.seed, selected);
  if (target && target.id !== here.id) {
    ctx.setLineDash([]);
    ctx.strokeStyle = F.jumpQuote(state, target.id).error ? '#eaa8a6' : '#ffc68c';
    drawLeg(origin, F.worldPoint(target));
  }
  ctx.restore();
  const rescueStops = new Set(passengerNavigation(state).map(stop=>stop.id));
  $('nodes').innerHTML=viewport.map(node=>{
    const point=F.worldPoint(node),seen=surveyedAt(node.id),classified=state.deepScans?.[node.id];
    const selectedNode=node.id===selected,isHere=!flight&&node.id===here.id,isHome=state.home?.system===node.id;
    const distant=F.distance(origin,point)>32;
    const disk=seen&&F.stellarDisk(state.seed,node);
    const flags=(rescueStops.has(node.id)?'rescue-stop ':'')+(seen?'seen ':classified?'classified ':'')+(isHere?'here ':'')+(distant?'distant ':'')+(selectedNode?'selected ':'')+(['Brown dwarf','Black dwarf','Rogue system'].includes(node.type)?'dim-primary':(['Red supergiant','Blue supergiant','Pulsar','Quasar'].includes(node.type)?'bright-primary':''));
    return button('<i></i>'+(rescueStops.has(node.id)?'<span class="rescue-map-mark" aria-hidden="true">+</span>':'')+(isHome?'<span class="map-home" aria-hidden="true">⌂</span>':'')+
      (disk?'<span class="map-disk" aria-hidden="true"></span>':'')+
      '<span class="node-label">'+node.name+'</span>','select',node.id,'',
      'id="node-'+node.id+'" class="node '+flags+'" aria-pressed="'+selectedNode+'" aria-label="'+node.name+
      (isHome?', homebase system':'')+(rescueStops.has(node.id)?', survivor drop-off':'')+'"'+' style="left:'+x(point)+'px;top:'+y(point)+'px;--star:'+
      (seen?F.classes[node.type]:'#9faecc')+'"');
  }).join('');
  if(!$('system-list').hidden){
    const filter=$('system-filter').value;
    $('system-results').innerHTML=viewport.filter(node=>{
      const distance=F.navigationDistance(here,node);
      if(filter==='jump')return node.id!==here.id&&(F.debugJumps(state) || distance<=jumpRange);
      if(filter==='scan')return node.id!==here.id&&distance<=scanRange;
      if(filter==='fuel')return (state.deepScans?.[node.id] && F.primaryFuelSource(node,harvestTier))||
        (surveyedAt(node.id)&&F.fuelSources(worldStore.surveyed(state.seed,node),state).length>0);
      return true;
    }).sort((a,b)=>F.navigationDistance(here,a)-F.navigationDistance(here,b))
      .map(node=>button(node.name,'select',node.id,'','aria-pressed="'+(node.id===selected)+'"')).join('')||
      '<p class="subtle">No matching systems in view.</p>';
  }
  $('map-offset').textContent=Math.round(F.distance(origin,center))+' / 100 ly from ship';
}
const mapSurface=$('map');
mapSurface.addEventListener('wheel',event=>{
  event.preventDefault();
  if (flight || !event.deltaY) return;
  setChartZoom(mapZoom*(event.deltaY<0?1.18:1/1.18));
},{passive:false});
$('system-filter').addEventListener('change',renderMap);
const chartTouchPoints=new Map();
let pinch=null;
function trackPinch(event){
  if(event.pointerType!=='touch'||event.target.closest('#system-list'))return;
  chartTouchPoints.set(event.pointerId,event);
  if(chartTouchPoints.size!==2)return;
  const [a,b]=chartTouchPoints.values();
  pinch={span:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom:mapZoom};
  mapDrag=null;
  mapSurface.classList.remove('panning');
  for(const id of chartTouchPoints.keys())mapSurface.setPointerCapture(id);
}
mapSurface.addEventListener('pointerdown',trackPinch);
mapSurface.addEventListener('pointerdown',event=>{
  if(flight||pinch||event.button!==0||!event.isPrimary||event.target.closest('#system-list'))return;
  suppressMapClick=false;
  mapDrag={id:event.pointerId,x:event.clientX,y:event.clientY,center:mapCenter||F.worldPoint(F.originFor(state)),moved:false};
});
mapSurface.addEventListener('pointermove',event=>{
  if(chartTouchPoints.has(event.pointerId))chartTouchPoints.set(event.pointerId,event);
  if(pinch&&chartTouchPoints.size===2&&!flight){
    const [a,b]=chartTouchPoints.values();
    mapZoom=Math.max(chartZoomFloor(),Math.min(2.5,pinch.zoom*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/Math.max(1,pinch.span)));
    moveMap(mapCenter||F.worldPoint(F.originFor(state)));
    return;
  }
  if(!mapDrag||event.pointerId!==mapDrag.id)return;
  const dx=event.clientX-mapDrag.x,dy=event.clientY-mapDrag.y;
  if(!mapDrag.moved&&Math.hypot(dx,dy)<5)return;
  if(!mapDrag.moved){
    mapDrag.moved=true;
    mapSurface.setPointerCapture(event.pointerId);
    mapSurface.classList.add('panning');
  }
  const scale=chartScale(mapSurface.clientWidth,mapSurface.clientHeight);
  moveMap({x:mapDrag.center.x-dx/scale,y:mapDrag.center.y-dy/scale});
});
function endMapDrag(event){
  chartTouchPoints.delete(event.pointerId);
  if(pinch){
    suppressMapClick=true;
    if(!chartTouchPoints.size)pinch=null;
  }
  if(!mapDrag||event.pointerId!==mapDrag.id)return;
  suppressMapClick=mapDrag.moved;
  mapDrag=null;
  mapSurface.classList.remove('panning');
}
mapSurface.addEventListener('pointerup',endMapDrag);
mapSurface.addEventListener('pointercancel',endMapDrag);
mapSurface.addEventListener('lostpointercapture',event=>{
  if(event.target===mapSurface)endMapDrag(event);
});
mapSurface.addEventListener('click',event=>{
  if(!suppressMapClick)return;
  suppressMapClick=false;
  event.stopPropagation();
},true);
mapSurface.addEventListener('keydown',event=>{
  if(flight||event.target!==mapSurface)return;
  const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
  if(!delta)return;
  event.preventDefault();
  const center=mapCenter||F.worldPoint(F.originFor(state));
  moveMap({x:center.x+delta[0],y:center.y+delta[1]});
});
const stellarMotionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const stellarMotionEpoch = performance.now();
let stellarFrame = 0;
let stellarCanvasObserver = null;

function startCompactMotion(art, type, id, active = true) {
  const { ctx,width,height } = art;
  const element = ctx.canvas;
  const mode = compactMotionType(type);
  const polar = mode === 'polar';
  const supermassive = type === 'Supermassive black hole';
  const maxRadius = supermassive ? Math.min(width*.49,height*.54) :
    polar ? Math.min(width*.47,height*.435) : Math.min(width*.43,height*.39);
  const x = width/2, y = height*.44;
  if (mode==='disk') bendBlackHoleLight(ctx,x,y,Math.min(maxRadius,supermassive?128:85),type);
  const draw = time => paintCompactMotion(ctx,x,y,type,id,time,maxRadius,active);
  if (stellarMotionPreference.matches || (mode === 'disk' && !active)) {
    draw(0);
    return;
  }
  const background = document.createElement('canvas');
  background.width=element.width; background.height=element.height;
  background.getContext('2d').drawImage(element,0,0);
  let last = 0;
  const frame = now => {
    stellarFrame = 0;
    if (view!=='chart' || !element.isConnected) return;
    if (now-last >= 32 || stellarMotionPreference.matches) {
      ctx.drawImage(background,0,0,width,height);
      draw(stellarMotionPreference.matches ? 0 : (now-stellarMotionEpoch)/1000);
      last=now;
    }
    if (!stellarMotionPreference.matches) stellarFrame=requestAnimationFrame(frame);
  };
  draw((performance.now()-stellarMotionEpoch)/1000);
  const observer = new IntersectionObserver(([entry]) => {
    if(stellarCanvasObserver!==observer)return;
    cancelAnimationFrame(stellarFrame);
    stellarFrame = 0;
    if (entry.isIntersecting && view==='chart' && element.isConnected) stellarFrame=requestAnimationFrame(frame);
  });
  stellarCanvasObserver = observer;
  observer.observe(element);
}

function systemArt(star, surveyed) {
  cancelAnimationFrame(stellarFrame);
  stellarFrame = 0;
  stellarCanvasObserver?.disconnect();
  stellarCanvasObserver = null;
  const art=canvas('system-art');
  if(!art)return;
  const { ctx, width, height }=art;
  backdrop(ctx, width, height, 90, star.id);
  paintNebula(ctx,width,height,F.localNebula(state.seed,state.galaxy,state.sector,star));
  const x = width / 2, y = height * .44;
  if (!surveyed) {
    const identified = state.deepScans?.[star.id];
    if (identified) {
      if (compactMotionType(identified)) {
        const active = compactMotionType(identified)!=='disk' || blackHoleActive(F.generateSystem(state.seed,star));
        startCompactMotion(art,identified,star.id,active);
      }
      else paintBody(ctx, x, y, 25, identified, star.id);
      return;
    }
    ctx.strokeStyle = '#a6b7ed88';
    ctx.setLineDash([3, 6]);
    ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#a6b7ed';
    ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.fillText('?', x, y + 8);
    return;
  }
  const color = F.classes[star.type];
  const orbitStep = Math.min(20, (width / 2 - 43) / Math.max(4,star.planets.length));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.17);
  star.planets.forEach((planet, i) => {
    const orbit = 38 + i * orbitStep;
    ctx.strokeStyle = '#8297c76d';
    ctx.beginPath(); ctx.ellipse(0, 0, orbit, orbit * .31, 0, 0, Math.PI * 2); ctx.stroke();
    const px = Math.cos(planet.phase) * orbit, py = Math.sin(planet.phase) * orbit * .31;
    paintBody(ctx,px,py,planet.type === 'Gas giant' ? 5 : 3.4,planet.type,planet.name,planet.rings);
  });
  ctx.restore();
  star.companions.forEach((companion, index) => {
    const side = index ? -1 : 1;
    const cx = x + side * 26, cy = y - 22;
    glow(ctx, cx, cy, 18, F.classes[companion.type] + '99');
    if (companion.type === 'Black hole') paintBody(ctx,cx,cy,7,companion.type,star.id+'/companion/'+index);
    else disc(ctx, cx, cy, 5, F.classes[companion.type]);
  });
  if (compactMotionType(star.type)) {
    startCompactMotion(art,star.type,star.id,blackHoleActive(star));
    return;
  }
  if (star.type === 'Rogue system') return;
  const radius = 17;
  if (star.disk) {
    paintBody(ctx,x,y,radius,star.type,star.id,star.disk);
    return;
  }
  glow(ctx,x,y,radius*3.4,color+'91');
  const core = ctx.createRadialGradient(x-5,y-6,1,x,y,radius);
  core.addColorStop(0,'#fff4e5');
  core.addColorStop(1,color);
  disc(ctx,x,y,radius,core);
}

stellarMotionPreference.addEventListener('change', () => {
  if (view !== 'chart') return;
  const record=F.recordAt(state.seed,selected)||F.originFor(state);
  const surveyed=surveyedAt(record.id);
  systemArt(surveyed ? worldStore.surveyed(state.seed,record) : record,surveyed);
});

const spectrumLabels = { scan: 'Spectrum tuning', faint: 'Faint-signal tuning' };
const puzzleLabels = { triangulate: 'Probe triangulation', echo: 'Echo tracking', reconstruct: 'Signal reconstruction' };
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const spectrumMode = mode => mode === 'scan' ? 'survey' : 'faint';
function spectrumPanel(star, mode) {
  const scan = F.spectrum(state, star.id, spectrumMode(mode));
  const frequency = puzzle?.frequency ?? 50;
  const strength = scan.strength(frequency);
  const threshold = mode === 'scan' ? 80 : 82;
  return '<div class="scan-console"><div class="scan-head"><h3>' + spectrumLabels[mode] +
    '</h3><strong id="coherence">' + strength + '% coherent</strong></div><p class="detail-note">Slide across the spectrum and lock at ' +
    threshold + '% coherence. Dust peaks can be loud and incoherent.</p><div class="spectrum-bars" aria-hidden="true">' +
    scan.bands.map(amplitude => '<i style="height:' + amplitude + '%"></i>').join('') +
    '<span id="frequency-marker" style="left:' + frequency + '%"></span></div><label class="frequency-label" for="frequency">Frequency <output id="frequency-value">' +
    frequency + '</output></label><input type="range" id="frequency" min="0" max="100" value="' + frequency + '" data-spectrum="' + mode +
    '"><div class="actions">' + button(mode === 'scan' ? 'Lock survey' : 'Isolate contact', mode, '', '', 'class="primary"') +
    (mode === 'faint' ? button('Close scanner', 'puzzle-close', '') : '') +
    '</div><p id="puzzle-status" class="scan-status" role="status"></p></div>';
}
function deepPanel(star) {
  const { observed, options } = F.deepPuzzle(state.seed, star);
  const trace = lines => '<div class="line-trace" aria-hidden="true">' +
    lines.map(line => '<i style="left:' + line + '%"></i>').join('') + '</div>';
  return '<div class="scan-console"><div class="scan-head"><h3>Deep Scan · Stellar fingerprint</h3><strong>' + F.deepScanRange(state) +
    ' ly base</strong></div><p class="detail-note">Match all three measured spectral lines to a reference.</p><div class="observed" role="img" aria-label="Observed spectrum, lines ' +
    observed.join(', ') + '"><b>Observed spectrum</b>' + trace(observed) + '</div><div class="reference-grid">' + options.map(({ type, lines }, index) =>
      button('<canvas class="deep-icon" data-body-icon="' + type + '" aria-hidden="true"></canvas>' + trace(lines), 'deep-answer', type, '',
        'aria-label="Reference ' + String.fromCharCode(65 + index) + ', lines ' + lines.join(', ') + '"')).join('') +
    '</div><div class="actions">' + button('Close scanner', 'puzzle-close', '') + '</div><p id="puzzle-status" class="scan-status" role="status"></p></div>';
}
function scoopClock() {
  const job = state.scoop;
  if (!job) return '';
  const seconds = Math.max(0, Math.ceil((job.endsAt - Date.now()) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function scoopPanel() {
  const job = state.scoop;
  const time = Date.now();
  const method = F.fuelCollectionMethod(job.type);
  return '<div class="scoop-panel"><div class="scan-head"><h3>' + fuelSymbol + ' ' + method + ' active</h3>' +
    '<strong data-scoop-clock>' + scoopClock() + '</strong></div><p class="detail-note">' + job.name +
    ' · up to ' + job.fuel + ' fuel</p><progress data-scoop-progress aria-label="Fuel collection progress" max="' +
    (job.endsAt - job.startedAt) + '" value="' + Math.max(0, time - job.startedAt) + '"></progress><div class="actions">' +
    button('Cancel fuel collection', 'scoop-cancel', '') + '</div></div>';
}
function fuelPanel(star) {
  if (state.scoop) return scoopPanel();
  if (state.battle) return '';
  const sources = F.fuelSources(star,state);
  if (!sources.length) return '';
  const full = state.fuel >= F.capacity(state);
  return '<div class="scoop-panel"><h3>Fuel sources</h3>' + sources.map(source =>
    '<div class="signal-row"><div><strong>' + fuelSymbol + ' ' + source.name + '</strong><p>' +
    Math.floor(Math.ceil(source.duration / 1000) / 60) + 'm ' + (Math.ceil(source.duration / 1000) % 60) + 's · up to ' + source.fuel + ' fuel' + (source.stress ? ' · up to '+source.stress+' hull damage' : '') + '</p></div>' +
    button(F.fuelCollectionMethod(source.type), 'scoop-start', source.id, full ? 'Fuel tank is full.' : '') +
    '</div>').join('') + '</div>';
}
function contactPanel(signal, patrol = false) {
  const task = F.signalPuzzle(state.seed, signal);
  const { mode } = task;
  let contents;
  if (mode === 'triangulate') {
    const { pings = 0 } = puzzle;
    const tiles = Array.from({ length: 25 }, (_, index) => {
      const row = Math.floor(index / 5), col = index % 5;
      const first = pings >= 1 && row === task.row, second = pings >= 2 && col - row === task.diagonal;
      const label = String.fromCharCode(65 + col) + (row + 1);
      return button(label, 'probe-answer', index, pings < 2 ? 'Take both probe readings first.' : '',
        'class="' + (first ? 'probe-a ' : '') + (second ? 'probe-b' : '') + '" aria-label="' + label +
        (first ? ', probe A bearing' : '') + (second ? ', probe B bearing' : '') + '"');
    });
    contents = '<p class="detail-note">Ping from two points. Select the grid cell where their bearings cross.</p><div class="actions">' +
      button('Ping probe A', 'probe-ping', 1, pings >= 1 ? 'Reading stored.' : '') +
      button('Ping probe B', 'probe-ping', 2, pings !== 1 ? pings === 0 ? 'Ping probe A first.' : 'Reading stored.' : '') +
      '</div><div class="probe-grid">' + tiles.join('') + '</div>';
  } else if (mode === 'echo') {
    const { bearing = 0, locks = [] } = puzzle;
    const separation = Math.abs(task.bearings[locks.length] - bearing);
    const strength = 100 - Math.min(separation, 8 - separation) * 22;
    contents = '<p class="detail-note">Aim for a clear echo and lock two bearings. Moving contacts can change course.</p>' +
      '<div class="compass-grid">' + compass.map((label, index) =>
        button(label, 'echo-aim', index, '', 'aria-pressed="' + (index === bearing) + '"')).join('') +
      '</div><label class="echo-meter">Echo strength <strong>' + strength + '%</strong><meter min="0" max="100" value="' + strength +
      '"></meter></label><div class="actions">' + button(locks.length ? 'Lock second bearing' : 'Lock first bearing', 'echo-lock', bearing, '', 'class="primary"') +
      '</div>';
  } else {
    const { strips = [] } = puzzle;
    const label = index => task.strips[index].join(' ');
    contents = '<p class="detail-note">Arrange the three strips. The last symbol on each strip must match the first on the next.</p>' +
      '<div class="reconstruct-strips">' + task.order.map(index => button(label(index), 'strip-add', index,
        strips.includes(index) ? 'Already in sequence.' : '', 'aria-label="Add strip ' + label(index) + '"')).join('') +
      '</div><div class="reconstruct-sequence" aria-label="Current sequence">' +
      (strips.length ? strips.map(index => '<span>' + label(index) + '</span>').join('') : '<span>Sequence empty</span>') +
      '</div><div class="actions">' + button('Undo strip', 'strip-undo', '', strips.length ? '' : 'No strips placed.') +
      button('Decode sequence', 'strip-answer', '', strips.length === 3 ? '' : 'Place all three strips.', 'class="primary"') + '</div>';
  }
  return '<div class="scan-console contact-puzzle"><div class="scan-head"><h3>' + puzzleLabels[mode] +
    '</h3><strong>' + (patrol ? 'Patrol' : signal.name) + '</strong></div>' + contents + '<div class="actions">' +
    button('Close scanner', 'puzzle-close', '') + '</div><p id="puzzle-status" class="scan-status" role="status"></p></div>';
}
function planetLogistics(star, planet, atTarget) {
  const availability = { status: '', action: '', founding: false };
  if (!F.landableBody(planet.type)) return availability;
  const home = state.home;
  if (home?.system === star.id && home.planet === planet.name) {
    availability.status = 'Homebase';
    if (atTarget && !logistics.docked(state)) {
      availability.action = button('Land at homebase', 'base-dock', '', state.scoop ? 'Finish fuel collection.' : '');
    }
  } else if (atTarget && !state.battle) {
    if (!home) {
      availability.founding = true;
      availability.action = button('Found homebase', 'base-found', planet.name, state.scoop ? 'Finish fuel collection.' : '');
    } else if (home.routes.some(route => route.system === star.id && route.planet === planet.name)) {
      availability.status = 'Trade depot deployed';
    } else if (state.cargo.items.tradeDepot) {
      availability.action = button('Deploy trade depot', 'base-deploy', planet.name,
        home.routes.length >= logistics.level(state, 'trade') ? 'Build an unused trade dock berth.' : '');
    }
  }
  return availability;
}

function renderItinerary(star){
  const panel=$('itinerary');
  const controls='<div class="actions">'+button('Plan to '+star.name,'plan-mode','target')+
    button('Plan home','plan-mode','home',state.home?'':'Found a homebase first.')+'</div>';
  if(!itinerary){panel.innerHTML=controls;return;}
  const home=itinerary==='home'?F.planner.homePlan(state):null;
  const steps=home?home.steps:F.planner.plan(state,star.id);
  let list=!steps?'<p class="detail-note">No known path with this range and fuel. Survey possible fuel stops or change your fit.</p>':
    steps.length?'<ol>'+steps.map(step=>'<li>'+(
      step.kind==='jump'?'Jump to <b>'+step.name+'</b> · '+step.ly.toFixed(1)+' ly · '+step.fuel+' fuel · '+step.left+' left'+
        (step.depot?' · Refuel available':step.scoop?' · Fuel source known':''):
      step.kind==='scoop'?(step.scan?'Survey, then ':'')+'collect fuel at <b>'+step.name+'</b> · '+step.source:
        'Refuel at <b>'+step.name+'</b>'+(step.dock?' · Land at homebase':''))+'</li>').join('')+'</ol>':
        '<p class="detail-note">Already at '+(home?home.arrival:star.name)+'.</p>';
  if(steps&&home?.instructions)list+='<p class="detail-note">'+home.instructions+'</p>';
  panel.innerHTML=controls+list;
}
const stellarGroups = Object.freeze({
  'Yellow dwarf': 'Main-sequence star', 'Red dwarf': 'Main-sequence star', 'Blue giant': 'Main-sequence star',
  'Orange giant': 'Evolved star', 'Red supergiant': 'Evolved star', 'Blue supergiant': 'Evolved star',
  'Wolf–Rayet': 'Evolved star', 'Brown dwarf': 'Substellar object', Protostar: 'Young star',
  'White dwarf': 'Stellar remnant', 'Black dwarf': 'Stellar remnant',
  'Neutron star': 'Compact object', Magnetar: 'Compact object', Pulsar: 'Compact object', 'Black hole': 'Compact object'
});

function renderChart() {
  const here=F.originFor(state);
  const record=F.recordAt(state.seed,selected)||here;
  const surveyed = surveyedAt(record.id);
  const star = surveyed ? worldStore.surveyed(state.seed,record) : record;
  const atTarget = here.id === star.id;
  const identified = state.deepScans?.[star.id];
  const classification = surveyed ? star.type : identified || stellarGroups[star.type] || 'Special system';
  const showPulsarAudio = (surveyed || identified) && star.type === 'Pulsar';
  const arrivals=(state.passengerGroups||[]).filter(group=>group.target===star.id);
  const quickArrivals=(state.passengerGroups||[]).filter(group=>F.quickRescueTarget(state,group)===star.id);
  const dropping=arrivals.reduce((sum,group)=>sum+group.people,0);
  const quote = atTarget ? null : F.jumpQuote(state, star.id);
  const cloud = F.localNebula(state.seed,state.galaxy,state.sector,here);
  const selectedCloud = F.localNebula(state.seed,state.galaxy,state.sector,star);
  $('position').textContent = 'At ' + here.name + ' · ' + (F.debugJumps(state) ? 'Unlimited jump range' : F.range(state) + ' ly jump range') + (cloud ? ' · ' + cloud.name : '');
  $('debug-coordinate-jump').hidden = !F.debugJumps(state) || !F.isMorrow(state.galaxy, state.sector);
  $('routes').innerHTML = [-1, 1].map(direction => {
    const route = F.route(state, direction);
    if (!F.galaxies[route.galaxy]) return '';
    const title = F.isMorrow(route.galaxy, route.sector) ? 'Return to Morrow' : F.sectors[route.sector];
    const reason = state.battle ? 'Finish the engagement or disengage first.' : route.error;
    return button(title + '<small>' + route.ly + ' ly · ' + route.fuel + ' fuel' +
      (reason ? '<br>' + reason : '') + '</small>', 'route', direction, reason);
  }).join('');
  renderItinerary(star);
  const planets = surveyed ? star.planets.map(planet => ({ planet, ...planetLogistics(star, planet, atTarget) })) : [];
  const planetActions = planets.filter(entry => entry.action && !entry.founding);
  const body = surveyed ? '<h3>' + star.planets.length + ' orbital ' + (star.planets.length === 1 ? 'body' : 'bodies') + '</h3>' +
    '<ul class="planets deposits planet-cards">' + planets.map(({ planet: p, status, founding, action }) => '<li class="planet-card"><figure><canvas class="planet-portrait" data-body-icon="' +
      p.type + '" data-body-key="' + star.id + '/' + p.name + '"' + (p.rings?' data-rings="'+p.rings+'"':'') +
      ' role="img" aria-label="' + p.name + ', ' + p.type + (p.rings?', ringed':'') + '"></canvas></figure>' +
      '<div class="planet-card-details"><div><strong>' + p.name + (p.type === 'Gas giant' ? ' ' + fuelSymbol : '') +
      '</strong><small>' + p.type + '</small>' + (p.rings?'<small class="life-mark">'+(p.rings==='broad'?'Broad rings':'Faint rings')+'</small>':'') +
      (p.life ? '<small class="life-mark">' + p.life + ' life detected</small>' : '') + '</div>' +
      '<div><small>' + (materials(p.deposit) || 'No recoverable deposits') + '</small>' +
      (status ? '<small class="life-mark">' + status + '</small>' : '') + (founding ? action : '') + '</div></div></li>').join('') +
    (materials(star.debris) ? '<li><strong>Debris field</strong><span>' + materials(star.debris) + '</span></li>' : '') + '</ul>' +
    (star.companions.length ? '<p class="detail-note companions">Companions · ' + star.companions.map(c => c.type + ' (' + mass(c) + ' M☉)').join(' · ') + '</p>' : '') :
    '<h3>Survey pending</h3><p class="detail-note">' + (atTarget ? 'Tune the spectrum to reveal planets, companions, and contacts.' :
      'A local survey reveals planets, companions, and contacts.') + '</p>';
  const jumpReason=quote?(state.battle?'Finish the engagement first.':quote.error):'';
  const jumpAction=quote?button('Jump to '+star.name,'jump',star.id,jumpReason,'class="primary system-jump"'):'';
  const deepError=atTarget||surveyed||identified?'':F.deepQuote(state,star.id);
  $('mobile-system').innerHTML='<button class="mobile-system-heading" id="mobile-details" aria-expanded="'+mobileDetails+
    '" aria-controls="inspect"><strong>'+star.name+'</strong><span>'+
    classification+' · '+(quote?quote.ly.toFixed(1)+' ly · '+quote.fuel+' fuel':'Current system')+' · Details</span></button><div class="mobile-actions">'+
    (atTarget?(surveyed?'':button('Scan system','mobile-scan','','','class="primary"')):jumpAction+
      (!surveyed&&!identified?button('Deep Scan','puzzle-open','deep',deepError):''))+'</div>'+
    (jumpReason?'<small>'+jumpReason+'</small>':'');
  $('chart').classList.toggle('mobile-details-open',mobileDetails);
  if (pulsarListening && (!showPulsarAudio || pulsarListening !== star.id ||
      (matchMedia('(max-width:680px)').matches && !mobileDetails))) stopPulsarListening();
  let action='', note = '';
  if (atTarget && (star.depot || logistics.docked(state))) {
    action = button('Refuel', 'refuel', '', state.scoop ? 'Fuel collection in progress.' : state.fuel === F.capacity(state) ? 'Tank full.' : '', 'class="primary"') +
      (logistics.docked(state)?button('Unload ship','base-unload','',logistics.hasCargo(state)?'':'Cargo hold is empty.')+
        button('Open ship fitting', 'fitting', ''):'');
    note = logistics.docked(state)?'Home dock · refuel, unload, and refit.':'Public depot · refuel.';
  } else if (!atTarget) {
    if (!surveyed && !identified && puzzle?.mode !== 'deep') {
      const deepError = F.deepQuote(state, star.id);
      action += button('Deep Scan primary', 'puzzle-open', 'deep', deepError);
      if (deepError) note = deepError;
    }
  }
  if (atTarget&&surveyed&&!star.depot&&!state.battle) {
    const salvage=F.salvageQuote(state,star);
    const reason=salvage.error||logistics.cargoError(state,salvage.amounts);
    action=(action||'')+button('Recover salvage','mine','',reason,logistics.docked(state)?'':'class="primary"');
    note=[note,salvage.error||('Available · '+materials(salvage.amounts)+(reason?' · '+reason:''))].filter(Boolean).join(' ');
    if (state.cargoDrops[star.id]) action=(action||'')+button('Recover left-behind cargo','base-drop','',logistics.cargoError(state,state.cargoDrops[star.id]));
    if (state.cargo.items.tools&&!state.toolSites?.includes(star.id)) action=(action||'')+button('Use tool kit','base-tool','');
  }
  if(atTarget&&!state.battle&&state.contract?.id==='delivery'&&state.contract.target===star.id&&state.cargo.items.parcel){
    action=(action||'')+button('Deliver sealed parcel','contract-deliver','');
  }
  const faintFound = (state.faintScans || []).includes(star.id);
  const hiddenSignal = signal => !faintFound && F.faintSignal(signal) && !(state.investigated || []).includes(signal.id);
  const revealed = surveyed ? star.signals.filter(signal => !hiddenSignal(signal)) : [];
  const hasFaint = surveyed && star.signals.some(hiddenSignal);
  const scanPanel = !state.battle && atTarget && !surveyed ? spectrumPanel(star, 'scan') :
    !state.battle && puzzle?.mode === 'deep' ? deepPanel(star) : '';
  const signals = surveyed && (revealed.length || hasFaint) ? '<div class="signal-list"><h3>Detected signals <span>' + revealed.length + '</span></h3>' +
    revealed.map((signal, index) => {
      const done = (state.investigated || []).includes(signal.id);
      const remote = signal.life === 'Territorial';
      const offer = atTarget && !state.battle ? state.rescueOffers?.[signal.id] : null;
      const active = !offer && puzzle?.mode === 'contact' && puzzle.id === signal.id;
      const scene = F.signalBackdrop(state.seed, star, signal);
      const setting = scene.setting === 'surface' ? scene.body.type + ' surface' :
        'Space near ' + scene.body.name + (scene.cloud ? ' · ' + scene.cloud.name : '');
      return '<article class="contact-card"><figure><canvas id="signal-art-' + index + '" role="img" aria-label="' + signal.name + ' · ' +
        setting + '"></canvas><figcaption>' + setting + '</figcaption></figure><div class="signal-row"><div><strong>' +
        signal.name + '</strong><p>' + signal.site + ' · ' + puzzleLabels[F.signalMode(signal)] +
        (remote ? ' · Aggressive · Probe costs 1 crystal' : '') + '</p><p>' + materials(signal.reward) + '</p></div>' +
        (done ? '<span class="signal-done">Logged</span>' : atTarget && !state.battle && !active && !offer ? button(signal.action, 'signal-open', signal.id,
          remote && state.cargo.materials[1] < 1 ? 'A remote probe requires 1 crystal aboard.' :
            signal.kind==='rescue'?'':logistics.cargoError(state,remote?[0,-1,signal.reward[2]]:signal.reward)) : '') + '</div>' +
        (offer ? rescueDecision(offer) : active ? contactPanel(signal) : '') + '</article>';
    }).join('') + (hasFaint ? '<p class="detail-note">Faint interference detected.</p>' +
      (atTarget && !state.battle ? puzzle?.mode === 'faint' ? spectrumPanel(star, 'faint') :
        '<div class="actions">' + button('Tune faint signal', 'puzzle-open', 'faint') + '</div>' : '') : '') + '</div>' : '';
  let combat = '';
  if (surveyed && star.encounter) {
    const cleared = (state.victories || []).includes(star.id);
    if (cleared) combat = '<div class="combat"><strong>Patrol cleared</strong></div>';
    else {
      const enemy = F.opponents[star.encounter];
      const battle = atTarget && state.battle;
      const tracked = (state.patrolsTracked || []).includes(star.id);
      const weapons=F.modules.layout(state).weapons;
      const shield=F.modules.stats(state).shield;
      const shots=weapons.map((tier,point)=>tier===null?'':button('Fire '+F.weapons[tier].name+
        (weapons[0]===weapons[1]?' · '+(point+1):''),'fire',point)).join('')+
        (weapons.every(tier=>tier!==null)?button('Fire both hardpoints','fire','all','','class="primary"'):'');
      combat = '<div class="combat"><h3>' + star.encounter + ' patrol</h3><p class="detail-note">Weak to ' + enemy.weak +
        ' · resists ' + enemy.resist + '</p>' + (battle ?
          '<div class="battle-meter"><label>Hull <strong>' + battle.hull + '/'+F.modules.stats(state).hull+'</strong><progress max="'+F.modules.stats(state).hull+'" value="' + battle.hull +
          '"></progress></label><label>Patrol hull <strong>' + battle.hp + '/' + enemy.hp + '</strong><progress max="' + enemy.hp +
          '" value="' + battle.hp + '"></progress></label>'+
          (shield?'<label class="shield-meter">Shields <strong>'+(battle.shield??shield)+'/'+shield+'</strong><progress max="'+
            shield+'" value="'+(battle.shield??shield)+'"></progress></label>':'')+'</div><p class="detail-note">Turn ' + battle.turn + ' · ' +
          (battle.turn % 3 === 0 ? 'Heavy strike incoming' : 'Normal strike incoming') + (battle.focused ? ' · Shot charged' : '') +
          '</p><div class="actions">' + shots +
          button(shield?'Guard · recharge shields':'Guard and charge', 'guard', '') + button('Disengage', 'retreat', '') + '</div>' :
          atTarget && !state.battle ? tracked ? '<div class="actions">' +
            button('Engage patrol', 'engage', '', state.scoop ? 'Fuel collection in progress.' : state.weapon===null?'Install a weapon first.':'') + '</div>' :
            puzzle?.mode === 'patrol' ? contactPanel(F.patrolSignal(star), true) :
              '<div class="actions">' + button('Track patrol', 'puzzle-open', 'patrol') + '</div>' : '') + '</div>';
    }
  }
  const multiplicity = ['Single', 'Binary', 'Triple'][star.companions.length];
  $('inspect').innerHTML = '<div class="mobile-sheet-bar mobile-only"><button id="mobile-close">Back to map</button></div><div class="system-inspection"><div class="system-visual"><div class="inspect-head"><div class="eyebrow">' + (atTarget ? 'Current position' : surveyed ? 'Surveyed system' : 'Unsurveyed system') +
    '</div><div class="system-title"><h2>' + star.name + '</h2></div><p>' + (surveyed ? multiplicity + ' · ' + [star.type, ...star.companions.map(companion => companion.type)].join(' + ') + (star.depot ? ' · Depot' : '') :
      identified ? identified + ' · Primary identified remotely' : classification) +
    ((surveyed || identified) && F.primaryFuelSource(star,F.modules.stats(state).scoop) ? ' ' + fuelSymbol : '') +
    '</p>' + (surveyed && compactMotionType(star.type)==='disk' ? '<p class="detail-note">' +
      (blackHoleActive(star) ? 'Active · Accretion disk' : 'Inactive · No accretion disk') + '</p>' : '') + (showPulsarAudio
      ? '<p class="detail-note">' + (pulsarPeriod(star.id) < 20 ? 'Millisecond pulsar' : 'Pulsar') +
        ' · Spin period ' + pulsarPeriod(star.id) + ' ms</p><button id="listen-pulsar" type="button" data-system="' + star.id + '" aria-pressed="false">Listen to pulsar</button>' : '') + (surveyed&&star.disk?'<p class="ring-note">Circumstellar debris disk</p>':'') +
    (selectedCloud?'<p class="nebula-note">'+selectedCloud.name+' · '+selectedCloud.type+'</p>':'') +
    (dropping?'<p class="detail-note">'+dropping+' '+(dropping===1?'survivor requests':'survivors request')+' a stop here.</p>':'') +
    '<div class="stats"><div><small>System mass</small>' + mass(star) + ' M☉</div><div><small>Distance</small>' +
    (quote ? quote.ly.toFixed(1) : '0') + ' ly</div><div><small>Jump fuel</small>' + (quote ? quote.fuel : '—') +
    '</div></div>' + '</div><div class="system-art"><canvas id="system-art" role="img" aria-label="' +
    (surveyed ? star.type + ' and ' + star.planets.length + ' planetary orbits' : identified ? identified + ' primary' : 'Survey pending') +
    '"></canvas><span class="art-caption">' + (surveyed ? 'Orbital plane · schematic' : identified ? 'Deep Scan · Primary' : 'Long-range mass reading') +
    '</span></div>' + (surveyed ? '<div class="system-planets">' + body + '</div>' : '') + '</div><div class="inspect-body">' + (jumpAction ? '<div class="actions">' + jumpAction + '</div>' : '') +
    (jumpReason ? '<p class="detail-note">' + jumpReason + '</p>' : '') +
    (dropping && atTarget && !state.battle ? '<div class="actions">' + button('Drop off survivors · full bounty', 'passenger-drop', 'full') + '</div>' : '') +
    (quickArrivals.length && atTarget && !state.battle ? '<div class="actions">' + button('Drop off survivors · quick bounty', 'passenger-drop', 'quick') + '</div>' : '') +
    (surveyed ? renderSystemSites(star) : '') + scanPanel + (surveyed ? '' : body) + (state.battle ? (atTarget ? '' : '<p class="detail-note">Engagement in progress at ' + here.name +
      '.</p><div class="actions">' + button('Return to engagement', 'select', here.id) + '</div>') :
      (action ? '<div class="actions">' + action + '</div>' : '')+(note?'<p class="detail-note">'+note+'</p>':'')) +
    (atTarget && surveyed ? fuelPanel(star) : '') +
    (planetActions.length ? '<section class="planet-actions"><h3>Planet operations</h3>' + planetActions.map(({ planet, action }) =>
      '<div><strong>' + planet.name + '</strong>' + action + '</div>').join('') + '</section>' : '') + signals + combat + '</div></div>';
  renderMap();
  updatePulsarControl();
  systemArt(star, surveyed);
  renderSurveyArt(star, revealed);
}

function shipArt() {
  const { ctx, width, height } = canvas('ship-art');
  const job = state.scoop;
  const scale = Math.min(width / 440, height / 310) * (job ? .76 : 1);
  backdrop(ctx, width, height, 72, 'pathfinder');
  if (job) {
    const radius = Math.min(width * .26, height * .30);
    paintBody(ctx, width / 2, height * .95, radius, job.type, job.name,job.rings);
    const stream = ctx.createLinearGradient(0, height * .57, 0, height * .86);
    stream.addColorStop(0, '#87effad1');
    stream.addColorStop(1, '#87effa05');
    sketch(ctx, [[width*.494,height*.56],[width*.506,height*.56],[width*.565,height*.85],[width*.435,height*.85]], stream);
  }
  ctx.translate(width / 2, height * (job ? .33 : .5));
  ctx.scale(scale, scale);
  ctx.lineWidth = 1.4;
  function shape(points, fill, stroke) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.stroke();
  }
  shape([[-19,-45],[-83,29],[-105,86],[-33,64],[0,88],[33,64],[105,86],[83,29],[19,-45]], '#263858', '#728cb5');
  shape([[0,-121],[-21,-77],[-36,35],[-20,83],[20,83],[36,35],[21,-77]], '#7d93b3', '#c1d6ec');
  shape([[0,-77],[-13,-43],[-12,-15],[12,-15],[13,-43]], '#25306a', '#b7c9ff');
  for (const side of [-1, 1]) {
    const center = side * 49;
    shape([[center - 10,11],[center + 10,11],[center + 15,64],[center - 15,64]], '#394e70', slot === 'power' ? '#ffc68c' : '#8aa4c7');
  }
  shape([[-16,41],[16,41],[22,90],[-22,90]], '#314669', slot === 'drive' ? '#ffc68c' : '#8aa4c7');
  glow(ctx, 0, 96, 43 + state.drive * 4, '#78cfff75');
  shape([[-16,82],[16,82],[12,95],[-12,95]], '#9bdfff', '#abd6ff');
  for (const side of [-1, 1]) {
    const center = side * 74;
    shape([[center - 6,38],[center - 4,15],[center + 4,15],[center + 6,38]], '#485e80',
      slot === 'weapon' ? '#ffc68c' : '#8aa4c7');
  }
  if (slot==='scoop'&&F.modules.stats(state).scoop!==null) {
    shape([[-11,-80],[0,-107],[11,-80],[0,-86]],'#657b99','#ffc68c');
  }
  ctx.font = '14px system-ui';
  ctx.fillStyle = '#dce7ff';
  ctx.textAlign = 'center';
  if (!job) ctx.fillText('PATHFINDER', 0, 130);
}

function renderShip() {
  const M=F.modules, fit=M.layout(state), stats=M.stats(state);
  const activeName=state.home?.ships.find(ship=>ship.id===state.activeShip)?.name||'Pathfinder';
  const selectedModule=fit.grid.find(item=>M.covered(item).includes(fitCell));
  const grid=Array.from({length:stats.cells},(_,i)=>{
    const item=fit.grid.find(item=>M.covered(item).includes(i));
    if(item&&item.at!==i)return '';
    const width=item?M.covered(item).length:1;
    return button(item?'<b>'+M.specs[item.kind][item.tier].name+'</b><small>'+M.categories[item.kind]+'</small>':'<span>+</span>',
      'fit-select',i,'','class="fit-cell '+(item?'fitted '+item.kind:'empty')+'" aria-label="'+
      (item?M.specs[item.kind][item.tier].name:'Empty cell '+(i+1))+'" aria-pressed="'+(selectedModule?selectedModule.at===i:fitCell===i)+
      '" style="grid-column:'+(i%4+1)+' / span '+width+';grid-row:'+(Math.floor(i/4)+1)+'"');
  }).join('');
  const hardpoints=fit.weapons.map((tier,point)=>button('<small>Hardpoint '+(point+1)+'</small><b>'+
    (tier===null?'Empty':F.weapons[tier].name)+'</b>',
    'fit-point',point,'','class="hardpoint" aria-pressed="'+(slot==='weapon'&&fitPoint===point)+'"')).join('');
  const availability=logistics.fittingError(state);
  const mounted=fit.weapons[fitPoint];
  const offers=M.specs[slot].map((item,tier)=>{
    const target=slot==='weapon'?String(fitPoint):slot+'/'+(selectedModule?.at??fitCell);
    const type=slot==='weapon'?'module-mount':'module-install';
    const quote=M.quote(state,{type,target,tier});
    const stored=state.home?.moduleStock?.[slot+'/'+tier]||0;
    const fields=slot==='weapon'?[item.type,item.draw?item.draw+' power':'1 item slot for ammo']:
      slot==='power'?[item.output+' power',item.capacity+' fuel as sole cell']:
      slot==='drive'?[item.range+' ly base range',item.draw+' power',item.size+'×1']:
      slot==='cargo'?['2×1','+4 item slots','+50% base material capacity','1 ship component'] :
      slot==='passenger'?['2×1','1 power','+50 seats']:
      slot==='shield'?['1×1',item.draw+' power',item.shield+' shield','+'+item.recharge+' on guard']:
      slot==='survey'?['1×1',item.draw+' power','+'+(tier+1)*6+' ly Deep Scan','Less nebula interference']:
      [item.footprint.join('×'),item.draw+' power',...Object.entries(item.harvestRates).map(([kind,rate])=>F.harvestProfiles[kind].name+' '+rate+'×')];
    return '<div class="module"><div><h3>'+item.name+'</h3><p>'+fields.join(' · ')+'</p>'+
      (stored?'<p>'+stored+' in home storage</p>':item.cost.some(Boolean)?'<p>'+materials(item.cost)+'</p>':'')+reasonText(quote.error)+'</div>'+
      button(slot==='weapon'?'Mount':'Install',type,target,quote.error,'data-tier="'+tier+'"')+'</div>';
  }).join('');
  const moveTarget=moving===null?'':moving+'/'+(selectedModule?.at??fitCell);
  const moveIssue=moving===null?'':M.quote(state,{type:'module-move',target:moveTarget}).error;
  const controls=slot==='weapon'&&mounted!==null?'<div class="actions">'+
    button('Unmount','module-unmount',fitPoint,M.quote(state,{type:'module-unmount',target:fitPoint}).error)+'</div>':
    moving!==null?'<div class="actions">'+button('Place module here','module-move',moveTarget,moveIssue)+button('Cancel move','fit-cancel','')+
      '</div>'+reasonText(moveIssue):
    selectedModule?'<div class="actions">'+button('Move module','fit-move',selectedModule.at,availability|| (state.scoop?'Finish fuel collection before refitting.':''))+
      button('Remove module','module-remove',selectedModule.at,M.quote(state,{type:'module-remove',target:String(selectedModule.at)}).error)+'</div>':'';
  const cargo='<h3>Material holds</h3><div class="cargo">'+F.resources.map((name,i)=>
    '<div class="cargo-card"><span>'+name+'</span><strong>'+state.cargo.materials[i]+'/'+stats.limits[i]+'</strong></div>').join('')+
    '</div><h3>Item cargo · '+logistics.occupied(state)+'/'+stats.slots+' slots</h3><div class="cargo-items">'+
    ([...Object.entries(logistics.items).filter(([id])=>state.cargo.items[id]>0).map(([id,name])=>state.cargo.items[id]+' '+name.toLowerCase()),
      ...(stats.ammo?[stats.ammo+' ammunition slot'+(stats.ammo===1?'':'s')+' reserved']:[])].map(item=>'<span>'+item+'</span>').join('')||'No items aboard.')+'</div>';
  const repairCost=Math.ceil((stats.hull-state.hullHP)/4);
  $('ship').innerHTML='<div class="fitting"><div class="panel ship-stage"><h2>'+activeName+'</h2><p class="subtle">'+
    F.logistics.hulls[state.hull].role+' · '+stats.range+' ly jump range · '+state.fuel+'/'+stats.fuel+' fuel · '+state.hullHP+'/'+stats.hull+' hull</p>'+
    (repairCost>0?'<div class="actions">'+button('Repair hull · '+repairCost+' alloy','base-repair','',
      logistics.dockError(state)||(state.resources[0]<repairCost?'Not enough homebase alloy.':''))+'</div>':'')+'<canvas id="ship-art" role="img" aria-label="'+
    (state.scoop?'Pathfinder collecting fuel at '+state.scoop.name:'Pathfinder module schematic')+'"></canvas>'+
    (state.scoop?scoopPanel():'')+cargo+'<h3>People aboard · '+F.peopleAboard(state)+'/'+stats.people+
    '</h3><p class="subtle">1 pilot</p>'+state.passengerGroups.map(group=>'<p class="detail-note">'+group.people+
      (group.people===1?' survivor':' survivors')+' · Drop off at '+group.name+' · '+group.ly.toFixed(1)+' ly from pickup</p>').join('')+
    '</div><div class="panel fits"><h2>Module fitting</h2><p class="subtle">'+
    (logistics.docked(state)?'Landed at homebase.':'Land at homebase to change fittings.')+'</p><div class="power-readout"><strong>'+
    stats.draw+'/'+stats.supply+' power</strong><span>'+fit.grid.flatMap(M.covered).length+'/'+stats.cells+' grid cells'+
    (stats.shield?' · '+stats.shield+' shields':'')+'</span></div><p class="subtle">'+stats.capabilities.join(' · ')+'</p><div class="fit-grid">'+grid+
    '</div><div class="hardpoint-row">'+hardpoints+'</div><div class="slot-picker fit-categories">'+Object.entries(M.categories).map(([id,name])=>
      button(name,'slot',id,'','aria-pressed="'+(id===slot)+'"')).join('')+'</div><p class="subtle">'+
    (slot==='weapon'?'Selected hardpoint '+(fitPoint+1):moving!==null?'Select an open cell to move the module.':
      'Selected cell '+((selectedModule?.at??fitCell)+1))+'</p>'+controls+offers+'</div></div>';
  shipArt();
}
let atlasZoom = 'galaxy';
function morrowPosition(star) {
  const { galaxy, sector } = F.address(star.id);
  return F.isMorrow(galaxy, sector) ? F.worldPoint(star) : null;
}
const atlasScales = {
  bubble: {span:2350,bar:500}, position: {span:2350,bar:500},
  local: {span:500,bar:100}, close: {span:100,bar:20}
};
function galaxyArt() {
  const surface = canvas('galaxy-art');
  if (!surface) return;
  const { ctx, width, height } = surface;
  const galaxy = F.primaryGalaxy;
  const position = morrowPosition(F.originFor(state));
  const level = atlasScales[atlasZoom];
  const localView = Boolean(level);
  const center = atlasZoom === 'bubble' ? galaxy.bubble : level && position ? position : { x: 0, y: 0 };
  const scale = 0.88 * Math.min(width / (level?.span ?? galaxy.width), height / (level?.span ?? galaxy.height));
  const project = point => ({
    x: width / 2 + (point.x - center.x) * scale,
    y: height / 2 + (point.y - center.y) * scale
  });
  backdrop(ctx, width, height, 175, 'morrow-overview');
  ctx.save();
  ctx.strokeStyle = '#6f8ea31b';
  ctx.lineWidth = 1;
  for (let x = width / 2 % 32; x < width; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }
  for (let y = height / 2 % 32; y < height; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }
  const core = project({ x: 0, y: 0 });
  if (!localView) {
    const rx = galaxy.width * scale / 2, ry = galaxy.height * scale / 2;
    glow(ctx, core.x, core.y, ry * .72, '#9b6b4440');
    glow(ctx, core.x, core.y, ry * .27, '#eeb66d65');
    const dust = ['#d4ab8070', '#e9cbb091', '#91b2cb6a', '#a8a0d26c'];
    for (let i = 0; i < 4600; i++) {
      const roll = axis => F.random('morrow-dust/' + i + '/' + axis);
      const distance = Math.pow(roll('radius'), 1.65);
      const arm = (i % 5) * Math.PI * 2 / 5;
      const theta = arm + distance * 5.2 + (roll('spread') - .5) * (1.7 - distance);
      const x = core.x + Math.cos(theta) * rx * distance;
      const y = core.y + Math.sin(theta) * ry * distance;
      ctx.fillStyle = dust[i % dust.length];
      const size = roll('size') > .984 ? 2 : 1;
      ctx.fillRect(x, y, size, size);
    }
    galaxy.zones.forEach((zone, index) => {
      const zoneRadius = zone.edge;
      ctx.beginPath();
      ctx.ellipse(core.x, core.y, rx * zoneRadius, ry * zoneRadius, 0, 0, Math.PI * 2);
      ctx.strokeStyle = zone.color + '78';
      ctx.setLineDash(index === 3 ? [3, 5] : [1, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      const innerEdge = galaxy.zones[index - 1]?.edge ?? .05;
      const y = core.y - ry * (innerEdge + zoneRadius) / 2;
      ctx.textAlign = 'center';
      ctx.font = '600 11px system-ui';
      ctx.strokeStyle = '#0a101e';
      ctx.lineWidth = 4;
      ctx.strokeText(zone.name.toUpperCase(), core.x, y);
      ctx.fillStyle = '#e8e4de';
      ctx.fillText(zone.name.toUpperCase(), core.x, y);
    });
  }
  const bubbleRadius = Math.max(localView ? 1 : 4, galaxy.bubble.radius * scale);
  const bubble = project(galaxy.bubble);
  ctx.beginPath();
  ctx.arc(bubble.x, bubble.y, bubbleRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#bf7e3b2b';
  ctx.fill();
  ctx.strokeStyle = '#edb76e';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (bubble.x >= 0 && bubble.x <= width && bubble.y >= 0 && bubble.y <= height) {
    ctx.font = '650 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3bd83';
    ctx.fillText('MAIN BUBBLE',bubble.x,Math.min(height-26,bubble.y+bubbleRadius+16));
  }
  ctx.restore();

  if (position && (atlasZoom === 'local' || atlasZoom === 'close')) {
    const radius = Math.min(F.revealRange,Math.hypot(width,height)/2/scale);
    for (const star of F.visibleCatalog(state,position,radius,[position])) {
      if (star.id === state.location) continue;
      const point = project(F.worldPoint(star));
      disc(ctx,point.x,point.y,surveyedAt(star.id) ? 2 : 1.35,
        surveyedAt(star.id) ? F.classes[star.type] : '#a9bbd4');
    }
  }

  if (position) {
    const {x,y} = project(position);
    if (x >= 0 && x <= width && y >= 0 && y <= height) {
      const side = x < width-122 ? 1 : -1;
      const rise = y >= 34 ? -1 : 1;
      const shoulderY = y + rise*21;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(x + side*15,shoulderY);
      ctx.lineTo(x + side*33,shoulderY);
      ctx.strokeStyle = '#9bffe6';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '650 12px system-ui';
      ctx.textAlign = side > 0 ? 'left' : 'right';
      ctx.strokeStyle = '#09111c';
      ctx.lineWidth = 4;
      ctx.strokeText('You are here',x + side*38,shoulderY+4);
      ctx.fillStyle = '#abffea';
      ctx.fillText('You are here',x + side*38,shoulderY+4);
    }
  }
  const scaleLy = level?.bar ?? 50000;
  const barWidth = scaleLy * scale;
  const barX = width - barWidth - 18;
  const barY = height - 19;
  ctx.fillStyle = '#e9e9f4';
  ctx.fillRect(barX, barY, barWidth, 2);
  ctx.textAlign = 'right';
  ctx.font = '12px system-ui';
  ctx.fillText(scaleLy.toLocaleString('en-US') + ' LY', width - 18, barY - 5);
}
function renderAtlas() {
  const here = F.originFor(state);
  const position = morrowPosition(here);
  const coordinate = value => Math.round(value).toLocaleString('en-US');
  const location = position
    ? 'Current position: ' + here.name + ' · X ' + coordinate(position.x) + ' LY · Y ' + coordinate(position.y) + ' LY'
    : 'Pathfinder is outside the mapped starter region.';
  const selected = mode => String(atlasZoom === mode);
  const levels = [['galaxy','Galaxy'],['bubble','Main Bubble']];
  if (position) levels.push(['position','Current position'],['local','500 LY'],['close','100 LY']);
  $('atlas').innerHTML = '<div class="panel flight-atlas"><div class="panel-heading"><div><h2>Morrow galaxy</h2>' +
    '<p>' + location + '</p></div><div class="map-tools" role="group" aria-label="Galaxy map zoom">' +
    levels.map(([mode,label]) => '<button type="button" data-atlas-zoom="' + mode +
      '" aria-pressed="' + selected(mode) + '">' + label + '</button>').join('') +
    '</div></div><canvas id="galaxy-art" role="img"></canvas><div class="atlas-regions">' +
    '<div><strong>252,000 × 210,000 LY</strong><small>Coordinates measured from the galactic center</small></div>' +
    '<div><strong>Main Bubble</strong><small>1,000 LY across · Vane-Krupp Logistics</small></div><div><strong>360 million systems</strong><small>Generated on demand as pilots explore</small></div></div></div>';
  const buttons = $('atlas').querySelectorAll('[data-atlas-zoom]');
  const draw = () => {
    $('galaxy-art').setAttribute('aria-label', atlasZoom === 'bubble'
      ? 'Main Bubble detail with a 500 light-year scale. ' + location
      : atlasScales[atlasZoom] ? 'Current position detail, ' + atlasScales[atlasZoom].span + ' light-year zoom. ' + location
      : 'Morrow overview showing the off-center Main Bubble, Core and Inner Reach, Fringes, Deep Dark, and Outer Void. ' + location);
    galaxyArt();
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      atlasZoom = button.dataset.atlasZoom;
      for (const control of buttons) control.setAttribute('aria-pressed', selected(control.dataset.atlasZoom));
      draw();
    });
  }
  draw();
}

function renderLibrary() {
  const entries = (title, description, rows) => '<article class="panel fits"><h2>' + title + '</h2><p class="subtle">' + description +
    '</p><dl class="library-rows">' + rows.map(([name, text, reward]) => '<div><dt>' + name + '</dt><dd>' + text +
      (reward ? '<small>' + reward + '</small>' : '') + '</dd></div>').join('') + '</dl></article>';
  const planetNotes = {
    Rocky: 'Solid, mineral-rich worlds that can support hardy life.',
    'Ice world': 'Frozen surfaces can conceal liquid reservoirs.',
    'Gas giant': 'Atmospheric layers can contain unusual compounds.',
    'Ocean world': 'Water-covered worlds have the highest chance of life.',
    Desert: 'Dry worlds can hold exposed minerals and buried sites.',
    'Debris field': 'A source of salvage, including in systems with no planets.',
    'Barren / Airless': 'Cratered, low-gravity worlds suited to quiet outposts.',
    'Volcanic / Magma': 'Tidal heating or young tectonics expose heavy mineral deposits.',
    'Toxic / Greenhouse': 'Corrosive atmospheres contain volatile chemical compounds.',
    'Asteroid / Proto-belt': 'Dense mineral rings and unformed planetoids offer mining prospects.',
    'Anomalous / Ruin': 'Geometrically altered worlds bear possible pre-collapse or Fold traces.',
  };
  const library = $('library');
  const open = new Set([...library.querySelectorAll('details[open]')].map(section => section.id));
  const section = (id, name, content) => '<details class="panel library-section" id="library-' + id + '"' +
    (open.has('library-' + id) ? ' open' : '') + '><summary>' + name +
    '</summary><div class="library-layout">' + content + '</div></details>';

  const names = ['Bubble and Inner Reach','Fringes','Deep Dark','Outer Void'];
  const stellarNotes = {
    'Orange giant':'Corona tapping',
    'Brown dwarf':'L, T or Y class. Dim on charts. Gas giants offer emergency skimming.',
    'Red supergiant':'M Ia/Ib. High-output Corona tapping can damage the hull with a Corona Siphon.',
    'Blue supergiant':'O/B Ia+. Bright landmark with rapid Corona tapping.',
    'Black dwarf':'Cold remnant. Core siphoning with an Abyssal Tap.',
    'White dwarf':'Core siphoning with an Abyssal Tap.',
    'Protostar':'T Tauri class. Nebula-only. Crystal and exotics in surrounding debris.',
    'Wolf–Rayet':'Core siphoning from its exposed core.',
    'Pulsar':'Singularity tapping. Its pulses can reveal an additional scan contact.',
  };
  const columns = F.regionalStarOdds.map(weights => weights.reduce((sum, weight) => sum + weight, 0));
  const stars = '<article class="panel fits stellar-odds"><h2>Star types and regional odds</h2>' +
    '<p class="subtle">Percentages are normalized for eligible rolls inside nebulae. In clear space the generator skips protostars and redistributes their weight. Fixed depots, existing discoveries and special charts are separate.</p>' +
    '<div class="stellar-odds-scroll"><table><thead><tr><th scope="col">Primary object</th>' +
    names.map(name => '<th scope="col">' + name + '</th>').join('') + '</tr></thead><tbody>' +
    F.regionalStarTypes.map((type,index) => '<tr><th scope="row">' + type + '</th>' +
      F.regionalStarOdds.map((weights, region) => '<td>' + (weights[index] * 100 / columns[region]).toFixed(2) + '%</td>').join('') +
      '</tr>').join('') + '</tbody></table></div></article>' +
    entries('Stellar navigation and fuel', 'Landmarks, compact remnants, and fuel sources to look for.', Object.entries(stellarNotes)) +
    entries('Special charts', 'These objects are found at fixed charts outside the standard random rolls.', [
      ['Supermassive black hole','Singularity tapping'],
      ['Quasar','Singularity tapping · high fuel yield, exotic sample and hull stress'],
      ['Accreting black hole','Microquasar · Singularity tapping, hull stress and a chance of exotics'],
      ['Thorne–Żytkow object','Corona tapping and Singularity tapping at a separate compact core'],
      ['Binary black hole','Inspiral pair · Singularity tapping and a gravitational echo'],
      ['Rogue system','Starless system with one gas giant for skimming and two frozen worlds'],
    ]);
  const planets = entries('Planets and deposits', 'Survey a system to see what is actually available.', Object.entries(F.planetTypes).map(([name, weights]) =>
      [name, planetNotes[name], weights.map((weight, i) => weight ? F.resources[i] : '').filter(Boolean).join(' · ') +
        ' · ' + Math.round(F.lifeChance[name] * 100) + '% life chance']));
  const bodyOdds = '<article class="panel fits stellar-odds"><h2>Orbital body generation</h2>' +
    '<p class="subtle">Base odds per orbital slot. The generator multiplies these weights by the region adjustments below, then normalizes them. Fixed and previously explored charts retain their bodies.</p>' +
    '<div class="stellar-odds-scroll"><table><thead><tr><th scope="col">Body type</th>' +
    F.bodyFamilies.map(family => '<th scope="col">' + family.name + '</th>').join('') + '</tr></thead><tbody>' +
    F.bodyTypes.map((type,index) => '<tr><th scope="row">' + type + '</th>' +
      F.bodyFamilies.map(family => '<td>' + family.odds[index].toFixed(2) + '%</td>').join('') + '</tr>').join('') +
    '</tbody></table></div></article>' +
    entries('Regional body modifiers', 'These factors apply before normalizing the body odds.', F.bodyRegionWeights.map((weights,index) =>
      [names[index], Object.entries(weights).map(([type,multiplier]) => type + ' ×' + multiplier).join(' · ')])) +
    entries('Bodies per system', 'Empty rolls have a 90% chance to produce a debris field.', F.bodyFamilies.map(family =>
      [family.name, family.count.join('–') + ' bodies before fallback']));
  const life = entries('Life and biosignatures', 'Biological research yields exotics. Territorial life requires a remote probe.', Object.entries(F.lifeTypes)
      .map(([name, info]) => [name, info.description, materials(info.reward)]));
  const signals = entries('Signals and secrets', 'Investigate individual sites after a system scan.', Object.values(F.signalTypes)
      .map(info => [info.name, info.action, materials(info.reward)]));
  const scanners = entries('Scanner modes', 'Routine surveys and contact investigations use the same console.', [
      ['Spectrum tuning', 'Find a coherent frequency for the system survey or a faint contact.'],
      ['Probe triangulation', 'Cross two probe bearings to locate wrecks and caches.'],
      ['Echo tracking', 'Lock two directional returns to follow biosignatures or patrols.'],
      ['Signal reconstruction', 'Join overlapping strips to decode beacons and anomalies.'],
      ['Deep Scan', 'Match spectral lines to classify a primary object up to ' + F.deepScanner.range + ' ly away.'],
    ]);
  const fuel = entries('Fuel collection', 'Survey the system before collecting fuel. Fitted modules determine available methods and speed.', [
      ['Gas skimming', 'Collect hydrogen from a gas giant’s upper atmosphere.', 'Field Skimmer · 3 minutes at baseline'],
      ['Corona tapping', 'Collect fuel from an O, B, A, F, G, K or M class primary.', 'Corona Siphon · 2 minutes at baseline'],
      ['Core siphoning', 'Collect fuel from a white dwarf.', 'Abyssal Tap · 3 minutes at baseline'],
      ['Singularity tapping', 'Collect fuel from a black hole, magnetar or neutron star.', 'Abyssal Tap · 4 minutes at baseline'],
    ]);
  const exotics = entries('Exotics', 'Rare material brought back from biosignatures, anomalies, and deeper salvage.', [
      ['Ship upgrades', 'Used in advanced drives, larger fuel cells, cargo racks, and advanced hulls.'],
      ['Infrastructure', 'Used for shipyards, trade berths, packed depots, research facilities, and beacon upgrades.'],
      ['Deep-field searches', 'Each Deep Scanner search requires 3 exotics and returns 5.'],
    ]);
  const rings = entries('Rings and debris disks', 'Prototype odds guided by observations. Actual frequencies outside our Solar System are uncertain.', [
      ['Gas giants', '82% have visible rings in FRONTIER, including 18% with broad rings.'],
      ['Solid and ocean worlds', 'Visible rings are rare, ranging from 0.3% on ocean worlds to 2% on ice worlds.'],
      ['Stars', 'Some surveyed stars have a circumstellar debris disk. The yellow-dwarf setting is 15%.'],
    ]);
  const nebulae = entries('Nebulae', 'Rare dust and gas clouds can interfere with scans.', F.nebulaTypes.map(type => [type.name, type.detail]).concat([
      ['Threnody Nebula', 'Morrow · Main Bubble · 15 ly around Threnody', 'Guaranteed anomaly at Threnody']
    ]));
  const standing = entries('Pilot standing', 'Frontier Standing measures your reliability. Faction reputation affects port prices and access.', [
    ['Frontier Standing', (state.frontierStanding ?? 50) + ' / 100'],
    ...Object.entries(F.factionNames).map(([id,name]) =>
      [name, (state.factionReputation?.[id] ?? 0) + ' reputation'])
  ]);
  const sites = entries('Settlements, outposts and stations', 'Survey a system to identify its local sites. Passenger transfer, supported refueling and basic repairs are available.', 
    Object.values(F.siteDefinitions).map(([name,category]) => [name,category.replaceAll('_',' ')]));
  const leads = entries('Rescue intelligence', 'Coordinates are relative to Morrow’s galactic center.',
    (state.rescueIntel || []).map(lead=>[F.recordAt(state.seed,lead.system)?.name || 'Unknown signal','X '+Number(lead.x)+' LY · Y '+Number(lead.y)+' LY']));

  library.innerHTML = '<div class="library-sections">' +
    section('exploration', 'Exploration', stars + planets + bodyOdds + nebulae + rings + sites + ((state.rescueIntel||[]).length ? leads : '')) +
    section('factions', 'Factions', standing + FrontierDossiers.library()) +
    section('scanning', 'Scanning and signals', scanners + signals + life) +
    section('fuel', 'Fuel and harvesting', fuel) +
    section('resources', 'Resources and upgrades', exotics) + '</div>';
}

function renderMissions() {
  const claimed=state.missionClaims||[];
  const complete=F.campaignComplete(state);
  const contract=state.contract;
  const offers=contract?F.contracts.offers.filter(offer=>offer.id===contract.id):F.contracts.offers;
  const board='<h2 class="contracts-heading">Local contracts</h2><p class="subtle">Pick up one contract at homebase. Return to collect the payout.</p><div class="mission-grid">'+
    offers.map(offer=>{
      const target=contract?.name||(['delivery','rescue'].includes(offer.id)?F.contracts.localTarget(state,offer.id)?.name:'');
      return '<article class="panel mission-card"><h3>'+offer.title+'</h3><p class="subtle">'+offer.detail+(target?' · '+target:'')+
        '</p><p class="detail-note">Reward · '+materials(offer.reward)+'</p><div class="actions">'+(contract?
          '<strong>'+Math.min(contract.progress,offer.goal)+'/'+offer.goal+'</strong>'+
          button('Collect payout','contract-claim','',contract.progress<offer.goal?'Contract unfinished.':logistics.dockError(state))+
          button('Abandon contract','contract-abandon',''):
          button('Accept contract','contract-accept',offer.id,F.contracts.quote(state,offer.id)))+'</div></article>';
    }).join('')+'</div>';
  $('missions').innerHTML='<div class="panel mission-header"><div class="eyebrow">Campaign</div><h2>Reach Vesper</h2>'+
    '<p>Establish a staffed supply line and survey your first system in Vesper.</p><p class="mission-status">'+
    (complete?'Campaign goal complete':(claimed.includes('trade')||F.missions.find(m=>m.id==='trade').progress(state)?'Supply line established':'Supply line pending')+
      ' · '+(claimed.includes('vesper')||F.missions.find(m=>m.id==='vesper').progress(state)>=2?'Vesper surveyed':'Vesper survey pending'))+
    '</p></div><div class="mission-grid">'+F.missions.map(mission=>{
      const redeemed=claimed.includes(mission.id);
      const progress=redeemed?mission.goal:Math.min(mission.goal,mission.progress(state));
      const reason=!state.home?'Found a homebase to receive supplies.':state.battle?'Finish the engagement first.':
        progress<mission.goal?'Complete the objective first.':'';
      return '<article class="panel mission-card"><h3>'+mission.title+'</h3><p class="subtle">'+mission.detail+'</p>'+
        '<div class="mission-progress"><progress max="'+mission.goal+'" value="'+progress+'" aria-label="'+mission.title+' progress"></progress>'+
        '<span>'+progress+'/'+mission.goal+'</span></div><p class="detail-note">Reward · '+materials(mission.reward)+'</p><div class="actions">'+
        (redeemed?'<span class="signal-done">Claimed</span>':button('Claim supplies','mission-claim',mission.id,reason))+'</div></article>';
    }).join('')+'</div>'+board+FrontierDossiers.render(state,F.surveys(state).map(id=>worldStore.surveyed(state.seed,F.recordAt(state.seed,id))));
}
function render() {
  if (view !== 'chart') stopPulsarListening();
  $('galaxy').textContent = F.galaxies[state.galaxy] + ' galaxy';
  const chartPosition = morrowPosition(F.originFor(state));
  $('sector').textContent = chartPosition ? F.regionName(chartPosition) : F.sectors[state.sector];
  const holdLimits = logistics.holdLimits(state);
  $('telemetry').innerHTML = '<span class="fuel"><span class="fuel-symbol" aria-hidden="true"></span> <strong>' + state.fuel + '/' + F.capacity(state) + '</strong> Fuel</span>' +
    F.resources.map((name, i) => '<span><strong>' + state.cargo.materials[i] + '/' + holdLimits[i] + '</strong> ' + name + '</span>').join('') +
    '<span><strong>'+logistics.occupied(state)+'/'+logistics.spaces(state)+'</strong> Item slots</span>'+
    button(F.debugFuel(state) ? 'Debug fuel on' : 'Debug fuel off', 'debug-fuel', '', '', 'aria-pressed="' + F.debugFuel(state) + '"') +
    button(F.debugJumps(state) ? 'Debug jumps on' : 'Debug jumps off', 'debug-jumps', '', '', 'aria-pressed="' + F.debugJumps(state) + '"') +
    (state.scoop ? '<span class="scoop-hud">' + fuelSymbol + ' <strong data-scoop-clock>' + scoopClock() + '</strong></span>' : '');
  renderPassengerHud();
  for (const tab of document.querySelectorAll('[data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  for (const id of ['chart', 'atlas', 'ship', 'homebase','missions','journal', 'library']) $(id).hidden = id !== view;
  if (view === 'chart') renderChart();
  if (view === 'ship') renderShip();
  if (view === 'homebase') renderHomebase();
  if (view === 'missions') renderMissions();
  if (view === 'atlas') renderAtlas();
  if (view === 'library') renderLibrary();
  if (view === 'journal') {
    $('journal').innerHTML = '<div class="journal-inner"><h2>Flight log</h2><p class="subtle">' + F.surveys(state).length +
      ' systems scanned · ' + state.mined.length + ' salvage sites recovered · ' + (state.investigated || []).length + ' signals investigated</p><ul class="log">' +
      state.log.map(entry => '<li class="' + entry.kind + '">' + entry.text + '</li>').join('') + '</ul></div>';
  }
}

async function puzzleAction(action, value) {
  if (action === 'puzzle-close') {
    const trigger = puzzle.mode === 'contact' ? 'signal-open' : 'puzzle-open';
    const triggerValue = puzzle.id ?? puzzle.mode;
    puzzle = null;
    renderChart();
    document.querySelector('[data-action="' + trigger + '"][data-value="' + triggerValue + '"]')?.focus();
    return true;
  }
  if (action === 'puzzle-open' || action === 'signal-open') {
    puzzle = action === 'puzzle-open' ? { mode: value } : { mode: 'contact', id: value };
  } else if (action === 'probe-ping') {
    puzzle.pings = Number(value);
  } else if (action === 'echo-aim') {
    puzzle.bearing = Number(value);
  } else if (action === 'echo-lock') {
    const record = F.originFor(state);
    const isPatrol = puzzle.mode === 'patrol';
    const signal = isPatrol ? F.patrolSignal(record) : worldStore.surveyed(state.seed,record).signals.find(signal => signal.id === puzzle.id);
    const task = F.signalPuzzle(state.seed, signal);
    puzzle.locks ??= [];
    const bearing = Number(value);
    if (bearing !== task.bearings[puzzle.locks.length]) {
      $('puzzle-status').textContent = 'Weak echo. Aim for a 100% return.';
      return true;
    }
    if (puzzle.locks.length) {
      change({ type: isPatrol ? 'track' : 'investigate', target: signal.id, proof: [puzzle.locks[0], bearing].join(',') });
      document.querySelector('[data-action=engage]')?.focus({ preventScroll: true });
      return true;
    }
    puzzle.locks.push(bearing);
  } else if (action === 'strip-add') {
    (puzzle.strips ??= []).push(Number(value));
  } else if (action === 'strip-undo') {
    puzzle.strips.pop();
  } else if (['probe-answer', 'strip-answer', 'deep-answer', 'scan', 'faint'].includes(action)) {
    const command = action === 'deep-answer' ? { type: 'deep', target: selected, proof: value } :
      action === 'scan' || action === 'faint' ? { type: action, frequency: Number($('frequency').value) } :
      { type: 'investigate', target: puzzle.id, proof: action === 'strip-answer' ? puzzle.strips.join(',') : value };
    if (await change(command)) {
      const next = $('inspect').querySelector('button:not(:disabled)');
      (next || $('node-' + selected))?.focus({ preventScroll: true });
    }
    return true;
  } else {
    return false;
  }
  renderChart();
  const keepFocus = document.querySelector('[data-action="' + action + '"][data-value="' + value + '"]:not(:disabled)');
  const panel = $('puzzle-status').closest('.scan-console');
  const next = keepFocus || panel.querySelector('input, button:not(:disabled)');
  next?.focus();
  if (action === 'echo-lock') $('puzzle-status').textContent = 'First bearing logged. Sweep again for the second return.';
  return true;
}
document.addEventListener('input', event => {
  const input = event.target;
  if (!input.matches('[data-spectrum]')) return;
  const frequency = Number(input.value);
  puzzle ??= { mode: input.dataset.spectrum };
  puzzle.frequency = frequency;
  const scan = F.spectrum(state, selected, spectrumMode(input.dataset.spectrum));
  const coherence = scan.strength(frequency);
  $('coherence').textContent = coherence + '% coherent';
  FlightAudio.play('tune', coherence);
  $('frequency-value').textContent = frequency;
  $('frequency-marker').style.left = frequency + '%';
});
$('debug-coordinate-jump').addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const target = F.debugDestination(state, Number(data.get('x')), Number(data.get('y')));
  if (!target || target.id === state.location) {
    $('feedback').textContent = target ? 'The nearest system is your current location.' : 'Choose coordinates inside Morrow.';
    return;
  }
  change({ type: 'jump', target: target.id });
});
document.addEventListener('click', async event => {
  const target = event.target.closest('button');
  if (!target) return;
  FlightAudio.unlock();
  if (target.id === 'sound-toggle') {
    FlightAudio.toggle();
    if (!FlightAudio.enabled) stopPulsarListening();
    renderSoundControl();
    updatePulsarControl();
    return;
  }
  if (target.id === 'cabin-toggle') {
    FlightAudio.toggleCabin();
    renderSoundControl();
    return;
  }
  if (target.id === 'listen-pulsar') {
    if (pulsarListening) stopPulsarListening();
    else {
      const id = target.dataset.system;
      if (FlightAudio.listenPulsar(pulsarPeriod(id),(performance.now()-stellarMotionEpoch)/1000)) pulsarListening = id;
      updatePulsarControl();
    }
    return;
  }
  if (target.dataset.passengerTarget) {
    const id = target.dataset.passengerTarget, controlId = target.id;
    passengerLock = passengerLock === id ? null : id;
    if (passengerLock) {
      selected = lockedPassengerTarget() || state.location;
      view = 'chart';
      puzzle = null;
      mobileDetails = false;
      window.scrollTo(0,0);
    }
    render();
    $(controlId)?.focus({ preventScroll: true });
    return;
  }
  if (target.dataset.view) {
    view = target.dataset.view;
    $('mobile-menu').hidden=true;
    $('mobile-more').setAttribute('aria-expanded','false');
    render();
    window.scrollTo(0,0);
    return;
  }
  if(target.id==='mobile-more'){
    const menu=$('mobile-menu');
    menu.hidden=!menu.hidden;
    target.setAttribute('aria-expanded',String(!menu.hidden));
    return;
  }
  if(target.id==='mobile-details'||target.id==='mobile-close'){
    mobileDetails=target.id==='mobile-details';
    if(!mobileDetails)puzzle=null;
    renderChart();
    $(mobileDetails?'mobile-close':'mobile-details').focus({preventScroll:true});
    return;
  }
  if (target.id === 'systems-toggle') {
    const list = $('system-list');
    list.hidden = !list.hidden;
    target.setAttribute('aria-expanded', String(!list.hidden));
    if(!list.hidden)renderMap();
    return;
  }
  if (target.id==='zoom-out-map'||target.id==='zoom-in-map') {
    if(!flight)setChartZoom(mapZoom*(target.id==='zoom-out-map'?1/1.28:1.28));
    return;
  }
  if(target.id==='recenter-map'){if(!flight){mapCenter=null;mapZoom=1;renderMap();}return;}
  const { action, value } = target.dataset;
  if(flight&&action==='jump')return;
  if(action==='mobile-scan'||(action==='puzzle-open'&&target.closest('#mobile-system'))){
    mobileDetails=true;
    if(action==='mobile-scan'){
      renderChart();
      $('frequency')?.focus();
      $('frequency')?.scrollIntoView({block:'center'});
      return;
    }
  }
  if (action === 'select') {
    const fromList = target.closest('#system-list');
    selected = value;
    mobileDetails=false;
    puzzle = null;
    renderChart();
    if (fromList) {
      $('system-list').hidden = true;
      $('systems-toggle').setAttribute('aria-expanded', 'false');
    }
    document.getElementById('node-' + value).focus({ preventScroll: true });
  } else if (action === 'fitting') {
    view = 'ship'; render();
  } else if (action === 'slot') {
    slot = value;
    moving=null;
    if(slot!=='weapon'){
      const M=F.modules, layout=M.layout(state), occupied=new Set(layout.grid.flatMap(M.covered));
      const installed=layout.grid.find(item=>item.kind===slot);
      const width=M.specs[slot][0].size;
      const open=Array.from({length:M.stats(state).cells},(_,i)=>i).find(i=>i%4+width<=4&&Array.from({length:width},(_,j)=>i+j).every(cell=>!occupied.has(cell)));
      fitCell=(['drive','scoop','shield','survey'].includes(slot)?installed?.at??open:open??installed?.at)??0;
    }
    renderShip();
    document.querySelector('[data-action=slot][data-value=' + value + ']').focus();
  } else if (['fit-select','fit-point','fit-move','fit-cancel'].includes(action)) {
    if(action==='fit-point'){fitPoint=Number(value);slot='weapon';moving=null;}
    if(action==='fit-select'){
      fitCell=Number(value);
      const item=F.modules.layout(state).grid.find(module=>F.modules.covered(module).includes(fitCell));
      if(item&&moving===null)slot=item.kind;
      if(!item&&slot==='weapon')slot='cargo';
    }
    if(action==='fit-move')moving=Number(value);
    if(action==='fit-cancel')moving=null;
    renderShip();
    document.querySelector('[data-action='+action+'][data-value="'+value+'"]')?.focus({preventScroll:true});
  } else if (action === 'base-tab') {
    baseView=value; renderHomebase();
    document.querySelector('[data-action=base-tab][data-value='+value+']')?.focus();
  } else if(action==='plan-mode'){
    itinerary=itinerary===value?null:value;
    renderChart();
    document.querySelector('[data-action=plan-mode][data-value='+value+']')?.focus();
  } else if (action === 'floor-bay' || action === 'floor-select' || action==='floor-move') {
    const blueprint = target.classList.contains('blueprint');
    if(action==='floor-bay'){
      if(floorMoving){change({type:'base-place',target:floorSelection,cell:Number(value)});return;}
      floorCatalog=!(floorCatalog&&floorBay===Number(value));
      floorBay=Number(value);
    }
    if(action==='floor-select'){
      floorSelection=value;
      if(!blueprint){floorMoving=false;floorCatalog=false;floorBay=null;}
    }
    if(action==='floor-move'){floorMoving=!floorMoving;floorCatalog=false;floorBay=null;}
    renderHomebase();
    (blueprint ? document.querySelector('.floor-inspector') :
      document.querySelector('[data-action='+action+'][data-value="'+value+'"]'))?.focus();
  } else if (action && !(await puzzleAction(action, value))) {
    change({ type: action, target: value, tier: Number(target.dataset.tier??value), direction: Number(value),
      cell:Number(target.dataset.cell??NaN) });
    const nextFocus = Array.from(document.querySelectorAll('#' + view + ' button:not(:disabled)')).find(el => el.dataset.action === action);
    (nextFocus || document.querySelector('[data-view=' + view + ']'))?.focus({ preventScroll: true });
  }
});
new ResizeObserver(() => {
  if (view === 'chart') {
    renderMap();
    const record=F.recordAt(state.seed,selected)||F.originFor(state);
    const surveyed = surveyedAt(selected);
    const system = surveyed ? worldStore.surveyed(state.seed,record) : record;
    systemArt(system, surveyed);
    const signs = surveyed ? system.signals.filter(signal => !F.faintSignal(signal) ||
      state.faintScans?.includes(system.id) || state.investigated?.includes(signal.id)) : [];
    renderSurveyArt(system, signs);
  } else if (view === 'ship') shipArt();
  else if (view === 'homebase') baseArt();
  else if (view === 'atlas') galaxyArt();
}).observe(document.querySelector('main'));
// Passive production is advanced transactionally by the server.
render();
let lastLogisticsTick=Date.now();
function updateHomebase() {
  if (!serverReady||!state.home) return;
  const now=Date.now();
  for (const clock of document.querySelectorAll('[data-base-clock]')) clock.textContent=baseTime(Number(clock.dataset.baseClock)-now);
  for (const clock of document.querySelectorAll('[data-barter-reopens]')) {
    const remaining=Number(clock.dataset.barterReopens)-now;
    if (remaining<=0) { renderHomebase(); break; }
    clock.textContent='Restock in '+baseTime(remaining);
  }
  // Display clocks locally; only the server awards production and changes stock.

}
setInterval(updateHomebase,1000);
document.addEventListener('visibilitychange',updateHomebase);
function updateScoop() {
  if (!serverReady||!state.scoop) return;
  const now = Date.now();
  if (now >= state.scoop.endsAt) {
    change({ type: 'scoop-finish' });
    return;
  }
  for (const clock of document.querySelectorAll('[data-scoop-clock]')) clock.textContent = scoopClock();
  for (const progress of document.querySelectorAll('[data-scoop-progress]')) progress.value = Math.max(0, now - state.scoop.startedAt);
}
updateScoop();
setInterval(updateScoop, 1000);
document.addEventListener('visibilitychange', updateScoop);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(console.warn);
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  $('install').hidden = false;
  $('install').onclick = async () => { await event.prompt(); $('install').hidden = true; };
});




(async()=>{try{const data=await FrontierOnline.connect();acceptServer(data);selected=state.location;serverReady=true;render();setInterval(refreshServer,5000);}catch(e){$('save-status').textContent='Cannot connect to server · reload to retry';$('feedback').textContent=e.message;document.querySelector('main').inert=true;}})();
