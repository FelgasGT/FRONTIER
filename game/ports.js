(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierPorts=factory(Frontier);
})(function(F){
  const minerals=['Water ice','Ammonia ice','Methane ice','Olivine','Pyroxene','Plagioclase','Iron–nickel alloy','Cobalt-bearing metal','Platinum-group metals','Silicate grains','Carbonaceous grains','Iron sulfide'];
  const names=['Alloy','Crystal','Exotics',...minerals,'Fuel cells','Coolant','Grain','Protein','Medical supplies','Machine parts','Habitat composites','Electronics','Textiles','Survey drones','Fusion catalysts','Fold relics','Quantum cores','Stealth radiators','Precision jump assemblies','Carbon-rich dust','Unusual volatiles'];
  const goods=names.map((name,id)=>({id:String(id),name,base:id>=25&&id<=29?210+(id-25)*65:id===2||id===31?78:7+(id*11)%24,volume:id>=25&&id<=29?3:id===0||id===6||id===8?2:1,rare:id>=25&&id<=29}));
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
  function sites(seed,star){
    if(!star?.planets)return [];
    const existing=F.sitesAt(seed,star);
    const primary=existing.find(site=>site.category==='space_station');
    const colony=existing.find(site=>site.category==='populated_world');
    const anchor=star.planets.find(body=>!['Debris field','Asteroid / Proto-belt'].includes(body.type));
    const result=existing.map(site=>site===primary?{...site,orbit:'primary'}:site);
    if(primary&&anchor&&region(star)==='Main Bubble'&&roll(star,'secondary')<.23){
      const subtype=F.giantBody(anchor.type)?'fuel_depot':'orbital_foundry';
      result.push({...primary,id:star.id+'/orbital-annex',name:anchor.name+(subtype==='fuel_depot'?' Waystation':' Orbital Foundry'),
        subtype,orbit:anchor.name,services:['market','refuel','repair','passenger_dropoff','missions']});
    }
    const owner=colony?.ownerFaction??primary?.ownerFaction??existing[0]?.ownerFaction;
    const systemFocus=colony?.subtype==='agri_world'?'Farming':primary?.subtype==='orbital_foundry'?'Mining':Object.keys(focuses)[Math.floor(roll(star,'focus')*Object.keys(focuses).length)];
    return result.map(site=>({...site,systemOwner:owner,systemFocus,system:star.id}));
  }
  function profile(star,site){
    const focus={core_world:'Logistics',agri_world:'Farming',orbital_foundry:'Mining',strip_mine:'Mining',cryo_refinery:'Mining',research_dome:'Research'}[site.subtype];
    const options=Object.keys(focuses);
    const specialty=options[Math.floor(roll(star,'focus')*options.length)];
    const chosen=site.systemFocus??focus??specialty;
    return {focus:chosen,population:Math.round(10**((region(star)==='Main Bubble'?4:2)+roll(star,'population')*3)),
      owner:site.systemOwner??site.ownerFaction};
  }
  function standing(state,site){
    return site.systemOwner==='independent'?(state.portStanding?.[site.system]??0):(state.factionReputation?.[site.systemOwner]??0);
  }
  function shiftStanding(state,site,amount){
    const independent=site.systemOwner==='independent';
    const bucket=independent?(state.portStanding??={}):(state.factionReputation??={});
    const id=independent?site.system:site.systemOwner;
    bucket[id]=Math.min(100,Math.max(-100,(bucket[id]??0)+amount));
  }
  const wallet=state=>Number.isSafeInteger(state.credits)&&state.credits>=0?state.credits:250;
  const freightLimit=state=>Math.floor(F.modules.stats(state).limits[0]/4);
  const freightUsed=state=>goods.reduce((n,g)=>n+g.volume*(state.cargo?.goods?.[g.id]??0),0);
  function market(state,star,site,ledger,now){
    const {focus,population}=profile(star,site);
    const [exports,imports]=focuses[focus];
    return goods.map(g=>{
      const supply=exports.includes(+g.id),demand=imports.includes(+g.id);
      const size=.7+.15*Math.log10(Math.max(100,population)/100);
      const target=g.rare?(supply?3:0):Math.round((supply?38:demand?8:17)*size*(.84+.32*roll(star,'stock-'+g.id)));
      const entry=ledger?.[g.id];
      const elapsed=Math.max(0,Math.floor((now-(entry?.at??now))/3600000));
      const delta=entry?Math.min(elapsed,Math.abs(target-entry.stock))*Math.sign(target-entry.stock):0;
      const stock=entry?entry.stock+delta:target;
      const pressure=(target-stock)/Math.max(8,target);
      const price=Math.max(2,g.base*(1+(demand?.34:supply?-.21:0)+pressure*.28+(roll(star,'price-'+g.id)-.5)*.16));
      const discount=Math.max(-.1,Math.min(.1,standing(state,site)/1000));
      return {...g,stock,target,buy:Math.ceil(price*(1.12-discount)),sell:Math.floor(price*(.88+discount)),demand,supply,
        demandUnits:Math.max(0,(demand?target+24:target+8)-stock),held:state.cargo?.goods?.[g.id]??0};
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
    const destinations=[...found.values()].sort((a,b)=>a.ly-b.ly).slice(0,18);
    return Object.entries(labels).flatMap(([kind,label],i)=>{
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
    });
  }
  function validSite(state,star,id){
    if(!F.surveys(state).includes(star.id))return null;
    return sites(state.seed,star).find(site=>site.id===id);
  }
  function act(state,star,command,ledger,now){
    const failure=error=>({error});
    if(state.battle||state.scoop||state.interstice||state.home?.docked)return failure('Finish your current flight action first.');
    const site=validSite(state,star,command.site);
    if(!site)return failure('Contact a surveyed local port.');
    const next=structuredClone(state);
    F.logistics.init(next);
    F.logistics.advance(next,now);
    F.modules.sync(next);
    if(standing(next,site)<=-25)return failure('This port refuses your transponder.');
    let message;
    if(command.type==='port-dock'){
      next.portDock=site.id;
      message=(site.category==='space_station'?'Docked at ':'Landed at ')+site.name+'.';
    }else if(command.type==='port-undock'){
      if(next.portDock!==site.id)return failure('You are not docked here.');
      delete next.portDock;
      message='Departed '+site.name+'.';
    }else if(command.type==='port-maintenance'){
      if(next.portDock!==site.id)return failure('Land or dock before requesting service.');
      const service=command.service;
      const quote=F.portService(next,site,service);
      if(quote.error)return failure(quote.error);
      next.cargo.materials[0]-=quote.cost;
      if(service==='refuel')next.fuel=F.capacity(next);
      else next.hullHP=F.modules.stats(next).hull;
      message=service==='refuel'?'Fuel tank filled.':'Hull restored.';
    }else if(command.type==='port-trade'){
      const quantity=command.quantity;
      if(!Number.isInteger(quantity)||quantity<1||quantity>100)return failure('Choose a quantity between 1 and 100.');
      const item=market(next,star,site,ledger,now).find(g=>g.id===command.goods);
      if(!item||!['buy','sell'].includes(command.side))return failure('Select a commodity and trade direction.');
      const buy=command.side==='buy';
      const total=quantity*(buy?item.buy:item.sell);
      if(buy&&(quantity>item.stock||total>wallet(next)||freightUsed(next)+quantity*item.volume>freightLimit(next)))
        return failure('Check local stock, credits and your ship’s freight capacity.');
      if(!buy&&(quantity>item.held||quantity>item.demandUnits))return failure('Check your cargo and remaining market demand.');
      next.credits=wallet(next)+(buy?-total:total);
      next.cargo.goods??={};
      const held=item.held+(buy?quantity:-quantity);
      if(held)next.cargo.goods[item.id]=held;
      else delete next.cargo.goods[item.id];
      ledger={...ledger,[item.id]:{stock:item.stock+(buy?-quantity:quantity),at:now}};
      message=(buy?'Bought ':'Sold ')+quantity+' × '+item.name+' for '+total+' credits.';
    }else if(command.type==='port-passenger-accept'){
      const offer=offers(next,star,site,now).find(item=>item.id===command.offer);
      if(!offer)return failure('That passenger contract is unavailable.');
      if(offer.kind==='prisoners'&&!F.modules.stats(next).shield)return failure('Fit a shield generator before taking a secure transfer.');
      if(F.peopleAboard(next)+offer.people>F.modules.stats(next).people)return failure('Fit additional passenger capacity first.');
      next.passengerGroups.push({...offer,contract:'port',name:offer.destination});
      message=offer.label+' accepted. Destination '+offer.destination+'.';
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
      message='Passengers delivered. Earned '+reward+' credits.';
    }else if(command.type==='port-bounty'){
      const target=next.portBounty;
      if(target){
        if(!next.victories?.includes(target))return failure('Defeat the marked patrol first.');
        next.credits=wallet(next)+95;
        delete next.portBounty;
        shiftStanding(next,site,5);
        message='Patrol bounty paid · 95 credits.';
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
  return {goods,sites,profile,standing,wallet,freightLimit,freightUsed,market,produce,offers,act};
});
