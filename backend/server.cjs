'use strict';
const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto');
const {promisify}=require('node:util');
const {Pool}=require('pg');
const F=require('./game/engine.js');
const explorationData=require('./exploration.cjs');
const Social=require('./social.cjs');
const Arena=require('./arena.cjs');
const Party=require('./party.cjs');
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:8,connectionTimeoutMillis:5000,statement_timeout:15000});
pool.on('error',e=>console.error('Database connection interrupted:',e.code||e.name));
const scrypt=promisify(crypto.scrypt), uuid=()=>crypto.randomUUID(), hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const WORLD='frontier-main', SEED='frontier-morrow-v1', GENERATOR=F.catalogVersion;
let preservedSystems=[];
let preservedHumanSignals=[];
let preservedBodySystems=[],preservedAmmoniaSystems=[],preservedEarthlikeSystems=[],preservedRogueSystems=[],preservedRogueWorlds=[],preservedVarietySystems=[],preservedNebulaSystems=[],preservedNebulaFindSystems=[],preservedStellarSystems=[],preservedStellarFamilies=[],preservedStellarVariables=[],preservedStellarEnvironments=[],preservedStellarBinaries=[];
const ENGINE_HASH=hash(['engine.js','logistics.js','modules.js','contracts.js','planner.js'].map(n=>fs.readFileSync(__dirname+'/game/'+n,'utf8')).join('\n'));
const origins=new Set((process.env.ALLOWED_ORIGINS||'http://localhost:8140,http://127.0.0.1:8140').split(','));
const authAttempts=new Map();
function error(status,message){return Object.assign(new Error(message),{status});}
function send(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data));}
async function transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
function fresh(){const s=F.create(SEED);F.logistics.init(s);F.modules.sync(s);s.hullHP=F.modules.stats(s).hull;return s;}
async function body(req){let b='';for await(const chunk of req){b+=chunk;if(Buffer.byteLength(b)>2*1024*1024)throw error(413,'Save or request is too large');}try{return JSON.parse(b||'{}');}catch{throw error(400,'Invalid JSON');}}
function validateTree(v,depth=0,budget={n:0}){if(depth>32||++budget.n>100000)throw error(400,'Save structure is too large');if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>1e15))throw error(400,'Invalid numeric save value');if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){if(['__proto__','constructor','prototype'].includes(k))throw error(400,'Invalid save key');validateTree(x,depth+1,budget);}}
function validateSave(s){validateTree(s);if(!s||s.version!==1||s.seed!==SEED||!Array.isArray(s.visited)||['mined','surveyed','faintScans','echoTraces','investigated'].some(k=>s[k]!==undefined&&(!Array.isArray(s[k])||!s[k].every(v=>typeof v==='string')))||!s.visited.every(x=>typeof x==='string')||!Array.isArray(s.resources)||s.resources.length!==3||s.resources.some(x=>!Number.isFinite(x)||x<0||x>1e8)||!Number.isInteger(s.tank)||s.tank<0||s.tank>=F.tanks.length)throw error(400,'This save does not match the shared universe or supported save format');if(!F.recordAt(SEED,s.location))throw error(400,'Save location is invalid');}
function cookie(req){const m=(req.headers.cookie||'').match(/(?:^|;\s*)frontier_session=([a-f0-9]{64})(?:;|$)/);return m?.[1];}
async function auth(req){const token=cookie(req);if(!token)throw error(401,'Sign in to your pilot');const r=await pool.query('SELECT u.id,u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[hash(token)]);if(!r.rowCount)throw error(401,'Session expired. Sign in again');return r.rows[0];}
async function lockPlayer(c,user){await c.query('SELECT id FROM worlds WHERE id=$1 FOR UPDATE',[WORLD]);const r=await c.query('SELECT * FROM players WHERE user_id=$1 AND world_id=$2 FOR UPDATE',[user.id,WORLD]);if(!r.rowCount)throw error(404,'Pilot not found');return r.rows[0];}
// The per-world lock in lockPlayer serializes scores with the rest of the transaction.
const FRONT_LEDGER='@territory';
async function hydrate(c,p){const s=structuredClone(p.state);s.warFront=await portLedger(c,FRONT_LEDGER);for(const id of Object.keys(s.deepScans??{})){if(s.deepScans[id]==='Black dwarf')s.deepScans[id]='White dwarf';}if(p.active_base_id){const b=(await c.query('SELECT * FROM bases WHERE id=$1 FOR UPDATE',[p.active_base_id])).rows[0];if(!b||b.owner_player_id!==p.id)throw error(403,'Base access denied');s.home={...b.data,docked:!!s.homeDocked};}const salvage=await c.query('SELECT system_id,mined_at FROM world_salvage WHERE world_id=$1',[WORLD]);s.sharedSalvage=Object.fromEntries(salvage.rows.map(x=>[x.system_id,Number(x.mined_at)]));const market=await c.query('SELECT offer_id,ready_at FROM world_market WHERE world_id=$1',[WORLD]);s.sharedMarket=Object.fromEntries(market.rows.map(x=>[x.offer_id,Number(x.ready_at)]));Ports.mergeTradeMaterials(s.cargo);for(const ship of s.home?.ships??[])Ports.mergeTradeMaterials(ship.cargo);const hydrated=F.logistics.init(s);if(hydrated.home)Colony.finishJobs(hydrated,Date.now());return hydrated;}
function balances(s){return structuredClone({resources:s.resources,credits:Ports.wallet(s),cargo:s.cargo||null,baseStock:s.home?.stock||null,factoryStock:s.home?.factoryStock||null});}
async function system(c,p,id,arrival=false){
 const old=await c.query('SELECT data FROM systems WHERE world_id=$1 AND system_id=$2',[WORLD,id]);
 if(old.rowCount){
  if(arrival)await c.query('UPDATE systems SET first_discovered_by=$3 WHERE world_id=$1 AND system_id=$2 AND first_discovered_by IS NULL',[WORLD,id,p.id]);
  const data=old.rows[0].data;
  return {...data,planets:F.withPlanetaryBodies(SEED,data.id,data.planets,F.withStellarDiameters(data))};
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
 F.logistics.addCargo(next,band.reward);
 const commodity=Ports.goods.find(item=>item.name===band.mineral);
 if(commodity&&F.logistics.roomFor(next,'g'+commodity.id)>0){
  next.cargo.goods??={};
  next.cargo.goods[commodity.id]=(next.cargo.goods[commodity.id]??0)+1;
 }
 next.cometSamples=[...(next.cometSamples??[]),state.location];
 return {state:next,message:'Collected a comet sample · '+band.mineral+'.'};
}
// Pirates wait at some salvage sites. The roll is seeded by the signal, so a site that hid an ambush still does
// when the pilot comes back after breaking off; winning the fight opens the site. Pirate country is worse, and
// public depots are watched too closely for it.
const AMBUSH_SITES={wreck:{chance:.35,crew:2},cache:{chance:.3,crew:2},relay:{chance:.45,crew:3}};
function ambushFor(state,here,signal){
 const site=AMBUSH_SITES[signal.kind];
 if(!site||here.depot||String(here.id).endsWith(':0'))return null;
 const pirates=here.encounter==='Pirate'&&!(state.victories||[]).includes(here.id);
 const chance=site.chance*(pirates?1.6:here.encounter==='Alien'?.5:1);
 if(F.random(state.seed+'/'+signal.id+'/ambush-v1')>=chance)return null;
 return {kind:signal.kind,signal:signal.id,name:signal.name,site:signal.site,crew:site.crew};
}
// After an ambush is beaten, the site pays out as an investigation would.
function ambushSpoils(next,ambush){
 const here=F.generateSystem(next.seed,F.originFor(next));
 const signal=F.systemSignals(next.seed,here).find(item=>item.id===ambush.signal);
 if(!signal||(next.investigated||[]).includes(signal.id))return null;
 const siteName=F.orbitalName(here,signal.site);
 next.investigated??=[];next.investigated.push(signal.id);
 const variant=pickOne(EVENT_OUTCOME_TABLES[signal.kind]||EVENT_OUTCOME_TABLES.dust);
 const rewards=applyRandomOutcomeRewards(next,here.id,variant,signal);
 return {summary:signal.name+' at '+siteName+' · '+variant.title+(rewards.summary?' ('+rewards.summary+')':'')+(rewards.overflow?' · Excess salvage cached in orbit.':'.'),
  eventOutcome:{kind:signal.kind,mode:ambush.approached?'approach':F.signalMode(signal),signalId:signal.id,signalName:signal.name,site:signal.site,photo:SIGNAL_EVENT_PHOTOS[signal.kind]||'events/cosmic-anomaly.jpg',
   title:variant.title,description:'With the ambush broken, your crew went over the site. '+variant.describe(siteName),...rewards}};
}
// Cockpit combat runs in the client; the server applies its single outcome.
// The World-Maw lairs in rogue systems. A surveyed rogue system shows an odd biological reading; investigating it
// wakes the Maw. It stays there for that pilot until they kill it.
const WORLD_MAW={hp:1100,reward:[26,18,9],bounty:[650,1300]};
function mawInvestigate(state){
 const record=F.recordAt(state.seed,state.location);
 if(record?.type!=='Rogue system')return {error:'Nothing out here reads as alive.'};
 if(!F.surveys(state).includes(state.location))return {error:'Survey this system first.'};
 if(state.battle||state.scoop||state.interstice||F.logistics.docked(state))return {error:'Return to flight before investigating.'};
 if((state.mawSlain||[]).includes(state.location))return {error:'The reading has gone quiet.'};
 const next=structuredClone(state);
 F.logistics.init(next);F.logistics.advance(next,Date.now());F.modules.sync(next);
 next.battle={enemy:'Fauna',fauna:'maw',hp:WORLD_MAW.hp,hull:next.hullHP,shield:F.modules.stats(next).shield,turn:1,focused:false};
 const text='The reading at '+record.name+' was alive. The World-Maw uncoils out of the dark.';
 next.log=[{kind:'combat',text},...(next.log||[])].slice(0,60);
 return {state:next,message:text};
}
function combatResolve(state,command){
 if(!state.battle)return {error:'No active engagement.'};
 const outcome=command.outcome;
 if(!['victory','retreat','defeat','tribute','bluff','ignored'].includes(outcome))return {error:'Unknown engagement outcome.'};
 // A hailing pirate can be paid off, faced down or ignored. The rolls are seeded, so the server checks the same ones.
 const talk=['tribute','bluff','ignored'].includes(outcome);
 if(talk&&!Crew.hails(state))return {error:'Nobody is hailing you.'};
 if(outcome==='bluff'&&!Crew.bluffWorks(state))return {error:'They did not back down.'};
 if(outcome==='ignored'&&!Crew.ignoreWorks(state))return {error:'They did not lose interest.'};
 if(outcome==='tribute'&&command.haggled&&!Crew.haggleWorks(state))return {error:'They did not take the lower offer.'};
 const maw=state.battle.fauna==='maw',enemy=maw?WORLD_MAW:F.opponents[state.battle.enemy];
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
 const crew=Crew.bonuses(next);
 let message,extra='';
 // A wanted captain leading the patrol: checked against the same seeded roll the client used to put them there.
 const captain=Crew.captainCheck(state,command.captainId);
 // A hard beating can hurt the crew aboard.
 if(!talk){
  const max=F.modules.stats(next).hull||1,lost=outcome==='defeat'?1:Math.max(0,(state.battle.hull-next.hullHP)/max);
  for(const m of Crew.injure(next,{lost,defeat:outcome==='defeat'}))extra+=' '+Crew.displayName(m)+' was hurt ('+m.injury.what+(m.injury.serious?', off duty':'')+').';
 }
 // A mercenary whose ship went down sits out while it is rebuilt.
 const wing=Crew.mercAny(next);
 if(wing&&command.mercDown===true&&!talk){
  // A flight chief gets the wingman's ship back in the air sooner.
  const hours=Math.round(80/(1+crew.wingmanRepair))/10;
  wing.downUntil=Date.now()+hours*3600000;extra+=' '+Crew.displayName(wing)+'\'s '+wing.ship.name+' is in for repairs for '+hours+' hours.';
 }
 // The engineer patches the hull once the shooting stops.
 if(crew.patch>0&&outcome!=='defeat'){const max=F.modules.stats(next).hull,before=next.hullHP;next.hullHP=Math.min(max,next.hullHP+crew.patch);if(next.hullHP>before)extra+=' Your engineer patched '+(next.hullHP-before)+' hull.';}
 if(state.battle.traffic)return Ports.traffic.finish(next,state.battle.traffic,command,extra,Date.now());
 if(talk){
  if(outcome==='tribute'){const paid=Crew.payTribute(next,command.haggled===true);message='Paid the pirates '+Crew.demandText(paid)+'. They let you go.';}
  else message=outcome==='bluff'?'The pirates thought better of it and broke off.':'The pirates lost interest and moved on.';
  if(captain)message+=' '+Crew.captainName(captain)+' got away. The bounty on them rose to '+Crew.grudge(next,captain)+' Mr.';
  next.log=[{text:message,kind:'combat'},...(next.log||[])].slice(0,60);
  return {state:next,message};
 }
 if(outcome==='victory'){
  const baseSpoils=enemy.reward.map(n=>n>0?Math.max(1,n+crypto.randomInt(-Math.max(1,Math.floor(n*0.35)),Math.max(2,Math.ceil(n*0.4))+1)):0);
  const spoils=Career.has(state,'warlord')?baseSpoils.map(n=>Math.ceil(n*1.5)):baseSpoils;
  const bounty=Math.round(crypto.randomInt(...(maw?WORLD_MAW.bounty:[45,130]))*(1+crew.bounty));
  next.credits=Ports.wallet(next)+bounty;
  const overflow=F.logistics.cargoError(next,spoils);
  if(overflow)next.cargoDrops[next.location]=(next.cargoDrops[next.location]||[0,0,0]).map((a,i)=>a+spoils[i]);
  else F.logistics.addCargo(next,spoils);
  const ambush=state.battle.ambush;
  if(maw)next.mawSlain=[...new Set([...(next.mawSlain||[]),next.location])].slice(-500);
  else if(!ambush&&!next.victories.includes(next.location))next.victories.push(next.location);
  const loaded=spoils.map((amount,i)=>amount?amount+' '+F.resources[i].toLowerCase():'').filter(Boolean).join(', ');
  message=maw?(overflow?'The World-Maw is dead. +'+bounty+' Mr bounty claimed; its carcass waits in the orbital drop cache.':'The World-Maw is dead. Cut '+loaded+' from its carcass and +'+bounty+' Mr bounty.'):
   ambush?(overflow?'Ambush broken. +'+bounty+' Mr bounty claimed; pirate salvage remains in orbital drop cache.':'Ambush broken. Loaded '+loaded+' from the pirates and +'+bounty+' Mr bounty.'):
   overflow?'Patrol defeated. +'+bounty+' Mr bounty claimed; salvage remains in orbital drop cache.':
   'Patrol defeated. Loaded '+loaded+' and +'+bounty+' Mr bounty.';
  if(captain&&command.captain==='fled')extra+=' '+Crew.captainName(captain)+' escaped. The bounty on them rose to '+Crew.grudge(next,captain)+' Mr.';
  else if(captain){
   const {pay,loot}=Crew.claimCaptain(next,captain,crew.bounty);
   const full=F.logistics.cargoError(next,loot);
   if(full)next.cargoDrops[next.location]=(next.cargoDrops[next.location]||[0,0,0]).map((a,i)=>a+loot[i]);
   else F.logistics.addCargo(next,loot);
   extra+=' Bounty on '+Crew.captainName(captain)+' claimed: +'+pay+' Mr and '+loot.map((n,i)=>n?n+' '+F.resources[i].toLowerCase():'').filter(Boolean).join(', ')+
    (full?' (in the orbital drop cache)':' from their hold')+'.';
  }
  if(ambush){
   const site=ambushSpoils(next,ambush);
   if(site){next.log=[{text:message,kind:'combat'},...(next.log||[])].slice(0,60);next.log=[{text:site.summary,kind:ambush.kind==='relay'?'discovery':'salvage'},...next.log].slice(0,60);return {state:next,message:message+extra+' '+site.summary,eventOutcome:site.eventOutcome};}
  }
 }else if(outcome==='defeat')message=(maw?'The World-Maw spat out what was left of you. ':'')+'Emergency disengagement with 1 hull. Land at homebase for repairs.'+(state.battle.ambush?' The pirates still hold the '+state.battle.ambush.name.toLowerCase()+'.':'');
 else if(maw)message='You burned clear of the World-Maw. It still hunts this system.';
 else if(state.battle.ambush){
  const here=F.generateSystem(state.seed,F.originFor(state)),ambush=state.battle.ambush;
  message='Disengaged. The pirates still hold the '+ambush.name.toLowerCase()+' at '+F.orbitalName(here,ambush.site)+'.';
 }else message='Disengaged. The patrol remains in the system.';
 message+=extra;
 next.log=[{text:message,kind:'combat'},...(next.log||[])].slice(0,60);
 return {state:next,message};
}
const SIGNAL_EVENT_PHOTOS={
 wreck:'events/derelict-wreck.jpg',
 relay:'events/derelict-wreck.jpg',
 wr_collector:'events/wolfrayet-collector.jpg',
 hh_probe:'events/herbig-haro-probe.jpg',
 plerion_relay:'events/plerion-relay.jpg',
 cache:'events/buried-ruins.jpg',
 ruins:'events/buried-ruins.jpg',
 beacon:'events/distress-beacon.jpg',
 rescue:'events/distress-beacon.jpg',
 dust:'events/cosmic-anomaly.jpg',
 echo:'events/cosmic-anomaly.jpg',
 fossil:'events/stellar-fossil.jpg',
 bio:'events/alien-biosignature.jpg',
 'patrol-pirate':'events/pirate-patrol.jpg',
 'patrol-alien':'events/alien-patrol.jpg',
};
const randRange=(min,max)=>(max<=min?min:crypto.randomInt(min,max+1));
const pickOne=list=>list[crypto.randomInt(list.length)];
const EVENT_OUTCOME_TABLES={
 wreck:[
  {title:'Intact Reactor Bulkhead',describe:site=>'Cutting torches breached the aft engineering bay at '+site+'. Your crew stripped reinforced hull plates and intact containment crystals, using spare armor to reinforce your own plating.',materials:()=>[randRange(4,10),randRange(2,6),0],hull:()=>randRange(3,7)},
  {title:'Recovered Flight Recorder',recording:true,describe:site=>'A hardened black-box transponder was still pinging inside the fractured bridge at '+site+'. The final flight is intact. A port can authenticate the recorder.',materials:()=>[randRange(3,7),randRange(1,5),0],credits:()=>randRange(70,155)},
  {title:'Pressurized Cargo Bay',describe:site=>'One sealed freight locker survived decompression intact at '+site+'. Alongside hull scrap, your grappling arm hauled aboard crates of serviceable trade hardware.',materials:()=>[randRange(3,8),randRange(2,5),0],goods:['Machine parts','Electronics','Habitat composites']},
  {title:'Residual Drive Core',describe:site=>'The wreck at '+site+' carried an experimental magnetic injector. Your siphon drained unburned propellant and extracted trace exotic residue from the cooling manifold.',materials:()=>[randRange(4,9),randRange(2,6),randRange(1,2)],fuel:()=>randRange(2,5)},
 ],
 cache:[
  {title:'Sealed Prospector Vault',describe:site=>'Subsurface ground-penetrating sweeps uncovered a survey team’s buried drop box at '+site+'. Inside sat refined mineral ingots and a pouch of Morrows.',materials:()=>[randRange(3,7),randRange(2,6),0],credits:()=>randRange(50,120)},
  {title:'Smuggler’s Dead Drop',describe:site=>'Hidden beneath radar-absorbent regolith at '+site+', a pressurized smuggling canister yielded encrypted bearer credits and a compact crate of high-margin cargo.',materials:()=>[randRange(2,5),randRange(1,4),0],credits:()=>randRange(60,135),goods:['Electronics','Medical supplies','Fuel cells']},
  {title:'Emergency Waystation Locker',describe:site=>'An old frontier expedition cache at '+site+' still held reserve propellant canisters and composite hull patch kits alongside stockpiled repair materials.',materials:()=>[randRange(3,6),randRange(1,4),0],fuel:()=>randRange(3,7),hull:()=>randRange(3,6)},
  {title:'Deep-Core Mineral Cylinder',describe:site=>'Your probe recovered a reinforced geological core case left behind at '+site+', packed with dense crystal lenses and an unexpected vial of exotic particulates.',materials:()=>[randRange(2,5),randRange(3,7),randRange(1,2)]},
 ],
 relay:[
  {title:'High-Gain Array Transponders',describe:site=>'The derelict communications spine at '+site+' yielded heavy structural struts, precision focusing crystals, and intact exotic wave-guide filaments.',materials:()=>[randRange(6,13),randRange(3,8),randRange(1,4)]},
  {title:'Encrypted Routing Ledger',recording:true,describe:site=>'Bypassing the relay’s dead telemetry buffer at '+site+' unlocked archived trade routing keys worth a crisp brokerage payout, plus substantial hull salvage.',materials:()=>[randRange(5,10),randRange(3,7),randRange(1,3)],credits:()=>randRange(100,220)},
  {title:'Intact Quantum Repeater',describe:site=>'The relay’s core optics survived micrometeorite erosion at '+site+'. Your crew detached a complete high-value hardware assembly alongside raw salvage.',materials:()=>[randRange(5,11),randRange(4,8),randRange(2,4)],goods:['Survey drones','Electronics','Fusion catalysts']},
  {title:'Auxiliary Capacitor & Fuel Tank',describe:site=>'Station-keeping tanks on the derelict relay at '+site+' were still half full. Your rig transferred clean reaction mass while stripping the antenna truss.',materials:()=>[randRange(6,12),randRange(3,6),randRange(1,3)],fuel:()=>randRange(4,8)},
 ],
 wr_collector:[
  {title:'Superheated Siphon Core',describe:site=>'The collector’s core was still white-hot in the stellar wind at '+site+'. Your crew hooked it, towed it clear and took the alloy ribs that had held it.',materials:()=>[randRange(8,13),randRange(3,6),randRange(4,7)]},
  {title:'Pressurized Wind Tanks',describe:site=>'The forward half of the wreck at '+site+' never vented. Its tanks still held compressed stellar wind, and your scoop drank them dry before the hull was cut for scrap.',materials:()=>[randRange(6,11),randRange(2,5),randRange(3,5)],fuel:()=>randRange(5,10)},
  {title:'Magnetic Intake Rings',describe:site=>'Three intake rings came off the wreck at '+site+' in one piece. Refiners pay well for magnets that have survived a Wolf–Rayet star.',materials:()=>[randRange(7,12),randRange(3,6),randRange(3,6)],credits:()=>randRange(110,230)},
  {title:'Sealed Catalyst Locker',describe:site=>'Behind the split bulkhead at '+site+', one locker had ridden out the breakup with its cargo intact.',materials:()=>[randRange(6,10),randRange(2,5),randRange(3,6)],goods:['Fusion catalysts','Fuel cells','Unusual volatiles']},
 ],
 hh_probe:[
  {title:'Complete Jet Telemetry',describe:site=>'The probe at '+site+' had watched the jets for decades. Its log came across clean, along with the crystal plates it was stored on.',materials:()=>[randRange(2,5),randRange(11,17),randRange(3,6)]},
  {title:'Shock-Front Survey',describe:site=>'Telemetry from '+site+' shows the outflow ploughing into the cloud hour by hour. The complete time series is now aboard.',materials:()=>[randRange(2,5),randRange(8,13),randRange(2,5)],credits:()=>randRange(130,260)},
  {title:'Folded Sensor Boom',describe:site=>'One of the probe’s booms at '+site+' was still tracking the infant star. Your crew unbolted it, sensors and all.',materials:()=>[randRange(3,6),randRange(8,13),randRange(2,5)],goods:['Survey drones','Electronics']},
  {title:'Outflow Crystal Growth',describe:site=>'On the side of the probe that faced the jet at '+site+', crystal had grown thick enough to come off in sheets.',materials:()=>[randRange(1,4),randRange(12,18),randRange(3,6)]},
 ],
 plerion_relay:[
  {title:'Phantom Carrier Locked',describe:site=>'The relay at '+site+' had repeated the pulsar’s beat for so long that it sounded like a voice. With the carrier held steady, its exotic wave-guides could be drawn out safely.',materials:()=>[randRange(2,5),randRange(3,7),randRange(7,11)]},
  {title:'Undelivered Messages',describe:site=>'Under the static, the relay at '+site+' was still holding traffic for ships that never called in. The network pays for every archive brought home.',materials:()=>[randRange(1,4),randRange(3,6),randRange(5,9)],credits:()=>randRange(140,290)},
  {title:'Overcharged Array Cells',describe:site=>'Years of pulsar wind had charged the dishes at '+site+' far past their rating. Your crew bled them down into the ship’s own cells and kept the hardware.',materials:()=>[randRange(2,5),randRange(4,7),randRange(6,10)],fuel:()=>randRange(3,7)},
  {title:'Pulsar-Timed Clock Core',describe:site=>'The relay at '+site+' kept time by the pulsar, and its clock has not drifted since the day it was built.',materials:()=>[randRange(1,4),randRange(3,6),randRange(5,9)],goods:['Quantum cores','Fold relics','Fusion catalysts']},
 ],
 'bio:Microbial':[
  {title:'Extremophile Biofilm Core',describe:site=>'Acoustic sweeps pinpointed a thriving microbial mat at '+site+'. Sealed core canisters preserved high-purity biopolymers and trace exotic enzymes.',materials:()=>[0,randRange(1,3),randRange(1,3)],credits:()=>randRange(40,95)},
  {title:'Crystalline Spore Matrix',describe:site=>'Colonies beneath '+site+' precipitate translucent mineral shells around every cell, yielding clean crystal dust and an unusual biological sample.',materials:()=>[0,randRange(2,4),randRange(1,2)],goods:['Medical supplies','Unusual volatiles']},
  {title:'Chemosynthetic Vent Culture',describe:site=>'Your sampling probe returned a pressurized geothermal culture from '+site+' rich in exotic compounds and catalytic bio-hydrocarbons.',materials:()=>[0,randRange(1,2),randRange(2,3)],fuel:()=>randRange(2,4)},
 ],
 'bio:Complex':[
  {title:'Bioluminescent Canopy Survey',describe:site=>'Tracking the moving bio-acoustic chorus across '+site+' produced a complete behavioral dossier prized by xenobiology institutes, plus shed exotic secretions.',materials:()=>[0,randRange(1,3),randRange(2,4)],credits:()=>randRange(60,130)},
  {title:'Symbiotic Flora Extract',describe:site=>'Non-invasive sampling near '+site+' collected rare medicinal alkaloids and crystalline pollen grains without disturbing the local ecosystem.',materials:()=>[0,randRange(1,3),randRange(1,3)],goods:['Medical supplies','Unusual volatiles']},
  {title:'Calcified Carapace Sheddings',describe:site=>'Along the migration corridor at '+site+', your drone gathered abandoned mineral-laced molts packed with crystal lattice and exotic trace elements.',materials:()=>[randRange(1,3),randRange(2,4),randRange(2,4)]},
 ],
 'bio:Territorial':[
  {title:'Apex Nest Mineral Hoard',describe:site=>'Your expendable remote probe slipped past territorial sentries at '+site+' long enough to transmit full telemetry and scoop hyper-dense exotic ore from the nest rim.',materials:()=>[0,0,randRange(3,6)],credits:()=>randRange(95,210)},
  {title:'Hostile Hive Thermal Telemetry',describe:site=>'Before defensive swarms destroyed the probe at '+site+', it beamed back complete bio-weaponized compound profiles and jettisoned an intact sample capsule.',materials:()=>[0,randRange(1,3),randRange(3,5)],goods:['Unusual volatiles','Medical supplies']},
  {title:'Deep-Nest Electromagnetic Scan',describe:site=>'Flying low over defended territory at '+site+', the probe mapped bio-electric defense organs and returned crystal-resonant telemetry.',materials:()=>[0,randRange(1,3),randRange(3,5)],credits:()=>randRange(80,170)},
 ],
 rescueEmpty:[
  {title:'Empty Pod — Intact Supply Locker',describe:site=>'The distress capsule at '+site+' was already evacuated, its seats unlatched. Your crew salvaged the untouched emergency alloy frame, crystal cells, and reserve propellant.',materials:()=>[randRange(2,6),randRange(3,8),randRange(1,2)],fuel:()=>randRange(3,6)},
  {title:'Adrift Black Box & Life-Support Core',recording:true,describe:site=>'No crew remained aboard the pod at '+site+', but its intact departure log verified a clean transfer. The black box still holds a readable departure log.',materials:()=>[randRange(3,7),randRange(4,8),randRange(1,3)],credits:()=>randRange(75,165)},
  {title:'Evacuated Crew Stash',describe:site=>'Whoever left the capsule at '+site+' departed in haste, leaving behind sealed emergency crates and intact telemetry hardware.',materials:()=>[randRange(2,6),randRange(3,7),randRange(1,2)],goods:['Medical supplies','Fuel cells']},
 ],
 beacon:[
  {title:'Navigational Drift Cipher',describe:site=>'Reconstructing the silent beacon at '+site+' unlocked decades of stellar drift corrections, yielding calibrated optical crystals and a new navigation archive.',materials:()=>[0,randRange(2,5),randRange(1,3)],credits:()=>randRange(55,130)},
  {title:'Pre-Frontier Telemetry Archive',describe:site=>'The phase-locked packet from '+site+' contained an intact survey ledger and directed your scoop to a companion hardware canister drifting nearby.',materials:()=>[0,randRange(2,5),randRange(1,3)],goods:['Electronics','Survey drones']},
  {title:'Encrypted Survey Cache Key',describe:site=>'Decoding the beacon carrier at '+site+' opened its dormant maintenance compartment, yielding alloy shielding, crystal storage, and spare station-keeping fuel.',materials:()=>[randRange(1,3),randRange(2,5),randRange(1,3)],fuel:()=>randRange(2,5)},
  {title:'Coherent Deep-Space Repeater Log',describe:site=>'Locking the carrier waveform at '+site+' extracted a pristine burst of deep-void telemetry highly valued by Frontier relay operators.',materials:()=>[0,randRange(3,6),randRange(1,3)],credits:()=>randRange(45,110)},
 ],
 dust:[
  {title:'Isotope-Enriched Nebula Pocket',describe:site=>'Resolving the interference bands around '+site+' guided your magnetic collectors through a dense vein of crystalline grains and exotic isotopes.',materials:()=>[0,randRange(1,4),randRange(2,4)]},
  {title:'Superconducting Grain Suspension',describe:site=>'Phase-locking the dust cloud at '+site+' revealed metallic micro-filaments suspended in ionized gas, yielding usable alloy, crystal, and spectral telemetry.',materials:()=>[randRange(1,3),randRange(2,4),randRange(1,4)],credits:()=>randRange(50,120)},
  {title:'Catalytic Carbon-Rich Drift',describe:site=>'Precision filtering inside the anomaly at '+site+' captured rare industrial particulates along with pure exotic dust samples.',materials:()=>[0,randRange(1,4),randRange(2,4)],goods:['Carbon-rich dust','Unusual volatiles']},
  {title:'Charged Particulate Resonance',describe:site=>'As the waveform stabilized at '+site+', your collector skimmed ionized hydrogen pockets alongside crystal and exotic condensates.',materials:()=>[0,randRange(2,5),randRange(2,4)],fuel:()=>randRange(2,5)},
 ],
 echo:[
  {title:'Fold-Wake Metric Distortion',describe:site=>'Synchronizing the gravitational echo at '+site+' captured a crisp spacetime ripple signature sought after by jump-drive physicists.',materials:()=>[0,0,randRange(2,5)],credits:()=>randRange(75,160)},
  {title:'Collapsed Orbit Harmonics',describe:site=>'Decoding the repeating tidal resonance at '+site+' exposed trapped micro-crystals and concentrated exotic matter along the nodal crest.',materials:()=>[0,randRange(1,3),randRange(2,5)]},
  {title:'Relativistic Frame-Drag Signature',describe:site=>'The reconstructed wave at '+site+' pinpointed an ancient transit wake, yielding high-order exotic readings and an intact recovered artifact.',materials:()=>[0,0,randRange(3,6)],goods:['Fusion catalysts','Fold relics','Quantum cores']},
  {title:'Sub-Space Echo Calibration',describe:site=>'Stabilizing the gravitational reflection at '+site+' produced clean exotic measurements and let your engineers fine-tune structural dampeners.',materials:()=>[0,0,randRange(2,5)],credits:()=>randRange(65,145),hull:()=>randRange(2,5)},
 ],
 ruins:[
  {title:'Intact Astrometric Lens Vault',describe:site=>'Decoding the observatory array at '+site+' unsealed its underground optics chamber, revealing precision crystal prisms, exotic mirrors, and valuable star logs.',materials:()=>[randRange(2,5),randRange(5,10),randRange(2,5)],credits:()=>randRange(110,245)},
  {title:'Subterranean Star-Catalog Plates',describe:site=>'Deep beneath the weathered dome at '+site+', your drones recovered etched crystal ephemeris plates and dense exotic calibration rods.',materials:()=>[randRange(1,4),randRange(6,11),randRange(3,6)]},
  {title:'Preserved Calibration Reliquary',describe:site=>'The ancient observatory’s central vault at '+site+' opened cleanly to the reconstructed harmonic key, yielding raw materials and a rare recoverable relic.',materials:()=>[randRange(2,5),randRange(5,9),randRange(2,5)],goods:['Fold relics','Quantum cores','Survey drones']},
  {title:'Dormant Cryo-Optics Chamber',describe:site=>'Restoring power to the buried observatory at '+site+' unlocked pristine crystal collectors and unspent cryogenic fuel cells.',materials:()=>[randRange(3,6),randRange(5,10),randRange(2,5)],fuel:()=>randRange(3,7)},
 ],
 fossil:[
  {title:'Pre-Collapse Degenerate Core Shard',describe:site=>'Phase-locking the stellar fossil at '+site+' let your tractor rig carve away hyper-dense crystalline matter laced with rare exotic nucleosynthesis veins.',materials:()=>[0,randRange(3,7),randRange(4,8)]},
  {title:'Magnetized Pulsar Remnant',describe:site=>'Your spectrometer decoded ancient magnetic field strata inside the fossil at '+site+', logging prized astrophysical data and exotic condensates.',materials:()=>[0,randRange(3,6),randRange(4,7)],credits:()=>randRange(130,275)},
  {title:'Crystallized Supernova Lattice',describe:site=>'Within the fractured core at '+site+' lay forged heavy alloys, flawless crystal lattices, exotic dust, and a recoverable high-value core assembly.',materials:()=>[randRange(2,4),randRange(3,7),randRange(4,8)],goods:['Quantum cores','Fold relics','Fusion catalysts']},
  {title:'Ancient Isotopic Decay Record',describe:site=>'Complete harmonic reconstruction of the remnant at '+site+' yielded rare isotopes and an intact decay record.',materials:()=>[0,randRange(4,7),randRange(4,8)],credits:()=>randRange(95,215)},
 ],
 'patrol:Pirate':[
  {title:'Raider Transponder Decrypted',describe:site=>'Your dual-bearing sonar lock isolated the pirate corvette’s hidden drive signature near '+site+'. Intercepted comm bursts revealed the patrol’s entire route.',materials:()=>[0,0,0],credits:()=>randRange(50,125)},
  {title:'Jettisoned Skimmer Buoy Recovered',describe:site=>'Tracking the pirate patrol’s wake around '+site+' led you past a hastily dumped contraband buoy containing spare hull alloy and crystal cells.',materials:()=>[randRange(2,4),randRange(1,2),0],credits:()=>randRange(25,65)},
  {title:'Shield Harmonic Weakness Mapped',describe:site=>'Holding sonar lock on the raider at '+site+' exposed its shield emitter cycle—weak to Disruption weapons, resistant to Energy—and logged a scout intel bonus.',materials:()=>[randRange(1,3),0,0],credits:()=>randRange(45,110)},
 ],
 'patrol:Alien':[
  {title:'Bioship Harmonics Logged',describe:site=>'Your sonar lock pinned the alien patrol’s silent trajectory near '+site+'. Spectral wake analysis captured trace exotic readings and a xenotech research bonus.',materials:()=>[0,0,randRange(1,2)],credits:()=>randRange(55,135)},
  {title:'Shed Chitin Plating Collected',describe:site=>'Following the bioship’s acoustic trail at '+site+', your collector scooped regrown hull fragments rich in exotic organic crystal.',materials:()=>[0,randRange(1,2),randRange(1,2)]},
  {title:'Bio-Plating Vulnerability Profiled',describe:site=>'Acoustic return echoes off the alien hull at '+site+' confirmed weak resistance to Kinetic rounds and high Disruption absorption. Telemetry saved for port intelligence.',materials:()=>[0,0,1],credits:()=>randRange(65,145)},
 ],
};
// Salvage keeps physical proceeds. Telemetry and logbooks travel aboard
// until sold. Practice quotes the same manifest without touching a save.
function outcomePayment(signal,variant){
 const profile=Ports.contactProfile(signal);
 const archive=profile.value||variant.recording;
 const value=profile.value||variant.credits?.()||0;
 return archive?{credits:0,report:{title:profile.value?profile.reward:variant.title,value}}:{credits:value,report:null};
}
function applyRandomOutcomeRewards(next,hereId,variant,signal,opts={}){
 const richVeins=Career.has(next,'rich-veins');
 const rawMat=variant.materials?variant.materials():[0,0,0];
 const materials=richVeins?rawMat.map(n=>n>0?Math.ceil(n*1.15):0):rawMat;
 const {credits,report}=outcomePayment(signal,variant);
 if(report)Ports.fileReport(next,report.title,report.value,hereId);
 let fuelGained=0,hullGained=0,goodAwarded=null,overflow=false;
 if(materials.some(n=>n>0)){
  const cargoIssue=F.logistics.cargoError(next,materials);
  if(!cargoIssue){
   F.logistics.addCargo(next,materials);
   if(materials[0]>0)F.contracts.record(next,'salvage',hereId,materials.reduce((s,n)=>s+n,0));
  }else{
   overflow=true;
   next.cargoDrops??={};
   next.cargoDrops[hereId]=(next.cargoDrops[hereId]||[0,0,0]).map((a,i)=>a+materials[i]);
  }
 }
 if(variant.goods?.length){
  const goodName=pickOne(variant.goods);
  const commodity=Ports.goods.find(item=>item.name===goodName);
  if(commodity){
   if(F.logistics.roomFor(next,'g'+commodity.id)>0){
    next.cargo.goods??={};
    next.cargo.goods[commodity.id]=(next.cargo.goods[commodity.id]??0)+1;
    goodAwarded={id:commodity.id,name:commodity.name,qty:1};
   }
  }
 }
 if(variant.fuel){
  const want=variant.fuel(),cap=F.capacity(next),room=Math.max(0,cap-next.fuel);
  fuelGained=Math.min(room,want);next.fuel+=fuelGained;
 }
 if(variant.hull){
  const want=variant.hull(),maxHull=F.modules.stats(next).hull,room=Math.max(0,maxHull-next.hullHP);
  hullGained=Math.min(room,want);next.hullHP+=hullGained;
 }
 if(credits>0)next.credits=Ports.wallet(next)+credits;
 const rewardParts=[];
 if(report)rewardParts.push(report.title+' · '+report.value+' Mr at port');
 materials.forEach((amount,i)=>{if(amount>0)rewardParts.push('+'+amount+' '+F.resources[i]);});
 if(credits>0)rewardParts.push('+'+credits+' Mr');
 if(goodAwarded)rewardParts.push('+1 '+goodAwarded.name);
 if(fuelGained>0)rewardParts.push('+'+fuelGained+' Fuel');
 if(hullGained>0)rewardParts.push('+'+hullGained+' Hull');
 return {materials,credits,report,fuel:fuelGained,hull:hullGained,good:goodAwarded,overflow,probeCost:opts.probeCost||0,summary:rewardParts.join(', ')};
}
function investigateWithRandomRewards(state,command,now){
 const {signal,here,mode,error}=F.investigationCheck(state,command);
 if(error)return {error};
 const siteName=F.orbitalName(here,signal.site);
 const ambush=ambushFor(state,here,signal);
 if(ambush){
  if(mode==='approach')ambush.approached=true;
  const next=structuredClone(state);
  F.logistics.init(next);F.logistics.advance(next,now);F.modules.sync(next);
  const harvest=F.advanceHarvest(next,now);if(harvest.ejected)return {state:next,message:harvest.ejected};
  if(next.home)next.home.docked=false;
  next.battle={enemy:'Pirate',hp:F.opponents.Pirate.hp,hull:next.hullHP,shield:F.modules.stats(next).shield,turn:1,focused:false,ambush};
  const message='Pirate ambush at '+siteName+'! The '+signal.name.toLowerCase()+' was bait.';
  next.log=[{text:message,kind:'combat'},...(next.log||[])].slice(0,60);
  return {state:next,message};
 }
 const photo=SIGNAL_EVENT_PHOTOS[signal.kind]||'events/cosmic-anomaly.jpg';
 if(signal.kind==='rescue'){
  const baseRes=F.act(state,command,now);
  if(baseRes.error&&!/cargo|hold|space/i.test(baseRes.error))return baseRes;
  if(!baseRes.error&&baseRes.state.rescueOffers?.[signal.id]){
   const offer=baseRes.state.rescueOffers[signal.id];
   const peopleText=offer.people===1?'1 survivor':offer.people+' survivors';
   return {...baseRes,eventOutcome:{kind:'rescue',mode,signalId:signal.id,signalName:signal.name,site:signal.site,photo,title:'Survivors Located Aboard Capsule',description:'Your docking clamps caught the drifting pod at '+siteName+'. '+peopleText+' answered on emergency voice channels and requested safe transit to '+offer.name+'.',materials:[0,0,0],credits:0,fuel:0,hull:0,good:null,overflow:false,rescueOffer:offer}};
  }
  const next=structuredClone(state);
  F.logistics.init(next);F.logistics.advance(next,now);F.modules.sync(next);
  const harvest=F.advanceHarvest(next,now);if(harvest.ejected)return {state:next,message:harvest.ejected};
  if(next.home)next.home.docked=false;
  next.investigated??=[];next.investigated.push(signal.id);
  const variant=pickOne(EVENT_OUTCOME_TABLES.rescueEmpty);
  const rewards=applyRandomOutcomeRewards(next,here.id,variant,signal);
  const message='Distress capsule at '+siteName+' · '+variant.title+(rewards.summary?' ('+rewards.summary+').':'.');
  next.log=[{text:message,kind:'discovery'},...(next.log||[])].slice(0,60);
  return {state:next,message,eventOutcome:{kind:signal.kind,mode,signalId:signal.id,signalName:signal.name,site:signal.site,photo,title:variant.title,description:variant.describe(siteName),...rewards}};
 }
 const next=structuredClone(state);
 F.logistics.init(next);F.logistics.advance(next,now);F.modules.sync(next);
 const harvest=F.advanceHarvest(next,now);if(harvest.ejected)return {state:next,message:harvest.ejected};
 if(next.home)next.home.docked=false;
 let probeCost=0;
 if(signal.life==='Territorial'){
  if(!next.cargo.goods[1])return {error:'A remote probe requires 1 optical glass aboard.'};
  F.logistics.adjustGood(next.cargo,1,-1);probeCost=1;
 }
 next.investigated??=[];next.investigated.push(signal.id);
 const tableKey=signal.kind==='bio'?'bio:'+(signal.life||'Microbial'):signal.kind;
 const variant=pickOne(EVENT_OUTCOME_TABLES[tableKey]||EVENT_OUTCOME_TABLES.dust);
 const rewards=applyRandomOutcomeRewards(next,here.id,variant,signal,{probeCost});
 const logKind=signal.kind==='wreck'||signal.kind==='cache'?'salvage':'discovery';
 const message=signal.name+' at '+siteName+' · '+variant.title+(rewards.summary?' ('+rewards.summary+')':'')+(rewards.overflow?' · Excess salvage cached in orbit.':'.');
 next.log=[{text:message,kind:logKind},...(next.log||[])].slice(0,60);
 return {state:next,message,eventOutcome:{kind:signal.kind,life:signal.life||null,mode,signalId:signal.id,signalName:signal.name,site:signal.site,photo,title:variant.title,description:variant.describe(siteName),...rewards}};
}
function trackWithRandomRewards(state,command,now){
 const baseRes=F.act(state,command,now);
 if(baseRes.error)return baseRes;
 const next=baseRes.state,origin=F.originFor(next),here=F.generateSystem(next.seed,origin);
 const enemyType=here.encounter==='Alien'?'Alien':'Pirate';
 const enemyStats=F.opponents[enemyType];
 const photo=enemyType==='Alien'?SIGNAL_EVENT_PHOTOS['patrol-alien']:SIGNAL_EVENT_PHOTOS['patrol-pirate'];
 const variant=pickOne(EVENT_OUTCOME_TABLES['patrol:'+enemyType]);
 const rewards=applyRandomOutcomeRewards(next,here.id,variant,{kind:'patrol'});
 const message='Tracked '+enemyType.toLowerCase()+' patrol at '+here.name+' · '+variant.title+(rewards.summary?' ('+rewards.summary+').':'.');
 if(Array.isArray(next.log)&&next.log.length)next.log[0]={text:message,kind:'combat'};
 else next.log=[{text:message,kind:'combat'}];
 return {...baseRes,state:next,message,eventOutcome:{kind:'patrol',enemyType,mode:'echo',signalId:here.id+'/patrol',signalName:enemyType+' patrol',site:here.name,photo,title:variant.title,description:variant.describe(here.name)+(enemyStats?' Tactical profile: weak to '+enemyStats.weak+', resists '+enemyStats.resist+'.':''),...rewards,patrolReady:true}};
}
function rescueChoiceWithOutcome(state,command,now){
 const [decision,signalId]=String(command.target||'').split('|');
 const priorOffer=state.rescueOffers?.[signalId],mode=priorOffer?.approached?'approach':'echo';
 const baseRes=F.act(state,command,now);
 if(baseRes.error)return baseRes;
 const next=baseRes.state,photo=SIGNAL_EVENT_PHOTOS.rescue,site=priorOffer?.site||'Outer orbit';
 if(decision==='take'&&priorOffer){
  const peopleText=priorOffer.people===1?'1 survivor':priorOffer.people+' survivors';
  return {...baseRes,eventOutcome:{kind:'rescue',mode,signalId,signalName:'Distress capsule',site,photo,title:'Survivors Safely Aboard',description:'You cycled the airlock and brought '+peopleText+' aboard into passenger quarters. Deliver them to '+priorOffer.name+' to claim the full rescue bounty and frontier standing.',materials:[0,0,0],credits:0,fuel:0,hull:0,good:null,overflow:false,passengersAdded:priorOffer.people,dropOffName:priorOffer.name}};
 }
 if(decision==='leave'&&priorOffer){
  const extraCredits=randRange(20,60);
  next.credits=Ports.wallet(next)+extraCredits;
  const fuelGain=Math.max(0,next.fuel-state.fuel);
  return {...baseRes,state:next,eventOutcome:{kind:'rescue',mode,signalId,signalName:'Distress capsule',site,photo,title:'Emergency Supplies Stripped',description:'You left the distress capsule adrift and stripped its auxiliary battery, hull frame, and beacon transponder. Frontier Standing fell by 6.',materials:[2,0,0],credits:extraCredits,fuel:fuelGain,hull:0,good:null,overflow:false}};
 }
 return baseRes;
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
async function persist(c,p,s,action,before){const stored=structuredClone(s);delete stored.warFront;if(s.home){const data=structuredClone(s.home);stored.homeDocked=!!data.docked;delete data.docked;data.owner=p.id;data.groupId=null;const planet=String(data.planetId??data.planet??'home');if(p.active_base_id){await c.query('UPDATE bases SET data=$1,revision=revision+1 WHERE id=$2 AND owner_player_id=$3',[data,p.active_base_id,p.id]);}else{p.active_base_id=uuid();try{await c.query('INSERT INTO bases(id,world_id,owner_player_id,system_id,planet_key,data) VALUES($1,$2,$3,$4,$5,$6)',[p.active_base_id,WORLD,p.id,data.system,planet,data]);}catch(e){if(e.code==='23505')throw error(409,'Another base already occupies this planet');throw e;}}}delete stored.home;delete stored.sharedSalvage;delete stored.sharedMarket;delete stored.clan;p.revision++;p.state=stored;await c.query('UPDATE players SET state=$1,revision=$2,active_base_id=$3,updated_at=now() WHERE id=$4',[stored,p.revision,p.active_base_id,p.id]);const after=balances(s);if(JSON.stringify(before)!==JSON.stringify(after))await c.query('INSERT INTO economy_ledger(world_id,player_id,action,balances_before,balances_after) VALUES($1,$2,$3,$4,$5)',[WORLD,p.id,action,before,after]);}
const Ports=require('./game/ports.js')(F);
const Expeditions=require('./game/expeditions.js')(F,Ports);
const Career=require('./game/career.js')(F);
const Crew=require('./game/crew.js')(F);
const Life=require('./game/crew-life.js')(F,Crew);
const Derelicts=require('./game/derelicts.js')(F,Crew,require('./game/deckplans.js'),Ports);
const Watch=require('./game/watch.js')(F,Crew,require('./game/deckplans.js'));
// What the crew and squadron layer needs from the server.
const PartyHelp={hydrate,payload,persist,system,balances,wallet:s=>Ports.wallet(s),error,
 onWingProgress(before,after,command){Expeditions.observe(before,after,command);},
 onWingJump(before,after,command){Watch.travelWear(before,after,command);Discoveries.observe(before,after,command,{});Radio.observe(before,after,command);}
};
const Rings=require('./game/rings.js')(F);
// Tuning the ring scanner onto a mineral peak logs that mineral for this ring: exploration data, not ore.
const RING_SCAN_CAP=4000;
function ringScan(state,star,command){
 if(state.scoop||state.battle||state.interstice||state.portDock||state.home?.docked||!F.surveys(state).includes(star.id))
  return {error:'Survey the system and return to flight before logging ring scans.'};
 let id,materials,name;
 if(command.target==='belt'){
  const disk=Rings.withRareStellarDisk(star).disk;
  if(!disk)return {error:'This system has no debris disk.'};
  id=star.id+'/ring-disk';materials=[disk==='asteroid-belt'?'Rocky':'Dusty'];name=disk==='asteroid-belt'?'asteroid belt':'debris disk';
 }else{
  const index=Number(command.index);
  if(!Number.isInteger(index)||index<0||index>=star.planets.length)return {error:'Select a planetary ring.'};
  const planet=star.planets[index];
  if(!planet.rings)return {error:'This planet has no rings.'};
  const kind=Rings.visiblePlanetRings(planet.rings,planet.name,planet.type);
  id=star.id+'/ring-body-'+index;name=planet.name+' rings';
  materials=kind?Rings.ringBandLayout(kind,planet.name,planet.type).map(band=>band.material):[Rings.ringComposition(planet.rings,planet.name,planet.type)[0]];
 }
 const bands=materials.flatMap(material=>Rings.ringScanBands(id,material,state.seed));
 const hit=Number.isFinite(command.frequency)&&bands.find(band=>band.concentration>0&&Math.abs(command.frequency-band.center)<=1.6);
 if(!hit)return {error:'Tune to a mineral peak first.'};
 const key=id+'/'+hit.mineral;
 if((state.ringScans??[]).includes(key))return {error:hit.mineral+' is already logged for this ring.'};
 const next=structuredClone(state);
 next.ringScans=[...(state.ringScans??[]),key].slice(-RING_SCAN_CAP);
 const first=!(state.ringScans??[]).some(entry=>entry.endsWith('/'+hit.mineral));
 const message='Logged '+hit.mineral+' ('+Math.round(hit.concentration*100)+'%) in the '+name+'.'+(first?' New ring mineral in your exploration data.':'');
 next.log=[{text:message,kind:'discovery'},...(next.log||[])].slice(0,60);
 return {state:next,message};
}
// A pilot drops into one band of a ring, mines it by hand in the cockpit, then jumps back out with what the tractor caught.
// Only minerals that band really carries load, the hold limits the rest, and the hull and magazines can only go down.
const RING_RUN_CAP=require('./game/extraction.js').runCap;
function ringMining(state,star,command,now){
 if(state.scoop||state.battle||state.interstice||state.portDock||state.home?.docked||!F.surveys(state).includes(star.id))
  return {error:'Survey the system and return to flight before mining a ring.'};
 let id,materials;
 if(command.target==='belt'){
  const disk=Rings.withRareStellarDisk(star).disk;
  if(!disk)return {error:'This system has no disk to mine.'};
  id=star.id+'/ring-disk';materials=[disk==='asteroid-belt'?'Rocky':'Dusty'];
 }else{
  const index=Number(command.index);
  if(!Number.isInteger(index)||index<0||index>=star.planets.length)return {error:'Select a planetary ring.'};
  const planet=star.planets[index],kind=Rings.visiblePlanetRings(planet.rings,planet.name,planet.type);
  if(!kind)return {error:'This planet has no rings.'};
  id=star.id+'/ring-body-'+index;
  materials=Rings.ringBandLayout(kind,planet.name,planet.type).map(band=>band.material);
 }
 const material=materials[Number(command.band)];
 if(!material)return {error:'Select a ring band.'};
 const allowed=new Set(Rings.ringScanBands(id,material,state.seed).filter(band=>band.concentration>0).map(band=>band.mineral));
 const next=structuredClone(state);
 F.logistics.init(next);F.logistics.advance(next,now);F.modules.sync(next);
 const defeat=command.outcome==='defeat';
 const current=state.hullHP??F.modules.stats(state).hull,reported=Number.isInteger(command.hull)?command.hull:current;
 next.hullHP=defeat?1:Math.max(1,Math.min(current,reported));
 const held=F.modules.ammoOf(state);
 next.ammo={...(state.ammo??{})};
 for(const [type,count] of Object.entries(held)){
  const left=command.ammo?.[type];
  next.ammo[type]=Number.isInteger(left)?Math.max(0,Math.min(count,left)):count;
 }
 const loaded=[];let left=RING_RUN_CAP,spilled=0;
 if(!defeat)for(const [mineral,raw] of Object.entries(command.haul&&typeof command.haul==='object'?command.haul:{})){
  const item=Ports.goods.find(good=>good.name===mineral);
  if(!item||!allowed.has(mineral)||!Number.isInteger(raw)||raw<=0)continue;
  const want=Math.min(raw,left),room=F.logistics.roomFor(next,'g'+item.id),count=Math.min(want,room);
  left-=want;spilled+=want-count;
  if(!count)continue;
  next.cargo.goods??={};
  next.cargo.goods[item.id]=(next.cargo.goods[item.id]??0)+count;
  loaded.push(count+' × '+item.name);
 }
 const kills=Math.max(0,Math.min(Number.isInteger(command.raidKills)?command.raidKills:0,Number.isInteger(command.raiders)?command.raiders:0,2));
 let bounty=0;
 for(let i=0;i<kills;i++)bounty+=randRange(45,130);
 if(bounty)next.credits=Ports.wallet(next)+bounty;
 const message=defeat?'Hull failure in the ring. Emergency jump with 1 hull; the haul was lost.':
  'Jumped out of the '+material.toLowerCase()+' ring'+(loaded.length?' with '+loaded.join(', '):' with nothing in the hold')+'.'+
  (spilled?' The freight hold was full; '+spilled+' units were left behind.':'')+(bounty?' +'+bounty+' Mr pirate bounty.':'');
 next.log=[{text:message,kind:defeat?'combat':'discovery'},...(next.log||[])].slice(0,60);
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
 state.warFront=await portLedger(c,FRONT_LEDGER);
 const known=F.surveys(state);
 if(target&&!known.includes(target))throw error(404,'Survey this system before requesting its market data.');
 const ids=target?[target]:known;
 const {rows}=await c.query(`SELECT s.data,s.custom_name,m.inventory FROM systems s
  LEFT JOIN port_markets m ON m.world_id=s.world_id AND m.system_id=s.system_id
  WHERE s.world_id=$1 AND s.system_id=ANY($2::text[])`,[WORLD,ids]);
 const prices=await marketPrices(c);
 const now=Date.now();
 const markets=rows.map(({data:star,custom_name,inventory})=>{
  const site=Ports.sites(state.seed,star,state.warFront)[0];
  const name=custom_name??star.name;
  if(!site)return {id:star.id,name,market:false};
  const ledger=Ports.produce(state,star,site,inventory??{},now);
  const items=Ports.market(state,star,site,ledger,now,prices);
  const profile=Ports.profile(star,site);
  return {id:star.id,name,market:true,...profile,front:Ports.report(state,star,site,ledger,now,items),port:site.name,standing:Ports.standing(state,site),...Ports.marketBudget(star,site,ledger,now),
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
 const site=Ports.sites(state.seed,origin,state.warFront).find(item=>item.id===command.site);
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
 if(!Ports.sites(state.seed,arrival,state.warFront).length)return issue('There is no market at the destination.');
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
   qty>F.logistics.roomFor({...ship,career:state.career},'g'+input.id)||!Number.isFinite(ship.fuel)||ship.fuel<2*fuel+freightReserve)
  return issue('Check price limit, origin stock, Morrows, fitted freight space and round-trip fuel reserve.');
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
  const site=Ports.sites(state.seed,destination,state.warFront)[0];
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
   ship.cargo??={items:{},goods:{}};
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
// Crew and mercenaries: hiring needs the port's board; the rest works anywhere.
async function crewCommand(c,p,state,user,command){
 if(state.battle)return {error:'Finish the engagement first.'};
 const ctx={now:Date.now(),debug:F.debugMode(state)};
 if(command.type==='crew-hire'||command.type==='crew-heal'){
  const here=await system(c,p,state.location);
  if(!F.surveys(state).includes(here.id))return {error:'Contact a surveyed local port.'};
  ctx.star=here;ctx.site=Ports.sites(state.seed,here,state.warFront).find(site=>site.id===(command.site||state.portDock));
 }
 if(command.type==='crew-clan')ctx.clan=(await clanMembership(c,user))?.clan||null;
 return Crew.act(state,command,ctx);
}
async function portCommand(c,p,state,command){
 const now=Date.now();
 const here=await system(c,p,state.location);
 const input=await portLedger(c,state.location);
 const local=Ports.sites(state.seed,here,state.warFront).find(site=>site.id===command.site);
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
const Radio=require('./game/receiver.js')(F,Ports);
const Surface=require('./game/surface.js');
const Discoveries=require('./game/discoveries.js')(F,Ports,require('./game/comets.js'));
const Operations=require('./game/operations.js')(F,Ports,Discoveries);
const Colony=require('./game/homebase-v2.js')(F);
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
function sanitizeLandingSite(raw){
 if(!raw||typeof raw!=='object')return null;
 let u=Number(raw.u),v=Number(raw.v);
 if(!Number.isFinite(u)||!Number.isFinite(v))return null;
 const d=Math.hypot(u,v);
 if(d>0.82){u=u/d*0.82;v=v/d*0.82;}
 u=Math.round(u*10000)/10000;
 v=Math.round(v*10000)/10000;
 let lat=Number(raw.lat),lon=Number(raw.lon);
 if(!Number.isFinite(lat))lat=-Math.asin(Math.max(-1,Math.min(1,v)))*180/Math.PI;
 if(!Number.isFinite(lon)){const cosLat=Math.max(0.08,Math.sqrt(Math.max(0,1-v*v)));lon=Math.asin(Math.max(-1,Math.min(1,u/cosLat)))*180/Math.PI;}
 lat=Math.round(Math.max(-90,Math.min(90,lat))*10)/10;
 lon=Math.round(Math.max(-180,Math.min(180,lon))*10)/10;
 const terrain=typeof raw.terrain==='string'?raw.terrain.replace(/[^\w\s/-]/g,'').trim().slice(0,40):'';
 return {u,v,lat,lon,water:Boolean(raw.water),...(terrain?{terrain}:{})};
}
// Hangar upgrades run through Colony v2 (base-build); v2 hangars go to level 6.
const HANGAR_MAX_LEVEL=6;
function hangarCapacity(s){const tier=F.logistics.level(s,'garage');return tier?4+tier*4:1;}
function buildHullWithHangar(s,command,now){
 const idx=Number(command.tier),hull=F.logistics.hulls[idx],err=F.logistics.remoteError(s);
 if(!hull)return {error:'Select a hull.'};
 if(hull.drydock)return {error:'Laid down at a clan Capital Drydock.'};
 if(err)return {error:err};
 if(!F.logistics.level(s,'garage')||!F.logistics.level(s,'shipyard'))return {error:'Build a hangar and shipyard.'};
 if(!F.debugMode(s)&&F.logistics.level(s,'shipyard')<hull.shipyardLevelReq)return {error:'Requires shipyard level '+hull.shipyardLevelReq+'.'};
 if(s.home.jobs.shipyard)return {error:'The shipyard is busy.'};
 const cap=hangarCapacity(s);
 if(s.home.ships.length>=cap)return {error:F.logistics.level(s,'garage')<HANGAR_MAX_LEVEL?'The hangar is full. Upgrade the Hangar for more bays.':'The hangar is full.'};
 if(!F.debugMode(s)){
  if(!hull.cost.every((v,i)=>(s.resources[i]||0)>=v)||F.logistics.availableItem(s,'parts')<hull.parts)return {error:'Gather the materials and components.'};
 }
 const next=structuredClone(s);F.logistics.advance(next,now);
 if(!F.debugMode(next)){next.resources=next.resources.map((v,i)=>v-hull.cost[i]);F.logistics.spendItem(next,'parts',hull.parts);}
 next.home.jobs.shipyard={recipe:'hull',index:idx,endsAt:now+F.logistics.jobDuration(next,'shipyard',hull.time)};
 return {state:next,message:'Started construction on a '+hull.name+'.'};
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
  const clanSite=sanitizeLandingSite(command.site);
  if(clanSite&&result.base)result.base.site=clanSite;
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
 const message='Anomaly survey · '+F.orbitalName(star,planet.name)+' · 180 Mr at port. Its origin is unknown.';
 const next=structuredClone(state);
 next.ruinMission.logged=true;
 Ports.fileReport(next,'Anomalous world survey',180);
 next.log=[{text:message,kind:'discovery'},...state.log].slice(0,60);
 return {state:next,message};
}
async function payload(c,p,s,user){
 const rawMarket=await portLedger(c,s.location);
 // Players see the territorial boundary, but only get reports for systems they surveyed.
 if(s.warFront){
  const known=new Set(F.surveys(s));
  const visible=rows=>Object.fromEntries(Object.entries(rows??{}).filter(([id])=>known.has(id)));
  s={...s,warFront:{...s.warFront,control:visible(s.warFront.control),records:visible(s.warFront.records)}};
 }
 const record=F.recordAt(s.seed,s.location);
 const local=record&&F.surveys(s).includes(record.id)?Ports.sites(s.seed,F.generateSystem(s.seed,record),s.warFront)[0]:null;
 s={...s,marketPrices:await marketPrices(c),portMarket:local?Ports.produce(s,record,local,rawMarket,Date.now()):rawMarket,clan:await clanView(c,s,user)};
 const records=await c.query('SELECT system_id,data FROM systems WHERE world_id=$1 AND system_id=ANY($2::text[])',[WORLD,F.surveys(s)]);
 const first=await c.query('SELECT system_id FROM systems WHERE world_id=$1 AND first_discovered_by=$2',[WORLD,p.id]);
 const names=await c.query(`SELECT system_id AS id,custom_name AS name,COALESCE(named_by_base=$2,false) AS "namedByYou",data->>'type' AS type
   FROM systems WHERE world_id=$1 AND custom_name IS NOT NULL ORDER BY system_id`,[WORLD,p.active_base_id]);
 names.rows=names.rows.filter(row=>F.chartable(s,row)).map(({id,name,namedByYou})=>({id,name,namedByYou}));
 const firstDiscoveries=first.rows.map(row=>row.system_id);
 const systems=records.rows.map(({data})=>({...F.withStellarDiameters(data),
  planets:F.withPlanetaryBodies(SEED,data.id,data.planets,F.withStellarDiameters(data)),
  encounter:F.activityEncounter(SEED,data)??data.encounter,
  signals:F.filterHumanSignals(SEED,data,data.signals)
 }));
 return {state:s,serverNow:Date.now(),fleet:F.logistics.fleet(s),revision:p.revision,pilot:user.username,canImport:!p.started&&!p.imported_at,world:{id:WORLD,seed:SEED,generatorVersion:GENERATOR,engineHash:ENGINE_HASH,preservedSystems,preservedHumanSignals,preservedBodySystems,preservedAmmoniaSystems,preservedEarthlikeSystems,preservedRogueSystems,preservedRogueWorlds,preservedVarietySystems,preservedNebulaSystems,preservedNebulaFindSystems,preservedStellarSystems,preservedStellarFamilies,preservedStellarVariables,preservedStellarEnvironments,preservedStellarBinaries},systems,firstDiscoveries,systemNames:names.rows,exploration:explorationData(s,systems)};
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
 if(path==='/api/sim-outcome'&&req.method==='GET'){
  const kind=url.searchParams.get('kind')||'wreck';
  const life=url.searchParams.get('life')||'';
  const enemy=url.searchParams.get('enemy')||'Pirate';
  const site=url.searchParams.get('site')||'Outer orbit';
  const survivors=url.searchParams.get('survivors')==='1';
  if(kind==='patrol'){
   const enemyType=enemy==='Alien'?'Alien':'Pirate';
   const enemyStats=F.opponents[enemyType];
   const variant=pickOne(EVENT_OUTCOME_TABLES['patrol:'+enemyType]);
   const materials=variant.materials?variant.materials():[0,0,0];
   const {credits,report}=outcomePayment({kind},variant);
   const photo=enemyType==='Alien'?SIGNAL_EVENT_PHOTOS['patrol-alien']:SIGNAL_EVENT_PHOTOS['patrol-pirate'];
   return send(res,200,{kind:'patrol',enemyType,mode:'echo',signalName:enemyType+' patrol',site,photo,title:variant.title,description:variant.describe(site)+(enemyStats?' Tactical profile: weak to '+enemyStats.weak+', resists '+enemyStats.resist+'.':''),materials,credits,report,fuel:0,hull:0,good:null,overflow:false,patrolReady:true});
  }
  if(kind==='rescue'&&survivors){
   const people=randRange(1,3);
   return send(res,200,{kind:'rescue',mode:'echo',signalName:'Distress capsule',site,photo:SIGNAL_EVENT_PHOTOS.rescue,title:'Survivors Located Aboard Capsule',description:'Your docking clamps caught the drifting pod at '+site+'. '+(people===1?'1 survivor':people+' survivors')+' answered on emergency voice channels and requested safe transit to Haven Exchange.',materials:[0,0,0],credits:0,fuel:0,hull:0,good:null,overflow:false,rescueOffer:{id:'sim-rescue',people,name:'Haven Exchange'}});
  }
  const tableKey=kind==='bio'?'bio:'+(life||'Microbial'):kind==='rescue'?'rescueEmpty':kind;
  const variant=pickOne(EVENT_OUTCOME_TABLES[tableKey]||EVENT_OUTCOME_TABLES.wreck);
  const materials=variant.materials?variant.materials():[0,0,0];
  const {credits,report}=outcomePayment({kind,life},variant);
  const fuel=variant.fuel?variant.fuel():0;
  const hull=variant.hull?variant.hull():0;
  const goodName=variant.goods?.length?pickOne(variant.goods):null;
  const good=goodName?{id:'sim',name:goodName,qty:1}:null;
  const sigInfo=F.signalTypes[kind];
  const signalName=kind==='bio'?(life||'Microbial')+' life':sigInfo?.name||'Deep-space contact';
  const mode=F.signalMode({kind});
  return send(res,200,{kind,life:life||null,mode,signalName,site,photo:SIGNAL_EVENT_PHOTOS[kind]||'events/cosmic-anomaly.jpg',title:variant.title,description:variant.describe(site),materials,credits,report,fuel,hull,good,overflow:false,probeCost:life==='Territorial'?1:0});
 }
 if(['/api/auth/register','/api/auth/login'].includes(path)&&req.method==='POST')return login(req,res,await body(req),path.endsWith('register'));
 const user=await auth(req);
 if(path==='/api/party'&&req.method==='GET')return send(res,200,await Party.status(pool,WORLD,user,PartyHelp));
 if(path==='/api/social'&&req.method==='GET')return send(res,200,{...await Social.status(pool,WORLD,user),party:await Party.status(pool,WORLD,user,PartyHelp)});
 if(path==='/api/social'&&req.method==='POST'){
  const action=await body(req);
  if(/^(crew|squad|party)-/.test(String(action?.type)))return send(res,200,await transaction(async c=>{const party=await Party.run(c,WORLD,user,action,error,PartyHelp);return {...await Social.status(c,WORLD,user),party};}));
  return send(res,200,await transaction(async c=>({...await Social.run(c,WORLD,user,action,error),party:await Party.status(c,WORLD,user,PartyHelp)})));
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
  const star=F.recordAt(SEED,id);
  if(!star)throw error(404,'System not found');
  if(star.type==='Rogue system'){
   const {rows:[pilot]}=await pool.query('SELECT state FROM players WHERE user_id=$1 AND world_id=$2',[user.id,WORLD]);
   if(!pilot||!F.chartable(pilot.state,star))throw error(404,'System not found');
  }
  const result=await pool.query(`SELECT u.username,p.state->'career'->'xp'->>'exploration' AS xp FROM systems s JOIN players p ON p.id=s.first_discovered_by JOIN users u ON u.id=p.user_id WHERE s.world_id=$1 AND s.system_id=$2`,[WORLD,id]);
  const owners=await pool.query(`SELECT DISTINCT u.username FROM bases b JOIN players p ON p.id=b.owner_player_id
    JOIN users u ON u.id=p.user_id WHERE b.world_id=$1 AND b.system_id=$2 AND b.clan_id IS NULL ORDER BY u.username`,[WORLD,id]);
  const owner=await systemOwner(pool,id);
  return send(res,200,{firstFoundBy:result.rows[0]?.username??null,firstFoundLegend:Career.levelOf(Number(result.rows[0]?.xp)||0)>=30,owners:owners.rows.map(row=>row.username),
   ownedBy:owner.clan?{clan:owner.clan}:owner.pilot?{pilot:owner.pilot}:null});
 }
 if(path==='/api/world'&&req.method==='GET'){const counts=await pool.query('SELECT (SELECT count(*) FROM systems WHERE world_id=$1) AS systems,(SELECT count(*) FROM players WHERE world_id=$1) AS pilots,(SELECT count(*) FROM bases WHERE world_id=$1) AS bases',[WORLD]);return send(res,200,{id:WORLD,seed:SEED,generatorVersion:GENERATOR,...counts.rows[0]});}
 if(['/api/state','/api/export'].includes(path)&&req.method==='GET'){const data=await transaction(async c=>{const p=await lockPlayer(c,user),s=await hydrate(c,p),before=balances(s);const now=Date.now(),crewPaid=Crew.settle(s,now),production=F.logistics.advance(s,now),colonyTick=s.home?Colony.finishJobs(s,now):false,harvest=F.advanceHarvest(s,now);const freight=await settleFreight(c,p,s,now);if(production||colonyTick||crewPaid||harvest.fuelChanged||harvest.ejected||freight)await persist(c,p,s,harvest.ejected?'emergency-ejection':(production||colonyTick||crewPaid)?'production-tick':'scoop-progress',before);const own={...await payload(c,p,s,user),...(harvest.ejected?{message:harvest.ejected}:{})};return path==='/api/state'?Party.state(c,WORLD,user,own,PartyHelp):own;});return send(res,200,data,path.endsWith('export')?{'Content-Disposition':'attachment; filename="frontier-pilot-save.json"'}:{});}
 if(path==='/api/import'&&req.method==='POST'){const data=await body(req);return send(res,200,await transaction(async c=>{const p=await lockPlayer(c,user);if(p.started||p.imported_at)throw error(409,'This pilot already has a server game. Create a separate pilot to import without overwriting it');const s=structuredClone(data.state);delete s.interstice;validateSave(s);delete s.sharedSalvage;delete s.sharedMarket;delete s.homeDocked;F.logistics.init(s);F.modules.sync(s);s.hullHP??=F.modules.stats(s).hull;await c.query('INSERT INTO save_imports(id,player_id,original_state) VALUES($1,$2,$3)',[uuid(),p.id,data.state]);const before=balances(fresh());await persist(c,p,s,'legacy-import',before);p.imported_at=new Date();await c.query('UPDATE players SET imported_at=now(),started=true WHERE id=$1',[p.id]);p.started=true;for(const id of new Set([s.location,...F.surveys(s)]))await system(c,p,id);for(const id of s.mined||[])await c.query('INSERT INTO world_salvage(world_id,system_id,mined_at,player_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[WORLD,id,s.salvageTimes?.[id]||Date.now(),p.id]);return payload(c,p,await hydrate(c,p),user);}));}
 if(path==='/api/commands'&&req.method==='POST'){const data=await body(req);if(!/^[a-f0-9-]{36}$/.test(data.requestId||'')||!Number.isInteger(data.revision)||!data.command||typeof data.command.type!=='string')throw error(400,'Invalid command request');validateTree(data.command);const actor=user;return send(res,200,await transaction(async c=>{const ctx=await Party.route(c,WORLD,actor,data.command,error,lockPlayer),p=ctx.p,user=ctx.user;const prior=await c.query('SELECT command,response FROM commands WHERE player_id=$1 AND request_id=$2',[p.id,data.requestId]);if(prior.rowCount){if(JSON.stringify(prior.rows[0].command)!==JSON.stringify(JSON.parse(JSON.stringify(data.command)))){ // JSONB key ordering is not significant
 const stable=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort()));if(stable(prior.rows[0].command)!==stable(data.command))throw error(409,'Request ID reused with another command');}
 return prior.rows[0].response;}
 if(p.revision!==data.revision)throw error(409,'Your game changed in another tab/device. Refreshing the server save; try the action again');const s=await hydrate(c,p),before=balances(s);Crew.settle(s,Date.now());let result;
 if(s.interstice?.site&&data.command.type!=='exit-interstice'&&!(data.command.type==='receiver'&&data.command.op==='resolve'))
   result={error:'Jump out of the signal site before taking another action.'};
 else if(s.sortie&&data.command.type!=='front-end')result={error:'Finish the current operation or withdraw first.'};
 else if(data.command.type==='ship-watch')result=Watch.act(s,data.command);
 else if(data.command.type==='crew-story')result=Life.act(s,data.command);
 else if(data.command.type==='debug-discovery')result=Discoveries.seed(s,data.command);
 else if(data.command.type==='escort-hail')result=Discoveries.intercept(s,data.command);
 else if(data.command.type==='port-dock'&&Discoveries.blockDock(s))result={error:Discoveries.hail};
 else if(data.command.type==='derelict')result=Derelicts.act(s,data.command);
 else if(data.command.type==='receiver')result=Radio.act(s,data.command);
 else if(data.command.type==='traffic'){
  const prices=['buy','sell'].includes(data.command.op)?await marketPrices(c):{};
  result=Ports.traffic.act(s,Rings.withRareStellarDisk(await system(c,p,s.location)),data.command,Date.now(),prices);
 }
 else if(data.command.type==='surface-return')result=Surface.act(s,await system(c,p,s.location),data.command,Ports);
 else if(['front-start','front-end','field-repair'].includes(data.command.type)){
  const here=await system(c,p,s.location);
  const ledger=await portLedger(c,s.location);
  result=Operations.act(s,here,ledger,data.command,Date.now());
  if((result.state?.warFront?.revision??0)>(s.warFront?.revision??0))
    await writePortLedger(c,FRONT_LEDGER,result.state.warFront);
  if(!result.error&&result.ledger!==ledger)await writePortLedger(c,s.location,result.ledger);
 }else if(data.command.type==='economy-base-price'){
  result=await setMarketPrice(c,s,data.command);
 }else if(['base-hull','base-refit'].includes(data.command.type)){
  const refit=data.command.type==='base-refit';
  const fees=refit?{total:Ports.refitLabor(s),license:0}:Ports.shipyardFees(s,data.command.tier);
  if(Ports.wallet(s)<fees.total)result={error:'Shipyard fee requires '+fees.total+' Mr.'};
  else{
   result=refit?F.act(s,data.command,Date.now()):buildHullWithHangar(s,data.command,Date.now());
   if(!result.error){
    result.state.credits=Ports.wallet(s)-fees.total;
    if(fees.license)result.state.hullLicenses=[...(s.hullLicenses??[]),data.command.tier];
    if(fees.total>0)result.message+=' Shipyard fees '+fees.total+' Mr.';
   }
  }
 }else if(data.command.type.startsWith('base-v2-')){
  const cmd=data.command.type==='base-v2-colonize'&&data.command.site?{...data.command,site:sanitizeLandingSite(data.command.site)}:data.command;
  result=Colony.act(s,cmd,Date.now());
 }else if(data.command.type==='base-build'&&s.home){
  result=Colony.act(s,{...data.command,type:'base-v2-upgrade'},Date.now());
 }else if(data.command.type==='base-place'&&s.home){
  result=Colony.act(s,{...data.command,type:'base-v2-place'},Date.now());
 }else if(s.clanOrigin&&(data.command.type==='base-select'||data.command.type==='hull')){result={error:'Return your clan vessel to the Clan Base berth before switching hulls or boarding a personal ship.'};}else if((s.freightRuns??[]).some(run=>(data.command.type==='base-select'&&run.ship===data.command.target)||
 (data.command.type==='base-route-ship'&&typeof data.command.target==='string'&&data.command.target.endsWith('/'+run.ship)))){result={error:'That ship is currently dispatched on a freight run.'};}else if(data.command.type==='ring-scan'){result=ringScan(s,await system(c,p,s.location),data.command);}else if(data.command.type==='ring-mine'){result=ringMining(s,await system(c,p,s.location),data.command,Date.now());}else if(data.command.type==='discovery'){result=data.command.id==='convoy'&&['record','inspect'].includes(data.command.action)?{error:'Launch the recovery flight first.'}:Discoveries.act(s,data.command);}else if(data.command.type==='mirror-investigate'){result={error:'Continue in Missions → Exploration → Through the Mirror.'};}else if(data.command.type==='ruin-investigate'){
 const star=await system(c,p,s.location);
 if(!s.ruinMission){
  const planet=firstRuin(star);
  if(planet&&F.surveys(s).includes(star.id))s.ruinMission={system:star.id,planet:planet.name,logged:false};
 }
 result=surveyRuin(s,star);
 }else if(data.command.type.startsWith('port-')&&data.command.type!=='port-service'){result=await portCommand(c,p,s,data.command);}else if(data.command.type==='port-service'){result={error:'Contact the port and dock before requesting service.'};}else if(data.command.type==='name-home-system'){result=await nameHomeSystem(c,p,s,data.command);}else if(data.command.type==='bookmark-name'){result=nameBookmark(s,data.command);}else if(data.command.type==='sample-comet'){result=sampleComet(s,data.command);}else if(data.command.type==='maw-investigate'){result=mawInvestigate(s);}else if(data.command.type==='squad-hull'){result=Party.hull(s,data.command);}else if(data.command.type==='combat-resolve'){result=combatResolve(s,data.command);if(!result.error&&s.battle?.raid){result.state.victories=s.victories;if(data.command.outcome==='victory'&&await clanRaidKill(c,user,s.battle.raid,Career.has(s,'raid-veteran')))result.message='Raider down. The clan defense counts your kill. '+result.message;}}else if(data.command.type.startsWith('clan-')){result=await clanCommand(c,p,s,user,data.command);}else if(data.command.type.startsWith('crew-')){result=await crewCommand(c,p,s,user,data.command);}else if(data.command.type==='base-found'&&!s.home){
 const claimErr=await foundingCheck(c,p,s);
 if(claimErr)result={error:claimErr};
 else{
  const foundStar=await system(c,p,s.location);
  const foundPlanet=foundStar?.planets?.find(pl=>pl.name===data.command.target);
  if(foundPlanet&&!Colony.isEligibleWorld(foundPlanet.type))result={error:`${foundPlanet.type} cannot host a Personal Homebase. Choose Rocky, Desert, Ocean world, Ice world, Ammonia terrestrial world, Iron world, Volcanic / Magma, or Earthlike world.`};
  else{try{result=F.act(s,data.command,Date.now(),ctx.party?.kind==='squad'?false:rollInterstice(data.command));}catch{throw error(400,'Command is not valid for this game state');}}
 }
}else if(data.command.type==='base-site'){const site=sanitizeLandingSite(data.command.site);if(!s.home)result={error:'Found a homebase first.'};else if(!site)result={error:'Invalid landing site coordinates.'};else{s.home.site=site;const ns=site.lat>=0?'N':'S',ew=site.lon>=0?'E':'W';result={state:s,message:`Landing coordinates locked: ${Math.abs(site.lat).toFixed(1)}°${ns}, ${Math.abs(site.lon).toFixed(1)}°${ew}.`};}}else if(data.command.type==='debug-set-fuel'){result=debugSetFuel(s,data.command);}else if(data.command.type==='debug-interstice'){result=debugInterstice(s);}else if(data.command.type==='exit-interstice'&&s.interstice?.debug===true&&(!data.command.target||data.command.target===s.location)){delete s.interstice;result={state:s,message:'Returned from In-Between.'};}else if(data.command.type==='investigate'){result=investigateWithRandomRewards(s,data.command,Date.now());}else if(data.command.type==='track'){result=trackWithRandomRewards(s,data.command,Date.now());}else if(data.command.type==='rescue-choice'){result=rescueChoiceWithOutcome(s,data.command,Date.now());}else{try{result=F.act(s,data.command,Date.now(),ctx.party?.kind==='squad'?false:rollInterstice(data.command));}catch{throw error(400,'Command is not valid for this game state');}}if(result.error)return Party.dress(c,WORLD,ctx,{...await payload(c,p,s,user),error:result.error});const next=result.state;
 if(next.location!==s.location||next.interstice)delete next.portDock;
 if(next.interstice&&!s.interstice&&!next.interstice.debug&&!next.interstice.site){
  if(!next.lightEaterMission){
   next.lightEaterMission={from:s.location,destination:next.interstice.target,seenAt:Date.now()};
   next.log=[{kind:'discovery',text:'Recorded an inverted void star in In-Between. Investigation added to Missions.'},...next.log].slice(0,60);
  }
 }
 if(s.interstice&&!s.interstice.debug&&!s.interstice.site&&!next.interstice&&data.command.type==='exit-interstice'&&!next.lightEaterMission?.exit){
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
 if(data.command.type==='base-found'&&next.home&&!s.home){const site=sanitizeLandingSite(data.command.site);if(site)next.home.site=site;Colony.ensureV2(next,Date.now());}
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
 }
 if(data.command.type==='faint'&&next.faintScans?.includes(next.location)){
  const here=F.generateSystem(next.seed,F.originFor(next));
  const sources=F.systemSignals(next.seed,here).filter(r=>F.faintSignal(r)&&!next.investigated?.includes(r.id));
  const message=sources.map(r=>r.name+' · '+F.orbitalName(here,r.site)).join(' / ');
  if(message){
   result.message=message+' · Open Scanner → Local contacts.';
   next.log[0]={text:result.message,kind:'discovery'};
  }
 }
 const loss=Ports.loseData(next,data.command);
 if(loss){
  result.message=[result.message,loss].filter(Boolean).join(' ');
  next.log=[{kind:'combat',text:loss},...(next.log||[])].slice(0,60);
 }
 if(data.command.type==='combat-resolve')Operations.damage(next,s.hullHP-next.hullHP);
 Discoveries.observe(s,next,data.command,result);
 Radio.observe(s,next,data.command);
 Expeditions.observe(s,next,data.command,result);
 Crew.commission(next);
 Watch.observe(s,next,data.command,result);
 Life.observe(s,next,data.command,result);
 if(data.command.type==='bookmark-remove')delete next.bookmarkNames?.[data.command.target];Career.award(s,next,data.command,Ports.wallet);Crew.award(s,next);await Party.after(c,WORLD,ctx,s,next,data.command,PartyHelp);validateSave(next);if(data.command.type==='mine')await c.query('INSERT INTO world_salvage(world_id,system_id,mined_at,player_id) VALUES($1,$2,$3,$4) ON CONFLICT(world_id,system_id) DO UPDATE SET mined_at=excluded.mined_at,player_id=excluded.player_id',[WORLD,next.location,Date.now(),p.id]);if(data.command.type==='base-barter'){const ready=next.home?.beaconTrades?.[data.command.target];if(ready)await c.query('INSERT INTO world_market(world_id,offer_id,ready_at) VALUES($1,$2,$3) ON CONFLICT(world_id,offer_id) DO UPDATE SET ready_at=excluded.ready_at',[WORLD,data.command.target,ready]);}await system(c,p,next.location,s.location!==next.location);if(result.scanned)await system(c,p,result.scanned.id);await persist(c,p,next,data.command.type,before);p.started=true;await c.query('UPDATE players SET started=true WHERE id=$1',[p.id]);const response={...await payload(c,p,await hydrate(c,p),user),message:result.message,scanned:result.scanned,...(result.derelict?{derelict:result.derelict}:{}),...(result.encounter?{encounter:result.encounter}:{}),...(result.eventOutcome?{eventOutcome:result.eventOutcome}:{})};await c.query('INSERT INTO commands(player_id,request_id,command,response) VALUES($1,$2,$3,$4)',[p.id,data.requestId,data.command,response]);return Party.dress(c,WORLD,ctx,response);}));}
 throw error(404,'Not found');
}
// Once, before rogue systems first generate in a world: every system it already knows keeps the star it had.
// The deploy check (deploy/world.cjs) runs the same statement before it verifies the existing systems.
// Known systems, and stars seen only through a deep scan, keep the types they had before the newer ones.
// And once more for the three newer kinds of nebula.
const NEBULA_PRESERVE_SQL="UPDATE worlds w SET nebula_catalog_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id=$1 AND w.nebula_catalog_preserved IS NULL";
const NEBULA_FINDS_PRESERVE_SQL="UPDATE worlds w SET nebula_finds_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id=$1 AND w.nebula_finds_preserved IS NULL";
const STELLAR_STAGES_PRESERVE_SQL="UPDATE worlds w SET stellar_stages_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id=$1 AND w.stellar_stages_preserved IS NULL";
const STELLAR_FAMILIES_PRESERVE_SQL="UPDATE worlds w SET stellar_families_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id=$1 AND w.stellar_families_preserved IS NULL";
const ROGUE_WORLDS_PRESERVE_SQL=`UPDATE worlds w SET rogue_worlds_preserved=ARRAY(
 SELECT system_id AS x FROM systems WHERE world_id=w.id AND data->>'type'='Rogue system'
 UNION SELECT scan.key FROM players p CROSS JOIN LATERAL
   jsonb_each_text(CASE WHEN jsonb_typeof(p.state->'deepScans')='object' THEN p.state->'deepScans' ELSE '{}'::jsonb END) scan
   WHERE p.world_id=w.id AND scan.value='Rogue system' ORDER BY x
) WHERE w.id=$1 AND w.rogue_worlds_preserved IS NULL`;
const STELLAR_BINARIES_PRESERVE_SQL=`UPDATE worlds w SET stellar_binaries_preserved=ARRAY(
 SELECT system_id AS x FROM systems WHERE world_id=w.id
 UNION SELECT unnest(w.catalog_preserved)
 UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object'
 EXCEPT SELECT unnest(w.stellar_variables_preserved)
 EXCEPT SELECT unnest(w.stellar_environments_preserved) ORDER BY x
) WHERE w.id=$1 AND w.stellar_binaries_preserved IS NULL`;
const STELLAR_ENVIRONMENTS_PRESERVE_SQL=`UPDATE worlds w SET stellar_environments_preserved=ARRAY(
 SELECT system_id AS x FROM systems WHERE world_id=w.id
 UNION SELECT unnest(w.catalog_preserved)
 UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object'
 EXCEPT SELECT unnest(w.stellar_variables_preserved) ORDER BY x
) WHERE w.id=$1 AND w.stellar_environments_preserved IS NULL`;
const STELLAR_VARIABLES_PRESERVE_SQL="UPDATE worlds w SET stellar_variables_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id=$1 AND w.stellar_variables_preserved IS NULL";
const VARIETY_PRESERVE_SQL="UPDATE worlds w SET variety_catalog_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id=$1 AND w.variety_catalog_preserved IS NULL";
const ROGUE_PRESERVE_SQL='UPDATE worlds w SET rogue_catalog_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved)) q ORDER BY x) WHERE w.id=$1 AND w.rogue_catalog_preserved IS NULL';
async function start(){await transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(7659001)');await c.query(fs.readFileSync(__dirname+'/schema.sql','utf8'));await c.query('INSERT INTO worlds(id,seed,generator_version) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[WORLD,SEED,GENERATOR]);await c.query('UPDATE worlds SET engine_hash=$1 WHERE id=$2 AND engine_hash IS NULL',[ENGINE_HASH,WORLD]);await c.query(ROGUE_PRESERVE_SQL,[WORLD]);await c.query(ROGUE_WORLDS_PRESERVE_SQL,[WORLD]);await c.query(VARIETY_PRESERVE_SQL,[WORLD]);await c.query(NEBULA_PRESERVE_SQL,[WORLD]);await c.query(NEBULA_FINDS_PRESERVE_SQL,[WORLD]);await c.query(STELLAR_STAGES_PRESERVE_SQL,[WORLD]);await c.query(STELLAR_FAMILIES_PRESERVE_SQL,[WORLD]);await c.query(STELLAR_VARIABLES_PRESERVE_SQL,[WORLD]);await c.query(STELLAR_ENVIRONMENTS_PRESERVE_SQL,[WORLD]);await c.query(STELLAR_BINARIES_PRESERVE_SQL,[WORLD]);const w=(await c.query('SELECT * FROM worlds WHERE id=$1',[WORLD])).rows[0];if(w.seed!==SEED||w.generator_version!==GENERATOR||w.engine_hash!==ENGINE_HASH)throw new Error('World generator version mismatch; migration required');preservedSystems=w.catalog_preserved;F.preserveCatalogSystems(preservedSystems);preservedHumanSignals=w.human_signal_preserved;F.preserveHumanSignals(preservedHumanSignals);preservedBodySystems=w.body_catalog_preserved;F.preserveBodyCatalog(preservedBodySystems);preservedAmmoniaSystems=w.ammonia_catalog_preserved;F.preserveAmmoniaCatalog(preservedAmmoniaSystems);preservedEarthlikeSystems=w.earthlike_catalog_preserved;F.preserveEarthlikeCatalog(preservedEarthlikeSystems);preservedRogueSystems=w.rogue_catalog_preserved??[];F.preserveRogueCatalog(preservedRogueSystems);preservedRogueWorlds=w.rogue_worlds_preserved??[];F.preserveRogueWorlds(preservedRogueWorlds);preservedVarietySystems=w.variety_catalog_preserved??[];F.preserveVarietyCatalog(preservedVarietySystems);preservedNebulaSystems=w.nebula_catalog_preserved??[];F.preserveNebulaCatalog(preservedNebulaSystems);preservedNebulaFindSystems=w.nebula_finds_preserved??[];F.preserveNebulaFinds(preservedNebulaFindSystems);preservedStellarSystems=w.stellar_stages_preserved??[];F.preserveStellarStages(preservedStellarSystems);preservedStellarFamilies=w.stellar_families_preserved??[];F.preserveStellarFamilies(preservedStellarFamilies);preservedStellarVariables=w.stellar_variables_preserved??[];F.preserveStellarVariables(preservedStellarVariables);preservedStellarEnvironments=w.stellar_environments_preserved??[];F.preserveStellarEnvironments(preservedStellarEnvironments);preservedStellarBinaries=w.stellar_binaries_preserved??[];F.preserveStellarBinaries(preservedStellarBinaries);});http.createServer((req,res)=>{route(req,res).catch(e=>{if(!e.status)console.error('Request failed:',e.code||e.name);if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:'Server could not save this action. Nothing was committed'});else res.end();});}).on('upgrade',Arena({auth,origins})).listen(3000,'0.0.0.0',()=>console.log('FRONTIER database API ready'));}
start().catch(e=>{console.error('Startup failed:',e.code||e.name);process.exit(1);});
