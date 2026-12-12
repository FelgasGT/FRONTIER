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
let puzzle = null;
let itinerary=null, itineraryStorageKey='', itinerarySteps=null;
const mass = star => star.mass >= 1e9 ? (star.mass / 1e9).toFixed(1) + 'B' : star.mass >= 1e6 ? (star.mass / 1e6).toFixed(1) + 'M' : star.mass.toFixed(2);
const materials = amounts => amounts.map((amount, i) => amount ? amount + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).join(' · ');
const surveyedAt = id => F.surveys(state).includes(id);
const classifiedAt = id => Object.hasOwn(state.deepScans??{},id);
const anchorageCoreId='0:0:520:0';
const isAnchorageCorePair=star=>star.id===anchorageCoreId&&star.companions?.[0]?.type==='Neutron star';
let systemNames = new Map();
const systemName = star => systemNames.get(star?.id)?.name ?? star?.name ?? 'Unknown system';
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
$('systems-toggle').querySelector('span').innerHTML=bookmarkIcon();
const orbitalDebugControls=document.querySelector('.system-debug-controls');

function saveFlight() {
  // Emergency local cache never overwrites the original browser save.
  try { localStorage.setItem('frontier.server-cache.v1',JSON.stringify(state)); } catch (_) {}
  $('save-status').textContent='Saved on server';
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
      ' · Standing '+selectedMarket.standing+'</p>'+economyPriceTable(selectedMarket.items??[]):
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
      '<label>Find system <input id="economy-filter" type="search" value="'+portEscape(economyFilter)+'"></label>'+
      '<div class="economy-system-list">'+(systems.map(system=>
        '<button type="button" data-economy-system="'+portEscape(system.id)+'" data-system-name="'+portEscape(system.name.toLowerCase())+
        '" aria-pressed="'+(economySystem===system.id)+'"><strong>'+portEscape(system.name)+'</strong><span>'+
        (system.market?portEscape(system.focus+' · '+owner(system)):system.classified?'Spectral Survey only':system.unknown?'Awaiting market report':'No public market')+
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
  if(filter){filter.oninput=applyFilter;applyFilter();}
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
function portContactSystem(){
  const record=F.originFor(state);
  return worldStore.surveyed(state.seed,record);
}
function displayPortContact(speak=false){
  const dialog=$('port-contact-dialog');
  const star=portContactSystem();
  const site=FrontierPorts.sites(state.seed,star).find(item=>item.id===portContactId);
  if(!site){if(dialog.open)dialog.close();return;}
  const profile=FrontierPorts.profile(star,site);
  const docked=state.portDock===site.id;
  const tabs={missions:'Missions',bounties:'Bounties',trading:'Market',freight:'Freight',service:'Fuel & maintenance'};
  $('port-contact-heading').textContent=site.name;
  const standing=FrontierPorts.standing(state,site);
  $('port-contact-profile').textContent=profile.focus+' · '+(F.factionNames[profile.owner]??profile.owner)+
    ' · Population '+profile.population.toLocaleString()+' · Standing '+(standing>0?'+':'')+standing;
  $('port-contact-status').textContent=docked?'Docked':site.category==='space_station'?'Orbital station':'Surface site';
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
    if(site.services.includes('market')){
      const sale=FrontierPorts.surveySale(state);
      if(sale.offers.length)panel+='<div class="port-list"><span>Survey archive · '+sale.offers.length+' systems</span>'+
        '<button data-port-command="port-survey-sale"'+(docked?'':' disabled title="Dock first"')+'>Sell data · '+formatMorrows(sale.total)+'</button></div>';
    }
  }
  if(portTab==='bounties'){
    const target=F.recordAt(state.seed,state.portBounty);
    panel=target?'<p>Patrol bounty · '+portEscape(target.name)+' <button data-port-course="'+portEscape(target.id)+'">Set destination</button></p>':'<p>Local patrol bounty · 95 Mr</p>';
    panel+='<button data-port-command="port-bounty">'+(target?'Claim bounty':'Accept bounty')+'</button>';
  }
  if(portTab==='trading'){
    rows=FrontierPorts.market(state,star,site,state.portMarket,Date.now());
    panel='<div class="port-market-tools"><label>Find commodity<input id="port-market-search" type="search" value="'+portEscape(portMarketQuery)+'" placeholder="Search market"></label>'+
      '<label>Quantity<input id="port-quantity" type="number" min="1" max="100" step="1" value="'+portEscape(portMarketQuantity)+'"></label></div>'+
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
    panel+='<p>Dispatch a garage ship from a market in your homebase system. The ship keeps anything it cannot sell.</p>'+freightReportMarkup();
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
    panel='<p>'+(docked?'Docked at this port.':'Land or dock to use station services.')+'</p>'+
      '<button data-port-command="'+(docked?'port-undock':'port-dock')+'">'+
      (docked?'Depart':site.category==='space_station'?'Request docking':'Request landing')+'</button>';
    for(const service of ['refuel','repair','rearm']){
      if(!site.services.includes(service==='rearm'?'repair':service))continue;
      if(service==='rearm'&&!Object.keys(F.modules.magazines(state)).length)continue;
      const quote=FrontierPorts.serviceQuote(state,site,service);
      panel+=' <button data-port-command="port-maintenance" data-service="'+service+'"'+
        (!docked||quote.error?' disabled title="'+portEscape(quote.error||'Dock first.')+'"':'')+'>'+
        (service==='refuel'?'Refuel':service==='rearm'?'Restock ammo':'Repair hull')+' · '+formatMorrows(quote.cost)+'</button>';
    }
  }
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
      if(!Number.isInteger(amount)||amount<1||amount>100){quote.textContent='Choose a quantity between 1 and 100.';return;}
      const buying=active.dataset.side==='buy';
      const free=FrontierPorts.freightLimit(state)-FrontierPorts.freightUsed(state);
      const remaining=free+(buying?-1:1)*item.volume*amount;
      quote.textContent=(buying?'Buy ':'Sell ')+amount+' × '+item.name+' · '+
        formatMorrows(amount*(buying?item.buy:item.sell))+' · '+
        (Number(item.id)<3?'Construction material':remaining+' freight space remaining')+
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
function contactPort(index){
  portContactId=FrontierPorts.sites(state.seed,portContactSystem())[index]?.id;
  if(!portContactId)return;
  portTab='missions';
  portMarketQuery='';
  portMarketQuantity='1';
  displayPortContact(true);
  $('port-contact-dialog').showModal();
}
$('landing-practice').addEventListener('click',event=>{
  const course=event.target.closest('[data-landing-course]')?.dataset.landingCourse;
  if(course&&!ShipCombat.active)FrontierLanding.open(course,state);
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
    const course=command.type==='port-dock'&&FrontierLanding.courseAt(command.site);
    for(const field of ['side','goods','offer','service'])if(control.dataset[field])command[field]=control.dataset[field];
    if(command.type==='port-trade')command.quantity=Number($('port-quantity').value);
    if(command.type==='port-freight-dispatch')Object.assign(command,{
      ship:$('freight-ship').value,destination:$('freight-destination').value,goods:$('freight-goods').value,
      quantity:Number($('freight-quantity').value),buyLimit:Number($('freight-buy').value),sellLimit:Number($('freight-sell').value)
    });
    const send=async ()=>{
      const canSend=serverReady&&!commandBusy&&!refreshing&&!portRequest;
      portRequest=true;
      if(control.isConnected)control.disabled=true;
      try{
        const accepted=canSend&&await change(command);
        FrontierPortComms.result(command,accepted,canSend?$('feedback').textContent:'Flight controls are busy. Try again in a moment.');
        const restoreFocus=portContactId===command.site&&$('port-contact-dialog').contains(document.activeElement);
        displayPortContact();
        if(restoreFocus){
          const replacement=[...$('port-contact-content').querySelectorAll('[data-port-command]:not(:disabled)')].find(button=>
            Object.entries(control.dataset).every(([key,value])=>button.dataset[key]===value));
          (replacement??$('port-contact-content').querySelector('nav [aria-pressed=true]'))?.focus({preventScroll:true});
        }
        return accepted;
      }finally{portRequest=false;if(control.isConnected)control.disabled=false;}
    };
    if(course&&!state.battle&&!state.scoop&&!state.interstice&&!state.home?.docked){
      const site=FrontierPorts.sites(state.seed,portContactSystem()).find(item=>item.id===command.site);
      if(site&&FrontierPorts.standing(state,site)>-25){
        FrontierPortComms.say(command.site,'Clearance granted for a manual approach. I’ll be here when you’re on the pad.');
        FrontierPortComms.render(site);
        FrontierLanding.open(course,state,{land:send});
        return;
      }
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
  const crew = F.peopleAboard(state) - survivors;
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
  if(Number.isFinite(data.serverNow)){
    harvestClock={server:data.serverNow,local:performance.now()};
  }
  catalogueFirstDiscoveries=new Set(data.firstDiscoveries??[]);
  catalogueExploration=data.exploration??null;
  if(data.pilot){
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
  systemNames=new Map((data.systemNames||[]).map(entry=>[entry.id,entry]));
  if (serverReady) announceRescue(state, data.state);
  const wasActive=serverPollingActive(state);
  state=data.state;serverRevision=data.revision;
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

const serverPollingActive=flightState=>Boolean(flightState.scoop||flightState.freightRuns?.length||Object.keys(flightState.home?.jobs??{}).length);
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
  if(!serverReady||commandBusy||refreshing||puzzle)return;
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
  const charge=180+Math.round((760+410*distance)/Math.sqrt(driveSpeed));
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

async function change(command,retryConflict=true,stopJob=null) {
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
  const isJump = ['jump','route','debug-teleport','exit-interstice'].includes(command.type);
  if (isJump && flight) return false;
  const quote = command.type === 'jump' ? F.jumpQuote(state,command.target) :
    command.type === 'route' ? F.route(state,command.direction) : null;
  const drive = F.modules.stats(state).drive;
  const timing = quote && !quote.error ? jumpTiming(quote.ly,drive) : null;
  commandBusy = true;
  if (timing) {
    const animateDeparture=command.type==='jump'&&view==='chart'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    const leadIn=animateDeparture?timing.approach:0;
    $('save-status').textContent = 'Charging ' + F.drives[drive].name + ' · ' + quote.ly.toFixed(1) + ' LY';
    FlightAudio.play('jump-charge',(leadIn+timing.charge)/1000);
    if(animateDeparture){
      const target = F.recordAt(state.seed,command.target);
      const from = F.worldPoint(F.originFor(state));
      const to = F.worldPoint(target);
      const surveyed = surveyedAt(target.id);
      const system = worldStore.surveyed(state.seed,target);
      selected=target.id;
      orbitalFocus=null;
      const departureTime=timing.approach;
      flight={from,to,system,surveyed,ly:quote.ly,startScale:orbitalScaleFor(target.id),distantScale:jumpPreviewScale(quote.ly,!surveyed&&classifiedAt(target.id)),arrivalDuration:timing.arrival,
        travelZoom:Math.max(chartZoomFloor(),mapZoom*(.72-.14*jumpDistanceFactor(quote.ly))),approachFrom:mapCenter||from,phase:'approach',start:performance.now(),duration:departureTime,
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
    if(e.status===409&&retryConflict&&(['bookmark-name','economy-base-price'].includes(command.type)||startJob||stopJob!==null)&&serverRevision!==failedRevision)
      return change(command,false,stopJob);
    return false;
  }
  commandBusy=false;
  $('feedback').textContent = result.error || displayFlightMessage(result.message?.replace(/^Deep Scan classified/,"Spectral Survey classified"));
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
  if(state.location!==result.state.location||result.state.interstice||state.interstice){
    mapCenter=null;
    if (flight && view==='chart') {
      flight.transitZoom=flight.zoom;
      flight.phase='transit';
      flight.interstice=result.state.interstice??null;
      flight.start=performance.now();
      flight.duration=timing.transit;
      flight.transitDuration=timing.transit;
      flight.progress=0;
    }
  }
  FlightAudio.play(isJump?'jump-burst':command.type==='scan'?'survey-honk':commandSounds[command.type]);
  const collection=state.scoop;
  const beforeArrival={location:state.location,interstice:state.interstice,sighting:state.mirrorSighting};
  acceptServer(result);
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
  if(isJump){
    mirrorArrival=null;
    syncMirrorArrival(beforeArrival,result.encounter);
  }
  if (isJump) selected = flight?.system.id ?? ((mirrorArrival||command.type==='debug-teleport'||command.type==='exit-interstice') ? state.location : lockedPassengerTarget() || state.location);
  if (command.type === 'base-found'){discoveryCredits.delete(state.location);view='homebase';}
  if (command.type === 'clan-base-found'){discoveryCredits.delete(state.location);view='homebase';baseView='clan';}
  saveFlight();
  render();
  if ((command.type === 'engage' || command.type === 'clan-base-sortie') && state.battle) openCockpitCombat();
  return true;
}
// The fight's backdrop is the object where it started: the system's star (or black hole) at the ship's location.
function combatScene(){
  const star=F.recordAt(state.seed,state.location);
  if(!star)return {};
  const type=surveyedAt(star.id)?star.type:state.deepScans?.[star.id];
  let active=true;
  try{if(type&&compactMotionType(type))active=blackHoleActive(worldStore.surveyed(state.seed,star)??star);}catch{}
  return {id:star.id,name:star.name,type,active};
}
function openCockpitCombat(){
  if(!state.battle||ShipCombat.active)return;
  ShipCombat.open({state,enemy:state.battle.enemy,scene:combatScene(),onEnd:result=>{
    change({type:'combat-resolve',outcome:result.outcome,hull:result.hull,absorbed:result.absorbed,ammo:result.ammo});
  }});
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
function backdrop(ctx, width, height, count, key, darkening = 0, coreGlow = 0, coreStars = null) {
  const dust = ctx.createLinearGradient(0, 0, width, height);
  dust.addColorStop(0, '#08101d');
  dust.addColorStop(.52, '#17152c');
  dust.addColorStop(1, '#080f20');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, width, height);
  glow(ctx, width * .69, height * .2, width * .44, '#44316368');
  glow(ctx, width * .24, height * .76, width * .38, '#16415a58');
  if (coreGlow > 0) {
    glow(ctx,width*.52,height*.45,Math.max(width,height)*.72,'rgba(189, 163, 145, '+coreGlow+')');
  }
  if (darkening > 0) {
    ctx.fillStyle = 'rgba(2, 3, 5, ' + darkening + ')';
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
    if(F.random(seed+'/'+star.id+'/'+cloud.name+'/orbital-visibility')>=.88*proximity)continue;
    visible.push({cloud,dx,dy,proximity});
  }
  return visible.sort((a,b)=>a.proximity-b.proximity);
}

function orbitalBackdrop(ctx,width,height,star) {
  const {galaxy,sector} = F.address(star.id);
  const point=F.worldPoint(star), dimensions=F.primaryGalaxy;
  const distance=F.isMorrow(galaxy,sector)
    ? Math.min(1,Math.hypot(point.x/(dimensions.width/2),point.y/(dimensions.height/2)))
    : .65;
  const coreFalloff=Math.max(0,1-distance/.35);
  const baseDensity=34+1766*(1-distance)**2.4;
  const density=baseDensity+3900*coreFalloff**2;
  const area=Math.max(.65,Math.min(1.7,width*height/190000));
  const coreStars=coreFalloff?{start:Math.round(baseDensity*area),emphasis:coreFalloff}:null;
  backdrop(ctx,width,height,Math.round(density*area),star.id,.96*distance**1.25,.13*(1-distance)**5,coreStars);
  for(const {cloud,dx,dy,proximity} of orbitalNebulae(state.seed,star)){
    const offset=Math.max(cloud.radius,Math.hypot(dx,dy));
    paintNebulaCloud(ctx,cloud,width*(.5+.32*dx/offset),height*(.5+.30*dy/offset),
      Math.max(width,height)*(.34+.22*proximity),.26+.32*proximity);
  }
}
let mapCenter=null;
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
function chartZoomFloor(){
  const {clientWidth:width,clientHeight:height}=mapSurface;
  if (!width || !height) return .28;
  return Math.min(width,height)/(2*(F.revealRange+5)*baseChartScale(width,height));
}
function setChartZoom(zoom){
  mapZoom=Math.max(chartZoomFloor(),Math.min(2.5,zoom));
  renderMap();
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
  if(readout&&readout.textContent!==label)readout.textContent=label;
}

function animateJump(now){
  if(!flight)return;
  const {from,to,phase,start,duration}=flight;
  updateJumpCockpit(phase);
  const progress=Math.min(1,Math.max(0,(now-start)/duration));
  if(view!=='chart'||(phase==='arrival'&&progress>=1)){finishJumpCamera();return;}
  if(phase==='transit'&&progress>=1){
    flight.phase='arrival';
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
function paintOrbitalWarp(approach) {
  const art=$('system-art');
  if(!art)return;
  const ctx=art.getContext('2d');
  const width=art.clientWidth,height=art.clientHeight;
  const strength=Math.sin(Math.PI*approach.progress)**.8;
  const travel=approach.progress*4;
  ctx.save();
  ctx.globalCompositeOperation='screen';
  const flash=Math.min(1,approach.progress*approach.duration/310);
  if(flash<1){
    const x=width/2,y=height*.44;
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
  for(let i=0;i<60;i++){
    const angle=i*2.399963;
    const orbit=(F.random(approach.system.id+'/warp/'+i)+travel)%1;
    const dx=Math.cos(angle)*width*.65,dy=Math.sin(angle)*height*.65;
    const tail=Math.max(.2,orbit-(.07+orbit*.18)*strength);
    if(orbit<=tail)continue;
    ctx.globalAlpha=strength*orbit*(.18+i%4*.09);
    ctx.strokeStyle=i%4===0?'#c2a8ff':'#a9d8fa';
    ctx.lineWidth=.6+orbit;
    ctx.beginPath();
    ctx.moveTo(width/2+dx*tail,height*.44+dy*tail);
    ctx.lineTo(width/2+dx*orbit,height*.44+dy*orbit);
    ctx.stroke();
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
  let nearest=center,best=Infinity;
  for(const origin of origins){
    const dx=center.x-origin.x,dy=center.y-origin.y;
    const distance=Math.hypot(dx,dy);
    if(distance<=F.revealRange)return center;
    if(distance>=best)continue;
    best=distance;
    const ratio=F.revealRange/distance;
    nearest={x:origin.x+dx*ratio,y:origin.y+dy*ratio};
  }
  return nearest;
}
function moveMap(center){
  const origins=chartExploredOrigins();
  mapCenter=clampMapToExplored(center,origins.length?origins:[F.worldPoint(F.originFor(state))]);
  if(!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;if(view==='chart')renderMap();});
}
function chartMapViewport(center,width,height,scale,origins) {
  const prior=chartViewportCache;
  const padX=Math.ceil(width*.30),padY=Math.ceil(height*.30);
  if(prior?.origins===origins&&prior.width===width&&prior.height===height&&prior.scale===scale&&
      Math.abs(center.x-prior.center.x)*scale<=padX&&Math.abs(center.y-prior.center.y)*scale<=padY)return prior;
  fogLayer.width=Math.ceil(width)+2*padX;
  fogLayer.height=Math.ceil(height)+2*padY;
  const radius=Math.hypot(fogLayer.width,fogLayer.height)/2/scale+3;
  const reveals=origins.filter(point=>F.distance(point,center)<=radius+F.revealRange);
  const candidates=F.visibleCatalog(state,center,radius,reveals).map(star=>({star,point:F.worldPoint(star)}));
  const fog=fogLayer.getContext('2d');
  const r=F.revealRange*scale;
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
  chartViewportCache={origins,width,height,scale,center:{...center},padX,padY,candidates};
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
  ctx.strokeStyle='#859cdd29';ctx.beginPath();
  const grid=scale*10,mod=(n,d)=>(n%d+d)%d;
  for(let a=mod(x({x:0}),grid);a<width;a+=grid){ctx.moveTo(a,0);ctx.lineTo(a,height);}
  for(let a=mod(y({y:0}),grid);a<height;a+=grid){ctx.moveTo(0,a);ctx.lineTo(width,a);}
  ctx.stroke();
  ctx.drawImage(fogLayer,(cached.center.x-center.x)*scale-cached.padX,(cached.center.y-center.y)*scale-cached.padY);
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
  for(const {star:node,point} of viewport){
    visible.add(node.id);
    const seen=surveyedAt(node.id),classified=state.deepScans?.[node.id];
    const selectedNode=node.id===selected,isHere=!midpoint&&!flight&&node.id===here.id,isHome=state.home?.system===node.id;
    const distant=F.distance(origin,point)>32;
    const disk=seen&&F.stellarDisk(state.seed,node);
    const flags=(rescueStops.has(node.id)?'rescue-stop ':'')+(seen?'seen ':classified?'classified ':'')+(isHere?'here ':'')+(distant?'distant ':'')+(selectedNode?'selected ':'')+((node.coolRemnant||['Brown dwarf','Rogue system'].includes(node.type))?'dim-primary':(['Red supergiant','Blue supergiant','Pulsar','Quasar'].includes(node.type)?'bright-primary':''));
    const markup=button('<i></i>'+(rescueStops.has(node.id)?'<span class="rescue-map-mark" aria-hidden="true">+</span>':'')+(isHome?'<span class="map-home" aria-hidden="true">⌂</span>':'')+
      (disk?'<span class="map-disk" aria-hidden="true"></span>':'')+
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
      pin.setAttribute('aria-label','Current position: In-Between');
      pin.innerHTML='◇<small>In-Between</small>';
      nodes.append(pin);
      chartIntersticePin=pin;
    }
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
    const {ctx,width,height}=art,x=width/2,y=height/2,r=Math.min(width,height)*.25;
    backdrop(ctx,width,height,18,star.id);
    if(type==='Rogue system'||!type){
      ctx.font='18px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#b8c5e0';
      ctx.fillText(type==='Rogue system'?'◇':'?',x,y);
    }else if(compactMotionType(type)){
      const scanned=worldStore.surveyed(state.seed,star);
      paintCompactMotion(ctx,x,y,type,star.id,0,r*1.65,blackHoleActive(scanned));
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
  const stars=orderedBookmarkIds().map(id=>F.recordAt(state.seed,id)).filter(Boolean);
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
let cockpitNavOpen=false,cockpitNavPinned=false,cockpitNavTimer;
const boundCockpitNavs=new WeakSet();

// ---------- Cockpit layouts ----------
let cockpitLayout=cockpitLayouts.saved();
let claudeNotifyOpen=false,claudeOpenUnread=0;
const claudeCockpit=()=>cockpitLayout!=='classic';
const panoramicCockpit=()=>cockpitLayout.startsWith('panoramic');
const cockpitPicker=$('cockpit-layout-select');
cockpitLayouts.apply(cockpitLayout);
cockpitPicker.value=cockpitLayout;
cockpitPicker.addEventListener('change',()=>{
  cockpitLayout=cockpitPicker.value;
  cockpitLayouts.save(cockpitLayout);
  clearTimeout(cockpitNavTimer);
  claudeNotifyOpen=false;
  cockpitNavOpen=cockpitNavPinned=false;
  cockpitLayouts.apply(cockpitLayout);
  if(serverReady&&view==='chart')renderChart();
});
const flightStrips=[['fuel','Fuel'],['hull','Hull'],['heat','Heat'],['hold','Hold']];
const panoramicStrips=[...flightStrips,['alloy','Alloy'],['crystal','Crystal'],['exotics','Exotics'],['crew','Crew']];
function claudeStripReadings(){
  const stats=F.modules.stats(state),fuel=shownFuel();
  const hp=Math.max(0,Math.round(state.hullHP??stats.hull));
  const cargo=state.cargo?.materials||[0,0,0];
  const held=cargo.reduce((a,b)=>a+b,0),room=stats.limits.reduce((a,b)=>a+b,0);
  const heat=Math.round(F.thermalReading(state,harvestNow()).heat);
  const fraction=(current,limit)=>[limit?current/limit:0,current+'/'+limit];
  return {fuel:fraction(fuel,F.capacity(state)),hull:fraction(hp,stats.hull),heat:[heat/100,heat+'%'],hold:fraction(held,room),
    alloy:fraction(cargo[0],stats.limits[0]),crystal:fraction(cargo[1],stats.limits[1]),exotics:fraction(cargo[2],stats.limits[2]),
    crew:fraction(F.peopleAboard(state),stats.people)};
}
const compactBalance=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2});
function cockpitMorrows(amount){
  return amount>=10000000?compactBalance.format(amount)+' Mr':formatMorrows(amount);
}
function claudeStripsMarkup(){
  const r=claudeStripReadings();
  const strips=panoramicCockpit()?panoramicStrips:flightStrips;
  const balance=FrontierPorts.wallet(state);
  const wallet=panoramicCockpit()?'<button type="button" class="pan-wallet" data-view="economy" title="Open Economy · '+formatMorrows(balance)+'">'+
    '<span>Morrows</span><strong data-balance="'+balance+'">'+cockpitMorrows(balance)+'</strong></button>':'';
  return '<div class="claude-strips" role="group" aria-label="Ship systems">'+strips.map(([key,label])=>
    '<div class="claude-strip claude-strip-'+key+'" data-strip="'+key+'"'+(key==='crew'?' title="People aboard (including passengers and survivors) / seat capacity"':'')+'><span>'+label+'</span>'+
    '<b role="meter" aria-label="'+label+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(100*Math.min(1,r[key][0]))+'">'+
    '<i style="width:'+Math.min(100,100*r[key][0])+'%"></i></b><output>'+r[key][1]+'</output>'+
    (key==='fuel'&&F.debugMode(state)&&!flight&&!state.scoop&&!state.interstice&&!state.battle
      ?'<button type="button" class="claude-strip-edit" data-action="debug-open-fuel" aria-label="Set fuel in Debug Mode" title="Debug: set fuel"></button>':'')+'</div>').join('')+wallet+'</div>';
}
function updateClaudeStrips(){
  if(!claudeCockpit())return;
  const r=claudeStripReadings();
  const balance=String(FrontierPorts.wallet(state));
  for(const wallet of document.querySelectorAll('.pan-wallet strong')){
    if(wallet.dataset.balance===balance)continue;
    wallet.dataset.balance=balance;
    wallet.textContent=cockpitMorrows(balance);
    wallet.parentElement.title='Open Economy · '+formatMorrows(balance);
  }
  for(const strip of document.querySelectorAll('.claude-strip')){
    const [value,text]=r[strip.dataset.strip];
    const fill=strip.querySelector('i'),meter=strip.querySelector('b'),output=strip.querySelector('output');
    const width=Math.min(100,100*value)+'%',reading=String(Math.round(100*Math.min(1,value)));
    if(fill.style.width!==width)fill.style.width=width;
    if(meter.getAttribute('aria-valuenow')!==reading)meter.setAttribute('aria-valuenow',reading);
    if(output.textContent!==text)output.textContent=text;
  }
}
// Flight buttons forward to the controls the chart already renders, so game rules stay in one place.
const claudeProxies={
  // Scan opens the local tuning console or the remote Spectral Survey, then hands focus to its tuner.
  scan:{label:'Scan',find:()=>document.querySelector('#chart :is(.orbital-tuning .scan-console,[data-action="puzzle-open"][data-value="deep"]:not(:disabled),.orbital-spectral .spectral-instrument)'),go:el=>{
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
  }},
  scoop:{label:'Scoop',find:()=>document.querySelector('#chart [data-action="scoop-start"]:not(:disabled)')},
  plan:{label:'Plan',find:()=>document.querySelector('#chart [data-action="plan-mode"][data-value="target"]:not(:disabled)')},
  land:{label:'Land',find:()=>document.querySelector('#chart :is([data-action="base-dock"],[data-action="clan-base-land"]):not(:disabled)')},
  home:{label:'Home',find:()=>document.querySelector('#chart [data-action="plan-mode"][data-value="home"]:not(:disabled)')},
};
function claudeButtonsMarkup(menus){
  const controls=Object.entries(claudeProxies).map(([key,{label}])=>
    '<button type="button" class="claude-key" data-claude-proxy="'+key+'"><i aria-hidden="true"></i>'+label+'</button>');
  if(menus)controls.splice(0,0,orbitalMenuButton(menus,'orbit'),orbitalMenuButton(menus,'ports'));
  return '<div class="claude-buttons" role="group" aria-label="Flight controls">'+controls.join('')+'</div>';
}
function syncClaudeCockpit(){
  if(!claudeCockpit())return;
  for(const key of document.querySelectorAll('[data-claude-proxy]')){
    const ready=Boolean(claudeProxies[key.dataset.claudeProxy].find());
    key.classList.toggle('ready',ready);
    key.setAttribute('aria-disabled',String(!ready));
  }
}
let claudeSyncFrame=0;
new MutationObserver(()=>{
  if(!claudeCockpit()||claudeSyncFrame)return;
  claudeSyncFrame=requestAnimationFrame(()=>{claudeSyncFrame=0;syncClaudeCockpit();});
}).observe(document.getElementById('chart')||document.body,{childList:true,subtree:true});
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
  if(!claudeCockpit()||claudeSocialBusy||Date.now()-claudeSocialAt<60000||!globalThis.FrontierOnline?.social)return;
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
function claudeCockpitMarkup(menus){
  if(!claudeCockpit())return '';
  setTimeout(refreshClaudeSocial);
  return '<div class="claude-frame" aria-hidden="true"><i class="claude-rail"></i><i class="claude-corner claude-corner-left"></i><i class="claude-corner claude-corner-right"></i>'+
    '<i class="claude-dash"></i><i class="claude-console"></i></div>'+claudeNotifyMarkup()+claudeStripsMarkup()+claudeButtonsMarkup(menus);
}

function bindCockpitNav(nav){
  const hotspot=nav.querySelector('.cockpit-nav-hotspot');
  const slot=nav.querySelector('.cockpit-nav-slot');
  const carriage=nav.querySelector('.cockpit-nav-carriage');
  const lock=nav.querySelector('.cockpit-nav-lock');
  const updateLock=()=>{
    lock.setAttribute('aria-pressed',String(cockpitNavPinned));
    lock.textContent=cockpitNavPinned?'Unlock':'Lock';
  };
  const setOpen=(value,sound=true)=>{
    if(sound&&cockpitNavOpen!==value)FlightAudio.play(value?'nav-monitor-up':'nav-monitor-down');
    cockpitNavOpen=value;
    nav.classList.toggle('cockpit-nav-open',value);
    hotspot.setAttribute('aria-expanded',String(value));
    slot.inert=!value;
    updateLock();
  };
  setOpen(claudeCockpit()||cockpitNavOpen,false);
  if(boundCockpitNavs.has(nav))return;
  boundCockpitNavs.add(nav);
  const enter=event=>{
    if(event.pointerType!=='mouse'&&!cockpitNavPinned)return;
    clearTimeout(cockpitNavTimer);
    setOpen(true);
  };
  const leave=()=>{
    clearTimeout(cockpitNavTimer);
    if(claudeCockpit())return;
    if(!cockpitNavPinned)cockpitNavTimer=setTimeout(()=>{
      if(nav.isConnected&&!(nav.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')))setOpen(false);
    },520);
  };
  for(const control of [hotspot,carriage]){
    control.addEventListener('pointerenter',enter);
    control.addEventListener('pointerleave',leave);
  }
  nav.addEventListener('focusout',event=>{
    if(!nav.contains(event.relatedTarget)&&!nav.matches(':hover'))leave();
  });
  hotspot.onclick=()=>{
    clearTimeout(cockpitNavTimer);
    if(!cockpitNavOpen)setOpen(true);
  };
  lock.onclick=()=>{
    clearTimeout(cockpitNavTimer);
    cockpitNavPinned=!cockpitNavPinned;
    updateLock();
  };
  nav.onkeydown=event=>{
    if(event.key!=='Escape'||!cockpitNavOpen)return;
    event.preventDefault();
    cockpitNavPinned=false;
    setOpen(false);
    hotspot.focus();
  };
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
    if(chartMapPanel.parentElement!==orbitalDebugControls.parentElement)orbitalDebugControls.after(chartMapPanel);
    bindCockpitNav(slot.closest('.cockpit-nav-unit'));
  }else{
    restoreChartPanel();
    clearTimeout(cockpitNavTimer);
    cockpitNavOpen=cockpitNavPinned=false;
  }
  $('chart').classList.toggle('cockpit-map-layout',wide);
  $('chart').classList.toggle('cockpit-map-stowed',wide&&!docked);
}
cockpitMapMedia.addEventListener('change',()=>{
  if(view!=='chart'||!serverReady)return;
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
    mapZoom=Math.max(chartZoomFloor(),Math.min(2.5,pinch.zoom*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/Math.max(1,pinch.span)));
    moveMap(mapCenter||navPosition());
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
    paintCompactMotion(ctx,0,0,type,id,time,maxRadius,active,undefined,undefined,showCoreCompanion);
    ctx.restore();
    paintForeground(time);
  };
  if (scale < 1) {
    draw(0);
    return;
  }
  if (stellarMotionPreference.matches || (compactMotionType(type) === 'disk' && !active && !animateForeground)) {
    draw(0);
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

function animateOrbitalLayer({ctx,width,height},draw) {
  const element = ctx.canvas;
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

function orbitalObjects(star) {
  const pair=star.type==='Binary black hole';
  const stars=pair
    ? [{key:'primary',name:'Primary black hole',type:'Black hole',mass:star.secondaryMass==null?null:star.primaryMass},
      {key:'companion-0',name:'Secondary black hole',type:'Black hole',mass:star.secondaryMass}]
    : (star.type==='Rogue system'?[]:[{...star,key:'primary',name:star.type,mass:star.primaryMass}])
      .concat(star.companions.map((body,i)=>({...body,key:'companion-'+i,name:body.type})));
  const bodies=star.planets.flatMap((body,i)=>[
    {...body,rings:visiblePlanetRings(body.rings,body.name,body.type),key:'body-'+i},...(body.moons??[]).map((moon,j)=>({...moon,key:'moon-'+i+'-'+j,parent:body.name}))
  ]);
  const comet=FrontierComet(F,state.seed,star);
  bodies.push(...FrontierOddities.objects(star));
  FrontierPorts.sites(state.seed,star).forEach((site,index)=>{
    if(site.category==='space_station')bodies.push({key:'station-'+index,name:site.name,type:'Orbital station',site,index,note:'Orbital traffic and docking services.'});
  });
  if(comet)bodies.push(comet);
  if(star.disk)bodies.push(star.disk==='asteroid-belt'
    ? {key:'disk',name:'Circumstellar asteroid belt',type:'Asteroid / Proto-belt'}
    : star.diskRadiusAu
    ? {key:'disk',name:star.type==='Protostar'?'Protoplanetary disk':'Extended debris disk',type:'Debris field'}
    : {key:'disk',name:'Circumstellar debris disk',type:'Debris field'});
  const rings=bodies.filter(body=>body.rings).map(body=>({
    key:'ring-'+body.key,parentKey:body.key,name:body.name+' rings',
    material:ringComposition(body.rings,body.name,body.type)[0],planet:body,
  }));
  if(star.disk)rings.push({key:'ring-disk',parentKey:'disk',
    name:star.disk==='asteroid-belt'?'Prospect asteroid belt':star.diskRadiusAu&&star.type==='Protostar'?'Protoplanetary disk':'Dusty debris disk',
    material:star.disk==='asteroid-belt'?'Rocky':'Dusty'});
  return {rings,stars:stars.map((body,index)=>({...body,name:systemName(star)+' '+String.fromCharCode(65+index)+(star.id==='0:0:520:0'&&index===0?'*':'')})),bodies};
}

function orbitalObjectIcon(body) {
  const star=F.classes[body.type];
  const moon=body.type.endsWith(' moon');
  const color=star??planetTones[body.type]?.[0]??(body.type==='Ice moon'?'#bad9f4':'#ad9789');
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

function cockpitConsole(name,content,controls={}) {
  const attributes=' id="orbit-cockpit"';
  const system=portEscape(name);
  const status=controls.status?'<small class="cockpit-system-status">'+controls.status+'</small>':'';
  const region=controls.region?'<small class="cockpit-system-region">'+controls.region+'</small>':'';
  const frameClass=controls.fitted?'orbit-cockpit cockpit-nav-frame':'orbit-cockpit';
  const menus=controls.orbitalMenus;
  const fallback=menus?'<div class="orbit-list-fallback">'+orbitalMenuButton(menus,'orbit')+orbitalMenuButton(menus,'ports')+'</div>':'';
  const console='<div class="'+frameClass+'"'+attributes+'>'+claudeCockpitMarkup(menus)+fallback+cockpitStatusMarkup()+cockpitFuelMarkup(controls.fuelCost)+'<div class="cockpit-console-base">'+
    '<div class="cockpit-frame-art" aria-hidden="true"><i></i><i></i><i></i></div>'+
    '<aside class="cockpit-screen cockpit-readout" aria-label="Cockpit readout">'+content+'</aside>'+
    '<div class="cockpit-system-label">'+status+
    '<span class="cockpit-name-row"><button type="button" class="cockpit-system-name" data-copy-system title="Copy system name" aria-label="Copy system name '+system+'">'+
    '<span>'+system+'</span></button>'+(controls.bookmark||'')+'</span>'+region+nextSystemMarkup()+
    (controls.jump||'')+'</div>'+
    (controls.nav?'<div class="cockpit-nav-unit"><div class="cockpit-nav-track"><div class="cockpit-nav-carriage">'+
      '<div class="cockpit-nav-art" aria-hidden="true"></div>'+
      '<div id="cockpit-nav-display" class="cockpit-nav-slot" aria-label="Cockpit navigation" inert></div>'+
      '<button class="cockpit-nav-lock" type="button" aria-pressed="false" aria-label="Lock navigation monitor">Lock</button></div></div>'+
      '<button class="cockpit-nav-hotspot" type="button" aria-label="Raise navigation monitor" aria-controls="cockpit-nav-display" aria-expanded="false"></button>'+
      '<button class="cockpit-nav-map" type="button" data-view="atlas" aria-label="Open the galaxy map" title="Galaxy map">MAP</button></div>':'')+
    '</div></div>';
  return console;
}

function cockpitStatusMarkup(){
  const {heat,locked}=F.thermalReading(state,harvestNow());
  return '<div class="cockpit-status'+(locked?' thermal-lock':'')+'">'+
    '<div class="cockpit-meter-heading"><span>Heat</span><output data-heat-value>'+Math.round(heat)+'%</output></div>'+
    '<div class="cockpit-meter-track" role="meter" aria-label="Ship heat" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(heat)+'"><div class="cockpit-meter-fill" style="width:'+heat+'%"></div></div>'+
    '<div class="cockpit-meter-heading"><span>Power</span><span aria-label="Not yet available">—</span></div>'+
    '<div class="cockpit-meter-track" aria-hidden="true"></div>'+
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

function orbitalSignalIcon(signal){
  return signal.kind==='rescue'?'✚':signal.kind==='bio'?'✦':signal.kind==='echo'?'◈':'◆';
}

function orbitalMenusMarkup(star,sites,signals,hasFaint){
  const panel=(kind,title,contents)=>'<aside class="orbit-planet-list" id="orbital-menu-'+kind+'" aria-label="'+title+
    '"'+(orbitalMenu?.system===star.id&&orbitalMenu.kind===kind?'':' hidden')+'><header><h3>'+title+
    '</h3><button type="button" data-orbital-menu-close="'+kind+'" aria-label="Close '+title+'">×</button></header>'+
    (contents?'<ol>'+contents+'</ol>':'<p class="orbit-menu-empty">'+(kind==='ports'?'No known stations or settlements.':'No known planets, events or settlements.')+'</p>')+'</aside>';
  const siteRows=sites.map((site,index)=>{
    const label=site.orbit?(site.orbit==='primary'?'Primary star orbit':site.orbit+' orbit'):(site.body??F.siteDefinitions[site.subtype][0]);
    const icon=site.category==='space_station'
      ?'<canvas width="72" height="56" class="orbit-planet-thumb" data-station-thumb="'+site.subtype+'" aria-hidden="true"></canvas>'
      :'<span class="orbit-menu-icon" aria-hidden="true">⌂</span>';
    const contact=star.id===state.location&&!state.battle;
    return '<li><button type="button" data-action="port-contact" data-value="'+index+'"'+
      (contact?'':' disabled title="Contact available from within this system"')+'>'+
      icon+'<span><strong title="'+portEscape(site.name)+'">'+
      portEscape(site.name)+'</strong><small>'+portEscape(label)+'</small></span></button></li>';
  }).join('');
  const signalRows=signals.map(signal=>({id:signal.id,name:signal.name,site:signal.site,icon:orbitalSignalIcon(signal)}));
  if(hasFaint)signalRows.push({id:'faint',name:'Faint interference',site:'Unresolved contact',icon:'◈'});
  const events=signalRows.map(signal=>'<li><button type="button" data-orbital-contact="'+portEscape(signal.id)+'">'+
    '<span class="orbit-menu-icon'+(signal.id==='faint'?' orbital-contact-amber':'')+'" aria-hidden="true">'+signal.icon+'</span>'+
    '<span><strong>'+portEscape(signal.name)+'</strong><small>'+portEscape(signal.site)+'</small></span></button></li>').join('');
  const planets=star.planets.map((planet,index)=>{
    const name=planet.name.startsWith(star.name+' ')?systemName(star)+planet.name.slice(star.name.length):planet.name;
    const moons=planet.moons?.length??0;
    return '<li><button type="button" data-orbital="body-'+index+'"><canvas class="orbit-planet-thumb" width="72" height="56" aria-hidden="true" data-planet-thumb="'+index+'"></canvas>'+
      '<span><strong title="'+portEscape(name)+'">'+portEscape(name)+'</strong><small>'+portEscape(oceanDisplayType(planet.type,planet.name))+'</small></span>'+
      (moons?'<span class="orbit-menu-moons" aria-label="'+moons+(moons===1?' moon':' moons')+'"><span aria-hidden="true">☾</span> '+moons+'</span>':'')+'</button></li>';
  }).join('');
  const heading=(name,contents)=>contents?'<li class="orbit-menu-heading">'+name+'</li>'+contents:'';
  return panel('orbit','Orbit',heading('Planets',planets)+heading('Events',events)+heading('Stations and settlements',siteRows))+
    panel('ports','Ports',siteRows);
}

function paintPlanetList(star){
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
      const planet=star.planets[Number(thumbnail.dataset.planetThumb)];
      const rings=visiblePlanetRings(planet.rings,planet.name,planet.type);
      paintBody(thumbnail.getContext('2d'),36,28,rings?15:23,planet.type,planet.name,rings);
      thumbnail.dataset.painted='true';
      observer.unobserve(thumbnail);
    }
  },{root:panel.querySelector('ol'),rootMargin:'52px'});
  planetListObserver=observer;
  for(const thumbnail of panel.querySelectorAll('[data-planet-thumb]')){
    if(!thumbnail.dataset.painted)planetListObserver.observe(thumbnail);
  }
}

function orbitalPanel(star,surveyed,quote,bookmark,surveyConsole,signalLayer,remoteSurvey,planetOps,planetContacts,signals,hasFaint) {
  if(surveyed)star=withRareStellarDisk(star);
  if(orbitalPhoto?.id===star.id)return '<dialog class="system-art orbital-photo" aria-label="Orbital photograph. Press Escape or double-tap the scene to exit.">'+
    '<canvas id="system-art" role="img" aria-label="Orbital photograph" tabindex="0"></canvas>'+
    (panoramicCockpit()?'<button type="button" class="panoramic-photo-close" data-photo-close aria-label="Exit camera mode" title="Exit camera mode (Esc)">×</button>':'')+'</dialog>';
  const distanceLy=quote?.ly??(flight?.system.id===star.id?flight.ly:null);
  const distance=Number.isFinite(distanceLy)?' – '+Number(distanceLy.toFixed(1))+' LY':'';
  const {sector}=F.address(star.id);
  const position=morrowPosition(star);
  const region=position?F.regionName(position):F.sectors[sector];
  const classified=classifiedAt(star.id);
  const known=surveyed||classified;
  const status=star.id===state.location?'CURRENT SYSTEM':
    (surveyed?'SCANNED':classified?'SURVEYED':'UNSURVEYED')+distance;
  const cockpitContext={region,status,fuelCost:quote?.fuel,fitted:true};
  if(flight?.system.id===star.id){
    const readout='<h3 id="jump-cockpit-phase">'+jumpCockpitPhase(flight.phase)+'</h3>'+
      (quote?.ly!=null?'<small>'+quote.ly.toFixed(1)+' ly</small>':'');
    return '<div class="system-art"><canvas id="system-art" role="img" aria-label="View from the cockpit during jump"></canvas>'+
      cockpitConsole(systemName(star),readout,{region,status,fuelCost:quote?.fuel,fitted:true})+'</div>';
  }
  const collection=scoopScene(star.id);
  const collectionView=cockpit=>'<div class="system-art scoop-camera"><canvas id="system-art" role="img" aria-label="Fuel collection flight"></canvas>'+cockpit+
    '<div class="orbital-picture-controls scoop-flight-controls"><button type="button" data-scoop-camera="off">Back to Orbit</button>'+
    (scoopExit?'':stopCollectionButton(F.giantBody(collection.type)?'Stop skimming':'Stop collection','class="scoop-stop"'))+'</div>'+coreTuningMarkup(collection)+'</div>';
  const orbitalMenus=surveyed&&!collection?star.id:null;
  const cockpitControls={...cockpitContext,orbitalMenus,bookmark,jump:quote&&known?button('JUMP','jump',star.id,state.battle?'Finish the engagement first.':quote.error,
    'class="cockpit-jump" aria-label="Jump to selected system"'):''};
  const systemReadout=(nav=false)=>cockpitConsole(systemName(star),orbitalStats([
    '<div class="system-owner-row" hidden><dt><span aria-hidden="true">⌂</span> Owned by</dt><dd id="system-owners" data-system="'+star.id+'"></dd></div>',
    orbitalStat('◈','System mass',mass(star)+' M☉'),
    surveyed&&orbitalStat('✦','Primary',stellarDisplayType(star.type)),
    surveyed&&orbitalStat('●','Planets',star.planets.length),
    surveyed&&star.disk&&orbitalStat('⊚','Disk',star.diskRadiusAu&&star.type==='Protostar'?'Protoplanetary':star.disk==='asteroid-belt'?'Asteroid belt':'Debris'),
  ]) + (!orbitalFocus&&surveyed?'<small id="system-discovery" data-system="'+star.id+'" hidden></small>':''),{...cockpitControls,nav});
  const canvas='<div class="system-art"><canvas id="system-art" role="img" aria-label="Orbital view"></canvas>'+
    (surveyed?'<button type="button" class="orbital-photo-open" data-photo-open title="Orbital photo" aria-label="Orbital photo"></button>':'')+
    (orbitalMenus?orbitalMenusMarkup(star,FrontierPorts.sites(state.seed,star),signals,hasFaint):'')+'</div>';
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
  if(object?.material){
    const miningTool=F.modules.miningTool(state);
    const local=star.id===state.location;
    const mineableBelt=object.parentKey==='disk'&&star.disk==='asteroid-belt';
    const extract=(object.planet||mineableBelt)&&local;
    const scan='<div class="orbital-picture-controls"><button type="button" data-orbital="'+(orbitalFocus.returnKey??object.parentKey)+'">Back</button></div>'+
      '<div class="orbital-object-detail ring-scanner spectrum-drag">'+
      '<div class="ring-scanner-heading"><h3 tabindex="-1">'+object.name+'</h3>'+
      '<small id="ring-scan-result" aria-live="polite" hidden></small></div>'+
      '<label class="ring-frequency-label" for="ring-frequency">Receiver band <output id="ring-tuning-readout" for="ring-frequency">0.0</output></label>'+
      '<canvas class="ring-spectrum" id="ring-spectrum" width="640" height="58" role="img" aria-label="Spectrum peaks represent material concentrations"></canvas>'+
      '<div class="ring-frequency-track"><input id="ring-frequency" type="range" min="0" max="100" step="0.1" value="0"></div>'+
      (extract?'<div class="ring-extraction-controls">'+(mineableBelt&&!miningTool?'<small>Fit a Mining Laser or Large Mining Drill to mine this belt.</small>':
        '<button id="ring-extract" type="button" disabled>Extract mineral</button>'+(miningTool?'<small>'+miningTool.name+' · +'+miningTool.miningYield+' units per pocket</small>':''))+'</div>':'')+'</div>';
    return '<section class="orbital-focus">'+canvas.replace('</canvas>','</canvas>'+systemReadout()+scan)+'</section>';
  }
  if(object){
    const isStar=stars.includes(object);
    const binaryHole=star.type==='Binary black hole';
    const corePair=isStar&&isAnchorageCorePair(star);
    const shared=isStar&&(binaryHole||star.systemKind==='close_binary'||corePair);
    const stellarMeasurements=body=>orbitalStats([
      body.diameterKm&&orbitalStat('↔','Diameter',body.diameterKm.toLocaleString('en-US')+' km'),
      body.mass!=null&&orbitalStat('◈','Mass',mass(body)+' M☉'),
      stellarTemperature(star,body)&&orbitalStat('◒','Temperature',stellarTemperature(star,body).replace(/^Temp\. /,'')),
      (body.type==='Pulsar'||orbitalObjectId(star,body)==='0:0:520:0/companion/0')&&
        orbitalStat('⟳','Spin period',polarSpinPeriod(body.type,orbitalObjectId(star,body))+' ms'),
    ]);
    const readoutStar=shared?(stars[cockpitStarIndex]??stars[0]):object;
    const measurements=isStar?stellarMeasurements(readoutStar):'';
    const starSelector=shared?'<select class="cockpit-star-selector" aria-label="Star readout">'+stars.map((body,index)=>
      '<option value="'+index+'"'+(body===readoutStar?' selected':'')+'>'+body.name+'</option>').join('')+'</select>':'';
    const diskDetails=star.diskRadiusAu&&(isStar||object.key==='disk')
      ? (star.disk==='asteroid-belt'?'Asteroid belt':star.type==='Protostar'?'Protoplanetary disk':'Extended debris disk')+' · Diameter '+(star.diskRadiusAu*2).toLocaleString('en-US')+' AU'
      : isStar&&object.disk?'Circumstellar debris disk':'';
    const ringDetails=object.rings?ringBandLayout(object.rings,object.name,object.type):[];
    const cometDetails=object.key==='comet'?'<p>'+ (object.active?'Near perihelion · Gas and dust tails':'Outer system · Dormant nucleus')+'</p>'+
      '<label>Prospecting frequency <input id="comet-frequency" type="range" min="0" max="100" step=".1" value="'+(orbitalFocus?.frequency??0)+'"></label>'+
      '<canvas id="comet-spectrum" style="display:block;width:100%;height:34px"></canvas><p id="comet-result" aria-live="polite"></p>'+
      (star.id===state.location&&!state.cometSamples?.includes(star.id)?'<button id="sample-comet" type="button" disabled>Collect sample</button>':''):'';
    const planetaryDetails=!isStar&&object.key!=='disk'&&!object.note;
    const audioControl=['Pulsar','Neutron star'].includes(object.type)||compactMotionType(object.type)==='disk'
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
    const detail='<div class="orbital-object-detail orbital-body-details'+(cometDetails?' comet-readout':'')+'">'+
      '<h3 tabindex="-1">'+(corePair?'Heart of Morrow':shared?(binaryHole?'Binary black hole':'Close binary'):object.name)+'</h3>'+
      (corePair?'<p>At the center of the Morrow galaxy, the supermassive black hole is feeding on its neutron star companion. Stripped matter spirals into the accretion disk.</p>':'')+
      (!shared&&object.name!==object.type?'<p>'+stellarDisplayType(oceanDisplayType(object.type,object.name))+'</p>':'')+
      (planetaryDetails?orbitalBodyMeasurements(object,ringDetails):measurements?'<div>'+measurements+'</div>':'')+
      (object.note?'<p>'+object.note+'</p>':'')+
      (diskDetails?'<small>'+diskDetails+'</small>':'')+cometDetails+'</div>';
    const homeMarker=ownHomePlanet(star,object)?'<button type="button" class="orbital-home-marker" data-view="homebase" title="Open homebase"><span aria-hidden="true">⌂</span> Homebase</button>':'';
    const moons=(object.moons??[]).map((moon,index)=>
      '<button type="button" class="orbital-designation moon-designation" data-orbital="'+
      object.key.replace('body-','moon-')+'-'+index+'" title="'+moon.name+'" aria-label="'+moon.name+'" hidden>'+
      String.fromCharCode(97+index)+'</button>').join('');
    // Claude UI keeps the orbit controls and planet operations on the middle screen.
    const screenControls=claudeCockpit()
      ? '<div class="cockpit-screen-actions"><button type="button" data-orbital="overview">◎ Orbital plane</button>'+
        (parent?'<button type="button" data-orbital="'+parent+'">Back to planet</button>':'')+'</div>'+
        (planetOps.get(object.name)?'<div class="cockpit-planet-ops">'+planetOps.get(object.name)+'</div>':'')
      : '';
    const readout=flight?'':cockpitConsole(systemName(star),(starSelector||'<h3 tabindex="-1">'+object.name+'</h3>')+'<small>'+
      stellarDisplayType(oceanDisplayType(readoutStar.type,readoutStar.name))+'</small>'+
      (planetaryDetails?orbitalBodyMeasurements(object,ringDetails):measurements)+
      (diskDetails?'<small>'+diskDetails+'</small>':'')+screenControls,cockpitControls);
    if(collection)return collectionView(readout);
    return '<section class="orbital-focus">'+canvas.replace('</canvas>','</canvas>'+overlay+detail+moons+ringControls+fuelCallouts+homeMarker+readout)+'</section>';
  }
  const designated=[...stars,...bodies.filter(body=>body.key.startsWith('body-')||body.key==='comet'||body.note)];
  const prefixes=[systemName(star)+' ',star.name+' '];
  const labels=designated.map(body=>{
    const prefix=prefixes.find(name=>body.name.startsWith(name));
    const designation=prefix?body.name.slice(prefix.length):body.name;
    const home=ownHomePlanet(star,body);
    const contacts=body.key.startsWith('body-')?planetContacts.get(body.name)||'':'';
    return '<div class="orbital-designation orbital-designation-group" data-orbital-label="'+body.key+'" hidden>'+
      '<button type="button" class="orbital-designation-name" data-orbital="'+body.key+'" title="'+portEscape(body.name)+
      '" aria-label="'+portEscape(body.name)+(home?' · Homebase':'')+'">'+
      (home?'<span class="orbital-home-symbol" aria-hidden="true">⌂</span> ':'')+portEscape(designation)+'</button>'+contacts+'</div>';
  }).join('');
  return '<section class="orbital-overview">'+canvas.replace('</canvas>','</canvas>' +signalLayer+labels+(flight?'':systemReadout(!orbitalSignal&&!puzzle&&!surveyConsole&&!remoteSurvey)))+'</section>';
}

function ownHomePlanet(star,object){
  return object.key?.startsWith('body-')&&state.home?.system===star.id&&state.home.planet===object.name;
}
function positionHomeMarker(art,star,object,x,y,r){
  const marker=art.ctx.canvas.parentElement?.querySelector('.orbital-home-marker');
  if(!marker||!ownHomePlanet(star,object))return;
  const roll=F.random(star.id+'/'+object.name+'/home-marker');
  const pinX=x+r*(.26+roll*.20),pinY=y-r*(.16+roll*.15);
  const tipX=Math.min(art.width-marker.offsetWidth-7,x+r*.93+20),tipY=Math.max(36,pinY-r*.39);
  const dx=pinX-tipX,dy=pinY-tipY;
  marker.style.left=tipX+'px';
  marker.style.top=tipY+'px';
  marker.style.setProperty('--leader-length',Math.hypot(dx,dy)+'px');
  marker.style.setProperty('--leader-angle',Math.atan2(dy,dx)+'rad');
  const ctx=art.ctx;
  ctx.save();
  disc(ctx,pinX,pinY,Math.max(1.7,r*.022),'#ffe0a6');
  ctx.restore();
}

function positionOrbitalDesignations({ctx,width,height},hits) {
  const ratio=ctx.canvas.width/width;
  const labels=ctx.canvas.parentElement.querySelectorAll('.orbital-designation');
  const occupied=[];
  const cockpit=ctx.canvas.parentElement.querySelector('.orbit-cockpit:not([hidden]) .cockpit-console-base');
  const nav=cockpit?.querySelector('.cockpit-nav-open .cockpit-nav-slot');
  const bottom=cockpit?height-Math.min(cockpit.offsetHeight,width*.11)-5:height-20;
  if(nav?.clientWidth){
    const viewport=ctx.canvas.getBoundingClientRect(),screen=nav.getBoundingClientRect();
    occupied.push({left:screen.left-viewport.left,right:screen.right-viewport.left,
      top:screen.top-viewport.top,bottom:screen.bottom-viewport.top});
  }
  const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  for(const label of labels){
    const hit=hits.get(label.dataset.orbitalLabel??label.dataset.orbital);
    label.style.transform='';
    label.hidden=!hit;
    if(!hit)continue;
    const px=hit.x/ratio,py=hit.y/ratio;
    if(px<0||px>width||py<0||py>height){label.hidden=true;continue;}
    const w=label.offsetWidth,h=label.offsetHeight;
    const radius=hit.r/ratio;
    let place=null,score=Infinity;
    for(const angle of [-.7,-2.45,.7,2.45,-1.35,1.35]){
      for(const gap of [10,23,39,58]){
        const dx=Math.cos(angle),dy=Math.sin(angle);
        const startX=px+dx*radius,startY=py+dy*radius;
        const tipX=startX+dx*gap,tipY=startY+dy*gap;
        const left=tipX-(dx<0?w:0),top=tipY-h/2;
        const rect={left:left-2,top:top-2,right:left+w+2,bottom:top+h+2};
        const overlap=occupied.filter(other=>intersects(rect,other)).length;
        const spill=Math.max(0,4-rect.left)+Math.max(0,rect.right-(width-4))+
          Math.max(0,33-rect.top)+Math.max(0,rect.bottom-bottom);
        const cost=gap+overlap*130+spill*12;
        if(cost>=score)continue;
        score=cost;
        place={rect,left,top,gap,tipX,tipY,angle};
      }
    }
    const {rect,left,top,gap,tipX,tipY,angle}=place;
    occupied.push(rect);
    label.style.left=left+'px';
    label.style.top=top+'px';
    label.style.setProperty('--leader-x',tipX-left+'px');
    label.style.setProperty('--leader-y',tipY-top+'px');
    label.style.setProperty('--leader-length',gap+'px');
    label.style.setProperty('--leader-angle',(angle+Math.PI)+'rad');
  }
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

function wireRingScanner(slider,populations,ringId,stellarDisk) {
  const bands=populations.flatMap(field=>ringScanBands(ringId,field.material));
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
    if($('ring-extract'))$('ring-extract').disabled=!target;
    const result=target?target.mineral+' · '+target.material+' '+(stellarDisk?'disk':'ring')+' · '+Math.round(target.concentration*100)+'%':'';
    if(output.textContent!==result)output.textContent=result;
  };
  slider.oninput=()=>tune(true);
  tune(false);
}

function focusedPlasma(art,x,y,r,body,key,animate,ring=null,extra=null){
  const plasma=StellarPlasma.prepare(r,body.type,key,body.shedding??sheddingGiant(body.type,key));
  if(!plasma)return false;
  const {ctx}=art;
  const flares=solarFlares(state.seed,{...body,id:key});
  if(ring)paintRings(ctx,x,y,r,ring,false,key,body.type);
  const draw=time=>{
    if(body.type==='Wolf–Rayet')paintWolfRayetLayers(ctx,x,y,r,stellarSurface(key,body.type),time);
    if(flares.length)paintSolarFlares(ctx,x,y,r,flares,time,F.classes[body.type]);
    plasma(ctx,x,y,time);
    if(ring)paintRings(ctx,x,y,r,ring,true,key,body.type);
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
  if(object.note){
    const r=Math.min(width,height)*.21;
    if(object.key==='oddity-dyson'&&star.type==='Black hole')
      bendBlackHoleLight(ctx,width*.5,height*.44,r*1.35,star.type);
    const draw=time=>{
      if(object.site){
        const detailed=StellarPlasma.enabled&&!StellarPlasma.failed;
        FrontierOddities.station(ctx,width*.5,height*(detailed ? .405 : .44),r*(detailed ? .82 : .55),object.site.subtype,time);
      }
      else if(object.key==='oddity-dyson'){
        const dark=star.type==='Black hole';
        FrontierOddities.shell(ctx,width*.5,height*.44,r*1.40,time??0,dark,(ctx,radius)=>{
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
      }else FrontierOddities.fracture(ctx,width*.5,height*.44,r,object.key,time??0);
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
    const draw=time=>paintComet(ctx,width*.43,height*.46,Math.min(width,height)*.06,object,star.id,-.28,time);
    if(stellarMotionPreference.matches)draw(0);
    else animate(art,draw);
    return;
  }
  if(object.material){
    const slider=$('ring-frequency');
    const ringId=star.id+'/'+object.key;
    const camera=object.planet?planetRingCamera(width,height,object.planet):null;
    const stellarDisk=object.parentKey==='disk';
    const extractor=$('ring-extract');
    if(extractor)extractor.onclick=()=>change({type:'ring-extract',
      ...(stellarDisk?{target:'belt'}:{index:Number(object.parentKey.split('-')[1])}),frequency:Number(slider.value)});
    const asteroidBelt=stellarDisk&&star.disk==='asteroid-belt';
    const populations=camera?camera.bands.map((band,index)=>({
      band,material:band.material,fragments:ringScanFragments(ringId+'/'+index,band.material,true),
    })):[{material:object.material,fragments:ringScanFragments(ringId,object.material,stellarDisk,asteroidBelt)}];
    if(camera){
      paintPlanetRingBackdrop(ctx,camera);
    }else if(stellarDisk)paintStellarDebrisBackdrop(ctx,width,height,star);
    const draw=time=>{
      for(const field of populations)paintRingCloseup(ctx,width,height,field.material,field.fragments,time,camera,field.band,stellarDisk,asteroidBelt);
    };
    if(slider)wireRingScanner(slider,populations,ringId,stellarDisk);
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
  const x=width/2,y=height*(panoramic?.40:.48);
  const hasMoons=Boolean(object.moons?.length);
  const r=Math.min(width,height)*((object.disk||object.rings)?.44/outer:hasMoons?.21:panoramic?.225:.28);
  const corePair=object.key==='primary'&&isAnchorageCorePair(star);
  const shared=object.key==='primary'&&(star.type==='Binary black hole'||star.systemKind==='close_binary'||corePair);
  const type=shared?star.type:object.type;
  const compactMode=compactMotionType(type);
  const wideDisk=star.diskRadiusAu&&(object.key==='disk'||object.key==='primary');
  const diskAngle=wideDisk?systemOrbitalAngle(star):-.32;
  const diskRadius=wideDisk?Math.min(width*.43,height*.77):0;
  const bandRadii=wideDisk?[diskRadius*.87]:object.disk||object.key==='disk'?[r*1.95]:
    ringBands.map(band=>r*band.radius);
  ctx.canvas.parentElement.querySelectorAll('.ring-callout').forEach((label,index)=>{
    const phase=-.9+.38*index;
    const rx=bandRadii[index]*Math.cos(phase);
    const ry=bandRadii[index]*(wideDisk?.31:.27)*Math.sin(phase);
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
  if(wideDisk){
    const gaps=star.planets.map((planet,index)=>diskRadius*cradleOrbit(planet,star,index));
    const radius=diskRadius*.09;
    if(star.disk==='asteroid-belt')paintCircumstellarBelt(ctx,x,y,diskRadius,diskAngle,star.id);
    else if(!star.jetProtostar)paintProtoplanetaryDisk(ctx,x,y,diskRadius,diskAngle,gaps,radius);
    const jets=star.jetProtostar?time=>{
      paintProtostarJets(ctx,x,y,radius,diskAngle,time);
      paintProtoplanetaryDisk(ctx,x,y,diskRadius,diskAngle,gaps,radius,true);
    }:null;
    if(focusedPlasma(art,x,y,radius,star,star.id,animate,null,jets))return;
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
  if(compactMode==='disk')bendBlackHoleLight(ctx,x,y,r*1.22,type,state.seed+'/'+star.id);
  if(compactMode){
    const active=star.type==='Binary black hole'||object.key!=='primary'||blackHoleActive(star);
    const draw=time=>{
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
      paintCompactMotion(ctx,0,0,type,id,time,80,active,systemOrbitalAngle(star),palette,corePair,object.polarVariant,coreBeam);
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
    const type=object.type==='Ice moon'?'Ice world':object.type==='Rocky moon'?'Rocky':object.type;
    let bindMoons=true;
    const renderWorld=time=>{
      if(hasMoons){
        paintFocusedMoons(art,star,object,x,y,r,outer,time,bindMoons);
        bindMoons=false;
      }
      else paintBody(ctx,x,y,r,type,object.name,object.rings,false,time);
    };
    if(StellarPlasma.enabled&&!StellarPlasma.failed&&!stellarMotionPreference.matches&&worldSurfaces[type]?.[0]<=7)
      animate(art,renderWorld);
    else renderWorld(0);
    positionHomeMarker(art,star,object,x,y,r);
  }
}

function paintFocusedMoons(art,star,planet,x,y,r,outer,time,bind){
  const {ctx,width,height}=art;
  const photo=orbitalPhoto?.id===star.id;
  const nearest=planet.rings?r*outer*1.09:r*1.33;
  const farthest=Math.max(nearest,Math.min(width*.43,height*.56));
  const plane=systemOrbitalAngle(star);
  const cos=Math.cos(plane),sin=Math.sin(plane);
  const moons=planet.moons.map((moon,index)=>{
    const orbit=nearest+(farthest-nearest)*(index+.5)/planet.moons.length;
    const phase=index*2.39996323+F.random(planet.name+'/moon-view')*Math.PI*2;
    const dx=Math.cos(phase)*orbit,dy=Math.sin(phase)*orbit*.69;
    const radius=Math.min(13,Math.max(4,r*(moon.diameterKm/(planet.diameterKm||12742))**.45*.36));
    return {moon,index,orbit,radius,dy,x:x+dx*cos-dy*sin,y:y+dx*sin+dy*cos};
  });
  const canvas=ctx.canvas,hits=new Map(),scale=canvas.width/width;
  if(!photo){
    ctx.strokeStyle='#7d9bb340';
    ctx.lineWidth=.85;
    for(const {orbit} of moons){
      ctx.beginPath();
      ctx.ellipse(x,y,orbit,orbit*.69,plane,0,Math.PI*2);
      ctx.stroke();
    }
  }
  const paintMoon=({moon,index,radius,x,y})=>{
    paintBody(ctx,x,y,radius,moon.type==='Ice moon'?'Ice world':'Rocky',moon.name);
    const key=planet.key?.replace('body-','moon-')+'-'+index;
    hits.set(key,{x:x*scale,y:y*scale,r:Math.max(10,radius)*scale});
  };
  moons.filter(moon=>moon.dy<0).forEach(paintMoon);
  paintBody(ctx,x,y,r,planet.type,planet.name,planet.rings,false,time);
  moons.filter(moon=>moon.dy>=0).forEach(paintMoon);
  if(!bind)return;
  canvas.classList.toggle('orbital-clickable',!photo);
  canvas.onclick=photo?null:event=>{
    const rect=canvas.getBoundingClientRect();
    const px=(event.clientX-rect.left)*canvas.width/rect.width;
    const py=(event.clientY-rect.top)*canvas.height/rect.height;
    const candidates=[...hits].map(([key,hit])=>({key,distance:Math.hypot(px-hit.x,py-hit.y),radius:hit.r}));
    const target=candidates.filter(hit=>hit.distance<=hit.radius).sort((a,b)=>a.distance-b.distance)[0];
    if(target)selectOrbitalObject(star,target.key);
  };
  if(!photo)positionOrbitalDesignations(art,hits);
}

function selectOrbitalObject(star,key) {
  orbitalMenu=null;
  cockpitStarIndex=key.startsWith('companion-')?Number(key.slice('companion-'.length))+1:0;
  if(key!=='overview')FlightAudio.unlock();
  if(key==='companion-0'&&(star.type==='Binary black hole'||star.systemKind==='close_binary'||isAnchorageCorePair(star)))key='primary';
  const returnKey=key==='ring-disk'&&orbitalFocus?.id===star.id&&orbitalFocus.key==='primary'?'primary':null;
  orbitalFocus=key==='overview'?null:{id:star.id,key,returnKey};
  orbitalSignal=null;
  if(['contact','faint'].includes(puzzle?.mode))puzzle=null;
  renderChart();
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
  const art=orbitalFrameCanvas(star,approach??tuning);
  if(!art)return;
  const { ctx, width, height }=art;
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
    const scene=gas?prepareGasSkim(collection):singularity?prepareSingularityPass(collection,star):
      prepareCoronaPass(collection,method==='Core siphoning');
    if(singularity&&!scene.hasJet)scene.lens=prepareHarvestLens(art);
    const latest={};
    const cues={near:'cloud-thunder',distant:'distant-cloud-thunder'};
    const draw=()=>{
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
      const weather=paintGasSkim(art,scene,elapsed,exitProgress,still,descent);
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
  const focused=focus?.id===star.id&&objects
    ? [...objects.stars,...objects.bodies,...objects.rings].find(body=>body.key===focus.key):null;
  if(focused){
    paintFocusedOrbitalObject(art,star,focused);
    return;
  }
  const movingOrbits=surveyed&&star.planets.length>0&&!approach&&!stellarMotionPreference.matches;
  const movesWithOrbit=key=>key?.startsWith('body-')||key?.startsWith('moon-')||key?.startsWith('station-');
  const hits=new Map();
  const mark=(key,x,y,r,transform=ctx.getTransform())=>{
    if(!surveyed||(hits.has(key)&&!(movingOrbits&&movesWithOrbit(key))))return;
    const point=transform.transformPoint({x,y});
    hits.set(key,{x:point.x,y:point.y,r:Math.max(9*ctx.canvas.width/width,r*Math.hypot(transform.a,transform.b))});
  };
  ctx.canvas.classList.toggle('orbital-clickable',surveyed&&!photo);
  ctx.canvas.onclick=surveyed&&!photo?event=>{
    const rect=ctx.canvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)*ctx.canvas.width/rect.width;
    const y=(event.clientY-rect.top)*ctx.canvas.height/rect.height;
    const candidates=[...hits].map(([key,point])=>({key,distance:Math.hypot(x-point.x,y-point.y),radius:point.r}));
    const target=candidates.filter(hit=>hit.distance<=hit.radius).sort((a,b)=>a.distance-b.distance)[0];
    if(target)selectOrbitalObject(star,target.key);
  }:null;
  const camera=surveyed&&!approach?orbitalCameraFor(star.id):{scale:1,x:0,y:0};
  const x=width/2+camera.x*width,y=height*.44+camera.y*height;
  const local = star.id===state.location;
  const classified=classifiedAt(star.id);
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
  const color = F.classes[star.type];
  const solarDiameters=(star.diameterKm??1391410)/1391410;
  const diskRadius=star.diskRadiusAu?156:0;
  const starRadius = diskRadius ? 10 : star.primaryRadiusSolar ? 38 : Math.max(12,Math.min(31,17*solarDiameters**.12));
  const orbitStart = Math.max(38,starRadius+12);
  const orbitStep = 20;
  const planeAngle=systemOrbitalAngle(star);
  const projectedHeight = Math.hypot(Math.sin(planeAngle), .31*Math.cos(planeAngle));
  const outerOrbit = diskRadius || (star.planets.length ? orbitStart+(star.planets.length-1)*orbitStep+10 : 0);
  const companionOffset = Math.max(26,outerOrbit*.46,starRadius+12);
  const companionRise = Math.max(30,outerOrbit*projectedHeight+26);
  const halfWidth = Math.max(outerOrbit,starRadius*1.9,star.companions.length ? companionOffset+12 : 0);
  const halfHeight = Math.max(outerOrbit*projectedHeight,starRadius*1.9,star.companions.length && star.systemKind!=='close_binary' ? companionRise+18 : 0);
  const framing = Math.min(5,width*.44/halfWidth,height*.37/halfHeight);
  const visualSize=size*camera.scale;
  const orbitalScale = framing*visualSize;
  const compactMode=compactMotionType(star.type);
  const companionScale=compactMode?Math.min(framing,1.3)*visualSize:orbitalScale;
  const companionPlaneRadius=5;
  const companionRadius=companionPlaneRadius*companionScale;
  const planetClarity=approach?.phase==='transit'?.62+.38*easeJump(Math.max(0,(approach.progress-.68)/.32)):1;
  // Planets stay dark until the system's own spectrum tuning, including after a remote Spectral Survey.
  const bodyReveal=surveyed?1:tuning?.bodyReveal??0;
  const supermassive=star.type==='Supermassive black hole';
  const compactFraming=(supermassive ? 1 : Math.min(1,framing/2.5))*(star.compactScale ?? 1);
  if (size===1 && compactMode==='disk') {
    const lensRadius=Math.min(width*.43,height*(supermassive?.40:.32))*Math.max(.7,compactFraming)*visualSize;
    bendBlackHoleLight(ctx,x,y,lensRadius,star.type,state.seed+'/'+star.id);
  }
  const diskSpan=compactMotionSpan(star.type,compactMode,compactArtRadius(star.type,width,height),star.id);
  const horizonFraction=star.type==='Binary black hole'?.155:blackHoleActive(star)?.22:.16;
  const horizonRadius=diskSpan*horizonFraction*compactFraming/framing;
  let closeBinaryFit;
  if(star.systemKind==='close_binary'){
    const gap=star.binarySeparationAu*149597870.7;
    const span=gap+(star.diameterKm+star.companions[0].diameterKm)*.75;
    const orbitFit=outerOrbit ? orbitStart*orbitalScale*.58/span : Infinity;
    closeBinaryFit=Math.min(width*.88/span*visualSize,height*.65/(star.diameterKm*1.5)*visualSize,orbitFit);
  }
  const referenceRadius=closeBinaryFit ? Math.max(1.7,star.diameterKm*closeBinaryFit/2)/orbitalScale
    : compactMode==='disk' ? horizonRadius
    : star.systemKind==='double_neutron_star' ? 4.9/framing
    : compactMode ? (compactMode==='polar'?4.9:8.85)*compactFraming/framing : starRadius;
  const referenceDiameter=star.diameterKm??1391410;
  const bodies = star.planets.map((planet, i) => {
    const orbit = diskRadius ? diskRadius*cradleOrbit(planet,star,i) : orbitStart + i * orbitStep;
    const normalRadius=F.giantBody(planet.type)?5:3.4;
    const ratio=(planet.diameterKm??12742)/referenceDiameter;
    // Compress bodies larger than their primary where necessary to leave room for their orbit.
    const displayRatio=ratio<=1?Math.max(.1,ratio):1+Math.log10(ratio);
    const isFragment=planet.type==='Debris field'||planet.type==='Asteroid / Proto-belt';
    const radius=star.type==='Rogue system'||isFragment ? normalRadius
      : Math.min(Math.max(referenceRadius,orbitStart*.65),referenceRadius*displayRatio);
    return {planet,index:i,orbit,radius,phase:planet.phase,rate:2*Math.PI/(260+i*35),px:0,py:0};
  });
  const positionBodies=time=>{
    for(const body of bodies){
      const angle=body.phase+time*body.rate;
      body.px=Math.cos(angle)*body.orbit;
      body.py=Math.sin(angle)*body.orbit*.31;
    }
    bodies.sort((a,b)=>a.py-b.py);
  };
  positionBodies(stellarMotionPreference.matches?0:(performance.now()-stellarMotionEpoch)/1000);
  const comet=surveyed?FrontierComet(F,state.seed,star):null;
  let lastLabelLayout=-Infinity;
  let movingLabels=[];
  const updateOrbitLabels=time=>{
    const ratio=ctx.canvas.width/width;
    if(time-lastLabelLayout>=1){
      lastLabelLayout=time;
      positionOrbitalDesignations(art,hits);
      if(movingOrbits){
        movingLabels=Array.from(ctx.canvas.parentElement.querySelectorAll('.orbital-designation:not([hidden])')).flatMap(label=>{
          const key=label.dataset.orbitalLabel??label.dataset.orbital;
          const hit=hits.get(key);
          return hit&&movesWithOrbit(key)?[{label,key,origin:hit}]:[];
        });
      }
    }
    for(const {label,key,origin} of movingLabels){
      const hit=hits.get(key);
      label.hidden=hit.x<0||hit.x>ctx.canvas.width||hit.y<0||hit.y>ctx.canvas.height;
      label.style.transform='translate('+((hit.x-origin.x)/ratio)+'px,'+((hit.y-origin.y)/ratio)+'px)';
    }
  };
  const hasDyson=objects?.bodies.some(body=>body.key==='oddity-dyson')??false;
  const guideArcs=foreground=>{
    if(diskRadius||photo||!bodies.length)return null;
    const arcs=new Path2D();
    for(const {orbit} of bodies){
      arcs.moveTo(foreground?orbit:-orbit,0);
      arcs.ellipse(0,0,orbit,orbit*.31,0,foreground?0:Math.PI,foreground?Math.PI:Math.PI*2);
    }
    return arcs;
  };
  const farGuides=guideArcs(false),nearGuides=guideArcs(true);
  const paintOrbitalLayer = (foreground,time=0,guidesOnly=false) => {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(planeAngle);
    ctx.scale(orbitalScale,orbitalScale);
    ctx.globalAlpha*=planetClarity;
    // Cache the far half with the sky. The near half passes over the star
    // but underneath the planets on this side of the orbital plane.
    const arcs=foreground?nearGuides:farGuides;
    if(arcs&&(foreground||!movingOrbits||guidesOnly)){
      const width=Math.min(1,1/orbitalScale);
      const guide='#8297c72c';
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
    if(guidesOnly){ctx.restore();return;}
    if(bodyReveal<1)ctx.filter='grayscale('+(1-bodyReveal)+') brightness('+(.115+.885*bodyReveal)+')';
    for (const {planet,index,px,py,radius} of bodies) {
      if ((py>=0)!==foreground) continue;
      paintBody(ctx,px,py,radius,planet.type,planet.name,planet.rings);
      mark('body-'+index,px,py,radius);
      const moons=planet.moons??[];
      moons.forEach((moon,i)=>{
        const angle=planet.phase+i*(Math.PI*2/moons.length);
        const separation=radius+4+Math.floor(i/6)*3;
        const mx=px+Math.cos(angle)*separation,my=py+Math.sin(angle)*separation;
        disc(ctx,mx,my,Math.min(radius*.25,.58,Math.max(.27,radius*.095)),moon.type==='Ice moon'?'#a7c3db8c':'#af9e9180');
        mark('moon-'+index+'-'+i,mx,my,1);
      });
    }
    ctx.restore();
    if(comet&&foreground){
      const orbit=comet.active?Math.max(33,orbitStart*.78):Math.max(60,(outerOrbit||orbitStart)*.94);
      const px=Math.cos(comet.phase)*orbit,py=Math.sin(comet.phase)*orbit*.38;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(planeAngle);
      ctx.scale(orbitalScale,orbitalScale);
      paintComet(ctx,px,py,comet.active?1.95:1.55,comet,star.id,Math.atan2(py,px),0);
      mark('comet',px,py,5);
      ctx.restore();
    }
    if(foreground&&objects){
      let stationNumber=0;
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
          const parent=bodies.find(b=>b.planet.name===object.site.orbit);
          const n=stationNumber++;
          const phase=(n?2.45:.61)+F.random(star.id+'/station-view')*.17;
          const radius=parent?10:Math.max(starRadius*1.55,32);
          const sx=(parent?.px??0)+Math.cos(phase)*radius,sy=(parent?.py??0)+Math.sin(phase)*radius*.56;
          FrontierOddities.station(ctx,sx,sy,StellarPlasma.enabled&&!StellarPlasma.failed?3.2:2.4,object.site.subtype,time);
          mark(object.key,sx,sy,4);
        }else{
          const sx=-Math.max(33,outerOrbit*.61),sy=-Math.max(24,starRadius*.97);
          FrontierOddities.fracture(ctx,sx,sy,8,object.key,0);
          mark(object.key,sx,sy,8);
        }
        ctx.restore();
      }
    }
    if(foreground&&!photo&&!approach&&(movingOrbits||lastLabelLayout===-Infinity))updateOrbitLabels(time??0);
  };
  const contacts=ctx.canvas.parentElement.querySelectorAll('.orbital-contact[data-orbital-contact]');
  const stacked=new Map();
  for(const marker of contacts){
    const signal=star.signals?.find(entry=>entry.id===marker.dataset.orbitalContact);
    const site=signal?.site??'Faint interference';
    const index=stacked.get(site)??0;
    stacked.set(site,index+1);
    const angle=F.random(star.id+'/signal-position/'+site)*2*Math.PI;
    const primary=/^(star|primary|stellar)/i.test(site);
    const px=x+Math.cos(angle)*width*(primary?.10:.23)*camera.scale+index*31;
    const py=y+Math.sin(angle)*height*(primary?.10:.21)*camera.scale;
    const moving=camera.scale!==1||camera.x!==0||camera.y!==0;
    marker.hidden=moving&&(px<10||px>width-10||py<10||py>height-10);
    marker.style.left=(moving?px:Math.max(16,Math.min(width-16,px)))+'px';
    marker.style.top=(moving?py:Math.max(height*.23,Math.min(height-26,py)))+'px';
  }
  const diskOrbits=diskRadius?bodies.map(body=>body.orbit*orbitalScale):[];
  if(diskRadius){
    if(star.disk==='asteroid-belt')paintCircumstellarBelt(ctx,x,y,diskRadius*orbitalScale,planeAngle,star.id);
    else if(!star.jetProtostar)paintProtoplanetaryDisk(ctx,x,y,diskRadius*orbitalScale,planeAngle,diskOrbits,starRadius*orbitalScale);
    mark('disk',x+diskRadius*orbitalScale*.81,y+diskRadius*orbitalScale*.81*Math.tan(planeAngle),12);
  }
  paintOrbitalLayer(false,0,movingOrbits);
  const paintOrbitBackground=time=>{
    if(!movingOrbits)return;
    positionBodies(time??0);
    paintOrbitalLayer(false,time);
  };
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
    if(size<1||stellarMotionPreference.matches)draw(null);
    else animateOrbitalLayer(art,draw);
    return;
  }
  if(star.systemKind==='double_neutron_star'){
    const scale=27*visualSize;
    const beamSpan=Math.min(105,Math.min(width,height)*.21)*visualSize;
    mark('primary',x-scale*.61,y,5);
    mark('companion-0',x+scale*.61,y,5);
    const draw=time=>{
      paintOrbitBackground(time);
      paintNeutronPair(ctx,star,x,y,scale,time,beamSpan);
      paintOrbitalLayer(true,time);
    };
    if(size<1||stellarMotionPreference.matches)draw(0);
    else animateOrbitalLayer(art,draw);
    return;
  }

  const showCoreCompanion=star.id==='0:0:520:0'&&star.companions.length>0;
  if(showCoreCompanion){
    const span=diskSpan*compactFraming*visualSize;
    const phase=F.random(star.id+'/compact-motion')*Math.PI*2;
    const animated=size>=1&&!stellarMotionPreference.matches;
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
  // Jump previews draw immediately. Full views reuse the orbital animation clock.
  const queuePlasma=draw=>{
    if(size===1)plasmaLayers.push(draw);
    else draw(stellarMotionPreference.matches?0:(performance.now()-stellarMotionEpoch)/1000);
  };
  const stellarLayer=movingOrbits?orbitalLayer(ctx):null;
  const paintCompanions=ctx=>star.companions.forEach((companion, index) => {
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
      }else paintCompactMotion(ctx,cx,cy,companion.type,companionId,0,companionRadius*3.5,true,planeAngle);
      return;
    }
    const plasma=StellarPlasma.prepare(companionRadius,companion.type,companionId,sheddingGiant(companion.type,companionId));
    if(plasma){
      const flares=solarFlares(state.seed,{...companion,id:companionId});
      queuePlasma(time=>{
        if(companion.type==='Wolf–Rayet')paintWolfRayetLayers(art.ctx,cx,cy,companionRadius,stellarSurface(companionId,companion.type),time);
        if(flares.length)paintSolarFlares(art.ctx,cx,cy,companionRadius,flares,time,companionColor);
        plasma(art.ctx,cx,cy,time);
      });
      return;
    }
    const surface=companionRadius>=8?stellarSurface(companionId,companion.type):null;
    glow(ctx, cx, cy, 18*companionScale, F.classes[companion.type] + '99');
    paintStellarCorona(ctx,cx,cy,companionRadius,companion.type);
    if(surface){
      paintStellarStreamers(ctx,cx,cy,companionRadius,companionColor,surface);
      companionCoronas.push([cx,cy,companionRadius,companionColor,surface]);
    }
    if(companion.type==='Brown dwarf')paintBody(ctx,cx,cy,companionRadius,companion.type,companionId);
    else disc(ctx,cx,cy,companionRadius,companionColor);
    if(surface)paintStellarSurface(ctx,cx,cy,companionRadius,surface);
    paintStellarDetail(ctx,cx,cy,companionRadius,companion.type,companionId);
    if(sheddingGiant(companion.type,companionId))companionShedders.push([cx,cy,companionRadius,companion.type,companionId]);
  });
  paintCompanions(stellarLayer?.getContext('2d')??ctx);
  const paintBackground=time=>{
    paintOrbitBackground(time);
    if(stellarLayer)ctx.drawImage(stellarLayer,0,0,width,height);
    for(const draw of plasmaLayers)draw(time);
  };
  const paintForeground=time=>{
    for(const shedder of companionShedders)paintSheddingGiant(ctx,...shedder,time);
    for(const corona of companionCoronas)paintStellarBursts(ctx,...corona,time);
    paintOrbitalLayer(true,time);
  };
  if (compactMode) {
    if(star.type==='Binary black hole'){
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(planeAngle);
      const span=diskSpan*compactFraming*visualSize;
      mark('primary',-span*.24,0,span*.155);
      mark('companion-0',span*.24,0,span*.117);
      ctx.restore();
    }else mark('primary',x,y,compactMode==='disk'?horizonRadius*orbitalScale:12*visualSize);
    startCompactMotion({...art,center:{x,y}},star.type,star.id,blackHoleActive(star),size,paintForeground,compactFraming*visualSize/size,showCoreCompanion,hasDyson||movingOrbits||plasmaLayers.length,paintBackground);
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
    if(size<1||stellarMotionPreference.matches)draw(0);
    else animateOrbitalLayer(art,draw);
    return;
  }
  if (star.type !== 'Rogue system') {
    const radius = starRadius*orbitalScale;
    mark('primary',x,y,radius);
    if(star.disk&&!diskRadius)mark('disk',x+radius*1.35,y,radius*.4);
    const shedding=sheddingGiant(star.type,star.id);
    const plasma=StellarPlasma.prepare(radius,star.type,star.id,shedding);
    const surface=!plasma&&radius>=8?stellarSurface(star.id,star.type):null;
    const paintPrimary=ctx=>{
      paintStellarCorona(ctx,x,y,radius,star.type);
      if(surface)paintStellarStreamers(ctx,x,y,radius,color,surface);
      if ((star.disk&&!diskRadius)||star.type==='Brown dwarf') paintBody(ctx,x,y,radius,star.type,star.id,star.disk);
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
    if(plasma){
      const ring=star.disk&&!diskRadius;
      if(ring)paintRings(stellarLayer?.getContext('2d')??ctx,x,y,radius,star.disk,false,star.id,star.type);
      queuePlasma(time=>{
        if(star.type==='Wolf–Rayet')paintWolfRayetLayers(ctx,x,y,radius,stellarSurface(star.id,star.type),time);
        plasma(ctx,x,y,time);
        if(ring)paintRings(ctx,x,y,radius,star.disk,true,star.id,star.type);
      });
    }else paintPrimary(stellarLayer?.getContext('2d')??ctx);
    const paintProtostarForeground=time=>{
      if(!star.jetProtostar)return;
      paintProtostarJets(ctx,x,y,radius,planeAngle,time??0);
      if(diskRadius)paintProtoplanetaryDisk(ctx,x,y,diskRadius*orbitalScale,planeAngle,diskOrbits,radius,true);
    };
    if(size!==1)paintProtostarForeground(0);
    const flares = diskRadius&&!plasma?[]:solarFlares(state.seed,star);
    if ((plasmaLayers.length||movingOrbits||hasDyson||star.jetProtostar||flares.length||(surface&&!diskRadius)||companionCoronas.length||shedding||companionShedders.length) && size===1) {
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
  else paintOrbitalLayer(true);
}

stellarMotionPreference.addEventListener('change', () => {
  if (view !== 'chart') return;
  if(state.interstice&&!flight){paintIntersticeArt();return;}
  const record=F.recordAt(state.seed,selected)||F.originFor(state);
  const surveyed=surveyedAt(record.id);
  systemArt(surveyed ? worldStore.surveyed(state.seed,record) : record,surveyed);
});

const spectrumLabels = { scan: 'Spectrum tuning', faint: 'Faint-signal tuning' };
const puzzleLabels = { triangulate: 'Probe triangulation', echo: 'Echo tracking', reconstruct: 'Signal reconstruction' };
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

function spectrumPanel(star, mode) {
  const attempt=puzzle?.mode===mode?puzzle:null;
  const position=attempt?.position??50;
  const progress=Math.round((attempt?.progress??0)*100);
  return '<div class="scan-console spectrum-drag spectrum-track" data-scan-mode="'+mode+'"><div class="scan-head"><h3>'+
    spectrumLabels[mode]+'</h3><strong id="coherence">'+progress+'% locked</strong></div>'+
    '<canvas class="spectrum-scope" id="spectrum-scope" aria-hidden="true"></canvas>'+
    '<input type="range" id="spectrum-drag" class="spectrum-slider" min="0" max="100" step="0.5" value="'+position+
    '" aria-label="Follow the drifting frequency" aria-valuetext="'+progress+'% locked">'+
    '<div class="spectrum-progress" aria-hidden="true"><i style="width:'+progress+'%"></i></div>'+
    '<p id="puzzle-status" class="scan-status" role="status"></p></div>';
}

// The signal drifts as two blended sine waves; pilots keep the slider on it to build the lock.
function spectrumDrift(star,mode,difficulty) {
  const roll=tag=>F.random(state.seed+'/'+star.id+'/spectrum-drift/'+mode+'/'+tag);
  const speed=.75+difficulty*.14;
  const w1=(.55+roll('w1')*.25)*speed, w2=(1.3+roll('w2')*.5)*speed;
  const p1=roll('p1')*Math.PI*2, p2=roll('p2')*Math.PI*2;
  const a1=20+difficulty*3, a2=7+difficulty*2;
  return t=>{
    const raw=50+a1*Math.sin(t*w1+p1)+a2*Math.sin(t*w2+p2);
    return Math.max(4,Math.min(96,raw));
  };
}

function wireSpectrum(star) {
  const slider=$('spectrum-drag');
  const canvas=$('spectrum-scope');
  if(!slider||!canvas||slider.dataset.wired)return;
  slider.dataset.wired='1';
  const panel=slider.closest('[data-scan-mode]');
  const mode=panel.dataset.scanMode;
  const difficulty=spectrumPassCount(star,mode);
  const scan=F.spectrum(state,star.id,spectrumMode(mode));
  const target=spectrumDrift(star,mode,difficulty);
  // Steady hands and survey arrays widen the window; busy systems fill more slowly.
  const tolerance=scan.width+4;
  const fillSeconds=2.5+difficulty*1.5;
  const drainSeconds=1.4;
  const history=3; // seconds of upcoming signal shown above the "now" line
  const bar=panel.querySelector('.spectrum-progress i');
  const context=canvas.getContext('2d');
  let last=null, frame=0, sound=0;
  const ensure=()=>{
    if(puzzle?.mode!==mode)puzzle={mode};
    puzzle.system=star.id;
    puzzle.position??=Number(slider.value);
    puzzle.progress??=0;
    return puzzle;
  };
  const revealBodies=(attempt,progress)=>{
    if(mode!=='scan'||!slider.isConnected||puzzle!==attempt||view!=='chart'||surveyedAt(star.id))return;
    // Keep the last bit of color for the server-confirmed survey.
    const reveal=Math.min(.96,progress);
    if(Math.abs(reveal-(attempt.bodyReveal??0))<.012)return;
    attempt.bodyReveal=reveal;
    systemArt(star,false);
  };
  const draw=(now,inside)=>{
    const ratio=devicePixelRatio||1;
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)), h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const x=f=>f/100*w, rowY=s=>h-(s/history)*h;
    context.clearRect(0,0,w,h);
    context.strokeStyle='#6f89b326';
    context.lineWidth=ratio;
    for(let f=10;f<100;f+=10){context.beginPath();context.moveTo(x(f),0);context.lineTo(x(f),h);context.stroke();}
    // Tolerance band and trace, from "now" (bottom) to the future (top).
    const steps=48;
    context.beginPath();
    for(let i=0;i<=steps;i++){const s=i/steps*history;const f=target(now+s);context.lineTo(x(f-tolerance),rowY(s));}
    for(let i=steps;i>=0;i--){const s=i/steps*history;const f=target(now+s);context.lineTo(x(f+tolerance),rowY(s));}
    context.closePath();
    context.fillStyle='#5fd6ff1f';
    context.fill();
    context.beginPath();
    for(let i=0;i<=steps;i++){const s=i/steps*history;context.lineTo(x(target(now+s)),rowY(s));}
    context.strokeStyle='#9cefe3';
    context.lineWidth=1.6*ratio;
    context.shadowColor='#5fd6ff';
    context.shadowBlur=6*ratio;
    context.stroke();
    context.shadowBlur=0;
    // Pilot's tuner at the "now" line.
    const px=x(Number(slider.value));
    context.strokeStyle=inside?'#7dffb0':'#ff9a6a';
    context.lineWidth=2*ratio;
    context.beginPath();context.moveTo(px,h);context.lineTo(px,h-h*.35);context.stroke();
    context.fillStyle=context.strokeStyle;
    context.beginPath();context.arc(px,h-2*ratio,3.2*ratio,0,Math.PI*2);context.fill();
  };
  const show=attempt=>{
    const percent=Math.round((attempt?.progress??0)*100);
    $('coherence').textContent=percent+'% locked';
    slider.setAttribute('aria-valuetext',percent+'% locked');
    bar.style.width=percent+'%';
  };
  const lockIn=async attempt=>{
    attempt.locked=true;
    FlightAudio.play('lock');
    revealBodies(attempt,1);
    await change({type:mode,frequency:scan.center});
    if(puzzle===attempt&&slider.isConnected){attempt.locked=false;attempt.progress=0;show(attempt);}
  };
  const tick=stamp=>{
    if(!slider.isConnected)return;
    const now=stamp/1000;
    const dt=last==null?0:Math.min(.1,now-last);
    last=now;
    const offset=Math.abs(Number(slider.value)-target(now));
    const inside=offset<=tolerance;
    const attempt=puzzle?.mode===mode&&puzzle.system===star.id?puzzle:null;
    const active=attempt&&!attempt.locked&&state.location===star.id&&view==='chart'&&!commandBusy;
    if(active){
      const before=attempt.progress;
      attempt.progress=inside?Math.min(1,before+dt/fillSeconds):Math.max(0,before-dt/drainSeconds);
      if(attempt.progress!==before){show(attempt);revealBodies(attempt,attempt.progress);}
      if(inside&&now-sound>.35){sound=now;FlightAudio.play('tune',Math.round(100-offset/tolerance*15));}
      if(attempt.progress>=1){lockIn(attempt);}
    }
    draw(now,inside);
    frame=requestAnimationFrame(tick);
  };
  slider.oninput=()=>{
    FlightAudio.unlock();
    if(state.location!==star.id||view!=='chart')return;
    const attempt=ensure();
    attempt.position=Number(slider.value);
  };
  slider.onpointerdown=()=>{FlightAudio.unlock();ensure();};
  show(puzzle?.mode===mode?puzzle:null);
  frame=requestAnimationFrame(tick);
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

function deepPanel() {
  const scale=Object.keys(remoteTemperatureScale).map(type=>'<span title="'+type+' class">'+type+'</span>').join('');
  return '<div class="scan-console spectral-instrument spectrum-drag"><div class="spectral-heading"><h3>Spectral Survey</h3>'+
    '<output id="spectral-strength" class="spectral-strength">0% coherent</output>'+
    button('×','puzzle-close','','','class="spectral-text-control" aria-label="Close spectral survey"')+'</div>'+
    '<div id="spectral-stage" class="spectral-stage">'+
    '<canvas id="remote-spectrum" class="remote-spectrum" width="640" height="58" aria-hidden="true"></canvas>'+
    '<input type="range" id="spectral-frequency" aria-label="Tune stellar spectrum" min="0" max="100" step="0.5" value="50">'+
    '<div id="spectral-temperature-scale" class="spectral-temperature-scale" aria-label="Stellar classes by temperature, coolest to hottest">'+scale+'</div>'+
    '<div id="spectral-mass-scale" class="spectral-mass-scale" aria-label="Solar masses" hidden>'+
    [0.01,1,100,10000,1000000,1000000000].map((mass,i)=>'<span style="bottom:'+massScalePosition(mass)+'%">'+
      ['0.01','1','100','10k','1M','1B'][i]+' M☉</span>').join('')+'</div></div>'+
    '<progress id="spectral-lock" class="spectral-lock" aria-label="Classification lock" value="0" max="1000"></progress>'+
    '<p id="puzzle-status" class="scan-status" role="status"></p></div>';
}

function wireRemoteSurvey(star) {
  const slider=$('spectral-frequency');
  if(!slider)return;
  const attempt=puzzle;
  const record=F.recordAt(state.seed,star.id);
  const proof=record.type;
  const beep=tuningFeedback(slider);
  const temperature=remoteStellarSignal(record);
  const peak=massScalePosition(record.primaryMass??record.mass);
  const massSignal={peak,wave:remoteSignalWave(peak,tag=>F.random(state.seed+'/'+record.id+'/mass-spectrum/'+tag))};
  const stage=$('spectral-stage');
  const lock=$('spectral-lock');
  let frame=0, holdStart=null, pointer=null;
  const setStage=()=>{
    const mass=attempt.massStage===true;
    stage.classList.toggle('mass-stage',mass);
    $('spectral-temperature-scale').hidden=mass||!temperature.thermal;
    $('spectral-mass-scale').hidden=!mass;
    slider.setAttribute('aria-label',mass?'Tune stellar mass':temperature.thermal?'Tune stellar temperature':'Tune non-thermal signal');
    slider.setAttribute('aria-orientation',mass?'vertical':'horizontal');
    if(mass)slider.style.writingMode='vertical-lr';
    slider.value=attempt.frequency??50;
  };
  const tune=(integrateSignal)=>{
    cancelAnimationFrame(frame);
    frame=0;
    const band=Number(slider.value);
    attempt.frequency=band;
    const signal=attempt.massStage?massSignal:temperature;
    const coherence=Math.round(100*Math.exp(-(((band-signal.peak)/13)**2)));
    const reading=(attempt.massStage?'Mass':temperature.thermal?'Temperature':'Signal')+' · '+coherence+'%';
    $('spectral-strength').value=reading;
    slider.setAttribute('aria-valuetext',reading);
    paintRingSpectrum($('remote-spectrum'),signal.wave,band);
    if(integrateSignal)beep(coherence);
    if(coherence<92||!integrateSignal){
      holdStart=null;
      lock.value=0;
      return;
    }
    const integrate=now=>{
      if(!slider.isConnected||puzzle!==attempt||view!=='chart'||selected!==star.id||commandBusy)return;
      holdStart??=now;
      lock.value=now-holdStart;
      if(lock.value<lock.max)frame=requestAnimationFrame(integrate);
      else {
        holdStart=null;
        if(!attempt.massStage){
          attempt.massStage=true;
          attempt.frequency=50;
          FlightAudio.play('lock');
          beep(0);
          setStage();
          tune(false);
        }else change({type:'deep',target:star.id,proof});
      }
    };
    frame=requestAnimationFrame(integrate);
  };
  const move=event=>{
    const rect=slider.getBoundingClientRect();
    const fraction=attempt.massStage?(rect.bottom-event.clientY)/rect.height:(event.clientX-rect.left)/rect.width;
    slider.value=Math.max(0,Math.min(100,fraction*100));
    tune(true);
  };
  slider.onpointerdown=event=>{
    if(event.button!==0||pointer!==null)return;
    event.preventDefault();
    slider.focus({preventScroll:true});
    pointer=event.pointerId;
    slider.setPointerCapture(pointer);
    move(event);
  };
  slider.onpointermove=event=>{if(event.pointerId===pointer)move(event);};
  slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=event=>{
    if(event.pointerId===pointer)pointer=null;
  };
  slider.oninput=()=>tune(true);
  setStage();
  tune(false);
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
function scoopPanel() {
  const job = state.scoop;
  const time = harvestNow();
  const method = F.fuelCollectionMethod(job.type);
  return '<div class="scoop-panel"><div class="scan-head"><h3>' + fuelSymbol + ' ' + method + ' active</h3>' +
    '<strong data-scoop-clock>' + scoopClock() + '</strong></div><p class="detail-note">' + job.name +
    ' · Filling tank</p><progress data-scoop-progress aria-label="Fuel collection progress" max="' +
    (job.endsAt - job.startedAt) + '" value="' + Math.max(0, time - job.startedAt) + '"></progress><div class="actions">' +
    (scoopCamera?'':'<button type="button" data-scoop-camera="on">Watch collection</button>'+
      stopCollectionButton('Stop fuel collection'))+'</div></div>';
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
  } else if (state.clan?.base?.system === star.id && state.clan.base.planet === planet.name) {
    availability.status = 'Clan base · ' + state.clan.name;
    if (atTarget && !FrontierClan.landed(state, state.clan.base)) availability.action = button('Land at clan base', 'clan-base-land', '', state.scoop ? 'Finish fuel collection.' : '');
  } else if (atTarget && !state.battle) {
    if (state.clan?.leader && !state.clan.base) {
      const reason = FrontierClan.foundQuote(state, state.clan, { leader: true }, { members: state.clan.members });
      availability.clanAction = button('Found clan base', 'clan-base-found', planet.name, reason);
    }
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

function orbitalBodyMeasurements(body,bands) {
  const km=value=>Math.round(value).toLocaleString('en-US')+' km';
  const measure=orbitalStat;
  return orbitalStats([
    body.diameterKm&&measure('↔','Diameter',km(body.diameterKm)),
    body.massEarth!=null&&measure('◈','Mass',Number(body.massEarth.toPrecision(3)).toLocaleString('en-US')+' M⊕'),
    body.orbitKm&&measure('⟳','Orbital radius',km(body.orbitKm)),
    body.orbitAu&&measure('⟳','Orbital radius',body.orbitAu+' AU'),
    ...bands.map(band=>measure('⊚',band.material+' ring',body.diameterKm?
      km(body.diameterKm*(band.radius+band.width/2))+' across':'Diameter unknown')),
  ]);
}

function saveItinerary(next){
  itinerary=next;
  if(!itineraryStorageKey)return;
  try{
    if(itinerary)localStorage.setItem(itineraryStorageKey,JSON.stringify(itinerary));
    else localStorage.removeItem(itineraryStorageKey);
  }catch{}
}
// The first jump of the active plan, shown under the region in the cockpit label.
// renderItinerary runs before the cockpit is drawn, so itinerarySteps holds the current plan.
function nextSystemMarkup(){
  if(!itinerary)return '';
  const next=itinerarySteps?.find(step=>step.kind==='jump');
  const label=next
    ? '<button type="button" data-action="select" data-value="'+next.id+'" title="Select '+portEscape(next.name)+'">NEXT: <b>'+portEscape(next.name)+'</b></button>'
    : '<span class="cockpit-next-note">'+(!itinerarySteps?'PLAN: NO KNOWN ROUTE':itinerarySteps.length
      ?'NEXT: '+(itinerarySteps[0].kind==='scoop'?'COLLECT FUEL':'REFUEL'):'PLAN: ARRIVED')+'</span>';
  return '<span class="cockpit-next-system">'+label+
    '<button type="button" class="cockpit-next-clear" data-action="clear-path" data-value="" aria-label="Clear planned path" title="Clear planned path">×</button></span>';
}
function renderItinerary(star){
  const panel=$('itinerary');
  $('nav-chart-plans').innerHTML=button('Plan to','plan-mode','target','','class="nav-plan-target" aria-label="Plan to selected system"')+
    '<span class="nav-plan-right">'+button('Plan home','plan-mode','home',state.home?'':'Found a homebase first.','class="nav-plan-home"')+
    '<button type="button" class="nav-chart-galaxy" data-view="atlas" aria-label="Open the galaxy map" title="Galaxy map">MAP</button></span>';
  const controls=itinerary?'<div class="actions">'+button('Clear path','clear-path','')+'</div>':'';
  itinerarySteps=null;
  if(!itinerary){panel.innerHTML='';return;}
  const isHome=itinerary.mode==='home';
  const destination=isHome?(state.home?.system&&F.recordAt(state.seed,state.home.system)):F.recordAt(state.seed,itinerary.target);
  const home=isHome?F.planner.homePlan(state):null;
  const steps=itinerarySteps=destination?(isHome?home?.steps:F.planner.plan(state,destination.id)):null;
  let list=!steps?'<p class="detail-note">No known path with this range and fuel. Survey possible fuel stops or change your fit.</p>':
    steps.length?'<ol>'+steps.map(step=>'<li>'+(
      step.kind==='jump'?'Jump to <b>'+step.name+'</b> · '+step.ly.toFixed(1)+' ly · '+step.fuel+' fuel · '+step.left+' left'+
        (step.depot?' · Refuel available':step.scoop?' · Fuel source known':''):
      step.kind==='scoop'?(step.scan?'Survey, then ':'')+'collect fuel at <b>'+step.name+'</b> · '+step.source:
        'Refuel at <b>'+step.name+'</b>'+(step.dock?' · Land at homebase':''))+'</li>').join('')+'</ol>':
        '<p class="detail-note">Already at '+(home?home.arrival:systemName(destination))+'.</p>';
  if(steps&&home?.instructions)list+='<p class="detail-note">'+home.instructions+'</p>';
  panel.innerHTML=controls+'<p class="route-destination">Path to '+systemName(destination)+'</p>'+list;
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
  const remote=signal.life==='Territorial';
  if(remote&&state.cargo.materials[1]<1)return 'A remote probe requires 1 crystal aboard.';
  return signal.kind==='rescue'?'':logistics.cargoError(state,remote?[0,-1,signal.reward[2]]:signal.reward);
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
function paintIntersticeArt(){
  const target=$('interstice-art');
  if(!target||!state.interstice||flight)return;
  stellarCanvasObserver?.disconnect();
  cancelAnimationFrame(stellarFrame);
  const art=canvas(target);
  if(!art)return;
  const {ctx,width,height}=art;
  backdrop(ctx,width,height,480,'in-between',.34);
  const draw=time=>paintLightEater(ctx,width*.5,height*.45,Math.min(width,height)*.23,time);
  if(stellarMotionPreference.matches)draw(0);
  else animateOrbitalLayer(art,draw);
}

function syncIntersticeMap(){
  const scene=document.querySelector('.interstice-scene');
  if(!scene)return;
  const wide=cockpitMapMedia.matches;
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
  $('interstice-destination').textContent=destination?systemName(destination):'Select a system on the nav chart';
  $('interstice-vector').textContent=quote?(quote.error||(destination.id===original?'0 fuel · prepaid jump':quote.ly.toFixed(1)+' ly · '+quote.fuel+' fuel')):'';
  exit.hidden=!destination;
  exit.disabled=!destination||Boolean(quote?.error)||exit.hasAttribute('data-leaving');
}

function renderInterstice(){
  if(document.querySelector('.interstice-scene[open]'))return;
  restoreChartPanel();
  $('chart').classList.remove('cockpit-map-layout','cockpit-map-stowed');
  clearTimeout(cockpitNavTimer);
  cockpitNavOpen=cockpitNavPinned=false;
  orbitalFocus=null;
  orbitalPhoto=null;
  selected=null;
  mapCenter=state.interstice;
  $('inspect').innerHTML='<dialog class="interstice-scene cockpit-map-layout" aria-label="In-Between"><canvas id="interstice-art" role="img" aria-label="The Light-Eater"></canvas>'+
    cockpitConsole('In-Between','<h3>The Light-Eater</h3><small>Inverted Void Star</small><p class="interstice-readout-label">Exit vector</p>'+
      '<strong id="interstice-destination"></strong><small id="interstice-vector"></small>',{fitted:cockpitMapMedia.matches,nav:true,
        jump:'<button type="button" class="cockpit-jump" id="interstice-jump" hidden>Jump</button>'})+
    '<details class="interstice-mobile-chart"><summary>Nav chart</summary><div class="interstice-map-slot"></div></details>'+
    '<div class="interstice-exit">'+
      '<p role="status" hidden></p></div></dialog>';
  const scene=document.querySelector('.interstice-scene');
  const exit=$('interstice-jump');
  const status=scene.querySelector('.interstice-exit p');
  scene.showModal();
  scene.oncancel=event=>event.preventDefault();
  scene.querySelector('.interstice-mobile-chart').ontoggle=()=>renderMap();

  syncIntersticeMap();
  updateIntersticeDestination();
  exit.onclick=async event=>{
    event.stopPropagation();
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
function unresolvedSignals(star){
  const investigated=new Set(state.investigated??[]);
  return star.signals.filter(signal=>!investigated.has(signal.id));
}

function visibleOrbitalSignals(star,pending=unresolvedSignals(star)){
  return state.faintScans?.includes(star.id)?pending:pending.filter(signal=>!F.faintSignal(signal));
}

function renderChart() {
  if(state.interstice&&!flight){renderInterstice();return;}
  const here=F.originFor(state);
  const record=F.recordAt(state.seed,selected)||here;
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
  orbitalDebugControls.querySelector('#debug-coordinate-jump').hidden=!debug||!F.isMorrow(state.galaxy,state.sector);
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
  const surveyPending=
    '<h3>Survey pending</h3><p class="detail-note">' + (atTarget ? 'Tune the spectrum to reveal planets, companions, and contacts.' :
      'A local survey reveals planets, companions, and contacts.') + '</p>';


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
  const showContacts = surveyed&&atTarget&&!flight;
  const pendingSignals=showContacts?unresolvedSignals(star):[];
  const revealed=visibleOrbitalSignals(star,pendingSignals);
  const hasFaint=pendingSignals.length>revealed.length;
  if(orbitalSignal&&!revealed.some(signal=>signal.id===orbitalSignal.id))orbitalSignal=null;
  const surveyConsole=!state.battle&&!flight&&atTarget&&!surveyed?spectrumPanel(star,'scan'):'';
  const remoteSurvey=!atTarget&&!surveyed&&!identified&&!state.battle
    ? puzzle?.mode==='deep'?deepPanel():button('Spectral Survey','puzzle-open','deep',F.deepQuote(state,star.id),'class="spectral-text-control spectral-entry"')
    : '';
  const activeSignalIndex=revealed.findIndex(signal=>signal.id===orbitalSignal?.id);
  const marker=(id,label,icon,style)=>'<button type="button" class="'+style+
    '" data-orbital-contact="'+id+'" title="'+portEscape(label)+'" aria-label="'+portEscape(label)+'"><span aria-hidden="true">'+icon+'</span></button>';
  const faintMarker=hasFaint&&atTarget&&!state.battle
    ? marker('faint','Faint interference','◈','orbital-contact orbital-contact-amber'):'';
  const planetNames=new Set(planets.map(({planet})=>planet.name));
  const planetContacts=new Map();
  let markers='';
  for(const signal of revealed){
    const attached=planetNames.has(signal.site);
    const icon=orbitalSignalIcon(signal);
    const control=marker(signal.id,signal.name+' · '+signal.site,icon,attached?'orbital-label-contact':'orbital-contact');
    if(attached)planetContacts.set(signal.site,(planetContacts.get(signal.site)??'')+control);
    else markers+=control;
  }
  const signalCard=activeSignalIndex<0?'':(()=>{
      const index=activeSignalIndex;
      const signal=revealed[index];
      const remote = signal.life === 'Territorial';
      const offer = atTarget && !state.battle ? state.rescueOffers?.[signal.id] : null;
      const active = !offer && puzzle?.mode === 'contact' && puzzle.id === signal.id;
      const scene = F.signalBackdrop(state.seed, star, signal);
      const location=scene.setting==='surface'?scene.body.type+' surface':
        'Space near '+scene.body.name+(scene.cloud?' · '+scene.cloud.name:'');
      const setting=signal.life==='Microbial'
        ? (F.giantBody(scene.body.type)?'Atmospheric sample':'Microscopic sample')+' · '+scene.body.name
        : location;
      return '<article class="contact-card"><figure><canvas id="signal-art-' + index + '" role="img" aria-label="' + signal.name + ' · ' +
        setting + '"></canvas><figcaption>' + setting + '</figcaption></figure><div class="signal-row"><div><strong>' +
        signal.name + '</strong><p>' + signal.site + ' · ' + puzzleLabels[F.signalMode(signal)] +
        (remote ? ' · Aggressive · Probe costs 1 crystal' : '') + '</p><p>' + materials(signal.reward) + '</p></div>' +
        (!state.battle && !active && !offer ? button(signal.action, 'signal-open', signal.id,
          signalActionError(signal)) : '') + '</div>' +
        (offer ? rescueDecision(offer) : active ? contactPanel(signal) : '') + '</article>';
  })();
  const faintConsole=faintMarker&&puzzle?.mode==='faint'?spectrumPanel(star,'faint'):'';
  const signalLayer=markers+faintMarker+(signalCard
    ? '<div class="orbital-signal-card"><button type="button" data-orbital-dismiss aria-label="Close contact" title="Close contact">×</button>'+signalCard+'</div>'
    : faintConsole?'<div class="orbital-tuning orbital-faint-tuning">'+faintConsole+'</div>':'');
  let combat = '';
  if (surveyed && star.encounter) {
    const cleared = (state.victories || []).includes(star.id);
    if (cleared) combat = '<div class="combat"><strong>Patrol cleared</strong></div>';
    else {
      const enemy = F.opponents[star.encounter];
      const battle = atTarget && state.battle;
      const tracked = (state.patrolsTracked || []).includes(star.id);
      const hullMax=F.modules.stats(state).hull;
      const hint=(star.encounter==='Alien'?'Bioship · its plating regrows, so keep hitting one side.':
        'Shielded raider · drop its shield, then work on its weakest plating.')+' W/S thrust, A/D turn, Q/E strafe, aim with the mouse.';
      combat = '<div class="combat"><h3>' + star.encounter + ' patrol</h3><p class="detail-note">Weak to ' + enemy.weak +
        ' · resists ' + enemy.resist + '</p>' + (battle ?
          '<div class="battle-meter"><label>Hull <strong>' + battle.hull + '/'+hullMax+'</strong><progress max="'+hullMax+'" value="' + battle.hull +
          '"></progress></label></div><p class="detail-note">'+hint+'</p><div class="actions">' +
          button('Launch into combat', 'combat-open', star.id, '', 'class="primary"') + button('Disengage', 'retreat', '') + '</div>' :
          atTarget && !state.battle ? tracked ? '<div class="actions">' +
            button('Engage patrol', 'engage', '', state.scoop ? 'Fuel collection in progress.' : state.weapon===null?'Install a weapon first.':'') + '</div>' :
            puzzle?.mode === 'patrol' ? contactPanel(F.patrolSignal(star), true) :
              '<div class="actions">' + button('Track patrol', 'puzzle-open', 'patrol') + '</div>' : '') + '</div>';
    }
  }

  const bookmark=button(bookmarkIcon(!bookmarked,bookmarked),bookmarked?'open-bookmarks':'bookmark-add',star.id,'',
    'class="bookmark-control" aria-label="'+(bookmarked?'Manage bookmarks':'Add bookmark')+'" title="'+
    (bookmarked?'Manage bookmarks':'Add bookmark')+'"');
  restoreChartPanel();
  $('inspect').innerHTML = '<div class="system-inspection">'+
    orbitalPanel(star,surveyed,quote,bookmark,surveyConsole,signalLayer,remoteSurvey,
      new Map(planetActions.map(({planet,action})=>[planet.name,action])),planetContacts,revealed,hasFaint&&!state.battle) +
    '<section class="system-operations" aria-label="System operations">' +
    homeSystemNameButton(star.id) +
    (dropping && atTarget && !state.battle ? '<div class="actions">' + button('Drop off survivors · full bounty', 'passenger-drop', 'full') + '</div>' : '') +
    (quickArrivals.length && atTarget && !state.battle ? '<div class="actions">' + button('Drop off survivors · quick bounty', 'passenger-drop', 'quick') + '</div>' : '') +
    (surveyed||surveyConsole ? '' : surveyPending) + (state.battle ? (atTarget ? '' : '<p class="detail-note">Engagement in progress at ' + here.name +
      '.</p><div class="actions">' + button('Return to engagement', 'select', here.id) + '</div>') :
      (action ? '<div class="actions">' + action + '</div>' : '')+(note?'<p class="detail-note">'+note+'</p>':'')) +
    (atTarget && state.scoop ? scoopPanel() : '') +
    (planetActions.length ? '<section class="planet-actions"><h3>Planet operations</h3>' + planetActions.map(({ planet, action }) =>
      '<div><strong>' + planet.name + '</strong>' + action + '</div>').join('') + '</section>' : '') + combat + '</section></div>';
  const inspection=$('inspect').querySelector('.system-inspection');
  if(!orbitalPhoto)inspection.firstElementChild.after(orbitalDebugControls);
  else inspection.append(orbitalDebugControls);
  orbitalDebugControls.hidden=Boolean(orbitalPhoto||flight);
  syncCockpitMap();
  renderMap();
  $('inspect').onclick=event=>{
    const camera=event.target.closest('[data-scoop-camera]');
    if(camera&&(scoopScene(star.id)||state.scoop?.location===star.id)){
      scoopCamera=camera.dataset.scoopCamera==='on';
      renderChart();
      document.querySelector('[data-scoop-camera]')?.focus({preventScroll:true});
      return;
    }
    const menuToggle=event.target.closest('[data-orbital-menu-toggle]');
    const menuClose=event.target.closest('[data-orbital-menu-close]');
    if(menuToggle||menuClose){
      const kind=menuToggle?.dataset.orbitalMenuToggle??menuClose.dataset.orbitalMenuClose;
      const open=Boolean(menuToggle)&&$('orbital-menu-'+kind)?.hidden;
      orbitalMenu=open?{system:star.id,kind}:null;
      for(const name of ['orbit','ports'])$('orbital-menu-'+name).hidden=!(open&&kind===name);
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
      orbitalPhoto={id:star.id,focus:orbitalFocus};
      renderChart();
      return;
    }
    const marker=event.target.closest('[data-orbital-contact]');
    if(marker||event.target.closest('[data-orbital-dismiss]')){
      if(marker){orbitalMenu=null;orbitalFocus=null;}
      const id=marker?.dataset.orbitalContact;
      orbitalSignal=id&&id!=='faint'?{system:star.id,id}:null;
      puzzle=id==='faint'?{mode:'faint'}:null;
      renderChart();
      const next=id==='faint'?$('spectrum-drag'):document.querySelector('.orbital-signal-card button');
      if(id==='faint'&&matchMedia('(max-width:680px)').matches)next?.scrollIntoView({block:'center'});
      (next||document.querySelector('[data-orbital-contact]'))?.focus({preventScroll:true});
      return;
    }
    const control=event.target.closest('button[data-orbital]');
    if(!control)return;
    selectOrbitalObject({...star,previousOrbitalKey:orbitalFocus?.key},control.dataset.orbital);
  };
  paintPlanetList(star);
  showDiscoveryCredit(star.id);
  wireSpectrum(star);
  wireRemoteSurvey(star);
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
    : objects?.stars.find(object=>object.key===orbitalFocus?.key);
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
  if(slot==='largeWeapon'&&!M.largeWeaponSlots(state,fit).length){slot='weapon';fitPoint=0;}
  const activeName=shipDisplayName();
  const debug=F.debugMode(state);
  const availability=debug?'':logistics.fittingError(state);
  const canMove=!availability&&!state.scoop&&!state.battle;
  const deckMode=shipDeckMode();
  const selectedModule=fit.grid.find(item=>M.covered(item).includes(fitCell));
  const targetCell=debug?fitCell:selectedModule?.at??fitCell;
  const cell=(i,deck=false,bay=null)=>{
    const item=fit.grid.find(item=>M.covered(item).includes(i));
    if(item&&item.at!==i)return '';
    const width=item?M.covered(item).length:1;
    const movable=moving!==null&&!M.quote(state,{type:'module-move',target:moving+'/'+i}).error;
    const label=item?M.specs[item.kind][item.tier].name:bay?'Empty '+equipmentLabels[bay.kind]+' socket '+(i-bay.start+1):'Empty cargo cell '+(i+1);
    const content=item?fittingModuleArt(item.kind,item.tier)+(deck?
      '<small class="fit-tier">T'+(item.tier+1)+'</small>':'<b>'+label+'</b><small>'+M.categories[item.kind]+'</small>'):'<span>+</span>';
    return button(content,
      'fit-select',i,'','class="fit-cell '+(item?'fitted '+item.kind:'empty')+'" aria-label="'+
      label+'" aria-pressed="'+(targetCell>=i&&targetCell<i+width)+
      '" data-span="'+width+'" data-fit-kind="'+(bay?.kind??'cargo')+'" style="grid-column:'+(i%4+1)+' / span '+width+
      ';grid-row:'+(!bay&&deck?Math.floor(i/4)+1:1)+'" title="'+label+'"'+
      (item&&canMove?' draggable="true" data-module-origin="'+item.at+'"':'')+(movable?' data-move-target':''));
  };
  const bays=M.equipmentBays(state);
  const equipment=bays.map(bay=>'<div class="ship-equipment-bay" data-bay="'+bay.kind+'" data-width="'+bay.width+'"><span title="'+equipmentLabels[bay.kind]+'">'+(bay.kind==='countermeasure'?'Counter':equipmentLabels[bay.kind])+
    '</span><div class="ship-equipment-cells" role="group" aria-label="'+equipmentLabels[bay.kind]+' bay" style="--bay-width:'+bay.width+'">'+
    Array.from({length:bay.width},(_,index)=>cell(bay.start+index,true,bay)).join('')+'</div></div>').join('');
  const grid=Array.from({length:Math.ceil(stats.cells/4)},(_,row)=>'<div class="fit-segment"><div class="fit-segment-head"><b>Row '+(row+1)+'</b></div><div class="fit-grid">'+Array.from({length:4},(_,k)=>row*4+k<stats.cells?cell(row*4+k):'').join('')+'</div></div>').join('');
  const legacyFit=fit.grid.filter(item=>item.at<M.cells
    ? M.covered(item).some(index=>index>=stats.cells)
    : !bays.some(bay=>bay.kind===item.kind&&M.covered(item).every(index=>index>=bay.start&&index<bay.start+bay.width))).map(item=>cell(item.at)).join('');
  const hullArt=fittingHullArt(state);
  const largeMounts=M.largeWeaponSlots(state,fit);
  const weaponSelected=slot==='weapon'||slot==='largeWeapon';
  const selectedPoint=slot==='largeWeapon'?'large/'+fitPoint:String(fitPoint);
  const hardpoints=(deck=false,kind='weapon')=>(kind==='weapon'?fit.weapons:largeMounts).map((tier,point)=>{
    const large=kind==='largeWeapon';
    const target=large?'large/'+point:String(point);
    const label=tier===null?'Empty':M.specs[kind][tier].name;
    const art=tier===null?'<span>+</span>':fittingModuleArt(kind,tier);
    const boxName=large?(M.miningHardpoint(state)?'Mining mount':'Large '+(point+1)):'Weapon '+(point+1);
    const location=large?'Forward mount '+(point+1):shipBayMount(point);
    const details='<small>'+boxName+' · '+location+'</small><b>'+label+'</b>';
    const anchor=hullArt&&(large?[hullArt.underslung[point][0],.12]:[hullArt.shoulders[point][0],hullArt.shoulders[point][1]+(hullArt.id==='bulk-hauler'?.045:.018)]);
    const position=deck&&anchor?' style="'+shipMountPosition(anchor)+'"':'';
    return button(deck?'<span class="ship-mount-label">'+boxName+'</span>'+art+(tier===null?'':'<span class="ship-mounted-name">'+label+'</span>'):art+details,'fit-point',target,'','class="hardpoint'+(large?' large-hardpoint':'')+'"'+position+' aria-pressed="'+
      (slot===kind&&fitPoint===point)+'" title="'+boxName+' · '+location+' · '+label+'" aria-label="'+boxName+' · '+location+' · '+label+'"');
  }).join('');
  const mounted=(slot==='largeWeapon'?largeMounts:fit.weapons)[fitPoint]??null;
  const offers=M.specs[slot].map((item,tier)=>{
    if(slot==='largeWeapon'&&M.miningHardpoint(state)&&!item.miningYield&&!item.miningHardware)return '';
    const target=weaponSelected?selectedPoint:slot+'/'+targetCell;
    const type=weaponSelected?'module-mount':'module-install';
    const quote=M.quote(state,{type,target,tier});
    const stored=state.home?.moduleStock?.[slot+'/'+tier]||0;
    const fields=weaponSelected?[item.type,item.draw+' power',...(item.mass?[item.mass+' t','Fixed forward']:[]),...(item.ammo?[item.ammo+' ammo slot'+(item.ammo===1?'':'s')]:[])]:
      slot==='power'?[item.output+' power',item.capacity+' fuel as sole cell']:
      slot==='drive'?[item.range+' ly base range',item.draw+' power',item.size+'×1']:
      slot==='cargo'?[item.size+'×1',item.mass+' t','+'+item.itemSlots+' item slots','+'+Math.round(item.materialBonus*100)+'% base material capacity',...(debug?[]:['1 ship component'])] :
      slot==='passenger'?[item.size+'×1',item.mass+' t',item.draw+' power','+'+item.seats+' seats']:
      slot==='shield'?[item.size+'×1',item.arc?'120° forward arc':'360° full coverage',item.draw+' power',item.shield+' shield',item.recharge+' recharge']:
      slot==='survey'?['1×1',item.draw+' power',...(item.surveyLevel===0?['Mining survey']:['+'+(tier+1)*6+' ly Spectral Survey','Less nebula interference'])]:
      slot==='countermeasure'?['1×1',item.draw+' power','−'+Math.round(item.reduction*100)+'% '+item.counters.toLowerCase()+' damage']:
      [item.footprint.join('×'),item.draw+' power',...Object.entries(item.harvestRates).map(([kind,rate])=>F.harvestProfiles[kind].name+' '+(F.harvestProfiles[kind].fuelPerMinute*rate)+' fuel/min baseline')];
    return '<div class="module">'+fittingModuleArt(slot,tier)+'<div class="module-description"><h3>'+item.name+'</h3><p>'+fields.join(' · ')+'</p>'+
      (item.description?'<p>'+item.description+'</p>':weaponSelected?'<p>'+item.strengths+' '+item.weaknesses+'</p>':'')+
      (debug?'':stored?'<p>'+stored+' in home storage</p>':item.cost.some(Boolean)?'<p>'+materials(item.cost)+'</p>':'')+reasonText(quote.error)+'</div>'+
      button(weaponSelected?'Mount':'Install',type,target,quote.error,'data-tier="'+tier+'"')+'</div>';
  }).join('');
  const moveTarget=moving===null?'':moving+'/'+targetCell;
  const moveIssue=moving===null?'':M.quote(state,{type:'module-move',target:moveTarget}).error;
  const controls=weaponSelected&&mounted!==null?'<div class="actions">'+
    button('Unmount','module-unmount',selectedPoint,M.quote(state,{type:'module-unmount',target:selectedPoint}).error)+'</div>':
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
  const rearmCost=logistics.rearmCost(state);
  const docked=logistics.docked(state);
  const padActions=(repairCost>0?button('Repair hull · '+repairCost+' alloy','base-repair','',
      logistics.dockError(state)||(state.resources[0]<repairCost?'Not enough homebase alloy.':'')):'')+
    (docked?button('Refuel','refuel','',state.fuel===F.capacity(state)?'Tank full.':''):'')+
    (rearmCost>0?button('Restock ammo · '+rearmCost+' alloy','base-rearm','',
      logistics.dockError(state)||(state.resources[0]<rearmCost?'Not enough homebase alloy.':'')):'')+
    '';
  const deckGrid=deckMode==='interior'?Array.from({length:stats.cells},(_,index)=>cell(index,true)).join(''):'';
  const viewMarkup=shipDeck(deckGrid,Math.ceil(stats.cells/4),hardpoints(true)+hardpoints(true,'largeWeapon'),fit,equipment);
  const selectedBay=M.equipmentBays(state).find(bay=>fitCell>=bay.start&&fitCell<bay.start+bay.width);
  const markedCell=selectedBay?equipmentLabels[selectedBay.kind]+' bay':'Cargo cell '+(targetCell+1);
  const fittingTarget=weaponSelected?(slot==='largeWeapon'?'Forward mount ':'Selected hardpoint ')+(fitPoint+1):
    moving!==null?'Select an open cell to move the module.':
    selectedModule?M.specs[selectedModule.kind][selectedModule.tier].name+' · '+markedCell:markedCell;
  const partSelected=shipBay.part;
  $('ship').innerHTML='<div class="fitting ship-bay"><div class="panel ship-stage">'+shipBayHead(portEscape(activeName),stats)+
    (debug?'<div class="slot-picker debug-hull-picker" role="group" aria-label="Debug ship selection">'+logistics.hulls.map((frame,index)=>
      button(frame.name,'debug-ship-select',index,index===state.hull?'Already flying this hull.':'','aria-pressed="'+(index===state.hull)+'"')).join('')+'</div>':'')+shipDeckSwitch()+viewMarkup+
    shipBayStats(stats)+(padActions?'<div class="actions">'+padActions+'</div>':'')+
    (state.scoop?'<canvas id="ship-art" role="img" aria-label="'+activeName+' collecting fuel at '+state.scoop.name+'"></canvas>'+scoopPanel():'')+
    cargo+'<h3>People aboard · '+F.peopleAboard(state)+'/'+stats.people+
    '</h3><p class="subtle">1 pilot</p>'+state.passengerGroups.map(group=>'<p class="detail-note">'+group.people+
      (group.people===1?' survivor':' survivors')+' · Drop off at '+group.name+' · '+group.ly.toFixed(1)+' ly from pickup</p>').join('')+
    '</div><div class="panel fits"><h2>Ship fitting</h2><p class="subtle">'+
    (debug?'Debug fitting enabled.':docked?'Landed at homebase. Fittings can be changed.':'Land at homebase to change fittings.')+'</p><div class="power-readout"><strong>'+
    stats.draw+'/'+stats.supply+' power</strong><span>'+fit.grid.flatMap(M.covered).filter(index=>index<stats.cells).length+'/'+stats.cells+' cargo cells'+
    (stats.shield?' · '+stats.shield+' shields':'')+'</span></div><p class="subtle">'+stats.capabilities.join(' · ')+'</p>'+
    (deckMode==='interior'?'':'<h3>Equipment bays</h3><div class="ship-equipment-panel">'+equipment+'</div><h3>Cargo space</h3><div class="fit-rows">'+grid+'</div>')+
    (legacyFit?'<h3>Legacy fittings</h3><p class="subtle">Move these modules into available cargo or equipment cells, or remove them.</p><div class="fit-grid legacy-fitting-list">'+legacyFit+'</div>':'')+
    (deckMode==='interior'?'':hullArmorControls())+
    '<h3>Weapons</h3><div class="hardpoint-row">'+hardpoints()+'</div>'+
    (largeMounts.length?'<h3>'+(M.miningHardpoint(state)?'Large mining mount':'Large weapons')+'</h3><div class="hardpoint-row">'+hardpoints(false,'largeWeapon')+'</div>':'')+
    '<div class="slot-picker fit-categories">'+Object.entries(M.categories).filter(([id])=>id!=='largeWeapon'||largeMounts.length).map(([id,name])=>
      button(id==='largeWeapon'&&M.miningHardpoint(state)?'Large mining':name,'slot',id,'','aria-pressed="'+(!partSelected&&id===slot)+'"')).join('')+'</div>'+
    (partSelected?deckRefitPanel():'<p class="subtle">'+fittingTarget+'</p>'+controls+offers)+'</div></div>';
  wireShipDeck();
  if(state.scoop)shipArt();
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
  const galaxy=F.primaryGalaxy;
  const texture=document.createElement('canvas');
  texture.width=1600;
  texture.height=Math.round(texture.width*galaxy.height/galaxy.width);
  const ctx=texture.getContext('2d'),cx=texture.width/2,cy=texture.height/2;
  glow(ctx,cx,cy,cy*.57,'#ae805e74');
  glow(ctx,cx,cy,cy*.20,'#ffe0add0');
  ctx.globalCompositeOperation='screen';
  for(let i=0;i<3800;i++){
    const random=tag=>F.random('morrow-arm/'+i+'/'+tag);
    const radius=.035+Math.sqrt(random('radius'))*.955;
    const spread=(random('spread')-.5)*(.31+.28*radius);
    const angle=(i%galaxy.armCount)*2*Math.PI/galaxy.armCount+radius*galaxy.armTwist+spread;
    const x=cx*(1+radius*Math.cos(angle)),y=cy*(1+radius*Math.sin(angle));
    const bright=(1-radius)**.55;
    const alpha=Math.round((12+random('alpha')*43)*bright).toString(16).padStart(2,'0');
    glow(ctx,x,y,5+random('width')*23,(i%3===0?'#9ca8d7':'#d5a382')+alpha);
  }
  ctx.globalCompositeOperation='source-over';
  const colors=['#d7c1aa','#f9dec3','#9ebddd','#b9a8d1'];
  for(let i=0;i<31000;i++){
    const random=tag=>F.random('morrow-star-density/'+i+'/'+tag);
    const radius=Math.sqrt(random('radius')),angle=random('angle')*2*Math.PI;
    const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius;
    const {population}=F.galacticStructure({x:x*galaxy.width/2,y:y*galaxy.height/2});
    if(random('density')>=population)continue;
    ctx.fillStyle=colors[i%colors.length];
    ctx.globalAlpha=.21+random('light')*.65;
    const size=.6+2.1*random('size')**9;
    ctx.fillRect(cx*(1+x),cy*(1+y),size,size);
  }
  ctx.globalAlpha=1;
  atlasTexture=texture;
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
  fog.fillStyle='#06091065';
  fog.fillRect(0,0,width,height);
  fog.globalCompositeOperation='destination-out';
  const radius=Math.max(2.4,F.revealRange*scale);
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
    atlasLabel(ctx,zone.name,Math.min(width-108,x+Math.min(rx+6,30)+5),y+(zone.id==='pirate'?-7:4),zone.color);
  }
}

function atlasLabel(ctx,text,x,y,color,align='left'){
  ctx.font='650 11px system-ui';
  ctx.textAlign=align;
  ctx.lineWidth=3;
  ctx.strokeStyle='#090d17';
  ctx.strokeText(text,x,y);
  ctx.fillStyle=color;
  ctx.fillText(text,x,y);
}

const riftTrace=[[-.42,-.19],[-.31,-.27],[-.24,-.29],[-.14,-.38],[-.09,-.39],[.01,-.48],[.055,-.49],[.15,-.60]];
let atlasRiftTexture;

function riftTexture(){
  if(atlasRiftTexture)return atlasRiftTexture;
  const texture=document.createElement('canvas');
  texture.width=1600;
  texture.height=1333;
  const ctx=texture.getContext('2d');
  const traces=[
    riftTrace,
    [[-.31,-.27],[-.37,-.31],[-.40,-.36],[-.45,-.38]],
    [[-.24,-.29],[-.19,-.25],[-.16,-.21],[-.13,-.20]],
    [[-.14,-.38],[-.15,-.43],[-.12,-.49],[-.13,-.53]],
    [[.01,-.48],[.075,-.45],[.105,-.40],[.15,-.38]],
    [[.055,-.49],[.056,-.55],[.03,-.59]],
  ];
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
  layer.width=1200;
  layer.height=700;
  const ctx=layer.getContext('2d');
  const galaxies=[
    {x:.15,y:.26,size:84,tilt:-.45,aspect:.47,arms:2,color:'#a5aad2'},
    {x:.82,y:.77,size:61,tilt:.48,aspect:.68,arms:3,color:'#c8a9a2'},
    {x:.84,y:.20,size:48,tilt:-.72,aspect:.66,arms:2,color:'#adc6de'},
    {x:.21,y:.76,size:34,tilt:.21,aspect:.41,arms:2,color:'#b3a5cc'},
    {x:.93,y:.48,size:29,tilt:-.32,aspect:.27,arms:2,color:'#c9b698'},
    {x:.31,y:.19,size:19,tilt:.68,aspect:.48,arms:3,color:'#a6b0d7'},
    {x:.68,y:.9,size:17,tilt:-.37,aspect:.73,arms:2,color:'#cba6bc'},
  ];
  for(const [index,galaxy] of galaxies.entries()){
    const {x,y,size,tilt,aspect,arms,color}=galaxy;
    ctx.save();
    ctx.translate(x*layer.width,y*layer.height);
    ctx.rotate(tilt);
    ctx.scale(1,aspect);
    glow(ctx,0,0,size*.9,color+'1b');
    glow(ctx,0,0,size*.23,color+'86');
    for(let i=0;i<650;i++){
      const roll=tag=>F.random('distant-galaxy/'+index+'/'+i+'/'+tag);
      const radius=Math.sqrt(roll('radius'));
      const angle=(i%arms)*2*Math.PI/arms+radius*3.1+(roll('spread')-.5)*(.36+.83*radius);
      const px=Math.cos(angle)*radius*size,py=Math.sin(angle)*radius*size;
      const intensity=(1-radius)*(.07+roll('light')*.33);
      ctx.globalAlpha=intensity;
      ctx.fillStyle=color;
      const grain=.45+1.6*roll('grain')**4;
      ctx.fillRect(px,py,grain,grain);
    }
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
  ctx.globalAlpha=.73;
  ctx.drawImage(distantGalaxies(),0,0,width,height);
  ctx.restore();
  ctx.drawImage(morrowTexture(),center.x-rx,center.y-ry,rx*2,ry*2);
  const margin=Math.max(4,F.revealRange*scale);
  const known=atlasKnownSystems().map(entry=>({...entry,...project(entry.point)}))
    .filter(({x,y})=>x>=-margin&&x<=width+margin&&y>=-margin&&y<=height+margin);
  paintAtlasFog(ctx,width,height,known,scale);
  if(atlasCamera.zoom<3){
    for(const [index,zone] of galaxy.zones.entries()){
      ctx.beginPath();
      ctx.ellipse(center.x,center.y,rx*zone.edge,ry*zone.edge,0,0,Math.PI*2);
      ctx.strokeStyle=zone.color+'4f';
      ctx.lineWidth=1;
      ctx.setLineDash([1,5]);
      ctx.stroke();
      ctx.setLineDash([]);
      const inner=galaxy.zones[index-1]?.edge??.05;
      atlasLabel(ctx,zone.name.toUpperCase(),center.x,center.y-ry*(inner+zone.edge)/2,'#dedce5','center');
    }
  }
  const bubble=galaxy.bubble;
  atlasZone(ctx,project,scale,width,height,{...bubble,id:'bubble',name:'Main Bubble',rx:bubble.radius,ry:bubble.radius,color:'#f3bd83'},3);
  const alienLimit=project(bubble).y-Math.max(3,bubble.radius*scale)*1.14-Math.max(2,80*scale);
  for(const zone of galaxy.activityZones)atlasZone(ctx,project,scale,width,height,zone,1.8,
    zone.id==='alien'?alienLimit:Infinity);
  paintRiftScar(ctx,project,galaxy);
  const explored=known.filter(entry=>entry.explored);
  for(const {x,y,type,point,visited} of known){
    if(visited||(type&&explored.some(entry=>F.distance(point,entry.point)<=F.revealRange))){
      disc(ctx,x,y,atlasCamera.zoom>10?2.45:1.55,type?F.classes[type]??'#e2f5ff':'#a8c0d7');
    }
  }
  updateAtlasPins(scale>=.075?known.filter(entry=>entry.visited&&entry.x>=0&&entry.y>=0&&entry.x<=width&&entry.y<=height):[]);
  renderAtlasSelection();
  const position=morrowPosition(F.originFor(state));
  if(position){
    const {x,y}=project(position);
    if(x>=0&&x<=width&&y>=0&&y<=height){
      const side=x<width-106?1:-1,rise=y>30?-1:1;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+side*12,y+rise*17);ctx.lineTo(x+side*26,y+rise*17);
      ctx.strokeStyle='#9bffe6';ctx.lineWidth=1.5;ctx.stroke();
      atlasLabel(ctx,'You are here',x+side*31,y+rise*17+4,'#abffea',side===1?'left':'right');
    }
  }
  const target=width*.18/scale,power=10**Math.floor(Math.log10(target));
  const scaleLy=([5,2,1].find(step=>step*power<=target)??1)*power;
  ctx.fillStyle='#e9e9f4';
  ctx.fillRect(width-18-scaleLy*scale,height-19,scaleLy*scale,2);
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
  const detail=[F.regionName(entry.point),entry.type?stellarDisplayType(entry.type):'No survey on record'].join(' · ');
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
      (F.activityZone(here)?.name??F.galacticStructure(position).band)+
      ' · X '+coordinate(position.x)+' LY · Y '+coordinate(position.y)+' LY'
    : 'Pathfinder is outside the mapped starter region.';
  $('atlas').innerHTML='<div class="panel flight-atlas"><div class="panel-heading"><div><h2>Morrow galaxy</h2><p>'+location+
    '</p></div></div><div class="atlas-map-stage"><canvas id="galaxy-art" tabindex="0" role="img" aria-label="Morrow galaxy map. Scroll or pinch to zoom, drag to pan. Zoom in to select visited stars. Keyboard: arrows to pan, plus and minus to zoom, Home to reset."></canvas>'+
    '<div id="atlas-system-pins" role="group" aria-label="Visited systems"></div></div>'+
    '<div id="atlas-system-details" class="atlas-system-details" hidden><div role="status"><strong></strong><span></span></div>'+
    '<div class="actions">'+button('Plan to','atlas-plan','','','class="primary"')+button('Show on chart','atlas-chart','')+'</div></div>'+
    '<div class="atlas-regions"><div><strong>252,000 × 210,000 LY</strong><small>Coordinates measured from the galactic center</small></div>'+
    '<div><strong>Main Bubble</strong><small>1,000 LY across · Vane-Krupp Logistics</small></div>'+
    '<div><strong>Five spiral arms</strong><small>Sparse gaps and an especially empty Outer Void</small></div>'+
    F.primaryGalaxy.activityZones.map(zone=>'<div><strong>'+zone.name+'</strong><small>'+
      ({alien:'Patrols from the Main Bubble to mid-Deep Dark',pirate:'Raider pocket on the eastern Bubble edge',hidden:'Meridian Drift sanctuary south of the galactic center'}[zone.id])+'</small></div>').join('')+
    '<div><strong>Rift Scar</strong><small>Unclassified</small></div></div></div>';
  wireAtlasZoom($('galaxy-art'));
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
    'Iron world': 'A rare metal-rich world. Survey records are useful for Alloy-paying contracts.',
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
    F.regionalStarTypes.map((type,index) => '<tr><th scope="row">' + stellarDisplayType(type) + '</th>' +
      F.regionalStarOdds.map((weights, region) => '<td>' + (weights[index] * 100 / columns[region]).toFixed(2) + '%</td>').join('') +
      '</tr>').join('') + '</tbody></table></div></article>' +
    entries('Stellar navigation and fuel', 'Landmarks, compact remnants, and fuel sources to look for.', Object.entries(stellarNotes).map(([type,note])=>[stellarDisplayType(type),note])) +
    entries('Special charts', 'These objects are found at fixed charts outside the standard random rolls.', [
      ['Supermassive black hole','Singularity tapping'],
      ['Quasar','Singularity tapping · high fuel yield, exotic sample and hull stress'],
      ['Accreting black hole','Microquasar · Singularity tapping, hull stress and a chance of exotics'],
      ['Thorne–Żytkow object','Corona tapping and Singularity tapping at a separate compact core'],
      ['Binary black hole','Inspiral pair · Special charts and exceptionally rare random systems'],
      ['Close binary','Rare contact pair with a shared stellar envelope'],
      ['Compact binaries','Rare neutron star pairs with a black hole, another neutron star, or a white dwarf'],
      ['Rogue system','Starless system with one gas giant for skimming and two frozen worlds'],
    ]);
  const planets = entries('Planets and deposits', 'Survey a system to see what is actually available.', Object.entries(F.planetTypes).map(([name, weights]) =>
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
    ]) +
    entries('Bodies per system', 'Empty rolls have a 90% chance to produce a debris field.', F.bodyFamilies.map(family =>
      [family.name, family.count.join('–') + ' bodies before fallback']));
  const life = entries('Life and biosignatures', 'Biological research yields exotics. Territorial life requires a remote probe.', Object.entries(F.lifeTypes)
      .map(([name, info]) => [name, info.description, materials(info.reward)]));
  const signals = entries('Signals and secrets', 'Investigate individual sites after a system scan.', Object.values(F.signalTypes)
      .map(info => [info.name, info.action, materials(info.reward)]));
  const scanners = entries('Scanner modes', 'Routine surveys and contact investigations use the same console.', [
      ['Spectrum tuning', 'Drag the tuner to follow a drifting frequency. Inside the band the lock climbs to 100%; drift out and it falls back to 0%. Used for system surveys and faint contacts.'],
      ['Probe triangulation', 'Cross two probe bearings to locate wrecks and caches.'],
      ['Echo tracking', 'Lock two directional returns to follow biosignatures or patrols.'],
      ['Signal reconstruction', 'Join overlapping strips to decode beacons and anomalies.'],
      ['Spectral Survey', 'Match spectral lines to classify a primary object up to ' + F.deepScanner.range + ' ly away.'],
    ]);
  const fuel = entries('Fuel collection', 'Survey the system before collecting fuel. Fitted modules determine available methods and speed.', [
      ['Gas skimming', 'Collect hydrogen from gas and ice giants.', '15 / 30 / 45 fuel/min with Field Skimmer / Corona Siphon / Abyssal Tap'],
      ['Corona tapping', 'Collect fuel from eligible stars. Rates vary by stellar type.', '25–50 fuel/min with Corona Siphon · 50–100 with Abyssal Tap'],
      ['Core siphoning', 'Collect fuel from a stellar remnant while keeping the core frequency in sync.', '120 fuel/min with Abyssal Tap'],
      ['Singularity tapping', 'Collect fuel from a black hole, magnetar or neutron star. Rates vary by source.', '90–150 fuel/min with Abyssal Tap'],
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
  const territories = entries('Activity regions', 'The galaxy atlas marks known activity beyond the Main Bubble.', [
    ['Alien activity','Patrol sightings begin just north of the Main Bubble and extend halfway through the Deep Dark. Survey a system and track a patrol to make contact.'],
    ['Pirate activity','A smaller Iron Reaver pocket overlaps the eastern edge of the Main Bubble. Survey nearby systems to identify pirate patrols.'],
    ['Hidden Mini-Bubble','An off-grid Meridian Drift sanctuary south of the galactic center, marked on the galaxy atlas.'],
  ]);
  const leads = entries('Rescue intelligence', 'Coordinates are relative to Morrow’s galactic center.',
    (state.rescueIntel || []).map(lead=>[F.recordAt(state.seed,lead.system)?.name || 'Unknown signal','X '+Number(lead.x)+' LY · Y '+Number(lead.y)+' LY']));

  library.innerHTML = '<div class="library-sections">' +
    section('exploration', 'Exploration', territories + stars + planets + bodyOdds + nebulae + rings + sites + ((state.rescueIntel||[]).length ? leads : '')) +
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
  const mystery=state.mirrorMission;
  const mirrorGoal=mystery?'<article class="panel mission-card"><h3>The Mirror-Flare Pulsar</h3>'+
    '<p>Sighting recorded at '+portEscape(passengerStop(state,mystery.system))+'.</p>'+
    '<blockquote>'+FrontierOddities.mirrorClue+'</blockquote><p>'+
    ['Survey the sighting system and recover its inverted trace.','Survey a different neutron star or pulsar and compare its rhythm with the echo.',
      'Comparison recorded. The other star pulses normally. The origin of the inverted echo remains open.'][mystery.stage]+
    '</p><div class="actions">'+button('Locate sighting','locate-exploration-goal',mystery.system)+
      (mystery.stage<2?button(mystery.stage?'Compare scan':'Recover trace','mirror-investigate',''):'')+'</div></article>':'';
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
    '<p>Your first anomalous world was '+portEscape(knownRuin.planet)+'.</p><p>'+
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
  const anomalies=mirrorGoal||eaterGoal||ruinsGoal;
  const contractReady=contract&&contract.progress>=(F.contracts.offers.find(o=>o.id===contract.id)?.goal??Infinity);
  const readyEntries=all.filter(entry=>entry.ready&&entry.mission.id!=='tutorial');
  const ready=readyEntries.length+(school.ready?1:0)+(contractReady?1:0);
  const status=complete?'Campaign goal complete':(claimed.includes('trade')||byId.trade.progress?'Supply line established':'Supply line pending')+
    ' · '+(claimed.includes('vesper')||byId.vesper.progress>=2?'Vesper surveyed':'Vesper survey pending');
  const group=(eyebrow,title,intro,body)=>'<section class="mission-group"><div class="mission-group-head"><div class="eyebrow">'+eyebrow+'</div><h2>'+title+'</h2>'+
    (intro?'<p class="subtle">'+intro+'</p>':'')+'</div>'+body+'</section>';
  const categories=[
    ...(ready?[['ready','Ready to claim',String(ready)]]:[]),
    ...(school.redeemed?[]:[['school','Flight school',school.progress+'/'+school.mission.goal]]),
    ['campaign','Campaign',doneCount+'/'+campaign.length],
    ['contracts','Contracts',contract?(contractReady?'ready':'1 active'):offers.length+' open'],
    ['exploration','Exploration',anomalies?'goals · anomalies':'goals'],
    ['story','Story','']];
  if(!categories.some(([id])=>id===missionTab))missionTab=ready?'ready':school.redeemed?'campaign':'school';
  const bodies={
    ready:()=>group('Rewards waiting','Ready to claim','Everything you can claim right now, across every category.',
      (school.ready?schoolPanel:'')+'<div class="mission-grid">'+readyEntries.map(card).join('')+'</div>'+(contractReady?board:'')),
    school:()=>schoolPanel,
    campaign:()=>group('Campaign · '+doneCount+'/'+campaign.length+' claimed','Reach Vesper','Establish a staffed supply line and survey your first system in Vesper. Rewards are delivered to homebase.',
      '<p class="mission-status">'+status+'</p><div class="mission-total"><progress max="'+campaign.length+'" value="'+doneCount+'" aria-label="Campaign progress"></progress></div>'+campaignBody),
    contracts:()=>group('Local work','Contracts','Pick up contracts at homebase. Claim general rewards here or collect delivery and rescue rewards at the turn-in.',board),
    exploration:()=>group('Far reaches','Exploration','Long-range goals and anomalies you have logged.',
      '<h3 class="mission-theme-title">Goals</h3><div class="mission-grid">'+coreGoal+'</div>'+
      '<h3 class="mission-theme-title">Anomalies</h3>'+(anomalies?'<div class="mission-grid">'+mirrorGoal+eaterGoal+ruinsGoal+'</div>':
        '<p class="subtle">No anomaly investigations logged yet. Strange readings will appear here.</p>')),
    story:()=>'<section class="mission-group">'+FrontierDossiers.render(state,F.surveys(state).map(id=>worldStore.surveyed(state.seed,F.recordAt(state.seed,id))))+'</section>',
  };
  const nav='<nav class="tabs mission-tabs" aria-label="Mission categories">'+categories.map(([id,label,count])=>
    button(label+(count?' <span class="mission-tab-count'+(id==='ready'?' ready':'')+'">'+count+'</span>':''),'mission-tab',id,'','aria-pressed="'+(missionTab===id)+'"')).join('')+'</nav>';
  $('missions').innerHTML=nav+bodies[missionTab]()+
    (school.redeemed&&missionTab==='campaign'?'<p class="subtle mission-footnote">Flight school complete.</p>':'');
}

// Pilot career ranks: one card per path with its level, progress and perks.
function careerPanelMarkup() {
  const career=globalThis.FrontierCareer?.summary(state);
  if(!career)return '<p class="subtle">Career data is not available yet.</p>';
  return '<section class="panel career-panel"><div class="career-head"><div><div class="eyebrow">Pilot career · rank '+career.rank+'</div>'+
    '<h2>'+portEscape(career.title)+'</h2><p class="subtle">Every path levels on its own. Each new level sends alloy, crystal and, from level 4, exotics to homebase stores.</p></div></div>'+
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
    $('profile-display').innerHTML='<h3>Star rendering</h3>'+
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
const flightStatus=[$('telemetry'),flightHeader.querySelector('.top-controls'),$('install')];

function placeFlightHeader() {
  const sidebar=serverReady&&desktopSidebar.matches;
  const brandTarget=sidebar?$('sidebar-brand'):flightHeader;
  const statusTarget=sidebar?$('sidebar-status'):flightHeader;
  if(flightBrand.parentElement!==brandTarget)brandTarget.prepend(flightBrand);
  if(flightStatus[0].parentElement!==statusTarget)statusTarget.append(...flightStatus);
  flightHeader.hidden=sidebar;
}
desktopSidebar.addEventListener('change',placeFlightHeader);

function render() {
  if(view==='social'){view='profile';profileTab='social';}
  if(state.interstice)view='chart';
  if (!serverReady) return;
  if (view !== 'chart'){stopOrbitalAudio();FlightAudio.stopSkim();}

  renderFlightReadouts();
  for (const tab of document.querySelectorAll('[data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  for (const id of ['chart', 'atlas', 'ship', 'homebase','missions','journal','economy','library','catalogue','arena','profile']) $(id).hidden = id !== view;
  renderActiveView();
}

function renderFlightReadouts(){
  const holdLimits = logistics.holdLimits(state);
  $('telemetry').innerHTML = F.resources.map((name,i)=>telemetryReadout(['alloy','crystal','exotics'][i],name,state.cargo.materials[i]+'/'+holdLimits[i])).join('')+
    '<button type="button" class="economy-wallet" data-view="economy" title="Morrows">'+formatMorrows(FrontierPorts.wallet(state))+'</button>'+
    '<span id="telemetry-passengers"></span>'+
    (state.scoop ? '<span class="scoop-hud">' + fuelSymbol + ' <strong data-scoop-clock>' + scoopClock() + '</strong></span>' : '');
  renderPassengerHud();
  $('telemetry').querySelector('[data-view="economy"]').setAttribute('aria-pressed', String(view==='economy'));
}

function renderActiveView(){
  if (view === 'chart') renderChart();
  if (view === 'ship') renderShip();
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
    // Patrol tracker (Combat 15): the first bearing starts locked.
    if (value === 'patrol' && globalThis.FrontierCareer?.has(state, 'patrol-tracker')) puzzle.locks = [F.signalPuzzle(state.seed, F.patrolSignal(F.originFor(state))).bearings[0]];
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
  const panel = $('puzzle-status').closest('.scan-console');
  const next = keepFocus || panel.querySelector('input, button:not(:disabled)');
  next?.focus();
  if (action === 'echo-lock') $('puzzle-status').textContent = 'First bearing logged. Sweep again for the second return.';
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
    if(event.submitter?.value==='scan'){
      $('feedback').textContent='Teleport to In-Between to see the Light-Eater.';
      return;
    }
    change({type:'debug-interstice'});
    return;
  }
  const matchesById=new Map(F.systemsNamed(state.seed,name).map(star=>[star.id,star]));
  for(const entry of systemNames.values()){
    if(entry.name.toLowerCase()===name)matchesById.set(entry.id,F.recordAt(state.seed,entry.id));
  }
  const matches=[...matchesById.values()].filter(Boolean);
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
  if(event.submitter?.value==='scan'){
    const error=F.deepQuote(state,target.id);
    if(error){$('feedback').textContent=error;return;}
    selected=target.id;
    puzzle={mode:'deep'};
    renderChart();
    const scanner=$('puzzle-status')?.closest('.scan-console');
    scanner?.scrollIntoView({block:'nearest'});
    $('spectral-frequency')?.focus({preventScroll:true});
    return;
  }
  change({type:'debug-teleport',target:target.id});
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
  const name=control.textContent.trim();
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
  if (target.dataset.claudeProxy) {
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
  } else if (action === 'fitting') {
    view = 'ship'; render();
  } else if (action === 'debug-ship-select') {
    if(await change({type:'base-debug-ship',tier:Number(value)})){
      shipBay.part=null;slot='drive';fitCell=F.modules.equipmentBays(state)[0].start;fitPoint=0;moving=null;
      renderShip();
    }
  } else if (action === 'slot') {
    shipBay.part=null;
    slot = value;
    moving=null;
    if(slot==='largeWeapon')fitPoint=Math.min(fitPoint,F.modules.largeWeaponSlots(state).length-1);
    if(slot!=='weapon'&&slot!=='largeWeapon'){
      const M=F.modules, layout=M.layout(state), occupied=new Set(layout.grid.flatMap(M.covered));
      const installed=layout.grid.find(item=>item.kind===slot);
      const bay=M.equipmentBays(state).find(entry=>entry.kind===slot);
      if(bay){
        const installedHere=installed?.at>=bay.start&&installed.at<bay.start+bay.width;
        const free=Array.from({length:bay.width},(_,i)=>bay.start+i).find(i=>!occupied.has(i));
        if(fitCell<bay.start||fitCell>=bay.start+bay.width)
          fitCell=['power','drive','countermeasure'].includes(slot)?(free??bay.start):(installedHere?installed.at:bay.start);
      }else if(fitCell>=M.cells||!F.debugMode(state)){
        const positions=Array.from({length:M.stats(state).cells},(_,i)=>i);
        const open=positions.find(i=>!occupied.has(i)&&i%4<3&&!occupied.has(i+1))??positions.find(i=>!occupied.has(i));
        if(fitCell>=M.cells||!layout.grid.some(item=>item.kind===slot&&M.covered(item).includes(fitCell)))fitCell=open??0;
      }
    }
    renderShip();
    document.querySelector('[data-action=slot][data-value=' + value + ']').focus();
  } else if (['fit-select','fit-point','fit-move','fit-cancel'].includes(action)) {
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
      if(item&&moving===null)slot=item.kind;
      if(!item&&moving===null&&(target.dataset.fitKind!=='cargo'||slot!=='passenger'))slot=target.dataset.fitKind;
    }
    if(action==='fit-move')moving=Number(value);
    if(action==='fit-cancel')moving=null;
    renderShip();
    document.querySelector('[data-action='+action+'][data-value="'+value+'"]')?.focus({preventScroll:true});
  } else if (action === 'base-tab') {
    baseView=value; renderHomebase();
    document.querySelector('[data-action=base-tab][data-value='+value+']')?.focus();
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
    document.querySelector(action==='clear-path'?'[data-action=plan-mode]':'[data-action=clear-path]')?.focus();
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
  } else if (action && !(await puzzleAction(action, value))) {
    change({ type: action, target: value, tier: Number(target.dataset.tier??value), direction: Number(value),
      cell:Number(target.dataset.cell??NaN) });
    const nextFocus = Array.from(document.querySelectorAll('#' + view + ' button:not(:disabled)')).find(el => el.dataset.action === action);
    (nextFocus || document.querySelector('[data-view=' + view + ']'))?.focus({ preventScroll: true });
  }
});
new ResizeObserver(() => {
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
    const signs=surveyed&&system.id===state.location&&!flight?visibleOrbitalSignals(system):[];
    renderSurveyArt(system, signs);
  } else if (view === 'ship') { if ($('ship-art')) shipArt(); }
  else if (view === 'homebase') baseArt();
  else if (view === 'atlas') galaxyArt();
}).observe(document.querySelector('main'));
// Passive production is advanced transactionally by the server.
let lastLogisticsTick=Date.now();
let lastJobPoll=0;
function updateHomebase() {
  if (!serverReady||!state.home) return;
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

function updateScoop() {
  const now=harvestNow();
  updateCoreTuning(now);
  if(!serverReady)return;
  const heat=updateCockpitHeat(now);
  if(!state.scoop)return;
  updateCockpitFuel(now);
  if(heat.ejectAt!=null){refreshServer();return;}
  if (stoppingScoop===null&&now >= state.scoop.endsAt) {
    change({ type: 'scoop-finish' });
    return;
  }
  for (const clock of document.querySelectorAll('[data-scoop-clock]')) clock.textContent = scoopClock();
  for (const progress of document.querySelectorAll('[data-scoop-progress]')) progress.value = Math.max(0, now - state.scoop.startedAt);
}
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
