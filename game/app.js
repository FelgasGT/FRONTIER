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
let mirrorArrival=null;
let orbitalFocus = null;
let orbitalPhoto = null;
let orbitalMenu=null,planetListObserver=null;
let showOrbitLines=false;
try { showOrbitLines=localStorage.getItem('frontier.orbit-lines')==='1'; } catch {}
let cockpitStarIndex=0;
let scoopCamera=false;
let scoopDescent=null;
let scoopExit=null;
let stoppingScoop=null;
let startingScoop=null;
let harvestClock=null;
function harvestNow(){
  return harvestClock?harvestClock.server+performance.now()-harvestClock.local:Date.now();
}
const scoopScene=id=>scoopCamera&&(state.scoop?.location===id?state.scoop:scoopExit?.job.location===id?scoopExit.job:null);
let orbitalZoom={id:null,scale:1,x:0,y:0};
const orbitalCameraFor=id=>orbitalZoom.id===id?orbitalZoom:{scale:1,x:0,y:0};
const orbitalScaleFor=id=>orbitalCameraFor(id).scale;
let orbitalSignal = null;
let view = 'chart';
let slot = 'drive';
let fitCell=F.modules.equipmentBays(state)[0].start;
let fitPoint=0;
let moving=null;
// While the simulator's practice ship is on the fitting screen: the real ship and any server update that came meanwhile.
let practiceFit=null;
let puzzle = null;
let completedEvent = null;
let itinerary=null, itineraryStorageKey='', itinerarySteps=null;
const mass = star => star.mass >= 1e9 ? (star.mass / 1e9).toFixed(1) + 'B' : star.mass >= 1e6 ? (star.mass / 1e6).toFixed(1) + 'M' : star.mass.toFixed(2);
const materials = amounts => amounts.map((amount, i) => amount ? amount + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).join(' · ');
const surveyedAt = id => F.surveys(state).includes(id);
const classifiedAt = id => Object.hasOwn(state.deepScans??{},id);
const anchorageCoreId='0:0:520:0';
const isAnchorageCorePair=star=>star.id===anchorageCoreId&&star.companions?.[0]?.type==='Neutron star';
let systemNames = new Map();
const systemName = star => systemNames.get(star?.id)?.name ?? star?.name ?? 'Unknown system';
function orbitalName(starOrId,name){
  if(!name||!starOrId)return name;
  const star=typeof starOrId==='string'?F.recordAt(state.seed,starOrId):starOrId;
  if(!star)return name;
  const system=star.planets?star:worldStore.surveyed(state.seed,star);
  return F.orbitalName(system,name,systemName(system));
}
const discoveryCredits = new Map();
const discoveryRequests = new Map();
const fuelSymbol = '<span class="fuel-symbol" role="img" aria-label="Fuel collection available" title="Fuel collection available"></span>';
const button = (label, action, value, reason = '', extra = '') =>
  '<button data-action="' + action + '" data-value="' + value + '" ' + extra +
    (reason ? ' disabled title="' + reason + '"' : '') + '>' + label + '</button>';
const bookmarkIcon = (add=false,saved=false) =>
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+
    '<path d="M5 3.5h11v17l-5.5-3.75L5 20.5z"'+(saved?' fill="currentColor"':'')+'/>'+
    (add?'<path d="M20 6v6m-3-3h6"/>':'')+'</svg>';
const orbitalDebugControls=document.querySelector('.system-debug-controls');

function saveFlight() {
  if(practiceFit)return;
  // Emergency local cache never overwrites the original browser save.
  try { localStorage.setItem('frontier.server-cache.v1',JSON.stringify(state)); } catch (_) {}
  $('save-status').textContent='';
}
let passengerNoticeTimer, passengerLock = null;
function passengerDestinations(flightState) {
  const destinations = new Map();
  for (const group of flightState.passengerGroups || []) {
    if (group.contract==='port'||!Number.isSafeInteger(group.people) || group.people <= 0) continue;
    destinations.set(group.target, (destinations.get(group.target) || 0) + group.people);
  }
  return destinations;
}
function passengerCount(destinations) {
  return [...destinations.values()].reduce((total, people) => total + people, 0);
}
function passengerStop(flightState, id) {
  const record=F.recordAt(flightState.seed,id);
  return record ? systemName(record) : 'Unknown destination';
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
function portEscape(value){
  return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function formatMorrows(amount){
  return Number(amount||0).toLocaleString()+' Mr';
}
function freightReportMarkup(){
  const reports=state.freightReports??[];
  if(!reports.length)return '';
  return '<details class="economy-freight"><summary>Recent freight settlements</summary><ul>'+reports.map(report=>
    '<li><strong>'+portEscape(report.destination)+'</strong> · '+report.sold+' × '+portEscape(report.commodity)+
    ' · Net '+formatMorrows(report.net)+'<small>Revenue '+formatMorrows(report.revenue)+
    ' · Cargo '+formatMorrows(report.cargoCost)+' · Fuel value '+formatMorrows(report.fuelValue)+
    (report.remainder?' · '+report.remainder+' returned aboard':'')+'</small></li>').join('')+'</ul></details>';
}

let economyOverview=null,economyMarket=null,economySystem='',economyTab='markets',economyFilter='';
let economyRequest=0,economyLoading=false,economyStatus='';
let economySaving=false;
async function loadEconomy(system=economySystem){
  const request=++economyRequest;
  economySystem=system;
  economyLoading=true;
  renderEconomy(true);
  try{
    const [overview,detail]=await Promise.all([FrontierOnline.economy(),system&&F.surveys(state).includes(system)?FrontierOnline.economy(system):null]);
    if(request!==economyRequest)return;
    economyOverview=overview;
    economyMarket=detail?.markets[0]??null;
  }catch(error){
    if(request===economyRequest)economyStatus=error.message;
  }finally{
    if(request===economyRequest){
      economyLoading=false;
      if(view==='economy')renderEconomy(true);
    }
  }
}

function economyPriceTable(items,editable=false){
  return '<div class="port-market-scroll"><table><thead><tr><th scope="col">Commodity</th><th scope="col">Base (Mr)</th>'+
    (editable?'<th scope="col">Default (Mr)</th><th scope="col">Edit price</th>':
      '<th scope="col">Buy (Mr)</th><th scope="col">Sell (Mr)</th><th scope="col">Stock</th><th scope="col">Demand</th><th scope="col">Can buy</th>')+
    '</tr></thead><tbody>'+items.map(item=>'<tr><th scope="row">'+portEscape(item.name)+'</th><td>'+item.base+'</td>'+
      (editable?'<td>'+item.original+'</td><td><form data-economy-price="'+item.id+'" data-expected="'+item.base+'">'+
        '<input type="number" aria-label="'+portEscape(item.name)+' base price" min="1" max="10000" step="1" required value="'+item.base+'">'+
        '<button type="submit"'+(economySaving?' disabled':'')+'>Save</button></form></td>':
        '<td>'+item.buy+'</td><td>'+item.sell+'</td><td>'+item.stock+'</td><td>'+item.demandUnits+'</td><td>'+
        Math.min(item.demandUnits,item.affordableUnits)+'</td>')+'</tr>').join('')+'</tbody></table></div>';
}
function renderEconomy(force=false){
  if(view!=='economy')return;
  const panel=$('economy');
  if(!force&&panel.contains(document.activeElement)&&document.activeElement.matches('input,select'))return;
  const debug=F.debugMode(state);
  if(!debug)economyTab='markets';
  const surveyed=new Map((economyOverview?.markets??[]).map(entry=>[entry.id,entry]));
  for(const id of F.surveys(state))if(!surveyed.has(id))surveyed.set(id,{id,name:systemName(F.recordAt(state.seed,id)),unknown:true});
  for(const id of Object.keys(state.deepScans??{}))
    if(!surveyed.has(id))surveyed.set(id,{id,name:systemName(F.recordAt(state.seed,id)),classified:true});
  const systems=[...surveyed.values()].sort((a,b)=>Number(Boolean(b.market))-Number(Boolean(a.market))||a.name.localeCompare(b.name));
  const owner=market=>F.factionNames[market.owner]??market.owner??'Independent';
  const selectedMarket=economyMarket?.id===economySystem?economyMarket:null;
  const summary=selectedMarket?'<div class="economy-market-title"><h3>'+portEscape(selectedMarket.name)+'</h3>'+
    '<button type="button" data-economy-chart="'+portEscape(selectedMarket.id)+'">Show on chart</button></div>'+
    (selectedMarket.market?'<p>'+portEscape(selectedMarket.port)+' · '+portEscape(selectedMarket.focus)+' · '+
      portEscape(owner(selectedMarket))+' · Population '+selectedMarket.population.toLocaleString()+'</p>'+
      '<p>Purchasing budget '+formatMorrows(selectedMarket.balance)+' / '+formatMorrows(selectedMarket.limit)+
      ' · Standing '+selectedMarket.standing+'</p><p>'+portEscape(FleetOps.summary(selectedMarket.front))+'</p>'+FleetOps.reliefInfo(selectedMarket,systems)+economyPriceTable(selectedMarket.items??[]):
      '<p>No public market at this system.</p>'):'';
  const book=economyOverview?.prices??FrontierPorts.priceBook(state.marketPrices);
  panel.innerHTML='<header class="economy-header"><div><h2>Economy</h2><p>Morrows <strong>'+formatMorrows(FrontierPorts.wallet(state))+
    '</strong></p></div><button type="button" data-economy-refresh'+(economyLoading?' disabled':'')+'>Refresh markets</button></header>'+
    (debug?'<nav class="economy-tabs" aria-label="Economy views"><button type="button" data-economy-tab="markets" aria-pressed="'+(economyTab==='markets')+
      '">Known systems</button><button type="button" data-economy-tab="prices" aria-pressed="'+(economyTab==='prices')+'">Base prices</button></nav>':'')+
    '<p class="scan-status" role="status">'+portEscape(economyStatus)+'</p>'+
    (economyTab==='prices'?'<section class="panel economy-detail"><h3>Shared base prices</h3>'+
      '<p>Changes apply to every Beta market. Local prices still reflect supply, demand, and standing.</p>'+economyPriceTable(book,true)+'</section>':
      '<div class="economy-layout"><section class="panel economy-systems"><h3>Known systems <small>'+systems.length+'</small></h3>'+
      '<div class="actions"><button type="button" data-find="war zone">War zones</button><button type="button" data-find="shortage">Shortages</button><button type="button" data-find="">All</button></div><label>System, faction or goods <input id="economy-filter" type="search" value="'+portEscape(economyFilter)+'"></label>'+
      '<div class="economy-system-list">'+(systems.map(system=>
        '<button type="button" data-economy-system="'+portEscape(system.id)+'" data-system-name="'+portEscape([system.name,system.focus,owner(system),FleetOps.summary(system.front),...(system.exports||[]),...(system.imports||[])].join(' ').toLowerCase())+
        '" aria-pressed="'+(economySystem===system.id)+'"><strong>'+portEscape(system.name)+'</strong><span>'+
        (system.market?portEscape(system.focus+' · '+owner(system)+' · '+FleetOps.summary(system.front)):system.classified?'Spectral Survey only':system.unknown?'Awaiting market report':'No public market')+
        '</span>'+(system.market?'<small>'+portEscape(system.exports.length?'Sells '+system.exports.join(', '):'')+
          (system.imports.length?'<br>'+portEscape('Buys '+system.imports.join(', ')):'')+'</small>':'')+'</button>').join('')||'<p>Survey a system to see it here.</p>')+'</div></section>'+
      '<section class="panel economy-detail">'+(summary||(economySystem
        ?'<p>'+(economyLoading?'Loading market…':'Survey this system before requesting its market data.')+'</p>'
        :'<p>Select a known system to see its local market.</p>'))+'</section></div>'+freightReportMarkup());
  const filter=$('economy-filter');
  const applyFilter=()=>{
    economyFilter=filter.value;
    for(const entry of panel.querySelectorAll('[data-system-name]'))
      entry.hidden=!entry.dataset.systemName.includes(economyFilter.trim().toLowerCase());
  };
  if(filter){filter.oninput=applyFilter;applyFilter();
    for(const b of panel.querySelectorAll('[data-find]'))b.onclick=()=>{filter.value=b.dataset.find;applyFilter();};
  }
}

$('economy').addEventListener('click',event=>{
  const control=event.target.closest('button');
  if(!control)return;
  if(control.hasAttribute('data-economy-refresh')){economyStatus='';loadEconomy();return;}
  if(control.dataset.economyTab){economyTab=control.dataset.economyTab;economyStatus='';renderEconomy(true);return;}
  if(control.dataset.economyChart){
    selected=control.dataset.economyChart;
    view='chart';orbitalFocus=null;setMobilePane('orbit');render();return;
  }
  if(control.dataset.economySystem){
    economyStatus='';
    const id=control.dataset.economySystem;
    if(F.surveys(state).includes(id))loadEconomy(id);
    else{economySystem=id;economyMarket=null;renderEconomy(true);}
  }
});
$('economy').addEventListener('submit',async event=>{
  const form=event.target.closest('[data-economy-price]');
  if(!form)return;
  event.preventDefault();
  if(economySaving||!form.reportValidity())return;
  const command={type:'economy-base-price',goods:form.dataset.economyPrice,
    price:form.querySelector('input').valueAsNumber,expected:Number(form.dataset.expected)};
  economySaving=true;
  event.submitter.disabled=true;
  try{
    const deadline=performance.now()+8000;
    while((refreshing||commandBusy)&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
    if(refreshing||commandBusy){economyStatus='Still waiting for the server. Try saving again.';return;}
    await change(command);
    economyStatus=$('feedback').textContent;
    await loadEconomy(F.surveys(state).includes(economySystem)?economySystem:'');
  }finally{
    economySaving=false;
    renderEconomy(true);
  }
});

let portContactId=null,portTab='missions',portMarketQuery='',portMarketQuantity='1',portRequest=false;
function homeFlightBlock(){
  if(state.portDock||state.clanDocked)return 'Depart your current port or clan base first.';
  if(state.scoop||state.battle||state.interstice||flight)return 'Finish your current flight action first.';
  return '';
}
function homeFlight(command){
  const departing=command.type==='base-launch',founding=command.type==='base-found';
  const planet=founding?command.target:state.home?.planet;
  const system=portContactSystem();
  const body=system?.planets.find(p=>p.name===planet);
  const reason=homeFlightBlock();
  if(reason||!system||(!founding&&state.home?.system!==state.location)||(!body&&founding)){
    $('feedback').textContent=reason||'Return to the home system first.';
    return;
  }
  const home=founding?{site:command.site}:{...state.home,site:activeLandingSite(state.home)};
  const course=FrontierLanding.homeCourse(system,planet,body?.type??state.home.world,home);
  FrontierLanding.open(course,state,{departing,land:async berth=>{
    const deadline=performance.now()+6000;
    while((refreshing||commandBusy)&&performance.now()<deadline)
      await new Promise(resolve=>setTimeout(resolve,50));
    if(!serverReady||refreshing||commandBusy)throw new Error('Waiting for flight controls. Please retry.');
    if(state.location!==system.id)throw new Error('Your ship has changed systems.');
    const accepted=await change(departing?command:{...command,berth});
    if(!accepted)throw new Error($('feedback').textContent||'Could not save your flight.');
    selected=state.location;
    orbitalFocus=orbitalSignal=orbitalMenu=orbitalPhoto=puzzle=null;
    if(departing){view='chart';setMobilePane('orbit');}
    else{view='homebase';baseView='factory';}
    render();
    return true;
  }});
}
function portContactSystem(){
  const record=F.originFor(state);
  return worldStore.surveyed(state.seed,record);
}
function exploreSurface(key){
  if(selected!==state.location||flight||FrontierSurface.blocked(state))return;
  const system=portContactSystem();
  const course=FrontierSurface.course(state,system,key);
  if(!course)return;
  course.name=orbitalName(system,course.bodyName);
  FrontierLanding.open(course,state,{land:async ({samples})=>{
    if(!samples.length)return true;
    const deadline=performance.now()+6000;
    while((refreshing||commandBusy)&&performance.now()<deadline)
      await new Promise(resolve=>setTimeout(resolve,50));
    if(!serverReady||refreshing||commandBusy)throw new Error('Waiting for telemetry. Please retry.');
    const accepted=await change({type:'surface-return',system:system.id,body:key,samples});
    if(!accepted)throw new Error($('feedback').textContent||'Could not archive this survey.');
    return true;
  }});
}
function displayPortContact(speak=false){
  const dialog=$('port-contact-dialog');
  const star=portContactSystem();
  const site=FrontierPorts.sites(state.seed,star,state.warFront).find(item=>item.id===portContactId);
  if(!site){if(dialog.open)dialog.close();return;}
  const profile=FrontierPorts.profile(star,site);
  const docked=state.portDock===site.id;
  const tabs={missions:'Missions',bounties:'Bounties',trading:'Market',archive:'Data',freight:'Freight',service:'Fuel & maintenance',crew:'Crew & mercs'};
  $('port-contact-heading').textContent=site.name;
  const approach=$('port-approach');
  approach.dataset.portCommand=docked?'port-undock':'port-dock';
  approach.textContent=docked?'Depart':site.category==='space_station'?'Request docking':'Request landing';
  const denied=state.battle||state.scoop||state.interstice||state.home?.docked?'Finish your current flight action first.':
    !docked&&state.portDock?'Depart your current port first.':
    !docked&&FrontierPorts.standing(state,site)<=-25?'This port refuses your transponder.':
    !docked&&FrontierPorts.wanted?.(state,site)?'Docking refused. The patrol has you targeted.':'';
  approach.disabled=!!denied;
  approach.title=denied;
  const standing=FrontierPorts.standing(state,site);
  $('port-contact-profile').textContent=profile.focus+' · '+(F.factionNames[profile.owner]??profile.owner)+
    ' · Population '+profile.population.toLocaleString()+' · Standing '+(standing>0?'+':'')+standing;
  $('port-contact-status').textContent=docked?'Docked':site.largeSettlement?'Large settlement':site.category==='space_station'?'Orbital station':'Surface site';
  $('port-contact-wallet').textContent=formatMorrows(FrontierPorts.wallet(state));
  $('port-contact-hold').textContent=FrontierPorts.freightUsed(state)+' / '+FrontierPorts.freightLimit(state);
  FrontierPortComms.hello(site,standing,docked);
  const content=$('port-contact-content');
  const nav='<nav aria-label="Port services">'+Object.entries(tabs).map(([id,label])=>
    '<button type="button" data-port-tab="'+id+'" aria-pressed="'+(id===portTab)+'">'+label+'</button>').join('')+'</nav>';
  let panel='',rows=[];
  const briefing={docked};
  if(portTab==='missions'){
    const offers=FrontierPorts.offers(state,star,site,Date.now());
    const groups=(state.passengerGroups??[]).filter(g=>g.contract==='port');
    briefing.offers=offers.length;
    briefing.arrivals=groups.filter(g=>g.target===star.id&&site.services.includes('passenger_dropoff')&&(g.kind!=='prisoners'||site.lawLevel==='regulated')).length;
    panel=offers.map(offer=>'<div class="port-list"><span><strong>'+offer.label+'</strong><br>'+
      portEscape(offer.destination)+' · '+offer.people+' passengers · '+offer.reward+' Mr</span>'+
      '<button data-port-command="port-passenger-accept" data-offer="'+portEscape(offer.id)+'">Accept</button></div>').join('')||
      '<p>No passenger contracts available.</p>';
    panel+=groups.map(g=>'<p>'+g.label+' · '+portEscape(g.destination)+' '+
      (g.layover&&!g.stopLogged?'<button data-port-course="'+portEscape(g.layover)+'">Optional stop · '+portEscape(g.layoverName)+' · +'+g.bonus+' Mr</button> ':'')+
      (g.layover===star.id&&!g.stopLogged?'<button data-port-command="port-passenger-stop" data-offer="'+portEscape(g.id)+'">Log sightseeing stop</button> ':'')+
      '<button data-port-course="'+portEscape(g.target)+'">Set destination</button></p>').join('');
    if(briefing.arrivals)
      panel+='<button data-port-command="port-passenger-complete">Disembark passengers</button>';
    // Ore orders: ring minerals wanted here, paid on delivery. Accepted ones show in the mining HUD.
    const orders=state.oreOrders??[];
    panel+='<h4>Ore orders</h4>'+(FrontierPorts.oreOffers(state,star,site,Date.now()).map(offer=>'<div class="port-list"><span><strong>'+
      offer.units+' × '+portEscape(offer.mineral)+'</strong><br>Deliver here · '+offer.reward+' Mr</span>'+
      '<button data-port-command="port-ore-accept" data-offer="'+portEscape(offer.id)+'"'+(orders.length>=3?' disabled title="You carry 3 ore orders already"':'')+'>Accept</button></div>').join('')||
      '<p>No new ore orders today.</p>')+
      orders.map(order=>{
        const held=FrontierPorts.oreHeld(state,order),here=order.site===site.id;
        return '<div class="port-list"><span><strong>'+order.units+' × '+portEscape(order.mineral)+'</strong> · '+held+'/'+order.units+' aboard<br>'+
          portEscape(order.siteName)+(order.starName?' · '+portEscape(order.starName):'')+' · '+order.reward+' Mr</span>'+
          (here?'<button data-port-command="port-ore-deliver" data-offer="'+portEscape(order.id)+'"'+(held<order.units?' disabled title="Bring '+(order.units-held)+' more"':docked?'':' disabled title="Dock first"')+'>Deliver</button>':
            '<button data-port-course="'+portEscape(order.star)+'">Set destination</button>')+
          '<button data-port-command="port-ore-abandon" data-offer="'+portEscape(order.id)+'">Drop</button></div>';
      }).join('');
  }
  if(portTab==='archive')panel=dataArchive(true,docked);
  if(portTab==='bounties'){
    const target=F.recordAt(state.seed,state.portBounty);
    panel=target?'<p>Patrol bounty · '+portEscape(target.name)+' <button data-port-course="'+portEscape(target.id)+'">Set destination</button></p>':'<p>Local patrol bounty · 95 Mr</p>';
    panel+='<button data-port-command="port-bounty">'+(target?'Claim bounty':'Accept bounty')+'</button>';
    panel+=wantedBoardMarkup();
  }
  if(portTab==='trading'){
    rows=FrontierPorts.market(state,star,site,state.portMarket,Date.now());
    panel=TrafficView.notice(rows)+'<div class="port-market-tools"><label>Find commodity<input id="port-market-search" type="search" value="'+portEscape(portMarketQuery)+'" placeholder="Search market"></label>'+
      '<label>Quantity<input id="port-quantity" type="number" min="1" max="'+FrontierPorts.TRADE_MAX+'" step="1" value="'+portEscape(portMarketQuantity)+'"></label></div>'+
      '<p id="port-quote">Focus or hover over a price for a quote.</p>'+
      '<div class="port-market-scroll"><table><thead><tr><th>Commodity</th><th>Stock</th><th>Demand</th><th>Aboard</th><th>Volume</th><th>Buy</th><th>Sell</th></tr></thead><tbody>'+
      rows.map(g=>'<tr data-port-market-row="'+g.id+'"><th scope="row">'+portEscape(g.name)+(g.rare?' ✧':'')+'</th><td>'+g.stock+'</td><td>'+g.demandUnits+'</td><td>'+g.held+
        '</td><td>'+g.volume+'</td><td><button aria-label="Buy '+g.name+' for '+g.buy+' Morrows" data-port-command="port-trade" data-side="buy" data-goods="'+g.id+'"'+
        (g.stock?'':' disabled')+'>'+g.buy+'</button></td><td><button aria-label="Sell '+g.name+' for '+g.sell+' Morrows" data-port-command="port-trade" data-side="sell" data-goods="'+g.id+'"'+
        (g.held&&g.demandUnits&&g.affordableUnits?'':' disabled')+'>'+g.sell+'</button></td></tr>').join('')+'</tbody></table></div><p id="port-no-commodities" hidden>No matching commodities.</p>';
  }
  if(portTab==='freight'){
    const ships=(state.home?.ships??[]).filter(ship=>ship.id!==state.activeShip);
    const destinations=F.surveys(state).map(id=>F.recordAt(state.seed,id)).filter(record=>record&&record.id!==star.id);
    panel=(state.freightRuns??[]).map(run=>'<p>In transit · '+run.quantity+' × '+FrontierPorts.goods.find(g=>g.id===run.goods)?.name+
      ' · '+portEscape(passengerStop(state,run.destination))+' · '+new Date(run.arrives).toLocaleTimeString()+'</p>').join('');
    panel+='<p>Dispatch a hangar ship from a market in your homebase system. The ship keeps anything it cannot sell.</p>'+freightReportMarkup();
    if(state.home?.system===star.id&&ships.length&&destinations.length){
      const option=(value,label)=>'<option value="'+portEscape(value)+'">'+portEscape(label)+'</option>';
      panel+='<div class="port-freight-form"><label>Ship <select id="freight-ship">'+ships.map(s=>option(s.id,s.name)).join('')+'</select></label>'+
        '<label>Destination <select id="freight-destination">'+destinations.map(s=>option(s.id,systemName(s))).join('')+'</select></label>'+
        '<label>Manifest <select id="freight-goods">'+FrontierPorts.goods.map(g=>option(g.id,g.name)).join('')+'</select></label>'+
        '<label>Quantity <input id="freight-quantity" type="number" min="1" value="1"></label>'+
        '<label>Maximum buy per unit <input id="freight-buy" type="number" min="1" value="20"></label>'+
        '<label>Minimum sell per unit <input id="freight-sell" type="number" min="1" value="20"></label>'+
        '<button data-port-command="port-freight-dispatch">Dispatch</button></div>';
    }
  }
  if(portTab==='service'){
    panel='<p>'+(docked?'Docked at this port.':'Land or dock to use station services.')+'</p>';
    for(const service of ['refuel','repair','rearm']){
      if(!site.services.includes(service==='rearm'?'repair':service))continue;
      if(service==='rearm'&&!Object.keys(F.modules.magazines(state)).length)continue;
      const quote=FrontierPorts.serviceQuote(state,site,service);
      panel+=' <button data-port-command="port-maintenance" data-service="'+service+'"'+
        (!docked||quote.error?' disabled title="'+portEscape(quote.error||'Dock first.')+'"':'')+'>'+
        (service==='refuel'?'Refuel':service==='rearm'?'Restock ammo':'Repair hull & systems')+' · '+formatMorrows(quote.cost)+'</button>';
    }
  }
  if(portTab==='service'&&docked)panel+=ExpeditionUI.arrival();
  if(portTab==='crew')panel=CrewRoster.hiring(state,star,site,docked);
  const scroll=content.querySelector('.port-market-scroll')?.scrollTop;
  content.innerHTML=nav+'<section class="port-workspace" aria-label="'+tabs[portTab]+'">'+panel+'</section>';
  if(scroll)content.querySelector('.port-market-scroll')?.scrollTo(0,scroll);
  if(speak)FrontierPortComms.briefing(site,portTab,briefing);
  FrontierPortComms.render(site);
  const quantity=$('port-quantity');
  if(quantity){
    const search=$('port-market-search');
    const filter=()=>{
      portMarketQuery=search.value;
      const query=portMarketQuery.trim().toLowerCase();
      let matches=0;
      for(const row of content.querySelectorAll('[data-port-market-row]')){
        row.hidden=!row.querySelector('th').textContent.toLowerCase().includes(query);
        if(!row.hidden)matches++;
      }
      $('port-no-commodities').hidden=matches>0;
    };
    search.addEventListener('input',filter);
    filter();
    const quote=$('port-quote');
    let active;
    const update=()=>{
      portMarketQuantity=quantity.value;
      const amount=Number(portMarketQuantity);
      const item=rows.find(row=>row.id===active?.dataset.goods);
      if(!item)return;
      if(!Number.isInteger(amount)||amount<1||amount>FrontierPorts.TRADE_MAX){quote.textContent='Choose a quantity between 1 and '+FrontierPorts.TRADE_MAX+'.';return;}
      const buying=active.dataset.side==='buy';
      const remaining=logistics.roomFor(state,'g'+item.id)-amount;
      quote.textContent=(buying?'Buy ':'Sell ')+amount+' × '+item.name+' · '+
        formatMorrows(amount*(buying?item.buy:item.sell))+' · '+
        (buying?(remaining<0?'Insufficient stack space':remaining+' more of this item will fit'):'Held '+item.held)+
        (!buying?' · You can sell up to '+Math.min(item.held,item.affordableUnits,item.demandUnits):'');
    };
    const marketTable=content.querySelector('table');
    const show=event=>{
      const control=event.target.closest('button[data-goods]');
      if(control){active=control;update();}
    };
    marketTable.addEventListener('focusin',show);
    marketTable.addEventListener('pointerover',show);
    quantity.oninput=update;
  }
}
function contactPort(index,tab='missions'){
  portContactId=FrontierPorts.sites(state.seed,portContactSystem(),state.warFront)[index]?.id;
  if(!portContactId)return;
  portTab=tab;
  portMarketQuery='';
  portMarketQuantity='1';
  displayPortContact(true);
  $('port-contact-dialog').showModal();
}
FlightPractice.install();
$('port-contact-dialog').addEventListener('change',event=>{
  if(!event.target.matches('[data-hire-seat]'))return;
  const row=event.target.closest('.roll-offer');
  if(!row.querySelector('[data-blocked]'))row.querySelector('button').disabled=!event.target.value;
});
$('port-contact-dialog').addEventListener('click',async event=>{
  const control=event.target.closest('button');
  if(!control)return;
  if(control.dataset.portTab){
    if(portTab===control.dataset.portTab)return;
    portTab=control.dataset.portTab;
    displayPortContact(true);
    $('port-contact-content').querySelector('[aria-pressed=true]')?.focus();
  }
  if(control.dataset.portCourse){
    selected=control.dataset.portCourse;
    $('port-contact-dialog').close();
    renderChart();
  }
  if(control.dataset.portCommand){
    if(portRequest)return;
    const command={type:control.dataset.portCommand,site:portContactId};
    const docking=command.type==='port-dock';
    for(const field of ['side','goods','offer','service','id'])if(control.dataset[field])command[field]=control.dataset[field];
    if(command.type==='crew-hire'){
      const seat=control.closest('.roll-offer').querySelector('[data-hire-seat]');
      if(seat){
        if(!seat.value)return;
        command.berth=Number(seat.value);
      }
    }
    if(command.type==='port-trade')command.quantity=Number($('port-quantity').value);
    if(command.type==='port-freight-dispatch')Object.assign(command,{
      ship:$('freight-ship').value,destination:$('freight-destination').value,goods:$('freight-goods').value,
      quantity:Number($('freight-quantity').value),buyLimit:Number($('freight-buy').value),sellLimit:Number($('freight-sell').value)
    });
    const send=async ()=>{
      const transfer=docking||command.type==='port-undock';
      portRequest=true;
      if(control.isConnected)control.disabled=true;
      try{
        // A refresh or patrol report can still be completing when the ship reaches the pad.
        const deadline=performance.now()+6000;
        while(transfer&&(refreshing||commandBusy)&&performance.now()<deadline)
          await new Promise(resolve=>setTimeout(resolve,50));
        const canSend=serverReady&&!commandBusy&&!refreshing;
        const accepted=canSend&&await change(command);
        if(transfer&&!accepted)throw new Error(canSend&&$('feedback').textContent||'Waiting for flight controls. Please retry.');
        if(accepted&&command.type==='port-undock'){
          $('port-contact-dialog').close();
          return true;
        }
        FrontierPortComms.result(command,accepted,canSend?$('feedback').textContent:'Flight controls are busy. Try again in a moment.');
        const restoreFocus=portContactId===command.site&&$('port-contact-dialog').contains(document.activeElement);
        if(accepted&&docking){portTab='service';$('feedback').textContent='';}
        displayPortContact();
        if(restoreFocus){
          const replacement=[...$('port-contact-content').querySelectorAll('[data-port-command]:not(:disabled)')].find(button=>
            Object.entries(control.dataset).every(([key,value])=>button.dataset[key]===value));
          (replacement??$('port-contact-content').querySelector('nav [aria-pressed=true]'))?.focus({preventScroll:true});
        }
        return accepted;
      }finally{portRequest=false;if(control.isConnected)control.disabled=false;}
    };
    if(docking||command.type==='port-undock'){
      const system=portContactSystem();
      const site=FrontierPorts.sites(state.seed,system,state.warFront).find(item=>item.id===command.site);
      if(!site||state.battle||state.scoop||state.interstice||state.home?.docked||docking&&(state.portDock||FrontierPorts.standing(state,site)<=-25||FrontierPorts.wanted?.(state,site)))return;
      if(docking&&Discoveries.blockDock(state)){
        portRequest=true;
        try{
          if(state.discoveries.escort.step!==5&&!await change({type:'escort-hail',site:site.id}))return;
          FrontierPortComms.say(site.id,Discoveries.hail);
          FrontierPortComms.render(site);
          DiscoveryUI.open('escort');
        }finally{portRequest=false;}
        return;
      }
      FrontierPortComms.say(command.site,!docking?'Departure approved. You have the controls.':'Clearance granted for a manual approach. I’ll be here when you’re on the pad.');
      FrontierPortComms.render(site);
      FrontierLanding.open(FrontierLanding.courseAt(site,system),state,{departing:!docking,land:berth=>{
        if(docking)command.berth=berth;
        return send();
      },incident:report=>change({type:'port-incident',site:command.site,...report})});
      return;
    }
    await send();
  }
});

const telemetryIcons={alloy:'⬢',crystal:'◆',exotics:'✦',crew:'♟',survivors:'✚'};
function telemetryReadout(kind,label,value){
  return '<span class="telemetry-readout telemetry-'+kind+'" title="'+label+'" role="img" aria-label="'+label+' '+value+'">'+
    '<span class="telemetry-icon" aria-hidden="true">'+telemetryIcons[kind]+'</span><span class="telemetry-label" aria-hidden="true">'+label+'</span><strong aria-hidden="true">'+value+'</strong></span>';
}
function renderPassengerHud() {
  const destinations = passengerDestinations(state);
  const survivors = passengerCount(destinations);
  const crew = 1 + FrontierCrew.crewAboard(state).length;
  const telemetry = $('telemetry');
  $('telemetry-passengers').innerHTML=telemetryReadout('crew','Crew',crew)+telemetryReadout('survivors','Survivors',survivors);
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

let catalogueFirstDiscoveries=new Set();
let catalogueExploration=null;
function acceptServer(data) {
  if(practiceFit){practiceFit.pending=data;return;}
  if(Number.isFinite(data.serverNow)){
    harvestClock={server:data.serverNow,local:performance.now()};
  }
  catalogueFirstDiscoveries=new Set(data.firstDiscoveries??[]);
  catalogueExploration=data.exploration??null;
  if(data.pilot){
    ChartDecks.pilot(data.pilot);
    CrewComms.pilot(data.pilot);
    loadBookmarkOrder(data.pilot);
    const key='frontier.plotted-route.'+data.pilot;
    if(key!==itineraryStorageKey){
      itineraryStorageKey=key;
      itinerary=null;
      try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(saved?.mode==='home'||(saved?.mode==='target'&&typeof saved.target==='string'))itinerary=saved;
      }catch{}
    }
  }
  F.preserveCatalogSystems(data.world?.preservedSystems ?? []);
  F.preserveHumanSignals(data.world?.preservedHumanSignals ?? []);
  F.preserveBodyCatalog(data.world?.preservedBodySystems ?? []);
  F.preserveAmmoniaCatalog(data.world?.preservedAmmoniaSystems ?? []);
  F.preserveEarthlikeCatalog(data.world?.preservedEarthlikeSystems ?? []);
  F.preserveRogueCatalog(data.world?.preservedRogueSystems ?? []);
  F.preserveRogueWorlds(data.world?.preservedRogueWorlds ?? []);
  F.preserveVarietyCatalog(data.world?.preservedVarietySystems ?? []);
  F.preserveNebulaCatalog(data.world?.preservedNebulaSystems ?? []);
  F.preserveNebulaFinds(data.world?.preservedNebulaFindSystems ?? []);
  F.preserveStellarStages(data.world?.preservedStellarSystems ?? []);
  F.preserveStellarFamilies(data.world?.preservedStellarFamilies ?? []);
  F.preserveStellarVariables(data.world?.preservedStellarVariables ?? []);
  F.preserveStellarEnvironments(data.world?.preservedStellarEnvironments ?? []);
  F.preserveStellarBinaries(data.world?.preservedStellarBinaries ?? []);
  systemNames=new Map((data.systemNames||[]).map(entry=>[entry.id,entry]));
  if (serverReady) announceRescue(state, data.state);
  const wasActive=serverPollingActive(state);
  state=data.state;serverRevision=data.revision;
  if(itinerary?.mode==='target'&&!F.chartable(state,F.recordAt(state.seed,itinerary.target)))saveItinerary(null);
  globalThis.FrontierParty?.accept(data);
  if(serverReady&&wasActive!==serverPollingActive(state))scheduleServerPoll();
  if (passengerLock && !passengerNavigation(state).some(stop=>stop.id===passengerLock)) {
    if (selected === passengerLock) selected = state.location;
    passengerLock = null;
  }
  worldStore.hydrate(state.seed,data.systems);saveFlight();
}
const passiveChartFields=new Set(['credits','resources','log','portMarket','marketPrices']);

function chartStateChanged(before,after,continuing) {
  for(const name of new Set([...Object.keys(before),...Object.keys(after)])){
    if(passiveChartFields.has(name)||(continuing&&name==='fuel'))continue;
    let oldValue=before[name],newValue=after[name];
    if(name==='cargo'&&!orbitalSignal){
      oldValue=oldValue?.items;
      newValue=newValue?.items;
    }
    if(name==='home'){
      const structural=home=>home&&({...home,routes:home.routes?.map(({updatedAt,buffer,...route})=>route)});
      oldValue=structural(oldValue);
      newValue=structural(newValue);
    }
    if(JSON.stringify(oldValue)!==JSON.stringify(newValue))return true;
  }
  return false;
}

const serverPollingActive=flightState=>Boolean(globalThis.FrontierParty?.active()||flightState.scoop||flightState.freightRuns?.length||Object.keys(flightState.home?.jobs??{}).length);
let serverPollTimer;
function scheduleServerPoll() {
  clearTimeout(serverPollTimer);
  if(!serverReady||document.hidden)return;
  const active=serverPollingActive(state);
  serverPollTimer=setTimeout(async()=>{
    await refreshServer();
    scheduleServerPoll();
  },active?5000:20000);
}
document.addEventListener('visibilitychange',()=>{
  scheduleServerPoll();
  if(!document.hidden)refreshServer();
});
window.addEventListener('focus',()=>{if(!document.hidden)refreshServer();});

async function refreshServer() {
  if(!serverReady||commandBusy||refreshing||puzzle||practiceFit)return;
  refreshing=true;
  try {
    const data=await FrontierOnline.refresh();
    const continuing=state.scoop&&state.scoop.startedAt===data.state.scoop?.startedAt;
    const displayed=continuing?{...state,fuel:data.state.fuel}:state;
    const namesChanged=JSON.stringify([...systemNames.values()])!==JSON.stringify(data.systemNames||[]);
    const changed=namesChanged||JSON.stringify(displayed)!==JSON.stringify(data.state);
    const redraw=namesChanged||(changed&&(view!=='chart'||chartStateChanged(state,data.state,continuing)));
    const notifyChanged=JSON.stringify(state.log)!==JSON.stringify(data.state.log);
    const collection=state.scoop;
    const beforeArrival={location:state.location,interstice:state.interstice,sighting:state.mirrorSighting};
    acceptServer(data);
    syncMirrorArrival(beforeArrival);
    if(collection&&!state.scoop){
      finishScoopCamera(collection);
      if(data.message)$('feedback').textContent=data.message;
    }
    if(redraw)render();
    else if(view==='chart'){
      if(changed){
        renderFlightReadouts();
        updateCockpitFuel(harvestNow());
      }
      if(notifyChanged&&!claudeNotifyOpen){
        for(const wrap of document.querySelectorAll('.claude-notify-wrap'))wrap.outerHTML=claudeNotifyMarkup();
      }
      showDiscoveryCredit(selected);
    }
  }
  catch(e){$('save-status').textContent=e.status===401?'Session expired · reload to sign in':'Server unavailable · actions require connection';}
  finally{refreshing=false;}
}
const commandSounds = Object.freeze({
  scan: 'lock', deep: 'lock', faint: 'contact',
  investigate: 'contact', 'passenger-drop':'service', refuel: 'service',
  'scoop-finish': 'service', 'base-dock': 'service', 'base-found': 'service'
});
let orbitalAudioKey = null;
let orbitalAudioMuted = false;
function orbitalObjectId(star,object) {
  return object.key==='primary'?star.id:star.id+'/companion/'+object.key.slice('companion-'.length);
}
function stopOrbitalAudio() {
  FlightAudio.stopPulsar();
  FlightAudio.stopBlackHole();
  orbitalAudioKey=null;
}
function syncOrbitalAudio(star,object) {
  const pulse=object?.type==='Pulsar';
  const neutron=object?.type==='Neutron star';
  const blackHole=object&&compactMotionType(object.type)==='disk';
  const id=pulse||neutron||blackHole?orbitalObjectId(star,object):null;
  if(!id||view!=='chart'||document.hidden||orbitalAudioMuted||!FlightAudio.enabled){
    stopOrbitalAudio();
    return;
  }
  if(orbitalAudioKey===id)return;
  stopOrbitalAudio();
  const started=blackHole?FlightAudio.listenBlackHole():FlightAudio.listenPulsar(
    polarSpinPeriod(object.type,id),(performance.now()-stellarMotionEpoch)/1000,pulse?1:.22);
  if(started)orbitalAudioKey=id;
}
function syncSkimAudio() {
  const scene=$('system-art');
  const job=state.scoop;
  if(view==='chart'&&!document.hidden&&FlightAudio.enabled&&scoopCamera&&job?.location===selected&&
    F.giantBody(job.type)&&scene?.clientWidth&&scene.closest('.scoop-camera')){
    FlightAudio.listenSkim();
  }else FlightAudio.stopSkim();
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopOrbitalAudio();
  syncSkimAudio();
});

function renderSoundControl() {
  const control = $('sound-toggle');
  $('mix-open').onclick=FlightMix.open;
  $('mix-open').hidden=!FlightAudio.supported;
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

const jumpDistanceFactor=ly=>Math.log1p(Math.max(0,Math.min(100,ly))/13)/Math.log1p(100/13);
const jumpPreviewScale=(ly,classified=false)=>(.20-.1625*jumpDistanceFactor(ly))*(classified?.5:1);

function jumpTiming(ly, drive) {
  const driveSpeed = [1, 1.28, 1.62, 2.05][drive] ?? 1;
  const distance=jumpDistanceFactor(ly);
  const approach=Math.round(820+240*distance);
  const arrival=440;
  const charge=Math.round((180+(760+410*distance)/Math.sqrt(driveSpeed))/F.modules.condition(state,'thrusters').factor);
  const shortTransit=1200;
  const transit=Math.round(shortTransit+(5000-shortTransit)*distance);
  return {approach,charge,arrival,transit};
}

function finishScoopCamera(collection){
  if(scoopCamera&&collection&&
      view==='chart'&&selected===collection.location&&!stellarMotionPreference.matches){
    const exit={job:collection,startedAt:performance.now()};
    scoopExit=exit;
    setTimeout(()=>{
      if(scoopExit!==exit)return;
      scoopExit=null;
      scoopCamera=false;
      scoopDescent=null;
      if(view==='chart')renderChart();
    },1950);
  }else{
    scoopExit=null;
    scoopCamera=false;
    scoopDescent=null;
  }
}
async function stopCollection(){
  const job=state.scoop;
  if(!serverReady||!job||stoppingScoop)return;
  stoppingScoop=job.startedAt;
  const syncButtons=()=>{
    for(const control of document.querySelectorAll('[data-action="scoop-cancel"]')){
      control.disabled=stoppingScoop!==null;
      if(control.disabled)control.textContent='Stopping…';
    }
  };
  syncButtons();
  try{
    await change({type:'scoop-cancel'},true,job.startedAt);
  }finally{
    stoppingScoop=null;
    if(state.scoop?.startedAt===job.startedAt)render();
  }
}

async function startCollection(source,control){
  if(startingScoop||!serverReady)return;
  startingScoop={source,location:state.location};
  control.disabled=true;
  control.textContent='Starting…';
  try{
    await change({type:'scoop-start',target:source});
  }finally{
    startingScoop=null;
    if(!state.scoop&&view==='chart')renderChart();
  }
}

// The practice ship refits on this copy only: nothing goes to the server.
function practiceChange(command){
  if(!/^module-|^power-route$|^base-refit$|^base-debug-ship$/.test(command.type)){$('feedback').textContent='This is the practice ship: only fitting changes work here.';return false;}
  const result=F.act(state,command);
  if(result.error){$('feedback').textContent=result.error;return false;}
  state=result.state;state.hullHP=F.modules.stats(state).hull;moving=null;
  FrontierCrew.commission(state);
  $('feedback').textContent=result.message||'';
  renderShip();
  return true;
}
function startPracticeFit(subject){
  if(practiceFit||!serverReady)return;
  practiceFit={real:state,pending:null};
  state=structuredClone(subject);
  Object.assign(state,{debugMode:true,battle:null,scoop:null,interstice:null,portDock:null,clanDocked:null});state.hullHP=F.modules.stats(state).hull;
  moving=null;shipBay.part=null;shipBay.panel='fitting';slot='drive';fitPoint=0;
  fitCell=F.modules.equipmentBays(state)[0]?.start??0;
  view='ship';render();window.scrollTo(0,0);
}
function endPracticeFit(){
  const {real,pending}=practiceFit;
  ShipCombat.savePracticeFit(state);
  practiceFit=null;state=real;
  moving=null;shipBay.part=null;slot='drive';fitPoint=0;
  fitCell=F.modules.equipmentBays(state)[0]?.start??0;
  if(pending)acceptServer(pending);
  scheduleServerPoll();
}
document.addEventListener('practice-fit',event=>startPracticeFit(event.detail));

async function change(command,retryConflict=true,stopJob=null) {
  if(practiceFit)return practiceChange(command);
  const startJob=command.type==='scoop-start'?startingScoop:null;
  if(startJob||stopJob!==null){
    const sameJob=()=>startJob?state.location===startJob.location&&!state.scoop:state.scoop?.startedAt===stopJob;
    const deadline=performance.now()+8000;
    while((commandBusy||refreshing)&&sameJob()&&performance.now()<deadline)
      await new Promise(resolve=>setTimeout(resolve,50));
    if(!sameJob())return false;
    if(commandBusy||refreshing){
      $('feedback').textContent='Still waiting for the server. Try the collection action again.';
      return false;
    }
  }
  if(!serverReady||commandBusy||refreshing)return false;
  command=clanCommandFor(command);
  const signalJump=command.type==='receiver'&&command.op==='launch';
  const siteExit=command.type==='exit-interstice'&&state.interstice?.site;
  const isJump = signalJump||['jump','route','debug-teleport','exit-interstice'].includes(command.type);
  if (isJump && flight) return false;
  if(isJump)CrewComms.hideChart();
  const quote = signalJump?Radio.approach(state,state.radio?.track):siteExit?F.intersticeQuote(state,command.target):
    command.type === 'jump' ? F.jumpQuote(state,command.target) :
    command.type === 'route' ? F.route(state,command.direction) : null;
  const drive = F.modules.stats(state).drive;
  const timing = quote && !quote.error ? jumpTiming(quote.ly,drive) : null;
  commandBusy = true;
  if (timing) {
    const animateDeparture=(command.type==='jump'||signalJump||siteExit)&&view==='chart'&&!stellarMotionPreference.matches;
    const leadIn=animateDeparture?timing.approach:0;
    if(!animateDeparture||!industrialBridge())
      $('save-status').textContent = 'Charging ' + F.drives[drive].name + ' · ' + quote.ly.toFixed(1) + ' LY';
    FlightAudio.play('jump-charge',(leadIn+timing.charge)/1000);
    if(animateDeparture){
      // The flight camera can aim between catalogue stars without registering a new star.
      const signal=signalJump?state.radio.track:null;
      const target = signal?F.originFor(state):F.recordAt(state.seed,command.target);
      const from = navPosition();
      const to = signal?signal.locked:F.worldPoint(target);
      if(signal)ContactArt.ready(signal);
      const surveyed = surveyedAt(target.id);
      const system = worldStore.surveyed(state.seed,target);
      selected=target.id;
      orbitalFocus=null;
      const departureTime=timing.approach;
      flight={from,to,system,signal,surveyed,ly:quote.ly,startScale:orbitalScaleFor(target.id),distantScale:jumpPreviewScale(quote.ly,!surveyed&&classifiedAt(target.id)),arrivalDuration:timing.arrival,
        travelZoom:Math.max(MIN_CHART_ZOOM,mapZoom*(.72-.14*jumpDistanceFactor(quote.ly))),approachFrom:mapCenter||from,phase:'approach',start:performance.now(),duration:departureTime,
        center:mapCenter||from,zoom:mapZoom,progress:0};
      $('chart').classList.add('jump-orbital-preview');
      renderChart();
      requestAnimationFrame(animateJump);
      await new Promise(resolve=>setTimeout(resolve,departureTime));
      if(flight){
        flight.phase='charge';
        flight.start=performance.now();
        flight.center=from;
        flight.zoom=Math.max(mapZoom*1.35,1.9);
      }
    }
    await new Promise(resolve => setTimeout(resolve,timing.charge));
  }
  $('save-status').textContent = 'Saving action…';
  let result;
  try { result=await FrontierOnline.command(command,serverRevision,FrontierOnline.requestId()); }
  catch(e){
    finishJumpCamera();
    $('feedback').textContent=e.message;
    $('save-status').textContent='Action not confirmed · reconnecting';
    commandBusy=false;
    const failedRevision=serverRevision;
    await refreshServer();
    if(command.type==='port-dock'&&state.portDock===command.site||command.type==='port-undock'&&!state.portDock)return true;
    if((command.type==='base-dock'||command.type==='base-found')&&logistics.docked(state)&&state.home.planet===(command.target||state.home.planet))return true;
    if(command.type==='base-launch'&&state.home&&!state.home.docked)return true;
    if(e.status===409&&retryConflict&&(['base-dock','base-found','base-launch','port-dock','port-undock','bookmark-name','economy-base-price'].includes(command.type)||command.approach||startJob||stopJob!==null)&&serverRevision!==failedRevision)
      return change(command,false,stopJob);
    return false;
  }
  commandBusy=false;
  // A finished survey shows on the system itself, so its result stays out of the status line (the log keeps it).
  $('feedback').textContent = result.error || (command.type==='scoop-start'||/^Survey complete at /.test(result.message||'') ? '' : displayFlightMessage(result.message?.replace(/^Deep Scan classified/,"Spectral Survey classified")));
  if (result.error) {
    finishJumpCamera();
    $('save-status').textContent = '';
    if (timing) FlightAudio.play('miss');
    const status = $('puzzle-status');
    if (status) {
      status.textContent = result.error;
      if (!timing) FlightAudio.play('miss');
    }
    return false;
  }
  if(state.location!==result.state.location||result.state.interstice||state.interstice){
    mapCenter=null;
    if (flight && view==='chart') {
      flight.transitZoom=flight.zoom;
      flight.phase='transit';
      flight.interstice=signalJump?null:result.state.interstice??null;
      flight.start=performance.now();
      flight.duration=timing.transit;
      flight.transitDuration=timing.transit;
      flight.progress=0;
    }
  }
  if(isJump)FlightAudio.play('jump-burst',(flight?.transitDuration??0)/1000);
  else FlightAudio.play(command.type==='scan'?'survey-honk':commandSounds[command.type]);
  const collection=state.scoop;
  const lastSpeech=state.shipWatch?.saidAt,hadRuinMission=!!state.ruinMission;
  const beforeArrival={location:state.location,interstice:state.interstice,sighting:state.mirrorSighting};
  const returningHome=state.expedition&&['base-dock','clan-base-land','base-found'].includes(command.type);
  const oldDiscoveries=state.discoveries,oldStories=state.radio?.stories;
  acceptServer(result);
  if(returningHome)ExpeditionUI.homecoming();
  DiscoveryUI.arrive(oldDiscoveries);
  ReceiverUI.arrive(oldStories);
  if(command.type==='scoop-start'){
    scoopCamera=true;
    scoopExit=null;
    scoopDescent=state.scoop?{jobStartedAt:state.scoop.startedAt,localStart:performance.now()}:null;
  }
  if(!state.scoop)finishScoopCamera(collection);
  if(command.type==='scoop-tune'&&state.scoop){updateCockpitHeat();return true;}
  if(result.scanned)worldStore.put(state.seed,result.scanned);
  if (command.type === 'module-move') moving=null;
  baseAfterCommand(command);
  if (command.type !== 'scoop-finish' && !command.type.startsWith('bookmark-')) puzzle = null;
  if (result.eventOutcome) {
    completedEvent = { ...result.eventOutcome, systemId: state.location };
    orbitalSignal = null;
  } else if (isJump || command.type === 'engage' || command.type === 'clan-base-sortie') {
    completedEvent = null;
  }
  if(isJump){
    mirrorArrival=null;
    syncMirrorArrival(beforeArrival,result.encounter);
  }
  if (isJump) selected = flight?.system.id ?? ((mirrorArrival||command.type==='debug-teleport'||command.type==='exit-interstice') ? state.location : lockedPassengerTarget() || state.location);
  if (command.type === 'base-found'){discoveryCredits.delete(state.location);view='homebase';}
  if (command.type === 'clan-base-found'){discoveryCredits.delete(state.location);view='homebase';baseView='clan';}
  saveFlight();
  render();
  if(command.type==='faint'&&view==='chart'&&state.faintScans?.includes(state.location)){
    // The tuning console was tracking an unidentified carrier. Put the actual
    // sources in front of the pilot immediately, even when several share it.
    const sources=systemScan().filter(r=>r.source==='local'&&F.faintSignal(r));
    ReceiverUI.open('local',sources.map(r=>r.id));
  }
  if(command.type==='scan'&&view==='chart'&&!stellarMotionPreference.matches){
    const scanner=document.querySelector('#chart [data-receiver="local"]');
    if(scanner?.querySelector('.scanner-count'))scanner.animate([
      {boxShadow:'0 0 0 1px var(--pan-accent,#ffd18c)'},{boxShadow:'0 0 16px 5px transparent'}
    ],{duration:900,iterations:2});
  }
  if(!mirrorArrival&&!result.encounter&&!state.interstice){
    const escortStage=state.discoveries?.escort?.step;
    if(isJump&&escortStage>=2&&escortStage<=4&&!state.discoveries.escort.done&&oldDiscoveries?.escort?.step!==escortStage)
      CrewComms.say(state,'escort'+escortStage);
    else if(!oldDiscoveries?.scar&&state.discoveries?.scar?.origin===state.location)
      CrewComms.say(state,'scar');
    else if(!hadRuinMission&&result.scanned&&state.ruinMission?.system===result.scanned.id)
      CrewComms.say(state,'ruins');
    else if(command.type==='investigate'&&result.eventOutcome?.signalId===command.target&&['echo','dust'].includes(result.eventOutcome?.kind))
      CrewComms.say(state,result.eventOutcome.kind);
    else if(command.type==='faint')CrewComms.say(state,'isolated');
    else if(command.type==='investigate'&&result.eventOutcome)CrewComms.say(state,result.eventOutcome.report?'data':'investigated');
    else if(command.type==='port-dock'||command.type==='port-undock')CrewComms.say(state,command.type.slice(5));
    else if(isJump&&state.shipWatch?.speech&&state.shipWatch.saidAt!==lastSpeech)
      CrewComms.say(state,'jump',state.shipWatch.speech);
    else if(command.type==='scan'||command.type==='deep'||command.type==='receiver'&&command.op==='parallax'&&!command.effect)CrewComms.say(state,'mapped');
  }
  if(command.type==='scoop-start'&&state.scoop){
    const mode=state.scoop.thermal?.mode;
    CrewComms.say(state,F.giantBody(state.scoop.type)?'skim':mode==='core'||mode==='corona'?'siphon':'tap');
  }
  if ((command.type === 'engage' || command.type === 'clan-base-sortie' || command.type === 'investigate' || command.type === 'maw-investigate') && state.battle) openCockpitCombat();
  return true;
}
// The fight's backdrop is the object where it started: the system's star (or black hole) at the ship's location.
function combatScene(){
  const star=F.recordAt(state.seed,state.location);
  if(!star)return {};
  const type=surveyedAt(star.id)?star.type:state.deepScans?.[star.id];
  let active=true;
  try{if(type&&compactMotionType(type))active=blackHoleActive(worldStore.surveyed(state.seed,star)??star);}catch{}
  let nebula=null;
  try{nebula=F.localNebula(state.seed,state.galaxy,state.sector,star)?.type??null;}catch{}
  return {id:star.id,name:star.name,type,active,nebula};
}
// The bands of a ring the ship can drop into: one per band, so a two-band ring offers two.
function ringDropBands(object){
  // A star's disk is one band: an asteroid belt of rock, or a dusty debris or protoplanetary disk.
  if(object.parentKey==='disk')return object.material==='Rocky'
    ?[{material:'Rocky',kind:'broad',label:'Drop down to the asteroid belt'}]
    :[{material:'Dusty',kind:'debris',label:'Drop down into the '+(object.name.startsWith('Protoplanetary')?'protoplanetary':'debris')+' disk'}];
  const planet=object.planet,kind=planet&&visiblePlanetRings(planet.rings,planet.name,planet.type);
  if(!kind)return [];
  const bands=ringBandLayout(kind,planet.name,planet.type);
  const names=bands.length===2?['inner','outer']:bands.length===3?['inner','middle','outer']:[''];
  return bands.map((band,i)=>({material:band.material,kind,label:'Drop down to '+(names[i]?'the '+names[i]+' ':'the ')+band.material.toLowerCase()+' ring'}));
}
function ringDropBlocked(){
  if(state.battle)return 'Finish the engagement first.';
  if(state.scoop)return 'Finish or cancel fuel collection first.';
  if(state.interstice)return 'Jump out first.';
  if(state.home?.docked||state.portDock)return 'Undock before dropping into the ring.';
  return '';
}
function ringDropControls(object){
  const bands=ringDropBands(object),blocked=ringDropBlocked();
  if(!bands.length)return '';
  const kit=F.modules.mountedWeapons(state).map(({weapon:w})=>w);
  const bay=F.modules.layout(state).grid.some(m=>m.kind==='survey'&&F.modules.specs.survey[m.tier]?.id==='prospector');
  const tools=[...new Set(kit.filter(w=>w.miningYield||w.miningHardware).map(w=>w.name))];
  const advice=tools.length?'Scan first for better recovery.':kit.some(w=>w.type!=='Missile')?'Guns recover only 23%. Fit a Mining Laser.':'Fit a Mining Laser to extract ore.';
  return '<div class="ring-extraction-controls ring-drop-controls">'+bands.map((band,i)=>
    '<button type="button" data-ring-drop="'+i+'"'+(blocked?' disabled':'')+'>'+band.label+'</button>').join('')+
    '<small>'+(blocked||(bay?'Prospector':'Manual scan')+' · '+(tools.length?tools.join(' + ')+' · ':'')+advice+' Watch for pirates.')+'</small></div>';
}
// Pirates patrol where they are known to be; elsewhere they still roam, and public depots are watched.
function ringPirateOdds(star){
  if(star.id.endsWith(':0'))return .05;
  return star.encounter==='Pirate'&&!(state.victories||[]).includes(star.id)?.5:.15;
}
function dropToRing(star,object,bandIndex){
  if(ShipCombat.active||ringDropBlocked())return;
  const band=ringDropBands(object)[bandIndex];
  if(!band)return;
  const belt=object.parentKey==='disk',index=belt?null:Number(object.parentKey.split('-')[1]);
  const ringId=star.id+'/'+(belt?'ring-disk':'ring-body-'+index);
  const nest=band.material==='Metallic'&&F.random(ringId+'/'+bandIndex+'/gnawer-nest/'+Math.floor(Date.now()/3600000))<.3;
  ShipCombat.open({state,scene:combatScene(),mining:{material:band.material,kind:band.kind,ringId,band:bandIndex,nest,belt,
    pirates:ringPirateOdds(star),planetType:object.planet?.type||'Gas giant'},again:true,onEnd:result=>{
    const unloaded=change({type:'ring-mine',...(belt?{target:'belt'}:{index}),band:bandIndex,outcome:result.outcome,hull:result.hull,ammo:result.ammo,
      haul:result.haul,raidKills:result.raidKills,raiders:result.raiders});
    // Go again: straight back into the same band once the haul is in the hold.
    if(result.again)Promise.resolve(unloaded).then(()=>dropToRing(star,object,bandIndex));
  }});
}
function openCockpitCombat(){
  if(!state.battle||ShipCombat.active)return;
  const onEnd=result=>{
    change({type:'combat-resolve',outcome:result.outcome,hull:result.hull,absorbed:result.absorbed,ammo:result.ammo,haggled:result.haggled===true,mercDown:result.mercDown===true,trafficLost:result.trafficLost===true,
      ...(result.captainId?{captainId:result.captainId,captain:result.captain}:{})});
  };
  // In a crew or squadron the helm hosts the fight online and the others join it.
  if(!state.battle.traffic&&globalThis.FrontierParty?.fight({state,enemy:state.battle.enemy,enemyClass:state.battle.fauna,ambush:state.battle.ambush||null,scene:combatScene(),onEnd}))return;
  const captain=globalThis.FrontierCrew?.captainFor(state)||null;
  ShipCombat.open({state,enemy:state.battle.enemy,enemyClass:state.battle.fauna,ambush:state.battle.ambush||null,scene:combatScene(),onEnd,captain,hail:pirateHail(captain)});
}
// Some pirate patrols open a channel before they attack. The answers were rolled on the server's terms (see crew.js).
const WANTED_LINES=[
  'You know my name, pilot. Everyone on these lanes does. Pay up and live to spend the rest.',
  'There\'s a price on my head and a price on your hull. Only one of them gets paid today.',
  'A bounty hunter? No. Just unlucky. Hand it over and I\'ll forget your face.',
];
function pirateHail(wanted=null){
  const C=globalThis.FrontierCrew;
  if(!C?.hails(state))return null;
  const key=state.seed+'/'+state.location+'/'+(state.victories?.length||0)+'/hail',r=k=>F.random(key+'/'+k);
  const names=['Vex','Mako','Rook','Cinder','Hex','Sixgun','Ghost','Grit'];
  return {demand:C.demandText(C.demand(state)),low:C.demandText(C.demand(state,true)),haggle:C.haggleWorks(state),bluff:C.bluffWorks(state),
    ignore:C.ignoreWorks(state),bluffOdds:C.bluffOdds(state),opener:Math.floor(r('opener')*4),
    ...(wanted?{wanted:wanted.reward,line:wanted.grudge?'You again. I owe you for last time, and I always pay my debts. You pay first.':WANTED_LINES[Math.floor(r('wanted')*WANTED_LINES.length)]}:{}),
    captain:wanted?{first:wanted.first,nick:wanted.nick,last:wanted.last,face:wanted.face,portraitIndex:wanted.portraitIndex,kind:'merc'}:
      {first:['Captain','Boss','Old','Mad','Red'][Math.floor(r('title')*5)],nick:names[Math.floor(r('nick')*names.length)],last:['Varga','Kowal','Brask','Teague','Rourke'][Math.floor(r('last')*5)],face:Math.floor(r('face')*1e9),kind:'merc'}};
}
// This week's wanted captains, for the port bounty board.
function wantedBoardMarkup(){
  const C=globalThis.FrontierCrew;
  if(!C?.wanted)return '';
  const now=Date.now(),list=C.wanted(now),ends=(C.weekOf(now)+1)*C.WEEK;
  const zone=C.zoneOf(state),days=Math.max(1,Math.ceil((ends-now)/C.DAY));
  return '<h4>Wanted captains</h4><p class="subtle">Named pirate captains, posted by every port. Each haunts one region: their patrols are the ones they lead. '+
    'Kill the captain for the bounty and their hold. One who gets away, or that you pay off, holds a grudge: the bounty rises and they come looking for you. '+
    'The list changes in '+days+' day'+(days===1?'':'s')+'.'+(state.bounties?.kills?' You have claimed '+state.bounties.kills+' bount'+(state.bounties.kills===1?'y':'ies')+' worth '+formatMorrows(state.bounties.earned||0)+'.':'')+'</p>'+
    '<div class="crew-grid wanted-grid">'+list.map(cap=>{
      const done=C.claimed(state,cap),grudge=C.grudgeOf(state,cap),here=zone===cap.haunt;
      return '<article class="crew-card wanted'+(done?' claimed':'')+'" style="--crew:#ff7a5c"><img class="crew-face" alt="" width="72" height="72" src="'+C.portrait(cap)+'">'+
        '<div class="crew-body"><header><strong>'+portEscape(C.captainName(cap))+'</strong><small>'+portEscape(C.MERC_SHIPS[cap.cls]?.name||({marauder:'Bastion marauder'})[cap.cls]||cap.cls)+' · '+portEscape(cap.haunt)+'</small></header>'+
        '<p class="crew-bonus">'+portEscape(cap.crime)+'</p>'+
        '<p class="crew-wage">'+(done?'<b>Claimed.</b> You collected this one.':'<b>'+formatMorrows(C.captainBounty(state,cap))+'</b> dead'+(grudge?' · grudge ×'+grudge:''))+'</p>'+
        (done?'':'<p class="'+(here?'crew-down':'subtle')+'">'+(here?'Last seen in this region. Any pirate patrol here may be theirs.':'Hunts in the '+portEscape(cap.haunt)+'.')+'</p>')+
        '</div></article>';
    }).join('')+'</div>';
}
globalThis.FrontierParty?.hook({state:()=>state,scene:()=>combatScene(),refresh:()=>refreshServer(),feedback:text=>{$('feedback').textContent=text;},
  // Joining or leaving a crew or squadron changes the ship on screen: close any tuning puzzle and load it.
  switch:async()=>{puzzle=null;await refreshServer();render();}});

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
function backdrop(ctx, width, height, count, key, darkening = 0, coreGlow = 0, coreStars = null) {
  const voidFade = Math.max(0, 1 - darkening * 2.2);
  // Uniform deep obsidian base (pitch-dark neutral space in deep/rim skies with zero blue wash or diagonal banding).
  const t = Math.min(1, Math.max(0, darkening));
  const dark = Math.min(1, t * 1.15);
  const br = Math.round(2 * (1 - dark));
  const bg = Math.round(3 * (1 - dark));
  const bb = Math.round(6 * (1 - dark) + 1.2 * (1 - t * .75));
  ctx.fillStyle = 'rgb(' + br + ',' + bg + ',' + bb + ')';
  ctx.fillRect(0, 0, width, height);
  if (voidFade > .04) {
    ctx.save();
    ctx.globalAlpha = voidFade * .24;
    glow(ctx, width * .69, height * .22, width * .42, '#251c4230');
    glow(ctx, width * .24, height * .76, width * .36, '#0d26382a');
    ctx.restore();
  }
  if (coreGlow > .003) {
    const a0 = coreGlow * .42 * (1 - t * .85);
    const cg = ctx.createRadialGradient(width * .52, height * .48, 0, width * .52, height * .48, Math.max(width, height) * .56);
    cg.addColorStop(0, 'rgba(196, 162, 128, ' + a0.toFixed(4) + ')');
    cg.addColorStop(.42, 'rgba(196, 162, 128, ' + (a0 * .34).toFixed(4) + ')');
    cg.addColorStop(.78, 'rgba(196, 162, 128, ' + (a0 * .06).toFixed(4) + ')');
    cg.addColorStop(1, 'rgba(196, 162, 128, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, width, height);
  }
  for (let i = 0; i < count; i += 1) {
    const roll = tag => F.random(key + '/' + i + '/' + tag);
    const emphasis = coreStars && i >= coreStars.start ? coreStars.emphasis : 0;
    ctx.globalAlpha = .10 + roll('a') * .55 + emphasis * .17;
    const radius = .35 + roll('r') ** 4 * 1.1 + emphasis * .27;
    disc(ctx, roll('x') * width, roll('y') * height, radius, i % 4 ? '#bccdff' : '#ffe0c0');
  }
  ctx.globalAlpha = 1;
}
function orbitalNebulae(seed,star) {
  const {galaxy,sector,cell}=F.address(star.id);
  const point=F.worldPoint(star),wrap=F.isMorrow(galaxy,sector);
  const side=F.frontierSide,high=F.frontierHeight;
  const column=cell%side,row=Math.floor(cell/side);
  const candidates=new Set([0]);
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
    const x=column+dx,y=row+dy;
    if(!wrap&&(x<0||y<0||x>=side||y>=high))continue;
    candidates.add(((y+high)%high)*side+(x+side)%side);
  }
  const visible=[];
  for(const candidate of candidates){
    const cloud=F.nebulaPatch(seed,galaxy,sector,candidate);
    if(!cloud)continue;
    const dx=cloud.x-point.x,dy=cloud.y-point.y;
    const angle=Math.atan2(dy,dx)-cloud.rotation+Math.PI;
    const across=Math.cos(angle),along=Math.sin(angle)/cloud.aspect;
    const edge=F.nebulaEdge(cloud,Math.atan2(along,across))/Math.hypot(across,along);
    const gap=Math.max(0,Math.hypot(dx,dy)-edge);
    const proximity=Math.max(0,1-gap/22);
    // A stellar nucleus is always shown in its own nebula, even when looking away.
    const host=star.nebulaHost===cloud.type&&cell===candidate;
    if(!host&&F.random(seed+'/'+star.id+'/'+cloud.name+'/orbital-visibility')>=.88*proximity)continue;
    visible.push({cloud,dx,dy,proximity});
  }
  return visible.sort((a,b)=>a.proximity-b.proximity);
}

// Chart coordinates increase east and south. Store a compass point, never a free angle.
const skyHeadings=F.compass;
function orbitalHeading(star){
  if(flight?.system.id===star.id)return F.jumpHeading(flight.from,flight.to,state.heading);
  if(star.id!==state.location)return F.jumpHeading(navPosition(),F.worldPoint(star),state.heading);
  if(skyHeadings.includes(state.heading))return state.heading;
  const last=state.recentJumps?.at(-1);
  const from=last?.to===star.id&&F.recordAt(state.seed,last.from);
  return from?F.jumpHeading(F.worldPoint(from),F.worldPoint(star)):'E';
}

function skyProfile(star,heading){
  const point=F.worldPoint(star),g=F.primaryGalaxy;
  const {galaxy,sector}=F.address(star.id);
  const x=point.x*2/g.width,y=point.y*2/g.height;
  const radius=F.isMorrow(galaxy,sector)?Math.min(1,Math.hypot(x,y)):.65;
  const angle=skyHeadings.indexOf(heading)*Math.PI/4;
  const bearing=Math.atan2(-point.y,-point.x)-angle;
  const delta=Math.atan2(Math.sin(bearing),Math.cos(bearing));
  const cosD=Math.cos(delta);
  const dirWeight=Math.min(1,radius*10);
  const inward=dirWeight*Math.max(0,cosD);
  const flank=dirWeight*Math.max(0,1-Math.abs(cosD));
  const outward=dirWeight*Math.max(0,-cosD);
  const core=Math.max(0,1-radius/.36);
  // Only omnidirectionally bathed in core glow inside the innermost nucleus (r < 0.08); elsewhere core glow faces coreward!
  const nucleus=Math.max(0,1-radius/.08);
  const coreView=core*(nucleus+(1-nucleus)*(inward*.95+flank*.22));
  // Smooth anti-center falloff: looking outward fades steadily from mid-disk to near-empty void by r = 0.72.
  const outwardDrop=outward*Math.max(0,Math.min(1,(radius-.18)/.52));
  const arm=.5+.5*Math.cos((Math.atan2(y,x)-radius*g.armTwist)*g.armCount);
  const middle=Math.sin(radius*Math.PI);
  const density=42+(1900*(1-radius)**2.2+4000*coreView**1.6+
    middle**2*(260+380*arm))*(1-.68*outwardDrop)+radius*(1-nucleus)*(inward**1.6*960+flank**1.8*160);
  return {radius,core,nucleus,coreView,outwardDrop,arm,middle,inward,flank,outward,delta,density,headingAngle:angle};
}

// Deep-contrast silky galactic starlight & sheared dark dust rifts; returns transmission/glow fields for native-pixel stars.
function galacticDust(ctx,width,height,profile,seed,scale=1){
  const {radius,core,nucleus,coreView,outwardDrop,arm,middle,inward,flank,outward,delta}=profile;
  // Ease smoothly from a sleek Milky Way band into a crisp foreshortened edge-on spiral disk at the rim.
  const t=Math.max(0,Math.min(1,(radius-.58)/.31));
  const rim=t*t*(3-2*t);
  const invRim=1-rim;
  const thickness=Math.min(.042,.017*width/height);
  const dw=Math.max(1,Math.min(1120,Math.ceil(width*Math.min(1,Math.max(.62,scale*.65)))));
  const dh=Math.max(1,Math.min(580,Math.ceil(height*Math.min(1,Math.max(.62,scale*.65)))));
  const dust=document.createElement('canvas');
  dust.width=dw;dust.height=dh;
  const g=dust.getContext('2d'),image=g.createImageData(dw,dh);
  const data=image.data;
  // Per-pixel star-cloud density & dust-transmission maps used to place razor-sharp 1px stars occluded by dark dust lanes.
  const starField=new Float32Array(dw*dh);
  const dustTrans=new Float32Array(dw*dh);
  dustTrans.fill(1);

  const slope=.24*Math.sin(seed*.17+1.1);
  // Natural angular projection: oblique (45°) places the core bulge clearly off to port/starboard; flanking (90°) puts it near the edge.
  const center=.5+delta/1.85;
  const dirFade=Math.max(.04,1-.88*outwardDrop);
  const bandStrength=(.082*coreView+.034*nucleus+middle*(.020+.042*arm)+.058*inward+.018*flank*(1-rim))*dirFade;
  const line=u=>.49+(1-.94*rim)*slope*(u-.5)+invRim*.034*Math.sin(u*4.2+seed*.7)+invRim*.011*Math.cos(u*8.6-seed*.4);
  const bandSigma=(.076+.066*coreView+.024*nucleus)*(1-.28*outwardDrop);
  const invBandSigma=1/Math.max(.025,bandSigma);
  const invThick=1/thickness;
  // Generous vertical envelope so outer-rim halo & Milky Way veil dissolve to zero long before any clipping boundary.
  const bandReach=rim>.5?Math.max(thickness*13,bandSigma*4.8+.08,.44):(bandSigma*5.0+.08);
  const seedA=seed|0,seedB=(seed+3719)|0,seedC=(seed+8191)|0,seedD=(seed+15401)|0;

  const lineY=new Float32Array(dw);
  const hubX=new Float32Array(dw);
  const rimBulge=new Float32Array(dw);
  const rimDisk=new Float32Array(dw);
  const rimOff2=new Float32Array(dw);
  const rimEdgeFade=new Float32Array(dw);
  const flankGrad=new Float32Array(dw);
  // Visibility of the distant galaxy disk at the outer rim: full inward, tapering cleanly across oblique/flanking, zero outward.
  const rimVisible=Math.max(0,Math.min(1,(Math.cos(delta)+.24)/1.06));
  const coreSign=delta>=0?1:-1;
  for(let i=0;i<dw;i++){
    const u=(i+.5)/dw;
    lineY[i]=line(u);
    const off=u-center;
    const off2=off*off;
    hubX[i]=Math.exp(-off2*13.5);
    rimBulge[i]=Math.exp(-off2*24);
    rimDisk[i]=Math.exp(-off2*8.4);
    rimOff2[i]=off2;
    // When looking sideways along the disk, the coreward side of the viewport glows gently warmer & brighter than the anti-center side.
    const toCoreSide=coreSign>0?u:(1-u);
    flankGrad[i]=flank*Math.pow(toCoreSide,1.8)*.75;
    const ef=Math.max(0,1-Math.max(0,(Math.abs(off)-.44)/.48));
    rimEdgeFade[i]=rimVisible*ef*ef*(3-2*ef);
  }

  const aspect=width/Math.max(1,height);
  const ditherSeed=(seedA&255)*.0137;
  for(let j=0;j<dh;j++){
    const v=(j+.5)/dh;
    const rowPix=j*dw;
    const rowOff=rowPix*4;
    const ignRow=j*.00583715+ditherSeed;
    for(let i=0;i<dw;i++){
      const dy=v-lineY[i];
      if(Math.abs(dy)>bandReach)continue;
      if(rim>.96&&rimEdgeFade[i]<=.0004)continue;
      const u=(i+.5)/dw;
      const ux=u*aspect;

      // Gentle large-scale shear along the galactic plane + fine anisotropic dark dust filaments (no curly camo swirls).
      const shear=rotatedFbm(ux*1.45+1.3,dy*4.2-2.1,seedA,2)-.5;
      const broadCloud=rotatedFbm(ux*2.4+shear*.55,dy*6.5+shear*.35,seedA+11,3)-.5;
      const midCloud=rotatedFbm(ux*6.2+shear*.9,dy*16.5-shear*.45,seedB+23,2)-.5;
      const fineDust=nebulaNoise(ux*18+midCloud*1.4,dy*42+broadCloud*1.1,seedC)-.5;

      const h=(dy+.048*broadCloud+.015*midCloud)*invBandSigma;
      const h2=h*h;

      // High-contrast sheared Great Rift dark dust lanes that cut deep toward ink-black space.
      const riftBase=rotatedFbm(ux*3.1+shear*.75,dy*11.5+broadCloud*.65,seedC+71,3);
      const riftFil=1-Math.abs(2*rotatedFbm(ux*7.5+midCloud*.8,dy*24-shear*.6,seedD+97,2)-1);
      const riftAxis=(h+.28*broadCloud+.14*midCloud)*1.75;
      const riftBand=Math.exp(-riftAxis*riftAxis);
      const riftBroad=riftBand*Math.max(0,(riftBase-.34)*1.55);
      const riftSharp=Math.exp(-h2*1.65)*Math.max(0,(riftFil-.52)*1.55)*(.4+.6*riftBase);
      const dustAbsorb=Math.min(.92,(riftBroad*.86+riftSharp*.54)*(.90-.18*nucleus)*(1-.55*outwardDrop));
      const trans=1-dustAbsorb;

      // Silky, restrained unresolved starlight veil with clear directional brightness & color-temperature shift.
      const bandBase=Math.exp(-h2*.72)*(bandStrength+flankGrad[i]*.028*(1-rim));
      const hub=(inward+flank*.28+nucleus*.55)*hubX[i]*Math.exp(-h2*.46);
      const veilMod=Math.max(.52,1+broadCloud*.78+midCloud*.32+fineDust*.14);
      const softHalo=Math.exp(-h2*.22)*(.020*coreView+.014*inward*hubX[i]);
      let bright=Math.max(0,(bandBase+.22*hub)*veilMod*trans+softHalo*(.35+.65*trans));
      // Warm champagne-gold when facing core/bulge; cool sapphire-silver when flanking or facing anti-center!
      let gold=Math.min(1,(coreView*.82+nucleus*.65+hub*1.55+flankGrad[i]*.26)*(1-.88*outwardDrop));
      let starCloud=Math.max(0,(Math.exp(-h2*.78)*(.12+.76*inward+.28*flank+.48*coreView+.26*nucleus)*dirFade+hub*1.05)*veilMod);
      let effectiveTrans=trans;

      // Outer rim: crisp foreshortened edge-on spiral galaxy with warm golden bulge, smooth elliptical halo & dark dust lane.
      if(rim>0){
        const bul=rimBulge[i],dsk=rimDisk[i],vis=rimEdgeFade[i],off2=rimOff2[i];
        const z=dy*invThick+.08*midCloud+.05*fineDust;
        const z2=z*z;
        // Smooth C-infinity hyperbolic-Gaussian vertical profile (eliminates sharp |z| triangular tip at outer disk edges).
        const thinDisk=Math.exp(-Math.sqrt(z2+.22)*1.75);
        const diskVeil=Math.exp(-z2*.22);
        const bulgeGlow=bul*Math.exp(-z2*.28);
        const haloGlow=Math.exp(-(off2*14.5+z2*.095));
        // Patchy, organic filamentary equatorial dust wisps (no stark ruler-straight black slit slicing the galaxy).
        const eqWarp=z+.34*broadCloud+.22*midCloud+.10*fineDust;
        const eqCore=Math.exp(-eqWarp*eqWarp*7.5);
        const dustPatches=Math.max(0,(riftBase-.26)*1.45)*(.55+.45*Math.max(0,(riftFil-.30)*1.4));
        const eqDust=eqCore*dustPatches*dsk;
        const eqAbsorb=Math.min(.56,eqDust*(.66-.16*bul));
        const rimTrans=1-eqAbsorb;
        const rimMod=Math.max(.62,1+broadCloud*.30+midCloud*.22+fineDust*.14);
        // Foreground bulge & outer halo shine gently in front of the dust wisps while disk & far-side light are softly occluded.
        const rimStarlight=(.24*dsk*thinDisk*rimMod+.16*bulgeGlow*(.92+.10*fineDust)+.030*dsk*diskVeil)*rimTrans+.09*bulgeGlow+.024*haloGlow;
        const rimBright=Math.max(0,rimStarlight*vis);
        const rimGold=Math.min(1,(.92*bulgeGlow+.32*haloGlow)/(bulgeGlow+.18*dsk*thinDisk+.35*haloGlow+.001)+eqAbsorb*.26);
        const rimStars=(Math.pow(dsk,.84)*(thinDisk*.92+diskVeil*.24)+bulgeGlow*.98+haloGlow*.18)*vis;
        bright=bright*invRim+rimBright*rim;
        gold=gold*invRim+rimGold*rim;
        starCloud=starCloud*invRim+rimStars*rim;
        effectiveTrans=effectiveTrans*invRim+rimTrans*rim;
      }

      const idx=rowPix+i;
      starField[idx]=starCloud;
      dustTrans[idx]=effectiveTrans;

      if(bright<=.0002)continue;
      const warm=Math.min(1,Math.max(0,gold));
      const cool=1-warm;
      const r=128*cool+244*warm;
      const gr=154*cool+206*warm;
      const b=236*cool+158*warm;
      const alpha=Math.min(.52,bright);
      // Interleaved Gradient Noise dithering removes 8-bit 1/255 alpha contour rings so outer glow dissolves seamlessly.
      const g1=(i*.06711056+ignRow)%1;
      const ign=(52.9829189*g1)%1;
      const a255=Math.floor(alpha*255+ign);
      if(a255<=0)continue;
      const k=rowOff+i*4;
      data[k]=Math.min(255,Math.floor(r+ign));
      data[k+1]=Math.min(255,Math.floor(gr+ign));
      data[k+2]=Math.min(255,Math.floor(b+ign));
      data[k+3]=Math.min(255,a255);
    }
  }
  g.putImageData(image,0,0);
  ctx.drawImage(dust,0,0,width,height);
  return {line,center,rim,thickness,dw,dh,starField,dustTrans,bandSigma};
}

function paintHeadingSky(ctx,width,height,star,heading,scale=1){
  const profile=skyProfile(star,heading);
  const {radius,core,nucleus,coreView,outwardDrop,inward,flank,outward,density}=profile;
  const key=star.id+'/sky/'+heading;
  const seed=Math.floor(F.random(key)*10000);
  const area=Math.max(.85,Math.min(4.8,width*height/165000));
  const skyDark=Math.min(1,.95*radius**1.05+.45*outwardDrop);
  backdrop(ctx,width,height,0,key,skyDark,.075*(1-radius)**3.8*(.25+.75*inward+.45*nucleus));
  if(radius>.60){
    // Tile & pan distant intergalactic galaxies by compass heading so each direction shows a distinct deep-field vista.
    const gal=distantGalaxies();
    const hIdx=Math.max(0,skyHeadings.indexOf(heading));
    const shift=Math.round(((hIdx/8)%1)*width);
    ctx.save();
    ctx.globalAlpha=Math.min(.96,(radius-.58)*2.45*(1-.48*inward));
    ctx.drawImage(gal,-shift,0,width,height);
    if(shift>0)ctx.drawImage(gal,width-shift,0,width,height);
    ctx.restore();
  }
  const {line,center,rim,thickness,dw,dh,starField,dustTrans,bandSigma}=galacticDust(ctx,width,height,profile,seed,scale);
  let hash=(seed+1)|0;
  const roll=()=>{hash=(Math.imul(hash,1664525)+1013904223)|0;return (hash>>>0)*2.3283064365386963e-10;};
  // Smooth approximate Gaussian in [-1, 1] (zero hard rectangular cutoff edges!).
  const gauss=()=>((roll()+roll()+roll()+roll())*.5-1);
  const coolPalette=['#a8ceff','#c8e0ff','#e4f0ff','#f8fbff'];
  const warmPalette=['#fff7ea','#ffe7c2','#ffd19b','#ffb47d'];
  // CRITICAL: Always snap & unsnap with the EXACT same positive scale so browser zoom < 100% never clips coordinates!
  const snapScale=Math.max(1,scale||1);
  const invScale=1/snapScale;

  ctx.save();
  // Layer 1: High-definition native 1px Milky Way star-cloud grain, genuinely occluded by dark Great Rift dust lanes.
  // Scales smoothly with direction: rich coreward, moderate flanking, sparse/fading anti-center!
  const dirGrain=(1-.86*outwardDrop);
  const grainCount=Math.round(((1000+3600*(1-radius)**1.4+3400*coreView+1400*nucleus)*dirGrain+2600*inward*(.55+.45*rim))*area);
  const vSpreadBand=bandSigma*2.35;
  for(let i=0;i<grainCount;i++){
    let u,v;
    const useRim=rim>.02&&roll()<rim;
    if(useRim){
      u=center+gauss()*.74;
      if(u<0||u>=1)continue;
      const dOff=u-center;
      const bulFactor=Math.exp(-dOff*dOff*16);
      const vSpreadRim=thickness*(2.1+bulFactor*2.2);
      v=line(u)+gauss()*vSpreadRim;
    }else{
      // Smoothly sample across full width (with soft Gaussian concentration toward core hub) — zero hard vertical edges!
      if(roll()<.42*inward){
        u=center+gauss()*.58;
      }else{
        u=roll();
      }
      if(u<0||u>=1)continue;
      v=line(u)+gauss()*vSpreadBand;
    }
    if(v<0||v>=1)continue;
    const ix=Math.min(dw-1,Math.max(0,(u*dw)|0));
    const iy=Math.min(dh-1,Math.max(0,(v*dh)|0));
    const idx=iy*dw+ix;
    const trans=dustTrans[idx];
    const cloudD=starField[idx];
    // Dark dust lanes block faint Milky Way stars; at the rim foreground disk stars still twinkle gently across patchy dust wisps.
    const dustGate=(1-rim)*trans*trans+rim*(.34+.66*trans);
    const keepProb=dustGate*Math.min(1,cloudD*1.45);
    if(keepProb<.004||roll()>keepProb)continue;
    const px=Math.floor(u*width*snapScale)*invScale;
    const py=Math.floor(v*height*snapScale)*invScale;
    const wDx=(u-center)*2.8;
    const warmBias=Math.max(0,(coreView*.56+nucleus*.35+inward*Math.exp(-wDx*wDx)*.44)*(1-.88*outwardDrop));
    const cRoll=roll();
    ctx.fillStyle=cRoll<warmBias?(cRoll<warmBias*.45?'#ffddb2':'#fff2dc'):(cRoll>.78?'#b4d4ff':'#dceaff');
    const a=(.10+.44*Math.pow(roll(),1.6))*(.42+.58*trans)*Math.min(1,.28+cloudD*.95);
    ctx.globalAlpha=Math.min(.88,a);
    const sz=roll()<.82?invScale:invScale*1.35;
    ctx.fillRect(px,py,sz,sz);
  }

  // Layer 2: Crisp resolved stars across the full sky with natural spectral diversity & rare diffraction flares.
  const totalStars=Math.round(Math.min(7200,density*Math.min(2.6,area*.78)));
  for(let i=0;i<totalStars;i++){
    let u=roll(),v=roll();
    const inPlane=roll()<(.34+.28*inward+.08*flank)*(1-.72*outwardDrop);
    if(inPlane){
      if(roll()<rim+(1-rim)*inward*(.45+.35*radius))u=center+gauss()*(.68-.04*rim);
      const dOff=u-center;
      const rimSpread=thickness*(2.2+Math.exp(-dOff*dOff*14)*2.4);
      const spread=rim>.35?Math.max(rimSpread,(.20+.10*coreView)*(1-rim*.75)):(bandSigma*2.6+.04);
      v=line(u)+gauss()*spread;
    }
    if(u<0||u>=1||v<0||v>=1)continue;
    const mag=roll();
    if(inPlane){
      const ix=Math.min(dw-1,Math.max(0,(u*dw)|0));
      const iy=Math.min(dh-1,Math.max(0,(v*dh)|0));
      const idx=iy*dw+ix;
      // At the outer rim, plane-clustered stars dissolve smoothly with the distant galaxy's own glow instead of forming a stray horizontal stripe.
      if(rim>.04){
        const rimKeep=(1-rim)+rim*Math.min(1,starField[idx]*2.35);
        if(roll()>rimKeep)continue;
      }
      if(mag<.84){
        const trans=dustTrans[idx];
        if(roll()>.20+.80*trans)continue;
      }
    }
    const px=u*width,py=v*height;
    const size=.32+Math.pow(mag,6.2)*1.18+.06*coreView;
    const cDx=(u-center)*2.8;
    const warmChance=(.18+.34*coreView+.16*nucleus+inward*Math.exp(-cDx*cDx)*.26)*(1-.62*outwardDrop);
    const pal=roll()<warmChance?warmPalette:coolPalette;
    const color=pal[Math.floor(roll()*pal.length)];
    const alpha=.18+.68*Math.pow(mag,.7)+.05*coreView;
    ctx.globalAlpha=Math.min(1,alpha);
    if(size>1.08&&roll()<.26){
      glow(ctx,px,py,size*3.4,color+'46');
      if(size>1.28&&roll()<.24){
        ctx.save();
        ctx.globalAlpha=alpha*.36;
        ctx.strokeStyle=color;
        ctx.lineWidth=.5;
        const armLen=size*4.4;
        ctx.beginPath();
        ctx.moveTo(px-armLen,py);ctx.lineTo(px+armLen,py);
        ctx.moveTo(px,py-armLen);ctx.lineTo(px,py+armLen);
        ctx.stroke();
        ctx.restore();
      }
    }
    if(size<.52){
      ctx.fillStyle=color;
      const snapX=Math.floor(px*snapScale)*invScale,snapY=Math.floor(py*snapScale)*invScale;
      const d=Math.max(invScale,size*1.35);
      ctx.fillRect(snapX,snapY,d,d);
    }else{
      disc(ctx,px,py,size,color);
    }
  }
  ctx.restore();
}

const headingSkies=new Map();
function orbitalBackdrop(ctx,width,height,star){
  const heading=orbitalHeading(star);
  const scale=Math.min(2,Math.hypot(ctx.getTransform().a,ctx.getTransform().b)||1);
  const key=[state.seed,star.id,heading,width,height,scale,'hq7'].join('/');
  let sky=headingSkies.get(key);
  if(!sky){
    sky=document.createElement('canvas');
    sky.width=Math.ceil(width*scale);sky.height=Math.ceil(height*scale);
    const g=sky.getContext('2d');g.scale(scale,scale);
    paintHeadingSky(g,width,height,star,heading,scale);
    if(headingSkies.size>=8)headingSkies.delete(headingSkies.keys().next().value);
    headingSkies.set(key,sky);
  }
  ctx.drawImage(sky,0,0,width,height);
  const hAngle=skyHeadings.indexOf(heading)*Math.PI/4;
  const nebBase=Math.min(Math.max(width,height)*.42,Math.min(width,height)*.78);
  for(const {cloud,dx,dy,proximity} of orbitalNebulae(state.seed,star)){
    const dist=Math.max(cloud.radius,Math.hypot(dx,dy));
    // Project nebula direction relative to the ship's current heading for 360° spatial coherence.
    const rel=Math.atan2(dy,dx)-hAngle;
    const bearing=Math.atan2(Math.sin(rel),Math.cos(rel));
    const ahead=.5+.5*Math.cos(bearing);
    const vis=proximity*(.38+.62*ahead);
    if(vis<.06)continue;
    const sx=width*(.5+Math.sin(bearing)*.34*(Math.hypot(dx,dy)/dist));
    const sy=height*(.5-Math.cos(bearing)*.14+.22*(F.random(cloud.name+'/elev')-.5));
    paintNebulaCloud(ctx,cloud,sx,sy,nebBase*(.58+.42*proximity),.18+.28*vis);
  }
}
let mapCenter=null;
// Keep the cockpit chart within 144 ly across, even with long-range sensors.
const MIN_CHART_ZOOM=.5;
let mapZoom=1;
let flight=null;
let lastFlightFrame=0;
let mapDrag=null;
let mapFrame=0;
let suppressMapClick=false;
const fogLayer=document.createElement('canvas');
let chartViewportCache=null;
const chartNodeElements=new Map();
const chartNodeTemplate=document.createElement('template');
let chartIntersticePin=null;
const baseChartScale=(width,height)=>Math.min(width/72,height/60);
function chartScale(width,height){return baseChartScale(width,height)*mapZoom;}
function setChartZoom(zoom,fromPinch=false){
  const next=Math.max(MIN_CHART_ZOOM,Math.min(2.5,zoom));
  if(next===mapZoom)return;
  mapZoom=next;
  if(fromPinch)moveMap(mapCenter||navPosition());
  else renderMap();
}
function syncMirrorArrival(before,encounter){
  if(state.interstice)return;
  const sighting=state.mirrorSighting;
  const arrived=state.location!==before.location||Boolean(before.interstice);
  const reported=sighting?.system===state.location&&sighting.seenAt!==before.sighting?.seenAt;
  if(encounter!=='mirror-flare'&&!reported&&!(arrived&&state.location==='0:0:215978:10'))return;
  mirrorArrival={id:state.location,startedAt:null};
  orbitalPhoto=null;
  orbitalFocus=null;
  orbitalSignal=null;
  if(flight)flight.mirror=true;
  else selected=state.location;
  if(view==='chart')setMobilePane('orbit');
}

function finishJumpCamera(){
  if(!flight)return;
  if (flight.phase==='transit'||flight.phase==='arrival'){
    orbitalZoom={id:null,scale:1,x:0,y:0};
    selected=mirrorArrival?.id||lockedPassengerTarget()||state.location;
  }
  flight=null;
  $('jump-art').hidden=true;
  $('chart').classList.remove('jump-orbital-preview');
  if(view==='chart')renderChart();
}
const easeJump = t => t*t*(3-2*t);
function jumpCockpitPhase(phase){
  return {approach:'Aligning',charge:'Charging',transit:'In transit',arrival:'Arriving'}[phase];
}

function updateJumpCockpit(phase){
  const readout=$('jump-cockpit-phase');
  const label=jumpCockpitPhase(phase);
  if(readout&&readout.textContent!==label){
    readout.textContent=label;
    if(readout.parentElement.classList.contains('bridge-transit'))readout.parentElement.dataset.phase=phase;
  }
}

function animateJump(now){
  if(!flight)return;
  const {from,to,phase,start,duration}=flight;
  updateJumpCockpit(phase);
  const progress=Math.min(1,Math.max(0,(now-start)/duration));
  if(view!=='chart'||(phase==='arrival'&&progress>=1)){finishJumpCamera();return;}
  if(phase==='transit'&&progress>=1){
    flight.phase='arrival';
    flight.orbitalPhase='arrival';
    updateJumpCockpit('arrival');
    flight.start=now;
    flight.duration=flight.arrivalDuration;
    flight.center=flight.interstice??to;
    flight.zoom=mapZoom;
    flight.progress=0;
    renderMap();
    systemArt(flight.system,flight.surveyed);
    requestAnimationFrame(animateJump);
    return;
  }
  if(now-lastFlightFrame>=32){
    const closeZoom=Math.max(mapZoom*1.35,1.9);
    const blend=phase==='approach'?easeJump(progress):Number(phase==='charge');
    const startPoint=phase==='approach'?flight.approachFrom:from;
    const endPoint=phase==='transit'||phase==='arrival'?(flight.interstice??to):from;
    const t=phase==='arrival'?1:phase==='charge'?0:easeJump(progress);
    flight.center={x:startPoint.x+(endPoint.x-startPoint.x)*t,y:startPoint.y+(endPoint.y-startPoint.y)*t};
    if(phase==='transit'){
      const pullback=easeJump(Math.min(1,progress/.38));
      const settle=easeJump(Math.max(0,(progress-.76)/.24));
      const wide=flight.transitZoom+(flight.travelZoom-flight.transitZoom)*pullback;
      flight.zoom=wide+(mapZoom-wide)*settle;
    }else flight.zoom=mapZoom+(closeZoom-mapZoom)*blend;
    flight.progress=progress;
    lastFlightFrame=now;
    renderMap();
  }
  if(selected===flight.system.id&&(phase==='approach'||phase==='transit'||flight.orbitalPhase!==phase)){
    flight.orbitalPhase=phase;
    flight.progress=progress;
    systemArt(flight.system,flight.surveyed);
    if(phase==='transit')paintOrbitalWarp(flight);
  }
  requestAnimationFrame(animateJump);
}
// Soft narrow tails with a white-hot leading edge, shared between jumps.
let warpSprites;
function jumpParticles(id){
  warpSprites??=['#83caff','#b499ff','#d6f8ff'].map(color=>{
    const sprite=document.createElement('canvas');
    sprite.width=128;sprite.height=24;
    const g=sprite.getContext('2d');
    const tail=g.createLinearGradient(0,0,128,0);
    tail.addColorStop(0,color+'00');
    tail.addColorStop(.62,color+'88');
    tail.addColorStop(.90,color);
    tail.addColorStop(.94,'#ffffff');
    tail.addColorStop(1,color+'00');
    g.fillStyle=tail;
    g.fillRect(0,0,128,24);
    const glow=g.createLinearGradient(0,0,0,24);
    for(const [at,alpha] of [[0,0],[.35,.2],[.46,.92],[.5,1],[.54,.92],[.65,.2],[1,0]])
      glow.addColorStop(at,'rgba(255,255,255,'+alpha+')');
    g.globalCompositeOperation='destination-in';
    g.fillStyle=glow;
    g.fillRect(0,0,128,24);
    return sprite;
  });
  return Array.from({length:540},(_,i)=>{
    const roll=tag=>F.random(id+'/warp/'+i+'/'+tag);
    const a=roll('angle')*Math.PI*2;
    const depth=i<300 ? .24 : i<470 ? .58 : 1;
    return {x:Math.cos(a),y:Math.sin(a),phase:roll('phase'),
      speed:(.58+depth*1.18)*(.78+.46*roll('speed')),
      size:(.87+depth*1.04)*(.72+.62*roll('width')),
      light:(.66+.34*depth)*(.55+.45*roll('light')),
      trail:depth**2*(.25+.32*roll('length')),
      sprite:warpSprites[Math.floor(roll('color')*3)]};
  });
}

// Midway between the overhead gauges (7.6%) and dashboard (60.5%).
const bridgeHorizon=.34;
function paintOrbitalWarp(approach) {
  const art=$('system-art');
  if(!art)return;
  const ctx=art.getContext('2d');
  const width=art.clientWidth,height=art.clientHeight;
  const strength=Math.sin(Math.PI*approach.progress)**.8;
  ctx.save();
  ctx.globalCompositeOperation='screen';
  const flash=Math.min(1,approach.progress*approach.duration/310);
  const x=width/2,y=height*(industrialBridge()?bridgeHorizon:.44);
  if(flash<1){
    const span=Math.max(width,height);
    const radius=span*(.025+flash*.76);
    const glow=ctx.createRadialGradient(x,y,0,x,y,Math.max(1,radius));
    glow.addColorStop(0,'#def4ffaf');
    glow.addColorStop(.24,'#8bd2ff42');
    glow.addColorStop(1,'#a5baff00');
    ctx.globalAlpha=(1-flash)**2*.52;
    disc(ctx,x,y,radius,glow);
    ctx.globalAlpha=(1-flash)*.56;
    ctx.strokeStyle='#c8eaff';
    ctx.lineWidth=1+2*(1-flash);
    ctx.beginPath();
    ctx.ellipse(x,y,radius,radius*.78,0,0,Math.PI*2);
    ctx.stroke();
  }
  if(strength>0&&!stellarMotionPreference.matches){
    const field=approach.warpField??=jumpParticles(approach.system.id);
    // Integrate the speed envelope in seconds to avoid frantic motion on short hops.
    const t=approach.progress;
    const travel=approach.duration*.001*(.82*t-.28*Math.sin(2*Math.PI*t)/(2*Math.PI));
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(width*.5,height*.48);
    const veil=ctx.createRadialGradient(0,0,.18,0,0,1.44);
    veil.addColorStop(0,'#26235b00');
    veil.addColorStop(.42,'#224c9330');
    veil.addColorStop(.78,'#5963cb58');
    veil.addColorStop(1,'#9475ed40');
    ctx.globalAlpha=strength*.7;
    ctx.fillStyle=veil;
    ctx.fillRect(-1,-1,2,2.2);
    ctx.restore();
    ctx.translate(x,y);
    const scale=Math.min(width,height)/900;
    for(const ray of field){
      const phase=(ray.phase+travel*ray.speed)%1;
      // Perspective acceleration and a soft birth outside the destination.
      const distance=.14+2.03*phase*phase;
      const dx=ray.x*width*.5,dy=ray.y*height*.48;
      const px=dx*distance,py=dy*distance;
      if(Math.abs(px)>x*1.5||py < -y*1.5||py>height*.84)continue;
      const length=2+Math.hypot(dx,dy)*ray.trail*strength*phase*phase;
      const thick=ray.size*(.4+phase)*Math.max(.7,scale);
      ctx.globalAlpha=strength*ray.light*Math.min(1,phase*phase*4.2);
      ctx.save();
      ctx.translate(px,py);
      ctx.rotate(Math.atan2(dy,dx));
      ctx.drawImage(ray.sprite,-length*.94,-thick*3,length,thick*6);
      ctx.restore();
    }
  }
  ctx.restore();
  if(approach.mirror||approach.interstice){
    // One slow dropout cycle every 640 ms, with a final blackout on arrival.
    const elapsed=approach.progress*approach.duration;
    const pulse=(.5+.5*Math.sin(elapsed/640*Math.PI*2))**3;
    const blackout=Math.max(pulse*.97,easeJump(Math.max(0,(approach.progress-.82)/.18)));
    ctx.fillStyle='rgba(2,3,7,'+blackout+')';
    ctx.fillRect(0,0,width,height);
  }
}

function paintJumpWake(ctx,flight,x,y) {
  const {from,to,phase,progress,duration,transitDuration} = flight;
  const elapsed = phase==='arrival' ? transitDuration+progress*duration : progress*transitDuration;
  const heading = Math.atan2(to.y-from.y,to.x-from.x);
  const interval = 18, lifetime = 440;
  for (let i=Math.max(0,Math.ceil((elapsed-lifetime)/interval)); i*interval<=Math.min(elapsed,transitDuration); i++) {
    const emitted = i*interval;
    const age = (elapsed-emitted)/lifetime;
    const along = easeJump(emitted/transitDuration);
    const sideways = Math.sin(i*2.39)*(3+age*18);
    const back = 10+age*14;
    const px = x({x:from.x+(to.x-from.x)*along})-Math.cos(heading)*back-Math.sin(heading)*sideways;
    const py = y({y:from.y+(to.y-from.y)*along})-Math.sin(heading)*back+Math.cos(heading)*sideways;
    ctx.globalAlpha = .86*(1-age)**2;
    disc(ctx,px,py,.85+(i%4)*.26,i%3===0?'#ffd3a1':'#a0e9fb');
  }
  ctx.globalAlpha = 1;
}
function paintJumpShip({ctx,width,height},flight){
  const x=width/2,y=height/2;
  const charging=flight.phase!=='transit';
  const power=charging?.55+.26*Math.sin(performance.now()/90):1;
  const heading=Math.atan2(flight.to.y-flight.from.y,flight.to.x-flight.from.x);
  ctx.save();
  glow(ctx,x,y,charging?24+power*15:30,'#8af2d5a0');
  ctx.translate(x,y);ctx.rotate(heading);
  ctx.fillStyle='#edfff8';ctx.beginPath();
  ctx.moveTo(14,0);ctx.lineTo(-9,-7);ctx.lineTo(-5,0);ctx.lineTo(-9,7);ctx.closePath();ctx.fill();
  ctx.restore();
}
function paintChartCloud(ctx,patch,x,y,scale){
  const radius=patch.radius*scale;
  paintNebulaCloud(ctx,patch,x(patch),y(patch),radius,Math.min(1,.56+radius/70));
  ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.fillStyle='#ffe0cf';
  ctx.fillText(patch.name,x(patch),y(patch)-radius*.55);
}
let chartOriginsState,chartOrigins,chartTopology;
const navPosition=()=>state.interstice??F.worldPoint(F.originFor(state));
function chartExploredOrigins(){
  if(chartOriginsState!==state){
    const topology=JSON.stringify([state.seed,state.galaxy,state.sector,state.interstice?.x,state.interstice?.y,state.visited]);
    if(chartTopology!==topology){
      chartTopology=topology;
      chartOrigins=F.exploredOrigins(state);
      if(state.interstice)chartOrigins=[...chartOrigins,state.interstice];
    }
    chartOriginsState=state;
  }
  return chartOrigins;
}
function clampMapToExplored(center,origins){
  let nearest=center,best=Infinity;const sight=chartSight();
  for(const origin of origins){
    const dx=center.x-origin.x,dy=center.y-origin.y;
    const distance=Math.hypot(dx,dy);
    if(distance<=sight)return center;
    if(distance>=best)continue;
    best=distance;
    const ratio=sight/distance;
    nearest={x:origin.x+dx*ratio,y:origin.y+dy*ratio};
  }
  return nearest;
}
function moveMap(center){
  const origins=chartExploredOrigins();
  mapCenter=clampMapToExplored(center,origins.length?origins:[F.worldPoint(F.originFor(state))]);
  if(!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;if(view==='chart')renderMap();});
}
// Sensors chart what the deep scanner can reach: the fog opens to the scan range around every system you've visited.
// Systems you already know (visited, surveyed or deep-scanned) stay charted wherever they are.
let chartSightMemo=null;
function chartSight(){
  const m=chartSightMemo;
  if(m?.state!==state||m.layout!==state.layout||m.hull!==state.hull||m.career!==state.career){
    const scan=F.deepScanRange(state);
    chartSightMemo={state,layout:state.layout,hull:state.hull,career:state.career,sight:F.debugMode(state)?Math.max(F.revealRange,scan):scan};
  }
  return chartSightMemo.sight;
}
function chartKnown(){
  const known=new Set([...(state.visited||[]),...F.surveys(state),...Object.keys(state.deepScans||{})]);
  return star=>known.has(star.id);
}
function chartMapViewport(center,width,height,scale,origins) {
  const prior=chartViewportCache;
  const padX=Math.ceil(width*.30),padY=Math.ceil(height*.30),sight=chartSight();
  if(prior?.origins===origins&&prior.sight===sight&&prior.known===state&&prior.width===width&&prior.height===height&&prior.scale===scale&&
      Math.abs(center.x-prior.center.x)*scale<=padX&&Math.abs(center.y-prior.center.y)*scale<=padY)return prior;
  fogLayer.width=Math.ceil(width)+2*padX;
  fogLayer.height=Math.ceil(height)+2*padY;
  const radius=Math.hypot(fogLayer.width,fogLayer.height)/2/scale+3;
  const reveals=origins.filter(point=>F.distance(point,center)<=radius+sight);
  const candidates=F.visibleCatalog(state,center,radius,reveals,undefined,sight,chartKnown()).map(star=>({star,point:F.worldPoint(star)}));
  const fog=fogLayer.getContext('2d');
  const r=sight*scale;
  fog.fillStyle='#050914e0';
  fog.fillRect(0,0,fogLayer.width,fogLayer.height);
  fog.globalCompositeOperation='destination-out';
  fog.beginPath();
  for(const point of reveals){
    const x=width/2+padX+(point.x-center.x)*scale;
    const y=height/2+padY+(point.y-center.y)*scale;
    fog.moveTo(x+r,y);
    fog.arc(x,y,r,0,Math.PI*2);
  }
  fog.fill();
  fog.globalCompositeOperation='source-over';
  chartViewportCache={origins,sight,known:state,width,height,scale,center:{...center},padX,padY,candidates};
  return chartViewportCache;
}

function renderMap(){
  const surface=canvas('map-art');
  if(!surface)return;
  const {ctx,width,height}=surface;
  const here=F.originFor(state);
  const midpoint=!flight&&state.interstice;
  const origin=midpoint||F.worldPoint(here);
  const center=flight?.center || mapCenter || origin;
  const scale=baseChartScale(width,height)*(flight?.zoom ?? mapZoom);
  const x=point=>width/2+(point.x-center.x)*scale;
  const y=point=>height/2+(point.y-center.y)*scale;
  const explored=chartExploredOrigins();
  const cached=chartMapViewport(center,width,height,scale,explored.length?explored:[origin]);
  const viewport=cached.candidates.filter(({point})=>x(point)>-16&&x(point)<width+16&&y(point)>-16&&y(point)<height+16);
  backdrop(ctx,width,height,265,[state.seed,state.galaxy,state.sector].join('/'));
  const clouds = new Map();
  const cells = new Set(viewport.map(({star}) => F.address(star.id).cell));
  for (const cell of cells) {
    const cloud = F.nebulaPatch(state.seed, state.galaxy, state.sector, cell);
    if (cloud) clouds.set(cloud.name, cloud);
  }
  for (const cloud of clouds.values()) paintChartCloud(ctx, cloud, x, y, scale);
  FleetOps.territories(ctx,point=>({x:x(point),y:y(point)}),scale,width,height,false);
  ctx.strokeStyle='#859cdd29';ctx.beginPath();
  const grid=scale*10,mod=(n,d)=>(n%d+d)%d;
  for(let a=mod(x({x:0}),grid);a<width;a+=grid){ctx.moveTo(a,0);ctx.lineTo(a,height);}
  for(let a=mod(y({y:0}),grid);a<height;a+=grid){ctx.moveTo(0,a);ctx.lineTo(width,a);}
  ctx.stroke();
  ctx.drawImage(fogLayer,(cached.center.x-center.x)*scale-cached.padX,(cached.center.y-center.y)*scale-cached.padY);
  if(!flight)ReceiverUI.overlay(ctx,state,x,y,scale);
  const nodes = $('nodes');
  nodes.hidden = Boolean(flight);
  if(flight){
    $('jump-art').hidden=false;
    const overlay=canvas('jump-art');
    if(overlay){
      if(flight.phase==='transit'||flight.phase==='arrival')paintJumpWake(overlay.ctx,flight,x,y);
      if(flight.phase!=='arrival')paintJumpShip(overlay,flight);
    }
    for(const {star,point} of viewport) {
      disc(ctx,x(point),y(point),2,surveyedAt(star.id)?F.classes[star.type]:'#a8b8d5');
    }
    return;
  }
  const jumpRange=F.range(state), scanRange=F.deepScanRange(state);
  $('jump-range').textContent = F.debugJumps(state) ? 'Jump range · Unlimited' : 'Jump range · ' + jumpRange + ' ly';
  $('deep-scan-range').textContent=F.debugMode(state)?'Scan range · Unlimited':'Scan range · '+scanRange+' ly';
  ctx.save();
  if(!flight && !F.debugMode(state)){
    ctx.setLineDash([2,4]);ctx.strokeStyle='#ccafff';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x(origin),y(origin),scanRange*scale,0,Math.PI*2);ctx.stroke();
    ctx.setLineDash([5,6]);ctx.strokeStyle='#85dfcc';ctx.lineWidth=1;
    ctx.beginPath();ctx.arc(x(origin),y(origin),jumpRange*scale,0,Math.PI*2);ctx.stroke();
  }
  const drawLeg = (from, to) => {
    ctx.beginPath();
    ctx.moveTo(x(from), y(from));
    ctx.lineTo(x(to), y(to));
    ctx.stroke();
  };
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  const trail=Array.isArray(state.recentJumps)?state.recentJumps.slice(-6):[];
  for (const [index,leg] of trail.entries()) {
    ctx.strokeStyle=index===0&&trail.length===6?'#83c8ed52':'#83c8edbb';
    const from = F.recordAt(state.seed, leg?.from), to = F.recordAt(state.seed, leg?.to);
    if (!from || !to) continue;
    const onChart = record => {
      const { galaxy, sector } = F.address(record.id);
      return galaxy === state.galaxy && sector === state.sector;
    };
    if (onChart(from) && onChart(to)) drawLeg(F.worldPoint(from), F.worldPoint(to));
  }
  const target = F.recordAt(state.seed, selected);
  const targetQuote=target?(midpoint?F.intersticeQuote(state,target.id):target.id!==here.id?F.jumpQuote(state,target.id):null):null;
  if (Number.isFinite(targetQuote?.ly)) {
    ctx.setLineDash([]);
    ctx.strokeStyle = targetQuote.error ? '#eaa8a6' : '#ffc68c';
    drawLeg(origin, F.worldPoint(target));
  }
  if(itinerary){
    ctx.strokeStyle='#e2bc6e';
    ctx.lineWidth=2.2;
    ctx.setLineDash(itinerarySteps?[8,4]:[3,7]);
    const destinations=itinerarySteps
      ? itinerarySteps.filter(step=>step.kind==='jump').map(step=>step.id)
      : [itinerary.mode==='home'?state.home?.system:itinerary.target];
    let waypoint=origin;
    for(const id of destinations){
      const record=id&&F.recordAt(state.seed,id);
      if(!record)continue;
      const {galaxy,sector}=F.address(record.id);
      if(galaxy!==state.galaxy||sector!==state.sector)break;
      const point=F.worldPoint(record);
      drawLeg(waypoint,point);
      waypoint=point;
    }
  }
  ctx.restore();
  const rescueStops = new Set(passengerNavigation(state).map(stop=>stop.id));
  const visible=new Set();
  // Zoomed far out over a wide sensor field, unscanned stars are dots on the canvas; zoom in to pick one.
  const crowded=viewport.length>320;
  for(const {star:node,point} of viewport){
    const seen=surveyedAt(node.id),classified=state.deepScans?.[node.id];
    const selectedNode=node.id===selected,isHere=!midpoint&&!flight&&node.id===here.id,isHome=state.home?.system===node.id;
    if(crowded&&!seen&&!classified&&!selectedNode&&!isHere&&!isHome&&!rescueStops.has(node.id)&&!(state.visited||[]).includes(node.id)){
      disc(ctx,x(point),y(point),1.1,'#9faecc');
      continue;
    }
    visible.add(node.id);
    const distant=F.distance(origin,point)>32;
    const front=seen&&FleetOps.mapFlag(node);
    const disk=seen&&(FrontierRings.hypergiantRing(node)||F.stellarDisk(state.seed,node));
    const flags=(rescueStops.has(node.id)?'rescue-stop ':'')+(seen?'seen ':classified?'classified ':'')+(isHere?'here ':'')+(distant?'distant ':'')+(selectedNode?'selected ':'')+((node.coolRemnant||['Brown dwarf','Rogue system'].includes(node.type))?'dim-primary':(['Red supergiant','Blue supergiant','Pulsar','Quasar','Nova star'].includes(node.type)?'bright-primary':''));
    const markup=button('<i></i>'+(rescueStops.has(node.id)?'<span class="rescue-map-mark" aria-hidden="true">+</span>':'')+(isHome?'<span class="map-home" aria-hidden="true">⌂</span>':'')+
      (disk?'<span class="map-disk" aria-hidden="true"></span>':'')+
      (front?'<span class="front-flag" title="War zone">⚔</span>':'')+
      '<span class="node-label">'+systemName(node)+'</span>','select',node.id,'',
      'id="node-'+node.id+'" class="node '+flags+'" aria-pressed="'+selectedNode+'" aria-label="'+systemName(node)+
      (isHome?', homebase system':'')+(rescueStops.has(node.id)?', survivor drop-off':'')+'" style="--star:'+(seen?F.classes[node.type]:'#9faecc')+'"');
    let entry=chartNodeElements.get(node.id);
    if(entry?.markup!==markup){
      chartNodeTemplate.innerHTML=markup;
      const element=chartNodeTemplate.content.firstElementChild;
      if(entry)entry.element.replaceWith(element);else nodes.append(element);
      entry={element,markup};
      chartNodeElements.set(node.id,entry);
    }
    entry.element.style.left=x(point)+'px';
    entry.element.style.top=y(point)+'px';
  }
  for(const [id,entry] of chartNodeElements){
    if(visible.has(id))continue;
    entry.element.remove();
    chartNodeElements.delete(id);
  }
  if(midpoint){
    if(!chartIntersticePin){
      const pin=document.createElement('span');
      pin.className='interstice-map-pin';
      pin.innerHTML='◇<small></small>';
      nodes.append(pin);
      chartIntersticePin=pin;
    }
    const name=intersticeName(midpoint);
    chartIntersticePin.setAttribute('aria-label','Current position: '+name);
    chartIntersticePin.querySelector('small').textContent=name;
    chartIntersticePin.style.left=x(midpoint)+'px';
    chartIntersticePin.style.top=y(midpoint)+'px';
  }else if(chartIntersticePin){
    chartIntersticePin.remove();
    chartIntersticePin=null;
  }
}
const bookmarkDialog=$('bookmarks-dialog');
let bookmarkEditId=null, bookmarkDragId=null, bookmarkOrder=[];
let bookmarkOrderKey='';
function loadBookmarkOrder(pilot){
  const key='frontier.bookmark-order.'+pilot;
  if(bookmarkOrderKey===key)return;
  bookmarkOrderKey=key;
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    bookmarkOrder=Array.isArray(saved)?saved:[];
  }catch{bookmarkOrder=[];}
}

function orderedBookmarkIds(){
  const ids=F.bookmarks(state);
  return [...new Set([...bookmarkOrder.filter(id=>ids.includes(id)),...ids])];
}

function moveBookmark(source,target){
  const ids=orderedBookmarkIds(), from=ids.indexOf(source), to=ids.indexOf(target);
  if(from<0||to<0||from===to)return;
  ids.splice(from,1);
  ids.splice(to,0,source);
  bookmarkOrder=ids;
  try{localStorage.setItem(bookmarkOrderKey,JSON.stringify(ids));}catch{}
  renderBookmarks();
}

function paintBookmarkStars(){
  for(const picture of $('system-results').querySelectorAll('canvas[data-bookmark-star]')){
    const star=F.recordAt(state.seed,picture.dataset.bookmarkStar);
    const type=surveyedAt(star.id)?star.type:state.deepScans?.[star.id];
    const art=canvas(picture);
    if(!art)continue;
    const {ctx,width,height}=art,x=width/2,y=height/2,r=Math.min(width,height)*(type==='Be star'?.125:.25);
    backdrop(ctx,width,height,18,star.id);
    if(type==='Rogue system'||!type){
      ctx.font='18px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#b8c5e0';
      ctx.fillText(type==='Rogue system'?'◇':'?',x,y);
    }else if(compactMotionType(type)){
      const scanned=worldStore.surveyed(state.seed,star);
      paintCompactMotion(ctx,x,y,type,star,0,r*1.65,blackHoleActive(scanned));
    }else{
      const plasma=StellarPlasma.prepare(r,type,star.id,sheddingGiant(type,star.id));
      if(plasma){plasma(ctx,x,y,0);continue;}
      paintStellarCorona(ctx,x,y,r,type);
      paintBody(ctx,x,y,r,type,star.id);
    }
  }
}

function renderBookmarks(){
  const results=$('system-results');
  const stars=orderedBookmarkIds().map(id=>F.recordAt(state.seed,id)).filter(star=>F.chartable(state,star));
  if (!stars.length) {
    results.innerHTML='<p class="subtle">No bookmarks yet. Use the add-bookmark icon beside a system name.</p>';
    return;
  }
  results.replaceChildren(...stars.map((star,index)=>{
    const row=document.createElement('article');
    row.className='bookmark-card';
    row.dataset.bookmarkId=star.id;
    row.draggable=!bookmarkEditId;
    const label=state.bookmarkNames?.[star.id];
    const {galaxy,sector}=F.address(star.id);
    const editing=bookmarkEditId===star.id;
    const title=editing
      ? '<form class="bookmark-inline-edit"><input name="name" maxlength="48" autocomplete="off" aria-label="Bookmark name">'+
        '<div><button type="submit" class="primary">Save</button><button type="button" data-action="bookmark-cancel">Cancel</button></div></form>'
      : button('<strong></strong>','select',star.id,'','class="bookmark-pick" aria-pressed="'+(star.id===selected)+'"');
    row.innerHTML='<div class="bookmark-card-main"><canvas data-bookmark-star="'+star.id+'" aria-hidden="true"></canvas>'+
      '<div>'+title+'<small class="bookmark-location"></small></div></div><div class="bookmark-card-actions">'+
      (editing?'':button('Edit','bookmark-edit',star.id))+
      button('Remove','bookmark-remove',star.id)+
      '<div class="bookmark-reorder">'+
      button('↑','bookmark-earlier',star.id,index===0?'Already first.':'','aria-label="Move earlier"')+
      button('↓','bookmark-later',star.id,index===stars.length-1?'Already last.':'','aria-label="Move later"')+'</div></div>';
    const name=label||systemName(star);
    const form=row.querySelector('form');
    if(form){
      const input=form.elements.namedItem('name');
      input.value=name;
      form.onsubmit=async event=>{
        event.preventDefault();
        const submit=form.querySelector('button[type=submit]');
        if(submit.disabled)return;
        const proposed=input.value;
        const status=$('bookmark-status');
        submit.disabled=true;
        status.hidden=false;
        status.textContent='Saving bookmark…';
        const deadline=performance.now()+5000;
        while((refreshing||commandBusy)&&form.isConnected&&performance.now()<deadline)
          await new Promise(resolve=>setTimeout(resolve,60));
        if(!form.isConnected||!bookmarkDialog.open)return;
        $('feedback').textContent='';
        const ok=await change({type:'bookmark-name',target:star.id,name:proposed});
        if(!form.isConnected||!bookmarkDialog.open)return;
        submit.disabled=false;
        const error=$('feedback').textContent;
        status.hidden=ok;
        status.textContent=ok?'':error||'Could not save your bookmark yet. Try Save again.';
        if(ok){
          bookmarkEditId=null;
          renderBookmarks();
          findBookmarkControl('bookmark-edit',star.id)?.focus();
        }else input.focus({preventScroll:true});
      };
    }else row.querySelector('strong').textContent=name;
    row.querySelector('.bookmark-location').textContent=[label?systemName(star):'',F.galaxies[galaxy],F.sectors[sector]].filter(Boolean).join(' · ');
    row.ondragstart=event=>{
      bookmarkDragId=star.id;
      event.dataTransfer.setData('text/plain',star.id);
      event.dataTransfer.effectAllowed='move';
      row.classList.add('bookmark-dragging');
    };
    row.ondragover=event=>{
      if(!bookmarkDragId||bookmarkDragId===star.id)return;
      event.preventDefault();
      event.dataTransfer.dropEffect='move';
      row.classList.add('bookmark-drop-target');
    };
    row.ondragleave=event=>{if(!row.contains(event.relatedTarget))row.classList.remove('bookmark-drop-target');};
    row.ondragend=()=>{bookmarkDragId=null;row.classList.remove('bookmark-dragging');};
    row.ondrop=event=>{
      event.preventDefault();
      const source=bookmarkDragId;
      bookmarkDragId=null;
      if(source)moveBookmark(source,star.id);
    };
    return row;
  }));
  paintBookmarkStars();
}

function findBookmarkControl(action,id){
  return [...$('system-results').querySelectorAll('[data-action="'+action+'"]')].find(el=>el.dataset.value===id);
}

function openBookmarks() {
  if (flight || bookmarkDialog.open) return;
  $('bookmark-status').hidden=true;
  bookmarkEditId=null;
  bookmarkDialog.showModal();
  renderBookmarks();
  $('bookmarks-close').focus();
}
$('bookmarks-close').onclick=()=>bookmarkDialog.close();
function showBookmarkStatus(ok) {
  const status=$('bookmark-status');
  status.hidden=ok;
  status.textContent=ok?'':$('feedback').textContent;
}
const mapSurface=$('map');
const chartMapPanel=mapSurface.parentElement;
const cockpitMapMedia=matchMedia('(min-width:960px)');

// ---------- Cockpit layouts ----------
let cockpitLayout=cockpitLayouts.saved();
let claudeNotifyOpen=false,claudeOpenUnread=0;
const cockpitPicker=$('cockpit-layout-select');
const bridgePicker=$('bridge-mode');
const bridgeKey='frontier.bridge-mode';
let bridgeNavOpen=false;
function industrialBridge(){
  return document.body.dataset.bridge==='industrial';
}
function applyBridge(){
  try{bridgePicker.value=localStorage.getItem(bridgeKey)==='current'?'current':'industrial';}catch{}
  document.body.dataset.bridge=cockpitMapMedia.matches?bridgePicker.value:'current';
  for(const key of document.querySelectorAll('#profile [data-action=bridge-design]')){
    key.setAttribute('aria-pressed',String(key.dataset.value===bridgePicker.value));
  }
}
applyBridge();
bridgePicker.addEventListener('change',()=>{
  try{localStorage.setItem(bridgeKey,bridgePicker.value);}catch{}
  bridgeNavOpen=false;
  applyBridge();
  if(serverReady&&view==='chart')renderChart();
});
cockpitLayouts.apply(cockpitLayout);
cockpitPicker.value=cockpitLayout;
window.addEventListener('storage',event=>{
  if(event.key===bridgeKey){
    applyBridge();
    if(serverReady&&view==='chart')renderChart();
    return;
  }
  if(event.key!=='frontier.cockpit-layout')return;
  cockpitLayout=cockpitLayouts.saved();
  cockpitPicker.value=cockpitLayout;
  cockpitLayouts.apply(cockpitLayout);
  if(serverReady&&view==='chart')renderChart();
});
cockpitPicker.addEventListener('change',()=>{
  cockpitLayout=cockpitPicker.value;
  cockpitLayouts.save(cockpitLayout);
  claudeNotifyOpen=false;
  cockpitLayouts.apply(cockpitLayout);
  if(serverReady&&view==='chart')renderChart();
});
const flightStrips=[['fuel','Fuel'],['hull','Hull'],['heat','Heat'],['hold','Hold']];
const panoramicStrips=[...flightStrips,['power','Power'],['crew','Crew']];
function fuelRising(fraction){
  const job=state.scoop,now=harvestNow();
  return !!job&&job.location===state.location&&job.fuel>0&&fraction<1&&
    now>=job.startedAt&&now<job.endsAt&&F.thermalReading(state,now).ejectAt==null;
}
function claudeStripReadings(stats=F.modules.stats(state)){
  const fuel=shownFuel();
  const hp=Math.max(0,Math.round(state.hullHP??stats.hull));
  const held=logistics.used(state),room=stats.slots;
  const heat=Math.round(F.thermalReading(state,harvestNow()).heat);
  const fraction=(current,limit)=>[limit?current/limit:0,current+'/'+limit];
  return {fuel:fraction(fuel,F.capacity(state)),hull:fraction(hp,stats.hull),heat:[heat/100,heat+'%'],hold:fraction(held,room),
    power:fraction(stats.draw,stats.supply),crew:fraction(1+FrontierCrew.crewAboard(state).length,FrontierCrew.staffing(state).max)};
}
const compactBalance=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2});
function cockpitMorrows(amount){
  return amount>=10000000?compactBalance.format(amount)+' Mr':formatMorrows(amount);
}
// Small line icons for the overhead counters, drawn in each counter's own colour.
const stripIconPaths={
  fuel:'<path d="M8 2C8 2 3.6 7.1 3.6 10a4.4 4.4 0 0 0 8.8 0C12.4 7.1 8 2 8 2z"/>',
  hull:'<path d="M8 1.8 13 3.6v4.2c0 3.2-2.2 5.3-5 6.4-2.8-1.1-5-3.2-5-6.4V3.6z"/>',
  heat:'<path d="M6.5 9.4V3.2a1.5 1.5 0 0 1 3 0v6.2a3 3 0 1 1-3 0zM8 6.2v4.6"/>',
  hold:'<path d="M2.5 5 8 2.5 13.5 5v6L8 13.5 2.5 11zM2.5 5 8 7.5 13.5 5M8 7.5v6"/>',
  power:'<path d="M9 1 3 9h4l-1 6 7-8H9z"/>',
  crew:'<circle cx="8" cy="5" r="2.6"/><path d="M3 14c.4-3 2.4-4.6 5-4.6s4.6 1.6 5 4.6"/>',
  morrows:'<circle cx="8" cy="8" r="6"/><path d="M5.4 10.6V5.6L8 8.6l2.6-3v5"/>',
};
const stripIcon=key=>stripIconPaths[key]?'<svg class="strip-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">'+stripIconPaths[key]+'</svg>':'';
function claudeStripsMarkup(){
  const r=claudeStripReadings();
  const strips=panoramicStrips;
  const damage=WatchUI.hullAlert(state);
  const balance=FrontierPorts.wallet(state);
  const wallet='<button type="button" class="pan-wallet" data-view="economy" title="Open Economy · '+formatMorrows(balance)+'">'+
    '<span>'+stripIcon('morrows')+'Morrows</span><strong data-balance="'+balance+'">'+cockpitMorrows(balance)+'</strong></button>';
  return '<div class="claude-strips" role="group" aria-label="Ship systems">'+strips.map(([key,label])=>
    '<div class="claude-strip claude-strip-'+key+'" data-strip="'+key+'"'+(key==='fuel'&&fuelRising(r.fuel[0])?' data-filling':'')+(key==='crew'?' title="Crew aboard including you / crew capacity"':'')+'><span>'+stripIcon(key)+label+'</span>'+
    '<b role="meter" aria-label="'+label+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(100*Math.min(1,r[key][0]))+'">'+
    '<i style="width:'+Math.min(100,100*r[key][0])+'%"></i></b><output>'+r[key][1]+'</output>'+
    (key==='hull'&&damage&&!flight&&!state.interstice&&!state.battle&&!state.sortie&&!state.scoop&&!puzzle?
      '<button type="button" class="claude-strip-edit damage-call" data-watch="open" aria-label="'+damage+' · Review damage" title="'+damage+' · Review damage"></button>':'')+
    (key==='power'?'<button type="button" class="claude-strip-edit" data-route-power aria-label="Power routing" title="Power routing · installed load / supply"></button>':'')+
    (key==='crew'&&!state.interstice?'<button type="button" class="claude-strip-edit" data-chart-decks aria-controls="chart-decks" aria-label="Toggle ship decks" title="Crew aboard · Open ship decks"></button>':'')+
    (key==='hold'?'<button type="button" class="claude-strip-edit" data-inventory aria-label="Open inventory" title="Inventory · occupied slots"></button>':'')+
    (key==='fuel'&&F.debugMode(state)&&!flight&&!state.scoop&&!state.interstice&&!state.battle
      ?'<button type="button" class="claude-strip-edit" data-action="debug-open-fuel" aria-label="Set fuel in Debug Mode" title="Debug: set fuel"></button>':'')+'</div>').join('')+wallet+'</div>';
}
function updateClaudeStrips(){
  const stats=F.modules.stats(state);
  if(industrialBridge())BridgeStatus.refresh(state,stats);
  const r=claudeStripReadings(stats);
  const balance=String(FrontierPorts.wallet(state));
  for(const wallet of document.querySelectorAll('.pan-wallet strong')){
    if(wallet.dataset.balance===balance)continue;
    wallet.dataset.balance=balance;
    wallet.textContent=cockpitMorrows(balance);
    wallet.parentElement.title='Open Economy · '+formatMorrows(balance);
  }
  for(const strip of document.querySelectorAll('.claude-strip')){
    const [value,text]=r[strip.dataset.strip];
    if(strip.dataset.strip==='fuel')strip.toggleAttribute('data-filling',fuelRising(value));
    const fill=strip.querySelector('i'),meter=strip.querySelector('b'),output=strip.querySelector('output');
    const width=Math.min(100,100*value)+'%',reading=String(Math.round(100*Math.min(1,value)));
    if(fill.style.width!==width)fill.style.width=width;
    if(meter.getAttribute('aria-valuenow')!==reading)meter.setAttribute('aria-valuenow',reading);
    if(output.textContent!==text)output.textContent=text;
  }
}
// The scanner uses the same tuning controls as the chart.
const spectrumControl={
  find:()=>document.querySelector('#chart :is(.orbital-tuning .scan-console,[data-action="puzzle-open"][data-value="deep"]:not(:disabled),.orbital-spectral .spectral-instrument)'),go:el=>{
    if(el.matches('button'))el.click();
    requestAnimationFrame(()=>{
      const tuner=document.querySelector('#chart :is(#spectrum-drag,#spectral-frequency)');
      const panel=tuner?.closest('.scan-console');
      if(!tuner||!panel)return;
      panel.scrollIntoView({block:'nearest'});
      tuner.focus({preventScroll:true});
      panel.classList.remove('claude-scan-start');
      void panel.offsetWidth;
      panel.classList.add('claude-scan-start');
    });
  }
};
// Flight buttons forward to the controls the chart already renders.
const claudeProxies={
  scoop:{label:'Scoop',find:()=>document.querySelector('#chart [data-action="scoop-start"]:not(:disabled)')},
  land:{get label(){return logistics.docked(state)?'Take off':'Land';},
    find:()=>logistics.docked(state)?!homeFlightBlock():document.querySelector('#chart :is([data-action="base-dock"],[data-action="clan-base-land"]):not(:disabled)'),
    go:control=>logistics.docked(state)?homeFlight({type:'base-launch'}):control.click()},
  home:{label:'Home',find:()=>document.querySelector('#chart [data-action="plan-mode"][data-value="home"]:not(:disabled)')},
};
function claudeButtonsMarkup(menus,count){
  if(state.interstice?.site&&!flight)return '<div class="claude-buttons site-controls">'+
    '<button type="button" class="claude-key ready" data-action="select" data-value="'+state.interstice.target+'"><i aria-hidden="true"></i>Return vector</button></div>';
  // Keep the key matrix stable even before a system is scanned. Unavailable
  // keys stay focusable so keyboard pilots can read the reason.
  const controls=['orbit','ports'].map(kind=>menus?orbitalMenuButton(menus,kind):
    '<button type="button" class="claude-key" aria-disabled="true" data-locked-menu="'+kind+'"><i aria-hidden="true"></i>'+(kind==='orbit'?'Orbit':'Ports')+'</button>');
  if(!state.interstice||flight)controls.push('<button type="button" class="claude-key ready" data-chart-decks aria-controls="chart-decks"><i aria-hidden="true"></i>Decks</button>');
  for(const [key,{label}] of Object.entries(claudeProxies)){
    controls.push('<button type="button" class="claude-key" aria-disabled="true" data-claude-proxy="'+key+'"><i aria-hidden="true"></i>'+label+'</button>');
  }
  const locked=Boolean(flight||state.scoop||state.interstice||state.sortie||practiceFit);
  if(!locked&&!state.battle){
    if(Radio.hasDetection(state))count=(count||0)+1;
    if(Radio.parallax(state,'rogue'))count=(count||0)+1;
    if(Radio.parallax(state,'effect'))count=(count||0)+1;
  }
  controls.push('<button type="button" class="claude-key receiver-trigger'+(locked?'':' ready')+'" data-receiver="local" aria-disabled="'+locked+'"'+(locked?' disabled':'')+'><i aria-hidden="true"></i>Scanner'+
    (count?'<b class="scanner-count">'+count+'</b>':'')+'</button>');
  controls.push('<button type="button" class="claude-key ready inventory-trigger" data-inventory><i aria-hidden="true"></i>Inventory</button>');
  return '<div class="claude-buttons" role="group" aria-label="Flight controls">'+controls.join('')+'</div>';
}
function flightKeyHint(key,control){
  if(key.hasAttribute('data-chart-decks'))return 'View your ship’s decks and crew.';
  if(key.hasAttribute('data-receiver'))return Radio.hasDetection(state)?'New transmission · Open Long range.':Radio.parallax(state)?'Unresolved parallax reading · Compare the exposures.':'Inspect local contacts, tune faint signals and triangulate distant transmissions.';
  if(key.hasAttribute('data-inventory'))return 'Inspect your cargo and free space.';
  if(key.dataset.orbitalMenuToggle==='ports')return 'Browse stations, settlements and local traffic.';
  if(key.dataset.orbitalMenuToggle==='orbit')return 'Browse orbital bodies and local contacts.';
  const proxy=key.dataset.claudeProxy;
  const local=selected===state.location;
  if(proxy==='home')return control?'Plot a route to your homebase.':state.home?'Return to the chart to plan your route.':'Establish a homebase first.';
  if(control){
    if(proxy==='land')return logistics.docked(state)?'Launch from your homebase.':control.dataset.action==='clan-base-land'?'Land at your clan base.':'Land at your homebase.';
    return control.title||'Start fuel collection.';
  }
  if(flight)return 'Wait until the jump is complete.';
  if(state.battle)return 'Finish the engagement first.';
  if(state.scoop)return 'Finish collecting fuel first.';
  if(key.dataset.lockedMenu)return 'Complete the system scan to unlock '+key.textContent.toLowerCase()+'.';
  if(proxy==='land'){
    const block=homeFlightBlock();
    if(block)return block;
    if(!local)return 'Return to your current system to land.';
    if(!surveyedAt(selected))return 'Finish the system scan to locate landing sites.';
    return 'Open your base planet, or request docking through Ports.';
  }
  if(!local)return 'Select a fuel source in your current system.';
  const source=document.querySelector('#chart [data-action="scoop-start"]:disabled');
  if(source?.title)return source.title;
  if(state.fuel>=F.capacity(state))return 'Fuel tank is full.';
  if(!surveyedAt(selected))return 'Finish the system scan to find fuel sources.';
  return 'Open a compatible star or gas giant to collect fuel.';
}
function syncClaudeCockpit(){
  for(const key of document.querySelectorAll('.claude-buttons .claude-key')){
    const proxy=claudeProxies[key.dataset.claudeProxy];
    const control=proxy?.find();
    if(proxy){
      key.classList.toggle('ready',Boolean(control));
      key.setAttribute('aria-disabled',String(!control));
    }
    key.setAttribute('aria-label',key.textContent);
    key.setAttribute('aria-description',flightKeyHint(key,control));
  }
}
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  for(const key of document.querySelectorAll('.claude-buttons .claude-key:is(:hover,:focus-visible)'))key.dataset.hintDismissed='';
});
for(const name of ['focusin','pointerover'])document.addEventListener(name,event=>{
  const key=event.target.closest?.('.claude-buttons .claude-key');
  if(key&&!key.contains(event.relatedTarget))delete key.dataset.hintDismissed;
});
let claudeSyncFrame=0;
new MutationObserver(()=>{
  if(claudeSyncFrame)return;
  claudeSyncFrame=requestAnimationFrame(()=>{claudeSyncFrame=0;syncClaudeCockpit();});
}).observe(document.getElementById('chart')||document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
// Notifications come from the flight log; "seen" is the newest entry the pilot has opened the panel on.
const claudeSeenKey='frontier.notify-seen';
const claudeNotifyKinds={career:['#c89bff','Level up'],discovery:['#7ee0a6','Discovery'],combat:['#ff7a5c','Combat'],flight:['#5fd6ff','Flight'],warning:['#ffb347','Alert'],error:['#ff7a5c','Alert']};
function claudeUnread(){
  const log=state.log||[],seen=localStorage.getItem(claudeSeenKey);
  const index=seen==null?-1:log.findIndex(entry=>entry.text===seen);
  return index<0?Math.min(log.length,9):index;
}
// Alerts sit above the log: clan raids from the synced state, friend requests and clan invites from the social service.
const claudeAlertSeenKey='frontier.notify-alerts-seen';
let claudeSocial=null,claudeSocialAt=0,claudeSocialBusy=false;
function refreshClaudeSocial(){
  if(claudeSocialBusy||Date.now()-claudeSocialAt<60000||!globalThis.FrontierOnline?.social)return;
  claudeSocialBusy=true;
  FrontierOnline.social().then(data=>{
    const changed=JSON.stringify(data)!==JSON.stringify(claudeSocial);
    claudeSocial=data;
    if(changed&&!claudeNotifyOpen)for(const wrap of document.querySelectorAll('.claude-notify-wrap'))wrap.outerHTML=claudeNotifyMarkup();
  }).catch(()=>{}).finally(()=>{claudeSocialBusy=false;claudeSocialAt=Date.now();});
}
setInterval(refreshClaudeSocial,15000);
function claudeAlerts(){
  const alerts=[],base=state.clan?.base,now=Date.now();
  if(base?.raid){
    const minutes=Math.max(0,Math.round((base.raid.arrivesAt-now)/60000));
    const eta=minutes>=90?Math.round(minutes/60)+' h':minutes+' min';
    alerts.push({id:base.raid.id,kind:'raid',view:'homebase',text:'Raid warning: Iron Reavers (strength '+base.raid.strength+') reach the '+state.clan.name+' clan base in '+eta+'.'});
  }
  const last=base?.raidLog?.[0];
  if(last&&now-last.at<86400000)alerts.push({id:last.id+'/result',kind:last.held?'raid-held':'raid',view:'homebase',
    text:'Raid '+(last.held?'repelled':'broke through')+' at the clan base: defense '+last.defense+' against strength '+last.strength+'.'});
  for(const friend of claudeSocial?.friends||[])if(!friend.accepted&&!friend.outgoing)
    alerts.push({id:'friend/'+friend.pilot,kind:'friend',view:'social',text:friend.pilot+' sent you a friend request.'});
  for(const invite of claudeSocial?.invites||[])
    alerts.push({id:'invite/'+invite.id,kind:'friend',view:'social',text:invite.leader+' invited you to join the clan '+invite.name+'.'});
  for(const invite of claudeSocial?.party?.invites||[])
    alerts.push({id:'party/'+invite.pilot+'/'+invite.kind,kind:'friend',view:'social',text:invite.pilot+(invite.kind==='crew'?' invited you to join their crew.':' invited you to fly in their squadron.')});
  return alerts;
}
function claudeAlertSeen(){try{return new Set(JSON.parse(localStorage.getItem(claudeAlertSeenKey)||'[]'));}catch{return new Set();}}
const claudeAlertKinds={raid:['#ff5a4a','Raid warning'],'raid-held':['#7ee0a6','Raid'],friend:['#c89bff','Social']};
function claudeNotifyMarkup(){
  const log=(state.log||[]).slice(0,8),alerts=claudeAlerts(),seen=claudeAlertSeen();
  const freshAlerts=alerts.filter(alert=>!seen.has(alert.id)).length;
  const unread=claudeNotifyOpen?claudeOpenUnread:claudeUnread()+freshAlerts;
  const raid=alerts.find(alert=>alert.kind==='raid'&&alert.id.indexOf('/result')<0);
  const latest=raid||alerts.find(alert=>!seen.has(alert.id))||log[0];
  const strip='<button type="button" class="claude-notify'+(raid?' claude-raid':'')+'" data-claude-notify aria-expanded="'+claudeNotifyOpen+'" aria-controls="claude-notify-panel" aria-label="Notifications, '+unread+' unread">'+
    '<svg class="claude-bell" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5c-2.5 0-4.3 2-4.3 4.6v3.2L2.3 11.8h11.4l-1.4-2.5V6.1C12.3 3.5 10.5 1.5 8 1.5ZM6.3 13.2a1.8 1.8 0 0 0 3.4 0Z" fill="currentColor"/></svg>'+(unread&&!claudeNotifyOpen?'<span class="claude-badge">'+(unread>8?'9+':unread)+'</span>':'')+
    '<span class="claude-latest">'+(latest?portEscape(latest.view?latest.text:displayFlightMessage(latest.text)):'No notifications')+'</span><span class="claude-caret" aria-hidden="true">'+(claudeNotifyOpen?'▴':'▾')+'</span></button>';
  if(!claudeNotifyOpen)return '<div class="claude-notify-wrap">'+strip+'</div>';
  const alertItems=alerts.map(alert=>{
    const [color,kind]=claudeAlertKinds[alert.kind];
    return '<li class="claude-alert'+(claudeOpenAlerts.has(alert.id)?' unread':'')+'"><i style="background:'+color+'"></i><div><strong>'+kind+'</strong><p>'+portEscape(alert.text)+'</p>'+
      '<button type="button" class="claude-alert-open" data-view="'+alert.view+'">'+(alert.view==='social'?'Open social →':'Open clan base →')+'</button></div></li>';
  }).join('');
  const logUnread=Math.max(0,unread-claudeOpenAlerts.size);
  const items=alertItems+log.map((entry,i)=>{
    const [color,kind]=claudeNotifyKinds[entry.kind]||['#9fb1c6','Log'];
    return '<li class="'+(i<logUnread?'unread':'')+'"><i style="background:'+color+'"></i><div><strong>'+kind+'</strong><p>'+portEscape(displayFlightMessage(entry.text))+'</p></div></li>';
  }).join('');
  return '<div class="claude-notify-wrap">'+strip+'<section class="claude-notify-panel" id="claude-notify-panel" aria-label="Notifications">'+
    '<header><strong>Notifications</strong>'+(unread?'<span>'+unread+' new</span>':'')+'</header>'+
    (items?'<ol>'+items+'</ol>':'<p class="claude-empty">Nothing new. Events from your flights, base and clan show up here.</p>')+
    '<button type="button" class="claude-log-link" data-view="journal">Open flight log →</button></section></div>';
}
let claudeOpenAlerts=new Set();
function setClaudeNotify(open){
  if(open&&!claudeNotifyOpen){
    const alerts=claudeAlerts(),seen=claudeAlertSeen();
    claudeOpenAlerts=new Set(alerts.filter(alert=>!seen.has(alert.id)).map(alert=>alert.id));
    claudeOpenUnread=claudeUnread()+claudeOpenAlerts.size;
    localStorage.setItem(claudeAlertSeenKey,JSON.stringify([...new Set([...seen,...alerts.map(alert=>alert.id)])].slice(-60)));
  }
  claudeNotifyOpen=open;
  if(open&&state.log?.[0])localStorage.setItem(claudeSeenKey,state.log[0].text);
  for(const wrap of document.querySelectorAll('.claude-notify-wrap'))wrap.outerHTML=claudeNotifyMarkup();
}
document.addEventListener('pointerdown',event=>{
  if(claudeNotifyOpen&&!event.target.closest('.claude-notify-wrap'))setClaudeNotify(false);
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!claudeNotifyOpen)return;
  setClaudeNotify(false);
  document.querySelector('[data-claude-notify]')?.focus({preventScroll:true});
});
function claudeCockpitMarkup(menus,count){
  setTimeout(refreshClaudeSocial);
  return '<div class="claude-frame" aria-hidden="true"><i class="claude-rail"></i><i class="claude-corner claude-corner-left"></i><i class="claude-corner claude-corner-right"></i>'+
    '<i class="claude-dash"></i><i class="claude-console"></i></div>'+claudeNotifyMarkup()+claudeStripsMarkup()+claudeButtonsMarkup(menus,count);
}

// The retractable scope hosts the same interactive chart as Panoramic.
function bridgeNavToggle(){
  return '<button type="button" class="bridge-nav" data-bridge-nav aria-controls="cockpit-nav-display" aria-expanded="'+bridgeNavOpen+'" title="Local navigation chart">'+
    '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M17 7l-3 7-7 3 3-7z"/></svg>Nav</button>';
}
function setBridgeNav(open){
  const key=document.querySelector('[data-bridge-nav]');
  if(!key)return;
  bridgeNavOpen=open;
  key.setAttribute('aria-expanded',String(open));
  bindCockpitNav(key.parentElement.querySelector('.cockpit-nav-unit'));
  if(open)renderMap();
}
document.addEventListener('click',event=>{
  if(event.target.closest('[data-bridge-nav]'))setBridgeNav(!bridgeNavOpen);
  if(event.target.closest('[data-bridge-select]')){setBridgeNav(true);mapSurface.focus({preventScroll:true});}
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&bridgeNavOpen&&!event.defaultPrevented)setBridgeNav(false);
});
function bindCockpitNav(nav){
  const open=!industrialBridge()||bridgeNavOpen;
  nav.classList.toggle('cockpit-nav-open',open);
  nav.inert=!open;
  nav.querySelector('.cockpit-nav-slot').inert=!open;
}
function restoreChartPanel(){
  if(mapSurface.parentElement!==chartMapPanel)chartMapPanel.prepend(mapSurface);
  if(chartMapPanel.parentElement!==$('chart'))$('inspect').parentElement.before(chartMapPanel);
}
function syncCockpitMap(){
  const frame=$('inspect').querySelector('.cockpit-nav-frame');
  const slot=frame?.querySelector('.cockpit-nav-slot');
  const wide=cockpitMapMedia.matches&&Boolean(frame);
  const docked=wide&&Boolean(slot);
  if(docked){
    if(mapSurface.parentElement!==slot)slot.prepend(mapSurface);
    if(chartMapPanel.parentElement!==$('sidebar-status'))$('sidebar-status').append(chartMapPanel);
    bindCockpitNav(slot.closest('.cockpit-nav-unit'));
  }else{
    restoreChartPanel();
  }
  $('chart').classList.toggle('cockpit-map-layout',wide);
  $('chart').classList.toggle('cockpit-map-stowed',wide&&!docked);
}
cockpitMapMedia.addEventListener('change',()=>{
  const wasIndustrial=industrialBridge();
  applyBridge();
  if(view!=='chart'||!serverReady)return;
  if(wasIndustrial!==industrialBridge()){renderChart();return;}
  if(state.interstice&&!flight){syncIntersticeMap();return;}
  syncCockpitMap();
  renderMap();
});
mapSurface.addEventListener('wheel',event=>{
  event.preventDefault();
  if (flight || !event.deltaY) return;
  setChartZoom(mapZoom*(event.deltaY<0?1.18:1/1.18));
},{passive:false});
const chartTouchPoints=new Map();
let pinch=null;
function trackPinch(event){
  if(event.pointerType!=='touch')return;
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
  if(flight||pinch||event.button!==0||!event.isPrimary)return;
  suppressMapClick=false;
  mapDrag={id:event.pointerId,x:event.clientX,y:event.clientY,center:mapCenter||navPosition(),moved:false};
});
mapSurface.addEventListener('pointermove',event=>{
  if(chartTouchPoints.has(event.pointerId))chartTouchPoints.set(event.pointerId,event);
  if(pinch&&chartTouchPoints.size===2&&!flight){
    const [a,b]=chartTouchPoints.values();
    setChartZoom(pinch.zoom*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/Math.max(1,pinch.span),true);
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
  const center=mapCenter||navPosition();
  moveMap({x:center.x+delta[0],y:center.y+delta[1]});
});
const stellarMotionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const stellarMotionEpoch = performance.now();
let stellarFrame = 0;
let stellarCanvasObserver = null;

function compactArtRadius(type,width,height) {
  if(type==='Supermassive black hole')return Math.min(width*.49,height*.54);
  if(compactMotionType(type)==='polar')return Math.min(width*.47,height*.435);
  return Math.min(width*.43,height*.39);
}

function startCompactMotion(art, type, id, active, scale, paintForeground = () => {}, framing = 1, showCoreCompanion = false, animateForeground = false, paintBackground = () => {}) {
  const { ctx,width,height } = art;
  const maxRadius = compactArtRadius(type,width,height);
  const {x=width/2,y=height*.44}=art.center??{};
  const draw = time => {
    paintBackground(time);
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale*framing,scale*framing);
    paintCompactMotion(ctx,0,0,type,art.star??id,time,maxRadius,active,art.binaryPlane,undefined,showCoreCompanion);
    ctx.restore();
    paintForeground(time);
  };
  if (stellarMotionPreference.matches || (compactMotionType(type) === 'disk' && !active && !animateForeground)) {
    draw(art.frameTime??0);
    return;
  }
  animateOrbitalLayer(art,draw);
}

function orbitalLayer(ctx){
  const layer=document.createElement('canvas');
  layer.width=ctx.canvas.width;
  layer.height=ctx.canvas.height;
  layer.getContext('2d').setTransform(ctx.getTransform());
  return layer;
}

function animateOrbitalLayer({ctx,width,height,frameTime},draw) {
  // During camera motion the jump loop owns the canvas, including the warp pass.
  if(frameTime!=null){draw(frameTime);return;}
  const element = ctx.canvas;
  const background = document.createElement('canvas');
  background.width=element.width; background.height=element.height;
  background.getContext('2d').drawImage(element,0,0);
  const due=stellarCadence();
  const frame = now => {
    stellarFrame = 0;
    if (view!=='chart' || !element.isConnected) return;
    // A fight or a mining run covers the chart: keep the loop alive but paint nothing until it closes.
    if (typeof ShipCombat!=='undefined' && ShipCombat.active) { stellarFrame=requestAnimationFrame(frame); return; }
    if (due(now) || stellarMotionPreference.matches) {
      ctx.drawImage(background,0,0,width,height);
      draw(stellarMotionPreference.matches ? 0 : (now-stellarMotionEpoch)/1000);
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

function orbitalObjects(star) {
  const pair=star.type==='Binary black hole';
  const stars=pair
    ? [{key:'primary',name:'Primary black hole',type:'Accreting black hole',mass:star.secondaryMass==null?null:star.primaryMass},
      {key:'companion-0',name:'Secondary black hole',type:'Accreting black hole',mass:star.secondaryMass}]
    : (star.type==='Rogue system'?[]:[{...star,key:'primary',name:star.type,mass:star.primaryMass}])
      .concat(star.companions.map((body,i)=>({...body,key:'companion-'+i,name:body.type})));
  const bodies=star.planets.flatMap((body,i)=>[
    {...body,rings:visiblePlanetRings(body.rings,body.name,body.type),key:'body-'+i},...(body.moons??[]).map((moon,j)=>({...moon,key:'moon-'+i+'-'+j,parent:body.name}))
  ]);
  const comet=FrontierComet(F,state.seed,star);
  bodies.push(...FrontierOddities.objects(star));
  FrontierPorts.sites(state.seed,star,state.warFront).forEach((site,index)=>{
    if(site.body&&site.category!=='space_station'){
      const host=bodies.find(body=>body.name===site.body);
      if(host){
        const pins=host.settlements??=[];
        const side=pins.length%2?-1:1;
        const row=Math.floor(pins.length/2);
        pins.push({site,index,side,dx:side*(.32+.25*F.random(site.id+'/longitude')),
          dy:(row?-.45:.10)+.24*F.random(site.id+'/latitude')});
      }
    }
    if(site.category==='space_station')bodies.push({key:'station-'+index,name:site.name,type:'Orbital station',site,index,note:'Orbital traffic and docking services.'});
  });
  if(comet)bodies.push(comet);
  if(star.disk)bodies.push(star.disk==='asteroid-belt'
    ? {key:'disk',name:'Circumstellar asteroid belt',type:'Asteroid / Proto-belt'}
    : star.diskRadiusAu
    ? {key:'disk',name:star.type==='Protostar'?'Protoplanetary disk':'Extended debris disk',type:'Debris field'}
    : {key:'disk',name:star.type==='Hypergiant'?'Dusty ejecta rings':'Circumstellar debris disk',type:'Debris field'});
  const rings=bodies.filter(body=>body.rings).map(body=>({
    key:'ring-'+body.key,parentKey:body.key,name:body.name+' rings',
    material:ringComposition(body.rings,body.name,body.type)[0],planet:body,
  }));
  if(star.disk)rings.push({key:'ring-disk',parentKey:'disk',
    name:star.type==='Hypergiant'?'Dusty ejecta rings':star.disk==='asteroid-belt'?'Prospect asteroid belt':star.diskRadiusAu&&star.type==='Protostar'?'Protoplanetary disk':'Dusty debris disk',
    material:star.disk==='asteroid-belt'?'Rocky':'Dusty'});
  return {rings,stars:stars.map((body,index)=>({...body,name:systemName(star)+' '+String.fromCharCode(65+index)+(star.id==='0:0:520:0'&&index===0?'*':'')})),bodies};
}

const moonColors={'Rocky moon':'#ad9789','Ice moon':'#bad9f4','Asteroid moon':'#a3907c','Volcanic moon':'#f0cf62','Ocean moon':'#dcebf0',
  'Haze moon':'#eda94f','Two-faced moon':'#cfc8bb','Living moon':'#74b8e2'};
function orbitalObjectIcon(body) {
  const star=F.classes[body.type];
  const moon=body.type.endsWith(' moon');
  const color=star??moonColors[body.type]??planetTones[body.type]?.[0]??'#ad9789';
  const symbol=compactMotionType(body.type)==='disk'?'◉':star?'✦':moon?'☾':body.rings?'⊚':'●';
  return '<span class="orbital-object-icon" aria-hidden="true" style="color:'+color+'">'+symbol+'</span>';
}

function stellarTemperature(star,body){
  const value=F.stellarTemperatureValue({...body,id:orbitalObjectId(star,body)});
  return value==null?'':'Temp. ~'+value.toLocaleString('en-US')+' K';
}

function displayFlightMessage(message){
  return typeof message==='string'?message.replace(/ · Black hole\.$/,' · Inactive black hole.').replace(/(?<=\d )cr\b/g,'Mr'):message;
}

const {withRareStellarDisk}=FrontierRings;

function dockLocation(){
  if(logistics.docked(state))return {home:true,site:{name:'Homebase · '+orbitalName(state.home.system,state.home.planet)}};
  if(!state.portDock)return null;
  const star=portContactSystem(),sites=FrontierPorts.sites(state.seed,star,state.warFront);
  const index=sites.findIndex(site=>site.id===state.portDock);
  if(index<0)return null;
  const site=sites[index],station=site.category==='space_station';
  const key=station?'station-'+index:orbitalObjects(star).bodies.find(body=>body.name===site.body)?.key;
  return {site,index,star,key,station};
}
function dockShortcut(){
  const dock=dockLocation();
  if(!dock||flight)return '';
  const name=portEscape(dock.site.name),label=dock.station?'Docked at':'Landed at';
  return '<button type="button" class="dock-shortcut" data-current-dock title="Open services · '+name+'">'+
    '<span>'+label+'</span> <strong>'+name+'</strong> <span>↗</span></button>';
}

function locationPlate(system,controls,status,region){
  const dock=dockLocation(),remote=controls.remote;
  const here=state.interstice?portEscape(intersticeName(state.interstice)):portEscape(systemName(F.originFor(state)));
  const place=dock?portEscape(dock.site.name):'';
  const label=dock?(dock.station?'Docked at':'Landed at'):'Current system';
  const hint=dock?'Open services · '+place:'Focus '+here;
  const current='<div class="plate-current">'+
    '<button type="button" data-current-dock title="'+hint+'"'+(flight||state.interstice?' disabled':'')+'>'+
    '<small>'+label+'</small><strong>'+here+'</strong>'+
    (place?'<span>'+place+'</span>':!remote?region:'')+'</button>'+
    '<div class="plate-tools"><button type="button" data-copy-system="'+here+'" aria-label="Copy current system name" title="Copy '+here+'">⧉</button>'+
    (!remote?controls.bookmark||'':'')+'</div></div>';
  const progress=routeProgress();
  const destination=remote?status+
    '<span class="cockpit-name-row"><button type="button" class="cockpit-system-name" data-copy-system title="Copy '+system+'">'+
    '<span>'+system+'</span></button>'+(controls.bookmark||'')+'</span>'+region+destinationDetails(controls):
    state.interstice?'<span class="interstice-route"></span>'+(controls.jump||''):progress?'':'<small class="route-heading">Destination</small>'+
      (industrialBridge()&&controls.nav?'<button type="button" class="bridge-select" data-bridge-select>Choose a system ↗</button>':
        '<span class="route-hint">Select a system on the map</span>');
  return '<div class="cockpit-system-label split-plate'+(progress?' has-route':'')+'">'+current+
    '<div class="plate-target'+(remote?' remote':'')+'" aria-label="Selected system">'+destination+progress+'</div></div>';
}

function cockpitConsole(name,content,controls={}) {
  const attributes=' id="orbit-cockpit"';
  const system=portEscape(name);
  const status=controls.status?'<small class="cockpit-system-status">'+controls.status+'</small>':'';
  const region=controls.region?'<small class="cockpit-system-region">'+controls.region+'</small>':'';
  const industrial=industrialBridge();
  if(!controls.nav)bridgeNavOpen=false;
  const ship=industrial?'<aside class="bridge-ship">'+BridgeStatus.markup(state)+'</aside>':'';
  const frameClass=controls.fitted?'orbit-cockpit cockpit-nav-frame':'orbit-cockpit';
  const menus=controls.orbitalMenus;
  const fallback=menus?'<div class="orbit-list-fallback">'+orbitalMenuButton(menus,'orbit')+orbitalMenuButton(menus,'ports')+'</div>':'';
  const console='<div class="'+frameClass+'"'+attributes+'>'+claudeCockpitMarkup(menus,controls.contactCount)+fallback+cockpitStatusMarkup()+cockpitFuelMarkup(controls.fuelCost)+'<div class="cockpit-console-base">'+
    '<div class="cockpit-frame-art" aria-hidden="true"><i></i><i></i><i></i></div>'+
    '<aside class="cockpit-screen cockpit-readout" aria-label="Cockpit readout">'+content+'</aside>'+
    ship+locationPlate(system,controls,status,region)+
    (industrial&&controls.nav?bridgeNavToggle():'')+
    (controls.nav?'<div class="cockpit-nav-unit"><div class="cockpit-nav-track"><div class="cockpit-nav-carriage">'+
      '<div class="cockpit-nav-art" aria-hidden="true"></div>'+
      '<div id="cockpit-nav-display" class="cockpit-nav-slot" aria-label="Cockpit navigation" inert></div>'+
      '</div></div>'+
      '<button class="cockpit-nav-map" type="button" data-view="atlas" aria-label="Open the galaxy map" title="Galaxy map">MAP</button></div>':'')+
    '</div></div>';
  return console;
}

function cockpitStatusMarkup(){
  const {draw,supply}=F.modules.stats(state);
  const {heat,locked}=F.thermalReading(state,harvestNow());
  return '<div class="cockpit-status'+(locked?' thermal-lock':'')+'">'+
    '<div class="cockpit-meter-heading"><span>Heat</span><output data-heat-value>'+Math.round(heat)+'%</output></div>'+
    '<div class="cockpit-meter-track" role="meter" aria-label="Ship heat" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(heat)+'"><div class="cockpit-meter-fill" style="width:'+heat+'%"></div></div>'+
    '<div class="cockpit-meter-heading"><span>Power</span><output>'+draw+' / '+supply+'</output></div>'+
    '<div class="cockpit-meter-track" aria-hidden="true"><div class="cockpit-meter-fill" style="width:'+Math.min(100,draw*100/Math.max(1,supply))+'%"></div></div>'+
    '<small data-thermal-lock'+(locked?'':' hidden')+'>Locked until 25%</small></div>';
}
function updateCockpitHeat(now=harvestNow()){
  const reading=F.thermalReading(state,now);
  const panel=document.querySelector('.cockpit-status');
  if(panel){
    panel.classList.toggle('thermal-lock',reading.locked);
    panel.querySelector('[data-heat-value]').textContent=Math.round(reading.heat)+'%';
    panel.querySelector('[role="meter"]').setAttribute('aria-valuenow',Math.round(reading.heat));
    panel.querySelector('.cockpit-meter-fill').style.width=reading.heat+'%';
    panel.querySelector('[data-thermal-lock]').hidden=!reading.locked;
  }
  updateClaudeStrips();
  return reading;
}
function coreTuningMarkup(job){
  if(job?.thermal?.mode!=='core'||scoopExit)return '';
  return '<section class="core-tuner" aria-label="Core siphoning frequency"><div class="core-tuner-heading">'+
    '<label for="core-frequency">Core frequency</label><output id="core-sync"></output></div>'+
    '<div class="core-band"><span id="core-target" aria-hidden="true"></span>'+
    '<input id="core-frequency" type="range" min="0" max="100" step="1" value="'+job.thermal.frequency+'"></div></section>';
}
function wireCoreTuning(){
  const input=$('core-frequency');
  if(!input)return;
  const job=state.scoop;
  let timer=null;
  const send=()=>{
    if(!input.isConnected||stoppingScoop!==null||state.scoop?.startedAt!==job.startedAt)return;
    if(commandBusy||refreshing){timer=setTimeout(send,120);return;}
    const frequency=Number(input.value);
    if(frequency!==state.scoop.thermal.frequency)change({type:'scoop-tune',frequency});
  };
  input.oninput=()=>{
    updateCoreTuning(harvestNow());
    clearTimeout(timer);
    timer=setTimeout(send,75);
  };
  updateCoreTuning(harvestNow());
}
function updateCoreTuning(now){
  const input=$('core-frequency'),job=state.scoop;
  if(!input||job?.thermal?.mode!=='core')return;
  const target=F.coreFrequency(job,now),reading=Number(input.value);
  const synced=Math.abs(target-reading)<=F.coreLockTolerance;
  const output=$('core-sync');
  $('core-target').style.left=target+'%';
  output.textContent=synced?'In sync':'Out of sync';
  output.classList.toggle('core-in-sync',synced);
  input.setAttribute('aria-valuetext',reading+' percent. Target '+Math.round(target)+' percent.');
}
function cockpitFuelMarkup(cost){
  const fuel=shownFuel(),capacity=F.capacity(state);
  const projected=Number.isFinite(cost)?Math.max(0,Math.round((fuel-cost)*10)/10):null;
  return '<div class="cockpit-fuel"'+(projected==null?'':' data-jump-cost="'+cost+'"')+'>'+
    '<div class="cockpit-meter-heading"><span>Fuel</span><span class="cockpit-fuel-value">'+fuel+' / '+capacity+'</span>'+
    (projected==null?'':'<span class="cockpit-fuel-after">'+projected+' after jump</span>')+'</div>'+
    '<div class="cockpit-meter-track" role="meter" aria-label="Fuel" aria-valuemin="0" aria-valuemax="'+capacity+'" aria-valuenow="'+fuel+'">'+
    '<div class="cockpit-meter-fill" style="width:'+100*fuel/capacity+'%"></div>'+
    (projected==null?'':'<div class="cockpit-fuel-projected" style="width:'+100*projected/capacity+'%"></div>')+'</div>'+
    (F.debugMode(state)&&!flight&&!state.scoop&&!state.interstice&&!state.battle
      ? '<button type="button" class="cockpit-fuel-edit" data-action="debug-open-fuel" aria-label="Set fuel in Debug Mode" title="Set fuel"></button>':'')+'</div>';
}
function updateCockpitFuel(now){
  const fuel=shownFuel(now),capacity=F.capacity(state);
  updateClaudeStrips();
  for(const readout of document.querySelectorAll('[data-route-cost]')){
    const cost=Number(readout.dataset.routeCost);
    const balance=jumpBalance(fuel,cost);
    if(readout.textContent!==balance)readout.textContent=balance;
    readout.classList.toggle('short',fuel<cost);
  }
  for(const meter of document.querySelectorAll('.cockpit-fuel')){
    meter.querySelector('.cockpit-fuel-value').textContent=fuel+' / '+capacity;
    const track=meter.querySelector('.cockpit-meter-track');
    track.setAttribute('aria-valuenow',fuel);
    meter.querySelector('.cockpit-meter-fill').style.width=100*fuel/capacity+'%';
    if(meter.dataset.jumpCost!==undefined){
      const after=Math.max(0,Math.round((fuel-Number(meter.dataset.jumpCost))*10)/10);
      meter.querySelector('.cockpit-fuel-after').textContent=after+' after jump';
      meter.querySelector('.cockpit-fuel-projected').style.width=100*after/capacity+'%';
    }
  }
}

function systemOrbitalAngle(star) {
  const maxDegrees=star.planets?.length>15?8:25;
  return Math.min(orbitalPlaneAngle(star.id),maxDegrees*Math.PI/180);
}

function orbitalMenuButton(system,kind){
  const label=kind==='orbit'?'Orbit':'Ports';
  return '<button type="button" class="claude-key ready orbit-list-toggle" data-orbital-menu-toggle="'+kind+
    '" aria-controls="orbital-menu-'+kind+'" aria-expanded="'+(orbitalMenu?.system===system&&orbitalMenu.kind===kind)+
    '"><i aria-hidden="true"></i>'+label+'</button>';
}

// The generated orbit list includes fields. Keep its original indices for
// thumbnails, click targets and contacts even when the menu groups them by type.
function orbitalBodyGroups(star){
  const groups={Planets:[],'Debris fields':[],'Asteroid belts':[]};
  star.planets.forEach(({type},index)=>{
    const group=!F.fieldBody(type)?'Planets':type==='Debris field'?'Debris fields':'Asteroid belts';
    groups[group].push(index);
  });
  return Object.entries(groups);
}

function orbitalMenusMarkup(star,sites,signals,groups){
  const panel=(kind,title,contents)=>'<aside class="orbit-planet-list" id="orbital-menu-'+kind+'" aria-label="'+title+
    '"'+(orbitalMenu?.system===star.id&&orbitalMenu.kind===kind?'':' hidden')+'><header><h3>'+title+
    '</h3><button type="button" data-orbital-menu-close="'+kind+'" aria-label="Close '+title+'">×</button></header>'+
    (kind==='orbit'?'<label style="display:flex;align-items:center;gap:.45rem;padding:.35rem .65rem;font-size:.8rem;cursor:pointer"><input type="checkbox" style="width:auto;margin:0;accent-color:var(--pan-ink)" data-orbit-lines'+(showOrbitLines?' checked':'')+'>Show orbit lines</label>':'')+
    (contents?'<ol>'+contents+'</ol>':'<p class="orbit-menu-empty">'+(kind==='ports'?'No known stations or settlements.':'No known bodies, events or settlements.')+'</p>')+'</aside>';
  const siteRows=sites.map((site,index)=>{
    const label=site.orbit?(site.orbit==='primary'?'Primary star orbit':orbitalName(star,site.orbit)+' orbit'):(orbitalName(star,site.body)??F.siteDefinitions[site.subtype][0]);
    const icon=site.category==='space_station'
      ?'<canvas width="72" height="56" class="orbit-planet-thumb" data-station-thumb="'+site.subtype+'" aria-hidden="true"></canvas>'
      :'<span class="orbit-menu-icon" aria-hidden="true">⌂</span>';
    const contact=star.id===state.location&&!state.battle;
    return '<li><button type="button" data-action="port-contact" data-value="'+index+'"'+
      (contact?'':' disabled title="Contact available from within this system"')+'>'+
      icon+'<span><strong title="'+portEscape(site.name)+'">'+
      portEscape(site.name)+'</strong><small>'+(site.largeSettlement?'Large settlement · ':'')+portEscape(label)+'</small></span></button></li>';
  }).join('');
  const runs=TrafficView.board(star);
  const ports=siteRows+(runs?'<li><ul data-civilian-board>'+runs+'</ul></li>':'');
  const eventRows=rows=>rows.map(row=>'<li class="orbit-scan-row'+(row.bodyKey?' attached':'')+'">'+
    '<button type="button" data-orbital-contact="'+portEscape(row.id)+'">'+
    (row.bodyKey&&row.area!=='field'&&row.source==='local'?'<img class="orbit-planet-thumb" src="'+catalogueSignalPhoto(row)+'" alt="">':contactThumb(row))+
    '<span><strong>'+portEscape(row.name)+'</strong><small>'+portEscape(FrontierPorts.contactProfile(row).group+' · '+row.displaySite)+'</small></span></button></li>').join('');
  const focused=orbitalFocus?.id===star.id&&/^body-(\d+)$/.exec(orbitalFocus.key);
  const satellites=focused&&star.planets[focused[1]]?.moons;
  const lunar=Boolean(satellites?.length);
  const bodyRow=(planet,index)=>{
    const key=lunar?'moon-'+focused[1]+'-'+index:'body-'+index;
    const name=orbitalName(star,planet.name);
    const moons=planet.moons?.length??0;
    return '<li><button type="button" data-orbital="'+key+'"><canvas class="orbit-planet-thumb" width="72" height="56" aria-hidden="true" data-planet-thumb="'+index+'"'+(lunar?' data-parent-index="'+focused[1]+'"':'')+'></canvas>'+
      '<span><strong title="'+portEscape(name)+'">'+portEscape(name)+'</strong><small>'+portEscape(oceanDisplayType(planet.type,planet.name))+
        (planet.hostIndex!=null?' · '+BinaryOrbits.hostName(planet):'')+'</small></span>'+
      (moons?'<span class="orbit-menu-moons" aria-label="'+moons+(moons===1?' moon':' moons')+'"><span aria-hidden="true">☾</span> '+moons+'</span>':'')+'</button></li>'+
      eventRows(SystemContacts.forBody(signals,key));
  };
  const heading=(name,contents)=>contents?'<li class="orbit-menu-heading">'+name+'</li>'+contents:'';
  if(lunar)return panel('orbit','Moons',heading('On this planet',eventRows(signals.filter(r=>r.bodyKey===orbitalFocus.key)))+satellites.map(bodyRow).join(''))+panel('ports','Ports',ports);
  const bodies=groups.map(([label,indices])=>heading(label,indices.map(i=>bodyRow(star.planets[i],i)).join(''))).join('');
  return panel('orbit','Orbit',bodies+heading('In space',eventRows(signals.filter(r=>r.area==='space'||r.area==='comet')))+
    heading('On board',eventRows(signals.filter(r=>r.area==='ship')))+heading('Stations and settlements',siteRows))+
    panel('ports','Ports',ports);
}

// Model shaders and wreck art arrive after the first paint. Redraw their still pictures.
addEventListener('space-models-ready',()=>{
  if(bookmarkDialog.open)paintBookmarkStars();
  if(stellarMotionPreference.matches)repaintSystem();
  const thumbnails=document.querySelectorAll('[data-planet-thumb][data-painted]');
  if(view!=='chart'||!thumbnails.length)return;
  for(const thumbnail of thumbnails){
    thumbnail.getContext('2d').clearRect(0,0,thumbnail.width,thumbnail.height);
    delete thumbnail.dataset.painted;
  }
  paintPlanetList(chartStar);
});

let chartStar=null;
function paintPlanetList(star){
  chartStar=star;
  planetListObserver?.disconnect();
  planetListObserver=null;
  for(const thumb of document.querySelectorAll('canvas[data-station-thumb]')){
    const draw=()=>FrontierOddities.station(thumb.getContext('2d'),36,28,16,thumb.dataset.stationThumb);
    if(FrontierOddities.stationAtlas.complete)draw();
    else FrontierOddities.stationAtlas.addEventListener('load',draw,{once:true});
  }
  const panel=$('orbital-menu-orbit');
  if(!panel||panel.hidden)return;
  const observer=new IntersectionObserver(entries=>{
    if(planetListObserver!==observer)return;
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const thumbnail=entry.target;
      const {parentIndex,planetThumb}=thumbnail.dataset;
      const planet=parentIndex===undefined?star.planets[planetThumb]:star.planets[parentIndex].moons[planetThumb];
      const rings=visiblePlanetRings(planet.rings,planet.name,planet.type);
      paintBody(thumbnail.getContext('2d'),36,28,rings?15:23,moonSurface(planet.type),planet.name,rings);
      thumbnail.dataset.painted='true';
      observer.unobserve(thumbnail);
    }
  },{root:panel.querySelector('ol'),rootMargin:'52px'});
  planetListObserver=observer;
  for(const thumbnail of panel.querySelectorAll('[data-planet-thumb]')){
    if(!thumbnail.dataset.painted)planetListObserver.observe(thumbnail);
  }
}

function orbitalPanel(star,surveyed,quote,bookmark,surveyConsole,signalLayer,remoteSurvey,planetOps,markers,signals) {
  if(surveyed)star=withRareStellarDisk(star);
  if(orbitalPhoto?.id===star.id)return '<dialog class="system-art orbital-photo" aria-label="Orbital photograph. Press Escape or double-tap the scene to exit.">'+
    '<canvas id="system-art" role="img" aria-label="Orbital photograph" tabindex="0"></canvas>'+
    '<button type="button" class="panoramic-photo-close" data-photo-close aria-label="Exit camera mode" title="Exit camera mode (Esc)">×</button></dialog>';
  const distanceLy=quote?.ly??(flight?.system.id===star.id?flight.ly:null);
  const distance=Number.isFinite(distanceLy)?' – '+Number(distanceLy.toFixed(1))+' LY':'';
  const {sector}=F.address(star.id);
  const position=morrowPosition(star);
  const region=Discoveries.inScar(position)?'Rift Scar':position?F.regionName(position):F.sectors[sector];
  const classified=classifiedAt(star.id);
  const known=surveyed||classified;
  const status=star.id===state.location?'CURRENT SYSTEM':
    (surveyed?'SCANNED':classified?'SURVEYED':'UNSURVEYED')+distance;
  const cockpitContext={remote:star.id!==state.location,contactCount:signals.length,region,status,fuelCost:quote?.fuel,fitted:true};
  if(flight?.system.id===star.id){
    const readout='<h3 id="jump-cockpit-phase">'+jumpCockpitPhase(flight.phase)+'</h3>'+
      (flight.signal?'<strong>'+Radio.kinds[flight.signal.kind][1]+' · </strong>':'')+
      '<small>'+flight.ly.toFixed(1)+' ly</small>';
    return '<div class="system-art"><canvas id="system-art" role="img" aria-label="View from the cockpit during jump"></canvas>'+
      cockpitConsole(systemName(star),industrialBridge()?
        '<div class="bridge-transit" data-phase="'+flight.phase+'"><span>'+portEscape(F.drives[F.modules.stats(state).drive].name)+'</span>'+
        readout+'<div aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>':readout,cockpitContext)+'</div>';
  }
  const collection=scoopScene(star.id);
  const collectionView=cockpit=>'<div class="system-art scoop-camera"><canvas id="system-art" role="img" aria-label="Fuel collection flight"></canvas>'+cockpit+
    '<div class="orbital-picture-controls scoop-flight-controls"><button type="button" data-scoop-camera="off">Back to Orbit</button>'+
    (scoopExit?'':stopCollectionButton(F.giantBody(collection.type)?'Stop skimming':'Stop collection','class="scoop-stop"'))+'</div>'+coreTuningMarkup(collection)+'</div>';
  const orbitalMenus=surveyed&&!collection?star.id:null;
  const beyondRange=quote&&!F.debugJumps(state)&&quote.ly>F.range(state);
  const cockpitControls={...cockpitContext,orbitalMenus,bookmark,beyondRange,ly:quote?.ly,jump:beyondRange?
    button('PLAN','plan-mode','target','','class="cockpit-jump" aria-label="Plan route to selected system"'):quote&&known?button('JUMP','jump',star.id,state.battle?'Finish the engagement first.':quote.error,
    'class="cockpit-jump" aria-label="Jump to selected system"'):''};
  const starCloud=F.localNebula(state.seed,F.address(star.id).galaxy,F.address(star.id).sector,star);
  const groups=surveyed?orbitalBodyGroups(star):[];
  const classification=surveyed?F.systemClassification(star):'';
  // Early Stolen Fire charts stored only the white dwarf's mass.
  const legacyDonor=star.mass===star.primaryMass&&!star.donorMass&&F.novaDonor(star);
  const intel=surveyed&&star.planets?FleetOps.intel(star):'';
  const overview=industrialBridge()?'<div class="bridge-overview"><header><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="13"/><path d="M24 1v6m0 34v6M1 24h6m34 0h6M8 8l4 4m24 24 4 4M8 40l4-4m24-24 4-4"/></svg>'+
    '<div><strong'+(systemName(star).length>10?' data-long':'')+'>'+portEscape(systemName(star))+'</strong>'+portEscape(region)+'</div></header>':'';
  const systemReadout=(nav=false)=>cockpitConsole(systemName(star),overview+orbitalStats([
    '<div class="system-owner-row" hidden><dt><span aria-hidden="true">⌂</span> Owned by</dt><dd id="system-owners" data-system="'+star.id+'"></dd></div>',
    orbitalStat('◈','System mass',star.type==='Rogue system'?(star.mass*332946).toLocaleString('en-US',{maximumSignificantDigits:4})+' M⊕':mass(legacyDonor?{mass:star.mass+legacyDonor.mass}:star)+' M☉'),
    surveyed&&star.rogueKind&&orbitalStat('◇','Free-floating body',({frozen:'Frozen world',wandering_giant:'Wandering gas giant',geothermal:'Geothermal world'})[star.rogueKind]),
    !overview&&intel,
    surveyed&&orbitalStat('✦','Primary',stellarDisplayType(star.type)+(StellarGroups.name(star)?' · '+StellarGroups.name(star):'')),
    surveyed&&star.lightEcho&&orbitalStat('∿','Transient','Light echo'),
    classification&&orbitalStat('✧','Classification',portEscape(classification)),
    ...groups.map(([label,indices])=>(label==='Planets'||indices.length>0)&&orbitalStat(label==='Planets'?'●':'⁙',label,indices.length)),
    surveyed&&star.disk&&orbitalStat('⊚','Disk',star.type==='Hypergiant'?'Dusty ejecta rings':star.diskRadiusAu&&star.type==='Protostar'?'Protoplanetary':star.disk==='asteroid-belt'?'Asteroid belt':'Debris'),
    starCloud&&orbitalStat('☁','Nebula',starCloud.type),
  ]) + (overview?'</div>'+orbitalStats([intel]):'') + (starCloud?'<small class="readout-cloud">'+starCloud.effectsSummary+'</small>':'') + (!orbitalFocus&&surveyed?'<small id="system-discovery" data-system="'+star.id+'" hidden></small>':''),{...cockpitControls,nav});
  const sites=surveyed?FrontierPorts.sites(state.seed,star,state.warFront):[];
  const settled=new Set(sites.filter(site=>site.body&&site.category!=='space_station').map(site=>site.body));
  function orbitalTarget(body,focusedMoon=false){
    const name=orbitalName(star,body.name);
    const home=ownHomePlanet(star,body);
    const colony=settled.has(body.name);
    const title=portEscape(name)+(home?' · Homebase':'')+(colony?' · Settlement':'');
    // In the overview the parent already carries the moon's signal shortcut.
    const satellite=body.key.startsWith('moon-')&&!focusedMoon;
    const attached=satellite?[]:SystemContacts.forBody(signals,body.key);
    const badge=attached.length?contactBadge(attached[0],attached.length,body.key):'';
    const house=(home||colony)&&!satellite?'<span class="orbital-home-symbol" aria-hidden="true">⌂</span>':'';
    return '<div class="orbital-designation" data-orbital-label="'+body.key+'" hidden>'+
      '<button type="button" class="orbital-designation-name" data-orbital="'+body.key+'" aria-label="'+title+'">'+
      '<span class="target-name">'+title+'</span></button>'+house+badge+'</div>';
  }
  const canvas='<div class="system-art"><canvas id="system-art" role="img" aria-label="Orbital view"></canvas>'+
    // The camera keeps its slot before a survey (disabled) so the notification bar beside it does not shift.
    '<button type="button" class="orbital-photo-open" data-photo-open'+(surveyed?' title="Orbital photo"':' disabled title="Survey the system to take an orbital photo"')+' aria-label="Orbital photo"></button>'+
    (orbitalMenus?orbitalMenusMarkup(star,sites,signals,groups):'')+'</div>';
  if(!surveyed){
    if(collection)return collectionView(systemReadout());
    const scan=surveyConsole?'<div class="orbital-tuning">'+surveyConsole+'</div>':
      remoteSurvey?'<div class="orbital-spectral">'+remoteSurvey+'</div>':'';
    return canvas.replace('</canvas>','</canvas>'+systemReadout(!surveyConsole&&puzzle?.mode!=='deep')+scan);
  }
  const {stars,bodies,rings}=orbitalObjects(star);
  const fuelSources=!flight&&star.id===state.location&&!state.battle
    ? new Map(F.fuelSources(star,state).map(source=>[source.id,source])):new Map();
  const sourcesFor=body=>body.key==='primary'
    ? [fuelSources.get('primary'),fuelSources.get('compact-core')].filter(Boolean)
    : [fuelSources.get(body.key.startsWith('body-')?body.name:body.key)].filter(Boolean);
  const object=orbitalFocus?.id===star.id?[...stars,...bodies,...rings].find(body=>body.key===orbitalFocus.key):null;
  if(collection&&(!object||object.material))return collectionView(systemReadout(!object));
  if(orbitalFocus?.contact&&!collection){
    const row=orbitalFocus.contact;
    const back='<div class="orbital-picture-controls"><button type="button" data-orbital="overview">Orbital plane</button>'+
      (row.bodyKey?'<button type="button" data-orbital="'+row.bodyKey+'">Back to field</button>':'')+'</div>';
    const display='<h3 tabindex="-1">'+portEscape(row.name)+'</h3>'+
      orbitalStats([orbitalStat('⌖','Location',portEscape(contactLocation(row))),
        orbitalStat('∿','Signal',row.id==='faint'?'Unresolved':row.pending?'Awaiting pickup':row.area==='field'?'In debris':'Isolated')]);
    const readout=cockpitConsole(systemName(star),display,cockpitControls);
    return '<section class="orbital-focus contact-focus">'+canvas.replace('</canvas>','</canvas>'+back+readout+signalLayer)+'</section>';
  }
  if(object?.material){
    const local=star.id===state.location;
    const extract=(object.planet||object.parentKey==='disk')&&local;
    const scan='<div class="orbital-picture-controls"><button type="button" data-orbital="'+(orbitalFocus.returnKey??object.parentKey)+'">Back</button></div>'+
      '<div class="orbital-object-detail ring-scanner spectrum-drag">'+
      '<div class="ring-scanner-heading"><h3 tabindex="-1">'+portEscape(object.planet?orbitalName(star,object.planet.name)+' rings':object.name)+'</h3>'+
      '<small id="ring-scan-result" aria-live="polite" hidden></small></div>'+
      '<label class="ring-frequency-label" for="ring-frequency">Receiver band <output id="ring-tuning-readout" for="ring-frequency">0.0</output></label>'+
      '<canvas class="ring-spectrum" id="ring-spectrum" width="640" height="58" role="img" aria-label="Spectrum peaks represent material concentrations"></canvas>'+
      '<div class="ring-frequency-track"><input id="ring-frequency" type="range" min="0" max="100" step="0.1" value="0"></div>'+
      (extract?ringDropControls(object):'')+'</div>';
    return '<section class="orbital-focus">'+canvas.replace('</canvas>','</canvas>'+systemReadout()+scan)+'</section>';
  }
  if(object){
    const isStar=stars.includes(object);
    const binaryHole=star.type==='Binary black hole';
    const corePair=isStar&&isAnchorageCorePair(star);
    const group=isStar&&StellarGroups.name(star);
    const shared=isStar&&(binaryHole||star.systemKind==='close_binary'||corePair||group);
    const readoutStar=shared?(stars[cockpitStarIndex]??stars[0]):object;
    const donor=isStar&&F.novaDonor(readoutStar);
    const starCodes=classification.split(' + ');
    const selectedCode=stars.indexOf(readoutStar);
    const echoContact=isStar&&object.lightEcho&&F.echoWreck(state.seed,star);
    const echoRecovered=echoContact&&state.investigated?.includes(echoContact.id);
    const echoMarked=echoContact&&state.echoTraces?.includes(echoContact.id);
    const stellarMeasurements=body=>orbitalStats([
      classification&&orbitalStat('✧','Classification',starCodes.map((code,i)=>
        i===selectedCode&&starCodes.length>1?'<strong>'+portEscape(code)+'</strong>':portEscape(code)).join(' + ')),
      F.binaryKinds[star.systemKind]&&orbitalStat('⟳',selectedCode===2?'AB–C orbit':'A–B orbit',BinaryOrbits.elements(star,selectedCode===2)),
      star.systemKind==='eclipsing_binary'&&orbitalStat('∿','Orbit',F.eclipsePeriod(star)+' s · <span data-stellar-light>100% light</span>'),
      body.lightEcho&&orbitalStat('∿','Light echo',echoRecovered?'Wreck salvaged':echoMarked?'Wreck marked in orbit':'Tracking scattered light'),
      donor&&orbitalStat('◌','Gas donor',donor.type+' · '+F.stellarClassification(donor)+' · '+donor.mass+' M☉'),
      body.diameterKm&&orbitalStat('↔','Diameter',body.diameterKm.toLocaleString('en-US')+' km'),
      body.mass!=null&&orbitalStat('◈','Mass',mass(body)+' M☉'),
      stellarTemperature(star,body)&&orbitalStat('◒','Temperature',stellarTemperature(star,body).replace(/^Temp\. /,'')),
      body.nebulaHost&&F.stellarStages[body.type]&&orbitalStat('☁','Host nebula',body.nebulaHost),
      (body.type==='Mira variable'||body.type==='Cepheid variable')&&
        orbitalStat('∿','Pulse cycle',body.type==='Mira variable'?'12 s':StellarPlasma.cepheidPeriod+' s'),
      (body.type==='Pulsar'||orbitalObjectId(star,body)==='0:0:520:0/companion/0')&&
        orbitalStat('⟳','Spin period',polarSpinPeriod(body.type,orbitalObjectId(star,body))+' ms'),
    ]);
    const measurements=isStar?stellarMeasurements(readoutStar):'';
    const starSelector=shared?'<select class="cockpit-star-selector" aria-label="Star readout">'+stars.map((body,index)=>
      '<option value="'+index+'"'+(body===readoutStar?' selected':'')+'>'+body.name+'</option>').join('')+'</select>':'';
    const diskDetails=star.diskRadiusAu&&(isStar||object.key==='disk')
      ? (star.disk==='asteroid-belt'?'Asteroid belt':star.type==='Protostar'?'Protoplanetary disk':'Extended debris disk')+' · Diameter '+(star.diskRadiusAu*2).toLocaleString('en-US')+' AU'
      : isStar&&object.disk?(star.type==='Hypergiant'?'Dusty ejecta rings':'Circumstellar debris disk'):'';
    const ringDetails=object.rings?ringBandLayout(object.rings,object.name,object.type):[];
    const cometDetails=object.key==='comet'?'<p data-comet-status></p>'+
      '<label>Prospecting frequency <input id="comet-frequency" type="range" min="0" max="100" step=".1" value="'+(orbitalFocus?.frequency??0)+'"></label>'+
      '<canvas id="comet-spectrum" style="display:block;width:100%;height:34px"></canvas><p id="comet-result" aria-live="polite"></p>'+
      (star.id===state.location&&!state.cometSamples?.includes(star.id)?'<button id="sample-comet" type="button" disabled>Collect sample</button>':''):'';
    const planetaryDetails=!isStar&&object.key!=='disk'&&!object.note;
    const audioControl=['Pulsar','Neutron star'].includes(readoutStar.type)||compactMotionType(readoutStar.type)==='disk'
      ? '<button type="button" id="orbital-mute" aria-pressed="'+orbitalAudioMuted+'"'+
        (FlightAudio.enabled?'':' disabled')+'>'+(orbitalAudioMuted?'Unmute':'Mute')+'</button>' : '';
    const parent=object.parent?'body-'+object.key.split('-')[1]:null;
    const overlay='<div class="orbital-picture-controls"><button type="button" data-orbital="overview">Orbital plane</button>'+
      (parent?'<button type="button" data-orbital="'+parent+'">Back to planet</button>':audioControl)+
      (object.site&&star.id===state.location?button('Contact station','port-contact',String(object.index)):'')+'</div>';
    const visibleRings=rings.filter(ring=>ring.parentKey===object.key||
      (isStar&&object.key==='primary'&&ring.parentKey==='disk'));
    const ringControls=visibleRings.length?'<div class="ring-band-controls" aria-label="Inspect rings">'+
      visibleRings.map(ring=>'<button type="button" class="ring-callout" data-orbital="'+ring.key+'">'+(ring.planet?'Scan rings':ring.name)+'</button>').join('')+'</div>':'';
    const fuelActions=sourcesFor(binaryHole?stars[0]:isStar?readoutStar:object).map(objectFuelAction).join('');
    const fuelCallouts=fuelActions?'<div class="orbital-fuel-callouts">'+fuelActions+'</div>':'';
    const objectName=portEscape(orbitalName(star,object.name));
    const detail='<div class="orbital-object-detail orbital-body-details'+(cometDetails?' comet-readout':'')+'">'+
      '<h3 tabindex="-1">'+(corePair?'Heart of Morrow':shared?(binaryHole?'Binary black hole':group||'Close binary'):objectName)+'</h3>'+
      (corePair?'<p>At the center of the Morrow galaxy, the supermassive black hole is feeding on its neutron star companion. Stripped matter spirals into the accretion disk.</p>':'')+
      (!shared&&object.name!==object.type?'<p>'+stellarDisplayType(oceanDisplayType(cometDetails?'Comet':object.type,object.name))+'</p>':'')+
      (planetaryDetails?orbitalBodyMeasurements(object,ringDetails,star):measurements?'<div>'+measurements+'</div>':'')+
      (object.note?'<p>'+object.note+'</p>':'')+
      (diskDetails?'<small>'+diskDetails+'</small>':'')+cometDetails+'</div>';
    const bodyEvents=signals.filter(row=>row.bodyKey===object.key);
    const fieldTargets=bodyEvents.filter(row=>row.area==='field').map(row=>
      '<button class="field-target" type="button" aria-label="'+portEscape(row.name)+'" data-orbital-contact="'+portEscape(row.id)+'"><span class="target-name">'+portEscape(row.name)+'</span></button>').join('');
    const pins=bodyEvents.filter(row=>row.area!=='field').map((row,i)=>{
      const dy=i%2 ? .28 : -.36;
      const dx=-.25-.35*F.random(row.id+'/contact-pin');
      const detail=row.life?'Biosignature':Frontier.giantBody(row.bodyType)?'Cloud deck':row.kind==='wreck'?'Impact site':'Signal source';
      return '<button type="button" class="surface-contact event-site" data-orbital-contact="'+portEscape(row.id)+
        '" data-dx="'+dx+'" data-dy="'+dy+'" aria-label="'+portEscape(row.name)+'" aria-pressed="'+(orbitalSignal?.id===row.id)+'">'+
        signalGlyph+'<span class="target-name">'+portEscape(row.name)+'<small>'+detail+'</small></span></button>';
    }).join('');
    const surfaceLabels=(object.settlements??[]).map(({site,index,dx,dy})=>{
      const local=star.id===state.location&&!state.battle;
      return '<button type="button" class="surface-contact" data-dx="'+dx+'" data-dy="'+dy+'" data-action="port-contact" data-value="'+index+'"'+
        ' aria-label="'+portEscape(site.name)+'"'+(local?'':' disabled')+'><b aria-hidden="true">⌂</b><span class="target-name">'+portEscape(site.name)+
        (site.largeSettlement?'<small>Large settlement · '+(site.population/1e9).toFixed(2)+'B</small>':'')+
        (local?'':'<small>Contact available in this system</small>')+'</span></button>';
    }).join('');
    const homeMarker=ownHomePlanet(star,object)?'<button type="button" class="surface-contact orbital-home-marker" aria-label="Homebase" '+
      (star.id===state.location&&!homeFlightBlock()&&!logistics.docked(state)?'data-action="base-dock"':'data-view="homebase"')+
      '><b aria-hidden="true">⌂</b><span class="target-name">Homebase</span></button>':'';
    const moons=(object.moons??[]).map((moon,index)=>orbitalTarget({...moon,
      key:object.key.replace('body-','moon-')+'-'+index},true)).join('');
    const screenControls='<div class="cockpit-screen-actions"><button type="button" data-orbital="overview">◎ Orbital plane</button>'+
        (parent?'<button type="button" data-orbital="'+parent+'">Back to planet</button>':'')+'</div>'+
        (planetOps.get(object.name)?'<div class="cockpit-planet-ops">'+planetOps.get(object.name)+'</div>':'');
    const typeLabel=stellarDisplayType(oceanDisplayType(cometDetails?'Comet':readoutStar.type,readoutStar.name))+
      (donor?' · Accreting white dwarf':group?' · '+group:'');
    const display=planetaryDetails&&/^(body|moon)-/.test(object.key)
      ? planetSheet(object,ringDetails,star,typeLabel,bodyEvents)
      : (starSelector||'<h3 tabindex="-1">'+objectName+'</h3>')+'<small>'+typeLabel+'</small>'+
        (planetaryDetails?orbitalBodyMeasurements(object,ringDetails,star):measurements);
    const readout=flight?'':cockpitConsole(systemName(star),display+
      (diskDetails?'<small>'+diskDetails+'</small>':'')+screenControls,cockpitControls);
    if(collection)return collectionView(readout);
    const echo=echoContact&&!echoMarked&&!echoRecovered&&star.id===state.location&&surveyed&&!flight&&!state.battle
      ?'<button class="echo-target" type="button" hidden>Trace echo</button>':'';
    return '<section class="orbital-focus">'+canvas.replace('</canvas>','</canvas>'+overlay+echo+detail+moons+ringControls+fuelCallouts+surfaceLabels+pins+fieldTargets+homeMarker+readout+signalLayer)+'</section>';
  }
  const labels=[...stars,...bodies].map(body=>orbitalTarget(body)).join('')+TrafficView.labels(star);
  return '<section class="orbital-overview">'+canvas.replace('</canvas>','</canvas>'+markers+signalLayer+labels+(flight?'':systemReadout(!orbitalSignal&&!puzzle&&!surveyConsole&&!remoteSurvey)))+'</section>';
}

function ownHomePlanet(star,object){
  return object.key?.startsWith('body-')&&state.home?.system===star.id&&state.home.planet===object.name;
}
// A stable surface patch shared by the inspection, orbital and photo cameras.
const cityPatches=new Map();
function cityPatch(site){
  if(cityPatches.has(site.id))return cityPatches.get(site.id);
  const tile=document.createElement('canvas');
  tile.width=tile.height=512;
  const g=tile.getContext('2d');
  let seed=Math.floor(F.random(site.id+'/districts')*4294967296);
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const nodes=[{x:256,y:256,span:66}];
  for(let i=0;i<18;i++){
    const a=rand()*Math.PI*2,d=50+rand()*138;
    const x=256+d*Math.cos(a),y=256+d*Math.sin(a);
    const parent=nodes.reduce((p,n)=>Math.hypot(n.x-x,n.y-y)<Math.hypot(p.x-x,p.y-y)?n:p);
    nodes.push({x,y,span:15+rand()*30});
    g.beginPath();g.moveTo(parent.x,parent.y);
    g.quadraticCurveTo((parent.x+x)/2+rand()*40-20,(parent.y+y)/2+rand()*40-20,x,y);
    g.lineWidth=5;g.strokeStyle='#131b27af';g.stroke();
    g.lineWidth=1.6;g.strokeStyle='#ffba61';g.stroke();
  }
  for(const {x,y,span} of nodes){
    g.save();g.translate(x,y);g.rotate(rand()*Math.PI);
    const haze=g.createRadialGradient(0,0,0,0,0,span*1.45);
    haze.addColorStop(0,'#ffd88aab');haze.addColorStop(.52,'#d58c484c');haze.addColorStop(1,'#e58b3800');
    g.fillStyle=haze;g.fillRect(-span*2,-span*2,4*span,4*span);
    for(let i=-span;i<span;i+=6)for(let j=-span;j<span;j+=6){
      const density=1-Math.hypot(i,j)/span;
      if(rand()>density*1.7)continue;
      const h=1+rand()*4;
      g.fillStyle='#0c1521d9';g.fillRect(i+1,j+1,5,5+h);
      g.fillStyle=rand()<.4?'#748691':'#48515b';g.fillRect(i,j,4.7,4.7);
      g.fillStyle=rand()<.16?'#b8f5ff':rand()<.45?'#ffe9b3':'#ffa951';
      g.fillRect(i,j,1+rand()*3,1+rand()*2);
    }
    g.restore();
  }
  if(cityPatches.size>=8)cityPatches.delete(cityPatches.keys().next().value);
  cityPatches.set(site.id,tile);
  return tile;
}
function paintSettlements(ctx,body,x,y,r,pose){
  if(!body.settlements||!pose)return;
  for(const {site,dx,dy} of body.settlements){
    if(!site.largeSettlement)continue;
    const pin=WorldMotion.project(dx,dy,pose);
    if(pin.z<=0)continue;
    ctx.save();
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();
    ctx.globalAlpha*=Math.min(1,pin.z*6);
    ctx.transform(pin.eastX,pin.eastY,pin.southX,pin.southY,x+r*pin.x,y+r*pin.y);
    const radius=r*(.26+.12*Math.sqrt(site.population/8e9));
    ctx.drawImage(cityPatch(site),-radius,-radius,2*radius,2*radius);
    ctx.restore();
  }
}

// Keep contact controls still while their leaders follow the visible surface.
function surfaceTracker(art,star,object,x,y,r,top,bottom){
  const pins=Array.from(art.ctx.canvas.parentElement.querySelectorAll('.surface-contact'),button=>{
    if(button.classList.contains('orbital-home-marker')){
      const roll=F.random(star.id+'/'+object.name+'/home-marker');
      return {button,dx:.26+roll*.20,dy:-.16-roll*.15};
    }
    return {button,dx:Number(button.dataset.dx),dy:Number(button.dataset.dy)};
  });
  if(!pins.length)return null;
  let previous;
  return pose=>{
    if(previous&&pose===previous)return;
    previous=pose;
    for(let i=0;i<pins.length;i++){
      const item=pins[i],{button,dx,dy}=item;
      const pin=pose?WorldMotion.project(dx,dy,pose):{x:dx,y:dy,z:1};
      const far=pin.z<=0;
      // Park a far-side contact just past the limb until it rotates back.
      const px=far?x+Math.sign(dx)*(r+23):x+r*pin.x;
      let py=y+r*pin.y;
      const direction=py+32*i>bottom-16?-1:1;
      for(let step=0;step<i;step++){
        const other=pins.find((p,j)=>j<i&&Math.abs(p.x-px)<31&&Math.abs(p.y-py)<31);
        if(!other)break;
        py=other.y+direction*32;
      }
      py=Math.min(bottom-16,Math.max(top+16,py));
      item.x=px;item.y=py;
      button.style.transform='translate3d('+px+'px,'+py+'px,0) translate(-50%,-50%)';
      button.classList.toggle('far-side',far);
      button.classList.toggle('label-above',py+80>bottom);
    }
  };
}

// The same projected centre selects the object and places its label. Pointer
// input stays on the canvas so zooming or dragging over a star still works.
function orbitalLabelTracker({ctx,width,height},hits,star,enabled){
  const canvas=ctx.canvas,panel=canvas.parentElement;
  if(!enabled)return ()=>{};
  const ratio=canvas.width/width;
  const labels=Array.from(panel.querySelectorAll('.orbital-designation'),element=>({
    element,key:element.dataset.orbitalLabel,button:element.firstElementChild,
    hasBadge:element.childElementCount>1
  }));
  const bottom=height-(panel.querySelector('.claude-dash')?.offsetHeight??0);
  const ceiling=panel.querySelector('.claude-rail')?.offsetHeight??0;
  let active=null;
  function nearest(pointer){
    if(!pointer||canvas.classList.contains('orbital-dragging'))return null;
    const px=pointer.x*ratio,py=pointer.y*ratio;
    let key=null,best=Infinity;
    for(const [id,hit] of hits){
      if(hit.band)continue;
      // A moon in system view can be only a pixel from its planet.
      const tiny=id.startsWith('moon-')&&hit.r<9.5*ratio;
      const limit=tiny?4*ratio:Math.max(hit.r+3*ratio,(hit.ship?12:16)*ratio);
      const distance=(px-hit.x)**2+(py-hit.y)**2;
      if(distance<=limit*limit&&distance<best){key=id;best=distance;}
    }
    // Stellar belts occupy an ellipse. Resolve the whole visible band after
    // individual objects, so the dust never steals clicks from a planet.
    const band=hits.get('disk')?.band;
    if(!key&&band){
      const dx=px-band.x,dy=py-band.y;
      const d=Math.hypot(dx*band.cos+dy*band.sin,(dy*band.cos-dx*band.sin)/band.flat);
      if(d>=band.inner&&d<=band.outer)return 'disk';
    }
    return key;
  }
  function update(){
    const hovered=nearest(canvas.orbitalPointer);
    const focused=document.activeElement;
    const key=hovered??(focused?.matches('.orbital-designation-name:focus-visible')?focused.dataset.orbital:null);
    if(active&&active.key!==key){active.element.classList.remove('target-active');active=null;}
    for(const label of labels){
      const {element,key:id,hasBadge}=label;
      const hit=hits.get(id);
      const pointer=hit?.band&&hovered===id?canvas.orbitalPointer:null;
      const x=pointer?.x??hit?.x/ratio,y=pointer?.y??hit?.y/ratio;
      const hidden=!hit||(hovered!==id&&(x<0||x>width||y<0||y>height));
      if(element.hidden!==hidden)element.hidden=hidden;
      if(hit?.ship&&hit.ship!==label.ship){
        const {name,token,status,threatened}=hit.ship;
        const title=(hit.ship.id==='inbound'&&threatened?'SOS · ':'Hail ')+name+' · '+status;
        if(label.button.firstElementChild.textContent!==title){
          label.button.firstElementChild.textContent=title;
          if(label===active)active=null;
        }
        label.button.dataset.token=token;
        label.ship=hit.ship;
      }
      if(hidden||(!hasBadge&&key!==id))continue;
      const radius=Math.max(16,hit.r/ratio+4);
      if(label.radius!==radius){
        element.style.setProperty('--extent',2*radius+'px');
        element.classList.toggle('large-target',radius>23);
        label.radius=radius;
      }
      if(x!==label.x||y!==label.y){
        element.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)';
        label.x=x;label.y=y;
      }
      if(id!==key)continue;
      if(label!==active){
        active=label;
        element.classList.add('target-active');
        label.half=label.button.firstElementChild.offsetWidth/2+6;
      }
      const dx=Math.max(label.half-x,Math.min(0,width-x-label.half));
      const above=y+radius+35>bottom&&y-radius-35>ceiling;
      const dy=above?0:Math.max(ceiling+5-y-radius,Math.min(0,bottom-34-y-radius));
      element.style.setProperty('--name-x',dx+'px');
      element.style.setProperty('--name-y',dy+'px');
      element.classList.toggle('label-above',above);
    }
  }
  function point(event){
    const rect=canvas.getBoundingClientRect();
    return {x:(event.clientX-rect.left)*width/rect.width,y:(event.clientY-rect.top)*height/rect.height};
  }
  for(const {button,element} of labels){
    element.classList.remove('target-active');
    button.onfocus=()=>{canvas.orbitalPointer=null;update();};
    button.onblur=update;
  }
  canvas.onpointermove=canvas.onpointerdown=event=>{
    canvas.orbitalPointer=event.buttons&&event.pointerType!=='touch'?null:point(event);
    update();
  };
  canvas.onpointerleave=canvas.onpointercancel=()=>{canvas.orbitalPointer=null;update();};
  canvas.classList.add('orbital-clickable');
  canvas.onclick=event=>{
    const key=nearest(point(event));
    const ship=hits.get(key)?.ship;
    if(ship)ShipHail.open(ship.id,ship.token);
    else if(key)selectOrbitalObject(star,key);
  };
  return update;
}

function paintOrbitalContact(ctx,star,x,y,planeAngle,fit,mark=()=>{},animationCtx=ctx) {
  const companion=star.companions[0];
  const r1=Math.max(1.7,star.diameterKm*fit/2),r2=Math.max(1.7,companion.diameterKm*fit/2);
  const physicalGap=star.binarySeparationAu*149597870.7*fit;
  const gap=r1+r2+Math.min(r1,r2)*Math.max(0,Math.min((physicalGap-r1-r2)/Math.min(r1,r2),.12));
  const outline=contactBinaryOutline(-gap/2,gap/2,r1,r2);
  const components=[[star,'primary',-gap/2,r1],[companion,'companion-0',gap/2,r2]].map(([body,key,x,r])=>{
    const id=orbitalObjectId(star,{key});
    return {key,x,r,type:body.type,color:F.classes[body.type],
      plasma:StellarPlasma.prepare(r,body.type,id,sheddingGiant(body.type,id)),
      surface:r>=8?stellarSurface(id,body.type):null,
      flares:r>=4?solarFlares(state.seed,{...body,id}):[]};
  });
  const transform=context=>{
    context.translate(x,y);
    context.rotate(planeAngle);
  };
  ctx.save();
  transform(ctx);
  const textured=components.every(component=>component.plasma);
  if(!textured)paintContactBinary(ctx,outline,components);
  for(const component of components)mark(component.key,component.x,0,component.r);
  ctx.restore();
  const outside=new Path2D(outline);
  const extent=(r1+r2)*4;
  outside.rect(-extent,-extent,extent*2,extent*2);
  return time=>{
    animationCtx.save();
    transform(animationCtx);
    if(textured){
      const [a,b]=components;
      const bridge=animationCtx.createLinearGradient(a.x,0,b.x,0);
      bridge.addColorStop(0,a.color);bridge.addColorStop(1,b.color);
      animationCtx.fillStyle=bridge;animationCtx.fill(outline);
      for(const part of components)part.plasma(animationCtx,part.x,0,time);
      animationCtx.save();
      animationCtx.clip(outline);
      glow(animationCtx,a.x+a.r,0,Math.min(a.r,b.r)*.43,'#fff8dfde');
      animationCtx.restore();
    }
    animationCtx.clip(outside,'evenodd');
    for(const {x,r,color,surface,flares} of components){
      if(flares.length)paintSolarFlares(animationCtx,x,0,r,flares,time,color);
      if(!textured&&surface)paintStellarBursts(animationCtx,x,0,r,color,surface,time);
    }
    animationCtx.restore();
  };
}

function tuningFeedback(control) {
  let timer=null,strength=0;
  const stop=()=>{clearInterval(timer);timer=null;};
  return signal=>{
    strength=signal;
    FlightAudio.play('tune',strength);
    if(strength<55){stop();return;}
    if(timer!==null)return;
    timer=setInterval(()=>{
      if(!control.isConnected||view!=='chart'||document.hidden){stop();return;}
      FlightAudio.play('tune',strength);
    },220);
  };
}

// A peak the scanner settles on is logged once per ring as exploration data, while flying in that system.
const ringScansSent=new Set();
function ringScanLogger(star,object,ringId){
  if(star.id!==state.location||!surveyedAt(star.id))return null;
  const belt=object.parentKey==='disk',index=belt?null:Number(object.parentKey.split('-')[1]);
  let timer=0;
  return (target,frequency)=>{
    const key=ringId+'/'+target.mineral;
    clearTimeout(timer);
    if((state.ringScans||[]).includes(key)||ringScansSent.has(key)||ringDropBlocked())return;
    // Wait for the receiver to rest on the peak so a sweep across it doesn't log everything it passes.
    timer=setTimeout(()=>{
      if(ringScansSent.has(key)||orbitalFocus?.frequency!==frequency)return;
      ringScansSent.add(key);
      change({type:'ring-scan',...(belt?{target:'belt'}:{index}),frequency}).then(ok=>{
        if(!ok)ringScansSent.delete(key);
        else CrewComms.say(state,'ring',{material:target.mineral});
      });
    },450);
  };
}
function wireRingScanner(slider,populations,ringId,stellarDisk,logScan=null) {
  const bands=populations.flatMap(field=>ringScanBands(ringId,field.material,state.seed));
  const beep=tuningFeedback(slider);
  slider.value=orbitalFocus?.frequency??0;
  const tune=(audible)=>{
    const frequency=Number(slider.value);
    if(orbitalFocus)orbitalFocus.frequency=frequency;
    if(audible)beep(Math.round(100*Math.max(...bands.map(band=>ringResponse(frequency,{...band,concentration:band.concentration>0?1:0})))));
    $('ring-tuning-readout').value=frequency.toFixed(1);
    paintRingSpectrum($('ring-spectrum'),bands,frequency);
    const target=bands.find(band=>band.concentration>0&&Math.abs(frequency-band.center)<=1.6);
    const output=$('ring-scan-result');
    output.hidden=!target;
    if(target&&logScan)logScan(target,frequency);
    const result=target?target.mineral+' · '+target.material+' '+(stellarDisk?'disk':'ring')+' · '+Math.round(target.concentration*100)+'%':'';
    if(output.dataset.text!==result){
      output.dataset.text=result;
      // The mineral's icon leads the reading, the same glyph the mining hold uses.
      const icon=target&&ShipCombat.mineralIconURL?Object.assign(new Image(16,16),{src:ShipCombat.mineralIconURL(target.mineral),alt:'',className:'mineral-icon'}):null;
      output.replaceChildren(...(icon?[icon]:[]),document.createTextNode(result));
    }
  };
  slider.oninput=()=>tune(true);
  tune(false);
}

function stellarWeatherActive(star){
  return star.lightEcho||star.type==='Luminous blue variable'||star.type==='R Coronae Borealis';
}
function unseenEcho(body){
  if(!body.lightEcho)return null;
  if(body.id.startsWith('debug-catalogue/'))return body.previewWreck;
  const wreck=F.echoWreck(state.seed,body);
  return wreck&&!state.echoTraces?.includes(wreck.id)&&!state.investigated?.includes(wreck.id)?wreck:null;
}
function echoReceiver(panel,x,y,r,body,wreck){
  const button=panel.querySelector('.echo-target');
  if(!button)return;
  const site=StellarWeather.echo(body,0);
  button.style.left=(x+site.x*r)+'px';
  button.style.top=(y+site.y*r)+'px';
  button.onclick=async()=>{
    if(button.hidden||state.location!==body.id)return;
    button.disabled=true;
    try{
      // Once traced, normal contacts retain the target after the flash fades.
      if(await change({type:'trace-echo',target:wreck.id})&&view==='chart'&&selected===body.id){
        openSystemContact(wreck.id);
      }
    }finally{button.disabled=false;}
  };
  return t=>{
    const visible=StellarWeather.echo(body,t).visible;
    if(button.hidden===visible)button.hidden=!visible;
  };
}

function focusedPlasma(art,x,y,r,body,key,animate,ring=null,extra=null,behind=null){
  const plasma=StellarPlasma.prepare(r,body.type,key,body.shedding??sheddingGiant(body.type,key));
  if(!plasma&&!stellarWeatherActive(body))return false;
  const {ctx}=art;
  const wreck=unseenEcho(body);
  const receiver=wreck&&echoReceiver(ctx.canvas.parentElement,x,y,r,body,wreck);
  const surface=!plasma&&stellarSurface(key,body.type);
  const flares=solarFlares(state.seed,{...body,id:key});
  const still=!plasma&&orbitalLayer(ctx);
  if(still){
    const base=still.getContext('2d');
    paintStellarCorona(base,x,y,r,body.type);
    paintBody(base,x,y,r,body.type,key);
    if(surface)paintStellarSurface(base,x,y,r,surface);
    paintStellarDetail(base,x,y,r,body.type,key,Boolean(ring));
  }
  if(ring)paintRings(ctx,x,y,r,ring,false,key,body.type);
  const draw=time=>{
    behind?.(time??0);
    StellarWeather.behind(ctx,x,y,r,body,time??0);
    SpaceWorlds.shells(ctx,x,y,r,key,time??0,body.type);
    if(body.type==='Wolf–Rayet')paintWolfRayetLayers(ctx,x,y,r,stellarSurface(key,body.type),time);
    if(flares.length)paintSolarFlares(ctx,x,y,r,flares,time,F.classes[body.type]);
    if(plasma)plasma(ctx,x,y,time);
    else ctx.drawImage(still,0,0,art.width,art.height);
    StellarWeather.front(ctx,x,y,r,body,time??0,!!wreck);
    if(receiver)receiver(time??0);
    if(ring)paintRings(ctx,x,y,r,ring,true,key,body.type,undefined,time);
    extra?.(time??0);
  };
  if(stellarMotionPreference.matches)draw(null);
  else animate(art,draw);
  return true;
}

function animateFocusedStellarActivity(art,x,y,radius,key,body,surface,animate=animateOrbitalLayer,extra=null) {
  const color=F.classes[body.type];
  const flares=solarFlares(state.seed,{...body,id:key});
  const shedding=body.shedding??sheddingGiant(body.type,key);
  if(!surface&&!flares.length&&!shedding&&!extra)return;
  const draw=time=>{

    if(shedding)paintSheddingGiant(art.ctx,x,y,radius,body.type,key,time);
    if(flares.length)paintSolarFlares(art.ctx,x,y,radius,flares,time,color);
    if(surface)paintStellarBursts(art.ctx,x,y,radius,color,surface,time);
    extra?.(time??0);
  };
  if(stellarMotionPreference.matches)draw(null);
  else animate(art,draw);
}

function paintFocusedOrbitalObject(art,star,object,animate=animateOrbitalLayer,previewDiskPalette) {
  const {ctx,width,height}=art;
  const industrial=industrialBridge()&&ctx.canvas.id==='system-art'&&!orbitalPhoto;
  if(object.note){
    const r=Math.min(width,height)*(industrial?.18:.21);
    const y=height*(industrial?bridgeHorizon:.44);
    if(object.key==='oddity-dyson'&&star.type==='Black hole')
      bendBlackHoleLight(ctx,width*.5,y,r*1.35,star.type);
    const draw=time=>{
      if(object.site){
        const detailed=StellarPlasma.enabled&&!StellarPlasma.failed;
        FrontierOddities.station(ctx,width*.5,industrial?y:height*(detailed ? .405 : .44),r*(detailed ? .82 : .55),object.site.subtype,time);
      }
      else if(object.key==='oddity-dyson'){
        const dark=star.type==='Black hole';
        FrontierOddities.shell(ctx,width*.5,y,r*1.40,time??0,dark,(ctx,radius)=>{
          const model=StellarPlasma.prepare(radius*.16,star.type,star.id);
          if(dark&&!model)disc(ctx,0,0,radius*.14,'#03050a');
          else if(dark)paintCompactMotion(ctx,0,0,star.type,star.id,time??0,radius*.85,false);
          else if(model)model(ctx,0,0,time);
          else{
            const core=ctx.createRadialGradient(-radius*.025,-radius*.025,0,0,0,radius*.16);
            core.addColorStop(0,'#fff9e2');core.addColorStop(.58,'#ffe0a6');core.addColorStop(1,'#e68a40');
            disc(ctx,0,0,radius*.16,core);
          }
        });
      }else FrontierOddities.fracture(ctx,width*.5,y,r,object.key,time??0);
    };
    if(stellarMotionPreference.matches||(object.site&&!StellarPlasma.enabled))draw(0);
    else animate(art,draw);
    return;
  }
  if(object.key==='comet'){
    const slider=$('comet-frequency'),sample=$('sample-comet');
    if(slider){
      const bands=object.bands.map(band=>({...band,width:3}));
      const beep=tuningFeedback(slider);
      const tune=audible=>{
        const frequency=Number(slider.value);
        if(orbitalFocus)orbitalFocus.frequency=frequency;
        const band=bands.find(band=>band.concentration>=.20&&Math.abs(frequency-band.center)<2);
        $('comet-result').textContent=band?band.mineral+' · '+Math.round(band.concentration*100)+'%':'';
        paintRingSpectrum($('comet-spectrum'),bands,frequency);
        if(audible)beep(Math.round(100*Math.max(...bands.map(band=>ringResponse(frequency,band)))));
        if(sample)sample.disabled=!band;
      };
      slider.oninput=()=>tune(true);
      if(sample)sample.onclick=()=>change({type:'sample-comet',frequency:Number(slider.value)});
      tune(false);
    }
    const track=cometTrack(object,star.id);
    const status=ctx.canvas.parentElement.querySelector('[data-comet-status]');
    const draw=time=>{
      const {activity}=track(time);
      const label=activity>.5?'Near perihelion · Gas and dust tails':activity>.02?'Developing coma':'Outer system · Dormant nucleus';
      if(status&&status.textContent!==label)status.textContent=label;
      paintComet(ctx,width*.43,height*(industrial?bridgeHorizon:.46),Math.min(width,height)*.06,object,star.id,-.28,time,activity);
    };
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  if(object.material){
    const slider=$('ring-frequency');
    const ringId=star.id+'/'+object.key;
    const camera=object.planet?planetRingCamera(width,height,object.planet):null;
    const stellarDisk=object.parentKey==='disk';
    document.querySelectorAll('[data-ring-drop]').forEach(button=>button.onclick=()=>dropToRing(star,object,Number(button.dataset.ringDrop)));
    const asteroidBelt=stellarDisk&&star.disk==='asteroid-belt';
    const populations=camera?camera.bands.map((band,index)=>({
      band,material:band.material,fragments:ringScanFragments(ringId+'/'+index,band.material,true),
    })):[{material:object.material,fragments:ringScanFragments(ringId,object.material,stellarDisk,asteroidBelt)}];
    const rotation=camera&&bodyRotation(star,camera.planet);
    const viewTilt=camera?systemOrbitalAngle(star):0;
    if(camera){
      // The ring camera looks along a different axis. Keep the globe's
      // equator aligned and let the animation layer cache the rear bands.
      const {x,y,radius,angle,flatten,bands,planet}=camera;
      if(rotation){rotation.tilt=angle-viewTilt;rotation.pitch=Math.asin(flatten);}
      paintRingBands(ctx,x,y,radius,angle,flatten,bands,null,planet.name);
    }else if(stellarDisk)paintStellarDebrisBackdrop(ctx,width,height,star);
    const draw=time=>{
      if(camera)paintPlanetRingBackdrop(ctx,camera,time,rotation&&WorldMotion.frame(rotation,time,viewTilt));
      for(const field of populations)paintRingCloseup(ctx,width,height,field.material,field.fragments,time,camera,field.band,stellarDisk,asteroidBelt);
    };
    if(slider)wireRingScanner(slider,populations,ringId,stellarDisk,ringScanLogger(star,object,ringId));
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  if(object.key==='disk')object={...star,key:'primary'};
  const ringBands=object.rings?ringBandLayout(object.rings,object.name,object.type):[];
  const outer=Math.max(2,...ringBands.map(band=>band.radius+band.width/2));
  // Fit the wind envelope in the clear area between the cockpit rails.
  const panoramic=ctx.canvas.id==='system-art'&&!orbitalPhoto&&star.systemKind!=='close_binary'&&
    document.documentElement.dataset.cockpitLayout?.startsWith('panoramic')&&StellarPlasma.supports(object.type);
  const hasMoons=Boolean(object.moons?.length);
  const isPlanet=object.key?.startsWith('body-');
  const panel=ctx.canvas.parentElement;
  const windPair=object.type==='Symbiotic binary';
  const framed=industrial||(isPlanet||windPair||F.binaryKinds[star.systemKind]||object.key?.startsWith('moon-'))&&ctx.canvas.id==='system-art'&&!orbitalPhoto;
  const top=framed?(panel.querySelector('.claude-rail')?.offsetHeight||height*.06):0;
  const bottom=framed?height-(panel.querySelector('.claude-dash')?.offsetHeight||height*.26):height;
  const x=width/2,y=framed?(top+bottom)/2:height*(panoramic?.40:.48);
  let r=Math.min(width,height)*((object.disk||object.rings)?.44/outer:hasMoons?.21:panoramic?.225:.28);
  if(F.classes[object.type])r*=SpaceWorlds.starFraming(object.type,width/height,object.lightEcho);
  const tilt=systemOrbitalAngle(star);
  const localRing=object.rings?planetRingPlane(object.name,object.type):null;
  const plane=localRing?{...localRing,angle:localRing.angle+tilt}:null;
  if(framed){
    const extent=windPair?1.7:plane?outer*Math.hypot(Math.sin(plane.angle),plane.flatten*Math.cos(plane.angle)):1;
    r=Math.min(r,Math.max(1,(bottom-top)*.455)/Math.max(1,extent));
  }
  // Project the tilted ellipse onto the vertical screen axis, leaving room for the moon and its label.
  const reach=hasMoons?Math.max(1,Math.min(width*.43,height*.56,
    ((bottom-top)/2-25)/Math.hypot(Math.sin(tilt),WorldMotion.moonFlatten*Math.cos(tilt)))):0;
  if(hasMoons){
    const spread=Math.min(.30,.055*(object.moons.length-1));
    r=Math.min(r,reach/(object.rings?outer*(1.17+spread):1.55+spread));
  }
  const corePair=object.key==='primary'&&isAnchorageCorePair(star);
  const shared=object.key==='primary'&&(star.type==='Binary black hole'||star.systemKind==='close_binary'||corePair);
  const type=shared?star.type:object.type;
  const compactMode=compactMotionType(type);
  const wideDisk=star.diskRadiusAu&&(object.key==='disk'||object.key==='primary');
  const diskAngle=wideDisk?systemOrbitalAngle(star):plane?.angle??-.32;
  const diskRadius=wideDisk?Math.min(width*.43,height*.77):0;
  const ringTarget=object.type==='Hypergiant'&&object.disk?ringBandLayout(object.disk,star.id,object.type).at(-1).radius:1.95;
  const bandRadii=wideDisk?[diskRadius*.87]:object.disk||object.key==='disk'?[r*ringTarget]:
    ringBands.map(band=>r*band.radius);
  const lighting=localRing&&bodyLighting(star,object);
  const ringPose=lighting&&WorldMotion.frame(lighting,stellarMotionPreference.matches?0:(performance.now()-stellarMotionEpoch)/1000,tilt);
  ctx.canvas.parentElement.querySelectorAll('.ring-callout').forEach((label,index)=>{
    let phase=plane?-.28-.16*index:-.9+.38*index;
    // Point at a part of the ring in sunlight, not into the globe's shadow.
    if(ringPose)phase=[0,-.34,-.68,.62,.96,1.3].map(turn=>phase+turn).find(turn=>ringInLight(object.name,object.type,ringPose,ringBands[index].radius,turn))??phase;
    label.classList.toggle('near',Boolean(plane)&&phase>0);
    const rx=bandRadii[index]*Math.cos(phase);
    const ry=bandRadii[index]*(wideDisk?.31:plane?.flatten??.27)*Math.sin(phase);
    const left=x+rx*Math.cos(diskAngle)-ry*Math.sin(diskAngle);
    const top=y+rx*Math.sin(diskAngle)+ry*Math.cos(diskAngle);
    label.style.left=Math.min(width-110,left)+'px';
    label.style.top=top+'px';
  });
  const fuelCallouts=ctx.canvas.parentElement.querySelector('.orbital-fuel-callouts');
  if(fuelCallouts){
    fuelCallouts.style.left=x+'px';
    fuelCallouts.style.top=Math.max(height*.19,y-(wideDisk?diskRadius*.09:r)-8)+'px';
  }
  if(object.key==='primary'&&F.binaryKinds[star.systemKind]){
    const layout=BinaryOrbits.layout(star,tilt,true);
    const scale=Math.min(width*.43/layout.halfWidth,(bottom-top)*.422/layout.halfHeight);
    const radii=layout.radii.map(radius=>radius*scale);
    const members=StellarGroups.drawBinary(star,radii);
    const draw=(time=0)=>{
      const phaseTime=object.previewOrbit==='Closest approach'?layout.periastron:
        object.previewOrbit==='Farthest apart'?layout.periastron+layout.period/2:
        object.previewOrbit==='Fast orbit'?time*Math.max(1,(layout.outerPeriod??layout.period)/18):time;
      const local=layout.at(phaseTime);
      const points=layout.screen(local,x,y,scale);
      if(object.previewOrbit==='Fast orbit'||(!object.previewOrbit&&showOrbitLines&&!orbitalPhoto)){
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate(tilt);
        ctx.scale(scale,scale);
        ctx.beginPath();
        layout.guides(ctx,local);
        ctx.strokeStyle='#94abd953';
        ctx.lineWidth=1/scale;
        ctx.stroke();
        ctx.restore();
      }
      members(ctx,time,points);
      if(fuelCallouts){
        const index=points[cockpitStarIndex]?cockpitStarIndex:0;
        fuelCallouts.style.left=points[index].x+'px';
        fuelCallouts.style.top=Math.max(top+40,points[index].y-radii[index]-10)+'px';
      }
    };
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  if(object.key==='primary'&&StellarGroups.name(star)){
    const pair=star.systemKind==='eclipsing_binary';
    const members=pair?StellarGroups.pair(star,x,y,Math.min(width*.39,height*.49),tilt):
      StellarGroups.nursery(star,x,y,Math.min(width*.055,height*.078),Math.min(width*.265,height*.47),height*.196);
    const flux=panel.querySelector('.cockpit-readout [data-stellar-light]');
    const draw=time=>{
      const loss=members(ctx,time??0);
      if(flux){
        const light=Math.round((1-loss)*100)+'% light';
        if(flux.textContent!==light)flux.textContent=light;
      }
    };
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  if(wideDisk){
    const radius=diskRadius*.09;
    const dust=star.disk==='asteroid-belt'?time=>paintCircumstellarBelt(ctx,x,y,diskRadius,diskAngle,star.id,time):!star.jetProtostar
      ? time=>paintProtoplanetaryDisk(ctx,x,y,diskRadius,diskAngle,star.id,radius,false,time,star.type==='Protostar') : null;
    const jets=star.jetProtostar?time=>{
      paintProtostarJets(ctx,x,y,radius,diskAngle,time,1);
      paintProtoplanetaryDisk(ctx,x,y,diskRadius,diskAngle,star.id,radius,true,time,star.type==='Protostar');
      paintProtostarJets(ctx,x,y,radius,diskAngle,time,-1);
    }:null;
    if(focusedPlasma(art,x,y,radius,star,star.id,animate,null,jets,dust))return;
    dust?.(0);
    const surface=stellarSurface(star.id,star.type);
    paintStellarCorona(ctx,x,y,radius,star.type);
    if(surface)paintStellarStreamers(ctx,x,y,radius,F.classes[star.type],surface);
    paintBody(ctx,x,y,radius,star.type,star.id);
    if(surface){
      paintStellarSurface(ctx,x,y,radius,surface);
    }
    paintStellarDetail(ctx,x,y,radius,star.type,star.id,true);
    animateFocusedStellarActivity(art,x,y,radius,star.id,star,surface,animate,jets);
    return;
  }
  if(type==='Light-Eater'){
    const draw=time=>paintLightEater(ctx,x,y,r*.76,time);
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  if(star.systemKind==='double_neutron_star'&&['primary','companion-0'].includes(object.key)){
    const draw=time=>paintNeutronPair(ctx,star,x,y,r,time);
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  const pairLens=type==='Binary black hole'?prepareBinaryLens(art,x,y,80*r/44,systemOrbitalAngle(star)):null;
  if(compactMode==='disk'&&!pairLens)bendBlackHoleLight(ctx,x,y,r*1.22,type,state.seed+'/'+star.id);
  if(compactMode){
    const active=star.type==='Binary black hole'||object.key!=='primary'||blackHoleActive(star);
    const draw=time=>{
      pairLens?.(time);
      ctx.save();
      const visualScale=r/44;
      ctx.translate(x,y);
      ctx.scale(visualScale,visualScale);
      const id=orbitalObjectId(star,object);
      const palette=previewDiskPalette??(star.type==='Binary black hole'?accretionDiskPalette(star.type,star.id):undefined);
      // Match the overview's beam width and preserve its length as the disk reframes.
      const overviewScale=corePair?(star.compactScale??1)/visualScale:1;
      const coreBeam=corePair?{
        span:Math.max(80,compactArtRadius(type,width,height)*overviewScale)*.27,
        widthScale:.78*overviewScale,
      }:undefined;
      paintCompactMotion(ctx,0,0,type,compactMode==='nova'?star:id,time,80,active,systemOrbitalAngle(star),palette,corePair,object.polarVariant,coreBeam);
      ctx.restore();
    };
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
  }else if(shared){
    const companion=star.companions[0];
    const span=star.binarySeparationAu*149597870.7+(star.diameterKm+companion.diameterKm)*.75;
    const fit=Math.min(width*.9/span,height*.65/(star.diameterKm*1.5));
    const draw=paintOrbitalContact(ctx,star,x,y,systemOrbitalAngle(star),fit);
    if(stellarMotionPreference.matches)draw(null);
    else animate(art,draw);
  }else if(object.type==='Thorne–Żytkow object'){
    const draw=time=>paintThorneZytkow(ctx,x,y,r,F.classes[object.type],time,stellarSurface(star.id,object.type));
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
  }else if(F.classes[object.type]){
    if(focusedPlasma(art,x,y,r,object,orbitalObjectId(star,object),animate,object.disk))return;
    const surface=stellarSurface(star.id+'/'+object.key,object.type);
    paintStellarCorona(ctx,x,y,r,object.type);
    if(surface)paintStellarStreamers(ctx,x,y,r,F.classes[object.type],surface);
    const key=orbitalObjectId(star,object);
    if(object.disk)paintRings(ctx,x,y,r,object.disk,false,key,object.type);
    paintBody(ctx,x,y,r,object.type,key);
    if(surface){
      paintStellarSurface(ctx,x,y,r,surface);
    }
    paintStellarDetail(ctx,x,y,r,object.type,key,Boolean(object.disk));
    if(object.disk)paintRings(ctx,x,y,r,object.disk,true,key,object.type);
    animateFocusedStellarActivity(art,x,y,r,key,object,surface,animate);
  }else {
    const type=moonSurface(object.type);
    const hits=new Map();
    const updateLabels=hasMoons?orbitalLabelTracker(art,hits,star,!orbitalPhoto):null;
    const rotation=bodyLighting(star,object);
    const field=F.fieldBody(type)&&isPlanet&&star.id===state.location;
    const fieldEvents=field?systemScan(star).filter(row=>row.bodyKey===object.key):[];
    const tracker=field?null:surfaceTracker(art,star,object,x,y,r,top,bottom);
    const debris=fieldEvents.length?ContactView.field(art,fieldEvents,x,y,r):null;
    if(debris&&stellarMotionPreference.matches)refreshContactTextures(ctx.canvas,star,fieldEvents);
    const satellites=hasMoons?object.moons.map((moon,j)=>bodyRotation(star,moon,object.key,j)):null;
    const renderWorld=time=>{
      const pose=rotation&&WorldMotion.frame(rotation,time,tilt);
      if(hasMoons){
        paintFocusedMoons(art,star,object,x,y,r,outer,time,hits,reach,pose,satellites,tracker);
        if(!orbitalPhoto)updateLabels(time);
      }else{
        const drawn=paintBody(ctx,x,y,r,type,object.name,object.rings,false,time,pose);
        if(typeof paintColonyOrbitalOverlay==='function')paintColonyOrbitalOverlay(ctx,star.id,object.name,x,y,r);
        paintSettlements(ctx,object,x,y,r,drawn);
        tracker?.(drawn);
        debris?.(time);
      }
    };
    if(!stellarMotionPreference.matches&&(hasMoons||rotation))animate(art,renderWorld);
    else renderWorld(0);
  }
}

function bodyRotation(star,body,key=body.key,moonIndex){
  return worldSurfaces[moonSurface(body.type)]?bodyMotion(star,body,key,moonIndex):null;
}

// Wreckage has no turning surface to report, but the same star lights it.
function bodyLighting(star,body,key){
  return ['Debris field','Asteroid / Proto-belt'].includes(body.type)?bodyMotion(star,body,key):bodyRotation(star,body,key);
}

function bodyMotion(star,body,key=body.key,moonIndex){
  const match=/^(?:body|moon)-(\d+)(?:-(\d+))?$/.exec(key);
  const index=match?Number(match[1]):null;
  if(match?.[2]!=null)moonIndex=Number(match[2]);
  const ring=visiblePlanetRings(body.rings,body.name,body.type);
  return WorldMotion.model(star,body,index,moonIndex,ring?planetRingPlane(body.name,body.type):null);
}

function moonSurface(type){
  return type==='Ice moon'?'Ice world':type==='Rocky moon'?'Rocky':type;
}

// Both views use the same clock. Compress orbital periods so distant moons still move visibly.
// Orbital time is shared by the system view and focused views.
const orbitalSpeed=WorldMotion.speed;
function cometTrack(comet,id){
  const roll=tag=>F.random(id+'/comet-track/'+tag);
  const eccentricity=.65+.11*roll('eccentricity');
  const angle=(roll('side')<.5?0:Math.PI)+(roll('angle')-.5)*.42;
  const period=(270+160*roll('period'))/orbitalSpeed;
  const phase=comet.active?(comet.phase-Math.PI)*.035:comet.phase;
  const cos=Math.cos(angle),sin=Math.sin(angle),minor=Math.sqrt(1-eccentricity**2);
  const position=time=>{
    const mean=(phase+time*2*Math.PI/period)%(2*Math.PI);
    // Solve Kepler's equation, with the primary at one focus.
    let E=mean;
    for(let i=0;i<7;i++)E-=(E-eccentricity*Math.sin(E)-mean)/(1-eccentricity*Math.cos(E));
    const u=Math.cos(E)-eccentricity,v=minor*Math.sin(E);
    const distance=1-eccentricity*Math.cos(E);
    const heat=(1-eccentricity)/distance;
    return {x:(u*cos-v*sin)/(1+eccentricity),y:.38*(u*sin+v*cos)/(1+eccentricity),
      activity:Math.max(0,(heat-.13)/.87)};
  };
  // Allow the nucleus to clear the stellar limb even on compact system maps.
  position.period=period;
  position.distanceRatio=(1+eccentricity)/(1-eccentricity);
  return position;
}

function moonPhase(planet,moon,index,time){
  const {phase,rate}=WorldMotion.track(planet,null,index);
  return phase+rate*time;
}

function paintFocusedMoons(art,star,planet,x,y,r,outer,time,hits,farthest,pose,satellites,tracker){
  const {ctx,width,height}=art;
  const photo=orbitalPhoto?.id===star.id;
  const nearest=planet.rings?r*outer*1.09:r*1.33;
  hits.clear();
  const plane=systemOrbitalAngle(star);
  const cos=Math.cos(plane),sin=Math.sin(plane);
  const moons=planet.moons.map((moon,index)=>{
    const orbit=nearest+(farthest-nearest)*(index+.5)/planet.moons.length;
    const phase=moonPhase(planet,moon,index,time);
    const dx=Math.cos(phase)*orbit,dy=Math.sin(phase)*orbit*WorldMotion.moonFlatten;
    const radius=Math.min(13,Math.max(4,r*(moon.diameterKm/(planet.diameterKm||12742))**.45*.36));
    return {moon,index,orbit,radius,dy,x:x+dx*cos-dy*sin,y:y+dx*sin+dy*cos};
  });
  const canvas=ctx.canvas,scale=canvas.width/width;
  if(showOrbitLines&&!photo){
    ctx.strokeStyle='#7d9bb340';
    ctx.lineWidth=.85;
    for(const {orbit} of moons){
      ctx.beginPath();
      ctx.ellipse(x,y,orbit,orbit*WorldMotion.moonFlatten,plane,0,Math.PI*2);
      ctx.stroke();
    }
  }
  const paintMoon=({moon,index,radius,x,y})=>{
    const moonPose=WorldMotion.frame(satellites[index],time,plane);
    paintBody(ctx,x,y,radius,moonSurface(moon.type),moon.name,null,false,time,moonPose);
    const key=planet.key?.replace('body-','moon-')+'-'+index;
    hits.set(key,{x:x*scale,y:y*scale,r:Math.max(10,radius)*scale});
  };
  moons.filter(moon=>moon.dy<0&&Math.hypot(moon.x-x,moon.y-y)+moon.radius>r).forEach(paintMoon);
  const drawn=paintBody(ctx,x,y,r,planet.type,planet.name,planet.rings,false,time,pose);
  if(typeof paintColonyOrbitalOverlay==='function')paintColonyOrbitalOverlay(ctx,star.id,planet.name,x,y,r);
  paintSettlements(ctx,planet,x,y,r,drawn);
  tracker?.(drawn);
  moons.filter(moon=>moon.dy>=0).forEach(paintMoon);
}

function selectOrbitalObject(star,key) {
  orbitalMenu=null;
  cockpitStarIndex=key.startsWith('companion-')?Number(key.slice('companion-'.length))+1:0;
  if(key!=='overview')FlightAudio.unlock();
  if(key.startsWith('companion-')&&StellarGroups.name(star))key='primary';
  if(key==='companion-0'&&(star.type==='Binary black hole'||star.systemKind==='close_binary'||isAnchorageCorePair(star)))key='primary';
  const returnKey=key==='ring-disk'&&orbitalFocus?.id===star.id&&orbitalFocus.key==='primary'?'primary':null;
  orbitalFocus=key==='overview'?null:{id:star.id,key,returnKey};
  orbitalSignal=null;
  if(['contact','faint'].includes(puzzle?.mode))puzzle=null;
  renderChart();
  if(key==='oddity-echo')CrewComms.say(state,'lattice');
  if(key==='oddity-parallax')CrewComms.say(state,'parallax');
  const focus=key==='overview'
    ? [...document.querySelectorAll('[data-orbital]')].find(button=>button.dataset.orbital===star.previousOrbitalKey)
    : document.querySelector('.orbit-cockpit:not([hidden]) .cockpit-readout h3')||document.querySelector('.orbital-object-detail h3');
  focus?.focus({preventScroll:true});
}

// Compress the inner orbits so the planets stay visible against a disk thousands of AU wide.
const cradleOrbit=(planet,star,index)=>planet.orbitAu
  ? Math.sqrt(planet.orbitAu/star.diskRadiusAu)
  : .20+.64*(index+1)/(star.planets.length+1);

function orbitalJumpScale(approach) {
  const distant=approach.distantScale;
  if(approach.phase==='arrival')return 1;
  if(approach.phase==='transit'){
    if(approach.interstice){
      const midpoint=.61+distant*.39;
      if(approach.progress<=.5)return distant+(midpoint-distant)*easeJump(approach.progress*2);
      return midpoint+(distant*.53-midpoint)*easeJump((approach.progress-.5)*2);
    }
    const approachProgress=Math.min(1,approach.progress/.89);
    return distant+(1-distant)*easeJump(approachProgress)**1.45;
  }
  if(approach.phase==='approach'&&approach.surveyed)return approach.startScale+(distant-approach.startScale)*easeJump(approach.progress);
  return distant;
}

function orbitalFrameCanvas(star,cachedScene) {
  const element=$('system-art');
  const paint=(ctx,width,height)=>{
    if(cachedScene?.signal)return signalSky(ctx,width,height,cachedScene.signal);
    orbitalBackdrop(ctx,width,height,star);
  };
  if(!cachedScene){
    const art=canvas(element);
    if(art)paint(art.ctx,art.width,art.height);
    return art;
  }
  if(!element?.clientWidth)return null;
  let frame=cachedScene.orbitalFrame;
  if(frame?.ctx.canvas!==element||frame.width!==element.clientWidth||frame.height!==element.clientHeight){
    frame=canvas(element);
    frame.background=document.createElement('canvas');
    frame.background.width=element.width;
    frame.background.height=element.height;
    const background=frame.background.getContext('2d');
    background.scale(element.width/frame.width,element.height/frame.height);
    paint(background,frame.width,frame.height);
    cachedScene.orbitalFrame=frame;
  }
  frame.ctx.drawImage(frame.background,0,0,frame.width,frame.height);
  return frame;
}

function systemArt(star, surveyed) {
  if(state.interstice&&!flight)return;
  cancelAnimationFrame(stellarFrame);
  stellarFrame = 0;
  stellarCanvasObserver?.disconnect();
  stellarCanvasObserver = null;
  const approach = flight?.system.id===star.id ? flight : null;
  const tuning=!surveyed&&puzzle?.mode==='scan'&&puzzle.system===star.id?puzzle:null;
  const frame=orbitalFrameCanvas(star,approach??tuning);
  if(!frame)return;
  const zooming=approach?.phase==='approach'||approach?.phase==='transit';
  const frameTime=stellarMotionPreference.matches?0:(performance.now()-stellarMotionEpoch)/1000;
  const art=zooming?{...frame,frameTime}:frame;
  const { ctx, width, height }=art;
  if(approach?.signal){
    const scale=approach.phase==='arrival'?1:approach.phase==='transit'?
      .025+.975*easeJump(approach.progress)**3:.025;
    paintSignalSite(ctx,width,height,approach.signal,frameTime,scale);
    return;
  }
  if((approach?.mirror||approach?.interstice)&&approach.phase==='arrival'){
    ctx.fillStyle='#020307';ctx.fillRect(0,0,width,height);
    return;
  }
  if(mirrorArrival?.id===star.id&&!approach){
    const effect=mirrorArrival;
    const clueAt=2450,fadeAt=clueAt+6400,fadeDuration=720;
    const canAnimate=!stellarMotionPreference.matches;
    const transitionTime=canAnimate?fadeDuration:0;
    if(effect.startedAt===null){
      effect.startedAt=performance.now();
      FlightAudio.play('mirror-whisper');
      CrewComms.encounter('mirror',undefined,fadeAt+2*transitionTime);
      setTimeout(()=>{
        if(mirrorArrival!==effect)return;
        effect.returnStartedAt=performance.now();
        if(!transitionTime)mirrorArrival=null;
        if(view==='chart'&&selected===effect.id)renderChart();
        if(transitionTime)setTimeout(()=>{
          if(mirrorArrival===effect)mirrorArrival=null;
        },transitionTime);
      },fadeAt+transitionTime);
    }
    const scene=ctx.canvas.parentElement;
    const returning=effect.returnStartedAt!=null;
    const elapsed=()=>performance.now()-effect.startedAt;
    let veil=scene.querySelector('.mirror-veil');
    if(canAnimate&&!veil){
      veil=document.createElement('div');
      veil.className='mirror-veil';
      veil.setAttribute('aria-hidden','true');
      scene.classList.add('mirror-transition');
      scene.append(veil);
      const fade=veil.animate(returning?[{opacity:1},{opacity:0}]:[{opacity:0},{opacity:1}],
        {duration:fadeDuration,delay:returning?0:fadeAt,easing:'ease-in-out',fill:'both'});
      fade.currentTime=returning?performance.now()-effect.returnStartedAt:elapsed();
      if(returning)fade.onfinish=()=>{
        veil.remove();
        scene.classList.remove('mirror-transition');
      };
    }
    if(!returning){
      scene.classList.add('mirror-arrival');
      let whisper=scene.querySelector('.mirror-contact');
      if(!whisper){
        whisper=document.createElement('p');
        whisper.className='mirror-contact';
        whisper.setAttribute('role','status');
        scene.append(whisper);
      }
      const pilot=$('pilot-account')?.textContent.trim();
      const addressed=pilot?'“Only you can hear me, '+pilot+'.”':'“Only you can hear me.”';
      const syncDialogue=()=>{
        if(!scene.isConnected||mirrorArrival!==effect)return;
        const text=elapsed()>=clueAt?FrontierOddities.mirrorClue:addressed;
        if(whisper.textContent!==text)whisper.textContent=text;
      };
      syncDialogue();
      const delay=clueAt-elapsed();
      if(delay>0)setTimeout(syncDialogue,Math.ceil(delay));
      ctx.fillStyle='#020307';ctx.fillRect(0,0,width,height);
      const draw=()=>FrontierOddities.mirror(ctx,width,height,canAnimate?elapsed()/1000:0,false,canAnimate);
      if(canAnimate)animateOrbitalLayer(art,draw);
      else draw();
      return;
    }
  }
  const collection=scoopScene(star.id);
  if(collection&&!orbitalPhoto){
    const gas=F.giantBody(collection.type);
    const method=F.fuelCollectionMethod(collection.type);
    const singularity=method==='Singularity tapping';
    const source=gas?star.planets.findIndex(p=>p.name===(collection.sourceId??collection.name)):-1;
    const spin=source>=0?bodyRotation(star,star.planets[source],'body-'+source):null;
    const scene=gas?prepareGasSkim(collection,spin,systemOrbitalAngle(star)):singularity?prepareSingularityPass(collection,star):
      prepareCoronaPass(collection,method==='Core siphoning');
    if(singularity&&!scene.hasJet)scene.lens=prepareHarvestLens(art);
    const latest={};
    const cues={near:'cloud-thunder',distant:'distant-cloud-thunder'};
    const draw=time=>{
      const now=harvestNow();
      const elapsed=Math.max(0,(now-collection.startedAt)/1000);
      const descent=scoopDescent?.jobStartedAt===collection.startedAt
        ? Math.max(0,(performance.now()-scoopDescent.localStart)/1000) : elapsed;
      const exitProgress=scoopExit?(performance.now()-scoopExit.startedAt)/1950:null;
      const still=stellarMotionPreference.matches;
      if(singularity){
        paintSingularityPass(art,scene,elapsed,exitProgress,still,descent);
        return;
      }
      if(!gas){
        paintCoronaPass(art,scene,elapsed,exitProgress,still,descent);
        if(scene.core&&!scoopExit)updateCoreTuning(now);
        return;
      }
      const weather=paintGasSkim(art,scene,elapsed,exitProgress,still,descent,time);
      if(!weather)return;
      for(const [kind,event] of Object.entries(weather)){
        if(!cues[kind]||!event||latest[kind]===event.id)continue;
        latest[kind]=event.id;
        FlightAudio.play(cues[kind],event.id%5);
      }
    };
    if(stellarMotionPreference.matches)draw();
    else animateOrbitalLayer(art,draw);
    return;
  }
  if(surveyed)star=withRareStellarDisk(star);
  const objects=surveyed?orbitalObjects(star):null;
  const photo=orbitalPhoto?.id===star.id;
  const focus=photo?orbitalPhoto.focus:orbitalFocus;
  if(focus?.id===star.id&&objects&&focus.contact&&!approach){
    ContactView.detail(art,focus,photo,animateOrbitalLayer,stellarMotionPreference.matches);
    if(stellarMotionPreference.matches)refreshContactTextures(ctx.canvas,star,[focus.contact]);
    return;
  }
  const focused=focus?.id===star.id&&objects
    ? [...objects.stars,...objects.bodies,...objects.rings].find(body=>body.key===focus.key):null;
  if(focused){
    paintFocusedOrbitalObject(art,star,focused);
    return;
  }
  // Unscanned records have no planet list until the preview is generated.
  const camera=surveyed&&!approach?orbitalCameraFor(star.id):{scale:1,x:0,y:0};
  const x=width/2+camera.x*width;
  const local = star.id===state.location;
  const classified=classifiedAt(star.id);
  const narrowView=industrialBridge()&&!photo;
  const centerY=narrowView?bridgeHorizon:F.binaryKinds[star.systemKind]&&!photo?.39:.44;
  const y=height*(centerY+camera.y);
  const size = approach
    ? orbitalJumpScale(approach)
    : surveyed||local||photo?1:jumpPreviewScale(F.navigationDistance(F.originFor(state),star),classified);
  if (!surveyed && !approach && !local && !classified) {
    ctx.strokeStyle = '#a6b7ed88';
    ctx.setLineDash([3, 6]);
    ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#a6b7ed';
    ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.fillText('?', x, y + 8);
    return;
  }
  if (!surveyed) {
    const preview=approach?.system??tuning?.previewSystem??worldStore.surveyed(state.seed,star);
    if(tuning)tuning.previewSystem=preview;
    star=withRareStellarDisk(preview);
  }
  const stations=objects?.bodies.filter(object=>object.site)??[];
  const comet=surveyed?FrontierComet(F,state.seed,star):null;
  const track=comet&&cometTrack(comet,star.id);
  // A zoom frame is already rebuilt each tick. Only steady views need cached layers.
  const orbitMotion=(surveyed||!!approach||star.id===state.location)&&!stellarMotionPreference.matches;
  const planeAngle=systemOrbitalAngle(star);
  const binary=BinaryOrbits.layout(star,planeAngle,false,WorldMotion.planetFlatten);
  const solitary=!!star.rogueKind&&star.planets.length===1;
  const dustDisk=star.diskRadiusAu&&!star.jetProtostar;
  const contacts=surveyed&&!approach&&local?systemScan(star).filter(row=>row.area==='space'):[];
  const movingOrbits=orbitMotion&&!zooming&&(!!binary||star.planets.length>0||stations.length>0||!!comet||!!dustDisk||contacts.length>0);
  const binaryHole=star.type==='Binary black hole';
  const eclipsing=star.systemKind==='eclipsing_binary',nursery=star.systemKind==='stellar_nursery';
  const movingPair=!!binary||binaryHole||eclipsing||star.systemKind==='double_neutron_star';
  const movingTargets=movingOrbits||(movingPair&&surveyed&&!approach&&!stellarMotionPreference.matches);
  const movesWithOrbit=key=>key==='comet'||(movingPair&&(key==='primary'||key?.startsWith('companion-')))||key?.startsWith('body-')||key?.startsWith('moon-')||key?.startsWith('station-');
  const hits=new Map();
  const mark=(key,x,y,r,transform=ctx.getTransform())=>{
    if(!surveyed||(hits.has(key)&&!(movingTargets&&movesWithOrbit(key))))return;
    const point=transform.transformPoint({x,y});
    hits.set(key,{x:point.x,y:point.y,r:Math.max(9*ctx.canvas.width/width,r*Math.hypot(transform.a,transform.b))});
  };
  const color = F.classes[star.type];
  const solarDiameters=(star.diameterKm??1391410)/1391410;
  const diskRadius=star.diskRadiusAu?156:0;
  const starRadius = binary?binary.radii[0]:diskRadius ? 10 : star.primaryRadiusSolar ? 38 : Math.max(12,Math.min(31,17*solarDiameters**.12));
  const orbitStart = Math.max(38,starRadius+12);
  const orbitStep = 20;
  const projectedHeight = Math.hypot(Math.sin(planeAngle), WorldMotion.planetFlatten*Math.cos(planeAngle));
  const outerOrbit = binary?.halfWidth || diskRadius || (star.planets.length ? orbitStart+(star.planets.length-1)*orbitStep+10 : 0);
  const companionOffset = nursery?Math.max(3.9*starRadius,outerOrbit*1.1):Math.max(26,outerOrbit*.46,starRadius+12);
  const companionRise = Math.max(30,outerOrbit*projectedHeight+26);
  const aphelion=comet?Math.max(outerOrbit*.96,starRadius*1.12*track.distanceRatio):0;
  // Reserve the projected height of both lobes, including their tilt.
  const reflecting=star.type==='Post-AGB star',bipolar=star.type==='Luminous blue variable';
  const outerWind=reflecting?13.5:bipolar?5.4:star.lightEcho?4.7:star.type==='Be star'?3.8:star.type==='Hypergiant'&&star.disk?3.15:1.9;
  const halfWidth=binary?Math.max(aphelion,binary.halfWidth):Math.max(aphelion,outerOrbit,starRadius*outerWind,nursery?companionOffset+starRadius*1.9:star.companions.length&&!eclipsing?companionOffset+12:0);
  const halfHeight=binary?Math.max(aphelion*(Math.abs(Math.sin(planeAngle))+.22),binary.halfHeight):
    Math.max(aphelion*(Math.abs(Math.sin(planeAngle))+.22),outerOrbit*projectedHeight,
    starRadius*(reflecting?8.7:bipolar?4.25:star.lightEcho?3.8:1.9),nursery?companionRise+starRadius*1.35:
    star.companions.length&&star.systemKind!=='close_binary'&&!eclipsing?companionRise+18:0);
  const framing = Math.min(5,width*.44/halfWidth,height*(narrowView?.244:binary&&!photo?.315:.37)/halfHeight);
  const visualSize=size*camera.scale;
  const orbitalScale = framing*visualSize;
  const compactMode=compactMotionType(star.type);
  const companionScale=compactMode?Math.min(framing,1.3)*visualSize:orbitalScale;
  const companionPlaneRadius=5;
  const companionRadius=companionPlaneRadius*companionScale;
  const planetClarity=approach?.phase==='transit'?.62+.38*easeJump(Math.max(0,(approach.progress-.68)/.32)):1;
  const supermassive=star.type==='Supermassive black hole';
  const compactFraming=(supermassive ? 1 : Math.min(1,framing/2.5))*(star.compactScale ?? 1);
  if (size===1 && compactMode==='disk'&&!binaryHole) {
    const lensRadius=Math.min(width*.43,height*(supermassive?.40:.32))*Math.max(.7,compactFraming)*visualSize;
    bendBlackHoleLight(ctx,x,y,lensRadius,star.type,state.seed+'/'+star.id);
  }
  const diskSpan=compactMotionSpan(star.type,compactMode,compactArtRadius(star.type,width,height),star.id);
  const pairLens=binaryHole&&size===1?prepareBinaryLens(art,x,y,diskSpan*compactFraming*visualSize,planeAngle):null;
  const horizonFraction=binaryHole?.155:blackHoleActive(star)?.22:.16;
  const horizonRadius=diskSpan*horizonFraction*compactFraming/framing;
  let closeBinaryFit;
  if(star.systemKind==='close_binary'){
    const gap=star.binarySeparationAu*149597870.7;
    const span=gap+(star.diameterKm+star.companions[0].diameterKm)*.75;
    const orbitFit=outerOrbit ? orbitStart*orbitalScale*.58/span : Infinity;
    closeBinaryFit=Math.min(width*.88/span*visualSize,height*.65/(star.diameterKm*1.5)*visualSize,orbitFit);
  }
  const eclipseSpan=eclipsing?(outerOrbit?orbitStart*.81:starRadius*1.72):0;
  const referenceRadius=eclipsing?eclipseSpan/StellarGroups.eclipse(star).span:closeBinaryFit ? Math.max(1.7,star.diameterKm*closeBinaryFit/2)/orbitalScale
    : compactMode==='disk' ? horizonRadius
    : star.systemKind==='double_neutron_star' ? 4.9/framing
    : compactMode ? (compactMode==='polar'?4.9:8.85)*compactFraming/framing : starRadius;
  // Neutron remnants are only tens of km across. Scale their planets by
  // Earth diameters instead, in unzoomed screen space like the stellar core.
  const neutronFamily=compactMode==='polar'||compactMode==='magnetar'||compactMode==='nova';
  const referenceDiameter=compactMode?Math.max(1391410,star.diameterKm??0):(star.diameterKm??1391410);
  const bodies = star.planets.map((planet, i) => {
    const path=binary?.paths[i];
    const orbit = solitary?0:path?path.orbit:diskRadius ? diskRadius*cradleOrbit(planet,star,i) : orbitStart + i * orbitStep;
    const normalRadius=F.giantBody(planet.type)?5:3.4;
    const hostRadius=path?.host===1?binary.radii[1]:referenceRadius;
    const hostDiameter=path?.host===1?star.companions[0].diameterKm:referenceDiameter;
    const ratio=(planet.diameterKm??12742)/hostDiameter;
    // Compress bodies larger than their primary where necessary to leave room for their orbit.
    const displayRatio=ratio<=1?Math.max(.1,ratio):1+Math.log10(ratio);
    const isFragment=planet.type==='Debris field'||planet.type==='Asteroid / Proto-belt';
    const radius=isFragment ? Math.min(20/framing,orbit*.25)
      : star.type==='Rogue system' ? normalRadius*(solitary?3:1)
      : neutronFamily ? Math.min(orbit*.22,Math.max(3.5,Math.min(14,8*Math.sqrt((planet.diameterKm??12742)/12742)))/framing)
      : binary?Math.min(hostRadius*displayRatio,orbit*.22,hostRadius*1.1)
      : Math.min(Math.max(referenceRadius,orbitStart*.65),referenceRadius*displayRatio);
    const surface=objects?.bodies.find(body=>body.key==='body-'+i);
    return {planet,surface,index:i,orbit,radius,path,...WorldMotion.track(planet,i),
      rotation:bodyLighting(star,planet,'body-'+i),px:0,py:0};
  });
  // Bind to stable body references before depth sorting changes the array order.
  const stationTracks=new Map(stations.map(({site,key},i)=>{
    const parent=bodies.find(body=>body.planet.name===site.orbit);
    const seed=star.id+'/station/'+(site.id??key);
    const period=(parent?60:150)*(1+F.random(seed+'/period')*.4);
    const phase=(i?2.45:.61)+F.random(star.id+'/station-view')*.17;
    const radius=parent?Math.max(14,(parent.radius+5)/.68):Math.max(32,starRadius*1.7);
    return [key,{parent,radius,phase,rate:orbitalSpeed*2*Math.PI/period}];
  }));
  let components;
  const positionBodies=time=>{
    components=binary?.at(time);
    for(const body of bodies){
      const angle=body.phase+time*body.rate;
      const origin=components?.[body.path?.host]??components?.center;
      body.ox=origin?.x??0;
      body.oy=origin?.y??0;
      body.depth=Math.sin(angle)*body.orbit*WorldMotion.planetFlatten;
      body.px=body.ox+Math.cos(angle)*body.orbit;
      body.py=body.oy+body.depth;
    }
    bodies.sort((a,b)=>a.depth-b.depth);
  };
  positionBodies(frameTime);
  const updateOrbitLabels=orbitalLabelTracker(art,hits,star,surveyed&&!photo&&!approach);
  const hasDyson=objects?.bodies.some(body=>body.key==='oddity-dyson')??false;
  const guideArcs=foreground=>{
    if(!showOrbitLines||photo||(!bodies.length&&!track))return null;
    const arcs=new Path2D();
    if(!binary&&!solitary)for(const {orbit} of bodies){
      arcs.moveTo(foreground?orbit:-orbit,0);
      arcs.ellipse(0,0,orbit,orbit*WorldMotion.planetFlatten,0,foreground?0:Math.PI,foreground?Math.PI:Math.PI*2);
    }
    if(track){
      let drawing=false;
      for(let i=0;i<=360;i++){
        const point=track(i*track.period/360);
        if((point.y>=0)!==foreground){drawing=false;continue;}
        if(drawing)arcs.lineTo(point.x*aphelion,point.y*aphelion);
        else arcs.moveTo(point.x*aphelion,point.y*aphelion);
        drawing=true;
      }
    }
    return arcs;
  };
  const farGuides=guideArcs(false),nearGuides=guideArcs(true);
  const traffic=contacts.length?ContactView.orbits(art,contacts,{id:star.id,plane:planeAngle,
    band:binary?.contacts,centralRadius:solitary?bodies[0].radius:0,
    framing,scale:orbitalScale,zoom:camera.scale,x,y,photo,lines:showOrbitLines,speed:orbitalSpeed}):null;
  if(traffic&&stellarMotionPreference.matches)refreshContactTextures(ctx.canvas,star,contacts);
  const civilians=surveyed&&local&&!approach?TrafficView.prepare(star,{bodies,stations,x,y,planeAngle,
    scale:orbitalScale,zoom:camera.scale,diskRadius,outerOrbit,photo,still:stellarMotionPreference.matches,
    markShip(ship,px,py,radius){
      const key='traffic-'+ship.id;
      mark(key,px,py,radius);
      hits.get(key).ship=ship;
    }}):null;
  const paintOrbitalLayer = (foreground,time=0,guidesOnly=false) => {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(planeAngle);
    ctx.scale(orbitalScale,orbitalScale);
    ctx.globalAlpha*=planetClarity;
    // Cache the far half with the sky. The near half passes over the star
    // but underneath the planets on this side of the orbital plane.
    const arcs=foreground?nearGuides:farGuides;
    if(arcs&&(foreground||!movingOrbits||guidesOnly||pairLens||dustDisk)){
      const width=Math.min(1,1/orbitalScale);
      const guide='#8297c746';
      ctx.strokeStyle=guide;
      // Preserve the faint guides in space, increase contrast only on the luminous surface.
      if(foreground&&!compactMode&&star.type!=='Rogue system'){
        const edge=closeBinaryFit?referenceRadius*2:starRadius;
        const acrossStar=(inner,outer)=>{
          const g=ctx.createRadialGradient(0,0,edge*.90,0,0,edge*1.12);
          g.addColorStop(0,inner);g.addColorStop(1,outer);
          return g;
        };
        ctx.strokeStyle=acrossStar('#070d2133','#070d2100');
        ctx.lineWidth=width*2.35;ctx.stroke(arcs);
        ctx.strokeStyle=acrossStar('#e1edf967',guide);
      }
      ctx.lineWidth=width;ctx.stroke(arcs);
    }
    // Both halves of a binary's contact path must follow the live host.
    if(traffic&&(binary?!guidesOnly:foreground||!movingOrbits||guidesOnly||pairLens||dustDisk))traffic.guides(foreground,components);
    if(guidesOnly){ctx.restore();return;}
    if(binary&&showOrbitLines&&!photo){
      // These paths move with their parent and cannot be cached with the sky.
      ctx.beginPath();
      if(!foreground)binary.guides(ctx,components);
      for(const {orbit,ox,oy} of bodies){
        ctx.moveTo(ox+(foreground?orbit:-orbit),oy);
        ctx.ellipse(ox,oy,orbit,orbit*WorldMotion.planetFlatten,0,foreground?0:Math.PI,foreground?Math.PI:Math.PI*2);
      }
      ctx.strokeStyle='#94abd953';
      ctx.lineWidth=Math.min(1,1/orbitalScale);
      ctx.stroke();
    }
    traffic?.draw(foreground,time??0,components);
    // Read the live scan even if tuning began after the first frame.
    const scan=!surveyed&&puzzle?.mode==='scan'&&puzzle.system===star.id?puzzle:null;
    const bodyReveal=surveyed?1:scan?.bodyReveal??0;
    const bodyReveals=scan?.bodyReveals;
    for (const {planet,surface,rotation,index,px,py,depth,radius} of bodies) {
      if ((depth>=0)!==foreground) continue;
      const reveal=Math.max(bodyReveal,bodyReveals?.[index]??0);
      // Crossfade a softly lit silhouette without filtering every draw on the system canvas.
      if(reveal<1){
        ctx.save();
        const fragments=planet.type==='Debris field'||planet.type==='Asteroid / Proto-belt';
        if(!fragments){
          const alpha=ctx.globalAlpha;
          ctx.globalAlpha*=1-reveal;
          disc(ctx,px,py,radius,'#101623');
          ctx.beginPath();ctx.arc(px,py,radius,0,Math.PI*2);
          ctx.lineWidth=Math.min(radius*.35,1/orbitalScale);
          ctx.strokeStyle='#9fb7dba6';ctx.stroke();
          ctx.globalAlpha=alpha;
        }
        ctx.globalAlpha*=fragments ? .45+.55*reveal : reveal;
      }
      if(ctx.globalAlpha>0){
        const pose=rotation&&WorldMotion.frame(rotation,time);
        const drawn=paintBody(ctx,px,py,radius,planet.type,planet.name,planet.rings,false,time,pose);
        if(typeof paintColonyOrbitalOverlay==='function')paintColonyOrbitalOverlay(ctx,star.id,planet.name,px,py,radius);
        if(surface?.settlements)paintSettlements(ctx,surface,px,py,radius,drawn);
      }
      if(reveal<1)ctx.restore();
      mark('body-'+index,px,py,radius);
      const moons=planet.moons??[];
      moons.forEach((moon,i)=>{
        const angle=moonPhase(planet,moon,i,time);
        const separation=radius+4+Math.floor(i/6)*3;
        const mx=px+Math.cos(angle)*separation,my=py+Math.sin(angle)*separation;
        disc(ctx,mx,my,Math.min(radius*.25,.58,Math.max(.27,radius*.095)),moon.type==='Ice moon'?'#a7c3db8c':moon.type==='Rocky moon'?'#af9e9180':moonColors[moon.type]+'90');
        mark('moon-'+index+'-'+i,mx,my,1);
      });
    }
    ctx.restore();
    if(track){
      const orbit=track(time??0);
      if((orbit.y>=0)===foreground){
        const px=orbit.x*aphelion,py=orbit.y*aphelion;
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate(planeAngle);
        ctx.scale(orbitalScale,orbitalScale);
        const nucleus=(.85+.65*Math.sqrt(comet.diameterKm/28))/framing;
        paintOrbitalComet(ctx,px,py,nucleus,star.id,Math.atan2(py,px),orbit.activity,time??0);
        mark('comet',px,py,6/framing);
        ctx.restore();
      }
    }
    if(foreground&&objects){
      for(const object of objects.bodies){
        if(!object.note)continue;
        if(object.key==='oddity-dyson'){
          const radius=Math.max(starRadius*1.78*orbitalScale,horizonRadius*orbitalScale*2);
          FrontierOddities.shell(ctx,x,y,radius,time??0,star.type==='Black hole');
          mark(object.key,x+radius*.80,y-radius*.58,8);
          continue;
        }
        ctx.save();
        ctx.translate(x,y);ctx.rotate(planeAngle);ctx.scale(orbitalScale,orbitalScale);
        if(object.site){
          const track=stationTracks.get(object.key);
          const {parent,radius}=track;
          const phase=track.phase+(orbitMotion?time:0)*track.rate;
          const host=components?.[0];
          const sx=(parent?.px??host?.x??0)+Math.cos(phase)*radius;
          const sy=(parent?.py??host?.y??0)+Math.sin(phase)*radius*.68;
          object.flightX=sx;object.flightY=sy;
          FrontierOddities.station(ctx,sx,sy,StellarPlasma.enabled&&!StellarPlasma.failed?2.1:1.6,object.site.subtype,time);
          mark(object.key,sx,sy,4);
        }else{
          const sx=-Math.max(33,outerOrbit*.61),sy=-Math.max(24,starRadius*.97);
          FrontierOddities.fracture(ctx,sx,sy,8,object.key,0);
          mark(object.key,sx,sy,8);
        }
        ctx.restore();
      }
    }
    if(foreground&&civilians){
      // Ships may leave the approach or be destroyed between frames.
      for(const [key,hit] of hits)if(hit.ship)hits.delete(key);
      civilians(ctx);
    }
    if(foreground&&!photo&&!approach){
      updateOrbitLabels(time??0);
    }
  };
  function markBand(inner,outer,angle,flat){
    if(!surveyed)return;
    const cos=Math.cos(angle),sin=Math.sin(angle),mid=(inner+outer)/2;
    mark('disk',x+mid*cos,y+mid*sin,10);
    const scale=ctx.canvas.width/width;
    hits.get('disk').band={x:x*scale,y:y*scale,inner:inner*scale,outer:outer*scale,cos,sin,flat};
  }
  const paintDust=time=>star.disk==='asteroid-belt'?paintCircumstellarBelt(ctx,x,y,diskRadius*orbitalScale,planeAngle,star.id,time)
    :paintProtoplanetaryDisk(ctx,x,y,diskRadius*orbitalScale,planeAngle,star.id,starRadius*orbitalScale,false,time,star.type==='Protostar');
  if(diskRadius){
    if(dustDisk&&!movingOrbits)paintDust(frameTime);
    const radius=diskRadius*orbitalScale,stellar=starRadius*orbitalScale;
    const belt=star.disk==='asteroid-belt';
    const inner=belt?.75*radius:(star.jetProtostar?stellar*.4+radius*.009:stellar+radius*.012)/.31;
    markBand(inner,radius,planeAngle,belt?.23:.31);
  }
  // Composite moving lensing before orbit guides and bodies on both sides.
  if(!pairLens&&!(dustDisk&&movingOrbits))paintOrbitalLayer(false,frameTime,movingOrbits);
  const paintOrbitBackground=time=>{
    pairLens?.(time);
    if(!movingOrbits&&!pairLens)return;
    if(dustDisk&&movingOrbits)paintDust(time);
    positionBodies(time??0);
    paintOrbitalLayer(false,time);
  };
  if(binary){
    const members=StellarGroups.drawBinary(star,binary.radii.map(radius=>radius*orbitalScale),mark);
    const draw=time=>{
      paintOrbitBackground(time);
      members(ctx,time,binary.screen(components,x,y,orbitalScale));
      paintOrbitalLayer(true,time);
    };
    if(stellarMotionPreference.matches)draw(0);
    else animateOrbitalLayer(art,draw);
    return;
  }
  if(eclipsing||nursery){
    const members=eclipsing?StellarGroups.pair(star,x,y,eclipseSpan*orbitalScale,planeAngle,mark):
      StellarGroups.nursery(star,x,y,starRadius*orbitalScale,companionOffset*orbitalScale,companionRise*orbitalScale,mark);
    const draw=time=>{
      paintOrbitBackground(time);
      members(ctx,time);
      paintOrbitalLayer(true,time);
    };
    if(stellarMotionPreference.matches)draw(0);
    else animateOrbitalLayer(art,draw);
    return;
  }
  if(closeBinaryFit){
    const layer=movingOrbits?orbitalLayer(ctx):null;
    const target=layer?.getContext('2d')??ctx;
    const activity=paintOrbitalContact(target,star,x,y,planeAngle,closeBinaryFit,(key,x,y,r)=>mark(key,x,y,r,target.getTransform()),ctx);
    const draw=time=>{
      paintOrbitBackground(time);
      if(layer)ctx.drawImage(layer,0,0,width,height);
      activity(time);
      paintOrbitalLayer(true,time);
    };
    if(stellarMotionPreference.matches)draw(null);
    else animateOrbitalLayer(art,draw);
    return;
  }
  if(star.systemKind==='double_neutron_star'){
    const scale=27*visualSize;
    const beamSpan=Math.min(105,Math.min(width,height)*.21)*visualSize;
    const draw=time=>{
      paintOrbitBackground(time);
      paintNeutronPair(ctx,star,x,y,scale,time,beamSpan,mark);
      paintOrbitalLayer(true,time);
    };
    if(stellarMotionPreference.matches)draw(0);
    else animateOrbitalLayer(art,draw);
    return;
  }

  const showCoreCompanion=star.id==='0:0:520:0'&&star.companions.length>0;
  if(showCoreCompanion){
    const span=diskSpan*compactFraming*visualSize;
    const phase=F.random(star.id+'/compact-motion')*Math.PI*2;
    const animated=!stellarMotionPreference.matches;
    const position=()=>coreInfallPosition(span,animated?(performance.now()-stellarMotionEpoch)/1000:0,phase);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(planeAngle);
    mark('companion-0',position().x,position().y,span*.017);
    // The neutron star orbits, so its click target follows it.
    const hit=hits.get('companion-0'),transform=ctx.getTransform();
    if(hit)Object.defineProperties(hit,{
      x:{get:()=>transform.transformPoint(position()).x},
      y:{get:()=>transform.transformPoint(position()).y},
    });
    ctx.restore();
  }
  const companionCoronas=[],companionShedders=[],plasmaLayers=[];
  const queuePlasma=draw=>plasmaLayers.push(draw);
  let stellarLayer;
  const staticLayer=()=>movingOrbits?(stellarLayer??=orbitalLayer(ctx)).getContext('2d'):ctx;
  const paintCompanions=()=>star.companions.forEach((companion, index) => {
    if(showCoreCompanion)return;
    const side = index ? -1 : 1;
    const cx = x + side * companionOffset * orbitalScale, cy = y - companionRise * orbitalScale;
    const companionId=star.id+'/companion/'+index;
    const companionColor=F.classes[companion.type];
    mark('companion-'+index,cx,cy,companionRadius);
    if(compactMotionType(companion.type)){
      if(StellarPlasma.enabled&&!StellarPlasma.failed){
        queuePlasma(time=>{
          const scale=companionRadius/5;
          art.ctx.save();
          art.ctx.translate(cx,cy);art.ctx.scale(scale,scale);
          paintCompactMotion(art.ctx,0,0,companion.type,companionId,time??0,17.5,true,planeAngle,undefined,false,companion.polarVariant);
          art.ctx.restore();
        });
      }else paintCompactMotion(staticLayer(),cx,cy,companion.type,companionId,0,companionRadius*3.5,true,planeAngle);
      return;
    }
    const plasma=StellarPlasma.prepare(companionRadius,companion.type,companionId,sheddingGiant(companion.type,companionId));
    if(plasma){
      const flares=solarFlares(state.seed,{...companion,id:companionId});
      queuePlasma(time=>{
        SpaceWorlds.shells(art.ctx,cx,cy,companionRadius,companionId,time??0,companion.type);
        if(companion.type==='Wolf–Rayet')paintWolfRayetLayers(art.ctx,cx,cy,companionRadius,stellarSurface(companionId,companion.type),time);
        if(flares.length)paintSolarFlares(art.ctx,cx,cy,companionRadius,flares,time,companionColor);
        plasma(art.ctx,cx,cy,time);
      });
      return;
    }
    const ctx=staticLayer();
    const surface=companionRadius>=8?stellarSurface(companionId,companion.type):null;
    glow(ctx, cx, cy, 18*companionScale, F.classes[companion.type] + '99');
    paintStellarCorona(ctx,cx,cy,companionRadius,companion.type);
    if(surface){
      paintStellarStreamers(ctx,cx,cy,companionRadius,companionColor,surface);
      companionCoronas.push([cx,cy,companionRadius,companionColor,surface]);
    }
    if(companion.type==='Brown dwarf'||companion.type==='Be star')paintBody(ctx,cx,cy,companionRadius,companion.type,companionId);
    else disc(ctx,cx,cy,companionRadius,companionColor);
    if(surface)paintStellarSurface(ctx,cx,cy,companionRadius,surface);
    paintStellarDetail(ctx,cx,cy,companionRadius,companion.type,companionId);
    if(sheddingGiant(companion.type,companionId))companionShedders.push([cx,cy,companionRadius,companion.type,companionId]);
  });
  paintCompanions();
  const paintBackground=time=>{
    paintOrbitBackground(time);
    if(stellarLayer)ctx.drawImage(stellarLayer,0,0,width,height);
    for(const draw of plasmaLayers)draw(time);
  };
  const paintForeground=time=>{
    if(binaryHole){
      const orbit=binaryHoleOrbit(time);
      const span=diskSpan*compactFraming*visualSize;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(planeAngle);
      mark('primary',-span*orbit.x,-span*orbit.y,span*.155);
      mark('companion-0',span*orbit.x,span*orbit.y,span*.117);
      ctx.restore();
    }
    for(const shedder of companionShedders)paintSheddingGiant(ctx,...shedder,time);
    for(const corona of companionCoronas)paintStellarBursts(ctx,...corona,time);
    paintOrbitalLayer(true,time);
  };
  if (compactMode) {
    if(!binaryHole)mark('primary',x,y,compactMode==='disk'?horizonRadius*orbitalScale:compactMode==='nova'?diskSpan*.55*compactFraming*visualSize:12*visualSize);
    startCompactMotion({...art,star,center:{x,y},binaryPlane:binaryHole?planeAngle:undefined},star.type,star.id,blackHoleActive(star),size,paintForeground,compactFraming*visualSize/size,showCoreCompanion,hasDyson||movingOrbits||plasmaLayers.length,paintBackground);
    return;
  }
  if(star.type==='Thorne–Żytkow object'){
    const radius=starRadius*orbitalScale;
    mark('primary',x,y,radius);
    const surface=radius>=8?stellarSurface(star.id,star.type):null;
    const draw=time=>{
      paintBackground(time);
      paintThorneZytkow(ctx,x,y,radius,F.classes[star.type],time,surface);
      paintForeground(time);
    };
    if(stellarMotionPreference.matches)draw(0);
    else animateOrbitalLayer(art,draw);
    return;
  }
  if (star.type !== 'Rogue system') {
    const radius = starRadius*orbitalScale;
    mark('primary',x,y,radius);
    if(star.disk&&!diskRadius){
      const bands=ringBandLayout(star.disk,star.id,star.type);
      markBand(radius*(bands[0].radius-bands[0].width/2),radius*(bands.at(-1).radius+bands.at(-1).width/2),-.32,.27);
    }
    const shedding=sheddingGiant(star.type,star.id);
    const plasma=StellarPlasma.prepare(radius,star.type,star.id,shedding);
    const surface=!plasma&&radius>=8?stellarSurface(star.id,star.type):null;
    const paintPrimary=ctx=>{
      paintStellarCorona(ctx,x,y,radius,star.type);
      if(surface)paintStellarStreamers(ctx,x,y,radius,color,surface);
      if ((star.disk&&!diskRadius)||star.type==='Brown dwarf'||star.type==='Be star') paintBody(ctx,x,y,radius,star.type,star.id,star.disk);
      else {
        glow(ctx,x,y,radius*3.4,color+'91');
        const core = ctx.createRadialGradient(x-5*orbitalScale,y-6*orbitalScale,orbitalScale,x,y,radius);
        core.addColorStop(0,'#fff4e5');
        core.addColorStop(1,color);
        disc(ctx,x,y,radius,core);
      }
      if(surface)paintStellarSurface(ctx,x,y,radius,surface);
      paintStellarDetail(ctx,x,y,radius,star.type,star.id,Boolean(star.disk));
    };
    if(plasma||stellarWeatherActive(star)){
      const wreck=surveyed&&unseenEcho(star);
      const still=!plasma&&orbitalLayer(ctx);
      if(still)paintPrimary(still.getContext('2d'));
      const ring=plasma&&star.disk&&!diskRadius;
      if(ring)paintRings(staticLayer(),x,y,radius,star.disk,false,star.id,star.type);
      queuePlasma(time=>{
        StellarWeather.behind(ctx,x,y,radius,star,time??0);
        if(!diskRadius)SpaceWorlds.shells(ctx,x,y,radius,star.id,time??0,star.type);
        if(star.type==='Wolf–Rayet')paintWolfRayetLayers(ctx,x,y,radius,stellarSurface(star.id,star.type),time);
        if(plasma)plasma(ctx,x,y,time);
        else ctx.drawImage(still,0,0,width,height);
        StellarWeather.front(ctx,x,y,radius,star,time??0,!!wreck);
        if(ring)paintRings(ctx,x,y,radius,star.disk,true,star.id,star.type,undefined,time);
      });
    }else paintPrimary(staticLayer());
    const paintProtostarForeground=time=>{
      if(!star.jetProtostar)return;
      paintProtostarJets(ctx,x,y,radius,planeAngle,time??0,diskRadius?1:0);
      if(diskRadius){
        paintProtoplanetaryDisk(ctx,x,y,diskRadius*orbitalScale,planeAngle,star.id,radius,true,time,star.type==='Protostar');
        // Far-side planets orbit inside the disk, not under it: repaint them over the
        // dust, still hidden where the star stands in front of them.
        ctx.save();
        ctx.beginPath();
        ctx.rect(-1e5,-1e5,2e5,2e5);
        ctx.arc(x,y,radius,0,Math.PI*2);
        ctx.clip('evenodd');
        paintOrbitalLayer(false,time??0);
        ctx.restore();
        paintProtostarJets(ctx,x,y,radius,planeAngle,time??0,-1);
      }
    };
    const flares = diskRadius&&!plasma?[]:solarFlares(state.seed,star);
    if (plasmaLayers.length||movingOrbits||hasDyson||star.jetProtostar||flares.length||(surface&&!diskRadius)||companionCoronas.length||shedding||companionShedders.length) {
      const draw = time => {
        paintBackground(time);
        paintProtostarForeground(time);
        if(!plasma&&shedding)paintSheddingGiant(ctx,x,y,radius,star.type,star.id,time);
        if(flares.length)paintSolarFlares(ctx,x,y,radius,flares,time,color);
        if(surface&&!diskRadius)paintStellarBursts(ctx,x,y,radius,color,surface,time);
        paintForeground(time);
      };
      if (stellarMotionPreference.matches) draw(null);
      else animateOrbitalLayer(art,draw);
      return;
    }
  }
  if(plasmaLayers.length&&stellarMotionPreference.matches){paintBackground(0);paintForeground(0);}
  else if(movingOrbits||plasmaLayers.length)animateOrbitalLayer(art,time=>{paintBackground(time);paintForeground(time);});
  else paintOrbitalLayer(true,frameTime);
}

function repaintSystem(){
  if (view !== 'chart') return;
  if(state.interstice&&!flight){paintIntersticeArt();return;}
  const record=F.recordAt(state.seed,selected)||F.originFor(state);
  const surveyed=surveyedAt(record.id);
  systemArt(surveyed ? worldStore.surveyed(state.seed,record) : record,surveyed);
}
stellarMotionPreference.addEventListener('change',repaintSystem);

const spectrumLabels = { scan: 'Spectrum tuning', faint: 'Faint-signal tuning' };
const puzzleLabels = { approach: 'Flight recovery', triangulate: 'Probe triangulation', echo: 'Echo tracking', reconstruct: 'Signal reconstruction' };
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const spectrumMode = mode => mode === 'scan' ? 'survey' : 'faint';

function spectrumPassCount(star,mode) {
  // Tuning difficulty (1-4): busier systems drift faster and fill slower. Steady hands (Exploration 5) lowers it by one.
  const steady=globalThis.FrontierCareer?.has(state,'steady-hands')?1:0;
  if(mode!=='scan')return Math.max(1,2-steady);
  const system=worldStore.surveyed(state.seed,star);
  const bodies=system.planets.length+system.companions.length;
  return Math.max(1,(bodies>=12?4:bodies>=6?3:2)-steady);
}

const sweeperBandMeta = {
  signals: { label: 'Signals', short: 'SIG', range: [4, 24], color: '#ff9e64' },
  rocky:   { label: 'Rocky',   short: 'RCK', range: [28, 54], color: '#6ae8d8' },
  giants:  { label: 'Giants',  short: 'GNT', range: [58, 80], color: '#b59bff' },
  stellar: { label: 'Stellar', short: 'STL', range: [84, 96], color: '#ffd978' },
};

function classifySweeperBody(planet) {
  return F.giantBody(planet.type) ? 'giants' : 'rocky';
}

function sweeperSignatures(star, mode, difficulty) {
  const roll = tag => F.random(state.seed + '/' + star.id + '/sweeper/' + mode + '/' + tag);
  const clusters = [];
  if (mode === 'faint') {
    const a = 15 + roll('faint-a') * 24;
    const b = 56 + roll('faint-b') * 28;
    clusters.push(
      { id: 'faint-0', band: 'signals', label: 'Carrier', center: a, baseCenter: a, width: 5.5, driftAmp: 2.2, driftRate: .42, driftPhase: roll('fp0') * Math.PI * 2, height: .78, bodyIndices: [] },
      { id: 'faint-1', band: 'giants',  label: 'Harmonic', center: b, baseCenter: b, width: 5.2, driftAmp: 2.6, driftRate: .54, driftPhase: roll('fp1') * Math.PI * 2, height: .86, bodyIndices: [] },
    );
  } else {
    const system = worldStore.surveyed(state.seed, star);
    const rockyIndices = [];
    const giantIndices = [];
    (system.planets ?? []).forEach((planet, idx) => {
      if (classifySweeperBody(planet) === 'giants') giantIndices.push(idx);
      else rockyIndices.push(idx);
    });
    const hasSignals = F.systemSignals(state.seed,system).some(s=>!s.viaEcho||state.echoTraces?.includes(s.id));
    const desired = Math.max(2, Math.min(4, difficulty + 1));
    const placeIn = (bandKey, tag) => {
      const [lo, hi] = sweeperBandMeta[bandKey].range;
      return lo + 3 + roll(tag) * Math.max(2, (hi - lo) - 6);
    };
    const driftScale = difficulty >= 4 ? 2.4 : difficulty === 3 ? 1.5 : .6;

    if (hasSignals) {
      const c = placeIn('signals', 'sig');
      clusters.push({ id: 'signals', band: 'signals', label: 'Signals', center: c, baseCenter: c, width: 5.4, driftAmp: driftScale, driftRate: .46, driftPhase: roll('dp-sig') * Math.PI * 2, height: .76 + roll('hs') * .16, bodyIndices: [] });
    }
    if (rockyIndices.length) {
      const c = placeIn('rocky', 'rck');
      clusters.push({ id: 'rocky', band: 'rocky', label: rockyIndices.length === 1 ? '1 Rocky' : rockyIndices.length + ' Rocky', center: c, baseCenter: c, width: 5.8, driftAmp: driftScale * .9, driftRate: .38, driftPhase: roll('dp-rck') * Math.PI * 2, height: .82 + roll('hr') * .14, bodyIndices: rockyIndices });
    }
    if (giantIndices.length) {
      const c = placeIn('giants', 'gnt');
      clusters.push({ id: 'giants', band: 'giants', label: giantIndices.length === 1 ? '1 Giant' : giantIndices.length + ' Giants', center: c, baseCenter: c, width: 5.6, driftAmp: driftScale * 1.05, driftRate: .51, driftPhase: roll('dp-gnt') * Math.PI * 2, height: .84 + roll('hg') * .12, bodyIndices: giantIndices });
    }
    const sc = placeIn('stellar', 'stl');
    clusters.push({ id: 'stellar', band: 'stellar', label: 'Stellar', center: sc, baseCenter: sc, width: 5.2, driftAmp: driftScale * .7, driftRate: .33, driftPhase: roll('dp-stl') * Math.PI * 2, height: .92, bodyIndices: [] });

    // Trim only if system has more clusters than desired while always keeping planet-bearing clusters
    while (clusters.length > desired) {
      const drop = clusters.findIndex(item => item.band === 'signals');
      if (drop >= 0) clusters.splice(drop, 1);
      else break;
    }
    // Guarantee at least 2 clusters for bare stars
    if (clusters.length < 2) {
      const c = placeIn('rocky', 'corona');
      clusters.unshift({ id: 'corona', band: 'rocky', label: 'Corona', center: c, baseCenter: c, width: 5.6, driftAmp: driftScale, driftRate: .44, driftPhase: roll('dp-cor') * Math.PI * 2, height: .78, bodyIndices: [] });
    }
  }
  const noisePeaks = Array.from({ length: 7 }, (_, i) => ({
    center: 6 + roll('n-pos-' + i) * 88,
    height: .12 + roll('n-h-' + i) * .22,
    width: 2.2 + roll('n-w-' + i) * 3.4,
    phase: roll('n-p-' + i) * Math.PI * 2,
  }));
  const startPos = Math.round((8 + roll('start-pos') * 14) * 2) / 2;
  const totalBodies = mode === 'scan' ? (worldStore.surveyed(state.seed, star).planets?.length ?? 0) : 0;
  return { clusters, noisePeaks, startPos, totalBodies };
}

function spectrumPanel(star, mode) {
  const difficulty = spectrumPassCount(star, mode);
  const sig = sweeperSignatures(star, mode, difficulty);
  const attempt = puzzle?.mode === mode && puzzle.system === star.id ? puzzle : null;
  const pos = attempt?.position ?? sig.startPos;
  const resolvedSet = new Set(attempt?.resolvedIds ?? []);
  const resolvedCount = resolvedSet.size;
  const total = sig.clusters.length;
  const progress = Math.round(((attempt?.progress ?? (resolvedCount / Math.max(1, total))) * 100));
  const debugSkip = F.debugMode(state)
    ? '<button type="button" id="spectrum-debug-skip" class="spectrum-debug-skip" title="Skip spectrum tuning (Debug mode)">Skip scan</button>'
    : '';
  const clusterSummary = sig.clusters.map(c => {
    const done = resolvedSet.has(c.id);
    return '<span class="sweeper-item' + (done ? ' is-resolved' : '') + '" data-cluster-id="' + c.id + '">' +
      (done ? '✓ ' : '◌ ') + c.label + '</span>';
  }).join('<span class="sweeper-sep" aria-hidden="true"> · </span>');
  return '<div class="scan-console spectrum-drag spectrum-track spectrum-sweeper" data-scan-mode="' + mode + '">' +
    '<div class="scan-head">' +
      '<h3>' + spectrumLabels[mode] + interferenceLabel() + '</h3>' +
      '<strong id="coherence">' + resolvedCount + '/' + total + ' bands · ' + progress + '%</strong>' +
      debugSkip +
      (mode==='faint'?'<button type="button" class="spectrum-debug-skip" data-action="puzzle-close" aria-label="Close faint-signal tuning">×</button>':'')+
    '</div>' +
    '<div class="sweeper-stage">' +
      '<canvas class="spectrum-scope" id="spectrum-scope" role="img" aria-label="Multi-band spectrum analyzer. Drag across the spectrum or use the slider to lock onto each emission peak."></canvas>' +
    '</div>' +
    '<div class="sweeper-controls">' +
      '<input type="range" id="spectrum-drag" class="spectrum-slider" min="0" max="100" step="0.25" value="' + pos + '" aria-label="Spectrum sweep frequency" aria-valuetext="' + resolvedCount + ' of ' + total + ' bands resolved">' +
      '<div class="sweeper-readout-row">' +
        '<div id="sweeper-clusters" class="sweeper-clusters">' + clusterSummary + '</div>' +
        '<output id="sweeper-freq-out" class="sweeper-freq-out">' + (110 + pos * 2.4).toFixed(1) + ' MHz</output>' +
      '</div>' +
    '</div>' +
    '<div class="spectrum-progress" aria-hidden="true"><i style="width:' + progress + '%"></i></div>' +
    '<p id="puzzle-status" class="scan-status" role="status"></p></div>';
}

function wireSpectrum(star) {
  const slider = $('spectrum-drag');
  const canvas = $('spectrum-scope');
  if (!slider || !canvas || slider.dataset.wired) return;
  slider.dataset.wired = '1';
  const panel = slider.closest('[data-scan-mode]');
  const mode = panel.dataset.scanMode;
  const difficulty = spectrumPassCount(star, mode);
  const scan = F.spectrum(state, star.id, spectrumMode(mode));
  const sig = sweeperSignatures(star, mode, difficulty);
  const skipButton = $('spectrum-debug-skip');
  const freqOut = $('sweeper-freq-out');
  const clustersEl = $('sweeper-clusters');
  const coherenceEl = $('coherence');
  const bar = panel.querySelector('.spectrum-progress i');
  const context = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Steady hands and survey arrays widen the passband window and speed cluster lock.
  const response=F.modules.condition(state,'scanner').factor;
  const passbandHalf = (3.2 + scan.width * .32)*Math.sqrt(response);
  const lockSeconds = (.68 + (difficulty - 1) * .12)/response;
  const drainSeconds = 1.9;

  let last = null, sound = 0, engaged = false, dragging = false, hoverU = null;

  const ensure = () => {
    if (puzzle?.mode !== mode || puzzle.system !== star.id) {
      CrewComms.say(state,mode);
      puzzle = {
        mode,
        system: star.id,
        position: Number(slider.value),
        resolvedIds: [],
        holds: {},
        progress: 0,
        bodyReveals: sig.totalBodies ? new Array(sig.totalBodies).fill(0) : null,
      };
    }
    puzzle.system = star.id;
    puzzle.position ??= Number(slider.value);
    puzzle.resolvedIds ??= [];
    puzzle.holds ??= {};
    puzzle.progress ??= 0;
    if (sig.totalBodies && !puzzle.bodyReveals) puzzle.bodyReveals = new Array(sig.totalBodies).fill(0);
    engaged = true;
    return puzzle;
  };

  const syncClusterUI = (attempt, activeClusterId) => {
    const resolvedSet = new Set(attempt?.resolvedIds ?? []);
    if (clustersEl) {
      for (const node of clustersEl.querySelectorAll('[data-cluster-id]')) {
        const cid = node.dataset.clusterId;
        const cluster = sig.clusters.find(c => c.id === cid);
        if (!cluster) continue;
        const done = resolvedSet.has(cid);
        const locking = !done && cid === activeClusterId;
        node.classList.toggle('is-resolved', done);
        node.classList.toggle('is-locking', locking);
        const prefix = done ? '✓ ' : locking ? '◉ ' : '◌ ';
        const nextText = prefix + cluster.label;
        if (node.textContent !== nextText) node.textContent = nextText;
      }
    }
    const resolvedCount = resolvedSet.size;
    const total = sig.clusters.length;
    const partial = attempt ? sig.clusters.reduce((sum, c) => sum + (resolvedSet.has(c.id) ? 1 : (attempt.holds?.[c.id] ?? 0)), 0) / Math.max(1, total) : 0;
    const pct = Math.min(100, Math.round(partial * 100));
    if (attempt) attempt.progress = partial;
    if (coherenceEl) {
      const tag = attempt?.locked || resolvedCount >= total
        ? 'Survey locked'
        : activeClusterId
          ? 'Locking · ' + resolvedCount + '/' + total
          : resolvedCount + '/' + total + ' bands · ' + pct + '%';
      coherenceEl.textContent = tag;
    }
    slider.setAttribute('aria-valuetext', resolvedCount + ' of ' + total + ' bands locked, ' + pct + '%');
    bar.style.width = pct + '%';
    panel.dataset.resonant = activeClusterId ? '1' : '0';
  };

  const revealClusterBodies = (attempt, full = false) => {
    if (mode !== 'scan' || !slider.isConnected || puzzle !== attempt || view !== 'chart' || surveyedAt(star.id)) return;
    if (!attempt.bodyReveals) attempt.bodyReveals = new Array(sig.totalBodies).fill(0);
    const resolvedSet = new Set(attempt.resolvedIds ?? []);
    let changed = false;
    if (full) {
      for (let i = 0; i < attempt.bodyReveals.length; i++) {
        if (attempt.bodyReveals[i] !== 1) { attempt.bodyReveals[i] = 1; changed = true; }
      }
      attempt.bodyReveal = 1;
    } else {
      for (const c of sig.clusters) {
        const level = resolvedSet.has(c.id) ? 1 : (attempt.holds?.[c.id] ?? 0) * .72;
        for (const idx of c.bodyIndices) {
          if (Math.abs((attempt.bodyReveals[idx] ?? 0) - level) > .02) {
            attempt.bodyReveals[idx] = level;
            changed = true;
          }
        }
      }
      const overall = (resolvedSet.size / Math.max(1, sig.clusters.length)) * .22;
      if (Math.abs((attempt.bodyReveal ?? 0) - overall) > .015) {
        attempt.bodyReveal = overall;
        changed = true;
      }
    }
    // The live orbital layers read the current reveals on every frame.
    if (changed && stellarMotionPreference.matches) systemArt(star, false);
  };

  const withAlpha = (color, alpha) => {
    const hex = color?.match(/^#([0-9a-f]{6})$/i)?.[1];
    if (!hex) return color;
    const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  };

  const readPalette = () => {
    const style = getComputedStyle(panel);
    const panAccent = style.getPropertyValue('--pan-accent').trim();
    const panHeading = style.getPropertyValue('--pan-heading').trim();
    const panMuted = style.getPropertyValue('--pan-muted').trim();
    const panWell = style.getPropertyValue('--pan-canvas-well').trim();
    if (panAccent) {
      return {
        bg: panWell || '#090806',
        grid: 'rgba(255, 255, 255, 0.075)',
        bandSep: 'rgba(255, 255, 255, 0.14)',
        trace: panAccent,
        locked: panHeading || '#fff2dc',
        hud: panMuted || '#d6b27c',
        isPanoramic: true,
      };
    }
    return {
      bg: '#08111f',
      grid: 'rgba(130, 174, 224, 0.10)',
      bandSep: 'rgba(130, 174, 224, 0.22)',
      trace: '#7ab8ff',
      locked: '#7df6c2',
      hud: '#9db7d8',
      isPanoramic: false,
    };
  };

  const clusterCenterAt = (cluster, now) => {
    if (reducedMotion || !cluster.driftAmp) return cluster.baseCenter;
    const [lo, hi] = sweeperBandMeta[cluster.band].range;
    return Math.max(lo + 2, Math.min(hi - 2, cluster.baseCenter + Math.sin(now * cluster.driftRate + cluster.driftPhase) * cluster.driftAmp));
  };

  const draw = (now, pos, attempt, activeCluster, centers) => {
    const ratio = devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    const pal = readPalette();
    const resolvedSet = new Set(attempt?.resolvedIds ?? []);
    const baseY = h * .86;
    const topPad = h * .20;
    const spanY = baseY - topPad;

    // 1. CRT well & soft radial glow
    context.fillStyle = pal.bg;
    context.fillRect(0, 0, w, h);
    const vig = context.createRadialGradient(w * .5, h * .55, h * .1, w * .5, h * .55, Math.max(w, h) * .72);
    vig.addColorStop(0, activeCluster ? withAlpha(pal.locked, .09) : withAlpha(pal.trace, .04));
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.44)');
    context.fillStyle = vig;
    context.fillRect(0, 0, w, h);

    // 2. Band zones & horizontal grid lines
    context.lineWidth = Math.max(1, ratio * .75);
    context.strokeStyle = pal.grid;
    for (let j = 1; j <= 3; j++) {
      const gy = Math.round(topPad + (spanY * j) / 4) + .5;
      context.beginPath(); context.moveTo(0, gy); context.lineTo(w, gy); context.stroke();
    }
    const fontSize = Math.max(8, Math.round(9.5 * ratio));
    context.font = '600 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    context.textBaseline = 'top';
    for (const [key, meta] of Object.entries(sweeperBandMeta)) {
      const x0 = (meta.range[0] / 100) * w;
      const x1 = (meta.range[1] / 100) * w;
      if (meta.range[0] > 4) {
        context.strokeStyle = pal.bandSep;
        context.setLineDash([2 * ratio, 3 * ratio]);
        context.beginPath(); context.moveTo(Math.round(x0) + .5, 0); context.lineTo(Math.round(x0) + .5, baseY); context.stroke();
        context.setLineDash([]);
      }
      context.fillStyle = pal.hud;
      context.globalAlpha = .58;
      context.textAlign = 'center';
      context.fillText(meta.label.toUpperCase(), (x0 + x1) * .5, 4 * ratio);
    }
    context.globalAlpha = 1;

    // 3. Evaluate continuous spectral emission curve
    const bins = 144;
    const ys = new Float32Array(bins + 1);
    for (let i = 0; i <= bins; i++) {
      const f = (i / bins) * 100;
      let val = .04 + (reducedMotion ? 0 : .018 * Math.sin(f * 1.9 + now * 6.5) + .012 * Math.cos(f * 3.7 - now * 9.2));
      if(response<1)val+=(1-response)*(.32+.27*Math.sin(i*17.53+(reducedMotion?0:now*5))+.14*Math.cos(i*3.23));
      for (const n of sig.noisePeaks) {
        const d = (f - n.center) / n.width;
        val += n.height * Math.exp(-d * d * 1.4) * (.85 + .15 * Math.sin(now * 2.1 + n.phase));
      }
      for (const c of sig.clusters) {
        const cc = centers.get(c.id);
        const d = (f - cc) / (c.width * .56);
        const done = resolvedSet.has(c.id);
        const pulse = done ? 1.05 : activeCluster?.id === c.id ? 1.04 + .08 * Math.sin(now * 10) : .92 + .08 * Math.sin(now * 3 + c.driftPhase);
        val += c.height * pulse * Math.exp(-d * d * 1.25);
      }
      ys[i] = baseY - Math.min(1.02, Math.max(.02, val)) * spanY;
    }

    // 4. Fill spectral gradient & glowing curve
    context.save();
    context.beginPath();
    context.moveTo(0, baseY);
    for (let i = 0; i <= bins; i++) context.lineTo((i / bins) * w, ys[i]);
    context.lineTo(w, baseY);
    context.closePath();
    const fill = context.createLinearGradient(0, topPad, 0, baseY);
    fill.addColorStop(0, activeCluster ? withAlpha(pal.locked, .30) : withAlpha(pal.trace, .24));
    fill.addColorStop(1, withAlpha(pal.trace, .02));
    context.fillStyle = fill;
    context.fill();

    context.beginPath();
    for (let i = 0; i <= bins; i++) {
      const px = (i / bins) * w;
      if (i === 0) context.moveTo(px, ys[i]); else context.lineTo(px, ys[i]);
    }
    context.strokeStyle = activeCluster ? pal.locked : pal.trace;
    context.lineWidth = 1.75 * ratio;
    context.shadowColor = activeCluster ? pal.locked : pal.trace;
    context.shadowBlur = (activeCluster ? 9 : 5) * ratio;
    context.stroke();
    context.restore();

    // 5. Highlight individual target cluster peaks + lock rings
    for (const c of sig.clusters) {
      const cc = centers.get(c.id);
      const px = (cc / 100) * w;
      const done = resolvedSet.has(c.id);
      const hold = done ? 1 : (attempt?.holds?.[c.id] ?? 0);
      const peakY = baseY - Math.min(1, c.height + .06) * spanY;
      const bandColor = pal.isPanoramic ? (done ? pal.locked : pal.trace) : (done ? pal.locked : sweeperBandMeta[c.band].color);

      context.save();
      context.strokeStyle = bandColor;
      context.globalAlpha = done ? .88 : activeCluster?.id === c.id ? .92 : .42;
      context.lineWidth = (done ? 1.5 : 1) * ratio;
      context.setLineDash(done ? [] : [2 * ratio, 3 * ratio]);
      context.beginPath();
      context.moveTo(px, peakY + 5 * ratio);
      context.lineTo(px, baseY);
      context.stroke();
      context.setLineDash([]);

      // Peak beacon marker & circular hold ring
      const r = (done ? 4.2 : 3.5) * ratio;
      context.fillStyle = bandColor;
      context.shadowColor = bandColor;
      context.shadowBlur = (done || hold > .05 ? 10 : 4) * ratio;
      context.beginPath();
      context.arc(px, peakY, r, 0, Math.PI * 2);
      context.fill();

      if (hold > .02 && !done) {
        context.strokeStyle = pal.locked;
        context.lineWidth = 2 * ratio;
        context.beginPath();
        context.arc(px, peakY, r + 4.5 * ratio, -Math.PI / 2, -Math.PI / 2 + hold * Math.PI * 2);
        context.stroke();
      }
      context.restore();
    }

    // 6. Tunable passband window & cursor reticle
    const cursorX = (pos / 100) * w;
    const halfPx = (passbandHalf / 100) * w;
    context.save();
    context.fillStyle = activeCluster ? pal.locked : pal.trace;
    context.globalAlpha = activeCluster ? .16 : .09;
    context.fillRect(cursorX - halfPx, topPad, halfPx * 2, baseY - topPad);

    context.globalAlpha = activeCluster ? .95 : .78;
    context.strokeStyle = activeCluster ? pal.locked : pal.trace;
    context.lineWidth = 1.6 * ratio;
    context.beginPath();
    context.moveTo(cursorX, topPad - 2 * ratio);
    context.lineTo(cursorX, baseY + 3 * ratio);
    context.stroke();

    // Small bracket chevrons at passband edges
    const bLen = 4 * ratio;
    context.lineWidth = 1.1 * ratio;
    context.globalAlpha = .58;
    context.beginPath();
    context.moveTo(cursorX - halfPx, topPad + bLen); context.lineTo(cursorX - halfPx, topPad); context.lineTo(cursorX - halfPx + bLen, topPad);
    context.moveTo(cursorX + halfPx, topPad + bLen); context.lineTo(cursorX + halfPx, topPad); context.lineTo(cursorX + halfPx - bLen, topPad);
    context.moveTo(cursorX - halfPx, baseY - bLen); context.lineTo(cursorX - halfPx, baseY); context.lineTo(cursorX - halfPx + bLen, baseY);
    context.moveTo(cursorX + halfPx, baseY - bLen); context.lineTo(cursorX + halfPx, baseY); context.lineTo(cursorX + halfPx - bLen, baseY);
    context.stroke();
    context.restore();

    // Baseline axis & ticks
    context.strokeStyle = pal.bandSep;
    context.lineWidth = Math.max(1, ratio * .85);
    context.beginPath(); context.moveTo(0, Math.round(baseY) + .5); context.lineTo(w, Math.round(baseY) + .5); context.stroke();

    if (hoverU != null && !dragging) {
      context.save();
      context.strokeStyle = pal.hud;
      context.globalAlpha = .22;
      context.lineWidth = Math.max(1, ratio * .75);
      context.beginPath(); context.moveTo(hoverU * w, topPad); context.lineTo(hoverU * w, baseY); context.stroke();
      context.restore();
    }

    if (!reducedMotion) {
      context.fillStyle = 'rgba(0, 0, 0, 0.11)';
      const step = Math.max(2, Math.round(3 * ratio));
      for (let sy = 0; sy < h; sy += step) context.fillRect(0, sy, w, Math.max(1, Math.round(ratio * .6)));
    }
  };

  const lockIn = async (attempt, skipped = false) => {
    if (attempt.locked || commandBusy) return;
    attempt.locked = true;
    attempt.resolvedIds = sig.clusters.map(c => c.id);
    attempt.progress = 1;
    syncClusterUI(attempt, null);
    FlightAudio.play('lock');
    revealClusterBodies(attempt, true);
    await change({ type: mode, frequency: scan.center });
    if (puzzle === attempt && slider.isConnected) {
      attempt.locked = false;
      if (!skipped) {
        attempt.resolvedIds = [];
        attempt.holds = {};
        attempt.progress = 0;
      }
      syncClusterUI(attempt, null);
    }
  };

  const applyPosition = nextPos => {
    if (state.location !== star.id || view !== 'chart') return;
    const attempt = ensure();
    const clamped = Math.max(0, Math.min(100, Math.round(nextPos * 4) / 4));
    slider.value = String(clamped);
    attempt.position = clamped;
    if (freqOut) freqOut.textContent = (110 + clamped * 2.4).toFixed(1) + ' MHz';
  };

  const pointerToPos = event => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const u = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    hoverU = u;
    applyPosition(u * 100);
  };

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    FlightAudio.unlock();
    dragging = true;
    canvas.setPointerCapture?.(event.pointerId);
    pointerToPos(event);
  });
  canvas.addEventListener('pointermove', event => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width) hoverU = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    if (dragging) pointerToPos(event);
  });
  const endDrag = event => {
    if (!dragging) return;
    dragging = false;
    if (event?.pointerId != null) {
      try { canvas.releasePointerCapture?.(event.pointerId); } catch {}
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { if (!dragging) hoverU = null; });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    FlightAudio.unlock();
    const step = (event.deltaY < 0 ? 1 : -1) * 1.4;
    applyPosition(Number(slider.value) + step);
  }, { passive: false });

  slider.oninput = () => { FlightAudio.unlock(); applyPosition(Number(slider.value)); };
  slider.onpointerdown = () => { FlightAudio.unlock(); ensure(); };
  if (skipButton) {
    skipButton.onclick = () => {
      if (!F.debugMode(state) || commandBusy) return;
      FlightAudio.unlock();
      lockIn(ensure(), true);
    };
  }

  const tick = stamp => {
    if (!slider.isConnected) return;
    const now = stamp / 1000;
    const dt = last == null ? 0 : Math.min(.1, now - last);
    last = now;
    const pos = Number(slider.value);
    const attempt = puzzle?.mode === mode && puzzle.system === star.id ? puzzle : null;
    const resolvedSet = new Set(attempt?.resolvedIds ?? []);
    const centers = new Map();
    let activeCluster = null;
    let bestDist = Infinity;

    for (const c of sig.clusters) {
      const cc = clusterCenterAt(c, now);
      centers.set(c.id, cc);
      if (!resolvedSet.has(c.id)) {
        const dist = Math.abs(pos - cc);
        if (dist <= passbandHalf && dist < bestDist) {
          bestDist = dist;
          activeCluster = c;
        }
      }
    }

    const active = (engaged || attempt) && attempt && !attempt.locked && state.location === star.id && view === 'chart' && !commandBusy;
    if (active) {
      let dirtyBodies = false;
      for (const c of sig.clusters) {
        if (resolvedSet.has(c.id)) continue;
        const prev = attempt.holds[c.id] ?? 0;
        if (activeCluster && activeCluster.id === c.id) {
          const proximity = 1 - Math.min(1, bestDist / passbandHalf);
          const boost = .85 + proximity * .75;
          const next = Math.min(1, prev + (dt * boost) / lockSeconds);
          attempt.holds[c.id] = next;
          if (Math.abs(next - prev) > .01) dirtyBodies = true;
          if (now - sound > .30) {
            sound = now;
            FlightAudio.play('tune', Math.round(52 + proximity * 48));
          }
          if (next >= 1) {
            attempt.resolvedIds.push(c.id);
            resolvedSet.add(c.id);
            FlightAudio.play('lock');
            dirtyBodies = true;
          }
        } else if (prev > 0) {
          const next = Math.max(0, prev - dt / drainSeconds);
          attempt.holds[c.id] = next;
          if (Math.abs(next - prev) > .01) dirtyBodies = true;
        }
      }
      if (dirtyBodies) revealClusterBodies(attempt);
      syncClusterUI(attempt, activeCluster?.id ?? null);
      if (attempt.resolvedIds.length >= sig.clusters.length) lockIn(attempt);
    } else {
      syncClusterUI(attempt, activeCluster?.id ?? null);
    }

    draw(now, pos, attempt, activeCluster, centers);
    requestAnimationFrame(tick);
  };

  syncClusterUI(puzzle?.mode === mode && puzzle.system === star.id ? puzzle : null, null);
  requestAnimationFrame(tick);
}


const remoteTemperatureScale={Y:375,T:900,L:1800,M:3100,K:4475,G:5650,F:6750,A:8750,B:20250,O:40500};
const temperatureScalePosition=index=>5+index*10;

function remoteStellarSignal(star) {
  const temperature=F.stellarTemperatureValue(star);
  const roll=tag=>F.random(state.seed+'/'+star.id+'/remote-spectrum/'+tag);
  const spectral=F.stellarClass(star).match(/^([OBAFGKMLTY]) class/)?.[1];
  let index=Object.keys(remoteTemperatureScale).indexOf(spectral);
  if(index<0&&Number.isFinite(temperature)){
    const differences=Object.values(remoteTemperatureScale).map(reference=>
      Math.abs(Math.log(temperature/reference)));
    index=differences.indexOf(Math.min(...differences));
  }
  const peak=index<0?12+roll('unknown')*76:temperatureScalePosition(index)+(roll('drift')-.5)*5;
  return {peak,wave:remoteSignalWave(peak,roll),thermal:temperature!=null};
}

function remoteSignalWave(peak,roll) {
  const wave=[{center:peak+(roll('spread')-.5)*3,concentration:.48+roll('amplitude')*.40}];
  for(let i=0;i<5;i++){
    const center=6+roll('interference/'+i)*88;
    if(Math.abs(center-peak)>8)wave.push({center,concentration:.20+roll('noise/'+i)*.75});
  }
  return wave;
}

const massScalePosition=solarMass=>Math.max(3,Math.min(97,100*(Math.log10(Math.max(.01,solarMass))+2)/11));

function remoteTrackingPath(record, anchorPeak) {
  const roll = tag => F.random(state.seed + '/' + record.id + '/spectral-track/' + tag);
  const w1 = .62 + roll('w1') * .28;
  const w2 = 1.38 + roll('w2') * .52;
  const p1 = roll('p1') * Math.PI * 2;
  const p2 = roll('p2') * Math.PI * 2;
  // Center the drifting emission beam near the star's real spectral band while keeping generous room to track.
  const center = Math.max(24, Math.min(76, anchorPeak * .65 + 50 * .35));
  if(record.systemKind==='eclipsing_binary'){
    const orbit=StellarGroups.eclipse(record);
    return t=>center+3-26*orbit.at(t-stellarMotionEpoch/1000).loss;
  }
  if(record.type==='R Coronae Borealis'||record.type==='Luminous blue variable'){
    const sign=record.type==='R Coronae Borealis'?-1:1;
    return t=>center+sign*(16*StellarWeather.activity(record,t-stellarMotionEpoch/1000)-4);
  }
  // Use the Cepheid's regular light curve for the signal that the pilot tracks.
  if(record.type==='Cepheid variable'){
    return t=>center+17*StellarPlasma.cepheidPulse(record.id,t-stellarMotionEpoch/1000);
  }
  const a1 = 15 + roll('a1') * 7;
  const a2 = 5.5 + roll('a2') * 3.5;
  return t => Math.max(8, Math.min(92, center + a1 * Math.sin(t * w1 + p1) + a2 * Math.sin(t * w2 + p2)));
}

function deepPanel() {
  const scale = Object.keys(remoteTemperatureScale).map(type => '<span title="' + type + ' class">' + type + '</span>').join('');
  const debugSkip = F.debugMode(state)
    ? '<button type="button" id="spectral-debug-skip" class="spectrum-debug-skip" title="Skip spectral survey (Debug mode)">Skip scan</button>'
    : '';
  return '<div class="scan-console spectral-instrument spectral-tracker spectrum-drag">' +
    '<div class="spectral-heading">' +
      '<h3>Spectral Survey' + interferenceLabel() + '</h3>' +
      '<output id="spectral-strength" class="spectral-strength">Tracking · 0%</output>' +
      debugSkip +
      button('×', 'puzzle-close', '', '', 'class="spectral-text-control" aria-label="Close spectral survey"') +
    '</div>' +
    '<div id="spectral-stage" class="spectral-stage">' +
      '<canvas id="remote-spectrum" class="remote-spectrum" role="img" aria-label="Precision tracking scope. Drag directly across the scope to follow the drifting spectral beam."></canvas>' +
      '<div id="spectral-temperature-scale" class="spectral-temperature-scale" aria-label="Stellar classes by temperature, coolest to hottest">' + scale + '</div>' +
      '<input type="range" id="spectral-frequency" class="spectral-rail" aria-label="Track drifting spectral beam" min="0" max="100" step="0.5" value="50">' +
    '</div>' +
    '<div id="spectral-checkpoints" class="spectral-checkpoints" aria-label="Spectral lock checkpoints">' +
      '<div class="spectral-seg" data-seg="0"><i></i><span>Band</span></div>' +
      '<div class="spectral-seg" data-seg="1"><i></i><span>Class</span></div>' +
      '<div class="spectral-seg" data-seg="2"><i></i><span>Lock</span></div>' +
    '</div>' +
    '<p id="puzzle-status" class="scan-status" role="status"></p></div>';
}

function interferenceLabel(){
  const response=F.modules.condition(state,'scanner').factor;
  return response<1?' <small class="scan-fault">Interference · +'+Math.round(100/response-100)+'% lock time</small>':'';
}
function wireRemoteSurvey(star) {
  const slider = $('spectral-frequency');
  const canvas = $('remote-spectrum');
  if (!slider || !canvas || slider.dataset.wired) return;
  slider.dataset.wired = '1';
  const panel = slider.closest('.spectral-instrument');
  const attempt = puzzle;
  const record = F.recordAt(state.seed, star.id);
  const proof = record.type;
  const temperature = remoteStellarSignal(record);
  const track = remoteTrackingPath(record, temperature.peak);
  const strengthOut = $('spectral-strength');
  const skipButton = $('spectral-debug-skip');
  const segs = Array.from(panel.querySelectorAll('.spectral-seg'));
  const context = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const steady = globalThis.FrontierCareer?.has(state, 'steady-hands') ? 1 : 0;

  // Wide forgiving corridor + tight inner core that engages up to 2x Center-Lock Boost.
  const tolerance = 11.5 + steady * 2.5;
  const coreTolerance = tolerance * .44;
  const response=F.modules.condition(state,'scanner').factor;
  const baseFillSeconds = (4.4 - steady * .45)/response;
  const drainSeconds = 2.6;
  const lookahead = 2.4; // seconds of upcoming beam shown above the "now" line

  attempt.frequency ??= Math.round(track(performance.now() / 1000) * 2) / 2;
  attempt.progress ??= 0;
  attempt.checkpoint ??= 0; // 0, 1 (33%), 2 (66%)
  slider.value = String(attempt.frequency);

  let last = null, sound = 0, engaged = false, dragging = false, activePointer = null;

  const readPalette = () => {
    const style = getComputedStyle(panel);
    const panAccent = style.getPropertyValue('--pan-accent').trim();
    const panHeading = style.getPropertyValue('--pan-heading').trim();
    const panMuted = style.getPropertyValue('--pan-muted').trim();
    const panWell = style.getPropertyValue('--pan-canvas-well').trim();
    if (panAccent) {
      return {
        bg: panWell || '#090806',
        grid: 'rgba(255, 255, 255, 0.08)',
        axis: 'rgba(255, 255, 255, 0.16)',
        corridor: panMuted || '#d6b27c',
        beam: panAccent,
        boost: panHeading || '#fff2dc',
        miss: '#ff8e6b',
        hud: panMuted || '#d6b27c',
      };
    }
    return {
      bg: '#08111f',
      grid: 'rgba(130, 174, 224, 0.11)',
      axis: 'rgba(130, 174, 224, 0.24)',
      corridor: '#66b8e8',
      beam: '#9cefe3',
      boost: '#7df6c2',
      miss: '#ff966c',
      hud: '#9db7d8',
    };
  };

  const updateGauges = (progress, checkpoint, boost, inside) => {
    const percent = Math.round(progress * 100);
    const stateText = attempt.locked || percent >= 100
      ? 'Locked'
      : boost > 1.05
        ? 'Boost ' + boost.toFixed(1) + '×'
        : inside
          ? 'Tracking'
          : checkpoint > 0
            ? 'Hold ' + Math.round((checkpoint / 3) * 100) + '%'
            : 'Searching';
    if (strengthOut) strengthOut.value = stateText + ' · ' + percent + '%';
    slider.setAttribute('aria-valuetext', stateText + ', ' + percent + '%');
    panel.dataset.boost = boost > 1.05 ? '1' : '0';
    panel.dataset.inside = inside ? '1' : '0';
    segs.forEach((seg, idx) => {
      const start = idx / 3;
      const segFill = Math.max(0, Math.min(1, (progress - start) * 3));
      const fillEl = seg.querySelector('i');
      if (fillEl) fillEl.style.width = Math.round(segFill * 100) + '%';
      seg.classList.toggle('locked', checkpoint > idx || progress >= (idx + 1) / 3 - 1e-4);
    });
  };

  const complete = async () => {
    if (attempt.locked || commandBusy) return;
    attempt.locked = true;
    attempt.progress = 1;
    attempt.checkpoint = 3;
    updateGauges(1, 3, 2, true);
    FlightAudio.play('lock');
    await change({ type: 'deep', target: star.id, proof });
    if (puzzle === attempt && slider.isConnected) {
      attempt.locked = false;
    }
  };

  function engageSurvey(){
    if(!engaged)CrewComms.say(state,'survey');
    engaged=true;
  }
  const setPosition = value => {
    const clamped = Math.max(0, Math.min(100, Math.round(value * 2) / 2));
    slider.value = String(clamped);
    attempt.frequency = clamped;
    engageSurvey();
  };

  const pointerToPos = event => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = (event.clientX - rect.left) / rect.width;
    setPosition(fraction * 100);
  };

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    FlightAudio.unlock();
    dragging = true;
    activePointer = event.pointerId;
    canvas.setPointerCapture?.(activePointer);
    pointerToPos(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (dragging && event.pointerId === activePointer) pointerToPos(event);
  });
  const endDrag = event => {
    if (!dragging || event.pointerId !== activePointer) return;
    dragging = false;
    try { canvas.releasePointerCapture?.(activePointer); } catch {}
    activePointer = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    FlightAudio.unlock();
    setPosition(Number(slider.value) + (event.deltaY < 0 ? 1 : -1) * 2);
  }, { passive: false });

  slider.oninput = () => {
    FlightAudio.unlock();
    setPosition(Number(slider.value));
  };
  slider.onpointerdown = () => { FlightAudio.unlock(); engageSurvey(); };

  if (skipButton) {
    skipButton.onclick = () => {
      if (!F.debugMode(state) || commandBusy) return;
      FlightAudio.unlock();
      complete();
    };
  }

  const draw = (now, userPos, offset, inside, boost, progress) => {
    const ratio = devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    const pal = readPalette();
    const xOf = v => (v / 100) * w;
    const yOf = s => (h - 12 * ratio) * (1 - s / lookahead);
    const nowY = h - 12 * ratio;
    const boosting = boost > 1.05;

    // 1. CRT phosphor well & vignette
    context.fillStyle = pal.bg;
    context.fillRect(0, 0, w, h);
    const vig = context.createRadialGradient(w * .5, h * .55, h * .1, w * .5, h * .5, Math.max(w, h) * .7);
    vig.addColorStop(0, boosting ? 'rgba(130, 255, 200, 0.06)' : 'rgba(255, 255, 255, 0.02)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
    context.fillStyle = vig;
    context.fillRect(0, 0, w, h);

    // 2. 10-band spectral class grid + time markers
    context.lineWidth = Math.max(1, ratio * .75);
    context.strokeStyle = pal.grid;
    for (let i = 1; i < 10; i++) {
      const gx = Math.round((w * i) / 10) + .5;
      context.beginPath(); context.moveTo(gx, 0); context.lineTo(gx, h); context.stroke();
    }
    for (let j = 1; j <= 3; j++) {
      const gy = Math.round((nowY * j) / 4) + .5;
      context.beginPath(); context.moveTo(0, gy); context.lineTo(w, gy); context.stroke();
    }
    // Bottom receiver horizon line
    context.strokeStyle = pal.axis;
    context.beginPath(); context.moveTo(0, Math.round(nowY) + .5); context.lineTo(w, Math.round(nowY) + .5); context.stroke();

    // 3. Outer tolerance corridor + inner Center-Lock Boost core
    const steps = 44;
    const tracePts = new Float32Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * lookahead;
      tracePts[i] = track(now + s);
    }

    // Outer tracking ribbon
    context.save();
    context.beginPath();
    for (let i = 0; i <= steps; i++) {
      const y = yOf((i / steps) * lookahead);
      const px = xOf(tracePts[i] - tolerance);
      if (i === 0) context.moveTo(px, y); else context.lineTo(px, y);
    }
    for (let i = steps; i >= 0; i--) {
      context.lineTo(xOf(tracePts[i] + tolerance), yOf((i / steps) * lookahead));
    }
    context.closePath();
    context.fillStyle = boosting ? pal.boost : pal.corridor;
    context.globalAlpha = boosting ? .16 : .11;
    context.fill();

    // Inner center-lock boost lane
    context.beginPath();
    for (let i = 0; i <= steps; i++) {
      const y = yOf((i / steps) * lookahead);
      const px = xOf(tracePts[i] - coreTolerance);
      if (i === 0) context.moveTo(px, y); else context.lineTo(px, y);
    }
    for (let i = steps; i >= 0; i--) {
      context.lineTo(xOf(tracePts[i] + coreTolerance), yOf((i / steps) * lookahead));
    }
    context.closePath();
    context.fillStyle = boosting ? pal.boost : pal.beam;
    context.globalAlpha = boosting ? .24 : .12;
    context.fill();
    context.restore();

    // 4. Live spectral emission beam with organic signal-to-noise waveform jitter
    const jitterAmp = reducedMotion ? 0 : ((inside ? (boosting ? .45 : 1.1) : 2.1)+(1-response)*13)*ratio;
    context.save();
    context.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const y = yOf(u * lookahead);
      const jitter = jitterAmp * (Math.sin(u * 42 + now * 26) * .6 + Math.sin(u * 87 - now * 35) * .4);
      const px = xOf(tracePts[i]) + jitter;
      if (i === 0) context.moveTo(px, y); else context.lineTo(px, y);
    }
    context.strokeStyle = boosting ? pal.boost : pal.beam;
    context.lineWidth = (boosting ? 2.3 : 1.8) * ratio;
    context.shadowColor = boosting ? pal.boost : pal.beam;
    context.shadowBlur = (boosting ? 11 : 6) * ratio;
    context.stroke();
    context.restore();

    // 5. Pilot tracking reticle & harmonic lock ring at "now" horizon
    const rx = xOf(userPos);
    const reticleColor = boosting ? pal.boost : inside ? pal.beam : pal.miss;
    context.save();
    // Vertical sight beam
    context.strokeStyle = reticleColor;
    context.globalAlpha = inside ? .42 : .24;
    context.lineWidth = Math.max(1, ratio);
    context.setLineDash([3 * ratio, 3 * ratio]);
    context.beginPath(); context.moveTo(rx, 0); context.lineTo(rx, nowY); context.stroke();
    context.setLineDash([]);

    // Active lock ring around reticle
    const ringR = (boosting ? 9.5 : 7.5) * ratio;
    context.globalAlpha = .3;
    context.lineWidth = 1.5 * ratio;
    context.beginPath(); context.arc(rx, nowY, ringR, 0, Math.PI * 2); context.stroke();

    if (progress > 0) {
      context.globalAlpha = .95;
      context.lineWidth = 2.2 * ratio;
      context.shadowColor = reticleColor;
      context.shadowBlur = (boosting ? 10 : 5) * ratio;
      context.beginPath();
      context.arc(rx, nowY, ringR, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      context.stroke();
    }

    // Center phosphor pip
    context.globalAlpha = 1;
    context.fillStyle = reticleColor;
    context.beginPath(); context.arc(rx, nowY, 3.2 * ratio, 0, Math.PI * 2); context.fill();
    context.restore();

    // 6. Subtle CRT scanlines
    if (!reducedMotion) {
      context.fillStyle = 'rgba(0, 0, 0, 0.12)';
      const step = Math.max(2, Math.round(3 * ratio));
      for (let sy = 0; sy < h; sy += step) context.fillRect(0, sy, w, Math.max(1, Math.round(ratio * .6)));
    }

    // 7. Corner scientific HUD readouts (tabular)
    const fontSize = Math.max(9, Math.round(10 * ratio));
    context.save();
    context.font = '600 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const padX = 7 * ratio;
    const padY = 5 * ratio;
    context.textBaseline = 'top';
    context.textAlign = 'left';
    context.fillStyle = boosting ? pal.boost : pal.hud;
    context.globalAlpha = .88;
    const hudLeft = boosting
      ? 'CENTER-LOCK · ' + boost.toFixed(1) + '×'
      : inside
        ? 'SIGNAL LOCKED · 1.0×'
        : 'DRAG SCOPE TO TRACK';
    context.fillText(hudLeft, padX, padY);
    context.textAlign = 'right';
    context.fillStyle = pal.hud;
    const stageNum = Math.min(3, attempt.checkpoint + 1);
    context.fillText('LOCK ' + stageNum + '/3', w - padX, padY);
    context.restore();
  };

  const tick = stamp => {
    if (!slider.isConnected || puzzle !== attempt) return;
    const now = stamp / 1000;
    const dt = last == null ? 0 : Math.min(.1, now - last);
    last = now;
    const targetNow = track(now);
    const userPos = Number(slider.value);
    const offset = Math.abs(userPos - targetNow);
    const inside = offset <= tolerance;
    const boost = offset <= coreTolerance
      ? 1.35 + (1 - offset / coreTolerance) * .65 // 1.35x -> 2.0x inside core
      : inside ? 1 : 0;

    const active = engaged && !attempt.locked && view === 'chart' && selected === star.id && !commandBusy;
    if (active) {
      const floor = attempt.checkpoint / 3;
      if (inside) {
        attempt.progress = Math.min(1, attempt.progress + (dt * boost) / baseFillSeconds);
        const nextCheckpoint = attempt.progress >= 2 / 3 ? 2 : attempt.progress >= 1 / 3 ? 1 : 0;
        if (nextCheckpoint > attempt.checkpoint) {
          attempt.checkpoint = nextCheckpoint;
          FlightAudio.play('tune', nextCheckpoint === 2 ? 100 : 90);
        } else if (now - sound > (boost > 1.05 ? .24 : .36)) {
          sound = now;
          const pitch = Math.round(62 + (1 - offset / tolerance) * 34);
          FlightAudio.play('tune', pitch);
        }
        if (attempt.progress >= 1) complete();
      } else {
        // Never wipe below the last reached checkpoint (0%, 33%, or 66%).
        attempt.progress = Math.max(floor, attempt.progress - dt / drainSeconds);
      }
    }

    updateGauges(attempt.progress, attempt.checkpoint, boost, inside);
    draw(now, userPos, offset, inside, boost, attempt.progress);
    requestAnimationFrame(tick);
  };

  updateGauges(attempt.progress, attempt.checkpoint, 0, false);
  requestAnimationFrame(tick);
}
function scoopClock() {
  const job = state.scoop;
  if (!job) return '';
  const seconds = Math.max(0, Math.ceil((job.endsAt - harvestNow()) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function stopCollectionButton(label,attributes){
  return button(stoppingScoop===null?label:'Stopping…','scoop-cancel','',stoppingScoop===null?'':'Stopping collection.',attributes);
}
function scoopControls(){
  return '<button type="button" data-scoop-camera="on">Watch collection</button>'+stopCollectionButton('Stop fuel collection');
}
function scoopPanel() {
  const job = state.scoop;
  const time = harvestNow();
  const method = F.fuelCollectionMethod(job.type);
  return '<div class="scoop-panel"><div class="scan-head"><h3>' + fuelSymbol + ' ' + method + ' active</h3>' +
    '<strong data-scoop-clock>' + scoopClock() + '</strong></div><p class="detail-note">' + portEscape(orbitalName(job.location,job.name)) +
    ' · Filling tank</p><progress data-scoop-progress aria-label="Fuel collection progress" max="' +
    (job.endsAt - job.startedAt) + '" value="' + Math.max(0, time - job.startedAt) + '"></progress><div class="actions">' +
    (scoopCamera?'':scoopControls())+'</div></div>';
}
function objectFuelAction(source) {
  const seconds=Math.ceil(F.fuelCollectionDuration(source,F.capacity(state)-state.fuel)/1000);
  const duration=Math.floor(seconds/60)+'m '+String(seconds%60).padStart(2,'0')+'s';
  const pending=startingScoop?.source===source.id;
  const unavailable=startingScoop?'Starting fuel collection…':state.scoop?'Fuel collection is already running.':
    state.fuel>=F.capacity(state)?'Fuel tank is full.':'';
  const title=unavailable||source.fuelPerMinute+' fuel/min · '+duration+' to fill tank'+(source.stress?' · Harvest stress can damage the hull.':'');
  return button(pending?'Starting…':fuelSymbol+' '+F.fuelCollectionMethod(source.type),'scoop-start',source.id,unavailable,
    'class="orbital-fuel-button" title="'+title+'"');
}
const signalPhotos = {
  wreck: 'events/derelict-wreck.jpg',
  relay: 'events/derelict-wreck.jpg',
  cache: 'events/buried-ruins.jpg',
  ruins: 'events/buried-ruins.jpg',
  beacon: 'events/distress-beacon.jpg',
  rescue: 'events/distress-beacon.jpg',
  dust: 'events/cosmic-anomaly.jpg',
  echo: 'events/cosmic-anomaly.jpg',
  fossil: 'events/stellar-fossil.jpg',
  wr_collector: 'events/wolfrayet-collector.jpg',
  hh_probe: 'events/herbig-haro-probe.jpg',
  plerion_relay: 'events/plerion-relay.jpg',
  bio: 'events/alien-biosignature.jpg',
  'patrol-pirate': 'events/pirate-patrol.jpg',
  'patrol-alien': 'events/alien-patrol.jpg',
};

function signalPhotoSrc(signal) {
  return signalPhotos[signal?.kind] || 'events/cosmic-anomaly.jpg';
}

function reconTargetFor(seed, signalId) {
  const r = tag => F.random(seed + '/wave-recon-v2/' + signalId + '/' + tag);
  const freq = Math.round((1.6 + r('freq') * 3.6) * 20) / 20; // 1.60 .. 5.20 Hz
  const amp = Math.round(44 + r('amp') * 42); // 44 .. 86 %
  const phase = Math.round(25 + r('phase') * 310); // 25 .. 335 deg
  const harmonic = 0.24 + r('harm') * 0.16;
  // Deterministic initial values guaranteed to start clearly misaligned
  const initFreq = freq > 3.4 ? Math.max(1.2, Math.round((freq - 1.55) * 20) / 20) : Math.min(5.8, Math.round((freq + 1.55) * 20) / 20);
  const initAmp = amp > 65 ? Math.max(26, amp - 30) : Math.min(96, amp + 28);
  const initPhase = (phase + 145) % 360;
  return { freq, amp, phase, harmonic, initFreq, initAmp, initPhase };
}

function eventCompletePanel(outcome) {
  if (!outcome) return '';
  const photo = ['bio','ruins'].includes(outcome.kind)?catalogueSignalPhoto(outcome):null;
  const site=orbitalName(outcome.systemId,outcome.site);
  const modeLabel = puzzleLabels[outcome.mode] || 'Field investigation';
  const manifest = [];
  const mats = outcome.materials || [0, 0, 0];
  mats.forEach((amount, idx) => {
    if (amount > 0) {
      manifest.push({
        label: F.resources[idx],
        value: '+' + amount,
        note: outcome.overflow ? 'Orbit cache' : 'Cargo hold',
      });
    }
  });
  if(outcome.report){
    manifest.push({label:outcome.report.title,value:formatMorrows(outcome.report.value),note:'Unsold · data aboard'});
  }
  if (outcome.credits > 0) {
    manifest.push({ label: 'Credits', value: '+' + outcome.credits + ' Mr', note: 'Wallet' });
  }
  if (outcome.good) {
    manifest.push({ label: outcome.good.name, value: '+' + (outcome.good.qty || 1), note: 'Freight bay' });
  }
  if (outcome.fuel > 0) {
    manifest.push({ label: 'Fuel', value: '+' + outcome.fuel, note: 'Main tank' });
  }
  if (outcome.hull > 0) {
    manifest.push({ label: 'Hull plating', value: '+' + outcome.hull, note: 'Field repair' });
  }
  if (outcome.probeCost > 0) {
    manifest.push({ label: 'Remote probe', value: '-' + outcome.probeCost + ' Optical glass', note: 'Expended', isCost: true });
  }
  if (outcome.passengersAdded > 0) {
    manifest.push({
      label: outcome.passengersAdded === 1 ? 'Survivor aboard' : 'Survivors aboard',
      value: '+' + outcome.passengersAdded,
      note: 'Drop-off: ' + (outcome.dropOffName || 'Nearest port'),
    });
  } else if (outcome.rescueOffer) {
    const people = outcome.rescueOffer.people;
    manifest.push({
      label: people === 1 ? 'Survivor located' : 'Survivors located',
      value: String(people),
      note: 'Destination: ' + outcome.rescueOffer.name,
    });
  }

  let actionsHtml = '';
  if (outcome.rescueOffer) {
    const offer = outcome.rescueOffer;
    const space = F.modules.stats(state).people - F.peopleAboard(state);
    actionsHtml =
      button('Take aboard (' + offer.people + ')', 'rescue-choice', 'take|' + offer.id, space < offer.people ? 'Not enough passenger seats.' : '', 'class="primary"') +
      button('Leave & strip pod', 'rescue-choice', 'leave|' + offer.id) +
      button('Decide later', 'event-complete-close', '');
  } else if (outcome.patrolReady) {
    const engageErr = state.scoop ? 'Fuel collection in progress.' : state.weapon === null ? 'Install a weapon first.' : '';
    actionsHtml =
      button('Engage patrol', 'engage', '', engageErr, 'class="primary"') +
      button('Continue', 'event-complete-close', '');
  } else {
    actionsHtml = (outcome.report?button('View data','event-data',''):'')+
      (systemScan().length?button('Other contacts','event-contacts',''):'')+
      button('Continue', 'event-complete-close', '', '', 'class="primary"');
  }

  return '<div class="contact-minigame-takeover event-complete-takeover" role="dialog" aria-modal="true" aria-label="Event completed · ' + portEscape(outcome.title) + '">' +
    '<div class="scan-console contact-takeover-shell event-complete-shell">' +
      '<header class="scan-head contact-takeover-head event-complete-head">' +
        '<div class="contact-takeover-title">' +
          '<p class="event-complete-kicker">' + portEscape(FrontierPorts.contactProfile(outcome).group+' · '+modeLabel) + '</p>' +
          '<h3>' + portEscape(outcome.title) + '</h3>' +
        '</div>' +
        '<button type="button" class="contact-takeover-close" data-action="event-complete-close" data-value="" aria-label="Close summary" title="Close (Esc)">×</button>' +
      '</header>' +
      '<div class="event-complete-body">' +
        '<figure class="event-complete-media">' +
          (photo?'<img class="event-complete-photo" src="'+photo+'" alt="">':
            '<canvas class="event-complete-photo report-plate" aria-hidden="true"></canvas>')+
          '<figcaption class="event-complete-caption">' +
            '<strong>' + portEscape(outcome.signalName) + '</strong>' +
            '<span>' + portEscape(site) + '</span>' +
          '</figcaption>' +
        '</figure>' +
        '<div class="event-complete-info">' +
          '<div class="event-complete-scroll">' +
            '<p class="event-complete-desc">' + portEscape(outcome.description) + '</p>' +
            (outcome.report?'<p class="scan-reward">Dock at a station or settlement and select Data to sell. Ship destruction erases unsold data.</p>':'')+
            (manifest.length
              ? '<div class="event-complete-manifest" aria-label="Recovered items">' +
                  manifest.map(item =>
                    '<div class="event-manifest-row' + (item.isCost ? ' is-cost' : '') + '">' +
                      '<span class="event-manifest-label">' + portEscape(item.label) + '</span>' +
                      '<strong class="event-manifest-val">' + portEscape(item.value) + '</strong>' +
                      '<small class="event-manifest-note">' + portEscape(item.note) + '</small>' +
                    '</div>'
                  ).join('') +
                '</div>'
              : '') +
          '</div>' +
          '<div class="actions contact-action-bar event-complete-actions">' + actionsHtml + '</div>' +
        '</div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function contactPanel(signal, patrol = false, info = null) {
  const task = F.signalPuzzle(state.seed, signal);
  const { mode } = task;
  const photo = info?.photo || (patrol ? '' : signalPhotoSrc(signal));
  const subtitle = info?.setting || (patrol ? 'Active patrol contact' : signal.displaySite??signal.site);
  const debugSkip = F.debugMode(state)
    ? '<button type="button" data-action="contact-debug-skip" data-value="' + portEscape(signal.id) + '" class="spectrum-debug-skip" title="Skip minigame (Debug mode)">Skip</button>'
    : '';
  let stageMarkup = '';
  let dockMarkup = '';
  let statusReadout = patrol ? 'Patrol' : signal.name;

  if (mode === 'triangulate') {
    ({stageMarkup, dockMarkup, statusReadout} = ProbeTriangulation.markup('contact-puzzle-canvas', portEscape(signal.id), puzzle));
  } else if (mode === 'echo') {
    const { locks = [] } = puzzle;
    const initDeg = puzzle.angleDeg ?? ((puzzle.bearing ?? 0) * 45);
    const snapIdx = Math.round((((initDeg % 360) + 360) % 360) / 45) % 8;
    const fixText = locks.length
      ? '● Fix 1: ' + compass[locks[0]] + '  ·  ◌ Fix 2: Hold on echo'
      : '◌ Fix 1: Hold beam on echo  ·  ◌ Fix 2: Standby';
    statusReadout = locks.length ? 'Fix 1/2' : 'Fix 0/2';
    stageMarkup =
      '<canvas id="contact-puzzle-canvas" class="contact-puzzle-canvas contact-echo-canvas" data-contact-mode="echo" data-signal-id="' + portEscape(signal.id) + '" data-patrol="' + (patrol ? '1' : '0') + '" role="img" aria-label="Active sonar scope. Watch the automatic sonar pings reveal the echo bounce, slide the compass beam onto it, and hold steady to scan."></canvas>';
    dockMarkup =
      '<div class="echo-slider-dock">' +
        '<div class="echo-slider-head">' +
          '<span id="echo-fix-summary">' + fixText + '</span>' +
          '<output id="echo-heading-out" class="contact-coord-out">' + String(Math.round(initDeg) % 360).padStart(3, '0') + '° ' + compass[snapIdx] + ' · Scan 0%</output>' +
          '<button type="button" class="echo-inline-exit" data-action="puzzle-close" data-value="">Exit</button>' +
        '</div>' +
        '<input id="echo-angle-slider" class="echo-angle-slider" type="range" min="0" max="360" step="1" value="' + Math.round(initDeg) + '" aria-label="Compass bearing angle">' +
        '<div class="echo-slider-ticks" aria-hidden="true">' +
          '<span>N</span><span>NE</span><span>E</span><span>SE</span><span>S</span><span>SW</span><span>W</span><span>NW</span><span>N</span>' +
        '</div>' +
        '<div class="echo-meter-track echo-scan-track"><i id="echo-scan-fill" style="width:0%"></i></div>' +
      '</div>';
  } else {
    const tgt = reconTargetFor(state.seed, signal.id);
    puzzle.recon ??= { freq: tgt.initFreq, amp: tgt.initAmp, phase: tgt.initPhase };
    const rState = puzzle.recon;
    statusReadout = 'Calibrating wave';
    stageMarkup =
      '<canvas id="contact-puzzle-canvas" class="contact-puzzle-canvas contact-reconstruct-canvas" data-contact-mode="reconstruct" data-signal-id="' + portEscape(signal.id) + '" role="img" aria-label="Wave phase oscilloscope. Adjust Frequency, Amplitude, and Phase sliders until your live waveform aligns with the dashed reference trace."></canvas>';
    dockMarkup =
      '<div class="reconstruct-synth-dock">' +
        '<div class="echo-slider-head recon-synth-head">' +
          '<span id="recon-hint-text">Match dashed reference wave · Hold ≥94% coherence to decode</span>' +
          '<output id="recon-coh-out" class="contact-coord-out">COH 0% · LOCK 0%</output>' +
          '<button type="button" class="echo-inline-exit" data-action="puzzle-close" data-value="">Exit</button>' +
        '</div>' +
        '<div class="recon-sliders">' +
          '<label id="recon-ctrl-freq" class="recon-slider-cell">' +
            '<span class="recon-slider-meta"><span>Frequency</span><strong id="recon-val-freq">' + rState.freq.toFixed(2) + ' Hz</strong></span>' +
            '<input id="recon-freq-slider" class="echo-angle-slider recon-range" type="range" min="1.00" max="6.00" step="0.05" value="' + rState.freq.toFixed(2) + '" aria-label="Carrier frequency">' +
          '</label>' +
          '<label id="recon-ctrl-amp" class="recon-slider-cell">' +
            '<span class="recon-slider-meta"><span>Amplitude</span><strong id="recon-val-amp">' + Math.round(rState.amp) + '%</strong></span>' +
            '<input id="recon-amp-slider" class="echo-angle-slider recon-range" type="range" min="20" max="100" step="1" value="' + Math.round(rState.amp) + '" aria-label="Signal amplitude">' +
          '</label>' +
          '<label id="recon-ctrl-phase" class="recon-slider-cell">' +
            '<span class="recon-slider-meta"><span>Phase</span><strong id="recon-val-phase">' + Math.round(rState.phase) + '°</strong></span>' +
            '<input id="recon-phase-slider" class="echo-angle-slider recon-range" type="range" min="0" max="360" step="1" value="' + Math.round(rState.phase) + '" aria-label="Wave phase shift">' +
          '</label>' +
        '</div>' +
        '<div class="echo-meter-track echo-scan-track"><i id="recon-lock-fill" style="width:0%"></i></div>' +
      '</div>';
  }

  return '<div class="contact-minigame-takeover" role="dialog" aria-modal="true" aria-label="' + portEscape(puzzleLabels[mode] + ' · ' + (patrol ? 'Patrol' : signal.name)) + '">' +
    (photo ? '<div class="contact-takeover-bg" aria-hidden="true" style="background-image:url(\'' + photo + '\')"></div>' : '') +
    '<div class="scan-console contact-puzzle contact-takeover-shell contact-puzzle-' + mode + '" data-contact-mode="' + mode + '">' +
      '<header class="scan-head contact-takeover-head">' +
        (photo ? '<img class="contact-takeover-thumb" src="' + photo + '" alt="" referrerpolicy="no-referrer" onerror="this.hidden=true">' : '') +
        '<div class="contact-takeover-title">' +
          '<h3>' + puzzleLabels[mode] + '</h3>' +
          '<p>' + portEscape((patrol ? 'Patrol intercept' : signal.name) + ' · ' + subtitle) + '</p>' +
        '</div>' +
        '<strong id="contact-head-status" class="contact-head-status">' + statusReadout + '</strong>' +
        debugSkip +
        '<button type="button" class="contact-takeover-close" data-action="puzzle-close" data-value="" aria-label="Exit scanner" title="Exit scanner (Esc)">×</button>' +
      '</header>' +
      '<div class="contact-takeover-body">' +
        '<div class="contact-scope-stage">' + stageMarkup + '</div>' +
        '<div class="contact-takeover-dock">' +
          dockMarkup +
          '<p id="puzzle-status" class="scan-status" role="status"></p>' +
        '</div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function wireContactPuzzle(star) {
  const canvas = $('contact-puzzle-canvas');
  if (!canvas || canvas.dataset.wired) return;
  canvas.dataset.wired = '1';
  const panel = canvas.closest('.contact-puzzle');
  const mode = canvas.dataset.contactMode;
  const isPatrol = canvas.dataset.patrol === '1';
  const signalId = canvas.dataset.signalId;
  const signal = isPatrol
    ? F.patrolSignal(star)
    : F.systemSignals(state.seed,worldStore.surveyed(state.seed,star)).find(s => s.id === signalId);
  if (!signal) return;
  const task = F.signalPuzzle(state.seed, signal);
  const context = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const onEsc = event => {
    if (!canvas.isConnected) { window.removeEventListener('keydown', onEsc); return; }
    if (event.key === 'Escape') {
      event.preventDefault();
      window.removeEventListener('keydown', onEsc);
      puzzleAction('puzzle-close', '');
    }
  };
  window.addEventListener('keydown', onEsc);

  const withAlpha = (color, alpha) => {
    const hex = color?.match(/^#([0-9a-f]{6})$/i)?.[1];
    if (!hex) return color;
    const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  };

  const readPalette = () => {
    const style = getComputedStyle(panel);
    const panAccent = style.getPropertyValue('--pan-accent').trim();
    const panHeading = style.getPropertyValue('--pan-heading').trim();
    const panMuted = style.getPropertyValue('--pan-muted').trim();
    const panWell = style.getPropertyValue('--pan-canvas-well').trim();
    const panScaleCool = style.getPropertyValue('--pan-scale-cool').trim();
    if (panAccent) {
      return {
        bg: panWell || '#090806',
        grid: withAlpha(panMuted || panAccent, .14),
        axis: withAlpha(panAccent, .26),
        accent: panAccent,
        second: panScaleCool || panMuted || panHeading,
        good: panHeading || panAccent,
        bad: '#ff7066',
        hud: panMuted || panAccent,
        isPanoramic: true,
      };
    }
    return {
      bg: '#08111f',
      grid: 'rgba(130, 174, 224, 0.13)',
      axis: 'rgba(130, 174, 224, 0.28)',
      accent: '#85dfcc',
      second: '#ffc68c',
      good: '#d6fff4',
      bad: '#ff7b7b',
      hud: '#a5b0c6',
      isPanoramic: false,
    };
  };

  if (mode === 'triangulate') {
    const attempt = puzzle;
    ProbeTriangulation.mount({
      canvas, task, signal, attempt, readPalette,
      onDispose: () => window.removeEventListener('keydown', onEsc),
      onSolve: async proof => {
        if (puzzle !== attempt || attempt.id !== signal.id) return;
        await puzzleAction('probe-answer', proof);
        return puzzle !== attempt;
      },
    });
    return;
  }

  if (mode === 'echo') {
    const slider = $('echo-angle-slider');
    const headingOut = $('echo-heading-out');
    const scanFill = $('echo-scan-fill');
    const headStatus = $('contact-head-status');
    let dragging = false;
    let lastStamp = 0;
    let lastSoundAt = 0;
    let lockSubmitted = false;

    // Automatic periodic sonar ping & hold-to-scan parameters
    const PING_INTERVAL = 2.6;
    const PING_DURATION = 1.15;
    const ECHO_PERSIST = 2.35;
    const CONTACT_RING = .68;
    const LOCK_TOLERANCE_DEG = 16;
    const SCAN_HOLD_SECONDS = 1.45/F.modules.condition(state,'scanner').factor;

    const stage = (puzzle?.locks ?? []).length;
    if (puzzle.angleDeg === undefined) puzzle.angleDeg = (puzzle.bearing ?? 0) * 45;
    if (puzzle.sonarStage !== stage) {
      puzzle.sonarStage = stage;
      puzzle.sonarPingAt = 0;
      puzzle.sonarEchoAt = 0;
      puzzle.sonarEchoChime = false;
      puzzle.scanCharge = 0;
    }

    const angleDeltaDeg = (a, b) => {
      const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
      return d;
    };

    const setAngleLive = deg => {
      if (!puzzle || (puzzle.mode !== 'contact' && puzzle.mode !== 'patrol')) return;
      const clamped = Math.max(0, Math.min(360, deg));
      puzzle.angleDeg = clamped;
      puzzle.bearing = Math.round((clamped % 360) / 45) % 8;
      if (slider && Math.abs(Number(slider.value) - clamped) >= .5) {
        slider.value = String(Math.round(clamped));
      }
    };

    if (slider) {
      slider.addEventListener('input', () => {
        FlightAudio.unlock();
        setAngleLive(Number(slider.value));
      });
    }

    const pointerToAngle = event => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dx = event.clientX - (rect.left + rect.width * .5);
      const dy = event.clientY - (rect.top + rect.height * .5);
      if (Math.hypot(dx, dy) < 14) return;
      const rad = Math.atan2(dy, dx) + Math.PI / 2;
      const deg = (((rad * 180 / Math.PI) % 360) + 360) % 360;
      setAngleLive(deg);
    };

    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      FlightAudio.unlock();
      dragging = true;
      canvas.setPointerCapture?.(event.pointerId);
      pointerToAngle(event);
    });
    canvas.addEventListener('pointermove', event => { if (dragging) pointerToAngle(event); });
    const stopDrag = event => {
      if (!dragging) return;
      dragging = false;
      if (event?.pointerId != null) { try { canvas.releasePointerCapture?.(event.pointerId); } catch {} }
    };
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);

    const onEchoKey = event => {
      if (!canvas.isConnected) { window.removeEventListener('keydown', onEchoKey); return; }
      if (event.target?.matches?.('input:not(#echo-angle-slider), textarea, select')) return;
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
        event.preventDefault();
        FlightAudio.unlock();
        setAngleLive(((puzzle.angleDeg ?? 0) - 8 + 360) % 360);
      } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
        event.preventDefault();
        FlightAudio.unlock();
        setAngleLive(((puzzle.angleDeg ?? 0) + 8) % 360);
      }
    };
    window.addEventListener('keydown', onEchoKey);

    // Subtle static deep-space clutter dots illuminated as pings sweep past
    const clutter = [];
    let cSeed = (Number(state.seed) || 31) ^ 0x4a2f19;
    for (let i = 0; i < 34; i++) {
      cSeed = Math.imul(cSeed ^ (i * 19 + 5), 2246822519);
      const a = ((cSeed >>> 0) % 6283) / 1000;
      cSeed = Math.imul(cSeed ^ 0x9e3779b9, 3266489917);
      const d = .20 + ((cSeed >>> 0) % 1000) / 1000 * .96;
      clutter.push({ a, d });
    }

    const tick = stamp => {
      if (!canvas.isConnected) return;
      const now = stamp / 1000;
      const dt = lastStamp ? Math.min(.08, Math.max(0, now - lastStamp)) : .016;
      lastStamp = now;

      const ratio = devicePixelRatio || 1;
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const pal = readPalette();
      const locks = puzzle?.locks ?? [];
      const targetBearing = task.bearings[locks.length] ?? task.bearings[0];
      const targetDeg = targetBearing * 45;
      const curDeg = puzzle?.angleDeg ?? 0;
      const errDeg = angleDeltaDeg(curDeg, targetDeg);
      const onTarget = errDeg <= LOCK_TOLERANCE_DEG;
      const proximity = Math.max(0, 1 - errDeg / 90);

      // Automatic periodic submarine sonar ping
      if (!puzzle.sonarPingAt || now - puzzle.sonarPingAt >= PING_INTERVAL) {
        puzzle.sonarPingAt = now;
        puzzle.sonarEchoAt = reducedMotion ? now : now + PING_DURATION * (CONTACT_RING / 1.15);
        puzzle.sonarEchoChime = false;
      }
      const pingAge = now - puzzle.sonarPingAt;
      const pingFrac = pingAge >= 0 && pingAge < PING_DURATION ? pingAge / PING_DURATION : -1;
      const echoAge = puzzle.sonarEchoAt ? now - puzzle.sonarEchoAt : -1;
      const echoAlpha = echoAge >= 0 && echoAge < ECHO_PERSIST
        ? Math.pow(1 - echoAge / ECHO_PERSIST, 1.3)
        : 0;

      if (echoAge >= 0 && echoAge < .18 && !puzzle.sonarEchoChime) {
        puzzle.sonarEchoChime = true;
        FlightAudio.play('tune', onTarget ? 96 : 62);
      }

      // Hold-to-scan lock accumulation while listening cone stays aligned on contact
      let charge = puzzle.scanCharge ?? 0;
      if (!lockSubmitted) {
        if (onTarget) {
          charge = Math.min(1, charge + dt / SCAN_HOLD_SECONDS);
          if (now - lastSoundAt > .24) {
            lastSoundAt = now;
            FlightAudio.play('tune', Math.round(62 + charge * 36));
          }
        } else {
          charge = Math.max(0, charge - dt * .42);
        }
        puzzle.scanCharge = charge;
        if (charge >= 1) {
          lockSubmitted = true;
          FlightAudio.play('lock');
          puzzleAction('echo-lock', String(targetBearing));
          return;
        }
      }

      const scanPct = Math.round(charge * 100);
      const snapIdx = Math.round((((curDeg % 360) + 360) % 360) / 45) % 8;
      if (headingOut) {
        headingOut.textContent = String(Math.round(curDeg) % 360).padStart(3, '0') + '° ' + compass[snapIdx] +
          (onTarget ? ' · SCANNING ' + scanPct + '%' : ' · Scan ' + scanPct + '%');
      }
      if (scanFill) scanFill.style.width = scanPct + '%';
      if (headStatus) headStatus.textContent = onTarget ? 'Scanning ' + scanPct + '%' : 'Fix ' + locks.length + '/2';
      panel.dataset.echoLock = onTarget ? '1' : '0';

      const cx = w * .5;
      const cy = h * .5;
      const R = Math.max(34 * ratio, Math.min(w * .34, h * .37));
      const fSize = Math.max(10, Math.min(13, Math.round(h * .045)));
      const mono = '600 ' + fSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      const beamColor = onTarget ? pal.good : pal.accent;

      // Dark submarine phosphor background
      context.fillStyle = pal.bg;
      context.fillRect(0, 0, w, h);
      const vig = context.createRadialGradient(cx, cy, R * .08, cx, cy, Math.max(w, h) * .68);
      vig.addColorStop(0, withAlpha(beamColor, onTarget ? .11 : .05));
      vig.addColorStop(1, 'rgba(0, 0, 0, .58)');
      context.fillStyle = vig;
      context.fillRect(0, 0, w, h);

      // Concentric range rings + panoramic wing rings
      context.save();
      context.strokeStyle = pal.grid;
      context.lineWidth = Math.max(1, ratio);
      for (const mult of [.33, .66, 1, 1.38, 1.78, 2.2]) {
        context.globalAlpha = mult > 1 ? .42 : 1;
        context.beginPath();
        context.arc(cx, cy, R * mult, 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = 1;

      // 8 azimuth radials + compass labels
      context.font = mono;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + i * (Math.PI / 4);
        context.strokeStyle = pal.grid;
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        context.stroke();
        const labelR = R + fSize * 1.15;
        context.fillStyle = i === snapIdx ? beamColor : pal.hud;
        context.globalAlpha = i === snapIdx ? 1 : .72;
        context.fillText(compass[i], cx + Math.cos(a) * labelR, cy + Math.sin(a) * labelR);
      }
      context.globalAlpha = 1;
      context.restore();

      // Subtle clutter flecks illuminated as the automatic ping ring sweeps over them
      if (pingFrac >= 0) {
        const waveR = pingFrac * R * 1.15;
        context.save();
        for (const c of clutter) {
          const cr = c.d * R;
          const delta = Math.abs(waveR - cr);
          if (delta < 14 * ratio) {
            context.fillStyle = pal.hud;
            context.globalAlpha = (1 - delta / (14 * ratio)) * .32;
            context.beginPath();
            context.arc(cx + Math.cos(c.a) * cr, cy + Math.sin(c.a) * cr, 1.8 * ratio, 0, Math.PI * 2);
            context.fill();
          }
        }
        context.restore();
      }

      // First locked bearing dashed reference vector
      if (locks.length) {
        const la = -Math.PI / 2 + locks[0] * (Math.PI / 4);
        context.save();
        context.strokeStyle = pal.good;
        context.globalAlpha = .72;
        context.lineWidth = 1.8 * ratio;
        context.setLineDash([5 * ratio, 4 * ratio]);
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(cx + Math.cos(la) * R, cy + Math.sin(la) * R);
        context.stroke();
        context.restore();
      }

      // Continuous smooth directional listening cone
      const aimAngle = -Math.PI / 2 + (curDeg * Math.PI / 180);
      const coneHalf = (LOCK_TOLERANCE_DEG * Math.PI) / 180;
      context.save();
      context.beginPath();
      context.moveTo(cx, cy);
      context.arc(cx, cy, R, aimAngle - coneHalf, aimAngle + coneHalf);
      context.closePath();
      const beamGrad = context.createRadialGradient(cx, cy, 4 * ratio, cx, cy, R);
      beamGrad.addColorStop(0, withAlpha(beamColor, onTarget ? (.24 + charge * .22) : .18));
      beamGrad.addColorStop(1, withAlpha(beamColor, onTarget ? (.08 + charge * .10) : .03));
      context.fillStyle = beamGrad;
      context.fill();

      context.strokeStyle = beamColor;
      context.lineWidth = (onTarget ? 2.4 : 1.7) * ratio;
      context.shadowColor = beamColor;
      context.shadowBlur = (onTarget ? 14 : 6) * ratio;
      context.beginPath();
      context.moveTo(cx, cy);
      context.lineTo(cx + Math.cos(aimAngle) * R, cy + Math.sin(aimAngle) * R);
      context.stroke();

      // Scan-lock charging arc sweeping along the outer rim of the cone while holding on target
      if (charge > .01) {
        context.strokeStyle = pal.good;
        context.lineWidth = 3.2 * ratio;
        context.shadowColor = pal.good;
        context.shadowBlur = 14 * ratio;
        const arcSpan = coneHalf * 2 * charge;
        context.beginPath();
        context.arc(cx, cy, R * CONTACT_RING, aimAngle - arcSpan * .5, aimAngle + arcSpan * .5);
        context.stroke();
      }
      context.restore();

      // Automatic outgoing submarine sonar wavefront ring
      if (pingFrac >= 0) {
        const waveR = pingFrac * R * 1.15;
        const fade = Math.pow(1 - pingFrac, .85);
        context.save();
        context.strokeStyle = pal.accent;
        context.globalAlpha = fade * .86;
        context.lineWidth = (2.5 - pingFrac * 1.1) * ratio;
        context.shadowColor = pal.accent;
        context.shadowBlur = 14 * ratio;
        context.beginPath();
        context.arc(cx, cy, waveR, 0, Math.PI * 2);
        context.stroke();
        if (waveR > 12 * ratio) {
          context.globalAlpha = fade * .22;
          context.lineWidth = 6 * ratio;
          context.shadowBlur = 0;
          context.beginPath();
          context.arc(cx, cy, waveR - 5 * ratio, 0, Math.PI * 2);
          context.stroke();
        }
        context.restore();
      }

      // Returning ECHO BOUNCE ARC from the hidden contact (also stays faintly lit while actively scanning)
      const contactVis = Math.max(echoAlpha, onTarget ? (.35 + charge * .65) : 0);
      if (contactVis > .01) {
        const tAngle = -Math.PI / 2 + targetBearing * (Math.PI / 4);
        const contactDist = R * CONTACT_RING;
        const ex = cx + Math.cos(tAngle) * contactDist;
        const ey = cy + Math.sin(tAngle) * contactDist;
        const echoCol = onTarget ? pal.good : pal.accent;

        context.save();
        context.strokeStyle = echoCol;
        context.globalAlpha = contactVis * .95;
        context.lineWidth = (3.2 + (onTarget ? 1.2 : 0)) * ratio;
        context.shadowColor = echoCol;
        context.shadowBlur = 16 * ratio;
        context.lineCap = 'round';
        context.beginPath();
        context.arc(cx, cy, contactDist, tAngle - .16, tAngle + .16);
        context.stroke();

        context.fillStyle = pal.good;
        context.globalAlpha = contactVis * .9;
        context.beginPath();
        context.arc(ex, ey, (4 + charge * 2.5) * ratio, 0, Math.PI * 2);
        context.fill();

        // Radial scan-charge ring right around the contact while holding steady
        if (charge > .02) {
          context.strokeStyle = pal.good;
          context.lineWidth = 2.4 * ratio;
          context.globalAlpha = .95;
          context.beginPath();
          context.arc(ex, ey, 13 * ratio, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge);
          context.stroke();
        }

        // Reverse acoustic bounce ripples when the ping first hits
        if (!reducedMotion && echoAge >= 0 && echoAge < 1.3) {
          for (let rIdx = 0; rIdx < 2; rIdx++) {
            const rp = (echoAge - rIdx * .22) / .95;
            if (rp > 0 && rp < 1) {
              context.strokeStyle = echoCol;
              context.globalAlpha = (1 - rp) * .62;
              context.lineWidth = 1.5 * ratio;
              context.shadowBlur = 6 * ratio;
              context.beginPath();
              context.arc(ex, ey, (6 + rp * R * .35), 0, Math.PI * 2);
              context.stroke();
            }
          }
        }
        context.restore();
      }

      // Wide panoramic Port & Starboard Hydrophone Oscilloscope Wings
      if (w > R * 2.8) {
        const wingW = Math.min(130 * ratio, (w * .5 - R - 38 * ratio));
        if (wingW > 42 * ratio) {
          const drawWing = side => {
            const x0 = side < 0 ? 14 * ratio : w - 14 * ratio - wingW;
            const yTop = h * .20;
            const yH = h * .60;
            const ampScale = (3.5 + proximity * 14 + echoAlpha * 9 + charge * 10) * ratio;
            context.save();
            context.strokeStyle = pal.grid;
            context.lineWidth = Math.max(1, ratio);
            context.strokeRect(x0, yTop, wingW, yH);
            const midX = x0 + wingW * .5;
            context.beginPath(); context.moveTo(midX, yTop); context.lineTo(midX, yTop + yH); context.stroke();
            context.strokeStyle = onTarget ? pal.good : pal.accent;
            context.globalAlpha = .74;
            context.lineWidth = 1.4 * ratio;
            context.beginPath();
            const steps = 42;
            for (let s = 0; s <= steps; s++) {
              const u = s / steps;
              const py = yTop + u * yH;
              const env = Math.sin(u * Math.PI);
              const wave = Math.sin(u * 22 + now * (4.5 + proximity * 5) + side) * Math.cos(u * 9 - now * 2.4);
              const px = midX + wave * ampScale * env;
              if (s === 0) context.moveTo(px, py);
              else context.lineTo(px, py);
            }
            context.stroke();
            context.font = mono;
            context.fillStyle = pal.hud;
            context.globalAlpha = .68;
            context.textAlign = 'center';
            context.textBaseline = 'bottom';
            context.fillText(side < 0 ? 'PORT' : 'STBD', midX, yTop - 4 * ratio);
            context.restore();
          };
          drawWing(-1);
          drawWing(1);
        }
      }

      // Ship transducer core at center
      context.save();
      context.fillStyle = pal.bg;
      context.strokeStyle = beamColor;
      context.lineWidth = 2 * ratio;
      context.shadowColor = beamColor;
      context.shadowBlur = 8 * ratio;
      context.beginPath();
      context.arc(cx, cy, 6 * ratio, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.restore();

      // Short corner status labels
      context.save();
      context.font = mono;
      context.fillStyle = pal.hud;
      context.globalAlpha = .82;
      context.textAlign = 'left';
      context.textBaseline = 'top';
      context.fillText('AUTO-PING SONAR', 12 * ratio, 8 * ratio);
      context.textAlign = 'right';
      context.fillStyle = onTarget ? pal.good : (echoAlpha > .08 ? pal.accent : pal.hud);
      context.fillText(onTarget ? 'HOLD TO SCAN ' + scanPct + '%' : (echoAlpha > .08 ? 'ECHO DETECTED' : 'LISTENING'), w - 12 * ratio, 8 * ratio);
      context.restore();

      if (!reducedMotion) {
        context.fillStyle = 'rgba(0, 0, 0, 0.11)';
        const step = Math.max(2, Math.round(3 * ratio));
        for (let sy = 0; sy < h; sy += step) context.fillRect(0, sy, w, Math.max(1, Math.round(ratio * .6)));
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return;
  }

  // Mode: reconstruct — Dual-Trace Wave Phase Oscilloscope
  const tgt = reconTargetFor(state.seed, signal.id);
  puzzle.recon ??= { freq: tgt.initFreq, amp: tgt.initAmp, phase: tgt.initPhase };
  const rState = puzzle.recon;
  const freqSlider = $('recon-freq-slider');
  const ampSlider = $('recon-amp-slider');
  const phaseSlider = $('recon-phase-slider');
  const freqValEl = $('recon-val-freq');
  const ampValEl = $('recon-val-amp');
  const phaseValEl = $('recon-val-phase');
  const freqCtrlEl = $('recon-ctrl-freq');
  const ampCtrlEl = $('recon-ctrl-amp');
  const phaseCtrlEl = $('recon-ctrl-phase');
  const cohOutEl = $('recon-coh-out');
  const lockFillEl = $('recon-lock-fill');
  const hintEl = $('recon-hint-text');
  const headStatusEl = $('contact-head-status');

  let lockCharge = 0;
  let solved = false;
  let lastStamp = 0;
  let draggingWave = false;
  let dragStart = null;

  const waveEval = (u, freq, ampPct, phaseDeg, scroll) => {
    const ph = (phaseDeg * Math.PI) / 180;
    const base = Math.sin(u * Math.PI * 2 * freq + ph - scroll);
    const overtone = Math.sin(u * Math.PI * 4 * freq + ph * 2 - scroll * 2 + 0.6) * tgt.harmonic;
    return ((base + overtone) / (1 + tgt.harmonic)) * (ampPct / 100);
  };

  const phaseDeltaDeg = (a, b) => {
    const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
    return d;
  };

  const computeMatch = () => {
    const fErr = Math.abs(rState.freq - tgt.freq);
    const aErr = Math.abs(rState.amp - tgt.amp);
    const pErr = phaseDeltaDeg(rState.phase, tgt.phase);
    const fScore = Math.max(0, 1 - fErr / 1.15);
    const aScore = Math.max(0, 1 - aErr / 36);
    const pScore = Math.max(0, 1 - pErr / 88);
    // Weighted coherence combines waveform shape correlation with exact parameter alignment
    const coh = Math.round(Math.min(1, fScore * 0.44 + aScore * 0.24 + pScore * 0.32) * 100);
    return {
      coh,
      fLocked: fErr <= 0.16,
      aLocked: aErr <= 6,
      pLocked: pErr <= 13,
      allLocked: coh >= 94 && fErr <= 0.2 && aErr <= 8 && pErr <= 16,
    };
  };

  const syncSliders = () => {
    if (freqSlider && document.activeElement !== freqSlider) freqSlider.value = rState.freq.toFixed(2);
    if (ampSlider && document.activeElement !== ampSlider) ampSlider.value = String(Math.round(rState.amp));
    if (phaseSlider && document.activeElement !== phaseSlider) phaseSlider.value = String(Math.round(rState.phase));
    if (freqValEl) freqValEl.textContent = rState.freq.toFixed(2) + ' Hz';
    if (ampValEl) ampValEl.textContent = Math.round(rState.amp) + '%';
    if (phaseValEl) phaseValEl.textContent = String(Math.round(rState.phase) % 360).padStart(3, '0') + '°';
  };

  freqSlider?.addEventListener('input', () => {
    FlightAudio.unlock();
    rState.freq = Number(freqSlider.value);
    if (freqValEl) freqValEl.textContent = rState.freq.toFixed(2) + ' Hz';
  });
  ampSlider?.addEventListener('input', () => {
    FlightAudio.unlock();
    rState.amp = Number(ampSlider.value);
    if (ampValEl) ampValEl.textContent = Math.round(rState.amp) + '%';
  });
  phaseSlider?.addEventListener('input', () => {
    FlightAudio.unlock();
    rState.phase = Number(phaseSlider.value);
    if (phaseValEl) phaseValEl.textContent = String(Math.round(rState.phase) % 360).padStart(3, '0') + '°';
  });

  // Direct canvas drag: horizontal adjusts Phase, vertical adjusts Amplitude; scroll wheel adjusts Frequency
  canvas.addEventListener('pointerdown', event => {
    if (solved) return;
    FlightAudio.unlock();
    draggingWave = true;
    dragStart = { x: event.clientX, y: event.clientY, phase: rState.phase, amp: rState.amp };
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!draggingWave || !dragStart || solved) return;
    const rect = canvas.getBoundingClientRect();
    const dx = event.clientX - dragStart.x;
    const dy = dragStart.y - event.clientY;
    rState.phase = (((dragStart.phase + (dx / Math.max(160, rect.width)) * 360) % 360) + 360) % 360;
    rState.amp = Math.max(20, Math.min(100, dragStart.amp + (dy / Math.max(120, rect.height)) * 85));
    syncSliders();
  });
  const endWaveDrag = () => { draggingWave = false; dragStart = null; };
  canvas.addEventListener('pointerup', endWaveDrag);
  canvas.addEventListener('pointercancel', endWaveDrag);
  canvas.addEventListener('wheel', event => {
    if (solved) return;
    event.preventDefault();
    FlightAudio.unlock();
    const step = event.deltaY < 0 ? 0.05 : -0.05;
    rState.freq = Math.max(1, Math.min(6, Math.round((rState.freq + step) * 20) / 20));
    syncSliders();
  }, { passive: false });

  const tick = stamp => {
    if (!canvas.isConnected) return;
    const dt = lastStamp ? Math.min(0.1, (stamp - lastStamp) / 1000) : 0.016;
    lastStamp = stamp;
    const now = stamp / 1000;
    const ratio = devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const pal = readPalette();
    const match = computeMatch();

    if (!solved) {
      if (match.allLocked) {
        lockCharge = Math.min(1, lockCharge + dt / 0.85);
        if (lockCharge >= 1) {
          solved = true;
          FlightAudio.play('lock');
          setTimeout(() => puzzleAction('probe-answer', String(task.answer)), 140);
        }
      } else {
        lockCharge = Math.max(0, lockCharge - dt * 0.9);
      }
    }

    const lockPct = Math.round(lockCharge * 100);
    if (freqCtrlEl) freqCtrlEl.classList.toggle('is-locked', match.fLocked);
    if (ampCtrlEl) ampCtrlEl.classList.toggle('is-locked', match.aLocked);
    if (phaseCtrlEl) phaseCtrlEl.classList.toggle('is-locked', match.pLocked);
    if (panel) panel.dataset.reconLock = match.allLocked ? '1' : '0';
    if (cohOutEl) cohOutEl.textContent = 'COH ' + match.coh + '% · LOCK ' + lockPct + '%';
    if (lockFillEl) lockFillEl.style.width = lockPct + '%';
    if (headStatusEl) headStatusEl.textContent = solved ? 'Decoded' : match.allLocked ? 'Locking ' + lockPct + '%' : 'COH ' + match.coh + '%';
    if (hintEl) {
      hintEl.textContent = solved
        ? 'Signal reconstructed · Decoding payload…'
        : match.allLocked
          ? 'Phase coherence achieved · Holding lock…'
          : 'Match dashed reference wave · Drag scope or use sliders below';
    }

    // Background & oscilloscope glow
    context.fillStyle = pal.bg;
    context.fillRect(0, 0, w, h);
    const midY = h * 0.5;
    const ampPx = h * 0.36;
    const padX = Math.max(16 * ratio, w * 0.035);
    const spanW = w - padX * 2;
    const scroll = reducedMotion ? 0 : now * 1.15;

    const vig = context.createRadialGradient(w * 0.5, midY, h * 0.08, w * 0.5, midY, Math.max(w, h) * 0.72);
    vig.addColorStop(0, withAlpha(match.allLocked ? pal.good : pal.accent, match.allLocked ? 0.12 : 0.06));
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.52)');
    context.fillStyle = vig;
    context.fillRect(0, 0, w, h);

    // Calibrated graticule grid
    context.strokeStyle = pal.grid;
    context.lineWidth = Math.max(1, ratio * 0.85);
    for (const frac of [0.16, 0.33, 0.5, 0.67, 0.84]) {
      const gy = Math.round(h * frac) + 0.5;
      context.beginPath();
      context.moveTo(padX, gy);
      context.lineTo(w - padX, gy);
      context.stroke();
    }
    for (let c = 0; c <= 8; c++) {
      const gx = Math.round(padX + (spanW * c) / 8) + 0.5;
      context.beginPath();
      context.moveTo(gx, h * 0.1);
      context.lineTo(gx, h * 0.9);
      context.stroke();
    }

    // Center zero axis
    context.strokeStyle = pal.axis;
    context.lineWidth = Math.max(1, ratio);
    context.beginPath();
    context.moveTo(padX, Math.round(midY) + 0.5);
    context.lineTo(w - padX, Math.round(midY) + 0.5);
    context.stroke();

    // Sample both target and player waves
    const samples = 180;
    const tgtPts = new Array(samples + 1);
    const usrPts = new Array(samples + 1);
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const x = padX + u * spanW;
      tgtPts[i] = [x, midY - waveEval(u, tgt.freq, tgt.amp, tgt.phase, scroll) * ampPx];
      usrPts[i] = [x, midY - waveEval(u, rState.freq, rState.amp, rState.phase, scroll) * ampPx];
    }

    // Interference band fill between target and live traces
    context.save();
    context.beginPath();
    for (let i = 0; i <= samples; i++) {
      if (i === 0) context.moveTo(tgtPts[i][0], tgtPts[i][1]);
      else context.lineTo(tgtPts[i][0], tgtPts[i][1]);
    }
    for (let i = samples; i >= 0; i--) {
      context.lineTo(usrPts[i][0], usrPts[i][1]);
    }
    context.closePath();
    context.fillStyle = withAlpha(match.allLocked ? pal.good : pal.accent, match.allLocked ? 0.16 : 0.085);
    context.fill();
    context.restore();

    // Target reference waveform (bright dashed phosphor trace)
    context.save();
    context.strokeStyle = withAlpha(pal.second || pal.hud, match.allLocked ? 0.55 : 0.78);
    context.lineWidth = 2.0 * ratio;
    context.setLineDash([7 * ratio, 5 * ratio]);
    context.beginPath();
    for (let i = 0; i <= samples; i++) {
      if (i === 0) context.moveTo(tgtPts[i][0], tgtPts[i][1]);
      else context.lineTo(tgtPts[i][0], tgtPts[i][1]);
    }
    context.stroke();
    context.setLineDash([]);
    context.restore();

    // Live player synth waveform (glowing solid trace)
    const liveColor = match.allLocked ? pal.good : pal.accent;
    context.save();
    context.strokeStyle = liveColor;
    context.lineWidth = (match.allLocked ? 3.2 : 2.5) * ratio;
    context.shadowColor = liveColor;
    context.shadowBlur = (match.allLocked ? 18 : 11) * ratio;
    context.beginPath();
    for (let i = 0; i <= samples; i++) {
      if (i === 0) context.moveTo(usrPts[i][0], usrPts[i][1]);
      else context.lineTo(usrPts[i][0], usrPts[i][1]);
    }
    context.stroke();
    context.restore();

    // Crisp non-overlapping scope corner labels
    const fSize = Math.max(10, Math.min(13, Math.round(Math.min(w, h) * 0.036)));
    context.font = '600 ' + fSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    context.textBaseline = 'top';
    context.textAlign = 'left';
    context.fillStyle = pal.hud;
    context.globalAlpha = 0.76;
    context.fillText('--- REF TRACE   ── LIVE SYNTH', padX, 8 * ratio);
    context.textAlign = 'right';
    context.fillStyle = match.allLocked ? pal.good : pal.hud;
    context.globalAlpha = match.allLocked ? 0.96 : 0.78;
    context.fillText(
      solved ? 'DECODED' : match.allLocked ? 'PHASE LOCK ' + lockPct + '%' : 'COHERENCE ' + match.coh + '%',
      w - padX,
      8 * ratio
    );
    context.globalAlpha = 1;

    if (!reducedMotion) {
      context.fillStyle = 'rgba(0, 0, 0, 0.11)';
      const step = Math.max(2, Math.round(3 * ratio));
      for (let sy = 0; sy < h; sy += step) context.fillRect(0, sy, w, Math.max(1, Math.round(ratio * 0.6)));
    }
    requestAnimationFrame(tick);
  };
  syncSliders();
  requestAnimationFrame(tick);
}

function wireEventComplete() {
  const overlay = document.querySelector('.event-complete-takeover');
  if (!overlay || overlay.dataset.wired) return;
  overlay.dataset.wired = '1';
  ContactArt.reportPlate(overlay.querySelector('.report-plate'),completedEvent);
  const primary = overlay.querySelector('.event-complete-actions .primary:not(:disabled)')||overlay.querySelector('.event-complete-actions button:not(:disabled)');
  primary?.focus({ preventScroll: true });
  const onKey = event => {
    if (!overlay.isConnected) { window.removeEventListener('keydown', onKey); return; }
    if (event.key === 'Escape') {
      event.preventDefault();
      window.removeEventListener('keydown', onKey);
      puzzleAction('event-complete-close', '');
    }
  };
  window.addEventListener('keydown', onKey);
}
function planetLogistics(star, planet, atTarget) {
  const availability = { status: '', action: '', founding: false };
  if (!F.landableBody(planet.type)) return availability;
  const home = state.home;
  const hasV2 = typeof FrontierColony !== 'undefined';
  const settledCol = hasV2 && home ? FrontierColony.colonyForPlanet(state, star.id, planet.name) : null;
  if (home?.system === star.id && home.planet === planet.name) {
    const tier = hasV2 && settledCol ? FrontierColony.tierForPop(Math.floor(settledCol.v2?.population || 40)) : null;
    availability.status = tier ? 'Homebase · Tier ' + tier.tier + ' ' + tier.name : 'Homebase';
    if (atTarget && !logistics.docked(state)) {
      availability.action = button('Land at homebase', 'base-dock', '', homeFlightBlock());
    }
  } else if (settledCol) {
    const tier = FrontierColony.tierForPop(Math.floor(settledCol.v2?.population || 40));
    availability.status = 'Colony · Tier ' + tier.tier + ' ' + tier.name;
    availability.action = button('Manage colony', 'base-v2-switch', planet.name);
  } else if (state.clan?.base?.system === star.id && state.clan.base.planet === planet.name) {
    availability.status = 'Clan base · ' + state.clan.name;
    if (atTarget && !FrontierClan.landed(state, state.clan.base)) availability.action = button('Land at clan base', 'clan-base-land', '', state.scoop ? 'Finish fuel collection.' : '');
  } else if (atTarget && !state.battle) {
    if (state.clan?.leader && !state.clan.base) {
      const reason = FrontierClan.foundQuote(state, state.clan, { leader: true }, { members: state.clan.members });
      availability.clanAction = button('Found clan base', 'clan-base-found', planet.name, reason, 'data-world="' + planet.type + '"');
    }
    if (!home) {
      const eligible = !hasV2 || FrontierColony.isEligibleWorld(planet.type);
      const why = homeFlightBlock()
        || (!eligible
          ? planet.type + ' cannot host a Personal Homebase (choose Rocky, Desert, Ocean, Ice, Ammonia terrestrial, Iron, or Earthlike).'
          : '');
      availability.founding = eligible;
      availability.action = button('Found homebase', 'base-found', planet.name, why, 'data-world="' + planet.type + '"');
    } else if (home.system === star.id && hasV2 && FrontierColony.isEligibleWorld(planet.type)) {
      const nextCheck = FrontierColony.nextPlanetStatus(state);
      availability.action = button('Colonize world', 'base-v2-colonize', planet.name, nextCheck.ok ? '' : nextCheck.reason, 'data-world="' + planet.type + '"');
    } else if (home.routes.some(route => route.system === star.id && route.planet === planet.name)) {
      availability.status = 'Trade depot deployed';
    } else if (state.cargo.items.tradeDepot) {
      availability.action = button('Deploy trade depot', 'base-deploy', planet.name,
        home.routes.length >= logistics.level(state, 'trade') ? 'Build an unused trade dock berth.' : '');
    }
  }
  if (availability.clanAction) availability.action += availability.clanAction;
  return availability;
}
function orbitalStat(icon,label,value) {
  return '<div><dt><span aria-hidden="true">'+icon+'</span> '+label+'</dt><dd>'+value+'</dd></div>';
}

function orbitalStats(rows) {
  const entries=rows.filter(Boolean);
  return entries.length?'<dl class="orbital-body-stats">'+entries.join('')+'</dl>':'';
}

function orbitalBodyMeasurements(body,bands,star) {
  const rotation=bodyRotation(star,body);
  const direction=rotation?.rate<0?'Retrograde':'Prograde';
  const km=value=>Math.round(value).toLocaleString('en-US')+' km';
  const measure=orbitalStat;
  return orbitalStats([
    body.diameterKm&&measure('↔','Diameter',km(body.diameterKm)),
    body.massEarth!=null&&measure('◈','Mass',body.massEarth.toLocaleString('en-US',{maximumSignificantDigits:3})+' M⊕'),
    rotation&&measure('↻','Rotation',rotation.locked?
      'Tidally locked to '+(rotation.moon?'planet':'star'):direction+' · '+Math.round(2*Math.PI/Math.abs(rotation.rate))+' s/turn'),
    body.orbitKm&&measure('⟳','Orbital radius',km(body.orbitKm)),
    body.orbitAu&&measure('⟳',body.hostIndex==null?'Orbital radius':'Around '+BinaryOrbits.hostName(body),
      body.orbitAu+' AU'+(body.orbitPeriodDays?' · '+BinaryOrbits.duration(body.orbitPeriodDays):'')),
    ...bands.map(band=>measure('⊚',band.material+' ring',body.diameterKm?
      km(body.diameterKm*(band.radius+band.width/2))+' across':'Diameter unknown')),
  ]);
}

function planetSheet(body,bands,star,typeLabel,events=[]){
  const icon=id=>'<svg aria-hidden="true" class="deck-icon"><use href="deck-icons.svg#'+id+'"></use></svg>';
  const arrow=icon('chevron-right');
  const moons=body.moons??[];
  const local=star.id===state.location&&!state.battle;
  const rings=bands.map(band=>{
    const diameter=body.diameterKm&&Math.round(body.diameterKm*(band.radius+band.width/2));
    return '<span class="planet-band">'+icon('layers')+band.material+' ring'+
      '<span>'+(diameter?'Ø '+diameter.toLocaleString('en-US')+' km':'')+'</span></span>';
  }).join('');
  const ringLink=rings?'<button type="button" class="planet-rings" data-orbital="ring-'+body.key+
    '" title="Scan rings">'+rings+arrow+'</button>':'';
  const contacts=(body.settlements??[]).map(({site,index})=>
    '<button type="button" class="planet-site" data-action="port-contact" data-value="'+index+'"'+
    (local?'':' disabled title="Visit this system to make contact"')+'>'+icon('house')+
    '<span>'+portEscape(site.name)+'</span>'+arrow+'</button>').join('');
  const moonLinks=moons.map((moon,i)=>'<button type="button" data-orbital="'+body.key.replace('body-','moon-')+
    '-'+i+'" title="'+portEscape(orbitalName(star,moon.name))+'" aria-label="View '+portEscape(orbitalName(star,moon.name))+'">'+String.fromCharCode(97+i)+'</button>').join('');
  const satellites=moons.length?'<div class="planet-moons">'+icon('moon')+moons.length+
    (moons.length===1?' moon':' moons')+'<div>'+moonLinks+'</div></div>':'';
  const parent=body.parent?'<button type="button" class="planet-site" data-orbital="body-'+body.key.split('-')[1]+
    '">'+icon('orbit')+'<span>'+portEscape(orbitalName(star,body.parent))+'</span>'+arrow+'</button>':'';
  const scans=events.map(row=>'<button type="button" class="planet-site scan-link" data-orbital-contact="'+portEscape(row.id)+'">'+
    icon('telescope')+'<span>'+portEscape(row.name)+'</span>'+arrow+'</button>').join('');
  const terrain=local&&!flight&&FrontierSurface.course(state,star,body.key);
  const block=terrain&&FrontierSurface.blocked(state);
  const surface=terrain?'<button type="button" class="planet-site scan-link" data-action="explore-surface" data-value="'+body.key+
    '" title="'+(block||'Fly low to record sites. Jump back into orbit to keep the data.')+'"'+(block?' disabled':'')+'>'+
    icon('telescope')+'<span>Explore surface · '+terrain.survey.sites.filter(s=>s.logged).length+'/'+terrain.survey.sites.length+'</span>'+arrow+'</button>':'';
  const links=surface+scans+ringLink+satellites+contacts+parent;
  return '<div class="planet-sheet"><div class="planet-physical"><div class="planet-title"><h3 tabindex="-1">'+
    portEscape(orbitalName(star,body.name))+'</h3><span>'+typeLabel+'</span></div>'+orbitalBodyMeasurements(body,[],star)+'</div>'+
    (links?'<div class="planet-links">'+links+'</div>':'')+'</div>';
}

function saveItinerary(next){
  itinerary=next;
  if(!itineraryStorageKey)return;
  try{
    if(itinerary)localStorage.setItem(itineraryStorageKey,JSON.stringify(itinerary));
    else localStorage.removeItem(itineraryStorageKey);
  }catch{}
}
function jumpBalance(fuel,cost){
  const balance=Math.round((fuel-cost)*10)/10;
  return balance<0?Math.abs(balance)+' short':balance+' left';
}

function routeFuelMarkup(cost){
  if(!Number.isFinite(cost))return '';
  const fuel=shownFuel();
  return '<span class="route-fuel"><span>Fuel cost <b>'+cost+'</b></span>'+
    '<span data-route-cost="'+cost+'" class="'+(fuel<cost?'short':'')+'">'+jumpBalance(fuel,cost)+'</span></span>';
}

// The planner recalculates the remaining legs after every arrival. A home
// route can be a partial plan to a waypoint or a regional transfer.
function routeProgress(){
  if(!itinerary||state.interstice||flight)return '';
  const goal=itinerary.mode==='home'?state.home?.system:itinerary.target;
  const goalName=goal?portEscape(systemName(F.recordAt(state.seed,goal))):'Home';
  const legs=itinerarySteps?.filter(step=>step.kind==='jump')||[];
  const first=itinerarySteps?.[0],next=legs[0];
  const partial=legs.length&&legs.at(-1).id!==goal;
  const progress=!itinerarySteps?'No route':!legs.length?(first?'Refuel':goal===state.location?'Arrived':'Transfer'):
    legs.length+(legs.length===1?' jump':' jumps')+(partial?' to waypoint':' left');
  const prompt=!next?'':first.kind==='scoop'?'Scoop →':first.kind==='refuel'?'Refuel →':'Next';
  const nextName=next&&portEscape(systemName(F.recordAt(state.seed,next.id)??next));
  const select=next&&next.id!==selected?'<button type="button" class="route-next" data-action="select" data-value="'+next.id+
    '" title="Select '+nextName+'"><b>'+prompt+'</b> '+nextName+'</button>':
    '<span class="route-next" title="'+goalName+'"><b>To</b> '+goalName+'</span>';
  return '<div class="route-progress"><button type="button" class="route-goal" popovertarget="itinerary" aria-haspopup="dialog" '+
    'title="View route to '+goalName+'"><b>'+progress+'</b> <span aria-hidden="true">⌃</span></button>'+
    select+'<button type="button" class="route-clear" data-action="clear-path" data-value="" aria-label="Clear planned path" title="Clear planned path">×</button></div>';
}

function destinationDetails(controls){
  if(flight)return '';
  let details='';
  if(controls.beyondRange){
    if(itinerary?.target===selected&&itinerarySteps?.length)return '';
    const hops=Math.ceil(controls.ly/F.range(state));
    details='<span class="route-estimate">'+(Number.isFinite(hops)?'At least '+hops+' jumps':'Out of range')+'</span>';
  }else if(Number.isFinite(controls.fuelCost)){
    details=routeFuelMarkup(controls.fuelCost);
  }
  return '<div class="route-action">'+details+(controls.jump||'')+'</div>';
}
function renderItinerary(star){
  const panel=$('itinerary');
  $('nav-chart-plans').innerHTML=
    '<span class="nav-plan-right">'+button('Plan home','plan-mode','home',state.home?'':'Found a homebase first.','class="nav-plan-home"')+
    '<button type="button" class="nav-chart-galaxy" data-view="atlas" aria-label="Open the galaxy map" title="Galaxy map">MAP</button></span>';
  itinerarySteps=null;
  if(!itinerary){
    if(panel.matches(':popover-open'))panel.hidePopover();
    panel.innerHTML='';
    return;
  }
  const isHome=itinerary.mode==='home';
  const destination=isHome?(state.home?.system&&F.recordAt(state.seed,state.home.system)):F.recordAt(state.seed,itinerary.target);
  const home=isHome?F.planner.homePlan(state):null;
  const steps=itinerarySteps=destination?(isHome?home?.steps:F.planner.plan(state,destination.id)):null;
  let list=!steps?'<p class="detail-note">No known path with this range and fuel. Survey possible fuel stops or change your fit.</p>':
    steps.length?'<ol>'+steps.map(step=>{
      const name=portEscape(systemName(step));
      if(step.kind==='jump')return '<li><b>'+name+'</b> · '+step.ly.toFixed(1)+' ly'+
        '<small>Fuel cost '+step.fuel+' · '+step.left+' left'+(step.depot?' · Refuel available':step.scoop?' · Fuel source known':'')+'</small></li>';
      return '<li>'+(step.kind==='scoop'?(step.scan?'Survey, then collect':'Collect')+' fuel at <b>'+name+'</b> · '+portEscape(step.source):
        'Refuel at <b>'+name+'</b>'+(step.dock?' · Land at homebase':''))+'</li>';
    }).join('')+'</ol>':
        '<p class="detail-note">Already at '+portEscape(home?home.arrival:systemName(destination))+'.</p>';
  if(steps&&home?.instructions)list+='<p class="detail-note">'+portEscape(home.instructions)+'</p>';
  const content='<header><div>Route to <strong>'+portEscape(destination?systemName(destination):'Home')+'</strong></div>'+
    '<button type="button" popovertarget="itinerary" popovertargetaction="hide" aria-label="Close route">×</button></header>'+
    list+button('Clear path','clear-path','');
  panel.innerHTML=content;
}
function closeOrbitalPhoto(){
  orbitalPhoto=null;
  renderChart();
  document.querySelector('[data-photo-open]')?.focus({preventScroll:true});
}

function showDiscoveryCredit(id) {
  if(!serverReady||(!$('system-discovery')&&!$('system-owners')))return;
  const display=({firstFoundBy,firstFoundLegend=false,owners=[],ownedBy=null})=>{
    const credit=$('system-discovery');
    if(credit&&credit.dataset.system===id){
      credit.textContent=firstFoundBy?'First found by: '+firstFoundBy+(firstFoundLegend?' ★':''):'';
      credit.classList.toggle('legend-credit',!!firstFoundLegend);
      credit.title=firstFoundLegend?'Frontier Legend':'';
      credit.hidden=!firstFoundBy;
    }
    const owner=$('system-owners');
    if(owner&&owner.dataset.system===id){
      // One founder per system: show the owning pilot or clan, then any older tenant bases.
      const founder=ownedBy?.clan?'Clan '+ownedBy.clan+' · territory':ownedBy?.pilot||'';
      const tenants=owners.filter(name=>name!==ownedBy?.pilot);
      owner.textContent=[founder,...tenants.map(name=>name+' (tenant)')].filter(Boolean).join(', ');
      owner.closest('.system-owner-row').hidden=!founder&&!tenants.length;
    }
  };
  const cached=discoveryCredits.get(id);
  if(cached){
    display(cached);
    if(Date.now()-cached.at<30000)return;
  }
  if(discoveryRequests.has(id))return;
  const request=FrontierOnline.discovery(id);
  discoveryRequests.set(id,request);
  request.then(data=>{
    discoveryCredits.set(id,{...data,at:Date.now()});
    display(data);
  }).catch(()=>{}).finally(()=>discoveryRequests.delete(id));
}

function homeSystemNameButton(id) {
  const entry=systemNames.get(id);
  if (state.home?.system!==id || (entry && !entry.namedByYou)) return '';
  return button(entry?'Rename home system':'Name home system','open-system-name',id);
}

function openHomeSystemName(id) {
  const record=F.recordAt(state.seed,id);
  if(!record||state.home?.system!==id)return;
  const dialog=document.createElement('dialog');
  dialog.className='pilot-dialog';
  dialog.innerHTML='<form><h2>Name home system</h2><label>System name<input name="systemName" minlength="2" maxlength="40" required></label>'+
    '<p class="pilot-error" role="status"></p><button class="primary" type="submit">Save name</button><button type="button">Cancel</button></form>';
  const form=dialog.querySelector('form');
  form.elements.systemName.value=systemName(record);
  form.querySelector('button[type=button]').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
    event.preventDefault();
    const save=form.querySelector('button[type=submit]');
    save.disabled=true;
    if(await change({type:'name-home-system',target:id,name:form.elements.systemName.value}))dialog.close();
    else if(dialog.open){
      save.disabled=false;
      form.querySelector('[role=status]').textContent=$('feedback').textContent || 'Could not save the system name.';
    }
  };
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
  form.elements.systemName.select();
}

function signalActionError(signal) {
  if(EncounterFlight.supports(signal)){
    if(state.battle)return 'Finish the engagement first.';
    if(state.home?.docked||state.portDock||state.clanDocked)return 'Take off before approaching the contact.';
  }
  const remote=signal.life==='Territorial';
  if(remote&&!logistics.components(state.cargo)[1])return 'A remote probe requires 1 optical glass aboard.';
  return '';
}

function wireOrbitalZoom(canvas,star,photo=null) {
  let frame=0,pinch=null,drag=null,ignoreClickUntil=0;
  canvas.tabIndex=0;
  canvas.setAttribute('aria-description','Scroll or pinch to zoom. Drag to pan when zoomed in. Use plus and minus to zoom, or zero to fit.');
  const camera=()=>photo?(photo.camera??{scale:1,x:0,y:0}):orbitalCameraFor(star.id);
  const positionPhoto=()=>{
    const {scale,x,y}=camera();
    canvas.style.transform='translate('+x*100+'%, '+y*100+'%) scale('+scale+')';
  };
  if(photo)positionPhoto();
  const updateDragState=()=>canvas.classList.toggle('orbital-can-pan',camera().scale>1);
  updateDragState();
  const update=(scale,x,y)=>{
    if(flight)return;
    const bounded=Math.min(2.25,Math.max(photo?1:.7,scale));
    const limit=Math.max(0,(bounded-1)*(photo?.5:.52));
    const clamp=value=>Math.max(-limit,Math.min(limit,value));
    const next={id:star.id,scale:bounded,x:clamp(x),y:clamp(y)};
    const current=camera();
    if(next.scale===current.scale&&next.x===current.x&&next.y===current.y)return;
    if(photo)photo.camera=next;
    else orbitalZoom=next;
    updateDragState();
    if(photo){positionPhoto();return;}
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      if(canvas.isConnected&&!flight)systemArt(star,true);
    });
  };
  const zoom=scale=>update(scale,camera().x,camera().y);
  const startDrag=point=>camera().scale>1
    ? {...camera(),clientX:point.clientX,clientY:point.clientY,moved:false}:null;
  const pan=point=>{
    if(!drag||flight)return false;
    const dx=point.clientX-drag.clientX,dy=point.clientY-drag.clientY;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return false;
    drag.moved=true;
    update(camera().scale,drag.x+dx/canvas.clientWidth,drag.y+dy/canvas.clientHeight);
    canvas.classList.add('orbital-dragging');
    return true;
  };
  const endDrag=()=>{
    if(drag?.moved)ignoreClickUntil=performance.now()+350;
    drag=null;
    canvas.classList.remove('orbital-dragging');
  };
  canvas.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch'||event.button!==0||flight)return;
    drag=startDrag(event);
    if(drag)canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')pan(event);});
  for(const name of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(name,event=>{if(event.pointerType!=='touch')endDrag();});
  }
  canvas.addEventListener('wheel',event=>{
    if(flight||!event.deltaY)return;
    event.preventDefault();
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?120:1);
    zoom(camera().scale*Math.exp(-Math.max(-120,Math.min(120,delta))*.003));
  },{passive:false});
  canvas.addEventListener('keydown',event=>{
    const factor={'+':1.2,'=':1.2,'-':1/1.2,'0':0}[event.key];
    if(factor==null||flight)return;
    event.preventDefault();
    if(factor)zoom(camera().scale*factor);
    else update(1,0,0);
  });
  const span=touches=>Math.hypot(touches[1].clientX-touches[0].clientX,touches[1].clientY-touches[0].clientY);
  canvas.addEventListener('touchstart',event=>{
    if(flight)return;
    if(event.touches.length===1){drag=startDrag(event.touches[0]);return;}
    if(event.touches.length!==2)return;
    endDrag();
    pinch={span:span(event.touches),scale:camera().scale};
    ignoreClickUntil=Infinity;
  },{passive:true});
  canvas.addEventListener('touchmove',event=>{
    if(flight)return;
    if(pinch&&event.touches.length===2){
      event.preventDefault();
      zoom(pinch.scale*span(event.touches)/Math.max(1,pinch.span));
    }else if(event.touches.length===1&&pan(event.touches[0]))event.preventDefault();
  },{passive:false});
  const endTouch=event=>{
    if(event.touches.length>=2)return;
    endDrag();
    if(pinch){
      pinch=null;
      ignoreClickUntil=performance.now()+350;
    }
  };
  canvas.addEventListener('touchend',endTouch);
  canvas.addEventListener('touchcancel',endTouch);
  canvas.addEventListener('click',event=>{
    if(performance.now()<ignoreClickUntil)event.stopImmediatePropagation();
  },true);
}

function orbitalPanFrom(star) {
  const prior=$('system-art');
  const id=prior?.dataset.system;
  if(!id||id===star.id||flight||orbitalPhoto||mirrorArrival?.id===star.id||stellarMotionPreference.matches)return null;
  const from=F.recordAt(state.seed,id);
  if(!from)return null;
  const a=F.worldPoint(from),b=F.worldPoint(star);
  const length=Math.hypot(b.x-a.x,b.y-a.y);
  if(!length)return null;
  const snapshot=document.createElement('canvas');
  snapshot.width=prior.width;
  snapshot.height=prior.height;
  snapshot.getContext('2d').drawImage(prior,0,0);
  return {snapshot,from,x:(b.x-a.x)/length,y:(b.y-a.y)/length};
}

function playOrbitalPan(pan,canvas) {
  if(!pan||!canvas)return;
  const {snapshot,from,x,y}=pan;
  if(!canvas.clientWidth||!canvas.clientHeight)return;
  const sky=document.createElement('canvas');
  sky.className='orbital-pan-sky';
  sky.setAttribute('aria-hidden','true');
  sky.width=Math.ceil(canvas.clientWidth*1.72);
  sky.height=Math.ceil(canvas.clientHeight*1.72);
  const skyCtx=sky.getContext('2d');
  orbitalBackdrop(skyCtx,sky.width,sky.height,from);
  const angle=(x<0?-1:1)*(7+Math.abs(y)*6);
  const offset='translate('+x*23+'%, '+y*20+'%) rotate('+angle+'deg) scale(1.09)';
  const opposite='translate('+x*-23+'%, '+y*-20+'%) rotate('+(-angle)+'deg) scale(1.09)';
  const timing={duration:1640,easing:'cubic-bezier(.38,.02,.22,1)'};
  snapshot.className='orbital-pan-snapshot';
  snapshot.setAttribute('aria-hidden','true');
  canvas.before(sky);
  canvas.after(snapshot);
  sky.animate([{transform:'translate(0,0)'},{transform:'translate('+x*-12+'%, '+y*-12+'%)'}],timing);
  const animation=snapshot.animate([{opacity:1,transform:'none'},{opacity:.84,offset:.34},{opacity:0,transform:opposite}],timing);
  const scene=canvas.parentElement;
  scene.classList.add('orbital-panning');
  const cleanup=()=>{snapshot.remove();sky.remove();scene.classList.remove('orbital-panning');};
  const arrival=canvas.animate([{opacity:.12,transform:offset,maskSize:'100% 100%'},
    {opacity:.88,offset:.55,maskSize:'100% 100%'},{opacity:1,transform:'none',maskSize:'145% 145%'}],timing);
  Promise.allSettled([animation.finished,arrival.finished]).then(cleanup);
}

function setMobilePane(pane) {
  $('chart').dataset.mobilePane=pane;
  for(const control of document.querySelectorAll('.mobile-chart-switch button')){
    control.setAttribute('aria-pressed',String(control.dataset.mobilePane===pane));
  }
  window.scrollTo(0,0);
}
function selectMobilePane(pane){
  setMobilePane(pane);
  renderChart();
}

function renderMobileSystemBar(star,quote,surveyed,identified) {
  const survey=!flight&&!surveyed&&(!quote||!identified&&!F.deepQuote(state,star.id))
    ? '<button type="button" data-mobile-pane="orbit" data-mobile-survey>Survey</button>':'';
  $('mobile-system-bar').innerHTML=survey;
}

function canPreviewMirrorFlare(star){
  return F.debugMode(state)&&star?.id===state.location&&!state.battle&&!state.scoop&&!state.interstice&&
    [star,...(star.companions??[])].some(object=>['Neutron star','Pulsar'].includes(object.type));
}
function debugTeleportButton(star){
  return F.debugMode(state)&&!flight
    ? button('Teleport to','debug-teleport',star.id,F.jumpQuote(state,star.id,true).error)
    : '';
}
function intersticeName(position){
  return position.site?Radio.kinds[position.site.kind][1]:'In-Between';
}
function signalSky(ctx,width,height,site){
  backdrop(ctx,width,height,site.kind==='ancient'?95:450,'signal/'+site.id,site.kind==='ancient'?.29:.12);
}
function paintSignalSite(ctx,width,height,site,time,scale=1){
  const radius=Math.min(width*.34,height*.32)*scale;
  const x=width*.5,y=height*.4;
  ctx.save();
  ctx.translate(x,y);
  if(site.kind==='ancient'){
    // Ghost tracks and empty sockets around the orrery. No central star.
    ctx.save();ctx.rotate(-.16);
    for(let i=0;i<4;i++){
      const a=time*.115/(1+i*.7)+i*2.7;
      const r=radius*(1.16+i*.38);
      ctx.strokeStyle='rgba(232,185,118,'+(.25*scale)+')';
      ctx.lineWidth=.85;
      ctx.beginPath();ctx.ellipse(0,0,r,r*.49,0,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.arc(Math.cos(a)*r,Math.sin(a)*r*.49,radius*.031,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
  }
  if(!ContactArt.drawClose(ctx,site,0,0,radius*1.72,time))glow(ctx,0,0,Math.min(radius,9),'#88bed5');
  ctx.restore();
}
function paintIntersticeArt(){
  const target=$('interstice-art');
  if(!target||!state.interstice||flight)return;
  stellarCanvasObserver?.disconnect();
  cancelAnimationFrame(stellarFrame);
  const art=canvas(target);
  if(!art)return;
  const {ctx,width,height}=art;
  const site=state.interstice.site;
  if(site){
    signalSky(ctx,width,height,site);
    const draw=time=>paintSignalSite(ctx,width,height,site,time);
    if(stellarMotionPreference.matches)ContactArt.ready(site).then(()=>{if(target.isConnected)draw(0);});
    else animateOrbitalLayer(art,draw);
    return;
  }
  backdrop(ctx,width,height,480,'in-between',.34);
  const draw=time=>paintLightEater(ctx,width*.5,height*(industrialBridge()?bridgeHorizon:.45),Math.min(width,height)*.23,time);
  if(stellarMotionPreference.matches)draw(0);
  else animateOrbitalLayer(art,draw);
}

function syncIntersticeMap(){
  const scene=document.querySelector('.interstice-scene');
  if(!scene)return;
  const wide=cockpitMapMedia.matches;
  $('chart').classList.toggle('cockpit-map-layout',wide);
  const frame=scene.querySelector('.orbit-cockpit');
  const nav=frame.querySelector('.cockpit-nav-unit');
  nav.hidden=!wide;
  frame.classList.toggle('cockpit-nav-frame',wide);
  const mobile=scene.querySelector('.interstice-mobile-chart');
  mobile.hidden=wide;
  const slot=wide?nav.querySelector('.cockpit-nav-slot'):mobile.querySelector('.interstice-map-slot');
  if(mapSurface.parentElement!==slot)slot.prepend(mapSurface);
  if(wide)bindCockpitNav(nav);
  renderMap();
}
function updateIntersticeDestination(){
  const scene=document.querySelector('.interstice-scene');
  if(!scene||!state.interstice)return;
  const exit=$('interstice-jump');
  const original=state.interstice.target;
  const destination=F.recordAt(state.seed,selected);
  const quote=destination&&F.intersticeQuote(state,destination.id);
  const site=state.interstice.site;
  if(!site){
    $('interstice-destination').textContent=destination?systemName(destination):'Select a system on the nav chart';
    $('interstice-vector').textContent=quote?(quote.error||(destination.id===original?'0 fuel · prepaid jump':quote.ly.toFixed(1)+' ly · '+quote.fuel+' fuel')):'';
  }
  const route=scene.querySelector('.interstice-route');
  if(route)route.innerHTML=destination?'<strong>'+portEscape(systemName(destination))+'</strong>'+
    (site?'<small>'+portEscape(quote.error||quote.ly.toFixed(1)+' ly · '+quote.fuel+' fuel')+'</small>':routeFuelMarkup(quote?.fuel)):'Select a system on the map';
  exit.hidden=!destination;
  exit.disabled=!destination||Boolean(quote?.error)||exit.hasAttribute('data-leaving');
}

function signalSiteReadout(site){
  const [title,name,,text]=Radio.kinds[site.kind];
  return '<section class="site-reading"><small>'+FrontierPorts.contactProfile(site).group+' · '+title+' · '+site.freq.toFixed(1)+' MHz</small>'+
    '<h3>'+name+'</h3><p role="status">'+portEscape(site.outcome||text)+'</p>'+
    (site.outcome?'':'<button type="button" id="site-recover">'+Radio.jobLabel(site.kind)+'</button>')+
    '<small>Jumping out permanently closes this site.</small></section>';
}
function renderInterstice(){
  ChartDecks.suspend();
  const site=state.interstice.site,name=intersticeName(state.interstice);
  const active=document.querySelector('.interstice-scene[open]');
  if(active&&active.dataset.position===(site?.id||'between')){
    if(site&&site.outcome&&$('site-recover'))active.querySelector('.cockpit-readout').innerHTML=signalSiteReadout(site);
    updateClaudeStrips();
    return;
  }
  restoreChartPanel();
  $('chart').classList.remove('cockpit-map-stowed');
  orbitalFocus=null;
  orbitalPhoto=null;
  selected=site?state.interstice.target:null;
  mapCenter=state.interstice;
  $('inspect').innerHTML='<dialog class="interstice-scene cockpit-map-layout'+(site?' signal-site':'')+'" aria-label="'+name+'"><canvas id="interstice-art" role="img" aria-label="'+(site?name:'The Light-Eater')+'"></canvas>'+
    cockpitConsole(name,site?signalSiteReadout(site):'<h3>The Light-Eater</h3><small>Inverted Void Star</small><p class="interstice-readout-label">Exit vector</p>'+
      '<strong id="interstice-destination"></strong><small id="interstice-vector"></small>',{fitted:cockpitMapMedia.matches,nav:true,
        jump:'<button type="button" class="cockpit-jump" id="interstice-jump" hidden>Jump</button>'})+
    '<details class="interstice-mobile-chart"><summary>Nav chart</summary><div class="interstice-map-slot"></div></details>'+
    '<div class="interstice-exit">'+
      '<p role="status" hidden></p></div></dialog>';
  const scene=document.querySelector('.interstice-scene');
  const exit=$('interstice-jump');
  const status=scene.querySelector('.interstice-exit p');
  scene.dataset.position=site?.id||'between';
  scene.showModal();
  if(!site)CrewComms.encounter('between',scene);
  const recover=$('site-recover');
  if(recover)recover.onclick=async event=>{
    event.stopPropagation();
    if(commandBusy||exit.hasAttribute('data-leaving'))return;
    recover.disabled=true;
    status.hidden=true;
    const ok=await change({type:'receiver',op:'resolve',id:site.id});
    if(!ok&&recover.isConnected){
      status.textContent=$('feedback').textContent||'Could not confirm contact. Try again.';
      status.hidden=false;recover.disabled=false;
    }
  };
  scene.oncancel=event=>event.preventDefault();
  scene.querySelector('.interstice-mobile-chart').ontoggle=()=>renderMap();

  syncIntersticeMap();
  updateIntersticeDestination();
  exit.onclick=async event=>{
    event.stopPropagation();
    if(commandBusy)return;
    exit.disabled=true;
    exit.setAttribute('data-leaving','');
    const destination=selected;
    status.hidden=false;
    status.textContent='Locking return vector…';
    const deadline=performance.now()+4000;
    while(refreshing&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,60));
    if(!scene.isConnected)return;
    const jumped=await change({type:'exit-interstice',target:destination});
    if(jumped||!scene.isConnected)return;
    status.textContent=$('feedback').textContent||'Jump vector unavailable. Try again.';
    exit.removeAttribute('data-leaving');
    updateIntersticeDestination();
    if(!exit.disabled)exit.focus({preventScroll:true});
  };
  paintIntersticeArt();
}
// The only source of local contacts for the receiver and the orbital view.
function systemScan(star){
  if(!surveyedAt(state.location)||flight||state.interstice||state.scoop||state.sortie)return [];
  if(!star)star=worldStore.surveyed(state.seed,F.originFor(state));
  if(star.id!==state.location)return [];
  return SystemContacts.collect(state,star,{
    discoveries:DiscoveryUI.contacts(),front:FleetOps.contact(star),
    wreck:FrontierDerelicts.contact(state),
    observer:state.radio?.stories?.cartographer?.stage==='watching'&&star.id===Radio.home(state)
  }).map(row=>({...row,displaySite:orbitalName(star,row.site)}));
}

// Static/reduced-motion scenes also need a paint after image decode.
const primedContactCanvases=new WeakSet();
function refreshContactTextures(element,star,rows){
  if(primedContactCanvases.has(element))return;
  primedContactCanvases.add(element);
  Promise.all(rows.map(row=>ContactArt.ready(row))).then(()=>{
    if(element.isConnected&&view==='chart'&&selected===star.id)systemArt(star,true);
  });
}

function flyToContact(row){
  if(ShipCombat.active||commandBusy||!EncounterFlight.supports(row)||signalActionError(row))return;
  const {location,activeShip}=state;
  completedEvent=puzzle=null;
  ShipCombat.open({state,scene:combatScene(),approach:{row,async onArrive(approach){
    // A refresh may have started while flying. Let it settle before validating the live contact.
    const deadline=performance.now()+8000;
    while((refreshing||commandBusy)&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
    if(refreshing||commandBusy){
      $('feedback').textContent='Connection busy. Approach the contact again when connected.';
      return;
    }
    if(location!==state.location||activeShip!==state.activeShip||ShipCombat.active)return;
    const live=systemScan().find(c=>c.id===row.id);
    if(!live||!EncounterFlight.supports(live)||signalActionError(live))return;
    if(live.kind==='derelict')return DerelictUI.open();
    await change({type:'investigate',target:live.id,approach});
  }}});
}
function followContact(row){
  // Recheck local availability before handing off to another activity.
  const current=row&&systemScan().find(r=>r.id===row.id);
  if(!current)return;
  if(row.id==='derelict'){
    return current.resume?DerelictUI.open():flyToContact(current);
  }
  if(row.id==='front')return FleetOps.briefing();
  if(row.id==='observer')return ReceiverUI.open('log');
  if(row.id.startsWith('clue-'))return DiscoveryUI.open(row.id.slice(5));
}

function openSystemContact(id,analyze=false){
  const row=systemScan().find(c=>c.id===id);
  if(!row)return;
  const inSpace=row.area==='space'||row.area==='field';
  // Lift the real sprite from its current camera position into the detail view.
  const marker=inSpace&&Array.from(document.querySelectorAll('#inspect :is(.space-contact,.field-target):not([hidden])'))
    .find(el=>el.dataset.orbitalContact===id);
  const scene=marker&&$('system-art')?.getBoundingClientRect();
  const point=marker&&marker.getBoundingClientRect();
  const arrival=scene?.width&&point?.width&&!stellarMotionPreference.matches?
    {x:(point.left+point.width/2-scene.left)/scene.width,y:(point.top+point.height/2-scene.top)/scene.height,
      frame:$('system-art'),start:performance.now()}:null;
  if(selected!==state.location){selected=state.location;mapCenter=null;}
  orbitalMenu=orbitalPhoto=orbitalSignal=completedEvent=puzzle=null;
  orbitalFocus=inSpace?{id:selected,key:'contact',contact:row,arrival:analyze?null:arrival}:
    row.bodyKey?{id:selected,key:row.bodyKey}:null;
  if(inSpace||row.source==='local')orbitalSignal={system:selected,id};
  if(analyze&&EncounterFlight.supports(row)){
    renderChart();
    return flyToContact(row);
  }
  if(id==='faint')puzzle={mode:'faint'};
  else if(analyze&&row.source==='local'&&!row.pending&&!signalActionError(row))puzzle={mode:'contact',id};
  renderChart();
  if(analyze&&row.id==='patrol'&&!row.tracked&&!state.battle)return puzzleAction('puzzle-open','patrol');
  if((analyze||!inSpace)&&row.id.startsWith('clue-')||analyze&&['front','derelict','observer'].includes(id))return followContact(row);
  const next=id==='faint'?$('spectrum-drag'):document.querySelector('.orbital-signal-card .signal-row button, .orbital-signal-card .actions button');
  next?.focus({preventScroll:true});
}

function contactThumb(row){
  return '<canvas class="orbit-planet-thumb" width="92" height="72" aria-hidden="true" data-contact-art="'+portEscape(row.id)+'"></canvas>';
}

function paintContactArt(scope,rows){
  for(const canvas of scope.querySelectorAll('canvas[data-contact-art]')){
    const contact=rows.find(r=>r.id===canvas.dataset.contactArt);
    if(!contact)continue;
    const c=canvas.getContext('2d');
    const paint=time=>{
      if(!canvas.isConnected)return;
      c.clearRect(0,0,canvas.width,canvas.height);
      const detail=canvas.width>200;
      return (detail?ContactArt.drawClose:ContactArt.draw)(c,contact,canvas.width/2,canvas.height/2,Math.min(canvas.width,canvas.height)*(detail?.93:.82),time);
    };
    if(!paint(0))ContactArt.ready(contact).then(()=>paint(0));
  }
}

const signalGlyph='<svg viewBox="0 0 20 18" width="17" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 9h4l2-5 3 11 3-13 2 7h4"/></svg>';
function contactBadge(row,count,key){
  const name=portEscape(count>1?count+' signals · '+row.displaySite:row.name);
  return '<button type="button" class="orbital-label-contact signal-tag" '+(count>1?'data-orbital="'+key:'data-orbital-contact="'+portEscape(row.id))+'"'+
    ' aria-label="'+name+'">'+signalGlyph+(count>1?count:'')+'<span class="target-name">'+name+'</span></button>';
}

function renderChart() {
  if(orbitalPhoto||mirrorArrival&&mirrorArrival.id!==selected)CrewComms.hideChart();
  if(puzzle||state.scoop||orbitalSignal)CrewComms.interruptCasual();
  if(state.interstice&&!flight){renderInterstice();return;}
  const here=F.originFor(state);
  const target=F.recordAt(state.seed,selected);
  if(!F.chartable(state,target))selected=here.id;
  const record=selected===here.id?here:target;
  const surveyed = surveyedAt(record.id);
  const star = surveyed ? worldStore.surveyed(state.seed,record) : record;
  const pan=orbitalPanFrom(star);
  if(orbitalPhoto?.id!==star.id)orbitalPhoto=null;
  if(orbitalMenu?.system!==star.id)orbitalMenu=null;
  if(orbitalFocus?.id!==star.id)orbitalFocus=null;
  if(orbitalSignal?.system!==star.id)orbitalSignal=null;
  const atTarget = here.id === star.id;
  const identified = state.deepScans?.[star.id];


  const arrivals=(state.passengerGroups||[]).filter(group=>group.contract!=='port'&&group.target===star.id);
  const quickArrivals=(state.passengerGroups||[]).filter(group=>F.quickRescueTarget(state,group)===star.id);
  const dropping=arrivals.reduce((sum,group)=>sum+group.people,0);
  const quote = atTarget ? null : F.jumpQuote(state, star.id);

  const bookmarked = F.bookmarks(state).includes(star.id);
  if (bookmarkDialog.open&&!bookmarkEditId) renderBookmarks();
  const debug=F.debugMode(state);
  const debugToggle=orbitalDebugControls.querySelector('#orbital-debug-mode');
  debugToggle.textContent='Debug mode '+(debug?'ON':'OFF');
  debugToggle.setAttribute('aria-pressed',String(debug));
  orbitalDebugControls.querySelector('#orbital-debug-target').innerHTML=(quote?debugTeleportButton(star):'')+
    (canPreviewMirrorFlare(star)?button('Mirror-Flare','debug-mirror-flare',''):'');
  $('debug-wreck').hidden=$('debug-chatter').hidden=$('signal-lab').hidden=$('discovery-lab').hidden=$('battle-lab').hidden=!debug;
  if(!debug)$('debug-chatter-status').hidden=true;
  orbitalDebugControls.querySelector('#debug-name-jump').hidden=!debug;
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
  const planetActions = planets.filter(entry=>entry.action);


  renderMobileSystemBar(star,quote,surveyed,identified);

  let action='', note = '';
  if (atTarget && logistics.docked(state)) {
    action = button('Refuel', 'refuel', '', state.scoop ? 'Fuel collection in progress.' : state.fuel === F.capacity(state) ? 'Tank full.' : '', 'class="primary"') +
      (logistics.docked(state)?button('Unload ship','base-unload','',logistics.hasCargo(state)?'':'Cargo hold is empty.')+
        button('Open ship fitting', 'fitting', ''):'');
    note = 'Home dock · refuel, unload, and refit.';
  }
  if(atTarget&&!state.battle&&state.cargoDrops[star.id])
    action=(action||'')+button('Recover left-behind cargo','base-drop','',logistics.cargoError(state,state.cargoDrops[star.id]));
  if (atTarget&&surveyed&&!star.depot&&!state.battle) {
    if (state.cargo.items.tools&&!state.toolSites?.includes(star.id)) action=(action||'')+button('Use tool kit','base-tool','');
  }
  if(atTarget&&!state.battle&&state.contract?.id==='delivery'&&state.contract.target===star.id&&state.cargo.items.parcel){
    action=(action||'')+button('Deliver sealed parcel','contract-deliver','',F.contracts.deliveryQuote(state));
  }
  const events=surveyed&&atTarget&&!flight?systemScan(star):[];
  const revealed=events.filter(row=>row.source==='local');
  const battle=atTarget&&state.battle;
  const maw=battle?.fauna==='maw';
  const reading=!battle&&events.some(row=>row.id==='maw');
  const patrol=!battle&&events.some(row=>row.id==='patrol');
  const hasFaint=events.some(row=>row.id==='faint');
  if(orbitalSignal&&!events.some(signal=>signal.id===orbitalSignal.id))orbitalSignal=null;
  if(orbitalFocus?.contact){
    const live=events.find(row=>row.id===orbitalFocus.contact.id);
    if(live){
      orbitalFocus.contact=live;
      // The salvage overlay closes the old card, but a rescued crew can still be awaiting a decision.
      orbitalSignal={system:star.id,id:live.id};
    }else{
      const host=orbitalFocus.contact.bodyKey;
      orbitalFocus=host?{id:star.id,key:host}:null;
    }
  }
  const surveyConsole=!state.battle&&!flight&&atTarget&&!surveyed?spectrumPanel(star,'scan'):'';
  const remoteSurvey=!atTarget&&!surveyed&&!identified&&!state.battle
    ? puzzle?.mode==='deep'?deepPanel():button('Spectral Survey','puzzle-open','deep',F.deepQuote(state,star.id),'class="spectral-text-control spectral-entry"')
    : '';
  const activeSignalIndex=revealed.findIndex(signal=>signal.id===orbitalSignal?.id);
  const markers=events.filter(row=>row.area==='space').map(row=>{
    const name=portEscape(row.name);
    return '<button type="button" class="orbital-contact space-contact" data-orbital-contact="'+portEscape(row.id)+
      '" aria-label="'+name+' · '+portEscape(row.displaySite)+'" aria-pressed="'+(orbitalSignal?.id===row.id)+'">'+
      '<span class="target-name">'+name+'</span></button>';
  }).join('');
  let contactTakeover = '';
  let signalCard=activeSignalIndex<0?'':(()=>{
      const index=activeSignalIndex;
      const signal=revealed[index];
      const remote = signal.life === 'Territorial';
      const offer = atTarget && !state.battle ? state.rescueOffers?.[signal.id] : null;
      const active = !offer && puzzle?.mode === 'contact' && puzzle.id === signal.id;
      const setting=contactLocation(signal);
      const photo=catalogueSignalPhoto(signal);
      if (active) {
        contactTakeover = contactPanel(signal, false, { setting, photo });
        return '';
      }
      return '<article class="contact-card"><figure class="contact-figure">' +
        '<img class="contact-photo" src="' + photo + '" alt="' + portEscape(signal.name + ' · ' + setting) + '" referrerpolicy="no-referrer" onerror="this.hidden=true;this.nextElementSibling.hidden=false">' +
        '<canvas id="signal-art-' + index + '" hidden role="img" aria-label="' + portEscape(signal.name + ' · ' + setting) + '"></canvas>' +
        '<figcaption>' + portEscape(setting) + '</figcaption></figure><div class="signal-row"><div><strong>' +
        portEscape(signal.name) + '</strong><p>' + FrontierPorts.contactProfile(signal).group+' · '+ (offer?'Survivors aboard capsule':EncounterFlight.supports(signal)?puzzleLabels.approach:puzzleLabels[F.signalMode(signal)]) +
        (remote ? ' · Aggressive' : '') + '</p><p>'+portEscape(contactDescription(signal))+'</p><p class="scan-reward">'+portEscape(contactYield(signal))+'</p></div>' +
        (!state.battle && !offer ? button(contactAction(signal), 'signal-open', signal.id,
          signalActionError(signal), 'class="primary"') : '') + '</div>' +
        (offer ? rescueDecision(offer) : '') + '</article>';
  })();
  const contactId=orbitalSignal?.id;
  if (battle && contactId===(maw?'maw':'patrol')) {
    const hullMax=F.modules.stats(state).hull;
    const hint=maw?'Weak to kinetic fire. Avoid its gullet and target its rear plating.':
      'W/S thrust, A/D turn, Q/E strafe. Aim with the mouse.';
    signalCard='<div class="combat"><h3>'+ (maw?'The World-Maw':portEscape(battle.traffic?.title||battle.enemy||'Active engagement'))+'</h3>'+
      '<div class="battle-meter"><label>Hull <strong>'+battle.hull+'/'+hullMax+'</strong><progress max="'+hullMax+'" value="'+battle.hull+
      '"></progress></label></div><p class="detail-note">'+hint+'</p><div class="actions">'+
      button('Launch into combat','combat-open',star.id,'','class="primary"')+button('Disengage','retreat','')+'</div></div>';
  } else if (reading && contactId==='maw') {
    signalCard='<article class="contact-card"><figure class="contact-figure"><img class="contact-photo maw-reading" src="fauna-world-maw.webp" alt="A vast shape in the dark"><figcaption>System center · '+portEscape(systemName(star))+'</figcaption></figure>'+
      '<div class="signal-row"><div><strong>Odd biological reading</strong><p>Security · Combat</p><p>Something vast and warm is drifting between the free-floating worlds. It reads as alive, and it is slowly turning.</p></div>'+
      button('Investigate','maw-investigate',star.id,state.scoop?'Fuel collection in progress.':'','class="primary"')+'</div></article>';
  } else if (patrol && (contactId==='patrol'||atTarget&&puzzle?.mode==='patrol')) {
    const enemy=F.opponents[star.encounter];
    const tracked=state.patrolsTracked?.includes(star.id);
    const photo=signalPhotos[star.encounter==='Alien'?'patrol-alien':'patrol-pirate'];
    if(atTarget&&!state.battle&&!tracked&&puzzle?.mode==='patrol'){
      contactTakeover=contactPanel(F.patrolSignal(star),true,{setting:star.encounter+' patrol · '+star.name,photo});
    }
    const patrolAction=!atTarget||state.battle?'':tracked
      ? button('Engage patrol','engage','',state.scoop?'Fuel collection in progress.':state.weapon===null?'Install a weapon first.':'')
      : button('Track patrol','puzzle-open','patrol');
    signalCard='<article class="contact-card"><figure class="contact-figure"><img class="contact-photo" src="'+photo+'" alt="'+star.encounter+' patrol"></figure>'+
      '<div class="signal-row"><div><strong>'+star.encounter+' patrol</strong><p>Security · '+contactYield({kind:'patrol',tracked})+'</p><p>Weak to '+enemy.weak+' · resists '+enemy.resist+'</p><p>'+
      (star.encounter==='Alien'?'Bioship · its plating regrows, so keep hitting one side.':'Shielded raider · drop its shield, then work on its weakest plating.')+
      '</p></div>'+patrolAction+'</div></article>';
  }
  const focusedContact=orbitalFocus?.contact;
  if(focusedContact&&!signalCard&&!contactTakeover&&focusedContact.id!=='faint'&&focusedContact.source!=='local'){
    const row=focusedContact,block=signalActionError(row);
    signalCard='<article class="contact-card"><div class="signal-row"><div><strong>'+portEscape(row.name)+
      '</strong><p>'+portEscape(FrontierPorts.contactProfile(row).group+' · '+row.displaySite)+'</p><p>'+portEscape(contactDescription(row))+'</p><p class="scan-reward">'+portEscape(contactYield(row))+
      '</p></div><button type="button" class="primary" data-follow-contact'+(block?' disabled title="'+portEscape(block)+'"':'')+'>'+portEscape(contactAction(row)||'Investigate')+'</button></div></article>';
  }
  const completeOverlay = !contactTakeover && atTarget && !state.battle && completedEvent && completedEvent.systemId === star.id
    ? eventCompletePanel(completedEvent)
    : '';
  const faintConsole=hasFaint&&puzzle?.mode==='faint'?spectrumPanel(star,'faint'):'';
  const signalLayer=(contactTakeover
    ? contactTakeover
    : completeOverlay
      ? completeOverlay
      : signalCard
        ? '<div class="orbital-signal-card"><button type="button" data-orbital-dismiss aria-label="Close contact" title="Close contact">×</button>'+signalCard+'</div>'
        : faintConsole?'<div class="orbital-tuning orbital-faint-tuning">'+faintConsole+'</div>':'');

  const bookmark=button(bookmarkIcon(!bookmarked,bookmarked),bookmarked?'open-bookmarks':'bookmark-add',star.id,'',
    'class="bookmark-control" aria-label="'+(bookmarked?'Manage bookmarks':'Add bookmark')+'" title="'+
    (bookmarked?'Manage bookmarks':'Add bookmark')+'"');
  restoreChartPanel();
  $('inspect').innerHTML = '<div class="system-inspection">'+
    orbitalPanel(star,surveyed,quote,bookmark,surveyConsole,signalLayer,remoteSurvey,
      new Map(planetActions.map(({planet,action})=>[planet.name,action])),markers,events) +
    '<section class="system-operations" aria-label="System operations">' +
    homeSystemNameButton(star.id) +
    (dropping && atTarget && !state.battle ? '<div class="actions">' + button('Drop off survivors · full bounty', 'passenger-drop', 'full') + '</div>' : '') +
    (quickArrivals.length && atTarget && !state.battle ? '<div class="actions">' + button('Drop off survivors · quick bounty', 'passenger-drop', 'quick') + '</div>' : '') +
    (state.battle ? (atTarget ? '' : '<p class="detail-note">Engagement in progress at ' + here.name +
      '.</p><div class="actions">' + button('Return to engagement', 'select', here.id) + '</div>') :
      (action ? '<div class="actions">' + action + '</div>' : '')+(note?'<p class="detail-note">'+note+'</p>':'')) +
    (atTarget && state.scoop && !scoopCamera ? '<div class="actions">'+scoopControls()+'</div>' : '') +
    (planetActions.length ? '<section class="planet-actions"><h3>Planet operations</h3>' + planetActions.map(({ planet, action }) =>
      '<div><strong>' + portEscape(orbitalName(star,planet.name)) + '</strong>' + action + '</div>').join('') + '</section>' : '') + '</section></div>';
  const inspection=$('inspect').querySelector('.system-inspection');
  placeDebugControls();
  orbitalDebugControls.hidden=Boolean(orbitalPhoto||flight);
  syncCockpitMap();
  ChartDecks.sync();
  renderMap();
  $('inspect').onclick=event=>{
    if(event.target.closest('[data-chart-decks]')){ChartDecks.toggle();return;}
    if(event.target.matches('[data-orbit-lines]')){
      showOrbitLines=event.target.checked;
      try { localStorage.setItem('frontier.orbit-lines',showOrbitLines?'1':'0'); } catch {}
      systemArt(star,surveyed);
      return;
    }
    const camera=event.target.closest('[data-scoop-camera]');
    if(camera&&(scoopScene(star.id)||state.scoop?.location===star.id)){
      scoopCamera=camera.dataset.scoopCamera==='on';
      renderChart();
      document.querySelector('[data-scoop-camera]')?.focus({preventScroll:true});
      return;
    }
    const hail=event.target.closest('[data-hail]');
    if(hail){ShipHail.open(hail.dataset.hail,hail.dataset.token);return;}
    const menuToggle=event.target.closest('[data-orbital-menu-toggle]');
    const menuClose=event.target.closest('[data-orbital-menu-close]');
    if(menuToggle||menuClose){
      const kind=menuToggle?.dataset.orbitalMenuToggle??menuClose.dataset.orbitalMenuClose;
      const open=Boolean(menuToggle)&&$('orbital-menu-'+kind)?.hidden;
      orbitalMenu=open?{system:star.id,kind}:null;
      for(const name of ['orbit','ports'])$('orbital-menu-'+name).hidden=!(open&&kind===name);
      if(open&&kind==='ports')TrafficView.refreshBoard(withRareStellarDisk(star));
      const controls=[...$('inspect').querySelectorAll('[data-orbital-menu-toggle]')];
      for(const control of controls)control.setAttribute('aria-expanded',String(open&&control.dataset.orbitalMenuToggle===kind));
      paintPlanetList(star);
      if(menuClose)controls.find(control=>control.dataset.orbitalMenuToggle===kind&&control.offsetWidth)?.focus({preventScroll:true});
      return;
    }
    if(event.target.closest('[data-photo-close]')){
      closeOrbitalPhoto();
      return;
    }
    if(event.target.closest('[data-photo-open]')){
      if(event.target.closest('[data-photo-open]').disabled)return;
      orbitalPhoto={id:star.id,focus:orbitalFocus};
      renderChart();
      return;
    }
    if(event.target.closest('[data-follow-contact]')){followContact(orbitalFocus?.contact);return;}
    const marker=event.target.closest('[data-orbital-contact]');
    if(marker){openSystemContact(marker.dataset.orbitalContact);return;}
    if(event.target.closest('[data-orbital-dismiss]')){
      const id=orbitalSignal?.id;
      if(orbitalFocus?.contact){
        const host=orbitalFocus.contact.bodyKey;
        orbitalFocus=host?{id:star.id,key:host}:null;
      }
      orbitalSignal=puzzle=null;
      renderChart();
      Array.from($('inspect').querySelectorAll('[data-orbital-contact]')).find(el=>el.dataset.orbitalContact===id&&el.offsetWidth)?.focus({preventScroll:true});
      return;
    }
    const control=event.target.closest('button[data-orbital]');
    if(!control)return;
    selectOrbitalObject({...star,previousOrbitalKey:orbitalFocus?.key},control.dataset.orbital);
  };
  paintContactArt($('inspect'),events);
  paintPlanetList(star);
  showDiscoveryCredit(star.id);
  wireSpectrum(star);
  wireRemoteSurvey(star);
  wireContactPuzzle(star);
  wireEventComplete();
  wireCoreTuning();
  const objects=orbitalFocus&&surveyed?orbitalObjects(star):null;
  const photoDialog=document.querySelector('dialog.orbital-photo');
  if(photoDialog){
    photoDialog.showModal();
    photoDialog.oncancel=event=>{event.preventDefault();closeOrbitalPhoto();};
    photoDialog.ondblclick=closeOrbitalPhoto;
  }
  $('inspect').onchange=event=>{
    if(!event.target.matches('.cockpit-star-selector'))return;
    cockpitStarIndex=Number(event.target.value);
    renderChart();
    document.querySelector('.cockpit-star-selector')?.focus({preventScroll:true});
  };
  const tapping=scoopScene(star.id);
  const soundSource=tapping&&compactMotionType(tapping.type)==='disk'
    ? {type:tapping.type,key:tapping.sourceId??'primary'}
    : F.binaryKinds[star.systemKind]&&orbitalFocus?.key==='primary'?objects?.stars[cockpitStarIndex]:
      objects?.stars.find(object=>object.key===orbitalFocus?.key);
  syncOrbitalAudio(star,orbitalPhoto?null:soundSource);
  systemArt(star, surveyed);
  syncSkimAudio();
  const orbitalCanvas=$('system-art');
  if(orbitalCanvas){
    orbitalCanvas.dataset.system=star.id;
    if(orbitalPhoto)wireOrbitalZoom(orbitalCanvas,star,orbitalPhoto);
    else if(surveyed&&!orbitalFocus&&!scoopScene(star.id))wireOrbitalZoom(orbitalCanvas,star);
  }
  playOrbitalPan(pan,orbitalCanvas);
  renderSurveyArt(star, revealed);
}

function shipArt() {
  const { ctx, width, height } = canvas('ship-art');
  const job = state.scoop;
  backdrop(ctx, width, height, 72, 'pathfinder');
  if (job) {
    const radius = Math.min(width * .26, height * .30);
    paintBody(ctx, width / 2, height * .95, radius, job.type, job.name,job.rings);
    const stream = ctx.createLinearGradient(0, height * .57, 0, height * .86);
    stream.addColorStop(0, '#87effad1');
    stream.addColorStop(1, '#87effa05');
    sketch(ctx, [[width*.494,height*.56],[width*.506,height*.56],[width*.565,height*.85],[width*.435,height*.85]], stream);
  }
  // The ship's overhead art, nose toward the planet below.
  const art=new Image();
  art.onload=()=>{
    const h=Math.min(height*.5,180),w=h*art.naturalWidth/art.naturalHeight;
    ctx.save();ctx.translate(width/2,height*(job?.32:.5));ctx.rotate(Math.PI);
    ctx.shadowColor='#000';ctx.shadowBlur=16;ctx.drawImage(art,-w/2,-h/2,w,h);ctx.restore();
  };
  art.src=shipOverheadArt(state);
}

function renderShip() {
  const M=F.modules, fit=M.layout(state), stats=M.stats(state);
  const pads=M.hangarSlots(state,fit);
  if(!pads.length&&shipBay.panel==='hangar')shipBay.panel='fitting';
  if(shipBay.pad>=pads.length)shipBay.pad=0;
  if(slot==='largeWeapon'&&!M.largeWeaponSlots(state,fit).length){slot='weapon';fitPoint=0;}
  const activeName=shipDisplayName();
  const debug=F.debugMode(state);
  const availability=debug?'':logistics.fittingError(state);
  const canMove=!availability&&!state.scoop&&!state.battle;
  const deckMode=shipDeckMode();
  const weaponSelected=slot==='weapon'||slot==='largeWeapon';
  const selectedModule=fit.grid.find(item=>M.covered(item).includes(fitCell));
  const targetCell=debug?fitCell:selectedModule?.at??fitCell;
  const cell=(i,deck=false,bay=null)=>{
    const item=fit.grid.find(item=>M.covered(item).includes(i));
    if(item&&item.at!==i)return '';
    const width=item?M.covered(item).length:1;
    const movable=moving!==null&&!M.quote(state,{type:'module-move',target:moving+'/'+i}).error;
    const label=item?M.specs[item.kind][item.tier].name:bay?'Empty '+equipmentLabels[bay.kind]+' socket '+(i-bay.start+1):'Empty expansion cell '+(i+1);
    const content=item?fittingModuleArt(item.kind,item.tier)+(deck?
      '<small class="fit-tier">T'+(bay?item.tier+1:M.specs[item.kind][item.tier].size)+'</small>':'<b>'+label+'</b><small>'+M.categories[item.kind]+'</small>'):'<span>+</span>';
    return button(content,
      'fit-select',i,'','class="fit-cell '+(item?'fitted '+item.kind:'empty')+'" aria-label="'+
      label+'" aria-pressed="'+(!shipBay.part&&!weaponSelected&&targetCell>=i&&targetCell<i+width)+
      '" data-span="'+width+'" data-fit-kind="'+(bay?.kind??'cargo')+'" style="grid-column:'+(i%4+1)+' / span '+width+
      ';grid-row:'+(!bay&&deck?Math.floor(i/4)+1:1)+'" title="'+label+'"'+
      (item&&canMove?' draggable="true" data-module-origin="'+item.at+'"':'')+(movable?' data-move-target':''));
  };
  const bays=M.equipmentBays(state);
  const equipment=bays.map(bay=>'<div class="ship-equipment-bay" data-bay="'+bay.kind+'" data-width="'+bay.width+'"><span title="'+equipmentLabels[bay.kind]+'">'+(bay.kind==='countermeasure'?'Counter':bay.kind==='drive'?'Drive':equipmentLabels[bay.kind])+
    '</span><div class="ship-equipment-cells" role="group" aria-label="'+equipmentLabels[bay.kind]+' bay" style="--bay-width:'+bay.width+'">'+
    Array.from({length:bay.width},(_,index)=>cell(bay.start+index,true,bay)).join('')+'</div></div>').join('');
  const grid=Array.from({length:Math.ceil(stats.cells/4)},(_,row)=>'<div class="fit-segment"><div class="fit-segment-head"><b>Row '+(row+1)+'</b></div><div class="fit-grid">'+Array.from({length:4},(_,k)=>row*4+k<stats.cells?cell(row*4+k):'').join('')+'</div></div>').join('');
  const legacyFit=fit.grid.filter(item=>item.at<M.cells
    ? M.covered(item).some(index=>index>=stats.cells)
    : !bays.some(bay=>bay.kind===item.kind&&M.covered(item).every(index=>index>=bay.start&&index<bay.start+bay.width))).map(item=>cell(item.at)).join('');
  const hullArt=fittingHullArt(state), anchors=shipDeckAnchors(hullArt,deckMode==='interior');
  const largeMounts=M.largeWeaponSlots(state,fit);
  const selectedPoint=slot==='largeWeapon'?'large/'+fitPoint:String(fitPoint);
  const hardpoints=(deck=false,kind='weapon')=>(kind==='weapon'?fit.weapons:largeMounts).map((tier,point)=>{
    const large=kind==='largeWeapon';
    const target=large?'large/'+point:String(point);
    const label=tier===null?'Empty':M.specs[kind][tier].name;
    const art=tier===null?'<span>+</span>':fittingModuleArt(kind,tier);
    const boxName=large?(M.miningHardpoint(state)?'Mining mount':'Large '+(point+1)):'Weapon '+(point+1);
    const location=large?'Forward mount '+(point+1):shipBayMount(point);
    const details='<small>'+boxName+' · '+location+'</small><b>'+label+'</b>';
    const anchor=anchors[kind][point];
    const position=deck&&anchor?' style="'+shipMountPosition(anchor)+'"':'';
    return button(deck?'<span class="ship-mount-label">'+boxName+'</span>'+art+(tier===null?'':'<span class="ship-mounted-name">'+label+'</span>'):art+details,'fit-point',target,'','class="hardpoint'+(large?' large-hardpoint':'')+'"'+position+' aria-pressed="'+
      (!shipBay.part&&slot===kind&&fitPoint===point)+'" title="'+boxName+' · '+location+' · '+label+'" aria-label="'+boxName+' · '+location+' · '+label+'"');
  }).join('');
  const mounted=(slot==='largeWeapon'?largeMounts:fit.weapons)[fitPoint]??null;
  const expansion=slot==='cargo'||slot==='passenger';
  const offers=shipBay.panel!=='fitting'||shipBay.part||moving!==null?'':expansion?
    expansionOffers(stats,fit,targetCell,selectedModule,availability):M.specs[slot].map((item,tier)=>{
    if(slot==='largeWeapon'&&M.miningHardpoint(state)&&!item.miningYield&&!item.miningHardware)return '';
    const target=weaponSelected?selectedPoint:slot+'/'+targetCell;
    const type=weaponSelected?'module-mount':'module-install';
    const quote=M.quote(state,{type,target,tier});
    const fitted=weaponSelected?mounted===tier:selectedModule?.kind===slot&&selectedModule.tier===tier;
    const stored=state.home?.moduleStock?.[slot+'/'+tier]||0;
    const fields=weaponSelected?[item.type,item.draw+' power',...(item.mass?[item.mass+' t','Fixed forward']:[]),...(item.ammo?[item.ammo+' ammo slot'+(item.ammo===1?'':'s')]:[])]:
      slot==='power'?[item.output+' power',item.capacity+' fuel as sole cell']:
      slot==='drive'?[item.range+' ly base range',item.draw+' power',item.size+'×1']:
      slot==='shield'?[item.size+'×1',item.arc?'120° forward arc':'360° full coverage',item.draw+' power',item.shield+' shield',item.recharge+' recharge']:
      slot==='survey'?['1×1',item.draw+' power',...(item.surveyLevel===0?['Mining survey']:['+'+(item.surveyRange??0)+' ly scan and chart range beyond jump range','Stacks with a second array','Less nebula interference'])]:
      slot==='countermeasure'?['1×1',item.draw+' power','−'+Math.round(item.reduction*100)+'% '+item.counters.toLowerCase()+' damage']:
      [item.footprint.join('×'),item.draw+' power',...Object.entries(item.harvestRates).map(([kind,rate])=>F.harvestProfiles[kind].name+' '+(F.harvestProfiles[kind].fuelPerMinute*rate)+' fuel/min baseline')];
    return '<div class="module'+(fitted?' installed':'')+'">'+fittingModuleArt(slot,tier)+'<div class="module-description"><h3>'+item.name+'</h3><p>'+fields.join(' · ')+'</p>'+
      (item.description?'<p>'+item.description+'</p>':weaponSelected?'<p>'+item.strengths+' '+item.weaknesses+'</p>':'')+
      (debug?'':stored?'<p>'+stored+' in home storage</p>':item.cost.some(Boolean)?'<p>'+materials(item.cost)+'</p>':'')+shipFitImpact(stats,quote.candidate)+reasonText(fitted||quote.error===availability?'':quote.error)+'</div>'+
      (fitted?'<span class="bay-fitted">✓ Fitted</span>':button(weaponSelected?'Mount':'Install',type,target,quote.error,'data-tier="'+tier+'"'))+'</div>';
  }).join('');
  const moveTarget=moving===null?'':moving+'/'+targetCell;
  const moveIssue=moving===null?'':M.quote(state,{type:'module-move',target:moveTarget}).error;
  const controls=weaponSelected&&mounted!==null?'<div class="actions">'+
    button('Unmount','module-unmount',selectedPoint,M.quote(state,{type:'module-unmount',target:selectedPoint}).error)+'</div>':
    moving!==null?'<div class="actions">'+button('Place module here','module-move',moveTarget,moveIssue)+button('Cancel move','fit-cancel','')+
      '</div>'+reasonText(moveIssue):
    selectedModule?'<div class="actions">'+button('Move module','fit-move',selectedModule.at,availability|| (state.scoop?'Finish fuel collection before refitting.':''))+
      button('Remove module','module-remove',selectedModule.at,M.quote(state,{type:'module-remove',target:String(selectedModule.at)}).error)+'</div>':'';
  const cargo=ShipInventory.grid();
  const repairCost=Math.ceil((stats.hull-state.hullHP)/4);
  const rearmCost=logistics.rearmCost(state);
  const docked=logistics.docked(state);
  const padActions=(repairCost>0?button('Repair hull · '+repairCost+' hull plates','base-repair','',
      logistics.dockError(state)||(state.resources[0]<repairCost?'Not enough homebase hull plates.':'')):'')+
    (docked&&state.fuel<F.capacity(state)?button('Refuel','refuel',''):'')+
    (rearmCost>0?button('Restock ammo · '+rearmCost+' hull plates','base-rearm','',
      logistics.dockError(state)||(state.resources[0]<rearmCost?'Not enough homebase hull plates.':'')):'')+
    '';
  const deckGrid=deckMode==='interior'?Array.from({length:stats.cells},(_,index)=>cell(index,true)).join(''):'';
  const viewMarkup=shipDeck(deckGrid,Math.ceil(stats.cells/4),hardpoints(true)+hardpoints(true,'largeWeapon'),fit,equipment);
  const selectedBay=bays.find(bay=>fitCell>=bay.start&&fitCell<bay.start+bay.width);
  const markedCell=selectedBay?equipmentLabels[selectedBay.kind]+(selectedBay.width>1?' · Socket '+(targetCell-selectedBay.start+1):' bay'):'Row '+(Math.floor(targetCell/4)+1)+' · Cell '+(targetCell%4+1);
  const fittingTarget=weaponSelected?(slot==='largeWeapon'?'Forward mount ':'Selected hardpoint ')+(fitPoint+1):
    moving!==null?'Select an open cell to move the module.':
    markedCell;
  const fixedEngine=logistics.hulls[state.hull??0]?.fixedEngine;
  if(fixedEngine&&shipBay.part==='engine')shipBay.part=null;
  const partSelected=shipBay.part;
  const panel=shipBay.panel;
  const panels=pads.length?['fitting','hangar','systems','cargo']:['fitting','systems','cargo'];
  if(!practiceFit)panels.push('crew');
  const tabs=panels.map(key=>button(key[0].toUpperCase()+key.slice(1),'ship-panel',key,'',
    'aria-pressed="'+(panel===key)+'"')).join('');
  const hullPicker=debug?'<label class="frame-picker">Debug <select id="bay-frame" aria-label="Debug ship selection">'+
    logistics.hulls.map((frame,i)=>'<option value="'+i+'"'+(i===state.hull?' selected':'')+'>'+frame.name+' · '+frame.className+'</option>').join('')+'</select></label>':'';
  const categories=fittingCategories(stats,fit,largeMounts,fixedEngine);
  const legacy=legacyFit?'<h3>Unassigned modules</h3><div class="fit-grid legacy-fitting-list">'+legacyFit+'</div>':'';
  const fitting='<div class="bay-select">'+categories+(partSelected?'':'<span>'+fittingTarget+'</span>')+'</div>'+
    (availability?'<p class="bay-notice">'+availability+'</p>':'')+legacy+
    (partSelected?deckRefitPanel():controls+(moving===null?'<div class="bay-options">'+offers+'</div>':''));
  const systems=ShipPower.summary()+'<h3>Flight performance</h3>'+shipBayStats(stats)+
    (stats.capabilities.length?'<p class="bay-notice">'+stats.capabilities.join(' · ')+'</p>':'')+
    '<h3>Equipment</h3><div class="ship-equipment-panel">'+equipment+'</div>'+hullArmorControls()+
    (fixedEngine?'':button('Engine · '+M.shipParts.engine[M.assemblyOf(state).engine].name,'ship-part-select','engine'))+
    '<h3>Hardpoints</h3><div class="hardpoint-row">'+hardpoints()+hardpoints(false,'largeWeapon')+'</div>'+shipRooms(logistics.hulls[state.hull??0]);
  const manifest=cargo+DiscoveryUI.manifest()+'<h3>People aboard · '+F.peopleAboard(state)+'/'+stats.people+
    '</h3><p class="subtle">1 pilot</p>'+
    (state.cargo?.rescued?'<p class="detail-note">Rescued · '+state.cargo.rescued+'</p>':'')+
    state.passengerGroups.map(group=>{
      const label=group.kind==='prisoners'?'prisoner':group.kind==='tourism'?'tourist':group.contract==='port'?'passenger':'survivor';
      return '<p class="detail-note">'+group.people+' '+label+(group.people===1?'':'s')+
        ' · Drop off at '+portEscape(group.name)+' · '+group.ly.toFixed(1)+' ly from pickup</p>';
    }).join('')+
    '<h3>Cargo bays</h3><div class="fit-rows">'+grid+'</div>';
  $('ship').innerHTML='<div class="ship-bay ship-workbench"><div class="bay-top">'+shipBayHead(portEscape(activeName),stats)+shipInstruments(stats)+'</div>'+
    '<div class="ship-stage"><div class="bay-tools-row">'+shipDeckSwitch()+hullPicker+'</div>'+
    '<div class="bay-model">'+viewMarkup+'</div>'+
    '<div class="bay-summary">'+[['Jump range',stats.range+' ly'],['Mass',stats.mass+' t'],['Shield',stats.shield||'None'],deckMode==='decks'||panel==='crew'?['Crew aboard',(FrontierCrew.crewAboard(state).length+1)+' / '+FrontierCrew.staffing(state).max]:['Seats',F.peopleAboard(state)+' / '+stats.people]].map(([key,v])=>'<span>'+key+'<b>'+v+'</b></span>').join('')+'</div></div>'+
    '<div class="bay-inspector">'+(deckMode==='decks'?
      '<div class="bay-content watch-panel"><div class="watch-status"></div><div class="watch-readout"></div><div class="cutaway-directory"></div><h3>Storage</h3><div class="cutaway-storage">'+
      '<span>Built-in slots <b>'+M.hullSpec(state).inventorySlots+'</b></span><span>Slots with current fit <b>'+stats.slots+'</b></span>'+
      '<span>Expansion cells <b>'+stats.cells+'</b></span></div></div>':
    '<div class="bay-tabs" role="group" aria-label="Ship information">'+tabs+'</div><div class="bay-content">'+
    (padActions?'<div class="actions">'+padActions+'</div>':'')+
    (state.scoop?'<canvas id="ship-art" role="img" aria-label="Fuel collection"></canvas>'+scoopPanel():'')+
    (panel==='crew'&&!practiceFit?CrewRoster.list(state):panel==='systems'?systems:panel==='cargo'?manifest:panel==='hangar'?carrierLoadout(pads,stats,availability):fitting)+'</div>')+'</div></div>';
  if(practiceFit)$('ship').insertAdjacentHTML('afterbegin','<div class="practice-fit-banner" role="status"><span><strong>Practice ship</strong> for the simulator. Fit anything for free: your real ship is not touched.</span>'+
    '<button type="button" class="primary" data-action="practice-fit-done">Back to the simulator</button></div>');
  if(!practiceFit)$('ship').insertAdjacentHTML('afterbegin',WatchUI.banner()+FleetOps.service());
  wireShipDeck();
  if(state.scoop&&deckMode!=='decks')shipArt();
}
const atlasCamera={x:0,y:0,zoom:1};
let atlasSelectedSystem=null;
const atlasFog=document.createElement('canvas');
let atlasTexture, atlasFrame=0, atlasDiscoveryState, atlasDiscoveries;

function morrowPosition(star) {
  const {galaxy,sector}=F.address(star.id);
  return F.isMorrow(galaxy,sector)?F.worldPoint(star):null;
}

function atlasScale(width,height) {
  const galaxy=F.primaryGalaxy;
  return .88*Math.min(width/galaxy.width,height/galaxy.height)*atlasCamera.zoom;
}

function morrowTexture(){
  if(atlasTexture)return atlasTexture;
  // Open the map immediately. Refine the same arms in short idle slices,
  // then swap the finished density image once rather than painting strips.
  const fine=morrowLayers(1280);
  if(typeof requestIdleCallback==='function'){
    const refine=()=>{
      const start=performance.now();
      do{
        const layer=fine.next();
        if(layer.done){
          atlasTexture=layer.value;
          if($('galaxy-art')?.clientWidth)galaxyArt();
          return;
        }
      }while(performance.now()-start<5);
      requestIdleCallback(refine,{timeout:120});
    };
    requestIdleCallback(refine,{timeout:120});
  }
  const quick=typeof requestIdleCallback==='function'?morrowLayers(448):fine;
  let layer;
  do{layer=quick.next()}while(!layer.done);
  return atlasTexture=layer.value;
}

function* morrowLayers(w){
  const galaxy=F.primaryGalaxy;
  const texture=document.createElement('canvas');
  texture.width=w;
  const h=texture.height=Math.round(w*galaxy.height/galaxy.width);
  const ctx=texture.getContext('2d'),image=ctx.createImageData(w,h),pixels=image.data;
  // Stable density texture only. System positions and discoverability come
  // exclusively from atlasKnownSystems, including at the highest zoom.
  let seed=167291;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const grain=Float32Array.from({length:65536},()=>rand()-.5);
  function noise(x,y){
    let u=Math.floor(x),v=Math.floor(y);
    let a=x-u,b=y-v;
    a=a*a*(3-2*a);b=b*b*(3-2*b);
    const i=(u+(v<<8))&65535;
    return (grain[i]*(1-a)+grain[(i+1)&65535]*a)*(1-b)+
      (grain[(i+256)&65535]*(1-a)+grain[(i+257)&65535]*a)*b;
  }
  const arms=galaxy.armCount/(2*Math.PI);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    if(!i&&j%10===9)yield;
    const x=(i+.5)*2/w-1,y=(j+.5)*2/h-1;
    const r2=x*x+y*y;
    if(r2>=1)continue;
    const r=Math.sqrt(r2),fade=Math.min(1,(1-r)*5.5);
    // Follow the generated arms. A dark inner dust lane, offset stellar
    // nursery and broken outer spur give each arm a different cross-section.
    const warp=noise(x*11,y*11),cloud=noise(36*x+76,36*y),fine=noise(x*95,95*y);
    const phase=(Math.atan2(y,x)-r*galaxy.armTwist)*arms;
    const winding=phase+.15*warp+.092*cloud+.05*fine;
    const d=winding-Math.round(winding);
    const ridge=1/(1+76*d*d),strand=1/(1+550*(d-.065)**2);
    const spur=1/(1+360*(d+.19+.14*warp)**2);
    const lane=1/(1+760*(d+.064+.026*fine)**2);
    const knots=Math.max(.08,.95+.96*cloud+.83*fine+noise(x*223,y*223)*.58+rand()*.65-.32);
    const dust=(1-lane*.86)*(.8+.55*noise(4*x,4*y)+.55*cloud);
    const armsLight=(ridge+.5*strand+spur*.54)*dust*knots*knots*Math.min(1,r*7);
    const hot=1/(1+r2*175),bulge=1/(1+r2*21);
    const core=(hot*270+bulge*92)*(.94+.25*warp+.14*fine+.26*rand())*(1-Math.min(1,r*6)*.57*lane);
    const field=(.91-r*.54)*(armsLight*139+bulge*80+10)*(.62+rand()*.7);
    const blue=Math.min(1,r*2.7),pink=Math.max(0,knots-1.42)*strand*82;
    const at=(j*w+i)*4;
    pixels[at]=core*1.35+field*(1.07-blue*.5)+pink;
    pixels[at+1]=core*1.02+field*(.8-blue*.014);
    pixels[at+2]=core*.67+field*(.57+blue*.68)+pink*.46;
    pixels[at+3]=255*fade*Math.min(1,(core+field)*.045);
  }
  // Fine young clusters remain legible at intermediate scales.
  for(let i=0;i<w*h*.037;i++){
    if(i%8192===8191)yield;
    const r=Math.sqrt(rand()),t=(i%galaxy.armCount)/arms+r*galaxy.armTwist+(rand()+rand()-1)*(i%5?.28:.65);
    const x=w*.5*(1+Math.cos(t)*r),y=h*.5*(1+Math.sin(t)*r);
    const light=rand()**5*(1-r*r);
    const at=(Math.floor(y)*w+Math.floor(x))*4;
    pixels[at]+=245*light;pixels[at+1]+=(i%6?232:152)*light;pixels[at+2]+=(r<.28?185:255)*light;
    pixels[at+3]+=250*light;
  }
  ctx.putImageData(image,0,0);
  return texture;
}

function atlasKnownSystems(){
  if(atlasDiscoveryState===state)return atlasDiscoveries;
  const surveyed=new Set(F.surveys(state));
  const scans=state.deepScans??{};
  const visited=new Set(state.visited);
  atlasDiscoveries=[...new Set([...visited,...surveyed,...Object.keys(scans)])].flatMap(id=>{
    const record=F.recordAt(state.seed,id);
    const point=record&&morrowPosition(record);
    if(!point)return [];
    return [{id,point,record,visited:visited.has(id),explored:surveyed.has(id)||visited.has(id),
      type:surveyed.has(id)?record.type:scans[id]}];
  });
  atlasDiscoveryState=state;
  return atlasDiscoveries;
}

function paintAtlasFog(ctx,width,height,known,scale){
  atlasFog.width=Math.ceil(width);
  atlasFog.height=Math.ceil(height);
  const fog=atlasFog.getContext('2d');
  fog.fillStyle='#050910';
  fog.globalAlpha=.255+.255*Math.min(1,scale/.065);
  fog.fillRect(0,0,width,height);
  fog.globalAlpha=1;
  fog.globalCompositeOperation='destination-out';
  const radius=Math.max(2.4,chartSight()*scale);
  fog.fillStyle='#ffffff';
  for(const entry of known){
    if(entry.explored)disc(fog,entry.x,entry.y,radius,'#ffffff');

  }
  ctx.drawImage(atlasFog,0,0,width,height);
}

function atlasZone(ctx,project,scale,width,height,zone,minorSize,southLimit=Infinity){
  const {x,y}=project(zone);
  const rx=Math.max(minorSize,zone.rx*scale),ry=Math.max(minorSize,zone.ry*scale);
  if(x+rx*1.14<0||x-rx*1.14>width||y+ry*1.14<0||y-ry*1.14>height)return;
  ctx.beginPath();
  const seed=F.random('morrow-zone/'+zone.id)*Math.PI*2;
  const southScale=Math.max(0,Math.min(1,(southLimit-y)/(ry*1.14)));
  for(let i=0;i<=96;i++){
    const angle=i*Math.PI*2/96;
    const swell=1+.088*Math.sin(angle*3+seed)+.048*Math.sin(angle*5-seed);
    const px=x+rx*Math.cos(angle)*swell,py=y+ry*Math.sin(angle)*swell*(Math.sin(angle)>0?southScale:1);
    if(i===0)ctx.moveTo(px,py);
    else ctx.lineTo(px,py);
  }
  ctx.closePath();
  ctx.fillStyle=zone.color+'1a';
  ctx.strokeStyle=zone.color+'8a';
  ctx.lineWidth=1.1;
  ctx.fill();
  ctx.stroke();
  if(x>=0&&x<=width&&y>=0&&y<=height){
    if(zone.id==='bubble')atlasCallout(ctx,zone.name,x,y,-1,36,zone.color,width,height);
    else if(zone.id==='pirate')atlasCallout(ctx,zone.name,x,y,1,29,zone.color,width,height);
    else atlasCallout(ctx,zone.name,x,y,zone.id==='alien'?-1:1,zone.id==='alien'?-26:17,zone.color,width,height);
  }
}

function atlasCallout(ctx,label,x,y,side,dy,color,width,height){
  // Separate the adjacent bubble, pirate territory and pilot labels even
  // when their map positions are less than one pixel apart.
  ctx.save();
  ctx.font='bold 11px "Segoe UI", sans-serif';
  const need=ctx.measureText(label).width+61;
  if((side>0?width-x:x)<need)side=-side;
  if(y+dy<12||y+dy>height-12)dy=-dy;
  const rise=Math.sign(dy),a=x+side*7,b=y+rise*7;
  const end=x+side*(Math.abs(dy)+16);
  ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(x+side*Math.abs(dy),y+dy);ctx.lineTo(end,y+dy);
  ctx.strokeStyle='#040712ad';ctx.lineWidth=2.8;ctx.stroke();
  ctx.strokeStyle=color+'cd';ctx.lineWidth=1;ctx.stroke();
  atlasLabel(ctx,label,end+side*6,y+dy+4,color,side>0?'left':'right');
  ctx.restore();
}

function atlasLabel(ctx,text,x,y,color,align='left'){
  ctx.font='bold 11px "Segoe UI", sans-serif';
  ctx.textAlign=align;
  ctx.lineWidth=3;
  ctx.strokeStyle='#090d17';
  ctx.strokeText(text,x,y);
  ctx.fillStyle=color;
  ctx.fillText(text,x,y);
}

const riftTrace=Discoveries.scarPaths[0];
let atlasRiftTexture;

function riftTexture(){
  if(atlasRiftTexture)return atlasRiftTexture;
  const texture=document.createElement('canvas');
  texture.width=1600;
  texture.height=1333;
  const ctx=texture.getContext('2d');
  const traces=Discoveries.scarPaths;
  for(const [index,trace] of traces.entries()){
    const points=trace.map(([x,y])=>[(1+x)*texture.width/2,(1+y)*texture.height/2]);
    for(let i=0;i<points.length-1;i++){
      const [x0,y0]=points[i],[x1,y1]=points[i+1];
      for(let j=0;j<37;j++){
        const segment=j/37;
        const t=(i+segment)/(points.length-1);
        const roll=tag=>F.random('rift-scar/'+index+'/'+i+'/'+j+'/'+tag);
        const wave=.64+.24*Math.sin(t*23+index)+.13*Math.sin(t*49);
        const taper=index?(1-t)**.75:Math.sin(Math.PI*t)**.28;
        const width=(index?15:32)*wave*taper;
        const alphaScale=index?.55:1;
        const x=x0+(x1-x0)*segment,y=y0+(y1-y0)*segment;
        const dx=(roll('x')-.5)*width,dy=(roll('y')-.5)*width;
        const alpha=Math.round((7+roll('light')*13)*taper*alphaScale).toString(16).padStart(2,'0');
        glow(ctx,x+dx,y+dy,Math.max(1,width*(.58+roll('radius')*.65)),(j%3?'#ae324b':'#74374e')+alpha);
        if(roll('ember')>.58){
          glow(ctx,x+dx*.7,y+dy*.7,Math.max(1,width*.28),'#e97c7b'+alpha);
        }
      }
    }
  }
  atlasRiftTexture=texture;
  return texture;
}

function paintRiftScar(ctx,project,galaxy){
  const origin=project({x:-galaxy.width/2,y:-galaxy.height/2});
  const end=project({x:galaxy.width/2,y:galaxy.height/2});
  ctx.drawImage(riftTexture(),origin.x,origin.y,end.x-origin.x,end.y-origin.y);
  const [x,y]=riftTrace.at(-1),tip=project({x:x*galaxy.width/2,y:y*galaxy.height/2});
  atlasLabel(ctx,'Rift Scar',tip.x+10,tip.y+3,'#c28690');
}

let atlasGalaxyBackdrop;
function distantGalaxies(){
  if(atlasGalaxyBackdrop)return atlasGalaxyBackdrop;
  const layer=document.createElement('canvas');
  layer.width=1800;
  layer.height=1050;
  const ctx=layer.getContext('2d');
  const sky=ctx.createRadialGradient(860,430,10,900,520,1050);
  sky.addColorStop(0,'#1b243e');sky.addColorStop(.64,'#111628');sky.addColorStop(1,'#04070d');
  ctx.fillStyle=sky;ctx.fillRect(0,0,layer.width,layer.height);
  // Distant, fixed stars stay much dimmer than actual navigable systems.
  for(let i=0;i<3800;i++){
    const x=F.random('field-x/'+i)*layer.width,y=F.random('field-y/'+i)*layer.height;
    const mag=F.random('field-l/'+i)**6;
    if(mag>.92)glow(ctx,x,y,3.8,'#a9c5ff30');
    ctx.globalAlpha=.13+.63*mag;
    ctx.fillStyle=i%6?'#acc6e6':'#f9dabb';
    ctx.fillRect(x,y,.75+mag,.75+mag);
  }
  ctx.globalAlpha=1;
  const galaxies=[
    {x:.16,y:.24,size:92,tilt:-.42,aspect:.42,arms:2,kind:'spiral',core:'#ffdfb8',arm:'#a8c4f4'},
    {x:.81,y:.74,size:74,tilt:.36,aspect:.22,arms:2,kind:'edge',core:'#ffe2bd',arm:'#c0cef2'},
    {x:.83,y:.22,size:58,tilt:-.68,aspect:.62,arms:3,kind:'spiral',core:'#ffe8ca',arm:'#9ec5ec'},
    {x:.22,y:.77,size:46,tilt:.24,aspect:.58,arms:2,kind:'elliptical',core:'#f5d6b4',arm:'#cdb2a8'},
    {x:.91,y:.48,size:40,tilt:-.28,aspect:.19,arms:2,kind:'edge',core:'#ffe0b4',arm:'#b5c6e6'},
    {x:.34,y:.18,size:28,tilt:.64,aspect:.46,arms:3,kind:'spiral',core:'#f6dfc6',arm:'#a5b8e4'},
    {x:.66,y:.86,size:26,tilt:-.35,aspect:.68,arms:2,kind:'elliptical',core:'#e8ccb8',arm:'#bda5c8'},
    {x:.52,y:.15,size:22,tilt:.12,aspect:.26,arms:2,kind:'edge',core:'#ffe6c6',arm:'#b8d0f0'},
    {x:.11,y:.56,size:20,tilt:-.82,aspect:.52,arms:2,kind:'spiral',core:'#ffe0c0',arm:'#a8c6ee'},
    {x:.73,y:.38,size:16,tilt:.45,aspect:.65,arms:2,kind:'elliptical',core:'#f2d7bc',arm:'#c5b4cc'},
  ];
  for(const [index,galaxy] of galaxies.entries()){
    const {x,y,size,tilt,aspect,arms,kind,core,arm}=galaxy;
    ctx.save();
    ctx.translate(x*layer.width,y*layer.height);
    ctx.rotate(tilt);
    ctx.scale(1,aspect);
    // Soft outer stellar halo + luminous golden bulge.
    glow(ctx,0,0,size*1.05,arm+'16');
    glow(ctx,0,0,size*.48,core+'2c');
    glow(ctx,0,0,size*.19,core+'a8');
    if(kind==='elliptical'){
      glow(ctx,0,0,size*.74,arm+'24');
      glow(ctx,0,0,size*.32,core+'66');
      for(let i=0;i<280;i++){
        const roll=tag=>F.random('distant-gal-e/'+index+'/'+i+'/'+tag);
        const rad=Math.pow(roll('r'),1.6)*size*.82;
        const ang=roll('a')*Math.PI*2;
        ctx.globalAlpha=(1-rad/(size*.86))*(.06+roll('l')*.22);
        disc(ctx,Math.cos(ang)*rad,Math.sin(ang)*rad,.35+roll()**3*1.0,rad<size*.3?core:arm);
      }
    }else if(kind==='edge'){
      // Smoothly feathered edge-on spindle with warm bulge + elliptical dark equatorial dust lane (no hard box edges).
      ctx.save();
      ctx.scale(1,.22);
      glow(ctx,0,0,size*1.02,arm+'55');
      glow(ctx,0,0,size*.48,core+'b8');
      ctx.restore();
      for(let i=0;i<520;i++){
        const roll=tag=>F.random('distant-gal-d/'+index+'/'+i+'/'+tag);
        const px=(roll('px')+roll('qx')-1)*size;
        const bx=px/(size*.32);
        const py=(roll('py')+roll('qy')-1)*size*(.14+.16*Math.exp(-bx*bx));
        const dist=Math.abs(px)/size;
        ctx.globalAlpha=(1-dist)*(.08+roll('l')*.34);
        disc(ctx,px,py,.32+roll()**4*1.1,dist<.32?core:arm);
      }
      // Subtle feathered dark equatorial dust lane across the bulge.
      ctx.save();
      ctx.globalAlpha=1;
      ctx.scale(1,.055);
      glow(ctx,0,0,size*.82,'rgba(3,4,8,0.68)');
      ctx.restore();
    }else{
      // Grand-design spiral with warm core, soft arm glow, and resolved knot speckles.
      for(let i=0;i<900;i++){
        const roll=tag=>F.random('distant-galaxy/'+index+'/'+i+'/'+tag);
        const radius=Math.pow(roll('radius'),.62);
        const angle=(i%arms)*2*Math.PI/arms+radius*3.8+(roll('spread')-.5)*(.28+.72*radius);
        const px=Math.cos(angle)*radius*size,py=Math.sin(angle)*radius*size;
        const intensity=(1-radius*.92)*(.06+roll('light')*.36);
        ctx.globalAlpha=intensity;
        const col=radius<.26?core:(roll('h2')<.07?'#f0a4bc':arm);
        const grain=.35+1.25*roll('grain')**4;
        disc(ctx,px,py,grain,col);
      }
    }
    ctx.restore();
  }
  // Faint deep-field background galaxy specks for subtle intergalactic depth.
  for(let i=0;i<36;i++){
    const roll=tag=>F.random('deep-field/'+i+'/'+tag);
    const gx=roll('x')*layer.width,gy=roll('y')*layer.height;
    const gs=2.5+roll('s')**2*6.5;
    ctx.save();
    ctx.translate(gx,gy);
    ctx.rotate(roll('t')*Math.PI);
    ctx.scale(1,.32+roll('a')*.55);
    const col=roll('c')<.45?'#f2d6b8':'#b2c8ee';
    ctx.globalAlpha=.18+roll('o')*.32;
    glow(ctx,0,0,gs,col+'55');
    disc(ctx,0,0,gs*.22,col);
    ctx.restore();
  }
  atlasGalaxyBackdrop=layer;
  return layer;
}

function galaxyArt(){
  const surface=canvas('galaxy-art');
  if(!surface)return;
  const {ctx,width,height}=surface,galaxy=F.primaryGalaxy;
  const scale=atlasScale(width,height);
  const project=point=>({x:width/2+(point.x-atlasCamera.x)*scale,y:height/2+(point.y-atlasCamera.y)*scale});
  const center=project({x:0,y:0}),rx=galaxy.width*scale/2,ry=galaxy.height*scale/2;
  ctx.fillStyle='#080b15';
  ctx.fillRect(0,0,width,height);
  ctx.save();
  ctx.globalAlpha=.84;
  ctx.drawImage(distantGalaxies(),0,0,width,height);
  // Fade down the unresolved density image on local approaches, so it
  // cannot obscure the stars and factions revealed by the player's survey.
  ctx.globalAlpha=Math.min(1,2.1/atlasCamera.zoom);
  ctx.drawImage(morrowTexture(),center.x-rx,center.y-ry,rx*2,ry*2);
  ctx.restore();
  const margin=Math.max(4,chartSight()*scale);
  const known=atlasKnownSystems().map(entry=>({...entry,...project(entry.point)}))
    .filter(({x,y})=>x>=-margin&&x<=width+margin&&y>=-margin&&y<=height+margin);
  paintAtlasFog(ctx,width,height,known,scale);
  if(atlasCamera.zoom<3){
    for(const [index,zone] of galaxy.zones.entries()){
      ctx.beginPath();
      ctx.ellipse(center.x,center.y,rx*zone.edge,ry*zone.edge,0,0,Math.PI*2);
      ctx.strokeStyle=zone.color+'95';
      ctx.lineWidth=1;
      ctx.setLineDash(index===galaxy.zones.length-1?[3,5]:[1.4,4]);
      ctx.stroke();
      ctx.setLineDash([]);
      const inner=galaxy.zones[index-1]?.edge??.05;
      const mid=(inner+zone.edge)/2;
      const x=center.x+rx*mid*.8,y=center.y-ry*mid*.6;
      if(x<0||x>width||y<0||y>height)continue;
      ctx.save();
      ctx.letterSpacing='.8px';
      ctx.font='bold 11px "Segoe UI", sans-serif';
      const text=zone.name.toUpperCase();
      const left=Math.min(x+12,width-ctx.measureText(text).width-8);
      atlasLabel(ctx,text,left,y+4,'#d7e2f0');
      ctx.restore();
      ctx.strokeStyle=zone.color;ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(left-15,y+3);ctx.lineTo(left-9,y-3);ctx.stroke();
    }
    ctx.strokeStyle='#9cb6cf6b';
    ctx.lineWidth=1;
    ctx.beginPath();
    for(let i=0;i<120;i++){
      const a=i*Math.PI/60,dx=Math.cos(a),dy=Math.sin(a),l=i%10===0?10:3;
      ctx.moveTo(center.x+dx*(rx+4),center.y+dy*(ry+4));
      ctx.lineTo(center.x+dx*(rx+4+l),center.y+dy*(ry+4+l));
    }
    ctx.stroke();
  }
  const bubble=galaxy.bubble;
  if(bubble.radius*scale<140)
    atlasZone(ctx,project,scale,width,height,{...bubble,id:'bubble',name:'Main Bubble',rx:bubble.radius,ry:bubble.radius,color:'#f3bd83'},3);
  FleetOps.territories(ctx,project,scale,width,height,true);
  const alienLimit=project(bubble).y-Math.max(3,bubble.radius*scale)*1.14-Math.max(2,80*scale);
  for(const zone of galaxy.activityZones)atlasZone(ctx,project,scale,width,height,zone,1.8,
    zone.id==='alien'?alienLimit:Infinity);
  paintRiftScar(ctx,project,galaxy);
  const explored=known.filter(entry=>entry.explored);
  for(const {x,y,type,point,visited,record} of known){
    if(visited||(type&&explored.some(entry=>F.distance(point,entry.point)<=chartSight()))){
      disc(ctx,x,y,atlasCamera.zoom>10?2.45:1.55,type?F.classes[type]??'#e2f5ff':'#a8c0d7');
      if(type&&scale>.33&&F.distance(point,bubble)<=bubble.radius&&FleetOps.mapFlag(record)){
        ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.strokeStyle='#ff6965';ctx.lineWidth=1.4;ctx.stroke();
      }
    }
  }
  updateAtlasPins(scale>=.075?known.filter(entry=>entry.visited&&entry.x>=0&&entry.y>=0&&entry.x<=width&&entry.y<=height):[]);
  renderAtlasSelection();
  const position=morrowPosition(F.originFor(state));
  if(position){
    const {x,y}=project(position);
    if(x>=0&&x<=width&&y>=0&&y<=height){
      ctx.beginPath();ctx.arc(x,y,7,0,2*Math.PI);
      ctx.strokeStyle='#0a161e';ctx.lineWidth=3.5;ctx.stroke();
      ctx.strokeStyle='#97ffe2';ctx.lineWidth=1.3;ctx.stroke();
      disc(ctx,x,y,3,'#9bffe6');
      atlasCallout(ctx,'You are here',x,y,-1,-28,'#abffea',width,height);
    }
  }
  const target=width*.18/scale,power=10**Math.floor(Math.log10(target));
  const scaleLy=([5,2,1].find(step=>step*power<=target)??1)*power;
  ctx.fillStyle='#e9e9f4';
  ctx.fillRect(width-18-scaleLy*scale,height-19,scaleLy*scale,1);
  for(let i=0;i<=4;i++)ctx.fillRect(width-18-i*scaleLy*scale/4,height-(i%4?21:24),1,i%4?3:6);
  atlasLabel(ctx,Math.round(scaleLy).toLocaleString('en-US')+' LY',width-18,height-25,'#e9e9f4','right');
}

function updateAtlasPins(entries){
  const layer=$('atlas-system-pins');
  const existing=new Map([...layer.children].map(pin=>[pin.dataset.system,pin]));
  for(const {id,x,y,record} of entries){
    let pin=existing.get(id);
    if(!pin){
      pin=document.createElement('button');
      pin.type='button';
      pin.className='atlas-system-pin';
      pin.dataset.system=id;
      const name=systemName(record);
      pin.title=name;
      pin.setAttribute('aria-label',name);
      pin.onclick=()=>{
        atlasSelectedSystem=id;
        renderAtlasSelection();
        for(const candidate of layer.children)candidate.setAttribute('aria-pressed',String(candidate===pin));
      };
      layer.append(pin);
    }
    pin.style.left=x+'px';
    pin.style.top=y+'px';
    pin.setAttribute('aria-pressed',String(id===atlasSelectedSystem));
    existing.delete(id);
  }
  for(const pin of existing.values())pin.remove();
}

function renderAtlasSelection(){
  const panel=$('atlas-system-details');
  const entry=atlasKnownSystems().find(system=>system.visited&&system.id===atlasSelectedSystem);
  panel.hidden=!entry;
  if(!entry)return;
  const name=systemName(entry.record);
  const detail=[F.regionName(entry.point),entry.type?stellarDisplayType(entry.type):'No survey on record',FleetOps.politics(entry.record)].filter(Boolean).join(' · ');
  panel.querySelector('strong').textContent=name;
  panel.querySelector('span').textContent=detail;
}

function wireAtlasZoom(element){
  const pointers=new Map();
  const update=()=>{
    if(atlasFrame)return;
    atlasFrame=requestAnimationFrame(()=>{
      atlasFrame=0;
      if(element.isConnected)galaxyArt();
    });
  };
  const zoom=(factor,x,y)=>{
    const {clientWidth:w,clientHeight:h}=element;
    const oldScale=atlasScale(w,h);
    atlasCamera.zoom=Math.min(8192,Math.max(1,atlasCamera.zoom*factor));
    const delta=1/oldScale-1/atlasScale(w,h);
    atlasCamera.x+=(x-w/2)*delta;
    atlasCamera.y+=(y-h/2)*delta;
  };
  const point=event=>{
    const rect=element.getBoundingClientRect();
    return {x:event.clientX-rect.left,y:event.clientY-rect.top};
  };
  element.parentElement.addEventListener('wheel',event=>{
    event.preventDefault();
    const {x,y}=point(event);
    zoom(Math.exp(-Math.max(-120,Math.min(120,event.deltaY))*.0038),x,y);
    update();
  },{passive:false});
  element.onpointerdown=event=>{
    if(event.button!==0||pointers.size>=2)return;
    pointers.set(event.pointerId,point(event));
    element.setPointerCapture(event.pointerId);
  };
  element.onpointermove=event=>{
    const prior=pointers.get(event.pointerId);
    if(!prior)return;
    const next=point(event);
    const other=[...pointers.entries()].find(([id])=>id!==event.pointerId)?.[1];
    if(other){
      const before=Math.hypot(prior.x-other.x,prior.y-other.y);
      const after=Math.hypot(next.x-other.x,next.y-other.y);
      zoom(Math.max(1,after)/Math.max(1,before),(prior.x+other.x)/2,(prior.y+other.y)/2);
    }
    const scale=atlasScale(element.clientWidth,element.clientHeight),weight=other?.5:1;
    atlasCamera.x-=(next.x-prior.x)*weight/scale;
    atlasCamera.y-=(next.y-prior.y)*weight/scale;
    pointers.set(event.pointerId,next);
    update();
  };
  const end=event=>pointers.delete(event.pointerId);
  element.onpointerup=element.onpointercancel=element.onlostpointercapture=end;
  element.onkeydown=event=>{
    const {clientWidth:w,clientHeight:h}=element;
    const scale=atlasScale(w,h);
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(direction){
      atlasCamera.x+=direction[0]*40/scale;atlasCamera.y+=direction[1]*40/scale;
    }else if(['+','=','-'].includes(event.key))zoom(event.key==='-'?1/1.35:1.35,w/2,h/2);
    else if(event.key==='Home')Object.assign(atlasCamera,{x:0,y:0,zoom:1});
    else return;
    event.preventDefault();
    update();
  };
}

function renderAtlas(){
  const here=F.originFor(state),position=morrowPosition(here);
  const coordinate=value=>Math.round(value).toLocaleString('en-US');
  const location=position
    ? 'Current position: '+systemName(here)+' · '+F.regionName(position)+' · '+
      (Discoveries.inScar(position)?'Rift Scar':F.activityZone(here)?.name??F.galacticStructure(position).band)+
      ' · X '+coordinate(position.x)+' LY · Y '+coordinate(position.y)+' LY'
    : 'Pathfinder is outside the mapped starter region.';
  $('atlas').innerHTML='<div class="panel flight-atlas"><div class="panel-heading"><div><h2>Morrow galaxy</h2><p>'+location+
    '</p></div><button id="atlas-front" type="button" title="Focus on faction territory and active war zones">⚔ Bubble front</button></div><div class="atlas-map-stage"><canvas id="galaxy-art" tabindex="0" role="img" aria-label="Morrow galaxy map. Scroll or pinch to zoom, drag to pan. Zoom in to select visited stars. Keyboard: arrows to pan, plus and minus to zoom, Home to reset."></canvas>'+
    '<div id="atlas-system-pins" role="group" aria-label="Visited systems"></div></div>'+
    '<div id="atlas-system-details" class="atlas-system-details" hidden><div role="status"><strong></strong><span></span></div>'+
    '<div class="actions">'+button('Plan to','atlas-plan','','','class="primary"')+button('Show on chart','atlas-chart','')+'</div></div></div>';
  wireAtlasZoom($('galaxy-art'));
  $('atlas-front').onclick=()=>{
    const canvas=$('galaxy-art'),w=canvas.clientWidth,h=canvas.clientHeight;
    const base=atlasScale(w,h)/atlasCamera.zoom;
    Object.assign(atlasCamera,{x:F.mainBubble.x,y:F.mainBubble.y,zoom:Math.min(8192,.43*Math.min(w,h)/(F.mainBubble.radius*base))});
    atlasSelectedSystem=null;
    galaxyArt();
  };
  galaxyArt();
}

function renderLibrary() {
  const entries = (title, description, rows) => '<article class="panel fits"><h2>' + title + '</h2><p class="subtle">' + description +
    '</p><dl class="library-rows">' + rows.map(([name, text, reward]) => '<div><dt>' + name + '</dt><dd>' + text +
      (reward ? '<small>' + reward + '</small>' : '') + '</dd></div>').join('') + '</dl></article>';
  const planetNotes = {
    Rocky: 'Solid, mineral-rich worlds that can support hardy life.',
    'Ice world': 'Frozen surfaces can conceal liquid reservoirs.',
    'Gas giant': 'Atmospheric layers can contain unusual compounds.',
    'Ice giant': 'A cold outer-orbit giant. Its atmosphere supports gas skimming.',
    'Iron world': 'A rare metal-rich world. Survey records are useful for Hull plates-paying contracts.',
    'Ocean world': 'Deep blue, green algae, red algae, and violet pigment variants share the same ocean and weather system.',
    'Ammonia ocean world': 'A cold world covered by ammonia-rich seas.',
    'Ammonia terrestrial world': 'Ammonia seas, ochre continents, and pale weather systems.',
    'Earthlike world': 'Water oceans, continents, polar ice, and variable clouds. Occasionally generated around cooler ordinary stars.',
    Desert: 'Dry worlds can hold exposed minerals and buried sites.',
    'Debris field': 'A source of salvage, including in systems with no planets.',
    'Barren / Airless': 'Cratered, low-gravity worlds suited to quiet outposts.',
    'Volcanic / Magma': 'Tidal heating or young tectonics expose heavy mineral deposits.',
    'Toxic / Greenhouse': 'Corrosive atmospheres contain volatile chemical compounds.',
    'Asteroid / Proto-belt': 'Dense mineral rings and unformed planetoids offer mining prospects.',
    'Anomalous / Ruin': 'Geometrically altered worlds bear possible pre-collapse or Fold traces.',
    'Sub-Neptune': 'Smaller than an ice giant, larger than any rocky world. The hazy atmosphere supports gas skimming.',
    'Eyeball world': 'One side always faces the star. Life keeps to the ring of twilight between scorched desert and ice.',
    'Carbon world': 'Graphite plains, tar seas and diamond ridges. Surface routes return carbon grains and carbon-rich dust.',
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
    'Red giant':'M or C class. A swollen star near its end, wrapped in shells of soot. The deep red ones are carbon stars. Corona tapping.',
    'White star':'An A-type main-sequence star like Sirius A. Rapid rotation broadens its equator and leaves the poles hotter and brighter. Supports corona tapping.',
    'Nova star':'A white dwarf draws gas from a red, orange or brown dwarf, a subgiant or a red giant into a disk. Watch for the hot spot where the stream hits. Accumulated gas ignites on the dwarf and throws off a shell. Core siphoning with an Abyssal Tap strains the hull a little.',
    'Red supergiant':'M Ia/Ib. High-output Corona tapping can damage the hull with a Corona Siphon.',
    'Blue supergiant':'O/B Ia+. Bright landmark with rapid Corona tapping.',
    'White dwarf':'Core siphoning with an Abyssal Tap.',
    'Protostar':'T Tauri class. Nebula-only. Optical glass and flux coils in surrounding debris.',
    'Wolf–Rayet':'Core siphoning from its exposed core.',
    'Pulsar':'Singularity tapping. Its pulses can reveal an additional scan contact.',
  };
  const columns = F.regionalStarOdds.map(weights => weights.reduce((sum, weight) => sum + weight, 0));
  const stars = '<article class="panel fits stellar-odds"><h2>Star types and regional odds</h2>' +
    '<p class="subtle">These are the initial odds in star-forming clouds. In clear space, other stars share the protostar odds. In remnants and wind bubbles, those rolls become red dwarfs. Nebula hosts, fixed depots, existing discoveries and special charts are separate.</p>' +
    '<div class="stellar-odds-scroll"><table><thead><tr><th scope="col">Primary object</th>' +
    names.map(name => '<th scope="col">' + name + '</th>').join('') + '</tr></thead><tbody>' +
    F.regionalStarTypes.map((type,index) => '<tr><th scope="row">' + stellarDisplayType(type) + '</th>' +
      F.regionalStarOdds.map((weights, region) => '<td>' + (weights[index] * 100 / columns[region]).toFixed(2) + '%</td>').join('') +
      '</tr>').join('') + '</tbody></table></div></article>' +
    entries('Stellar navigation and fuel', 'Landmarks, compact remnants, and fuel sources to look for.', Object.entries(stellarNotes).map(([type,note])=>[stellarDisplayType(type),note])) +
    entries('Stellar stages and variants', 'Look for pulses, expanding shells and the light of nearby nebulae. Your catalogue records each type separately.',
      Object.entries(catalogueStageNotes).map(([type,note])=>[type,note,F.fuelCollectionMethod(type)])) +
    entries('Special charts', 'These objects are found at fixed charts outside the standard random rolls.', [
      ['Supermassive black hole','Singularity tapping'],
      ['Quasar','Singularity tapping · high fuel yield, exotic sample and hull stress'],
      ['Accreting black hole','Microquasar · Singularity tapping, hull stress and a chance of flux coils'],
      ['Thorne–Żytkow object','Corona tapping and Singularity tapping at a separate compact core'],
      ['Binary black hole','Inspiral pair · Special charts and exceptionally rare random systems'],
      ['Close binary','Rare contact pair with a shared stellar envelope'],
      ['Compact binaries','Rare neutron star pairs with a black hole, another neutron star, or a white dwarf'],
      ['Rogue system','Use a parallax sweep to find starless worlds. Most are solitary and frozen. Some giants retain their moons, and rare worlds still glow with internal heat.'],
    ]);
  const planets = entries('Orbital bodies and deposits', 'Survey a system to see what is actually available.', Object.entries(F.planetTypes).map(([name, weights]) =>
      [name, planetNotes[name], weights.map((weight, i) => weight ? F.resources[i] : '').filter(Boolean).join(' · ') +
        ' · ' + Math.round(F.lifeChance[name] * 100) + '% life chance']));
  const bodyOdds = '<article class="panel fits stellar-odds"><h2>Orbital body generation</h2>' +
    '<p class="subtle">Base odds per orbital slot. The generator multiplies these weights by the region adjustments below, then normalizes them. Fixed and previously explored charts retain their bodies.</p>' +
    '<div class="stellar-odds-scroll"><table><thead><tr><th scope="col">Body type</th>' +
    F.bodyFamilies.map(family => '<th scope="col">' + family.name + '</th>').join('') + '</tr></thead><tbody>' +
    F.bodyTypes.slice(0,F.bodyFamilies[0].odds.length).map((type,index) => '<tr><th scope="row">' + type + '</th>' +
      F.bodyFamilies.map(family => '<td>' + family.odds[index].toFixed(2) + '%</td>').join('') + '</tr>').join('') +
    '</tbody></table></div></article>' +
    entries('Regional body modifiers', 'These factors apply before normalizing the body odds.', F.bodyRegionWeights.map((weights,index) =>
      [names[index], Object.entries(weights).map(([type,multiplier]) => type + ' ×' + multiplier).join(' · ')])) +
    entries('Rare planet variants', 'These rolls apply to newly charted systems.', [
      ['Ice giant','Outer-orbit Gas Giant or Ice World rolls can become Ice Giants. The chance rises toward the galactic rim.'],
      ['Iron world','A small fraction of Rocky and Airless world rolls become Iron Worlds. Survey two for the Iron World Survey contract.'],
      ['Sub-Neptune','Some smaller giants and larger solid worlds become Sub-Neptunes.'],
      ['Eyeball world','Solid worlds close to a cool star can be locked with one side towards it.'],
      ['Carbon world','A small fraction of solid worlds, more often around carbon stars.'],
    ]) +
    entries('Moons', 'What a moon becomes depends on its size and on the planet it circles.', [
      ['Asteroid moon','Captured rubble under 300 km across, too small to be round.'],
      ['Volcanic moon','Kneaded by the tides of a giant planet. Sulfur plains, lava lakes and tall plumes.'],
      ['Ocean moon','Cracked ice over a hidden sea, with geysers at the pole. A good place to look for life.'],
      ['Haze moon','Thick orange air over lakes of methane.'],
      ['Two-faced moon','Dark dust covers the half that leads along the orbit. The other half is bright ice.'],
      ['Living moon','Very rare. Seas and clouds in orbit around a giant.'],
    ]) +
    entries('Bodies per system', 'Empty rolls have a 90% chance to produce a debris field.', F.bodyFamilies.map(family =>
      [family.name, family.count.join('–') + ' bodies before fallback']));
  const life = entries('Life and biosignatures', 'Biological research yields flux coils. Territorial life requires a remote probe.', Object.entries(F.lifeTypes)
      .map(([name, info]) => [name, info.description, contactYield({kind:'bio',life:name})]));
  const signals = entries('Signals and secrets', 'After tuning, open Scanner → Local contacts or select the signal on its world or in orbit.', Object.entries(F.signalTypes)
      .map(([kind,info]) => [info.name, info.action, contactYield({kind})]));
  const scanners = entries('Scanner modes', 'Routine surveys and contact investigations use the same console.', [
      ['Spectrum tuning', 'Sweep the multi-band signature analyzer across Signals, Rocky, Giants, and Stellar peaks to illuminate each planetary group in real time. Used for system surveys and faint contacts.'],
      ['Data', 'Review unsold reports in Scanner → Data. Dock at a station or settlement and sell them under Data. Destruction erases unsold records, but your star chart stays mapped.'],
      ['Local contacts', 'Inspect a signal on its planet or moon, approach a drifting object, or start the investigation directly. Isolate faint interference to reveal its source.'],
      ['Long range', 'A discovery notification tells you when a new transmission arrives. Record bearings from different systems to triangulate a distant transmission. Return to the signal log to follow its clues.'],
      ['Parallax sweep', 'After a jump, look for a cold source in Scanner → Long range. Select the point that shifts between the two exposures, then mark the rogue system on your chart. Jump there to tune its full spectrum.'],
      ['Probe triangulation', 'Tap the scope or press Space when each beam crosses the bright arc. Three locked bearings reveal the contact. A miss keeps your earlier bearings.'],
      ['Light echoes', 'Open a luminous blue variable or hypergiant with a light echo. If a wreck catches the light, select Trace echo. Its position stays in ORBIT and the scanner after the flash fades. Approach the wreck to recover salvage.'],
      ['Echo tracking', 'Watch the automatic sonar pings reveal the echo bounce, slide the compass beam onto it, and hold steady to scan two bearings.'],
      ['Signal reconstruction', 'Tune Frequency, Amplitude, and Phase on the dual-trace oscilloscope until your live waveform locks onto the dashed reference trace.'],
      ['Spectral Survey', 'Drag across the precision tracking scope to ride a remote star’s drifting emission beam across 3 lock checkpoints out to ' + F.deepScanner.margin + ' ly past your jump range, more with survey arrays. Holding dead-center engages up to 2× lock boost.'],
    ]);
  const fuel = entries('Fuel collection', 'Survey the system before collecting fuel. Fitted modules determine available methods and speed.', [
      ['Gas skimming', 'Collect hydrogen from gas and ice giants.', '15 / 30 / 45 fuel/min with Field Skimmer / Corona Siphon / Abyssal Tap'],
      ['Corona tapping', 'Collect fuel from eligible stars. Rates vary by stellar type.', '25–50 fuel/min with Corona Siphon · 50–100 with Abyssal Tap'],
      ['Core siphoning', 'Collect fuel from a stellar remnant while keeping the core frequency in sync.', '120 fuel/min with Abyssal Tap'],
      ['Singularity tapping', 'Collect fuel from a black hole, magnetar or neutron star. Rates vary by source.', '90–150 fuel/min with Abyssal Tap'],
    ]);
  const exotics = entries('Flux coils', 'Manufacture these at Homebase → Industry or recover them from rare signals and stellar harvesting.', [
      ['Ship upgrades', 'Used in advanced drives, larger fuel cells, cargo racks, and advanced hulls.'],
      ['Infrastructure', 'Used for shipyards, trade berths, packed depots, research facilities, and beacon upgrades.'],
      ['Deep-field searches', 'Each Deep Scanner search requires 3 flux coils and returns 5.'],
    ]);
  const rings = entries('Rings and debris disks', 'Prototype odds guided by observations. Actual frequencies outside our Solar System are uncertain.', [
      ['Gas giants', '82% have visible rings in FRONTIER, including 18% with broad rings.'],
      ['Solid and ocean worlds', 'Visible rings are rare, ranging from 0.3% on ocean worlds to 2% on ice worlds.'],
      ['Stars', 'Some surveyed stars have a circumstellar debris disk. The yellow-dwarf setting is 15%.'],
    ]);
  const nebulae = entries('Nebulae', 'Rare clouds of dust and gas. Each kind changes scans, fuel collection, ring mining and fights inside it.', F.nebulaTypes.map(type => [type.name, type.detail, type.effectsSummary]).concat([
      ['Threnody Nebula', 'Morrow · Main Bubble · 15 ly around Threnody', 'Guaranteed anomaly at Threnody']
    ]));
  const standing = entries('Pilot standing', 'Frontier Standing measures your reliability. Faction reputation affects port prices and access.', [
    ['Frontier Standing', (state.frontierStanding ?? 50) + ' / 100'],
    ...Object.entries(F.factionNames).map(([id,name]) =>
      [name, (state.factionReputation?.[id] ?? 0) + ' reputation'])
  ]);
  const sites = entries('Settlements, outposts and stations', 'Survey a system to identify its local sites. Passenger transfer, supported refueling and basic repairs are available.', 
    Object.values(F.siteDefinitions).map(([name,category]) => [name,category.replaceAll('_',' ')]));
  const territories = entries('Activity regions', 'The galaxy atlas marks known activity beyond the Main Bubble.', [
    ['Alien activity','Patrol sightings begin just north of the Main Bubble and extend halfway through the Deep Dark. Survey a system and track a patrol to make contact.'],
    ['Pirate activity','A smaller Iron Reaver pocket overlaps the eastern edge of the Main Bubble. Survey nearby systems to identify pirate patrols.'],
    ['Hidden Mini-Bubble','An off-grid Meridian Drift sanctuary south of the galactic center, marked on the galaxy atlas.'],
  ]);
  const intel=(state.rescueIntel||[]).flatMap(lead=>{
    const star=F.recordAt(state.seed,lead.system);
    return F.chartable(state,star)?[[systemName(star),'X '+Number(lead.x)+' LY · Y '+Number(lead.y)+' LY']]:[];
  });
  const leads = entries('Rescue intelligence', 'Coordinates are relative to Morrow’s galactic center.',intel);

  library.innerHTML = '<div class="library-sections">' +
    section('exploration', 'Exploration', territories + stars + planets + bodyOdds + nebulae + rings + sites + (intel.length ? leads : '')) +
    section('factions', 'Factions', standing + FrontierDossiers.library()) +
    section('scanning', 'Scanning and signals', scanners + signals + life) +
    section('fuel', 'Fuel and harvesting', fuel) +
    section('resources', 'Resources and upgrades', exotics) + '</div>';
}

let missionTab=null, profileTab='ranks';
function renderMissions() {
  const claimed=state.missionClaims||[];
  const complete=F.campaignComplete(state);
  const coreSurveyed=surveyedAt(anchorageCoreId);
  const discoveryGoals=DiscoveryUI.cards()+ReceiverUI.cards();
  const eater=state.lightEaterMission;
  const eaterGoal=eater?'<article class="panel mission-card"><h3>The Light-Eater</h3><p>An inverted void star intercepted your jump toward '+
    portEscape(passengerStop(state,eater.destination))+'.</p><p>'+
    (eater.exit?'Escape telemetry logged. The source of the inversion remains open.':'Select a system on the nav chart and jump to capture an escape trace.')+
    '</p>'+button('Locate interrupted route','locate-exploration-goal',eater.destination)+'</article>':'';
  let knownRuin=state.ruinMission;
  if(!knownRuin){
    for(const id of F.surveys(state)){
      const record=F.recordAt(state.seed,id);
      const planet=record&&worldStore.surveyed(state.seed,record).planets.find(body=>body.type==='Anomalous / Ruin');
      if(!planet)continue;
      knownRuin={system:id,planet:planet.name};
      break;
    }
  }
  const ruinsGoal=knownRuin?'<article class="panel mission-card"><h3>Patterns in the Stone</h3>'+
    '<p>Your first anomalous world was '+portEscape(orbitalName(knownRuin.system,knownRuin.planet))+'.</p><p>'+
    (knownRuin.logged?'Surface reading archived. The maker and purpose of the pattern remain unknown.':'Return to the surveyed system to archive the planet’s surface reading.')+
    '</p><div class="actions">'+button('Locate anomalous world','locate-exploration-goal',knownRuin.system)+
    (knownRuin.logged?'':button('Archive reading','ruin-investigate','',state.location!==knownRuin.system?'Return to the survey system first.':''))+
    '</div></article>':'';
  const coreGoal='<article class="panel mission-card'+(coreSurveyed?' mission-claimed':'')+'"><div class="eyebrow">Exploration goal</div><h3>Heart of Morrow</h3>'+
    '<p class="subtle">Reach Anchorage 520 at the center of the Morrow galaxy and complete its system survey.</p>'+
    '<p class="mission-status">'+(coreSurveyed?'Complete · Anchorage 520 surveyed':'Survey pending · Anchorage 520')+'</p>'+
    '<div class="actions">'+button('Locate Anchorage 520','locate-exploration-goal',anchorageCoreId)+'</div></article>';
  const contract=state.contract;
  const offers=contract?F.contracts.offers.filter(offer=>offer.id===contract.id):F.contracts.offers;
  const board='<div class="mission-grid">'+offers.map(offer=>{
      const target=contract?.name||(['delivery','rescue'].includes(offer.id)?F.contracts.localTarget(state,offer.id)?.name:'');
      const ready=contract&&contract.progress>=offer.goal;
      const localTurnIn=['delivery','rescue'].includes(offer.id)&&!ready;
      return '<article class="panel mission-card'+(ready?' mission-ready':'')+'"><h3>'+offer.title+'</h3><p class="subtle">'+offer.detail+(target?' · '+target:'')+
        '</p>'+(contract?'<div class="mission-progress"><progress max="'+offer.goal+'" value="'+Math.min(contract.progress,offer.goal)+'"></progress><span>'+
          Math.min(contract.progress,offer.goal)+'/'+offer.goal+'</span></div>':'')+
        '<p class="detail-note">Reward · '+materials(offer.reward)+(localTurnIn?' · Ship inventory at turn-in':' · Homebase')+'</p><div class="actions">'+(contract?
          (localTurnIn?'':button('Collect payout','contract-claim','',F.contracts.claimQuote(state),ready?'class="primary"':''))+
          button('Abandon contract','contract-abandon',''):
          button('Accept contract','contract-accept',offer.id,F.contracts.quote(state,offer.id)))+'</div></article>';
    }).join('')+'</div>';
  // Campaign missions, grouped by theme. Ready to claim first, claimed last.
  const missionState=mission=>{
    const redeemed=claimed.includes(mission.id);
    const progress=redeemed?mission.goal:Math.min(mission.goal,mission.progress(state));
    const reason=!state.home?'Found a homebase to receive supplies.':state.battle?'Finish the engagement first.':progress<mission.goal?'Complete the objective first.':'';
    return {mission,redeemed,progress,reason,ready:!redeemed&&progress>=mission.goal};
  };
  const card=({mission,redeemed,progress,reason,ready})=>'<article class="panel mission-card'+(redeemed?' mission-claimed':ready?' mission-ready':'')+'">'+
    (ready?'<span class="mission-flag">Ready to claim</span>':'')+'<h3>'+mission.title+'</h3><p class="subtle">'+mission.detail+'</p>'+
    '<div class="mission-progress"><progress max="'+mission.goal+'" value="'+progress+'" aria-label="'+mission.title+' progress"></progress>'+
    '<span>'+progress+'/'+mission.goal+'</span></div><p class="detail-note">Reward · '+materials(mission.reward)+'</p><div class="actions">'+
    (redeemed?'<span class="signal-done">Claimed</span>':button('Claim supplies','mission-claim',mission.id,reason,ready?'class="primary"':''))+'</div></article>';
  const order=entry=>entry.ready?0:entry.redeemed?2:1;
  const themes=[['Homebase',['home','haul','factory','trade']],['Exploration',['survey','vesper']],['Combat · optional',['shield']]];
  const all=F.missions.map(missionState), byId=Object.fromEntries(all.map(entry=>[entry.mission.id,entry]));
  const campaign=all.filter(entry=>entry.mission.id!=='tutorial'), doneCount=campaign.filter(entry=>entry.redeemed).length;
  const campaignBody=themes.map(([name,ids])=>{
    const entries=ids.map(id=>byId[id]).filter(Boolean).sort((a,b)=>order(a)-order(b));
    return '<div class="mission-theme"><h3 class="mission-theme-title">'+name+' <span>'+entries.filter(e=>e.redeemed).length+'/'+entries.length+'</span></h3>'+
      '<div class="mission-grid">'+entries.map(card).join('')+'</div></div>';
  }).join('');
  // Flight school checklist.
  const school=byId.tutorial, steps=F.tutorial.map(step=>({...step,ok:step.done(state)})), current=steps.find(step=>!step.ok);
  const checklist='<ol class="tutorial-steps">'+steps.map((step,i)=>'<li class="'+(step.ok?'done':step===current?'current':'')+'"'+(step===current?' aria-current="step"':'')+'>'+
    '<span class="tutorial-mark" aria-hidden="true">'+(step.ok?'✓':i+1)+'</span><div><strong>'+step.title+'</strong>'+
    (step===current?'<p>'+step.hint+'</p><div class="actions">'+button(step.view==='homebase'?'Open homebase':'Open star chart','mission-go',step.view,'','class="primary"')+'</div>':'')+
    '</div></li>').join('')+'</ol>';
  const schoolPanel='<section class="panel tutorial-panel"><div class="eyebrow">Flight school · '+school.progress+'/'+school.mission.goal+'</div>'+
    '<h2>Learn the ropes</h2><p class="subtle">A short guided run through the basics. Steps tick off as you play, in any order.</p>'+checklist+
    '<div class="tutorial-reward"><span class="detail-note">Graduation reward · '+materials(school.mission.reward)+' to homebase</span>'+
    button('Claim reward','mission-claim','tutorial',school.reason,school.ready?'class="primary"':'')+'</div></section>';
  const anomalies=discoveryGoals||eaterGoal||ruinsGoal;
  const contractReady=contract&&contract.progress>=(F.contracts.offers.find(o=>o.id===contract.id)?.goal??Infinity);
  const readyEntries=all.filter(entry=>entry.ready&&entry.mission.id!=='tutorial');
  const crewRequests=CrewRoster.requests(state);
  const ready=readyEntries.length+(school.ready?1:0)+(contractReady?1:0)+crewRequests.ready;
  const status=complete?'Campaign goal complete':(claimed.includes('trade')||byId.trade.progress?'Supply line established':'Supply line pending')+
    ' · '+(claimed.includes('vesper')||byId.vesper.progress>=2?'Vesper surveyed':'Vesper survey pending');
  const group=(eyebrow,title,intro,body)=>'<section class="mission-group"><div class="mission-group-head"><div class="eyebrow">'+eyebrow+'</div><h2>'+title+'</h2>'+
    (intro?'<p class="subtle">'+intro+'</p>':'')+'</div>'+body+'</section>';
  const categories=[
    ...(ready?[['ready','Ready to claim',String(ready)]]:[]),
    ...(school.redeemed?[]:[['school','Flight school',school.progress+'/'+school.mission.goal]]),
    ['campaign','Campaign',doneCount+'/'+campaign.length],
    ['contracts','Contracts',contract?(contractReady?'ready':'1 active'):offers.length+' open'],
    ['crew','Crew',crewRequests.label],
    ['exploration','Exploration',anomalies?'goals · anomalies':'goals'],
    ['story','Story','']];
  if(!categories.some(([id])=>id===missionTab))missionTab=ready?'ready':school.redeemed?'campaign':'school';
  const bodies={
    ready:()=>group('Rewards waiting','Ready to claim','Everything you can claim right now, across every category.',
      (school.ready?schoolPanel:'')+'<div class="mission-grid">'+readyEntries.map(card).join('')+'</div>'+(contractReady?board:'')+crewRequests.waiting),
    crew:()=>group('Shipboard','Crew requests','Personal requests follow their owner. Keep them on duty and complete each step in order.',crewRequests.body),
    school:()=>schoolPanel,
    campaign:()=>group('Campaign · '+doneCount+'/'+campaign.length+' claimed','Reach Vesper','Establish a staffed supply line and survey your first system in Vesper. Rewards are delivered to homebase.',
      '<p class="mission-status">'+status+'</p><div class="mission-total"><progress max="'+campaign.length+'" value="'+doneCount+'" aria-label="Campaign progress"></progress></div>'+campaignBody),
    contracts:()=>group('Local work','Contracts','Pick up contracts at homebase. Claim general rewards here or collect delivery and rescue rewards at the turn-in.',board),
    exploration:()=>group('Far reaches','Exploration','Long-range goals and anomalies you have logged.',
      ExpeditionUI.log()+'<h3 class="mission-theme-title">Goals</h3><div class="mission-grid">'+coreGoal+'</div>'+
      '<h3 class="mission-theme-title">Anomalies</h3>'+(anomalies?'<div class="mission-grid">'+discoveryGoals+eaterGoal+ruinsGoal+'</div>':
        '<p class="subtle">No anomaly investigations logged yet. Strange readings will appear here.</p>')),
    story:()=>'<section class="mission-group">'+FrontierDossiers.render(state,F.surveys(state).map(id=>worldStore.surveyed(state.seed,F.recordAt(state.seed,id))))+'</section>',
  };
  const nav='<nav class="tabs mission-tabs" aria-label="Mission categories">'+categories.map(([id,label,count])=>
    button(label+(count?' <span class="mission-tab-count'+(id==='ready'?' ready':'')+'">'+count+'</span>':''),'mission-tab',id,'','aria-pressed="'+(missionTab===id)+'"')).join('')+'</nav>';
  $('missions').innerHTML=nav+bodies[missionTab]()+
    (school.redeemed&&missionTab==='campaign'?'<p class="subtle mission-footnote">Flight school complete.</p>':'');
}

// Ship and port use the same roster, duty stations and crew commands.
document.addEventListener('click',async event=>{
  if(event.target.closest('[data-crew-shop]')&&state.portDock){
    const index=FrontierPorts.sites(state.seed,portContactSystem(),state.warFront).findIndex(site=>site.id===state.portDock);
    if(index>=0)contactPort(index,'crew');
    return;
  }
  const control=event.target.closest('button[data-crew-cmd]');
  if(!control)return;
  const {crewCmd:type,id,nick,berth}=control.dataset;
  const command={type,id};
  const choice=control.parentElement.querySelector('select')?.value;
  if(type==='crew-story')command.op=control.dataset.op;
  if(type==='crew-rename'){
    const value=prompt('New nickname (up to 18 characters)',nick);
    if(!value?.trim())return;
    command.nick=value.trim();
  }
  if(type==='ship-watch')Object.assign(command,{op:'post',member:id,room:choice,ship:state.activeShip});
  if(type==='crew-board'){
    command.berth=Number(berth??choice);
    if(berth!==undefined)command.id=choice;
  }
  if(type==='crew-dismiss'&&!confirm('Dismiss '+control.dataset.name+'? They leave the ship for good.'))return;
  control.disabled=true;
  const accepted=await change(command);
  if(control.isConnected)control.disabled=false;
  if($('port-contact-dialog')?.open){
    FrontierPortComms.result(command,accepted,$('feedback').textContent);
    displayPortContact();
  }
});

// Pilot career ranks: one card per path with its level, progress and perks.
function careerPanelMarkup() {
  const career=globalThis.FrontierCareer?.summary(state);
  if(!career)return '<p class="subtle">Career data is not available yet.</p>';
  return '<section class="panel career-panel"><div class="career-head"><div><div class="eyebrow">Pilot career · rank '+career.rank+'</div>'+
    '<h2>'+portEscape(career.title)+'</h2><p class="subtle">Every path levels on its own. Each new level sends hull plates, optical glass and, from level 4, flux coils to homebase stores.</p></div></div>'+
    '<div class="career-paths">'+career.paths.map(path=>'<article class="career-path" style="--path:'+path.color+'">'+
      '<header><span class="career-icon" aria-hidden="true">'+path.icon+'</span><div><strong>'+path.name+'</strong><small>'+path.title+'</small></div>'+
      '<b class="career-level" aria-label="Level '+path.level+'">'+path.level+'</b></header>'+
      '<div class="career-bar"><progress max="1" value="'+path.progress.toFixed(3)+'" aria-label="'+path.name+' progress to the next level"></progress></div>'+
      '<p class="career-xp">'+(path.next===null?path.xp.toLocaleString('en-US')+' XP · max level':
        (path.xp-path.floor).toLocaleString('en-US')+' / '+(path.next-path.floor).toLocaleString('en-US')+' XP to level '+(path.level+1))+'</p>'+
      '<p class="career-info">'+path.info+'</p>'+
      (path.next===null?'':'<p class="career-reward">Next reward · '+materials(FrontierCareer.reward(path.level+1))+'</p>')+
      '<ul class="perk-list">'+(path.perks||[]).map(perk=>'<li class="perk'+(perk.unlocked&&perk.live?' on':'')+(perk.live?'':' soon')+'"><b>'+perk.name+'</b><small>Level '+perk.level+' · '+perk.info+
        '</small></li>').join('')+'</ul></article>').join('')+'</div></section>';
}

// Profile: ranks, social and exploration data as tabs. The social pane is mounted once and kept, so its forms survive re-renders.
function renderProfile() {
  const root=$('profile');
  if(!$('profile-social')){
    root.innerHTML='<nav class="tabs profile-tabs" aria-label="Profile sections"></nav>'+
      '<div id="profile-display" class="profile-pane panel"></div>'+
      '<div id="profile-ranks" class="profile-pane"></div><div id="profile-social" class="profile-pane"></div><div id="profile-exploration" class="profile-pane panel"></div>';
  }
  const tabs=[['ranks','Ranks'],['social','Social'],['exploration','Exploration data'],['display','Display']];
  root.querySelector('.profile-tabs').innerHTML=tabs.map(([id,label])=>button(label,'profile-tab',id,'','aria-pressed="'+(profileTab===id)+'"')).join('');
  for(const [id] of tabs)$('profile-'+id).hidden=id!==profileTab;
  if(profileTab==='display'){
    const active=StellarPlasma.enabled?'plasma':'classic';
    $('profile-display').innerHTML='<div class="bridge-options"><h3>Cockpit</h3>'+
      '<div class="profile-tabs">'+Array.from(bridgePicker.options,option=>
        button(option.textContent.split(' · ').pop(),'bridge-design',option.value,'','aria-pressed="'+option.selected+'"')).join('')+'</div></div>'+
      '<h3>Star rendering</h3>'+
      '<p>Choose how stars, planets, moons, smaller bodies and stations look on this device.</p>'+
      '<div class="profile-tabs">'+['plasma','classic'].map(mode=>button(mode==='plasma'?'Plasma':'Classic','star-renderer',mode,'','aria-pressed="'+(mode===active)+'"')).join('')+'</div>'+
      (StellarPlasma.failed&&StellarPlasma.enabled?'<p>WebGL 2 unavailable. Using Classic.</p>':'');
  }
  if(profileTab==='ranks')$('profile-ranks').innerHTML=careerPanelMarkup();
  if(profileTab==='social')FrontierSocial.mount($('profile-social'));
  if(profileTab==='exploration'){
    const pane=$('profile-exploration'), data=FrontierOnline.exploration?.();
    pane.replaceChildren();
    if(data)pane.append(FrontierOnline.explorationPanel(data));
    else pane.innerHTML='<p class="subtle">Exploration data loads with your pilot profile. Survey a system to start your records.</p>';
  }
}

const desktopSidebar=matchMedia('(min-width:681px)');
const flightHeader=$('flight-header');
const flightBrand=flightHeader.querySelector('.brand');
const pilotTools=$('pilot-tools');
const pilotControls=[flightHeader.querySelector('.top-controls'),$('install')];
const railKey='frontier.compactSidebar';
function setCompactSidebar(compact){
  document.documentElement.classList.toggle('deck-compact',compact);
  const toggle=$('deck-collapse');
  toggle.title=compact?'Expand sidebar':'Collapse sidebar';
  toggle.setAttribute('aria-label',toggle.title);
  for(const item of $('deck-nav').querySelectorAll('button')){
    if(compact)item.title=item.getAttribute('aria-label');
    else item.removeAttribute('title');
  }
}
try{setCompactSidebar(localStorage.getItem(railKey)==='1');}catch{}
$('deck-collapse').addEventListener('click',()=>{
  const compact=!document.documentElement.classList.contains('deck-compact');
  setCompactSidebar(compact);
  requestAnimationFrame(resizeFlightView);
  try{localStorage.setItem(railKey,compact?'1':'0');}catch{}
});
pilotTools.addEventListener('toggle',()=>{$('debug-chatter-status').hidden=true;});
pilotTools.addEventListener('click',event=>{
  if(event.target.closest('#crew-voice-toggle'))$('debug-chatter-status').hidden=true;
  if(event.target.closest('[data-view],#mix-open,#pilot-account,#battle-lab,#discovery-lab,#signal-lab,[data-action="debug-teleport"],[data-action="debug-mirror-flare"]'))pilotTools.hidePopover();
});

function placeDebugControls(){
  const target=desktopSidebar.matches?pilotTools:$('inspect');
  if(orbitalDebugControls.parentElement!==target)target.append(orbitalDebugControls);
}

function placeFlightHeader() {
  const sidebar=serverReady&&desktopSidebar.matches;
  const brandTarget=sidebar?$('sidebar-brand'):flightHeader;
  const statusTarget=sidebar?$('sidebar-status'):flightHeader;
  if(flightBrand.parentElement!==brandTarget)brandTarget.prepend(flightBrand);
  if($('telemetry').parentElement!==statusTarget)statusTarget.append($('telemetry'));
  const toolsTarget=sidebar?pilotTools:flightHeader;
  if(pilotControls[0].parentElement!==toolsTarget)toolsTarget.append(...pilotControls);
  if(sidebar)$('pilot-name').textContent=$('pilot-account')?.textContent||'Profile';
  else if(pilotTools.matches(':popover-open'))pilotTools.hidePopover();
  if(serverReady)placeDebugControls();
  flightHeader.hidden=sidebar;
}
desktopSidebar.addEventListener('change',placeFlightHeader);

function render() {
  if(view==='social'){view='profile';profileTab='social';}
  if(practiceFit&&view!=='ship')endPracticeFit();
  if(state.interstice)view='chart';
  if (!serverReady) return;
  if (view !== 'chart'){stopOrbitalAudio();FlightAudio.stopSkim();}

  $('sidebar-dock').innerHTML=view==='chart'?'':dockShortcut();
  $('front-resume').hidden=!state.sortie;
  renderFlightReadouts();
  for (const tab of document.querySelectorAll('[data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  for (const id of ['chart', 'atlas', 'ship', 'homebase','missions','journal','economy','library','catalogue','arena','profile']) $(id).hidden = id !== view;
  renderActiveView();
}

function renderFlightReadouts(){
  $('telemetry').innerHTML =
    '<button type="button" class="economy-wallet" data-view="economy" title="Morrows">'+formatMorrows(FrontierPorts.wallet(state))+'</button>'+
    '<span id="telemetry-passengers"></span>'+
    (state.scoop ? '<span class="scoop-hud">' + fuelSymbol + ' <strong data-scoop-clock>' + scoopClock() + '</strong></span>' : '');
  renderPassengerHud();
  $('telemetry').querySelector('[data-view="economy"]').setAttribute('aria-pressed', String(view==='economy'));
}

function renderActiveView(){
  if (view === 'chart') renderChart();else {ChartDecks.suspend();CrewComms.hideChart();}
  if (view === 'ship') renderShip();else WatchUI.reset();
  if (view === 'homebase') renderHomebase();
  if (view === 'missions') renderMissions();
  if (view === 'atlas') renderAtlas();
  if (view === 'library') renderLibrary();
  if (view === 'economy') renderEconomy();
  if (view === 'catalogue') renderCatalogue();
  if (view === 'arena') ShipCombat.renderPractice($('combat-practice'),state,combatScene());
  if (view === 'profile') renderProfile();
  if (view === 'journal') {
    $('journal').innerHTML = '<div class="journal-inner"><h2>Flight log</h2><p class="subtle">' + F.surveys(state).length +
      ' systems scanned · ' + state.mined.length + ' salvage sites recovered · ' + (state.investigated || []).length + ' signals investigated</p><ul class="log">' +
      state.log.map(entry => '<li class="' + entry.kind + '">' + displayFlightMessage(entry.text) + '</li>').join('') + '</ul></div>';
  }
}

async function puzzleAction(action, value) {
  if(action==='event-data'||action==='event-contacts'){
    completedEvent=null;
    renderChart();
    ReceiverUI.open(action==='event-data'?'archive':'local');
    return true;
  }
  if (action === 'event-complete-close') {
    completedEvent = null;
    renderChart();
    return true;
  }
  if (action === 'puzzle-close') {
    if(puzzle?.mode==='faint'&&orbitalFocus?.contact)orbitalFocus=orbitalSignal=null;
    const trigger = puzzle.mode === 'contact' ? 'signal-open' : 'puzzle-open';
    const triggerValue = puzzle.id ?? puzzle.mode;
    puzzle = null;
    renderChart();
    const focusTarget=triggerValue==='faint'?'#chart [data-receiver="local"]':'[data-action="' + trigger + '"][data-value="' + triggerValue + '"]';
    document.querySelector(focusTarget)?.focus({preventScroll:true});
    return true;
  }
  if (action === 'puzzle-open' || action === 'signal-open') {
    if(action==='signal-open'){
      const row=systemScan().find(c=>c.id===value);
      if(!row||row.pending)return true;
      if(EncounterFlight.supports(row)){flyToContact(row);return true;}
    }
    completedEvent = null;
    puzzle = action === 'puzzle-open' ? { mode: value } : { mode: 'contact', id: value };
    // Patrol tracker (Combat 15): the first bearing starts locked.
    if (value === 'patrol' && globalThis.FrontierCareer?.has(state, 'patrol-tracker')) puzzle.locks = [F.signalPuzzle(state.seed, F.patrolSignal(F.originFor(state))).bearings[0]];
  } else if (action === 'contact-debug-skip') {
    if (!F.debugMode(state) || commandBusy) return true;
    const record = F.originFor(state);
    const isPatrol = puzzle?.mode === 'patrol';
    const signal = isPatrol ? F.patrolSignal(record) : F.systemSignals(state.seed,worldStore.surveyed(state.seed,record)).find(s => s.id === (puzzle?.id ?? value));
    if (!signal) return true;
    const task = F.signalPuzzle(state.seed, signal);
    FlightAudio.play('lock');
    if (await change({ type: isPatrol ? 'track' : 'investigate', target: signal.id, proof: String(task.answer) })) {
      const next = $('inspect').querySelector('button:not(:disabled)');
      (next || $('node-' + selected))?.focus({ preventScroll: true });
    }
    return true;
  } else if (action === 'echo-aim') {
    puzzle.bearing = Number(value);
  } else if (action === 'echo-lock') {
    const record = F.originFor(state);
    const isPatrol = puzzle.mode === 'patrol';
    const signal = isPatrol ? F.patrolSignal(record) : F.systemSignals(state.seed,worldStore.surveyed(state.seed,record)).find(signal => signal.id === puzzle.id);
    const task = F.signalPuzzle(state.seed, signal);
    puzzle.locks ??= [];
    const bearing = Number(value);
    if (bearing !== task.bearings[puzzle.locks.length]) {
      $('puzzle-status').textContent = 'Weak echo. Aim for a 100% return.';
      return true;
    }
    FlightAudio.play('lock');
    if (puzzle.locks.length) {
      change({ type: isPatrol ? 'track' : 'investigate', target: signal.id, proof: [puzzle.locks[0], bearing].join(',') });
      document.querySelector('[data-action=engage]')?.focus({ preventScroll: true });
      return true;
    }
    puzzle.locks.push(bearing);
  } else if (action === 'strip-add') {
    (puzzle.strips ??= []).push(Number(value));
  } else if (action === 'strip-remove') {
    if (Array.isArray(puzzle.strips)) puzzle.strips.splice(Number(value), 1);
  } else if (action === 'strip-reset') {
    puzzle.strips = [];
  } else if (action === 'strip-undo') {
    puzzle.strips.pop();
  } else if (['probe-answer', 'strip-answer'].includes(action)) {
    const command = { type: 'investigate', target: puzzle.id, proof: action === 'strip-answer' ? puzzle.strips.join(',') : value };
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
  const panel = $('puzzle-status')?.closest('.scan-console');
  const next = keepFocus || panel?.querySelector('input, button:not(:disabled)');
  next?.focus();
  if (action === 'echo-lock' && $('puzzle-status')) $('puzzle-status').textContent = 'First bearing logged. Sweep again for the second return.';
  return true;
}
const debugNameJump = $('debug-name-jump');
const debugNameMatches = $('debug-name-matches');
debugNameJump.elements.systemName.addEventListener('input', () => {
  debugNameMatches.hidden = true;
  debugNameMatches.replaceChildren();
});
debugNameJump.addEventListener('submit', event => {
  event.preventDefault();
  const name=debugNameJump.elements.systemName.value.trim().replace(/\s+/g,' ').toLowerCase();
  if(name==='in-between'||name==='in between'){
    if(pilotTools.matches(':popover-open'))pilotTools.hidePopover();
    change({type:'debug-interstice'});
    return;
  }
  const matchesById=new Map(F.systemsNamed(state.seed,name).map(star=>[star.id,star]));
  for(const entry of systemNames.values()){
    if(entry.name.toLowerCase()===name)matchesById.set(entry.id,F.recordAt(state.seed,entry.id));
  }
  const matches=[...matchesById.values()].filter(star=>F.chartable(state,star));
  if (!matches.length) {
    $('feedback').textContent = 'No system found. Enter the full system name.';
    return;
  }
  if (matches.length > 1 && debugNameMatches.hidden) {
    const choices = matches.map(star => {
      const {galaxy,sector} = F.address(star.id);
      return new Option(star.name+' · '+F.galaxies[galaxy]+' · '+F.sectors[sector],star.id);
    });
    debugNameMatches.replaceChildren(new Option('Choose a chart',''),...choices);
    debugNameMatches.hidden = false;
    debugNameMatches.focus();
    return;
  }
  const target = matches.length === 1 ? matches[0] : matches.find(star=>star.id===debugNameMatches.value);
  if (!target || target.id === state.location) {
    $('feedback').textContent = target ? 'You are already in that system.' : 'Choose a chart for that system.';
    return;
  }
  if(pilotTools.matches(':popover-open'))pilotTools.hidePopover();
  change({type:'debug-teleport',target:target.id});
});
const debugFuelDialog=$('debug-fuel-dialog');
$('debug-fuel-cancel').onclick=()=>debugFuelDialog.close();
$('debug-fuel-form').onsubmit=async event=>{
  event.preventDefault();
  const submit=event.submitter;
  if(submit)submit.disabled=true;
  const ok=await change({type:'debug-set-fuel',fuel:$('debug-fuel-input').valueAsNumber});
  if(submit)submit.disabled=false;
  if(ok){
    debugFuelDialog.close();
    document.querySelector('.cockpit-fuel-edit')?.focus({preventScroll:true});
  }else{
    $('debug-fuel-error').textContent=$('feedback').textContent||'Could not set fuel.';
    $('debug-fuel-error').hidden=false;
  }
};
async function copySystemName(control){
  const name=control.dataset.copySystem||control.textContent.trim();
  let copied=false;
  try{
    await navigator.clipboard.writeText(name);
    copied=true;
  }catch{
    // Private LAN deployments can be served over plain HTTP.
    const field=document.createElement('textarea');
    field.value=name;
    field.className='clipboard-helper';
    field.readOnly=true;
    document.body.append(field);
    field.select();
    try{copied=document.execCommand('copy');}
    catch{}
    finally{field.remove();control.focus({preventScroll:true});}
  }
  $('feedback').textContent=copied?'Copied '+name+'.':'Could not copy the system name.';
  if(!copied)return;
  control.classList.add('system-name-copied');
  setTimeout(()=>control.classList.remove('system-name-copied'),1250);
}
document.addEventListener('click', async event => {
  const target = event.target.closest('button');
  if (!target) return;
  if(target.hasAttribute('data-copy-system')){await copySystemName(target);return;}
  FlightAudio.unlock();
  if(target.hasAttribute('data-current-dock')){
    const dock=dockLocation();
    if(flight||state.interstice)return;
    selected=state.location;
    orbitalMenu=orbitalSignal=orbitalPhoto=puzzle=null;
    orbitalFocus=dock?.key?{id:selected,key:dock.key}:null;
    view='chart';setMobilePane('orbit');render();
    if(dock?.home){view='homebase';baseView='factory';render();}
    else if(dock)contactPort(dock.index,'service');
    else document.querySelector('#inspect [data-current-dock]')?.focus({preventScroll:true});
    return;
  }
  if (target.id === 'sound-toggle') {
    FlightAudio.toggle();
    if (!FlightAudio.enabled) stopOrbitalAudio();
    syncSkimAudio();
    renderSoundControl();
    if(view==='chart'&&(orbitalFocus||scoopScene(selected)))renderChart();
    return;
  }
  if (target.hasAttribute('data-claude-notify')) {
    setClaudeNotify(!claudeNotifyOpen);
    document.querySelector('[data-claude-notify]')?.focus({ preventScroll: true });
    return;
  }
  if(target.id==='debug-wreck'&&F.debugMode(state)&&view==='chart'){
    if(pilotTools.matches(':popover-open'))pilotTools.hidePopover();
    DerelictUI.open(true);
    return;
  }
  if(target.id==='debug-chatter'){
    if(!F.debugMode(state)||view!=='chart')return;
    const reason=CrewComms.preview();
    const status=$('debug-chatter-status');
    status.textContent=reason||'';
    status.hidden=!reason;
    if(!reason&&pilotTools.matches(':popover-open'))pilotTools.hidePopover();
    return;
  }
  if(target.dataset.receiver||target.id==='signal-lab'){
    if(target.dataset.receiver==='local'&&state.battle){
      openSystemContact(state.battle.fauna==='maw'?'maw':'patrol');
      return;
    }
    ReceiverUI.open(target.dataset.receiver||'lab');
    return;
  }
  if (target.dataset.claudeProxy) {
    if(target.getAttribute('aria-disabled')==='true')return;
    const proxy = claudeProxies[target.dataset.claudeProxy], control = proxy?.find();
    if (!control) return;
    if (proxy.go) proxy.go(control); else control.click();
    return;
  }
  if (target.id === 'cabin-toggle') {
    FlightAudio.toggleCabin();
    renderSoundControl();
    return;
  }
  if(target.id==='orbital-mute'){
    orbitalAudioMuted=!orbitalAudioMuted;
    renderChart();
    $('orbital-mute')?.focus({preventScroll:true});
    return;
  }
  if (target.dataset.passengerTarget) {
    const id = target.dataset.passengerTarget, controlId = target.id;
    passengerLock = passengerLock === id ? null : id;
    if (passengerLock) {
      selected = lockedPassengerTarget() || state.location;
      view = 'chart';
      puzzle = null;
      window.scrollTo(0,0);
    }
    render();
    $(controlId)?.focus({ preventScroll: true });
    return;
  }
  if(target.dataset.mobilePane){
    const focusSurvey=target.hasAttribute('data-mobile-survey');
    if(focusSurvey&&selected!==state.location)puzzle={mode:'deep'};
    selectMobilePane(target.dataset.mobilePane);
    if(focusSurvey)($('spectrum-drag')||document.querySelector('.orbital-spectral button'))?.focus({preventScroll:true});
    return;
  }
  if (target.dataset.view) {
    view = target.dataset.view;
    if(view==='economy')loadEconomy();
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
  if (target.id === 'systems-toggle') {
    openBookmarks();
    return;
  }
  const { action, value } = target.dataset;
  if(action==='open-bookmarks'){openBookmarks();return;}
  if(action==='debug-open-fuel'&&F.debugMode(state)){
    const input=$('debug-fuel-input');
    input.max=F.capacity(state);
    input.value=shownFuel();
    $('debug-fuel-error').hidden=true;
    debugFuelDialog.showModal();
    input.focus();
    input.select();
    return;
  }
  if(action==='mission-go'){
    view=value;
    render();
    window.scrollTo(0,0);
    return;
  }
  if(action==='mission-tab'){
    missionTab=value;
    renderMissions();
    document.querySelector('#missions [data-action=mission-tab][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='bridge-design'){
    bridgePicker.value=value;
    bridgePicker.dispatchEvent(new Event('change'));
    return;
  }
  if(action==='star-renderer'){
    StellarPlasma.select(value);
    renderProfile();
    document.querySelector('#profile [data-action=star-renderer][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='profile-tab'){
    profileTab=value;
    renderProfile();
    document.querySelector('#profile [data-action=profile-tab][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='locate-exploration-goal'){
    view='chart';
    selected=value;
    puzzle=null;
    render();
    window.scrollTo(0,0);
    return;
  }
  if(action==='bookmark-edit'){
    bookmarkEditId=value;
    $('bookmark-status').hidden=true;
    renderBookmarks();
    $('system-results').querySelector('input[name=name]')?.select();
    return;
  }
  if(action==='bookmark-cancel'){
    const id=bookmarkEditId;
    bookmarkEditId=null;
    renderBookmarks();
    findBookmarkControl('bookmark-edit',id)?.focus();
    return;
  }
  if(action==='bookmark-earlier'||action==='bookmark-later'){
    const ids=orderedBookmarkIds();
    const target=ids[ids.indexOf(value)+(action==='bookmark-earlier'?-1:1)];
    if(target)moveBookmark(value,target);
    const moved=findBookmarkControl(action,value);
    (moved?.disabled?findBookmarkControl(action==='bookmark-earlier'?'bookmark-later':'bookmark-earlier',value):moved)?.focus();
    return;
  }
  if(action==='bookmark-remove'&&bookmarkDialog.open){
    if(await change({type:action,target:value})){
      if(bookmarkEditId===value)bookmarkEditId=null;
      renderBookmarks();
      $('bookmarks-close').focus();
      showBookmarkStatus(true);
    }else showBookmarkStatus(false);
    return;
  }
  if(action==='open-system-name'){openHomeSystemName(value);return;}
  if(action==='debug-mirror-flare'){
    const record=F.originFor(state);
    const star=record&&worldStore.surveyed(state.seed,record);
    if(!canPreviewMirrorFlare(star)||flight)return;
    selected=star.id;
    orbitalFocus=null;
    mirrorArrival={id:star.id,startedAt:null};
    renderChart();
    return;
  }
  if(action==='explore-surface'){exploreSurface(value);return;}
  if(action==='port-contact'){if(!state.battle&&selected===state.location)contactPort(Number(value));return;}
  if(action==='combat-open'){openCockpitCombat();return;}
  if(flight&&action==='jump')return;
  if (action === 'select') {
    selected = value;
    puzzle = null;
    if(target.closest('#bookmarks-dialog'))bookmarkDialog.close();
    if(state.interstice&&!flight){
      updateIntersticeDestination();
      renderMap();
    }else renderChart();
    (document.getElementById('node-' + value) || $('systems-toggle')).focus({ preventScroll: true });
  } else if (action === 'practice-fit-done') {
    view = 'arena'; render(); window.scrollTo(0,0);
  } else if (action === 'fitting') {
    view = 'ship'; render();
  } else if(action==='hangar-point'){
    shipBay.pad=Number(value);
    renderShip();
    $('ship').querySelector('.hangar-pads [aria-pressed=true]')?.focus({preventScroll:true});
  } else if(action==='ship-panel'){
    shipBay.panel=value;
    moving=null;
    renderShip();
    $('ship').querySelector('[data-action="ship-panel"][aria-pressed=true]')?.focus({preventScroll:true});
  } else if(action==='fit-expansion'){
    chooseShipCategory('cargo');
    $('bay-category')?.focus({preventScroll:true});
  } else if (['fit-select','fit-point','fit-move','fit-cancel'].includes(action)) {
    shipBay.panel='fitting';
    shipBay.part=null;
    if(action==='fit-point'){
      slot=String(value).startsWith('large/')?'largeWeapon':'weapon';
      fitPoint=Number(slot==='largeWeapon'?value.slice(6):value);moving=null;
    }
    if(action==='fit-select'){
      fitCell=fittingTileCell(target,event.detail>0?event.clientX:undefined);
      if(moving!==null&&!F.modules.quote(state,{type:'module-move',target:moving+'/'+fitCell}).error){
        await moveFittingModule(moving,fitCell);
        return;
      }
      const item=F.modules.layout(state).grid.find(module=>F.modules.covered(module).includes(fitCell));
      if(moving===null)slot=item?.kind??target.dataset.fitKind;
    }
    if(action==='fit-move'){shipBay.deck='interior';moving=Number(value);}
    if(action==='fit-cancel')moving=null;
    renderShip();
    document.querySelector('[data-action='+action+'][data-value="'+value+'"]')?.focus({preventScroll:true});
  } else if (action==='base-dock'||action==='base-launch') {
    homeFlight({type:action});
  } else if (action === 'base-tab') {
    baseView=value; renderHomebase();
    document.querySelector('[data-action=base-tab][data-value='+value+']')?.focus();
  } else if (action === 'clan-tab') {
    clanSubView=value; renderHomebase();
    document.querySelector('[data-action=clan-tab][data-value="'+value+'"]')?.focus();
  } else if (action === 'clan-tf-preview' || action === 'colony-tf-preview') {
    personalTfPreview = Number(value);
    renderHomebase();
    document.querySelector('[data-action="' + action + '"][data-value="' + value + '"]')?.focus({preventScroll:true});
  } else if(action==='atlas-plan'||action==='atlas-chart'){
    if(!atlasSelectedSystem)return;
    if(action==='atlas-plan')saveItinerary({mode:'target',target:atlasSelectedSystem});
    else selected=atlasSelectedSystem;
    view='chart';
    render();
    window.scrollTo(0,0);
  } else if(action==='plan-mode'||action==='clear-path'){
    saveItinerary(action==='clear-path'?null:{mode:value,target:value==='target'?selected:null});
    renderChart();
    document.querySelector(action==='clear-path'?'#inspect [data-action=plan-mode],#inspect [data-current-dock]':'#inspect .route-next,#inspect .route-clear')?.focus({preventScroll:true});
  } else if (action?.startsWith('yard-')) {
    yardAction(action, value);
    if (!['yard-blueprint','yard-move'].includes(action))
      document.querySelector('#homebase [data-action='+action+'][data-value="'+value+'"]:not(:disabled)')?.focus({preventScroll:true});
  } else if (['ship-deck','ship-part-select','ship-part-fit','ship-rename-open','ship-rename-cancel'].includes(action)) {
    shipBayAction(action,value);
  } else if (action === 'scoop-start') {
    await startCollection(value,target);
  } else if (action === 'scoop-cancel') {
    await stopCollection();
  } else if ((action === 'base-found' || action === 'clan-base-found' || action === 'base-v2-colonize' || action === 'clan-base-colonize') && typeof openLandingSitePicker === 'function') {
    let worldType = target.dataset.world || '';
    if (!worldType) {
      const sysId = action === 'clan-base-colonize' && state.clan?.base
        ? state.clan.base.system
        : action === 'base-v2-colonize' && state.home
          ? state.home.system
          : state.location;
      const rec = F.recordAt(state.seed, sysId);
      const sys = rec ? (worldStore.surveyed(state.seed, rec) || F.generateSystem(state.seed, rec)) : null;
      const bodies = (sys?.planets || []).flatMap(p => [p, ...(p.moons || [])]);
      worldType = bodies.find(b => b.name === value)?.type || 'Rocky';
    }
    openLandingSitePicker({ mode: action, planetName: value, worldType });
  } else if (action && !(await puzzleAction(action, value))) {
    change({ type: action, target: value, tier: Number(target.dataset.tier??value), direction: Number(value),
      cell:Number(target.dataset.cell??NaN) });
    const nextFocus = Array.from(document.querySelectorAll('#' + view + ' button:not(:disabled)')).find(el => el.dataset.action === action);
    (nextFocus || document.querySelector('[data-view=' + view + ']'))?.focus({ preventScroll: true });
  }
});
document.addEventListener('submit', event => {
  const form = event.target?.closest?.('form[data-clan-keel]');
  if (!form) return;
  event.preventDefault();
  const tier = Number(form.dataset.clanKeel);
  const name = form.elements.shipName ? String(form.elements.shipName.value || '').trim() : '';
  change({ type: 'clan-base-keel', tier, name });
});
function resizeFlightView(){
  if (!serverReady) return;
  if (view === 'chart') {
    if(state.interstice&&!flight){
      syncIntersticeMap();
      paintIntersticeArt();
      return;
    }
    renderMap();
    const record=F.recordAt(state.seed,selected)||F.originFor(state);
    const surveyed = surveyedAt(selected);
    const system = surveyed ? worldStore.surveyed(state.seed,record) : record;
    systemArt(system, surveyed);
    const signs=surveyed&&system.id===state.location&&!flight?systemScan(system).filter(row=>row.source==='local'):[];
    renderSurveyArt(system, signs);
  } else if (view === 'ship') { if ($('ship-art')) shipArt(); }
  else if (view === 'homebase') baseArt();
  else if (view === 'atlas') galaxyArt();
}
new ResizeObserver(resizeFlightView).observe(document.querySelector('main'));
// Nebula pictures load on demand. The sky behind a system is kept once drawn, so draw it again with the picture in it.
addEventListener('nebula-art-ready',()=>{
  headingSkies.clear();
  if(!flight)resizeFlightView();
});
// Passive production is advanced transactionally by the server.
let lastLogisticsTick=Date.now();
let lastJobPoll=0;
function updateHomebase() {
  if (!serverReady||(!state.home&&!state.clan?.base)) return;
  const now=Date.now();
  let finished=false;
  for (const clock of document.querySelectorAll('[data-base-clock]')) {
    const remaining=Number(clock.dataset.baseClock)-now;
    clock.textContent=remaining>0?baseTime(remaining):'Finishing…';
    if(remaining<=0)finished=true;
  }
  // The server completes jobs when it is asked for state, so ask as soon as a timer runs out
  // instead of waiting for the next 5-second poll.
  if(finished&&now-lastJobPoll>1500){lastJobPoll=now;refreshServer();}
  for (const clock of document.querySelectorAll('[data-barter-reopens]')) {
    const remaining=Number(clock.dataset.barterReopens)-now;
    if (remaining<=0) { renderHomebase(); break; }
    clock.textContent='Restock in '+baseTime(remaining);
  }
  if (view === 'homebase' && typeof updateYardMeters === 'function') {
    updateYardMeters();
  }
  // Display clocks locally; only the server awards production and changes stock.
}
setInterval(updateHomebase,1000);
document.addEventListener('visibilitychange',updateHomebase);
function shownFuel(now=harvestNow()) {
  const capacity=F.capacity(state);
  if(!state.scoop)return state.fuel;
  const {ejectAt}=F.thermalReading(state,now);
  return Math.min(capacity,Math.floor(F.scoopFuelAt(state,ejectAt??now)*10)/10);
}

let hotPass=null;
function updateScoop() {
  const now=harvestNow();
  updateCoreTuning(now);
  if(!serverReady)return;
  const heat=updateCockpitHeat(now);
  if(!state.scoop)return;
  updateCockpitFuel(now);
  if(heat.ejectAt!=null){refreshServer();return;}
  if(heat.heat>=85&&hotPass!==state.scoop.startedAt){
    hotPass=state.scoop.startedAt;
    CrewComms.say(state,'hot');
  }
  if (stoppingScoop===null&&now >= state.scoop.endsAt) {
    change({ type: 'scoop-finish' });
    return;
  }
  for (const clock of document.querySelectorAll('[data-scoop-clock]')) clock.textContent = scoopClock();
  for (const progress of document.querySelectorAll('[data-scoop-progress]')) progress.value = Math.max(0, now - state.scoop.startedAt);
}
CrewComms.listen(()=>state,()=>serverReady&&view==='chart'&&!flight&&!commandBusy&&!puzzle&&!mirrorArrival&&
  !orbitalPhoto&&!orbitalSignal&&!completedEvent&&!scoopExit&&!practiceFit);
updateScoop();
setInterval(updateScoop, 250);
document.addEventListener('visibilitychange', updateScoop);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(console.warn);
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  $('install').hidden = false;
  $('install').onclick = async () => { await event.prompt(); $('install').hidden = true; };
});




(async()=>{
  const main=document.querySelector('main');
  try{
    const data=await FrontierOnline.connect();
    acceptServer(data);
    selected=state.location;
    serverReady=true;
    main.hidden=false;
    placeFlightHeader();
    render();
    scheduleServerPoll();
  }catch(error){
    serverReady=false;
    main.hidden=true;
    placeFlightHeader();
    const status=$('save-status');
    status.textContent='Cannot load your flight · reload to retry';
    status.title=error.message;
  }
})();
