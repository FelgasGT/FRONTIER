'use strict';
const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto');
const {promisify}=require('node:util');
const {Pool}=require('pg');
const F=require('./game/engine.js');
const explorationData=require('./exploration.cjs');
const Social=require('./social.cjs');
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:8,connectionTimeoutMillis:5000,statement_timeout:15000});
pool.on('error',e=>console.error('Database connection interrupted:',e.code||e.name));
const scrypt=promisify(crypto.scrypt), uuid=()=>crypto.randomUUID(), hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const WORLD='frontier-main', SEED='frontier-morrow-v1', GENERATOR=F.catalogVersion;
let preservedSystems=[];
let preservedHumanSignals=[];
let preservedBodySystems=[],preservedAmmoniaSystems=[],preservedEarthlikeSystems=[];
const ENGINE_HASH=hash(['engine.js','logistics.js','modules.js','contracts.js','planner.js'].map(n=>fs.readFileSync(__dirname+'/game/'+n,'utf8')).join('\n'));
const origins=new Set((process.env.ALLOWED_ORIGINS||'http://localhost:8140,http://127.0.0.1:8140').split(','));
const authAttempts=new Map();
function error(status,message){return Object.assign(new Error(message),{status});}
function send(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data));}
async function transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
function fresh(){const s=F.create(SEED);F.logistics.init(s);F.modules.sync(s);s.hullHP=F.modules.stats(s).hull;return s;}
async function body(req){let b='';for await(const chunk of req){b+=chunk;if(Buffer.byteLength(b)>2*1024*1024)throw error(413,'Save or request is too large');}try{return JSON.parse(b||'{}');}catch{throw error(400,'Invalid JSON');}}
function validateTree(v,depth=0,budget={n:0}){if(depth>32||++budget.n>100000)throw error(400,'Save structure is too large');if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>1e15))throw error(400,'Invalid numeric save value');if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){if(['__proto__','constructor','prototype'].includes(k))throw error(400,'Invalid save key');validateTree(x,depth+1,budget);}}
function validateSave(s){validateTree(s);if(!s||s.version!==1||s.seed!==SEED||!Array.isArray(s.visited)||['mined','surveyed','faintScans','investigated'].some(k=>s[k]!==undefined&&(!Array.isArray(s[k])||!s[k].every(v=>typeof v==='string')))||!s.visited.every(x=>typeof x==='string')||!Array.isArray(s.resources)||s.resources.length!==3||s.resources.some(x=>!Number.isFinite(x)||x<0||x>1e8)||!Number.isInteger(s.tank)||s.tank<0||s.tank>=F.tanks.length)throw error(400,'This save does not match the shared universe or supported save format');if(!F.recordAt(SEED,s.location))throw error(400,'Save location is invalid');}
function cookie(req){const m=(req.headers.cookie||'').match(/(?:^|;\s*)frontier_session=([a-f0-9]{64})(?:;|$)/);return m?.[1];}
async function auth(req){const token=cookie(req);if(!token)throw error(401,'Sign in to your pilot');const r=await pool.query('SELECT u.id,u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[hash(token)]);if(!r.rowCount)throw error(401,'Session expired. Sign in again');return r.rows[0];}
async function lockPlayer(c,user){await c.query('SELECT id FROM worlds WHERE id=$1 FOR UPDATE',[WORLD]);const r=await c.query('SELECT * FROM players WHERE user_id=$1 AND world_id=$2 FOR UPDATE',[user.id,WORLD]);if(!r.rowCount)throw error(404,'Pilot not found');return r.rows[0];}
async function hydrate(c,p){const s=structuredClone(p.state);for(const id of Object.keys(s.deepScans??{})){if(s.deepScans[id]==='Black dwarf')s.deepScans[id]='White dwarf';}if(p.active_base_id){const b=(await c.query('SELECT * FROM bases WHERE id=$1 FOR UPDATE',[p.active_base_id])).rows[0];if(!b||b.owner_player_id!==p.id)throw error(403,'Base access denied');s.home={...b.data,docked:!!s.homeDocked};}const salvage=await c.query('SELECT system_id,mined_at FROM world_salvage WHERE world_id=$1',[WORLD]);s.sharedSalvage=Object.fromEntries(salvage.rows.map(x=>[x.system_id,Number(x.mined_at)]));const market=await c.query('SELECT offer_id,ready_at FROM world_market WHERE world_id=$1',[WORLD]);s.sharedMarket=Object.fromEntries(market.rows.map(x=>[x.offer_id,Number(x.ready_at)]));Ports.mergeTradeMaterials(s.cargo);for(const ship of s.home?.ships??[])Ports.mergeTradeMaterials(ship.cargo);return F.logistics.init(s);}
function balances(s){return structuredClone({resources:s.resources,credits:Ports.wallet(s),cargo:s.cargo||null,baseStock:s.home?.stock||null,factoryStock:s.home?.factoryStock||null});}
async function system(c,p,id,arrival=false){
 const old=await c.query('SELECT data FROM systems WHERE world_id=$1 AND system_id=$2',[WORLD,id]);
 if(old.rowCount){
  if(arrival)await c.query('UPDATE systems SET first_discovered_by=$3 WHERE world_id=$1 AND system_id=$2 AND first_discovered_by IS NULL',[WORLD,id,p.id]);
  return old.rows[0].data;
 }
 const record=F.recordAt(SEED,id);
 if(!record)throw error(400,'Unknown system');
 const data=F.generateSystem(SEED,record);
 await c.query('INSERT INTO systems(world_id,system_id,generator_version,data,first_seen_by,first_discovered_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[WORLD,id,GENERATOR,data,p.id,arrival?p.id:null]);
 return data;
}
async function nameHomeSystem(c,p,s,command){
 if(!p.active_base_id||s.home?.system!==command.target)throw error(403,'Only a homebase owner can name their system.');
 const name=typeof command.name==='string'?command.name.normalize('NFKC').trim().replace(/ +/g,' '):'';
 if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'\-]{1,39}$/u.test(name))throw error(400,'Enter a 2–40 character name using letters, numbers, spaces, apostrophes, periods, or hyphens.');
 await system(c,p,command.target);
 const saved=await c.query(
  'UPDATE systems SET custom_name=$3,named_by_base=$4 WHERE world_id=$1 AND system_id=$2 AND (named_by_base IS NULL OR named_by_base=$4)',
  [WORLD,command.target,name,p.active_base_id]
 );
 if(!saved.rowCount)throw error(409,'Another homebase already named this system.');
 return {state:s,message:'System named '+name+'.'};
}
const cometAt=require('./game/comets.js');
function sampleComet(state,command){
 if(!F.surveys(state).includes(state.location))return {error:'Survey this system before approaching the comet.'};
 if(state.cometSamples?.includes(state.location))return {error:'You already collected a sample from this comet.'};
 if(state.scoop||F.logistics.docked(state))return {error:'Return to flight before sampling the comet.'};
 const record=F.recordAt(state.seed,state.location);
 const comet=record&&cometAt(F,state.seed,record);
 const frequency=command.frequency;
 const band=Number.isFinite(frequency)&&comet?.bands.find(band=>band.concentration>=.20&&Math.abs(frequency-band.center)<2);
 if(!band)return {error:'Tune the receiver to a detectable deposit.'};
 const next=structuredClone(state);
 F.logistics.init(next);
 F.logistics.advance(next,Date.now());
 F.modules.sync(next);
 const issue=F.logistics.cargoError(next,band.reward);
 if(issue)return {error:issue};
 const commodity=Ports.goods.find(item=>item.name===band.mineral);
 if(commodity&&Ports.freightUsed(next)+commodity.volume<=Ports.freightLimit(next)){
  next.cargo.goods??={};
  next.cargo.goods[commodity.id]=(next.cargo.goods[commodity.id]??0)+1;
 }
 F.logistics.addCargo(next,band.reward);
 next.cometSamples=[...(next.cometSamples??[]),state.location];
 return {state:next,message:'Collected a comet sample · '+band.mineral+'.'};
}
// Cockpit combat runs in the client; the server applies its single outcome.
function combatResolve(state,command){
 if(!state.battle)return {error:'No active engagement.'};
 const outcome=command.outcome;
 if(!['victory','retreat','defeat'].includes(outcome))return {error:'Unknown engagement outcome.'};
 const enemy=F.opponents[state.battle.enemy];
 if(!enemy)return {error:'Unknown patrol.'};
 const next=structuredClone(state);
 F.logistics.init(next);
 F.logistics.advance(next,Date.now());
 F.modules.sync(next);
 next.victories??=[];
 next.cargoDrops??={};
 const reported=Number.isInteger(command.hull)?command.hull:1;
 next.hullHP=outcome==='defeat'?1:Math.max(1,Math.min(state.battle.hull,reported));
 const absorbed=Number.isInteger(command.absorbed)?Math.max(0,Math.min(500,command.absorbed)):0;
 next.shieldAbsorbed=(next.shieldAbsorbed||0)+absorbed;
 // Ammunition can only go down in a fight; restocking happens at homebase or a port.
 const held=F.modules.ammoOf(state);
 next.ammo={...(state.ammo??{})};
 for(const [type,count] of Object.entries(held)){
  const left=command.ammo?.[type];
  next.ammo[type]=Number.isInteger(left)?Math.max(0,Math.min(count,left)):count;
 }
 next.battle=null;
 let message;
 if(outcome==='victory'){
  const spoils=Career.has(state,'warlord')?enemy.reward.map(n=>Math.ceil(n*1.5)):enemy.reward;
  const overflow=F.logistics.cargoError(next,spoils);
  if(overflow)next.cargoDrops[next.location]=spoils;
  else F.logistics.addCargo(next,spoils);
  if(!next.victories.includes(next.location))next.victories.push(next.location);
  message=overflow?'Patrol defeated. Its cargo remains here until you have space.':
   'Patrol defeated. Loaded '+spoils.map((amount,i)=>amount?amount+' '+F.resources[i].toLowerCase():'').filter(Boolean).join(', ')+'.';
 }else if(outcome==='defeat')message='Emergency disengagement with 1 hull. Land at homebase for repairs.';
 else message='Disengaged. The patrol remains in the system.';
 next.log=[{text:message,kind:'combat'},...(next.log||[])].slice(0,60);
 return {state:next,message};
}
function debugSetFuel(state,command){
 if(!F.debugMode(state))return {error:'Enable Debug Mode before editing fuel.'};
 if(state.scoop||state.interstice||state.battle)return {error:'Finish the current flight action first.'};
 const fuel=command.fuel,capacity=F.capacity(state);
 if(!Number.isFinite(fuel)||fuel<0||fuel>capacity)return {error:'Enter an amount between 0 and '+capacity+' fuel.'};
 return {state:{...state,fuel},message:'Fuel set to '+fuel+'.'};
}
function debugInterstice(state){
 if(!F.debugMode(state))return {error:'Enable Debug Mode before teleporting.'};
 if(state.interstice||state.scoop||state.battle)return {error:'Finish the current flight action first.'};
 const point=F.worldPoint(F.originFor(state));
 return {state:{...state,interstice:{target:state.location,x:point.x,y:point.y,debug:true}},message:'Teleported to In-Between.'};
}
function nameBookmark(state,command){
 if(!F.bookmarks(state).includes(command.target))return {error:'Save this system before naming its bookmark.'};
 if(typeof command.name!=='string')return {error:'Enter a bookmark name.'};
 const name=command.name.normalize('NFKC').trim();
 if(name.length>48||/\p{C}/u.test(name))return {error:'Use up to 48 characters without control characters.'};
 const labels={...state.bookmarkNames};
 if(name)labels[command.target]=name;
 else delete labels[command.target];
 return {state:{...state,bookmarkNames:labels},message:name?'Bookmark renamed.':'Bookmark name reset.'};
}
async function persist(c,p,s,action,before){const stored=structuredClone(s);if(s.home){const data=structuredClone(s.home);stored.homeDocked=!!data.docked;delete data.docked;data.owner=p.id;data.groupId=null;const planet=String(data.planetId??data.planet??'home');if(p.active_base_id){await c.query('UPDATE bases SET data=$1,revision=revision+1 WHERE id=$2 AND owner_player_id=$3',[data,p.active_base_id,p.id]);}else{p.active_base_id=uuid();try{await c.query('INSERT INTO bases(id,world_id,owner_player_id,system_id,planet_key,data) VALUES($1,$2,$3,$4,$5,$6)',[p.active_base_id,WORLD,p.id,data.system,planet,data]);}catch(e){if(e.code==='23505')throw error(409,'Another base already occupies this planet');throw e;}}}delete stored.home;delete stored.sharedSalvage;delete stored.sharedMarket;delete stored.clan;p.revision++;p.state=stored;await c.query('UPDATE players SET state=$1,revision=$2,active_base_id=$3,updated_at=now() WHERE id=$4',[stored,p.revision,p.active_base_id,p.id]);const after=balances(s);if(JSON.stringify(before)!==JSON.stringify(after))await c.query('INSERT INTO economy_ledger(world_id,player_id,action,balances_before,balances_after) VALUES($1,$2,$3,$4,$5)',[WORLD,p.id,action,before,after]);}
const Ports=require('./game/ports.js')(F);
const Career=require('./game/career.js')(F);
const Rings=require('./game/rings.js')(F);
function ringExtraction(state,star,command,now){
 if(state.scoop||state.battle||state.interstice||state.portDock||state.home?.docked||!F.surveys(state).includes(star.id))
  return {error:'Survey the system and return to flight before extracting.'};
 const tool=F.modules.miningTool(state);
 let id,materials;
 if(command.target==='belt'){
  if(Rings.withRareStellarDisk(star).disk!=='asteroid-belt')return {error:'This system has no prospectable asteroid belt.'};
  if(!tool)return {error:'Fit a Mining Laser or Large Mining Drill first.'};
  id=star.id+'/ring-disk';
  materials=['Rocky'];
 }else{
  const index=Number(command.index);
  if(!Number.isInteger(index)||index<0||index>=star.planets.length)return {error:'Select a planetary ring.'};
  const planet=star.planets[index];
  const kind=Rings.visiblePlanetRings(planet.rings,planet.name,planet.type);
  if(!kind)return {error:'This planet has no prospectable rings.'};
  id=star.id+'/ring-body-'+index;
  materials=Rings.ringBandLayout(kind,planet.name,planet.type).map(band=>band.material);
 }
 const bands=materials.flatMap(material=>Rings.ringScanBands(id,material));
 const hit=Number.isFinite(command.frequency)&&bands.find(band=>band.concentration>0&&Math.abs(command.frequency-band.center)<=1.6);
 if(!hit)return {error:'Tune to a mineral peak before extracting.'};
 const item=Ports.goods.find(g=>g.name===hit.mineral);
 const key=id+'/'+item.id;
 if((state.ringExtraction?.[key]??0)>now)return {error:'This pocket is depleted. Look for another seam.'};
 const free=Math.max(0,Ports.freightLimit(state)-Ports.freightUsed(state));
 const yieldUnits=Math.max(1,Math.floor(hit.concentration*6));
 const count=Math.min(Math.floor(free/item.volume),(Career.has(state,'rich-veins')?Math.ceil(yieldUnits*1.15):yieldUnits)+(Career.has(state,'clean-cuts')?1:0)+(tool?.miningYield??0));
 if(!count)return {error:'Your freight hold is full.'};
 const next=structuredClone(state);
 F.logistics.init(next);
 next.cargo.goods??={};
 next.cargo.goods[item.id]=(next.cargo.goods[item.id]??0)+count;
 next.ringExtraction=Object.fromEntries(Object.entries(next.ringExtraction??{}).filter(([,until])=>until>now));
 next.ringExtraction[key]=now+3600000;
 const message='Extracted '+count+' × '+item.name+'.';
 next.log=[{text:message,kind:'discovery'},...next.log].slice(0,60);
 return {state:next,message};
}
function investigateMirror(state){
 const mission=state.mirrorMission;
 if(!mission||mission.stage>=2)return {error:'There is no active Mirror-Flare investigation.'};
 const local=F.recordAt(state.seed,state.location);
 if(!local||!F.surveys(state).includes(local.id))return {error:'Complete the system survey first.'};
 if(mission.stage===0&&local.id!==mission.system)return {error:'Return to the sighting system to recover the trace.'};
 if(mission.stage===1&&(local.id===mission.system||!['Pulsar','Neutron star'].includes(local.type)))
  return {error:'Find and survey a different neutron star or pulsar for comparison.'};
 const next=structuredClone(state);
 next.mirrorMission.stage++;
 if(next.mirrorMission.stage===2)next.mirrorMission.comparison=local.id;
 const message=next.mirrorMission.stage===1?'Recovered the inverted trace. Compare it at another neutron star or pulsar.':
  'Comparison logged. The second star pulses normally. The inversion may belong to a different sky.';
 next.log=[{text:message,kind:'discovery'},...next.log].slice(0,60);
 return {state:next,message};
}
async function portLedger(c,location){
 const result=await c.query('SELECT inventory FROM port_markets WHERE world_id=$1 AND system_id=$2',[WORLD,location]);
 return result.rows[0]?.inventory??{};
}
async function writePortLedger(c,location,inventory){
 await c.query('INSERT INTO port_markets(world_id,system_id,inventory) VALUES($1,$2,$3) ON CONFLICT(world_id,system_id) DO UPDATE SET inventory=excluded.inventory',[WORLD,location,inventory]);
}
async function marketPrices(c){
 const {rows}=await c.query('SELECT item_id,base_price FROM economy_prices WHERE world_id=$1',[WORLD]);
 return Object.fromEntries(rows.map(row=>[row.item_id,row.base_price]));
}
async function setMarketPrice(c,state,command){
 if(!F.debugMode(state))return {error:'Enable Debug Mode to edit base prices.'};
 const item=Ports.goods.find(g=>g.id===command.goods);
 if(!item||!Number.isSafeInteger(command.price)||command.price<1||command.price>10000)
  return {error:'Enter a whole base price between 1 and 10,000 Mr.'};
 const prices=await marketPrices(c);
 if((prices[item.id]??item.base)!==command.expected)return {error:'The shared base price changed. Refresh the economy and try again.'};
 if(command.price===item.base)await c.query('DELETE FROM economy_prices WHERE world_id=$1 AND item_id=$2',[WORLD,item.id]);
 else await c.query('INSERT INTO economy_prices(world_id,item_id,base_price) VALUES($1,$2,$3) ON CONFLICT(world_id,item_id) DO UPDATE SET base_price=excluded.base_price',[WORLD,item.id,command.price]);
 return {state,message:item.name+' base price updated to '+command.price+' Mr.'};
}
async function economyOverview(c,state,target){
 const known=F.surveys(state);
 if(target&&!known.includes(target))throw error(404,'Survey this system before requesting its market data.');
 const ids=target?[target]:known;
 const {rows}=await c.query(`SELECT s.data,s.custom_name,m.inventory FROM systems s
  LEFT JOIN port_markets m ON m.world_id=s.world_id AND m.system_id=s.system_id
  WHERE s.world_id=$1 AND s.system_id=ANY($2::text[])`,[WORLD,ids]);
 const prices=await marketPrices(c);
 const now=Date.now();
 const markets=rows.map(({data:star,custom_name,inventory})=>{
  const site=Ports.sites(state.seed,star)[0];
  const name=custom_name??star.name;
  if(!site)return {id:star.id,name,market:false};
  const ledger=Ports.produce(state,star,site,inventory??{},now);
  const items=Ports.market(state,star,site,ledger,now,prices);
  const profile=Ports.profile(star,site);
  return {id:star.id,name,market:true,...profile,port:site.name,standing:Ports.standing(state,site),...Ports.marketBudget(star,site,ledger,now),
   imports:items.filter(g=>g.demand&&g.demandUnits>0).slice(0,4).map(g=>g.name),
   exports:items.filter(g=>g.supply&&g.stock>0).slice(0,4).map(g=>g.name),...(target?{items}:{})};
 });
 return {markets,prices:Ports.priceBook(prices),debug:F.debugMode(state)};
}
const freightReserve=4;
async function dispatchFreight(c,state,origin,command,ledger,now,prices){
 const issue=message=>({error:message});
 if(!state.home||state.home.system!==origin.id||state.home.docked||state.battle||state.scoop)
  return issue('Hail a port in your homebase system to dispatch a garage ship.');
 const site=Ports.sites(state.seed,origin).find(item=>item.id===command.site);
 if(!site||Ports.standing(state,site)<=-25)return issue('This origin port is unavailable.');
 const ship=state.home.ships.find(item=>item.id===command.ship);
 if(!ship||ship.id===state.activeShip||state.home.routes?.some(route=>route.ships?.includes(ship.id)))return issue('Choose an idle garage ship.');
 if(state.freightRuns?.some(run=>run.ship===command.ship))return issue('That ship already has a freight run.');
 const destination=F.recordAt(state.seed,command.destination);
 if(!destination||destination.id===origin.id||!F.surveys(state).includes(destination.id))
  return issue('Choose a different surveyed destination.');
 const address=F.address(destination.id);
 if(address.galaxy!==state.galaxy||address.sector!==state.sector)return issue('Choose a destination in this chart.');
 const arrival=F.generateSystem(state.seed,destination);
 if(!Ports.sites(state.seed,arrival).length)return issue('There is no market at the destination.');
 const ly=F.navigationDistance(origin,destination);
 const eligibility=F.logistics.routeEligibility(state,{leg:ly},ship);
 if(eligibility)return issue(eligibility);
 const fuel=Math.ceil(ly*.56)+2;
 const input=Ports.market(state,origin,site,ledger,now,prices).find(item=>item.id===command.goods);
 const limits=[command.quantity,command.buyLimit,command.sellLimit];
 if(!input||limits.some(n=>!Number.isSafeInteger(n)||n<1||n>10000)||command.quantity>100)
  return issue('Enter a commodity, quantity and valid price limits.');
 const qty=command.quantity, cost=qty*input.buy;
 if(input.buy>command.buyLimit||qty>input.stock||cost>Ports.wallet(state)||
   Ports.freightUsed(ship)+qty*input.volume>Ports.freightLimit({...ship,career:state.career})||!Number.isFinite(ship.fuel)||ship.fuel<2*fuel+freightReserve)
  return issue('Check price limit, origin stock, Morrows, fitted freight space and round-trip fuel reserve.');
 if(Number(input.id)<3&&(ship.cargo?.materials?.[Number(input.id)]??0)+qty>F.modules.stats(ship).limits[Number(input.id)])
  return issue('That ship cannot carry this many construction materials.');
 const next=structuredClone(state);
 next.credits=Ports.wallet(state)-cost;
 next.home.ships.find(item=>item.id===ship.id).fuel-=2*fuel;
 next.freightRuns=[...(next.freightRuns??[]),{ship:ship.id,goods:input.id,quantity:qty,origin:origin.id,destination:destination.id,
  sellLimit:command.sellLimit,cost,fuelValue:Ports.fuelCharge(2*fuel),arrives:now+Math.round(Math.max(30000,Math.round(ly*6500))*(Career.has(state,'express-freight')?.75:1))}];
 await writePortLedger(c,origin.id,Ports.changeBudget(origin,site,{...ledger,[input.id]:{stock:input.stock-qty,at:now}},now,cost));
 return {state:next,message:'Freight dispatched to '+destination.name+'.'};
}
async function settleFreight(c,p,state,now){
 const due=(state.freightRuns??[]).filter(run=>run.arrives<=now).sort((a,b)=>a.arrives-b.arrives);
 if(!due.length)return false;
 const prices=await marketPrices(c);
 for(const run of due){
  const destination=await system(c,p,run.destination);
  const site=Ports.sites(state.seed,destination)[0];
  const input=await portLedger(c,run.destination);
  const ledger=site?Ports.produce(state,destination,site,input,now):input;
  const row=site&&Ports.market(state,destination,site,ledger,now,prices).find(item=>item.id===run.goods);
  const ship=state.home?.ships.find(item=>item.id===run.ship);
  if(!ship)continue;
  const sold=row&&row.sell>=run.sellLimit&&Ports.standing(state,site)>-25
   ?Math.min(row.demandUnits,row.affordableUnits,run.quantity):0;
  const revenue=sold*(row?.sell??0);
  if(sold){
   await writePortLedger(c,destination.id,Ports.changeBudget(destination,site,{...ledger,[run.goods]:{stock:row.stock+sold,at:now}},now,-revenue));
   state.credits=Ports.wallet(state)+revenue;
   Career.grant(state,'trade',Math.floor(revenue/10)+10);
  }
  const remainder=run.quantity-sold;
  if(remainder){
   ship.cargo??={items:{},materials:[0,0,0]};
   Ports.changeGoods(ship.cargo,run.goods,remainder);
  }
  const name=Ports.goods.find(item=>item.id===run.goods).name;
  const fuelValue=run.fuelValue??0;
  const net=revenue-run.cost-fuelValue;
  state.freightReports=[{destination:destination.name,commodity:name,sold,remainder,revenue,cargoCost:run.cost,fuelValue,net},...(state.freightReports??[])].slice(0,12);
  const report=ship.name+' returned from '+destination.name+' · sold '+sold+' × '+name+' for '+revenue+' Mr · net '+net+' Mr'+
   (remainder?' · '+remainder+' unsold units aboard.':'.');
  state.log=[{text:report,kind:'trade'},...state.log].slice(0,60);
 }
 if(due.length)state.freightRuns=state.freightRuns.filter(run=>!due.includes(run));
 return due.length>0;
}
async function portCommand(c,p,state,command){
 const now=Date.now();
 const here=await system(c,p,state.location);
 const input=await portLedger(c,state.location);
 const local=Ports.sites(state.seed,here).find(site=>site.id===command.site);
 const ledger=local?Ports.produce(state,here,local,input,now):input;
 const prices=await marketPrices(c);
 if(command.type==='port-freight-dispatch')return dispatchFreight(c,state,here,command,ledger,now,prices);
 const result=Ports.act(state,here,command,ledger,now,prices);
 if(!result.error&&command.type==='port-trade')await c.query(
   'INSERT INTO port_markets(world_id,system_id,inventory) VALUES($1,$2,$3) ON CONFLICT(world_id,system_id) DO UPDATE SET inventory=excluded.inventory',
   [WORLD,state.location,result.ledger]);
 return result;
}
// ---------- Clan bases and system ownership ----------
const Clan=require('./game/clanbase.js')(F);
async function clanMembership(c,user,lock=false){
 const r=await c.query(`SELECT m.role,m.permissions,c.id,c.name,c.owner_id FROM social_clan_members m JOIN social_clans c
   ON c.world_id=m.world_id AND c.id=m.clan_id WHERE m.world_id=$1 AND m.user_id=$2`+(lock?' FOR UPDATE OF c':''),[WORLD,user.id]);
 const m=r.rows[0];
 return m?{clan:{id:m.id,name:m.name},member:{role:m.role,permissions:m.permissions||{},leader:m.owner_id===user.id,pilot:user.username}}:null;
}
async function clanBaseRow(c,clanId){
 const r=await c.query('SELECT id,data FROM bases WHERE world_id=$1 AND clan_id=$2 FOR UPDATE',[WORLD,clanId]);
 if(!r.rows[0])return null;
 const base={...r.rows[0].data,id:r.rows[0].id};
 base.clanLevel=(await clanStanding(c,clanId,base)).level;
 return base;
}
// Clan level comes from the members' careers and the base itself; clan perks read base.clanLevel.
async function clanStanding(c,clanId,base){
 const r=await c.query(`SELECT p.state->'career'->'xp' AS xp FROM social_clan_members m JOIN players p ON p.user_id=m.user_id AND p.world_id=m.world_id
   WHERE m.world_id=$1 AND m.clan_id=$2`,[WORLD,clanId]);
 return Career.clanSummary(r.rows.map(row=>row.xp),base);
}
const storedBase=base=>{const data=structuredClone(base);delete data.id;delete data.docked;delete data.pendingLedger;return data;};
// Raid outcomes are written to the clan ledger without a pilot.
async function flushClanLedger(c,clanId,base){
 for(const entry of base?.pendingLedger||[])await c.query('INSERT INTO clan_ledger(world_id,clan_id,user_id,action,delta) VALUES($1,$2,NULL,$3,$4)',[WORLD,clanId,entry.action,entry.delta]);
 if(base)delete base.pendingLedger;
}
async function clanRaidKill(c,user,raidId,veteran=false){
 const found=await clanMembership(c,user,true);
 if(!found)return false;
 const base=await clanBaseRow(c,found.clan.id);
 if(!base||!Clan.raidKill(base,raidId,veteran))return false;
 await c.query('UPDATE bases SET data=$1,revision=revision+1 WHERE id=$2',[storedBase(base),base.id]);
 return true;
}
async function systemOwner(c,id){
 const r=await c.query(`SELECT s.owner_player_id,s.owner_clan_id,u.username AS pilot,sc.name AS clan FROM systems s
   LEFT JOIN players p ON p.id=s.owner_player_id LEFT JOIN users u ON u.id=p.user_id
   LEFT JOIN social_clans sc ON sc.world_id=s.world_id AND sc.id=s.owner_clan_id WHERE s.world_id=$1 AND s.system_id=$2`,[WORLD,id]);
 return r.rows[0]??{};
}
// One founder per system: the first pilot or clan to found a base there owns it.
async function foundingCheck(c,p,s){
 if(Clan.neutral(SEED,s.location))return '';
 await system(c,p,s.location);
 await c.query('SELECT system_id FROM systems WHERE world_id=$1 AND system_id=$2 FOR UPDATE',[WORLD,s.location]);
 const owner=await systemOwner(c,s.location);
 if(owner.owner_clan_id)return 'This system belongs to the clan '+(owner.clan||'that claimed it')+'.';
 if(owner.owner_player_id&&owner.owner_player_id!==p.id)return 'This system was founded by '+(owner.pilot||'another pilot')+'. One founder per system.';
 return '';
}
async function clanCommand(c,p,s,user,command){
 const found=await clanMembership(c,user,true);
 if(!found)return {error:'Join a clan first.'};
 const {clan,member}=found;
 const base=await clanBaseRow(c,clan.id);
 const now=Date.now(),ctx={};
 if(base)Clan.advance(s,base,now);
 if(command.type==='clan-base-found'){
  ctx.members=Number((await c.query('SELECT count(*) FROM social_clan_members WHERE world_id=$1 AND clan_id=$2',[WORLD,clan.id])).rows[0].count);
  ctx.baseId=uuid();
  const quote=Clan.foundQuote(s,{...clan,base},member,ctx);
  if(quote)return {error:quote};
  await system(c,p,s.location);
  await c.query('SELECT system_id FROM systems WHERE world_id=$1 AND system_id=$2 FOR UPDATE',[WORLD,s.location]);
  const owner=await systemOwner(c,s.location);
  if(owner.owner_clan_id)return {error:'This system already belongs to the clan '+(owner.clan||'that claimed it')+'.'};
  if(owner.owner_player_id&&owner.owner_player_id!==p.id)return {error:'This system was founded by '+(owner.pilot||'another pilot')+'. Found the clan base in an unowned system or one you founded.'};
  const outsiders=await c.query(`SELECT count(*) FROM bases b JOIN players pl ON pl.id=b.owner_player_id
    LEFT JOIN social_clan_members m ON m.world_id=b.world_id AND m.user_id=pl.user_id AND m.clan_id=$3
    WHERE b.world_id=$1 AND b.system_id=$2 AND b.clan_id IS NULL AND m.user_id IS NULL`,[WORLD,s.location,clan.id]);
  if(Number(outsiders.rows[0].count))return {error:'Pilots outside the clan have bases in this system.'};
 }
 const result=Clan.act({state:s,base,member,clan,command,ctx,now});
 if(result.error)return result;
 if(result.base)await flushClanLedger(c,clan.id,result.base);
 if(command.type==='clan-base-found'){
  try{await c.query('INSERT INTO bases(id,world_id,owner_player_id,clan_id,system_id,planet_key,data) VALUES($1,$2,$3,$4,$5,$6,$7)',
   [result.base.id,WORLD,p.id,clan.id,result.base.system,result.base.planet,storedBase(result.base)]);}
  catch(e){if(e.code==='23505')throw error(409,'Another base already occupies this planet');throw e;}
  await c.query('UPDATE systems SET owner_clan_id=$3,owner_player_id=NULL,claimed_at=now() WHERE world_id=$1 AND system_id=$2',[WORLD,result.base.system,clan.id]);
 }else if(result.base)await c.query('UPDATE bases SET data=$1,revision=revision+1 WHERE id=$2',[storedBase(result.base),result.base.id]);
 for(const entry of result.ledger||[])await c.query('INSERT INTO clan_ledger(world_id,clan_id,user_id,action,delta) VALUES($1,$2,$3,$4,$5)',[WORLD,clan.id,user.id,entry.action,entry.delta]);
 return {state:result.state,message:result.message};
}
// Read-only clan view sent with every state payload. Advances clan base jobs on the way.
async function clanView(c,s,user){
 const found=await clanMembership(c,user);
 if(!found)return null;
 const {clan,member}=found;
 const base=await clanBaseRow(c,clan.id);
 if(base&&Clan.advance(s,base,Date.now())){await flushClanLedger(c,clan.id,base);await c.query('UPDATE bases SET data=$1,revision=revision+1 WHERE id=$2',[storedBase(base),base.id]);}
 const members=Number((await c.query('SELECT count(*) FROM social_clan_members WHERE world_id=$1 AND clan_id=$2',[WORLD,clan.id])).rows[0].count);
 const ledger=base?(await c.query(`SELECT u.username AS pilot,l.action,l.delta,l.created_at AS at FROM clan_ledger l LEFT JOIN users u ON u.id=l.user_id
   WHERE l.world_id=$1 AND l.clan_id=$2 ORDER BY l.id DESC LIMIT 15`,[WORLD,clan.id])).rows:[];
 return {id:clan.id,name:clan.name,leader:member.leader,role:Clan.roleOf(member),perms:Clan.effective(member),members,base,ledger};
}
const firstRuin=star=>star?.planets.find(body=>body.type==='Anomalous / Ruin');
function surveyRuin(state,star){
 const mission=state.ruinMission;
 if(!mission||mission.logged||mission.system!==star.id||!F.surveys(state).includes(star.id))
  return {error:'Visit and survey your first anomalous world to archive the reading.'};
 const planet=star.planets.find(body=>body.name===mission.planet&&body.type==='Anomalous / Ruin');
 if(!planet)return {error:'The original survey target could not be found.'};
 const message='Archived the anomaly survey at '+planet.name+'. Its origin is unknown.';
 return {state:{...state,ruinMission:{...mission,logged:true},log:[{text:message,kind:'discovery'},...state.log].slice(0,60)},message};
}
async function payload(c,p,s,user){
 const rawMarket=await portLedger(c,s.location);
 const record=F.recordAt(s.seed,s.location);
 const local=record&&F.surveys(s).includes(record.id)?Ports.sites(s.seed,F.generateSystem(s.seed,record))[0]:null;
 s={...s,marketPrices:await marketPrices(c),portMarket:local?Ports.produce(s,record,local,rawMarket,Date.now()):rawMarket,clan:await clanView(c,s,user)};
 const records=await c.query('SELECT system_id,data FROM systems WHERE world_id=$1 AND system_id=ANY($2::text[])',[WORLD,F.surveys(s)]);
 const first=await c.query('SELECT system_id FROM systems WHERE world_id=$1 AND first_discovered_by=$2',[WORLD,p.id]);
 const names=await c.query('SELECT system_id AS id,custom_name AS name,COALESCE(named_by_base=$2,false) AS "namedByYou" FROM systems WHERE world_id=$1 AND custom_name IS NOT NULL ORDER BY system_id',[WORLD,p.active_base_id]);
 const firstDiscoveries=first.rows.map(row=>row.system_id);
 const systems=records.rows.map(({data})=>({...F.withStellarDiameters(data),
  planets:F.withPlanetaryBodies(SEED,data.id,data.planets),
  encounter:F.activityEncounter(SEED,data)??data.encounter,
  signals:F.filterHumanSignals(SEED,data,data.signals)
 }));
 return {state:s,serverNow:Date.now(),fleet:F.logistics.fleet(s),revision:p.revision,pilot:user.username,canImport:!p.started&&!p.imported_at,world:{id:WORLD,seed:SEED,generatorVersion:GENERATOR,engineHash:ENGINE_HASH,preservedSystems,preservedHumanSignals,preservedBodySystems,preservedAmmoniaSystems,preservedEarthlikeSystems},systems,firstDiscoveries,systemNames:names.rows,exploration:explorationData(s,systems)};
}
async function login(req,res,data,register){const name=String(data.username||'').trim().toLowerCase(),password=String(data.password||'');if(!/^[a-z0-9_.-]{3,32}$/.test(name)||password.length<8||password.length>128)throw error(400,'Use a 3–32 character pilot name and a password of at least 8 characters');const key=(req.headers['x-real-ip']||req.socket.remoteAddress)+':'+name;const now=Date.now();const a=authAttempts.get(key)||{count:0,time:now};if(now-a.time>900000){a.count=0;a.time=now;}if(++a.count>15)throw error(429,'Too many attempts. Try again later');if(authAttempts.size>2000)authAttempts.clear();authAttempts.set(key,a);let user;
 if(register){const salt=crypto.randomBytes(16).toString('hex'),derived=(await scrypt(password,salt,64)).toString('hex');user=await transaction(async c=>{const u={id:uuid(),username:name};try{await c.query('INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)',[u.id,name,salt+':'+derived]);}catch(e){if(e.code==='23505')throw error(409,'Pilot name already exists');throw e;}await c.query('INSERT INTO players(id,user_id,world_id,state) VALUES($1,$2,$3,$4)',[uuid(),u.id,WORLD,fresh()]);return u;});}
 else {const r=await pool.query('SELECT * FROM users WHERE username=$1',[name]);const parts=(r.rows[0]?.password_hash||'00:'+''.padEnd(128,'0')).split(':');const candidate=await scrypt(password,parts[0],64);if(!r.rowCount||!crypto.timingSafeEqual(candidate,Buffer.from(parts[1],'hex')))throw error(401,'Pilot name or password is incorrect');user=r.rows[0];}
 const token=crypto.randomBytes(32).toString('hex');await pool.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval \'30 days\')',[hash(token),user.id]);authAttempts.delete(key);send(res,200,{pilot:user.username},{'Set-Cookie':'frontier_session='+token+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age=2592000'});
}
const mirrorTestSystem='0:0:215978:10';
const lightEaterTestSystem='0:0:209978:3';
function rollInterstice(command){
 if(['jump','debug-teleport'].includes(command.type)&&command.target===lightEaterTestSystem)return 'forced';
 return ['jump','route'].includes(command.type)&&command.target!==mirrorTestSystem&&crypto.randomInt(10000)===0;
}
async function route(req,res){const url=new URL(req.url,'http://api'),path=url.pathname;if(req.method!=='GET'){if(req.headers['x-frontier-csrf']!=='1'||!String(req.headers['content-type']).startsWith('application/json')||(req.headers.origin&&!origins.has(req.headers.origin)))throw error(403,'Request origin rejected');}
 if(path==='/api/health'&&req.method==='GET'){await pool.query('SELECT 1');return send(res,200,{ok:true});}
 if(['/api/auth/register','/api/auth/login'].includes(path)&&req.method==='POST')return login(req,res,await body(req),path.endsWith('register'));
 const user=await auth(req);
 if(path==='/api/social'&&req.method==='GET')return send(res,200,await Social.status(pool,WORLD,user));
 if(path==='/api/social'&&req.method==='POST'){
  const action=await body(req);
  return send(res,200,await transaction(c=>Social.run(c,WORLD,user,action,error)));
 }
 if(path==='/api/auth/logout'&&req.method==='POST'){await pool.query('DELETE FROM sessions WHERE token_hash=$1',[hash(cookie(req))]);return send(res,200,{ok:true},{'Set-Cookie':'frontier_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0'});}
 if(path==='/api/economy'&&req.method==='GET')return send(res,200,await transaction(async c=>{
  const {rows:[pilot]}=await c.query('SELECT state FROM players WHERE user_id=$1 AND world_id=$2',[user.id,WORLD]);
  if(!pilot)throw error(404,'Pilot not found');
  return economyOverview(c,pilot.state,url.searchParams.get('system'));
 }));
 if(path==='/api/catalogue'&&req.method==='GET')return send(res,200,{hulls:F.logistics.hulls.map((hull,index)=>({...hull,index})).filter(Boolean),modules:F.modules.blueprints,gridColumns:4});
 if(path==='/api/system-discovery'&&req.method==='GET'){
  const id=url.searchParams.get('id');
  if(!F.recordAt(SEED,id))throw error(404,'System not found');
  const result=await pool.query(`SELECT u.username,p.state->'career'->'xp'->>'exploration' AS xp FROM systems s JOIN players p ON p.id=s.first_discovered_by JOIN users u ON u.id=p.user_id WHERE s.world_id=$1 AND s.system_id=$2`,[WORLD,id]);
  const owners=await pool.query(`SELECT DISTINCT u.username FROM bases b JOIN players p ON p.id=b.owner_player_id
    JOIN users u ON u.id=p.user_id WHERE b.world_id=$1 AND b.system_id=$2 AND b.clan_id IS NULL ORDER BY u.username`,[WORLD,id]);
  const owner=await systemOwner(pool,id);
  return send(res,200,{firstFoundBy:result.rows[0]?.username??null,firstFoundLegend:Career.levelOf(Number(result.rows[0]?.xp)||0)>=30,owners:owners.rows.map(row=>row.username),
   ownedBy:owner.clan?{clan:owner.clan}:owner.pilot?{pilot:owner.pilot}:null});
 }
 if(path==='/api/world'&&req.method==='GET'){const counts=await pool.query('SELECT (SELECT count(*) FROM systems WHERE world_id=$1) AS systems,(SELECT count(*) FROM players WHERE world_id=$1) AS pilots,(SELECT count(*) FROM bases WHERE world_id=$1) AS bases',[WORLD]);return send(res,200,{id:WORLD,seed:SEED,generatorVersion:GENERATOR,...counts.rows[0]});}
 if(['/api/state','/api/export'].includes(path)&&req.method==='GET'){const data=await transaction(async c=>{const p=await lockPlayer(c,user),s=await hydrate(c,p),before=balances(s);const now=Date.now(),production=F.logistics.advance(s,now),harvest=F.advanceHarvest(s,now);const freight=await settleFreight(c,p,s,now);if(production||harvest.fuelChanged||harvest.ejected||freight)await persist(c,p,s,harvest.ejected?'emergency-ejection':production?'production-tick':'scoop-progress',before);return {...await payload(c,p,s,user),...(harvest.ejected?{message:harvest.ejected}:{})};});return send(res,200,data,path.endsWith('export')?{'Content-Disposition':'attachment; filename="frontier-pilot-save.json"'}:{});}
 if(path==='/api/import'&&req.method==='POST'){const data=await body(req);return send(res,200,await transaction(async c=>{const p=await lockPlayer(c,user);if(p.started||p.imported_at)throw error(409,'This pilot already has a server game. Create a separate pilot to import without overwriting it');const s=structuredClone(data.state);delete s.interstice;validateSave(s);delete s.sharedSalvage;delete s.sharedMarket;delete s.homeDocked;F.logistics.init(s);F.modules.sync(s);s.hullHP??=F.modules.stats(s).hull;await c.query('INSERT INTO save_imports(id,player_id,original_state) VALUES($1,$2,$3)',[uuid(),p.id,data.state]);const before=balances(fresh());await persist(c,p,s,'legacy-import',before);p.imported_at=new Date();await c.query('UPDATE players SET imported_at=now(),started=true WHERE id=$1',[p.id]);p.started=true;for(const id of new Set([s.location,...F.surveys(s)]))await system(c,p,id);for(const id of s.mined||[])await c.query('INSERT INTO world_salvage(world_id,system_id,mined_at,player_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[WORLD,id,s.salvageTimes?.[id]||Date.now(),p.id]);return payload(c,p,await hydrate(c,p),user);}));}
 if(path==='/api/commands'&&req.method==='POST'){const data=await body(req);if(!/^[a-f0-9-]{36}$/.test(data.requestId||'')||!Number.isInteger(data.revision)||!data.command||typeof data.command.type!=='string')throw error(400,'Invalid command request');validateTree(data.command);return send(res,200,await transaction(async c=>{const p=await lockPlayer(c,user);const prior=await c.query('SELECT command,response FROM commands WHERE player_id=$1 AND request_id=$2',[p.id,data.requestId]);if(prior.rowCount){if(JSON.stringify(prior.rows[0].command)!==JSON.stringify(JSON.parse(JSON.stringify(data.command)))){ // JSONB key ordering is not significant
 const stable=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort()));if(stable(prior.rows[0].command)!==stable(data.command))throw error(409,'Request ID reused with another command');}
 return prior.rows[0].response;}
 if(p.revision!==data.revision)throw error(409,'Your game changed in another tab/device. Refreshing the server save; try the action again');const s=await hydrate(c,p),before=balances(s);let result;if(data.command.type==='economy-base-price'){
  result=await setMarketPrice(c,s,data.command);
 }else if(['base-hull','base-refit'].includes(data.command.type)){
  const refit=data.command.type==='base-refit';
  const fees=refit?{total:Ports.refitLabor(s),license:0}:Ports.shipyardFees(s,data.command.tier);
  if(Ports.wallet(s)<fees.total)result={error:'Shipyard fee requires '+fees.total+' Mr.'};
  else{
   result=F.act(s,data.command,Date.now());
   if(!result.error){
    result.state.credits=Ports.wallet(s)-fees.total;
    if(fees.license)result.state.hullLicenses=[...(s.hullLicenses??[]),data.command.tier];
    result.message+=' Shipyard fees '+fees.total+' Mr.';
   }
  }
 }else if((s.freightRuns??[]).some(run=>(data.command.type==='base-select'&&run.ship===data.command.target)||
 (data.command.type==='base-route-ship'&&typeof data.command.target==='string'&&data.command.target.endsWith('/'+run.ship)))){result={error:'That ship is currently dispatched on a freight run.'};}else if(data.command.type==='ring-extract'){result=ringExtraction(s,await system(c,p,s.location),data.command,Date.now());}else if(data.command.type==='mirror-investigate'){result=investigateMirror(s);}else if(data.command.type==='ruin-investigate'){
 const star=await system(c,p,s.location);
 if(!s.ruinMission){
  const planet=firstRuin(star);
  if(planet&&F.surveys(s).includes(star.id))s.ruinMission={system:star.id,planet:planet.name,logged:false};
 }
 result=surveyRuin(s,star);
 }else if(data.command.type.startsWith('port-')&&data.command.type!=='port-service'){result=await portCommand(c,p,s,data.command);}else if(data.command.type==='port-service'){result={error:'Contact the port and dock before requesting service.'};}else if(data.command.type==='name-home-system'){result=await nameHomeSystem(c,p,s,data.command);}else if(data.command.type==='bookmark-name'){result=nameBookmark(s,data.command);}else if(data.command.type==='sample-comet'){result=sampleComet(s,data.command);}else if(data.command.type==='combat-resolve'){result=combatResolve(s,data.command);if(!result.error&&s.battle?.raid){result.state.victories=s.victories;if(data.command.outcome==='victory'&&await clanRaidKill(c,user,s.battle.raid,Career.has(s,'raid-veteran')))result.message='Raider down. The clan defense counts your kill. '+result.message;}}else if(data.command.type.startsWith('clan-')){result=await clanCommand(c,p,s,user,data.command);}else if(data.command.type==='base-found'&&!s.home&&await foundingCheck(c,p,s)){result={error:await foundingCheck(c,p,s)};}else if(data.command.type==='debug-set-fuel'){result=debugSetFuel(s,data.command);}else if(data.command.type==='debug-interstice'){result=debugInterstice(s);}else if(data.command.type==='exit-interstice'&&s.interstice?.debug===true&&(!data.command.target||data.command.target===s.location)){delete s.interstice;result={state:s,message:'Returned from In-Between.'};}else{try{result=F.act(s,data.command,Date.now(),rollInterstice(data.command));}catch{throw error(400,'Command is not valid for this game state');}}if(result.error)return {...await payload(c,p,s,user),error:result.error};const next=result.state;
 if(next.location!==s.location||next.interstice)delete next.portDock;
 if(next.interstice&&!s.interstice&&!next.interstice.debug){
  if(!next.lightEaterMission){
   next.lightEaterMission={from:s.location,destination:next.interstice.target,seenAt:Date.now()};
   next.log=[{kind:'discovery',text:'Recorded an inverted void star in In-Between. Investigation added to Missions.'},...next.log].slice(0,60);
  }
 }
 if(s.interstice&&!s.interstice.debug&&!next.interstice&&data.command.type==='exit-interstice'&&!next.lightEaterMission?.exit){
  next.lightEaterMission={...next.lightEaterMission,from:next.lightEaterMission?.from??s.location,
   destination:next.lightEaterMission?.destination??s.interstice.target,exit:next.location};
 }
 if(result.scanned&&!next.ruinMission){
  const ruin=firstRuin(result.scanned);
  if(ruin){
   next.ruinMission={system:result.scanned.id,planet:ruin.name,logged:false};
   next.log=[{kind:'discovery',text:'Anomalous planetary terrain found at '+ruin.name+'. Investigation added to Missions.'},...next.log].slice(0,60);
  }
 }
 if(next.clanDocked&&(next.location!==s.location||next.home?.docked||next.scoop||next.battle||next.interstice))delete next.clanDocked;
 if(data.command.type==='base-found'&&next.home&&!s.home&&!Clan.neutral(SEED,next.home.system))await c.query('UPDATE systems SET owner_player_id=$3,claimed_at=now() WHERE world_id=$1 AND system_id=$2 AND owner_player_id IS NULL AND owner_clan_id IS NULL',[WORLD,next.home.system,p.id]);
 if((next.location!==s.location||s.interstice)&&['jump','route','debug-teleport','exit-interstice'].includes(data.command.type)&&!next.interstice){
  const destination=F.recordAt(next.seed,next.location);
  if(destination?.id===mirrorTestSystem||(['Neutron star','Pulsar'].includes(destination?.type)&&crypto.randomInt(1000)<(data.command.type==='debug-teleport'?35:Career.has(s,'frontier-legend')?6:3))){
   const seenAt=Date.now();
   next.mirrorSighting={system:next.location,seenAt};
   result.encounter='mirror-flare';
   next.mirrorMission??={system:next.location,stage:0,seenAt};
   next.log=[{kind:'discovery',text:'Mirror-Flare sighting at '+destination.name+'. Investigation logged.'},...next.log].slice(0,60);
   result.message='Mirror-Flare sighting · Investigation added to Missions.';
  }
 }if(data.command.type==='bookmark-remove')delete next.bookmarkNames?.[data.command.target];Career.award(s,next,data.command,Ports.wallet);validateSave(next);if(data.command.type==='mine')await c.query('INSERT INTO world_salvage(world_id,system_id,mined_at,player_id) VALUES($1,$2,$3,$4) ON CONFLICT(world_id,system_id) DO UPDATE SET mined_at=excluded.mined_at,player_id=excluded.player_id',[WORLD,next.location,Date.now(),p.id]);if(data.command.type==='base-barter'){const ready=next.home?.beaconTrades?.[data.command.target];if(ready)await c.query('INSERT INTO world_market(world_id,offer_id,ready_at) VALUES($1,$2,$3) ON CONFLICT(world_id,offer_id) DO UPDATE SET ready_at=excluded.ready_at',[WORLD,data.command.target,ready]);}await system(c,p,next.location,s.location!==next.location);if(result.scanned)await system(c,p,result.scanned.id);await persist(c,p,next,data.command.type,before);p.started=true;await c.query('UPDATE players SET started=true WHERE id=$1',[p.id]);const response={...await payload(c,p,await hydrate(c,p),user),message:result.message,scanned:result.scanned,...(result.encounter?{encounter:result.encounter}:{})};await c.query('INSERT INTO commands(player_id,request_id,command,response) VALUES($1,$2,$3,$4)',[p.id,data.requestId,data.command,response]);return response;}));}
 throw error(404,'Not found');
}
async function start(){await transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(7659001)');await c.query(fs.readFileSync(__dirname+'/schema.sql','utf8'));await c.query('INSERT INTO worlds(id,seed,generator_version) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[WORLD,SEED,GENERATOR]);await c.query('UPDATE worlds SET engine_hash=$1 WHERE id=$2 AND engine_hash IS NULL',[ENGINE_HASH,WORLD]);const w=(await c.query('SELECT * FROM worlds WHERE id=$1',[WORLD])).rows[0];if(w.seed!==SEED||w.generator_version!==GENERATOR||w.engine_hash!==ENGINE_HASH)throw new Error('World generator version mismatch; migration required');preservedSystems=w.catalog_preserved;F.preserveCatalogSystems(preservedSystems);preservedHumanSignals=w.human_signal_preserved;F.preserveHumanSignals(preservedHumanSignals);preservedBodySystems=w.body_catalog_preserved;F.preserveBodyCatalog(preservedBodySystems);preservedAmmoniaSystems=w.ammonia_catalog_preserved;F.preserveAmmoniaCatalog(preservedAmmoniaSystems);preservedEarthlikeSystems=w.earthlike_catalog_preserved;F.preserveEarthlikeCatalog(preservedEarthlikeSystems);});http.createServer((req,res)=>{route(req,res).catch(e=>{if(!e.status)console.error('Request failed:',e.code||e.name);if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:'Server could not save this action. Nothing was committed'});else res.end();});}).listen(3000,'0.0.0.0',()=>console.log('FRONTIER database API ready'));}
start().catch(e=>{console.error('Startup failed:',e.code||e.name);process.exit(1);});
