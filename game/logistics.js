(function (root) {
  function attach(F) {
    const industry=typeof module==='object'?require('./industry.js')(F):root.FrontierIndustry;
    const buildings = {
      dock: { name: 'Personal dock', cost: [0,0,0], max: 2, power: 0, info: 'Land, unload, and refit your active ship.' },
      garage: { name: 'Garage', cost: [35,18,0], max: 1, power: 0, info: 'Stores up to eight personal and trade ships.' },
      factory: { name: 'Factory', cost: [18,10,0], max: 3, power: 2, info: 'Makes tools, module components, and trade depots.' },
      depot: { name: 'Parts depot', cost: [15,8,0], max: 1, power: 0, info: 'Stores finished tools, components, and packed trade depots.' },
      shipyard: { name: 'Shipyard', cost: [80,44,8], max: 3, power: 3, info: 'Builds personal and trade hulls over time.' },
      power: { name: 'Power plant', cost: [38,22,0], max: 3, power: 0, info: 'Adds 5 grid capacity per level.' },
      scanner: { name: 'Deep scanner', cost: [110,65,14], max: 2, power: 3, info: 'Runs searches for rare signatures beyond the current chart.' },
      trade: { name: 'Trade dock', cost: [52,26,5], max: 8, power: 1, info: 'Each route reserves one dock berth at home.' },
      refinery: { name: 'Refinery', cost: [32,18,0], max: 3, power: 1, info: 'Smelts ring minerals into fabrication supplies in Industry.' },
      lab: { name: 'Research lab', cost: [70,42,8], max: 2, power: 2, info: 'Produces flux coils, catalysts and quantum cores.' },
      beacon: { name: 'Trade beacon', cost: [45,24,0], max: 3, power: 1, info: 'Contacts merchant relays. Upgrades extend trading range.' },
      // Clan bases only: defenses against pirate raids.
      turrets: { name: 'Defense grid', cost: [60,30,4], max: 3, power: 2, clan: true, info: 'Turret batteries that fight off pirate raids. Each level adds 10 defense.' },
      shield: { name: 'Shield generator', cost: [80,50,8], max: 2, power: 3, clan: true, info: 'Adds 5 defense per level and keeps queued jobs running through a raid.' },
      // Clan bases at the Planet layer: extraction sites that feed the treasury every hour.
      rig: { name: 'Mining rig', cost: [70,30,0], max: 3, power: 2, clan: true, layer: 'planet', info: 'Strip-mines the surface for hull plates, with some optical glass.' },
      drill: { name: 'Deep drill', cost: [90,50,6], max: 3, power: 3, clan: true, layer: 'planet', info: 'Bores into the crust for optical glass and traces of flux coils.' },
      atmos: { name: 'Atmosphere processor', cost: [110,60,10], max: 2, power: 3, clan: true, layer: 'planet', info: 'Filters the atmosphere for optical glass and exotic gases. Needed for terraforming.' },
    };
    // Homebase plot: buildings occupy rectangular footprints on a tile grid.
    const plot = { cols: 12, rows: 9 };
    // Clan bases carry a larger plot on the base record; personal bases use the standard one.
    const plotOf = state => state.home?.plot || plot;
    const footprints = { dock:[3,3], garage:[3,2], factory:[3,2], depot:[2,2], shipyard:[3,3], power:[2,2],
      scanner:[2,2], trade:[2,2], refinery:[2,2], lab:[2,2], beacon:[2,2], turrets:[2,2], shield:[2,2], rig:[2,2], drill:[2,2], atmos:[2,2] };
    const defaultLayout = { dock:[1,3], garage:[1,1], depot:[4,4], factory:[6,4], refinery:[6,2], power:[8,2],
      shipyard:[6,6], trade:[1,6], lab:[9,4], scanner:[9,6], beacon:[4,1], turrets:[13,1], shield:[13,4], rig:[17,1], drill:[17,4], atmos:[17,7] };
    // Linked neighbours (touching footprints) speed up a building's production line.
    const synergies = { factory:['depot','refinery','power'], refinery:['factory','power'], lab:['scanner','power'],
      scanner:['lab','power'], shipyard:['factory','garage'], trade:['dock'], dock:['depot','garage','trade'],
      depot:['factory','dock'], garage:['dock','shipyard'], power:['factory','refinery','lab','scanner'], beacon:['dock','trade'],
      turrets:['power','shield'], shield:['power','turrets'], rig:['refinery','power','drill'], drill:['refinery','lab','rig'], atmos:['lab','power'] };
    const linkBonus = .12, maxLinks = 3;
    const colonyKit = [30,16,0];
    const hulls = [
      { name:'Pathfinder',role:'Scout',cells:4,hull:40,slots:1,efficiency:1,time:360000,cost:[55,26,0],parts:1,
        crew:[1,3],stations:['','explorer engineer'],rooms:'Bridge, Engineering, Crew Quarters' },
      , // Retired hull ID 1. Keep later IDs stable for saves and licenses.
      { name:'Bulk Hauler',role:'Freighter',cells:16,fixedCargoCells:4,frameMass:15,hull:44,slots:3,efficiency:1.1,time:1080000,cost:[155,90,18],parts:3,range:-2,
        crew:[3,6],stations:['engineer quartermaster','gunner*2 flight_chief'],rooms:'Bridge, Engineering, Crew Quarters, Medbay, Cargo Control, Main Container Spine' },
      { name:'Vanguard',role:'Combat escort',cells:8,hull:60,slots:1,efficiency:.85,time:1200000,cost:[170,90,24],parts:3,shield:4,
        crew:[2,4],stations:['engineer','gunner medic'],rooms:'Bridge, Engineering, Crew Quarters, Armory, Triage Bay' },
      { name:'Bastion',role:'Battleship',cells:8,hull:104,slots:2,efficiency:.65,time:1800000,cost:[295,180,52],parts:5,shield:12,range:-4,
        crew:[4,7],stations:['gunner*2 engineer','tactician medic quartermaster'],rooms:'CIC Bridge, Main Reactor, Engineering, Crew Quarters, Armory, Medbay, Tactical Ops' },
      // Capital hulls and carriers are laid down at a clan's Capital Drydock, never at a personal shipyard. Their nozzle
      // cluster is part of the hull: the basic ion drive, no engine swaps.
      { name:'Fleet Carrier',role:'Supercarrier',cells:16,fixedCargoCells:4,frameMass:60,hull:320,slots:4,efficiency:.5,time:5400000,cost:[900,560,140],parts:12,shield:30,range:-6,drydock:true,hangar:4,fixedEngine:'ion',
        crew:[10,16],stations:['gunner*4 engineer*3 flight_chief tactician','gunner*2 medic explorer quartermaster*2'],rooms:'Command Bridge, Flight Control, Hangar Bay 1, Hangar Bay 2, Hangar Bay 3, Hangar Bay 4, Main Reactor, Engineering, Crew Deck, Medbay, Mess Hall, Armory, Tactical Ops, Brig, Cargo Bay' },
      // The fleet pack. Only the first 16 cargo cells take modules. Built-in holds are part of the stock rating. `mass` and `thrust` are the finished ship's on its stock ion drive, before cargo and weapons.
      { id:'wasp',name:'Wasp',role:'Carrier interceptor',faction:'ironworks',sizeClass:0,cells:0,hull:18,slots:1,efficiency:0.6,time:360000,cost:[86,46,8],parts:1,shield:2,range:-3,mass:14,thrust:12,yard:1,hardpoints:0,largeHardpoints:2,stockGun:3,fixedEngine:'ion',tag:'combat',crew:[1,1],stations:['',''],rooms:'Cockpit' }, // 6
      { id:'citadel',name:'Citadel',role:'Dreadnought',faction:'ironworks',sizeClass:4,cells:12,hull:240,slots:3,efficiency:0.55,time:3600000,cost:[640,390,110],parts:9,shield:22,range:-5,mass:120,thrust:19,yard:4,hardpoints:4,largeHardpoints:2,fixedEngine:'ion',drydock:true,tag:'combat',crew:[6,11],stations:['gunner*3 engineer*2','gunner tactician medic quartermaster*2'],rooms:'CIC Bridge, Main Reactor, Engineering, Crew Quarters, Mess Hall, Medbay, Armory, Sensor Ops, Brig, Cargo Bay' }, // 7
      { id:'lark',name:'Lark',role:'Recon shuttle',faction:'halcyon',sizeClass:0,cells:0,hull:16,slots:1,efficiency:0.8,time:360000,cost:[92,60,10],parts:1,shield:4,range:3,mass:15,thrust:11,yard:1,hardpoints:0,largeHardpoints:1,stockGun:3,fixedEngine:'ion',tag:'explore',crew:[1,1],stations:['',''],rooms:'Cockpit' }, // 8
      { id:'solstice',name:'Solstice',role:'Explorer clipper',faction:'halcyon',sizeClass:1,cells:6,hull:38,slots:1,efficiency:1,time:540000,cost:[96,58,8],parts:2,shield:8,range:4,mass:26,thrust:12,yard:1,hardpoints:1,tag:'explore',crew:[1,3],stations:['','explorer engineer'],rooms:'Bridge, Engineering, Stateroom' }, // 9
      { id:'celeste',name:'Celeste',role:'Multi-role cruiser',faction:'halcyon',sizeClass:2,cells:10,hull:58,slots:2,efficiency:1,time:1260000,cost:[190,112,28],parts:3,shield:10,range:3,mass:52,thrust:13,yard:2,hardpoints:2,largeHardpoints:1,tag:'explore',crew:[2,4],stations:['engineer','explorer gunner'],rooms:'Bridge, Engineering, Crew Suites, Science Lab, Medbay' }, // 10
      { id:'charter',name:'Charter',role:'Patrol corvette',faction:'halcyon',sizeClass:2,cells:8,hull:66,slots:1,efficiency:0.85,time:1200000,cost:[185,105,26],parts:3,shield:12,mass:50,thrust:14,yard:2,hardpoints:2,largeHardpoints:1,tag:'combat',crew:[2,4],stations:['gunner','engineer tactician'],rooms:'Bridge, Engineering, Crew Quarters, Armory, Security Brig' }, // 11
      { id:'argosy',name:'Argosy',role:'Fast container hauler',faction:'halcyon',sizeClass:3,cells:16,hold:4,hull:56,slots:7,efficiency:1.2,time:1560000,cost:[220,140,34],parts:4,shield:10,range:1,mass:66,thrust:14,yard:3,hardpoints:2,tag:'bulk',crew:[3,6],stations:['engineer quartermaster','gunner flight_chief medic'],rooms:'Forward Bridge, Aft Engineering, Crew Quarters, Medbay, Cargo Manifest Office, Clamp Telemetry' }, // 12
      { id:'aurelia',name:'Aurelia',role:'Luxury liner',faction:'halcyon',sizeClass:3,cells:16,hold:2,hull:62,slots:4,efficiency:1.1,time:1680000,cost:[250,170,44],parts:5,shield:14,range:5,mass:64,thrust:14,yard:3,hardpoints:2,seats:40,tag:'explore',crew:[3,7],stations:['engineer quartermaster','medic explorer gunner*2'],rooms:'Bridge, Engineering, Crew Deck, Observation Lounge, Passenger Suites, Dining Hall, Medbay, Secure Vault' }, // 13
      { id:'sovereign',name:'Sovereign',role:'Diplomatic flagship',faction:'halcyon',sizeClass:4,cells:16,hold:4,hull:210,slots:7,efficiency:0.8,time:3600000,cost:[620,430,130],parts:9,shield:36,range:6,mass:108,thrust:20,yard:4,hardpoints:4,largeHardpoints:2,seats:20,fixedEngine:'ion',drydock:true,tag:'combat',crew:[6,12],stations:['gunner*2 engineer*2 tactician','gunner*2 medic explorer quartermaster*2'],rooms:'Grand Bridge, Conservatory Atrium, Main Reactor, Engineering, Crew Quarters, Medbay, Diplomatic Deck, Tactical Ops, Science Lab, Mess Hall, Armory' }, // 14
      { id:'ark',name:'Ark',role:'Civic fleet carrier',faction:'halcyon',sizeClass:5,cells:16,hold:6,hull:290,slots:10,efficiency:0.6,time:5400000,cost:[880,640,160],parts:12,shield:42,range:-3,mass:150,thrust:12,yard:4,hardpoints:8,hangar:4,seats:60,fixedEngine:'ion',drydock:true,tag:'combat',crew:[10,18],stations:['gunner*4 engineer*3 flight_chief medic','gunner*2 quartermaster*2 tactician explorer flight_chief*2'],rooms:'Command Bridge, Flight Control, Launch Pad 1, Launch Pad 2, Launch Pad 3, Launch Pad 4, Shield Core, Engineering, Habitation Deck, Hospital, Mess Hall, Science Wing, Tactical Ops, Armory, Cargo Bay, Botanical Atrium' }, // 15
      { id:'mule',name:'Mule',role:'Armored ore tug',faction:'krupp',sizeClass:0,cells:0,hull:24,slots:1,efficiency:0.7,time:360000,cost:[96,50,10],parts:1,range:-3,mass:24,thrust:12,yard:1,hardpoints:0,largeHardpoints:1,miningHardpoints:1,stockGun:4,stockCell:1,fixedEngine:'ion',tag:'explore',crew:[1,1],stations:['',''],rooms:'Armored Cab' }, // 16
      { id:'rivet',name:'Rivet',role:'Salvage prospector',faction:'krupp',sizeClass:1,cells:6,hull:52,slots:2,efficiency:0.95,time:540000,cost:[104,46,4],parts:2,range:-1,mass:38,thrust:13,yard:1,hardpoints:1,largeHardpoints:1,miningHardpoints:1,tag:'explore',crew:[1,3],stations:['','engineer explorer'],rooms:'Armored Bridge, Engine Room, Bunk & Tool Bay' }, // 17
      { id:'kiln',name:'Kiln',role:'Ring miner',faction:'krupp',sizeClass:2,cells:12,hull:78,slots:3,efficiency:0.95,time:1320000,cost:[210,100,22],parts:4,shield:4,range:-2,mass:74,thrust:14,yard:2,hardpoints:2,largeHardpoints:1,miningHardpoints:1,tag:'explore',crew:[2,4],stations:['engineer','explorer gunner'],rooms:'Bridge, Furnace / Engineering, Crew Bunks, Ore Crusher, Airlock Workshop' }, // 18
      { id:'smelter',name:'Smelter',role:'Deep-core mining barge',faction:'krupp',sizeClass:3,cells:16,hold:2,hull:112,slots:6,efficiency:1,time:1800000,cost:[300,150,40],parts:5,shield:6,range:-4,mass:96,thrust:14,yard:3,hardpoints:2,largeHardpoints:2,miningHardpoints:2,tag:'explore',crew:[3,6],stations:['engineer explorer','explorer gunner medic'],rooms:'Bridge, Main Engineering, Crew Quarters, Smelter Bay, Ore Silos, Workshop, Medbay' }, // 19
      { id:'foundry',name:'Foundry',role:'Refinery dreadnought',faction:'krupp',sizeClass:4,cells:16,hold:8,hull:270,slots:13,efficiency:0.8,time:3960000,cost:[700,380,110],parts:10,shield:18,range:-6,mass:140,thrust:16,yard:4,hardpoints:4,largeHardpoints:2,miningHardpoints:2,fixedEngine:'ion',drydock:true,tag:'combat',crew:[6,11],stations:['gunner*2 engineer*2 explorer','engineer explorer gunner medic*2'],rooms:'Port Citadel Bridge, Slag Crucible Bay, Main Reactor, Engineering, Crew Quarters, Refinery Floor, Ore Vault, Medbay, Armory, Mess Hall' }, // 20
      { id:'mammoth',name:'Mammoth',role:'Capital super-freighter',faction:'krupp',sizeClass:4,cells:16,hold:20,hull:230,slots:25,efficiency:1.3,time:3600000,cost:[600,320,80],parts:10,shield:14,range:-5,mass:130,thrust:15,yard:4,hardpoints:4,fixedEngine:'ion',drydock:true,tag:'bulk',crew:[5,10],stations:['gunner*2 engineer quartermaster','quartermaster flight_chief gunner engineer*2'],rooms:'Tug Bridge, Heavy Engineering, Crew Quarters, Loadmaster Control, Container Spine, Medbay, Mess Hall, Armory, Workshop' }, // 21
      { id:'gantry',name:'Gantry',role:'Drydock carrier',faction:'krupp',sizeClass:5,cells:16,hold:12,hull:360,slots:17,efficiency:0.6,time:5400000,cost:[960,520,140],parts:13,shield:24,range:-7,mass:170,thrust:11,yard:4,hardpoints:6,hangar:4,fixedEngine:'ion',drydock:true,tag:'combat',crew:[10,16],stations:['gunner*3 engineer*4 flight_chief*2','gunner*2 medic explorer quartermaster*2'],rooms:'Port Spine Bridge, Gantry Crane Control, Landing Pad 1, Landing Pad 2, Landing Pad 3, Landing Pad 4, Drydock Deck, Main Reactor, Heavy Foundry, Engineering, Crew Deck, Medbay, Mess Hall, Armory, Bulk Vault' }, // 22
      { id:'needle',name:'Needle',role:'Stealth micro-assassin',faction:'meridian',sizeClass:0,cells:0,hull:14,slots:1,efficiency:0.6,time:540000,cost:[118,88,22],parts:2,shield:6,range:1,mass:13,thrust:12,yard:2,hardpoints:0,largeHardpoints:1,stockGun:3,stealth:0.5,fixedEngine:'ion',tag:'combat',crew:[1,1],stations:['',''],rooms:'Stealth Pod' }, // 23
      { id:'wraith',name:'Wraith',role:'Stealth strike dart',faction:'meridian',sizeClass:1,cells:4,hull:42,slots:1,efficiency:0.7,time:960000,cost:[160,115,34],parts:3,shield:12,range:1,mass:24,thrust:13,yard:2,hardpoints:0,largeHardpoints:2,stockGun:3,stealth:0.5,tag:'combat',crew:[1,1],stations:['',''],rooms:'Stealth Cockpit, Heat-Sink Core' }, // 24
      { id:'spectre',name:'Spectre',role:'Stealth ambush craft',faction:'meridian',sizeClass:2,cells:6,hull:64,slots:1,efficiency:0.7,time:1680000,cost:[245,170,60],parts:4,shield:18,mass:44,thrust:14,yard:3,hardpoints:0,largeHardpoints:2,stockGun:3,stealth:0.5,tag:'combat',crew:[2,3],stations:['engineer','tactician'],rooms:'Stealth Bridge, EW Ops, Silent Reactor, Crew Bunks' }, // 25
    ];
    const hullIds=['pathfinder',,'bulk-hauler','vanguard','bastion','supercarrier'];
    // Size classes, smallest first. Tiny craft are single-seaters that fit a carrier's hangar bay.
    const sizeNames=['Tiny','Small','Medium','Large','Capital','Carrier'];
    const makers={ironworks:'Frontier Ironworks',halcyon:'Halcyon Starlines',krupp:'Vane-Krupp Heavy Yards',meridian:'Meridian Skunkworks'};
    // 'gunner*3 engineer' reads as three gunner seats and one engineer seat. The pilot's own seat is never listed.
    const seats=text=>Object.fromEntries(text.split(' ').filter(Boolean).map(part=>{const [role,n]=part.split('*');return [role,Number(n)||1];}));
    // Stock inventory is separate from the module footprint and autonomous route rating.
    // These are stack slots, not tonnes. External holds are included in each frame's total.
    const stockSlots={
      wasp:4, lark:8, mule:16, needle:2,
      pathfinder:30, solstice:36, rivet:48, wraith:12,
      vanguard:24, celeste:52, charter:32, kiln:80, spectre:18,
      bastion:44, 'bulk-hauler':180, argosy:140, aurelia:64, smelter:132,
      citadel:72, sovereign:100, foundry:240, mammoth:480,
      supercarrier:160, ark:208, gantry:320
    };
    // Each yard trades off thrust, freight handling, extraction and flight-deck cycles.
    const tuning={
      wasp:{thrust:17},lark:{thrust:14},needle:{thrust:18},wraith:{thrust:17},spectre:{thrust:17},
      vanguard:{frameThrust:6},bastion:{frameThrust:4},citadel:{thrust:22},
      'bulk-hauler':{frameThrust:2,freighter:true},argosy:{thrust:17,freighter:true},
      mammoth:{thrust:19,freighter:true},
      mule:{mining:1.04},rivet:{mining:1.06},kiln:{mining:1.10},
      smelter:{mining:1.14},foundry:{mining:1.18},
      supercarrier:{frameThrust:4,flightCycle:1.2},ark:{flightCycle:1},gantry:{flightCycle:.9}
    };
    hulls.forEach((hull,index)=>{
      if(index<6)Object.assign(hull,{id:hullIds[index],faction:'ironworks',sizeClass:[1,1,3,2,3,5][index],yard:index===5?4:index===4?3:index<2?1:2,hardpoints:index===5?8:2,
        largeHardpoints:[0,0,1,1,2,0][index],miningHardpoints:index===2?1:0,tag:index===2?'bulk':index>=3?'combat':'explore'});
      Object.assign(hull,tuning[hull.id]);
      hull.inventorySlots=stockSlots[hull.id]??(20+10*hull.slots);
      const [required,max]=hull.crew;
      Object.assign(hull,{className:sizeNames[hull.sizeClass],maker:makers[hull.faction],tier:hull.yard,shipyardLevelReq:hull.yard,largeHardpoints:hull.largeHardpoints||0,
        miningHardpoints:hull.miningHardpoints||0,hangar:hull.hangar||0,hold:hull.hold||0,grid:{rows:Math.ceil(hull.cells/4),cols:4},
        crew:{required,max},stations:{required:seats(hull.stations[0]),optional:seats(hull.stations[1])},rooms:hull.rooms.split(', '),
        tags:[{bulk:'bulk_freighter',combat:'combat_hull',explore:'exploration_hull'}[hull.tag]]});
    });
    const recipes = {
      tools: { lane: 'factory', name: 'Tool kit', cost: [12,0,0], time: 120000, item: 'tools' },
      parts: { lane: 'factory', name: 'Ship components', cost: [18,8,0], time: 180000, item: 'parts' },
      modules: { lane: 'factory', name: 'Module chassis', cost: [22,12,0], time: 240000, item: 'modules' },
      tradeDepot: { lane: 'factory', name: 'Packed trade depot', cost: [38,20,4], time: 360000, item: 'tradeDepot' },
      refine: { lane: 'refinery', name: 'Recycle optical assemblies', cost: [0,10,0], time: 150000, reward: [16,0,0] },
      research: { lane: 'lab', name: 'Assemble flux coils', cost: [8,7,0], time: 300000, reward: [0,0,3] },
      scan: { lane: 'scanner', name: 'Search for a rare signature', cost: [18,14,3], time: 720000 },
      drone: { lane: 'factory', name: 'Patrol drone', cost: [10,6,0], time: 150000, item: 'drone', clan: true },
    };
    const items = { tools: 'Tool kits', parts: 'Ship components', modules: 'Module chassis', tradeDepot: 'Packed trade depots',parcel:'Sealed parcels',drone:'Patrol drones' };
    const beaconRanges = [0,18,45,85];
    const beaconCosts = [[45,24,0],[78,42,6],[122,70,14]];
    const beaconOffers = [
      { id:'crystal', relay:'Haven Exchange', ly:8, cost:[12,0,0], reward:[0,7,0], cooldown:180000 },
      { id:'alloy', relay:'Haven Exchange', ly:8, cost:[0,10,0], reward:[12,0,0], cooldown:180000 },
      { id:'tools', relay:'Dockside Supply', ly:15, cost:[16,5,0], item:'tools', cooldown:240000 },
      { id:'parts', relay:'Veil Foundry', ly:27, cost:[24,13,0], item:'parts', cooldown:360000 },
      { id:'modules', relay:'Veil Foundry', ly:27, cost:[30,16,0], item:'modules', cooldown:420000 },
      { id:'exotics', relay:'Glass Caravan', ly:41, cost:[32,22,0], reward:[0,0,2], cooldown:600000 },
      { id:'tradeDepot', relay:'Halo Freight', ly:62, cost:[54,30,6], item:'tradeDepot', cooldown:900000 },
      { id:'sellExotics', relay:'Core Exchange', ly:78, cost:[0,0,3], reward:[32,18,0], cooldown:720000 },
    ];
    const count = array => array.reduce((a,b) => a+b,0);
    const canPay = (stock, cost) => cost.every((value, i) => stock[i] >= value);
    const pay = (state, cost) => { state.resources = state.resources.map((amount, i) => amount - cost[i]); };
    const docked = state => !!state.home && state.location === state.home.system && state.home.docked;
    const level = (state, id) => state.home?.buildings[id] || 0;
    const factorySlots = 2;
    // Pilot career perks; career.js registers itself as F.career.
    const perk = (state, id) => !!F.career?.has(state, id);
    const factoryCapacity = state => factorySlots + (perk(state,'double-shift') ? 1 : 0);
    const factoryUsed = state => Object.values(state.home?.factoryStock||{}).reduce((sum,n)=>sum+n,0);
    const availableItem = (state,id) => (state.home?.stock[id]||0)+(state.home?.factoryStock?.[id]||0);
    function spendItem(state,id,amount=1) {
      const home=state.home;
      const fromFactory=Math.min(amount,home.factoryStock?.[id]||0);
      if(fromFactory)home.factoryStock[id]-=fromFactory;
      if(amount>fromFactory)home.stock[id]-=amount-fromFactory;
    }
    const dockError = state => !state.home ? 'Found a homebase on a surveyed, landable planet.' :
      !docked(state) ? 'Land at your homebase first.' : '';
    // Colony management works over the relay from anywhere; refuel, refit, repair, cargo and boarding need the ship landed.
    const remoteError = state => !state.home ? 'Found a homebase on a surveyed, landable planet.' : '';
    const remote = new Set(['base-build','base-place','base-produce','base-hull','base-store']);
    const fittingError = state => dockError(state) || (level(state,'factory') ? '' : 'Build the homebase factory first.');
    const spaces = (state, ship=state) => F.modules.stats(ship).slots;
    // Construction inputs are ordinary goods, including in ships parked before the migration.
    function components(hold){
      return [0,1,2].map(i=>(hold?.goods?.[i]||0)+(hold?.materials?.[i]||0));
    }
    function migrateHold(hold){
      if(!hold)return;
      hold.items??={};
      hold.goods??={};
      if(!hold.materials)return;
      components(hold).forEach((n,i)=>{if(n)hold.goods[i]=n;});
      delete hold.materials;
    }
    function adjustGood(hold,id,delta){
      migrateHold(hold);
      const n=(hold.goods[id]||0)+delta;
      if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid inventory change');
      if(n)hold.goods[id]=n;else delete hold.goods[id];
    }
    const stackSize=32;
    function counts(hold){
      const bag={};
      const add=(id,n)=>{if(n>0)bag[id]=(bag[id]||0)+n;};
      hold?.materials?.forEach((n,i)=>add('g'+i,n));
      for(const [kind,prefix] of [['goods','g'],['items','i'],['evidence','e']]){
        for(const [id,n] of Object.entries(hold?.[kind]||{}))add(prefix+id,n);
      }
      return bag;
    }
    const cells=bag=>Object.values(bag).reduce((n,v)=>n+Math.ceil(v/stackSize),0);
    const used=(state,hold=state.cargo)=>cells(counts(hold));
    const occupied=used;
    const unloadable=state=>components(state.cargo).some(Boolean)||Object.entries(state.cargo?.items||{}).some(([id,n])=>id!=='parcel'&&n>0);
    const hasCargo=(state,hold=state.cargo)=>used(state,hold)>0||!!hold?.rescued;
    function roomFor(state,id){
      const bag=counts(state.cargo),free=spaces(state)-cells(bag);
      if(free<0)return 0;
      const n=bag[id]||0;
      return free*stackSize+Math.ceil(n/stackSize)*stackSize-n;
    }
    // Homebase restock: one alloy per six kinetic slugs, two per missile.
    const rearmCost = state => { const need=F.modules.rearmNeed(state); return Math.ceil((need.Kinetic??0)/6)+(need.Missile??0)*2; };
    function cargoError(state,amounts){
      const bag=counts(state.cargo);
      if(!amounts.some(n=>n>0))return '';
      amounts.forEach((n,i)=>{if(n>0)bag['g'+i]=(bag['g'+i]||0)+n;});
      return cells(bag)>spaces(state)?'Not enough inventory slots. Unload cargo or fit a larger bay.':'';
    }
    function addCargo(state, amounts) {
      amounts.forEach((amount,i)=>{if(amount)adjustGood(state.cargo,i,amount);});
    }
    function replaceRetiredHull(ship) {
      migrateHold(ship.cargo);
      if(ship.hull!==1)return;
      ship.hull=0;
      const defaults=F.modules.presetAssembly(0);
      if(!Array.isArray(ship.assembly?.spine))ship.assembly={...defaults,...ship.assembly,spine:defaults.spine,engine:ship.assembly?.engine??'racer'};
      else if(ship.assembly.spine.length===1)ship.assembly.spine.push(defaults.spine[1]);
      if(Number.isFinite(ship.hullHP))ship.hullHP=Math.min(ship.hullHP,F.modules.hullSpec(ship).hull);
    }
    function init(state) {
      state.cargo ??= {};
      migrateHold(state.cargo);
      state.cargoTier ??= 0;
      state.hull ??= 0;
      state.activeShip ??= 'P-01';
      state.passengerGroups ??= [];
      state.home ??= null;
      state.cargoDrops ??= {};
      replaceRetiredHull(state);
      for(const ship of state.home?.ships??[])replaceRetiredHull(ship);
      for(const ship of state.debugHangar??[])replaceRetiredHull(ship);
      const job=state.home?.jobs?.shipyard;
      if(job?.recipe==='hull'&&job.index===1)job.index=0;
      if(state.hullLicenses?.includes(1))state.hullLicenses=state.hullLicenses.filter(index=>index!==1);
      return state;
    }
    function grid(state) {
      // A clan base developed to the Planet layer adds a planetary grid of 10.
      return { supply: 2 + level(state,'power') * 5 + (state.home?.layer === 'planet' ? 10 : 0),
        draw: Object.entries(buildings).reduce((sum,[id,building]) => sum + level(state,id) * building.power,0) };
    }
    function buildCost(state,id) {
      if(F.debugMode(state))return [0,0,0];
      const n = level(state,id);
      if (id === 'beacon') return beaconCosts[n] || beaconCosts.at(-1);
      const cost = id === 'dock' ? [28,12,0] : buildings[id].cost.map(amount => Math.ceil(amount * (id === 'trade' ? 1 : 1 + n * .65)));
      return perk(state,'scrap-saver') ? cost.map(amount => Math.ceil(amount * .9)) : cost;
    }
    const beaconRange = state => beaconRanges[level(state,'beacon')];
    function barterQuote(state,offer,now=Date.now()) {
      if (!offer || !state.home || beaconRange(state)<offer.ly) return 'Supplier is outside beacon range.';
      if (offer.item&&!level(state,'depot')) return 'Build the Parts depot to receive shipments.';
      const wait=Math.max(state.home.beaconTrades?.[offer.id]||0,state.sharedMarket?.[offer.id]||0)-now;
      if (wait>0) return 'Restock in '+Math.ceil(wait/60000)+' min.';
      if (!canPay(state.resources,offer.cost)) return 'Not enough home stock.';
      return '';
    }
    function buildingQuote(state,id) {
      const building = buildings[id];
      if (!building) return 'Unknown building.';
      const error = remoteError(state);
      if (error) return error;
      if (building.clan && !state.home.clanId) return 'Clan bases only.';
      if (building.layer === 'planet' && state.home.layer !== 'planet') return 'Expand the clan base to the Planet layer first.';
      if (id === 'atmos' && state.home.world === 'Barren / Airless') return 'This world has no atmosphere to process.';
      if(state.home.jobs.construction)return 'Construction queue is busy.';
      if (level(state,id) >= building.max) return 'Already at maximum level.';
      if(F.debugMode(state))return '';
      if (['shipyard','scanner','lab','trade'].includes(id) && !level(state,'power')) return 'Build the power plant first.';
      if (id === 'scanner' && !level(state,'lab')) return 'Build a research lab first.';
      const capacity = grid(state);
      if (capacity.draw + building.power > capacity.supply) return 'Upgrade power capacity first.';
      if (!canPay(state.resources,buildCost(state,id))) return 'Gather the listed materials.';
      return '';
    }
    function constructionTime(state,id) {
      const baseline={dock:2,garage:3,factory:2,depot:2,shipyard:6,power:3,scanner:7,trade:4,refinery:3,lab:5,beacon:3,turrets:4,shield:5,rig:4,drill:6,atmos:7};
      return Math.round((baseline[id]+level(state,id)*3)*60000*(perk(state,'site-foreman')?.9:1));
    }
    // Bedrock outcrops are cleared from colony plots so every tile can be built on.
    function rocks() { return []; }
    const rect = (id,[x,y]) => ({ id, x, y, w:footprints[id][0], h:footprints[id][1] });
    const overlaps = (a,b) => a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h;
    const touching = (a,b) => ((a.x+a.w===b.x||b.x+b.w===a.x) && a.y<b.y+b.h && b.y<a.y+a.h) ||
      ((a.y+a.h===b.y||b.y+b.h===a.y) && a.x<b.x+b.w && b.x<a.x+a.w);
    function fits(state,area,others) {
      const size=plotOf(state);
      if(!Number.isInteger(area.x)||!Number.isInteger(area.y)||area.x<0||area.y<0||area.x+area.w>size.cols||area.y+area.h>size.rows)return false;
      if(rocks(state).some(([x,y])=>overlaps(area,{x,y,w:1,h:1})))return false;
      return !others.some(other=>other.id!==area.id&&overlaps(area,other));
    }
    // Resolved placements for built facilities plus any construction site.
    function layout(state) {
      const home=state.home;
      if(!home)return [];
      const job=home.jobs?.construction;
      const ids=Object.keys(buildings).filter(id=>level(state,id)||(job&&job.id===id));
      const saved=home.layout||{};
      const placed=[];
      const firstFit=id=>{
        const size=plotOf(state);
        for(let y=0;y<size.rows;y++)for(let x=0;x<size.cols;x++){
          const area=rect(id,[x,y]);
          if(fits(state,area,placed))return area;
        }
        return null;
      };
      // Construction sites keep their chosen position first.
      const ordered=job&&!level(state,job.id)?[job.id,...ids.filter(id=>id!==job.id)]:ids;
      for(const id of ordered){
        const choices=[job&&job.id===id&&!level(state,id)?job.at:null,saved[id],defaultLayout[id]].filter(Array.isArray);
        const area=choices.map(at=>rect(id,at)).find(area=>fits(state,area,placed))||firstFit(id);
        if(area)placed.push({...area,site:!level(state,id)});
      }
      return placed;
    }
    function saveLayout(state,placed=layout(state)) {
      state.home.layout=Object.fromEntries(placed.filter(area=>!area.site).map(area=>[area.id,[area.x,area.y]]));
    }
    function canPlace(state,id,x,y) {
      if(!footprints[id])return 'Unknown building.';
      const area=rect(id,[x,y]);
      const size=plotOf(state);
      if(area.x<0||area.y<0||area.x+area.w>size.cols||area.y+area.h>size.rows||!Number.isInteger(x)||!Number.isInteger(y))return 'Keep the footprint inside the plot.';
      if(rocks(state).some(([rx,ry])=>overlaps(area,{x:rx,y:ry,w:1,h:1})))return 'Bedrock outcrop in the way.';
      if(layout(state).some(other=>other.id!==id&&overlaps(area,other)))return 'Another facility occupies that ground.';
      return '';
    }
    function links(state,id) {
      const placed=layout(state).filter(area=>!area.site);
      const self=placed.find(area=>area.id===id);
      if(!self)return [];
      return (synergies[id]||[]).filter(other=>{const area=placed.find(item=>item.id===other);return area&&touching(self,area);});
    }
    const linkFactor = (state,id) => 1-linkBonus*Math.min(maxLinks,links(state,id).length);
    const jobDuration = (state, lane, time) => Math.ceil(time / (1 + Math.max(0,level(state,lane)-1) * .22) * linkFactor(state,lane));
    function productionQuote(state,id) {
      const recipe = recipes[id];
      const error = remoteError(state);
      if (!recipe) return 'Unknown production recipe.';
      if (error) return error;
      if (recipe.clan && !state.home.clanId) return 'Clan bases only.';
      if (!level(state,recipe.lane)) return 'Build the ' + buildings[recipe.lane].name.toLowerCase() + ' first.';
      if (state.home.jobs[recipe.lane]) return 'This production line is busy.';
      if (recipe.item && factoryUsed(state)>=factoryCapacity(state)) return 'Factory output is full. Use, load, or store a finished item first.';
      if (!F.debugMode(state)&&!canPay(state.resources,recipe.cost)) return 'Gather the listed materials.';
      return '';
    }
    function hullQuote(state,index) {
      const hull = hulls[index];
      const error = remoteError(state);
      if (!hull) return 'Select a hull.';
      if (hull.drydock) return 'Laid down at a clan Capital Drydock.';
      if (error) return error;
      if (!level(state,'garage') || !level(state,'shipyard')) return 'Build a garage and shipyard.';
      if (!F.debugMode(state)&&level(state,'shipyard') < hull.shipyardLevelReq) return 'Requires shipyard level '+hull.shipyardLevelReq+'.';
      if (state.home.jobs.shipyard) return 'The shipyard is busy.';
      if (state.home.ships.length >= 8) return 'The garage is full.';
      if (!F.debugMode(state)&&(!canPay(state.resources,hull.cost) || availableItem(state,'parts') < hull.parts)) return 'Gather the materials and components.';
      return '';
    }
    function routePath(seed, home, target) {
      const {galaxy:g1,sector:r1,cell:c1}=F.address(home), {galaxy:g2,sector:r2,cell:c2}=F.address(target);
      const stars = (g,r,c,id) => F.catalog(seed,g,r,c).find(star => star.id === id);
      const a = stars(g1,r1,c1,home), b = stars(g2,r2,c2,target);
      if (g1 === g2 && r1 === r2&&c1===c2) {
        const ly = Math.max(5,F.distance(a,b));
        return { ly, leg:ly };
      }
      if(g1===g2&&r1===r2)return {ly:Math.max(5,F.navigationDistance(a,b)),leg:14};
      const from = g1 * 4 + r1, to = g2 * 4 + r2;
      const edges=[F.navigationDistance(a,F.catalog(seed,g1,r1)[0]),F.navigationDistance(b,F.catalog(seed,g2,r2)[0])];
      const links=[];
      for (let index = Math.min(from,to); index < Math.max(from,to); index++) links.push([24,43,69,82][index % 4]);
      return { ly:count(links)+count(edges), leg: Math.max(...links,c1||c2?14:Math.max(...edges)) };
    }
    function routeEligibility(state,route,ship) {
      if(!ship||ship.id===state.activeShip)return 'Choose an inactive ship.';
      const assigned=state.home.routes.find(other=>other.ships.includes(ship.id));
      if(assigned&&assigned.id!==route.id)return 'Recall that ship from its current route first.';
      if(ship.cargo?.rescued||Object.keys(ship.cargo?.evidence||{}).length)return "Complete the discovery aboard that ship first.";
      if(ship.cargo&&(hasCargo(state,ship.cargo)||Object.keys(ship.cargo.goods??{}).length))return 'Board and unload that ship before assigning it to trade.';
      if(ship.passengerGroups?.length)return 'Drop off the passengers before assigning this ship.';
      const fit=F.modules.calculateShipStats(ship);
      if(fit.range<route.leg)return 'Fit a drive that covers the longest route leg.';
      if(fit.routeSlots<=fit.ammo)return 'Free an item slot for trade freight.';
      return '';
    }
    function fleet(state) {
      if(!state.home)return [];
      const entries=state.home.ships.map(ship=>{
        const route=state.home.routes.find(r=>r.ships.includes(ship.id));
        const status=ship.id===state.activeShip?'active':route?'on_route':'docked';
        const source=status==='active'?state:ship;
        return {id:ship.id,name:ship.name,hullId:hulls[source.hull??0].id,status,assignedRouteId:route?.id||null,routePaused:!!route?.paused,hullCurrent:source.hullHP??hulls[source.hull??0].hull,stats:F.modules.calculateShipStats(source)};
      });
      const job=state.home.jobs.shipyard;
      if(job?.recipe==='hull')entries.push({id:'building-shipyard',name:hulls[job.index].name,hullId:hulls[job.index].id,status:'building',assignedRouteId:null,buildFinishTimestamp:job.endsAt,stats:null});
      return entries;
    }
    function routeGoods(route){
      if(route.mix!=='ore')return [0,1];
      switch(route.world){
        case 'Ice world': return [3,4];
        case 'Ocean world': case 'Ammonia terrestrial world': return [5,13];
        case 'Iron world': return [9,14];
        case 'Desert': return [12,8];
        case 'Earthlike world': return [6,7];
        case 'Carbon world': return [13,30];
        case 'Eyeball world': return [6,3];
        default: return [10,13];
      }
    }
    function rates(state,route) {
      if (route.paused) return [0,0];
      const total = route.ships.reduce((sum,id) => {
        const ship = state.home.ships.find(ship => ship.id === id);
        if (routeEligibility(state,route,ship)) return sum;
        const layout = F.modules.hullSpec(ship);
        const fit=F.modules.stats(ship);
        if(fit.routeSlots<=fit.ammo)return sum;
        return sum + (0.19 + (fit.routeSlots-fit.ammo) * .07) * layout.efficiency * (1 + fit.drive * .21) *
          (1 + fit.tank * .07 + state.home.buildings.dock * .03) / (1 + route.ly / 38);
      },0);
      const alloy = route.mix === 'alloy' ? .82 : route.mix === 'crystal' ? .24 : route.world === 'Ice world' || route.world === 'Ocean world' ? .42 : .62;
      const linked = links(state,'trade').includes('dock') ? 1.1 : 1;
      const tycoon = perk(state,'tycoon') ? 1.15 : 1;
      return [total * alloy * linked * tycoon,total * (1-alloy) * linked * tycoon];
    }
    function advance(state, now) {
      if (!state.home) return false;
      const home = state.home;
      let changed = industry.advance(state,now);
      for (const route of home.routes) {
        const elapsed = Math.min(480,Math.max(0,(now-route.updatedAt)/60000));
        if (!elapsed) continue;
        const values = rates(state,route);
        if (values.some(Boolean)) {
          for (let i=0;i<2;i++) {
            const accrued = route.buffer[i] + values[i] * elapsed;
            industry.credit(state,routeGoods(route)[i],Math.floor(accrued));
            route.buffer[i] = accrued % 1;
          }
        }
        route.updatedAt = now;
        changed = true;
      }
      for (const [lane,job] of Object.entries(home.jobs)) {
        if (job.endsAt > now) continue;
        // Colony v2 construction has no recipe; homebase-v2.js finishes it (Colony.finishJobs).
        if (job.v2) continue;
        if (job.recipe==='building') {
          const placed=layout(state);
          home.buildings[job.id]=job.level;
          saveLayout(state,placed.map(area=>area.id===job.id?{...area,site:false}:area));
          state.log=[{text:'Completed '+buildings[job.id].name+' level '+job.level+'.',kind:'flight'},...state.log].slice(0,60);
        } else if (job.recipe === 'hull') {
          const hull = hulls[job.index];
          home.serial++;
          home.ships.push(newShip('P-'+String(home.serial).padStart(2,'0'),job.index,hull.name+' '+home.serial));
        } else {
          const recipe = recipes[job.recipe];
          if (recipe.item) {
            home.factoryStock??={};
            home.factoryStock[recipe.item]=(home.factoryStock[recipe.item]||0)+1;
          }
          if (recipe.reward) state.resources = state.resources.map((value,i) => value + recipe.reward[i]);
          if (job.recipe === 'scan') {
            const rare = ['Wolf–Rayet','Neutron star','Magnetar','Black hole','Supermassive black hole','Quasar'];
            const { galaxy, sector } = F.address(home.system);
            const base = F.recordAt(state.seed, home.system);
            const point = F.worldPoint(base);
            const found = F.visibleCatalog({ ...state, galaxy, sector }, point, F.revealRange, [point])
              .filter(star => rare.includes(star.type) && !F.surveys(state).includes(star.id) && !state.deepScans?.[star.id]);
            const target = found[Math.floor(F.random(state.seed + '/base-search/' + home.research.length) * found.length)];
            if (target) {
              state.deepScans ??= {};
              state.deepScans[target.id] = target.type;
              home.research.push(target.name + ' · ' + target.type + ' · ' + (F.isMorrow(galaxy, sector) ? F.regionName(F.worldPoint(target)) : F.sectors[sector]));
            } else home.research.push('Deep-field calibration complete.');
            state.resources[2] += 5;
          }
        }
        delete home.jobs[lane];
        changed = true;
      }
      return changed;
    }
    function planetAt(state,name) {
      if (!F.surveys(state).includes(state.location)) return null;
      const record = F.originFor(state);
      return F.generateSystem(state.seed,record).planets.find(planet => planet.name === name && F.landableBody(planet.type));
    }
    function refit(state,command,paid) {
      const quote=F.modules.refitQuote(state,command.assembly);
      if(quote.error)return {error:quote.error};
      const before=F.modules.stats(state).hull;
      if(paid){
        pay(state,quote.cost);
        const stock=state.home.shipParts??={};
        for(const key of quote.fromStock)if(!--stock[key])delete stock[key];
        for(const key of quote.removed)stock[key]=(stock[key]||0)+1;
      }
      state.assembly={...quote.assembly,...(state.assembly?.paint?{paint:state.assembly.paint}:{})};
      const after=F.modules.stats(state).hull;
      state.hullHP=Math.max(1,Math.min(after,state.hullHP+Math.max(0,after-before)));
      return {message:'Refitted the hull'+(paid&&quote.removed.length?'. Removed sections are stored at the shipyard':'')+'.'};
    }
    const carriedShipFields=['powerRouting','systemFault','shipWatch','hull','drive','tank','weapon','cargoTier','fuel','cargo','layout','assembly','hullHP','passengerGroups','ammo','shipName'];
    function newShip(id,tier,name=hulls[tier].name) {
      const hull=hulls[tier];
      const ship={id,name,hull:tier,hullHP:hull.hull,drive:0,tank:hull.stockCell??0,weapon:0,cargoTier:0,fuel:42};
      // Hulls with no turret pads leave the yard with a gun (or a drill) in the first forward mount.
      const arm=()=>{
        if(hull.stockGun===undefined)return;
        ship.layout??=F.modules.layout(ship);
        ship.layout.largeWeapons=Array.from({length:hull.largeHardpoints},(_,i)=>i?null:hull.stockGun);
        ship.fuel=F.modules.stats(ship).fuel;
      };
      if(hull.sizeClass<=1){arm();return ship;}
      ship.assembly=F.modules.presetAssembly(tier);
      ship.assembly.engine='ion';
      ship.hullHP=F.modules.hullSpec(ship).hull;
      const fit=F.modules.layout(ship);
      const power=F.modules.equipmentBays(ship).find(bay=>bay.kind==='power').start;
      fit.grid.push({kind:'power',tier:1,at:power+1},{kind:'cargo',tier:hull.tag==='bulk'?3:1,at:0});
      if(tier===4||hull.sizeClass>=4)fit.grid.push({kind:'power',tier:1,at:power+2});
      ship.layout=fit;
      ship.fuel=F.modules.stats(ship).fuel;
      arm();
      return ship;
    }
    function board(state,ships,ship) {
      const current=ships.find(item=>item.id===state.activeShip);
      for(const field of carriedShipFields) {
        if(current)current[field]=state[field];
        if(ship[field]===undefined)delete state[field];else state[field]=ship[field];
      }
      state.activeShip=ship.id;
      state.cargo??={};
      migrateHold(state.cargo);
      state.passengerGroups??=[];
      const fit=F.modules.sync(state);
      state.hullHP??=fit.hull;
      delete ship.cargo;
      return {message:'Boarded '+ship.name+'.'};
    }
    function saveHomeBerth(home,berth) {
      delete home.berth;
      if(berth&&[berth.x,berth.y,berth.a].every(Number.isFinite))
        home.berth={bay:null,x:berth.x,y:berth.y,a:berth.a};
    }
    function handle(state,command,now) {
      const { type, target, tier } = command;
      const home = state.home;
      const fail = error => ({ error });
      const done = message => ({ message });
      if(type==='base-debug-ship'){
        if(!F.debugMode(state))return fail('Enable debug mode to select any hull.');
        if(!Number.isInteger(tier)||!hulls[tier])return fail('Choose a ship hull.');
        if(state.scoop||state.portDock)return fail('Finish fuel collection or depart the port before switching ships.');
        if(tier===state.hull)return fail('Already flying this hull.');
        const reserved=new Set([...(home?.routes??[]).flatMap(route=>route.ships),...(state.freightRuns??[]).map(run=>run.ship)]);
        const ships=home?.ships??(state.debugHangar??=[newShip(state.activeShip,state.hull,state.shipName||hulls[state.hull].name)]);
        let ship=ships.find(item=>item.hull===tier&&!reserved.has(item.id));
        if(!ship){
          const id=home?'P-'+String(++home.serial).padStart(2,'0'):'Debug-'+hulls[tier].id;
          ship=newShip(id,tier);
          ships.push(ship);
        }
        return board(state,ships,ship);
      }
      if(type==='base-refit'&&F.debugMode(state)){
        if(state.scoop)return fail('Finish fuel collection before refitting.');
        return refit(state,command,false);
      }
      if ((type==='base-found'||type==='base-dock')&&(state.portDock||state.clanDocked))
        return fail('Depart your current port or clan base first.');
      if (type === 'base-found') {
        if (home) return fail('A homebase is already founded.');
        const planet = planetAt(state,target);
        if (!planet) return fail('Survey and choose a landable planet.');
        if (state.scoop) return fail('Finish fuel collection before landing.');
        state.home = { system: state.location, planet: planet.name, world: planet.type, docked: true,
          buildings: { dock: 1 }, stock: {}, jobs: {}, serial: 1, routes: [], research: [],
          owner: 'local', groupId: null,
          ships: state.debugHangar??[newShip(state.activeShip,state.hull,state.shipName||hulls[state.hull].name)] };
        saveHomeBerth(state.home,command.berth);
        delete state.debugHangar;
        saveLayout(state);
        state.resources = state.resources.map((amount,i) => amount + colonyKit[i]);
        return done('Founded homebase on ' + planet.name + '. The colony kit adds ' + colonyKit[0] + ' hull plates and ' + colonyKit[1] + ' optical glass.');
      }
      if (type === 'base-drop') {
        const drop = state.cargoDrops[state.location];
        if (!drop) return fail('No stored salvage here.');
        const error = cargoError(state,drop);
        if (error) return fail(error);
        addCargo(state,drop);
        delete state.cargoDrops[state.location];
        return done('Recovered the left-behind cargo.');
      }
      if (type === 'base-tool') {
        if (!F.surveys(state).includes(state.location) || state.location.endsWith(':0')) return fail('Survey a field system first.');
        state.toolSites ??= [];
        if (state.toolSites.includes(state.location) || !state.cargo.items.tools) return fail('No unused tool recovery is available.');
        state.cargo.items.tools--;
        const recovered = [6,2,0];
        const error = cargoError(state,recovered);
        if (error) return fail(error);
        addCargo(state,recovered);
        state.toolSites.push(state.location);
        if (home) home.docked = false;
        return done('Used a tool kit to load 6 hull plates and 2 optical glass.');
      }
      if (!home) return fail('Found a homebase first.');
      if(type.startsWith('base-industry-'))return industry.act(state,command,now);
      if (type === 'base-barter') {
        const offer=beaconOffers.find(item=>item.id===target);
        const reason=barterQuote(state,offer,now);
        if (reason) return fail(reason);
        pay(state,offer.cost);
        if (offer.item) home.stock[offer.item]=(home.stock[offer.item]||0)+1;
        else state.resources=state.resources.map((amount,i)=>amount+offer.reward[i]);
        home.beaconTrades ??= {};
        home.beaconTrades[offer.id]=now+offer.cooldown;
        return done('Bartered with '+offer.relay+'. Delivery is in homebase stock.');
      }
      if (type === 'base-dock') {
        if (state.location !== home.system || state.scoop) return fail('Return to the home system and finish any fuel collection.');
        if(docked(state))return fail('Already landed at homebase.');
        home.docked = true;
        saveHomeBerth(home,command.berth);
        return done('Landed at ' + home.planet + '.');
      }
      if (type === 'base-launch') {
        if(!docked(state))return fail('You are not landed at homebase.');
        home.docked=false;
        delete home.berth;
        return done('Departed homebase on '+home.planet+'.');
      }
      if (type === 'base-deploy') {
        const planet = planetAt(state,target);
        if (!planet || (home.system === state.location && home.planet === target)) return fail('Select a remote, landable planet.');
        if (state.scoop) return fail('Finish fuel collection before deploying.');
        if (home.routes.length >= level(state,'trade')) return fail('Build an unused trade dock berth first.');
        if (!state.cargo.items.tradeDepot) return fail('Load a packed trade depot at home first.');
        if (home.routes.some(route => route.system === state.location && route.planet === target)) return fail('This planet already has a depot.');
        state.cargo.items.tradeDepot--;
        home.docked = false;
        home.routes.push({ id: 'T-' + (home.routes.length+1), system: state.location, planet: target, world: planet.type,
          ...routePath(state.seed,home.system,state.location), ships: [], buffer: [0,0], updatedAt: now, paused: false, mix: 'balanced' });
        return done('Deployed a trade depot on ' + target + '.');
      }
      if (['base-route-pause','base-route-mix','base-route-ship'].includes(type)) {
        const [routeId, value] = target.split('/');
        const route = home.routes.find(item => item.id === routeId);
        if (!route) return fail('Choose a trade route.');
        if (type === 'base-route-pause') route.paused = !route.paused;
        if (type === 'base-route-mix') {
          if (!['balanced','alloy','crystal','ore'].includes(value)) return fail('Choose a cargo priority.');
          // Preserve sub-unit progress separately when changing cargo types.
          if((route.mix==='ore')!==(value==='ore')){
            [route.buffer,route.reserveBuffer]=[route.reserveBuffer||[0,0],route.buffer];
          }
          route.mix = value;
        }
        if (type === 'base-route-ship') {
          const ship = home.ships.find(item => item.id === value);
          if (!ship || ship.id === state.activeShip) return fail('Choose an inactive ship.');
          if (route.ships.includes(value)) route.ships = route.ships.filter(id => id !== value);
          else {
            const issue=routeEligibility(state,route,ship);
            if(issue)return fail(issue);
            route.ships.push(value);
          }
        }
        if(!route.paused&&route.ships.length)home.openedTrade=true;
        return done('Updated trade route to ' + route.planet + '.');
      }
      const error = remote.has(type) ? '' : dockError(state);
      if (error) return fail(error);
      if (state.scoop && !remote.has(type)) return fail('Finish or cancel fuel collection first.');
      switch(type) {
        case 'base-repair': {
          const max=F.modules.stats(state).hull;
          const cost=Math.ceil((max-state.hullHP)/4);
          if(cost<=0)return fail('Hull is already repaired.');
          if(state.resources[0]<cost)return fail('Repair requires '+cost+' homebase hull plates.');
          state.resources[0]-=cost;state.hullHP=max;
          return done('Repaired the hull for '+cost+' hull plates.');
        }
        case 'base-rearm': {
          const cost=rearmCost(state);
          if(cost<=0)return fail('Magazines are already full.');
          if(state.resources[0]<cost)return fail('Restocking requires '+cost+' homebase hull plates.');
          state.resources[0]-=cost;state.ammo={...(state.ammo??{}),...F.modules.magazines(state)};
          return done('Restocked ammunition for '+cost+' hull plates.');
        }
        case 'base-unload':
          if (!unloadable(state)&&!Object.values(state.cargo.goods).some(Boolean)) return fail('No commodities or equipment to unload.');
          for(const [id,n] of Object.entries(state.cargo.goods)){
            if(!n)continue;
            industry.transfer(state,id,n);
          }
          for (const id of Object.keys(items).filter(id=>id!=='parcel')) home.stock[id] = (home.stock[id] || 0) + (state.cargo.items[id] || 0);
          const parcel=state.cargo.items.parcel;
          state.cargo.items=parcel?{parcel}:{};
          return done('Unloaded ship cargo into homebase storage.');
        case 'base-load':
          if (!Object.hasOwn(items,target) || !availableItem(state,target)) return fail('That item is unavailable.');
          if (!roomFor(state,'i'+target)) return fail('Insufficient free cargo spaces.');
          spendItem(state,target);
          state.cargo.items[target] = (state.cargo.items[target] || 0)+1;
          return done('Loaded ' + items[target].toLowerCase() + ' aboard.');
        case 'base-store':
          if (!level(state,'depot')) return fail('Build the Parts depot first.');
          if (!Object.hasOwn(items,target) || !home.factoryStock?.[target]) return fail('No finished item to store.');
          home.factoryStock[target]--;
          home.stock[target]=(home.stock[target]||0)+1;
          return done('Moved one finished item to the Parts depot.');
        case 'base-probe-supply':
          if (!state.resources[1] || cargoError(state,[0,1,0])) return fail('One optical glass and room aboard are required.');
          state.resources[1]--;
          addCargo(state,[0,1,0]);
          return done('Loaded one optical glass for remote probes.');
        case 'base-build': {
          const problem = buildingQuote(state,target);
          if (problem) return fail(problem);
          const tier=level(state,target)+1;
          let at=null;
          if (tier===1) {
            at=Number.isInteger(command.x)&&Number.isInteger(command.y)?[command.x,command.y]:null;
            if(!at){
              const auto=layout({...state,home:{...home,jobs:{...home.jobs,construction:{id:target,at:defaultLayout[target]}}}}).find(area=>area.id===target);
              if(!auto)return fail('No open ground is large enough.');
              at=[auto.x,auto.y];
            }
            const blocked=canPlace(state,target,at[0],at[1]);
            if(blocked)return fail(blocked);
          }
          saveLayout(state);
          pay(state,buildCost(state,target));
          if(F.debugMode(state)){
            const placed=layout(state);
            home.buildings[target]=tier;
            saveLayout(state,at?[...placed,{id:target,x:at[0],y:at[1]}]:placed);
            return done('Completed '+buildings[target].name+' level '+tier+'.');
          }
          home.jobs.construction={recipe:'building',id:target,level:tier,...(at?{at}:{}),endsAt:now+constructionTime(state,target)};
          return done('Started construction on '+buildings[target].name+' level '+tier+'.');
        }
        case 'base-place': {
          if(!level(state,target)||home.jobs.construction?.id===target)return fail('Choose a completed facility.');
          const blocked=canPlace(state,target,command.x,command.y);
          if(blocked)return fail(blocked);
          const placed=layout(state).map(area=>area.id===target?{...area,x:command.x,y:command.y}:area);
          saveLayout(state,placed);
          return done('Moved '+buildings[target].name+'.');
        }
        case 'base-produce': {
          const problem = productionQuote(state,target);
          if (problem) return fail(problem);
          const recipe=recipes[target];
          if(!F.debugMode(state))pay(state,recipe.cost);
          home.jobs[recipe.lane]={ recipe:target,endsAt:now+jobDuration(state,recipe.lane,recipe.time) };
          return done('Queued ' + recipe.name + '.');
        }
        case 'base-hull': {
          const problem=hullQuote(state,tier);
          if (problem) return fail(problem);
          const hull=hulls[tier];
          if(!F.debugMode(state)){
            pay(state,hull.cost);
            spendItem(state,'parts',hull.parts);
          }
          home.jobs.shipyard={ recipe:'hull',index:tier,endsAt:now+jobDuration(state,'shipyard',hull.time) };
          return done('Started construction on a ' + hull.name + '.');
        }
        case 'base-select': {
          const ship=home.ships.find(item=>item.id===target);
          if (!ship || ship.id===state.activeShip || home.routes.some(route=>route.ships.includes(target))) return fail('Choose an available garage ship.');
          return board(state,home.ships,ship);
        }
        case 'base-refit': {
          if(!level(state,'shipyard'))return fail('Build a Shipyard to refit hull sections.');
          return refit(state,command,true);
        }
        case 'base-paint': {
          const quote=F.modules.paintQuote(state,command.paint);
          if(quote.error)return fail(quote.error);
          state.assembly={...F.modules.assemblyOf(state),paint:quote.paint};
          return done('Repainted the ship.');
        }
        default: return fail('Unknown homebase command.');
      }
    }
    return { industry,buildings,hulls,newShip,recipes,items,rearmCost,init,advance,handle,docked,dockError,remoteError,remote,fittingError,
      components,migrateHold,adjustGood,spaces,used,occupied,hasCargo,unloadable,stackSize,counts,cells,roomFor,cargoError,addCargo,level,grid,buildCost,buildingQuote,constructionTime,jobDuration,productionQuote,hullQuote,fleet,routeEligibility,rates,routeGoods,
      beaconOffers,beaconRange,barterQuote,factorySlots,factoryCapacity,factoryUsed,availableItem,spendItem,
      plot,plotOf,footprints,synergies,linkBonus,maxLinks,colonyKit,rocks,layout,canPlace,links,linkFactor };
  }
  if (typeof module === 'object') module.exports = attach;
  else root.Frontier.logistics = attach(root.Frontier);
})(globalThis);

