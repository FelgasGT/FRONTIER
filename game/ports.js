(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierPorts=factory(Frontier);
})(function(F){
  const minerals=['Water ice','Ammonia ice','Methane ice','Olivine','Pyroxene','Plagioclase','Iron–nickel alloy','Cobalt-bearing metal','Platinum-group metals','Silicate grains','Carbonaceous grains','Iron sulfide'];
  const names=[...F.resources,...minerals,'Fuel cells','Coolant','Grain','Protein','Medical supplies','Machine parts','Habitat composites','Electronics','Textiles','Survey drones','Fusion catalysts','Fold relics','Quantum cores','Stealth radiators','Precision jump assemblies','Carbon-rich dust','Unusual volatiles'];
  const basePrices=[16,28,80,8,13,12,16,19,18,24,32,55,12,10,15,12,14,9,16,36,42,38,55,15,60,220,280,360,420,480,19,65];
  const goods=names.map((name,id)=>({id:String(id),name,base:basePrices[id],
    volume:1,rare:id>=25&&id<=29}));
  const focuses={
    Mining:[[0,6,7,8,9,10,12,13,14],[15,16,19,20,24]],
    Logistics:[[15,16,20,21,22,25,29],[6,9,17,18,19,25,29]],
    Farming:[[3,4,17,18,23],[16,19,20,21,26]],
    Tourism:[[18,23,26],[17,19,22,23,26,27]],
    Research:[[1,16,22,24,27,28],[2,4,5,11,14,25,26,28,29]]
  };
  const labels={tourism:'Tourism charter',prisoners:'Prisoner transfer',transport:'Passenger transport'};
  const day=86400000;
  const roll=(star,key)=>F.random(star.id+'/port-economy/'+key);
  function region(star){return F.regionName(F.worldPoint(star));}
  function sites(seed,star,front){
    if(!star?.planets)return [];
    const existing=F.sitesAt(seed,star,false,front);
    const primary=existing.find(site=>site.category==='space_station');
    const colony=existing.find(site=>site.category==='populated_world');
    const anchor=star.planets.find(body=>!['Debris field','Asteroid / Proto-belt'].includes(body.type));
    const result=existing.map(site=>site===primary?{...site,orbit:'primary'}:site);
    if(primary&&anchor&&region(star)==='Main Bubble'&&roll(star,'secondary')<.23){
      const subtype=F.giantBody(anchor.type)?'fuel_depot':'orbital_foundry';
      result.push({...primary,id:star.id+'/orbital-annex',name:F.orbitalName(star,anchor.name)+(subtype==='fuel_depot'?' Waystation':' Orbital Foundry'),
        subtype,orbit:anchor.name,services:['market','refuel','repair','passenger_dropoff','missions']});
    }
    const metropolis=result.some(site=>site.subtype==='core_world'&&site.category==='populated_world')&&roll(star,'metropolis')<.30;
    const owner=colony?.ownerFaction??primary?.ownerFaction??existing[0]?.ownerFaction;
    const systemFocus=colony?.subtype==='agri_world'?'Farming':primary?.subtype==='orbital_foundry'?'Mining':Object.keys(focuses)[Math.floor(roll(star,'focus')*Object.keys(focuses).length)];
    // Upgrade existing planetary colonies without changing their IDs, services or site order.
    return result.map(site=>{
      const largeSettlement=site.subtype==='core_world'&&site.category==='populated_world'&&
        star.planets.some(body=>body.name===site.body)&&roll(star,'metropolis')<.30;
      return {...site,systemOwner:owner,systemFocus,system:star.id,
        largeSettlement,...(metropolis?{population:1000000001+Math.floor(roll(star,'residents')*7000000000)}:{})};
    });
  }
  function profile(star,site){
    const focus={core_world:'Logistics',agri_world:'Farming',orbital_foundry:'Mining',strip_mine:'Mining',cryo_refinery:'Mining',research_dome:'Research'}[site.subtype];
    const options=Object.keys(focuses);
    const specialty=options[Math.floor(roll(star,'focus')*options.length)];
    const chosen=site.systemFocus??focus??specialty;
    const base={Heartland:6,'Trade belt':5,Borderlands:3,Outpost:2}[district(star)];
    return {focus:chosen,population:site.population??Math.round(10**(base+roll(star,'population')*2.7)),
      owner:site.systemOwner??site.ownerFaction};
  }
  // A patrol that has the ship targeted closes its faction's ports in that system for ten minutes.
  const WANTED_MS=600000;
  function wanted(state,site,now=Date.now()){
    const w=state.portWanted;
    return Boolean(w&&w.until>now&&w.system===state.location&&w.system===(site.system??w.system)&&w.faction===site.ownerFaction);
  }
  function standing(state,site){
    return site.systemOwner==='independent'?(state.portStanding?.[site.system]??0):(state.factionReputation?.[site.systemOwner]??0);
  }
  function shiftStanding(state,site,amount){
    const independent=site.systemOwner==='independent';
    const bucket=independent?(state.portStanding??={}):(state.factionReputation??={});
    const id=independent?site.system:site.systemOwner;
    if(amount>0&&F.career?.has(state,'good-name'))amount=Math.round(amount*1.5);
    bucket[id]=Math.min(100,Math.max(-100,(bucket[id]??0)+amount));
  }
  const wallet=state=>Number.isSafeInteger(state.credits)&&state.credits>=0?state.credits:250;
  const freightLimit=state=>F.logistics.spaces(state);
  const freightUsed=state=>F.logistics.used(state);
  const priceBook=(overrides={})=>goods.map(g=>({...g,base:overrides[g.id]??g.base,original:g.base}));
  const refitLabor=state=>F.debugMode(state)?0:12;
  const fuelCharge=amount=>Math.max(1,Math.ceil(amount/10));
  const mergeTradeMaterials=F.logistics.migrateHold;
  const changeGoods=F.logistics.adjustGood;
  const traffic=(typeof module==='object'?require('./civilian.js'):globalThis.FrontierTraffic)(F,
    {sites,profile,focuses,situation,goods,wallet,wanted,shiftStanding});
  function serviceQuote(state,site,service){
    if(service==='rearm'){
      // Ports with a repair yard also sell kinetic slugs and missiles.
      if(!site?.services.includes('repair'))return {error:'Port service unavailable.'};
      const need=F.modules.rearmNeed(state),reputation=standing(state,site);
      const missing=Object.values(need).reduce((sum,count)=>sum+count,0);
      const cost=missing?Math.max(1,Math.ceil(((need.Kinetic??0)*2+(need.Missile??0)*14)*Math.max(.7,Math.min(1.25,1-reputation/250)))):0;
      const error=reputation<=-25?'This port refuses your transponder.':
        !Object.keys(need).length?'No ammunition-fed weapons fitted.':!missing?'Magazines are full.':wallet(state)<cost?'Requires '+cost+' Mr.':'';
      return {cost,error};
    }
    if(!site?.services.includes(service)||!['refuel','repair'].includes(service))return {error:'Port service unavailable.'};
    const reputation=standing(state,site);
    const topUp=service==='refuel';
    const hull=F.modules.stats(state).hull;
    const missing=Math.max(0,topUp?F.capacity(state)-state.fuel:hull-(state.hullHP??hull));
    const repairRate=Math.max(.65,Math.min(1.25,1-reputation/250));
    const fault=!topUp&&state.systemFault;
    const upkeep=topUp?0:F.modules.serviceCost(state);
    const cost=upkeep+(fault?30:0)+(missing<=0?0:topUp?fuelCharge(missing):Math.max(1,Math.ceil(missing*repairRate/3)));
    const error=reputation<=-25?'This port refuses your transponder.':
      state.scoop?'Finish fuel collection before using port services.':
      !missing&&!fault&&!upkeep?(topUp?'Fuel tank is full.':'Hull is intact.'):
      wallet(state)<cost?'Requires '+cost+' Mr.':'';
    return {cost,error};
  }
  function shipyardFees(state,index){
    const hull=F.logistics.hulls[index];
    if(!hull||F.debugMode(state))return {labor:0,license:0,total:0};
    // The first five hulls keep the fees they always had; the rest are charged by size.
    const rank=index<6?index:[0,1,3,4,5,6][hull.sizeClass]??3;
    const labor=25+rank*20;
    const owned=state.hull===index||state.home?.ships?.some(ship=>ship.hull===index)||state.hullLicenses?.includes(index);
    const license=owned?0:35+rank*30;
    return {labor,license,total:labor+license};
  }
  function marketBudget(star,site,ledger={},now=Date.now()){
    const {population}=profile(star,site);
    const limit=Math.round(300+Math.sqrt(population)*18);
    const entry=ledger._budget;
    const refill=limit/(8*3600000);
    const balance=entry?Math.min(limit,entry.balance+Math.floor(Math.max(0,now-entry.at)*refill)):limit;
    return {balance,limit};
  }
  function changeBudget(star,site,ledger,now,amount){
    const {balance,limit}=marketBudget(star,site,ledger,now);
    return {...ledger,_budget:{balance:Math.max(0,Math.min(limit,balance+amount)),at:now}};
  }
  const frontCycle=12*3600000;
  function district(star){
    const home=F.mainBubble;
    const radius=F.distance(F.worldPoint(star),home);
    return region(star)!=='Main Bubble'?'Outpost':radius<120?'Heartland':radius<360?'Trade belt':'Borderlands';
  }
  function situation(star,site,now,front){
    const zone=district(star),epoch=Math.floor(now/frontCycle),core=zone==='Heartland';
    const power=F.garrison(star,site.systemOwner??site.ownerFaction,front);
    const pos=F.worldPoint(star),line=F.frontLine(pos.y,front);
    const contested=!core&&zone!=='Outpost'&&F.frontFactions.includes(power)&&Math.abs(pos.x-line.x)<=line.half;
    const held=front?.records?.[star.id];
    const secured=held?.epoch===epoch&&held.scores.some(n=>n>=3);
    const conflict=contested&&!secured;
    const sides=contested||secured?F.frontFactions:[];
    const needs=focuses[profile(star,site).focus][1].filter(n=>n<25&&n>=15);
    const shock=conflict||roll(star,'short/'+epoch)<(core?.08:.18);
    const cargo=shock?String(needs[Math.floor(roll(star,'need/'+epoch)*needs.length)]??19):null;
    return {zone,epoch,sides,cargo,power,contested,conflict,until:(epoch+1)*frontCycle};
  }
  function applyBattle(front,star,scores,epoch){
    front.revision=(front.revision||0)+1;
    front.records??={};
    front.records[star.id]={scores,epoch};
    const side=scores.findIndex(n=>n>=3);
    if(side<0)return;
    front.control??={};
    front.control[star.id]=F.frontFactions[side];
    // Taper the advance across adjacent 100 ly latitude bands, with a hard limit to protect rear areas.
    const center=Math.round((F.worldPoint(star).y-F.mainBubble.y)/100);
    front.pressure??={};
    for(let i=center-1;i<=center+1;i++){
      const delta=(i===center?30:12)*(side===0?1:-1);
      front.pressure[i]=Math.max(-250,Math.min(250,(front.pressure[i]||0)+delta));
    }
  }
  function report(state,star,site,ledger,now,items=market(state,star,site,ledger,now)){
    const info=situation(star,site,now,state.warFront);
    const record=state.warFront?.records?.[star.id]??ledger?._front;
    const scores=info.sides.length&&record&&(record.epoch===info.epoch||record.scores.every(n=>n<3))?record.scores:[0,0];
    const winner=scores.findIndex(n=>n>=3);
    const shortage=items.filter(g=>g.target>0&&g.stock<Math.ceil(g.target*.6))
      .sort((a,b)=>a.stock/a.target-b.stock/b.target)[0];
    const relief=shortage?{name:shortage.name,id:shortage.id,units:Math.ceil(shortage.target*.6)-shortage.stock,
      stock:shortage.stock,target:shortage.target,price:shortage.sell,convoy:shortage.convoy}:null;
    return {...info,scores,winner,relief};
  }
  function market(state,star,site,ledger,now,overrides=state.marketPrices){
    const {focus,population}=profile(star,site);
    const budget=marketBudget(star,site,ledger,now).balance;
    const [exports,imports]=focuses[focus];
    const event=situation(star,site,now,state.warFront);
    return priceBook(overrides).map(g=>{
      const supply=exports.includes(+g.id),demand=imports.includes(+g.id);
      const size=.7+.15*Math.log10(Math.max(100,population)/100);
      const target=g.rare?(supply?3:0):Math.round((supply?38:demand?8:17)*size*(.84+.32*roll(star,'stock-'+g.id)));
      const entry=ledger?.[g.id];
      const elapsed=Math.max(0,Math.floor((now-(entry?.at??now))/3600000));
      const shock=event.cargo===g.id;
      const start=event.epoch*frontCycle;
      const starting=shock&&(!entry||entry.at<start)?Math.floor(target*.12):entry?.stock??target;
      const hours=shock&&(!entry||entry.at<start)?Math.floor((now-start)/3600000):elapsed;
      // A scheduled relief run replaces passive replenishment on a disrupted lane.
      // Start after the most recent trade or production write, so nothing is credited twice.
      const convoy=starting<target&&(shock||demand)?traffic.relief(state,star,now,
        shock?Math.max(start,entry?.at??0):entry?.at??now,g.id):null;
      const recovered=convoy?.deliveries??hours;
      const stock=starting+Math.min(recovered,Math.abs(target-starting))*Math.sign(target-starting);
      const scarcity=stock<target*.6?Math.min(.55,(target*.6-stock)/Math.max(1,target)):0;
      const pressure=(target-stock)/Math.max(8,target);
      const goodsId=Number(g.id);
      const military=event.conflict&&[15,16,19,20].includes(goodsId);
      const localIndustry=event.power==='vane_krupp'?[20,21,22]:event.power==='freehold'?[17,18,23]:[];
      const factor=military?1.22:localIndustry.includes(goodsId)?.92:1;
      const price=Math.max(2,g.base*factor*(1+(demand?.34:supply?-.21:0)+scarcity+pressure*.28+(roll(star,'price-'+g.id)-.5)*.16));
      const discount=Math.max(-.1,Math.min(.1,standing(state,site)/1000));
      const haggle=F.career?.has(state,'haggler')?.03:0;
      const buy=Math.ceil(price*(1.12-discount-haggle)),sell=Math.max(1,Math.floor(price*(.88+discount+haggle)));
      const held=state.cargo?.goods?.[g.id]??0;
      return {...g,stock,target,buy,sell,demand,supply,held,...(convoy?{convoy}:{}),
        demandUnits:Math.max(0,(demand?target+24:target+8)-stock),
        affordableUnits:Math.floor(budget/sell)};
    });
  }
  const recipes={
    Mining:[['13','16','0'],['9','20','1']],
    Logistics:[['0','13','20'],['17','18','19']],
    Farming:[['3','15','17'],['3','19','18']],
    Tourism:[['18','23','19']],
    Research:[['1','11','22'],['2','14','24']]
  };
  function produce(state,star,site,ledger,now){
    const hour=Math.floor(now/3600000);
    const previous=ledger._factoryHour;
    if(!Number.isInteger(previous))return {...ledger,_factoryHour:hour};
    const elapsed=Math.min(24,Math.max(0,hour-previous));
    if(!elapsed)return ledger;
    const updated={...ledger,_factoryHour:hour};
    const profileData=profile(star,site);
    const lanes=Math.max(1,Math.min(3,Math.floor(Math.log10(profileData.population)/2)));
    for(const [a,b,output] of recipes[profileData.focus]){
      const table=market(state,star,site,updated,now);
      const n=Math.max(0,Math.min(elapsed*lanes,table[+a].stock,table[+b].stock,table[+output].target+8-table[+output].stock));
      if(!n)continue;
      updated[a]={stock:table[+a].stock-n,at:now};
      updated[b]={stock:table[+b].stock-n,at:now};
      updated[output]={stock:table[+output].stock+n,at:now};
    }
    return updated;
  }
  function offers(state,star,site,now){
    const epoch=Math.floor(now/day);
    const origin=F.worldPoint(star);
    const found=new Map();
    const records=F.visibleCatalog(state,origin,95,[origin]);
    for(const record of records){
      if(record.id===star.id||!F.publicStation(state.seed,record))continue;
      const port=F.publicStation(state.seed,record);
      if(!port.services.includes('passenger_dropoff'))continue;
      const ly=F.navigationDistance(star,record);
      if(ly>=3&&ly<=95)found.set(record.id,{record,ly,regulated:port.lawLevel==='regulated'});
    }
    const ordered=[...found.values()].sort((a,b)=>a.ly-b.ly);
    const destinations=ordered.slice(0,18);
    const evacuation=[];
    if(situation(star,site,now,state.warFront).conflict){
      // Keep an accepted evacuation valid after the front moves.
      const id=site.id+'/evacuation/'+epoch;
      const safe=ordered.find(({record,regulated})=>{
        if(!regulated)return false;
        const p=F.worldPoint(record),line=F.frontLine(p.y,state.warFront);
        return F.distance(p,F.mainBubble)<F.neutralRadius||Math.abs(p.x-line.x)>line.half+5;
      });
      if(safe&&!state.portContractLog?.includes(id)&&!state.passengerGroups?.some(group=>group.id===id))
        evacuation.push({id,kind:'evacuation',label:'Civilian evacuation',people:4,destination:safe.record.name,
          target:safe.record.id,ly:safe.ly,reward:Math.round(150+safe.ly*3)});
    }
    return evacuation.concat(Object.entries(labels).flatMap(([kind,label],i)=>{
      if(!destinations.length||(kind==='prisoners'&&site.lawLevel!=='regulated'))return [];
      const eligible=kind==='prisoners'?destinations.filter(item=>item.regulated):destinations;
      if(!eligible.length)return [];
      const pick=eligible[Math.floor(roll(star,kind+'/'+epoch)*eligible.length)];
      const layover=kind==='tourism'?eligible.find(stop=>stop.record.id!==pick.record.id&&stop.ly<pick.ly):null;
      const people=[4,2,8][i];
      const id=site.id+'/'+kind+'/'+epoch;
      if(state.portContractLog?.includes(id)||state.passengerGroups?.some(group=>group.id===id))return [];
      return [{id,kind,label,people,destination:pick.record.name,target:pick.record.id,ly:pick.ly,
        ...(layover?{layover:layover.record.id,layoverName:layover.record.name,bonus:30}:{}),reward:Math.round(25+pick.ly*2+people*3+i*8)}];
    }));
  }
  const TRADE_MAX=5000,ORE_ORDER_MAX=3;
  function oreOffers(state,star,site,now){
    const epoch=Math.floor(now/day);
    return [0,1].flatMap(i=>{
      const id=site.id+'/ore/'+epoch+'/'+i;
      if(state.portContractLog?.includes(id)||state.oreOrders?.some(order=>order.id===id))return [];
      const r=key=>F.random(id+'/'+key);
      const mineral=minerals[Math.floor(r('mineral')*minerals.length)],item=goods.find(g=>g.name===mineral);
      const units=Math.round((60+r('units')*240)/10)*10;
      return [{id,kind:'ore',label:'Ore order',mineral,goods:item.id,units,reward:Math.round(units*item.base*(1.3+r('premium')*.4)),
        site:site.id,siteName:site.name,star:star.id,starName:star.name}];
    });
  }
  const oreHeld=(state,order)=>state.cargo?.goods?.[order.goods]??0;
  // A lead is not a payout. The scanner, investigation outcome and port all
  // quote the same value. Only a completed investigation creates a report.
  const contacts={
    faint:['Unresolved','Tune the band to identify its sources.'],
    wreck:['Salvage','Hull salvage · possible flight recorder'],
    cache:['Salvage','Supplies and cargo'],
    relay:['Salvage','Electronics · possible routing log'],
    wr_collector:['Salvage','Siphon hardware and rare materials'],
    derelict:['Salvage','Board and search compartments'],
    salvage:['Salvage','Machine parts'],mining:['Salvage','Iron–nickel ore'],ancient:['Salvage','Fold relic'],
    rescue:['Rescue','Survivor transport or pod salvage'],distress:['Rescue','Rescue bounty'],
    beacon:['Signals','Navigation archive',95],plerion_relay:['Signals','Pulsar transmission',210],
    ruins:['Research','Observatory archive',180],hh_probe:['Research','Outflow telemetry',190],
    bio:['Research','Biosphere survey',85],dust:['Research','Particle spectrum',90],
    echo:['Research','Gravitational trace',145],fossil:['Research','Stellar isotope record',205],
    lens:['Research','Lens observation',95],closing:['Signals','Anomalous recording',160],
    civilian:['Signals','Civilian packet',45],military:['Signals','Patrol cipher',205],
    science:['Research','Observatory time series',240],
    patrol:['Security','Patrol intelligence',90],maw:['Security','Hostile organism · combat'],
    front:['Security','Operation bounty']
  };
  function contactProfile(row){
    if(row.kind==='patrol'&&row.tracked)return {group:'Security',reward:'Patrol tracked · combat bounty',value:0};
    const [group,reward,value]=contacts[row.kind]||['Investigations','Follow the lead in your log'];
    return {group,reward,value:row.kind==='bio'?({Complex:125,Territorial:185}[row.life]||value):value||0};
  }
  function fileReport(s,title,value,source=s.location){
    if(!Number.isSafeInteger(value)||value<1)throw new Error('Invalid report value');
    const entry={title,value,source};
    (s.fieldReports??=[]).push(entry);
    return entry;
  }
  function chartValue(record){
    return ['Quasar','Accreting black hole','Supermassive black hole','Magnetar','Binary black hole','Thorne–Żytkow object'].includes(record.type)?35:record.depot?6:15;
  }
  function surveySale(state){
    const sold=new Set([...(state.soldSurveyData??[]),...(state.lostSurveyData??[])]);
    const offers=F.surveys(state).filter(id=>!sold.has(id)).flatMap(id=>{
      const record=F.recordAt(state.seed,id);
      if(!record)return [];
      return [{id,reward:chartValue(record)}];
    });
    const reports=state.fieldReports??[];
    const charts=offers.reduce((sum,item)=>sum+item.reward,0);
    return {offers,reports,charts,total:charts+reports.reduce((sum,item)=>sum+item.value,0)};
  }
  function shipLost(command){
    // Losing a campaign objective with the pilot still alive is not a ship loss.
    return (['combat-resolve','ring-mine'].includes(command.type)&&command.outcome==='defeat')||
      (command.type==='front-end'&&command.down===true)||(command.type==='squad-hull'&&Number.isInteger(command.hull)&&command.hull<=0);
  }
  function loseData(state,command){
    if(!shipLost(command))return '';
    const sale=surveySale(state);
    if(!sale.total)return '';
    if(sale.offers.length)(state.lostSurveyData??=[]).push(...sale.offers.map(o=>o.id));
    delete state.fieldReports;
    return 'Ship lost. Unsold data worth '+sale.total+' Mr destroyed.';
  }
  function validSite(state,star,id){
    if(!F.surveys(state).includes(star.id))return null;
    return sites(state.seed,star,state.warFront).find(site=>site.id===id);
  }
  function act(state,star,command,ledger,now,overrides){
    const failure=error=>({error});
    if(state.battle||state.scoop||state.interstice||state.home?.docked)return failure('Finish your current flight action first.');
    const site=validSite(state,star,command.site);
    if(!site)return failure('Contact a surveyed local port.');
    const next=structuredClone(state);
    F.logistics.init(next);
    F.logistics.advance(next,now);
    F.modules.sync(next);
    if(command.type!=='port-undock'&&standing(next,site)<=-25)return failure('This port refuses your transponder.');
    let message;
    if(command.type==='port-dock'){
      if(next.portDock&&next.portDock!==site.id)return failure('Depart your current port first.');
      if(wanted(next,site,now))return failure('Docking refused. The '+(F.factionNames[site.ownerFaction]??'port')+' patrol has you targeted.');
      next.portDock=site.id;
      delete next.portBerth;
      const berth=command.berth;
      if(berth&&[berth.x,berth.y,berth.a].every(Number.isFinite)&&
        (berth.bay===null||Number.isInteger(berth.bay))){
        next.portBerth={bay:berth.bay,x:berth.x,y:berth.y,a:berth.a};
      }
      message=(site.category==='space_station'?'Docked at ':'Landed at ')+site.name+'.';
    }else if(command.type==='port-undock'){
      if(next.portDock!==site.id)return failure('You are not docked here.');
      delete next.portDock;
      delete next.portBerth;
      message='Departed '+site.name+'.';
    }else if(command.type==='port-incident'){
      // Reported from the approach: the ship ignored a warning or fired on someone, and/or patrol fire hit the hull.
      // Hull never drops below 1 here.
      const damage=Math.max(0,Math.min(2000,Math.round(Number(command.damage)||0)));
      if(!command.hostile&&!damage)return failure('Nothing to report.');
      const name=F.factionNames[site.ownerFaction]??'Port';
      if(command.hostile)next.portWanted={system:star.id,faction:site.ownerFaction,until:now+WANTED_MS};
      if(damage){const max=F.modules.stats(next).hull;next.hullHP=Math.max(1,Math.min(max,next.hullHP??max)-damage);}
      message=command.hostile?name+' patrols have you targeted. Their ports in this system refuse docking for 10 minutes.':
        'Patrol fire cost '+damage+' hull.';
    }else if(command.type==='port-maintenance'){
      if(next.portDock!==site.id)return failure('Land or dock before requesting service.');
      const service=command.service;
      const quote=serviceQuote(next,site,service);
      if(quote.error)return failure(quote.error);
      next.credits=wallet(next)-quote.cost;
      if(service==='refuel'){next.fuel=F.capacity(next);next.fuelled=true;}
      else if(service==='rearm')next.ammo={...(next.ammo??{}),...F.modules.magazines(next)};
      else {next.hullHP=F.modules.stats(next).hull;delete next.systemFault;
        if(next.shipWatch){delete next.shipWatch.wear;delete next.shipWatch.patch;}}
      message=(service==='refuel'?'Fuel tank filled':service==='rearm'?'Magazines restocked':'Hull and systems serviced')+' for '+quote.cost+' Mr.';
    }else if(command.type==='port-survey-sale'){
      if(next.portDock!==site.id)return failure('Dock at this station or settlement to sell data.');
      const sale=surveySale(next);
      if(!sale.total)return failure('You have no unsold data.');
      next.credits=wallet(next)+sale.total;
      next.soldSurveyData=[...(next.soldSurveyData??[]),...sale.offers.map(item=>item.id)];
      delete next.fieldReports;
      const sold=[sale.offers.length&&sale.offers.length+' system chart'+(sale.offers.length===1?'':'s'),
        sale.reports.length&&sale.reports.length+' field report'+(sale.reports.length===1?'':'s')].filter(Boolean);
      message='Sold '+sold.join(' and ')+' · +'+sale.total+' Mr.';
    }else if(command.type==='port-trade'){
      const quantity=command.quantity;
      if(!Number.isInteger(quantity)||quantity<1||quantity>TRADE_MAX)return failure('Choose a quantity between 1 and '+TRADE_MAX+'.');
      mergeTradeMaterials(next.cargo);
      const item=market(next,star,site,ledger,now,overrides).find(g=>g.id===command.goods);
      if(!item||!['buy','sell'].includes(command.side))return failure('Select a commodity and trade direction.');
      const buy=command.side==='buy';
      const total=quantity*(buy?item.buy:item.sell);
      if(buy&&(quantity>item.stock||total>wallet(next)))
        return failure('Check local stock and Morrows.');
      if(buy&&quantity>F.logistics.roomFor(next,'g'+item.id))return failure('Your freight hold is full.');
      if(!buy&&(quantity>item.held||quantity>item.demandUnits))return failure('Check your cargo and remaining market demand.');
      if(!buy&&quantity>item.affordableUnits)return failure('The port can afford '+item.affordableUnits+' units at this price.');
      next.credits=wallet(next)+(buy?-total:total);
      changeGoods(next.cargo,item.id,buy?quantity:-quantity);
      ledger=changeBudget(star,site,{...ledger,[item.id]:{stock:item.stock+(buy?-quantity:quantity),at:now}},now,buy?total:-total);
      message=(buy?'Bought ':'Sold ')+quantity+' × '+item.name+' for '+total+' Mr.';
    }else if(command.type==='port-passenger-accept'){
      const offer=offers(next,star,site,now).find(item=>item.id===command.offer);
      if(!offer)return failure('That passenger contract is unavailable.');
      if(offer.kind==='prisoners'&&!F.modules.stats(next).shield)return failure('Fit a shield generator before taking a secure transfer.');
      if(F.peopleAboard(next)+offer.people>F.modules.stats(next).people)return failure('Fit additional passenger capacity first.');
      next.passengerGroups.push({...offer,contract:'port',name:offer.destination});
      message=offer.label+' accepted. Destination '+offer.destination+'.';
    }else if(command.type==='port-ore-accept'){
      const offer=oreOffers(next,star,site,now).find(item=>item.id===command.offer);
      if(!offer)return failure('That ore order is no longer open.');
      if((next.oreOrders??[]).length>=ORE_ORDER_MAX)return failure('You already carry '+ORE_ORDER_MAX+' ore orders. Deliver or drop one first.');
      next.oreOrders=[...(next.oreOrders??[]),offer];
      message='Ore order accepted: '+offer.units+' × '+offer.mineral+' for '+offer.siteName+' · '+offer.reward+' Mr.';
    }else if(command.type==='port-ore-deliver'){
      const order=(next.oreOrders??[]).find(item=>item.id===command.offer);
      if(!order||order.site!==site.id)return failure('That order is not for this port.');
      if(next.portDock!==site.id)return failure('Dock or land here to deliver.');
      const held=oreHeld(next,order);
      if(held<order.units)return failure('Bring '+(order.units-held)+' more '+order.mineral+'.');
      changeGoods(next.cargo,order.goods,-order.units);
      next.credits=wallet(next)+order.reward;
      next.oreOrders=next.oreOrders.filter(item=>item!==order);
      next.portContractLog=[...(next.portContractLog??[]),order.id].slice(-240);
      shiftStanding(next,site,4);
      message='Delivered '+order.units+' × '+order.mineral+'. Earned '+order.reward+' Mr.';
    }else if(command.type==='port-ore-abandon'){
      const order=(next.oreOrders??[]).find(item=>item.id===command.offer);
      if(!order)return failure('No such ore order.');
      next.oreOrders=next.oreOrders.filter(item=>item!==order);
      next.portContractLog=[...(next.portContractLog??[]),order.id].slice(-240);
      message='Dropped the ore order for '+order.units+' × '+order.mineral+'.';
    }else if(command.type==='port-passenger-stop'){
      const group=next.passengerGroups.find(g=>g.id===command.offer&&g.contract==='port'&&g.layover===star.id&&!g.stopLogged);
      if(!group)return failure('There is no scheduled passenger stop here.');
      group.stopLogged=true;
      message='Tourism stop logged · '+star.name+'.';
    }else if(command.type==='port-passenger-complete'){
      const groups=next.passengerGroups.filter(g=>g.contract==='port'&&g.target===star.id&&(g.kind!=='prisoners'||site.lawLevel==='regulated'));
      if(!groups.length||!site.services.includes('passenger_dropoff'))return failure('No passenger contracts can be completed here.');
      next.portContractLog=[...(next.portContractLog??[]),...groups.map(g=>g.id)].slice(-240);
      next.passengerGroups=next.passengerGroups.filter(g=>!groups.includes(g));
      const reward=groups.reduce((sum,g)=>sum+g.reward+(g.stopLogged?(g.bonus??0):0),0);
      next.credits=wallet(next)+reward;
      shiftStanding(next,site,groups.length*3);
      message='Passengers delivered. Earned '+reward+' Mr.';
    }else if(command.type==='port-bounty'){
      const target=next.portBounty;
      if(target){
        if(!next.victories?.includes(target))return failure('Defeat the marked patrol first.');
        next.credits=wallet(next)+95;
        delete next.portBounty;
        shiftStanding(next,site,5);
        message='Patrol bounty paid · 95 Mr.';
      }else{
        const origin=F.worldPoint(star);
        const patrol=F.visibleCatalog(next,origin,70,[origin]).find(item=>item.id!==star.id&&!next.victories?.includes(item.id)&&(F.activityEncounter(next.seed,item)||item.encounter));
        if(!patrol)return failure('No nearby patrol bounty available.');
        next.portBounty=patrol.id;
        message='Patrol bounty accepted · '+patrol.name+'.';
      }
    }else return failure('Unknown port action.');
    next.log=[{text:message,kind:'trade'},...(next.log??[])].slice(0,60);
    return {state:next,message,ledger};
  }
  return {traffic,chartValue,shipLost,applyBattle,situation,report,district,TRADE_MAX,oreOffers,oreHeld,goods,sites,profile,standing,wanted,wallet,priceBook,fuelCharge,refitLabor,serviceQuote,shipyardFees,contactProfile,fileReport,loseData,surveySale,mergeTradeMaterials,changeGoods,freightLimit,freightUsed,marketBudget,changeBudget,market,produce,offers,act};
});
