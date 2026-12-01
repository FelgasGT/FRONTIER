(function (root) {
  function attach(F) {
    const buildings = {
      dock: { name: 'Personal dock', cost: [0,0,0], max: 2, power: 0, info: 'Land, unload, and refit your active ship.' },
      garage: { name: 'Garage', cost: [35,18,0], max: 1, power: 0, info: 'Stores up to eight personal and trade ships.' },
      factory: { name: 'Factory', cost: [18,10,0], max: 3, power: 2, info: 'Makes tools, module components, and trade depots.' },
      depot: { name: 'Parts depot', cost: [15,8,0], max: 1, power: 0, info: 'Stores finished tools, components, and packed trade depots.' },
      shipyard: { name: 'Shipyard', cost: [80,44,8], max: 3, power: 3, info: 'Builds personal and trade hulls over time.' },
      power: { name: 'Power plant', cost: [38,22,0], max: 3, power: 0, info: 'Adds 5 grid capacity per level.' },
      scanner: { name: 'Deep scanner', cost: [110,65,14], max: 2, power: 3, info: 'Runs searches for rare signatures beyond the current chart.' },
      trade: { name: 'Trade dock', cost: [52,26,5], max: 8, power: 1, info: 'Each route reserves one dock berth at home.' },
      refinery: { name: 'Refinery', cost: [32,18,0], max: 3, power: 1, info: 'Processes crystal into usable alloy.' },
      lab: { name: 'Research lab', cost: [70,42,8], max: 2, power: 2, info: 'Refines exotic samples and prepares late-game projects.' },
      beacon: { name: 'Trade beacon', cost: [45,24,0], max: 3, power: 1, info: 'Contacts merchant relays. Upgrades extend trading range.' },
    };
    const hulls = [
      { name:'Pathfinder',role:'Scout',cells:8,hull:40,slots:1,efficiency:1,time:360000,cost:[55,26,0],parts:1 },
      { name:'Courier',role:'Fast courier',cells:8,hull:34,slots:1,efficiency:1.35,time:600000,cost:[90,50,8],parts:2,range:4 },
      { name:'Bulk Hauler',role:'Freighter',cells:12,hull:44,slots:3,efficiency:1.1,time:1080000,cost:[155,90,18],parts:3,range:-2 },
      { name:'Vanguard',role:'Combat escort',cells:12,hull:60,slots:1,efficiency:.85,time:1200000,cost:[170,90,24],parts:3,shield:4 },
    ];
    const hullIds=['pathfinder','courier','bulk-hauler','vanguard'];
    hulls.forEach((hull,index)=>Object.assign(hull,{id:hullIds[index],tier:index<2?1:2,shipyardLevelReq:index<2?1:2,hardpoints:2,grid:{rows:hull.cells/4,cols:4},tags:[index===1?'fast_courier':index===2?'bulk_freighter':index===3?'combat_hull':'exploration_hull']}));
    const recipes = {
      tools: { lane: 'factory', name: 'Tool kit', cost: [12,0,0], time: 120000, item: 'tools' },
      parts: { lane: 'factory', name: 'Ship components', cost: [18,8,0], time: 180000, item: 'parts' },
      modules: { lane: 'factory', name: 'Module chassis', cost: [22,12,0], time: 240000, item: 'modules' },
      tradeDepot: { lane: 'factory', name: 'Packed trade depot', cost: [38,20,4], time: 360000, item: 'tradeDepot' },
      refine: { lane: 'refinery', name: 'Refine alloy', cost: [0,10,0], time: 150000, reward: [16,0,0] },
      research: { lane: 'lab', name: 'Refine exotic sample', cost: [8,7,0], time: 300000, reward: [0,0,3] },
      scan: { lane: 'scanner', name: 'Search for a rare signature', cost: [18,14,3], time: 720000 },
    };
    const items = { tools: 'Tool kits', parts: 'Ship components', modules: 'Module chassis', tradeDepot: 'Packed trade depots',parcel:'Sealed parcels' };
    const itemSpace = { tools: 1, parts: 1, modules: 1, tradeDepot: 4,parcel:1 };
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
    const fittingError = state => dockError(state) || (level(state,'factory') ? '' : 'Build the homebase factory first.');
    const spaces = (state, ship=state) => F.modules.stats(ship).slots;
    const used = (state, hold = state.cargo) =>
      Object.keys(items).reduce((sum, id) => sum + (hold?.items?.[id] || 0) * itemSpace[id], 0);
    const hasCargo = (state, hold = state.cargo) => used(state, hold) > 0 || !!hold?.materials.some(Boolean);
    const occupied = state => used(state)+F.modules.stats(state).ammo;
    const holdLimits = (state, ship=state) => F.modules.stats(ship).limits;
    function cargoError(state, amounts) {
      const current = state.cargo?.materials || [0,0,0];
      const full = holdLimits(state).findIndex((limit, index) => amounts[index] > 0 && current[index] + amounts[index] > limit);
      return full < 0 ? '' : F.resources[full] + ' hold cannot fit this load. Unload at homebase or fit a larger cargo rack.';
    }
    function addCargo(state, amounts) {
      state.cargo.materials = state.cargo.materials.map((amount,i) => amount + amounts[i]);
    }
    function init(state) {
      state.cargo ??= { materials: [0,0,0], items: {} };
      state.cargoTier ??= 0;
      state.hull ??= 0;
      state.activeShip ??= 'P-01';
      state.passengerGroups ??= [];
      state.home ??= null;
      state.cargoDrops ??= {};
      return state;
    }
    function grid(state) {
      return { supply: 2 + level(state,'power') * 5,
        draw: Object.entries(buildings).reduce((sum,[id,building]) => sum + level(state,id) * building.power,0) };
    }
    function buildCost(state,id) {
      const n = level(state,id);
      if (id === 'beacon') return beaconCosts[n] || beaconCosts.at(-1);
      return id === 'dock' ? [28,12,0] : buildings[id].cost.map(amount => Math.ceil(amount * (id === 'trade' ? 1 : 1 + n * .65)));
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
      const error = dockError(state);
      if (error) return error;
      if(state.home.jobs.construction)return 'Construction queue is busy.';
      if (level(state,id) >= building.max) return 'Already at maximum level.';
      if (['shipyard','scanner','lab','trade'].includes(id) && !level(state,'power')) return 'Build the power plant first.';
      if (id === 'scanner' && !level(state,'lab')) return 'Build a research lab first.';
      const capacity = grid(state);
      if (capacity.draw + building.power > capacity.supply) return 'Upgrade power capacity first.';
      if (!canPay(state.resources,buildCost(state,id))) return 'Gather the listed materials.';
      return '';
    }
    function constructionTime(state,id) {
      const baseline={dock:2,garage:3,factory:2,depot:2,shipyard:6,power:3,scanner:7,trade:4,refinery:3,lab:5,beacon:3};
      return (baseline[id]+level(state,id)*3)*60000;
    }
    function floorSlots(state) {
      const slots=Array(12).fill(null);
      const built=Object.keys(buildings).filter(id=>level(state,id));
      const saved=state.home?.floor||{};
      for(const id of built) {
        const cell=saved[id];
        if(Number.isInteger(cell)&&cell>=0&&cell<slots.length&&!slots[cell])slots[cell]=id;
      }
      const job=state.home?.jobs.construction;
      if(job&&!built.includes(job.id)&&Number.isInteger(job.cell)&&!slots[job.cell])slots[job.cell]='construction';
      for(const id of built)if(!slots.includes(id))slots[slots.indexOf(null)]=id;
      return slots;
    }
    function saveFloor(state,slots) {
      state.home.floor=Object.fromEntries(slots.flatMap((id,cell)=>id&&id!=='construction'?[[id,cell]]:[]));
    }
    const jobDuration = (state, lane, time) => Math.ceil(time / (1 + Math.max(0,level(state,lane)-1) * .22));
    function productionQuote(state,id) {
      const recipe = recipes[id];
      const error = dockError(state);
      if (!recipe) return 'Unknown production recipe.';
      if (error) return error;
      if (!level(state,recipe.lane)) return 'Build the ' + buildings[recipe.lane].name.toLowerCase() + ' first.';
      if (state.home.jobs[recipe.lane]) return 'This production line is busy.';
      if (recipe.item && factoryUsed(state)>=factorySlots) return 'Factory output is full. Use, load, or store a finished item first.';
      if (!canPay(state.resources,recipe.cost)) return 'Gather the listed materials.';
      return '';
    }
    function hullQuote(state,index) {
      const hull = hulls[index];
      const error = dockError(state);
      if (!hull) return 'Select a hull.';
      if (error) return error;
      if (!level(state,'garage') || !level(state,'shipyard')) return 'Build a garage and shipyard.';
      if (level(state,'shipyard') < hull.shipyardLevelReq) return 'Requires shipyard level '+hull.shipyardLevelReq+'.';
      if (state.home.jobs.shipyard) return 'The shipyard is busy.';
      if (state.home.ships.length >= 8) return 'The garage is full.';
      if (!canPay(state.resources,hull.cost) || availableItem(state,'parts') < hull.parts) return 'Gather the materials and components.';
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
      if(ship.cargo&&hasCargo(state,ship.cargo))return 'Board and unload that ship before assigning it to trade.';
      if(ship.passengerGroups?.length)return 'Drop off the passengers before assigning this ship.';
      const fit=F.modules.calculateShipStats(ship);
      if(fit.range<route.leg)return 'Fit a drive that covers the longest route leg.';
      if(fit.slots<=fit.ammo)return 'Free an item slot for trade freight.';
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
    function rates(state,route) {
      if (route.paused) return [0,0];
      const total = route.ships.reduce((sum,id) => {
        const ship = state.home.ships.find(ship => ship.id === id);
        if (routeEligibility(state,route,ship)) return sum;
        const layout = hulls[ship.hull];
        const fit=F.modules.stats(ship);
        if(fit.slots<=fit.ammo)return sum;
        return sum + (0.19 + (fit.slots-fit.ammo) * .07) * layout.efficiency * (1 + fit.drive * .21) *
          (1 + fit.tank * .07 + state.home.buildings.dock * .03) / (1 + route.ly / 38);
      },0);
      const alloy = route.mix === 'alloy' ? .82 : route.mix === 'crystal' ? .24 : route.world === 'Ice world' || route.world === 'Ocean world' ? .42 : .62;
      return [total * alloy,total * (1-alloy)];
    }
    function advance(state, now) {
      if (!state.home) return false;
      const home = state.home;
      let changed = false;
      for (const route of home.routes) {
        const elapsed = Math.min(480,Math.max(0,(now-route.updatedAt)/60000));
        if (!elapsed) continue;
        const values = rates(state,route);
        if (values.some(Boolean)) {
          for (let i=0;i<2;i++) {
            const accrued = route.buffer[i] + values[i] * elapsed;
            state.resources[i] += Math.floor(accrued);
            route.buffer[i] = accrued % 1;
          }
        }
        route.updatedAt = now;
        changed = true;
      }
      for (const [lane,job] of Object.entries(home.jobs)) {
        if (job.endsAt > now) continue;
        if (job.recipe==='building') {
          const slots=floorSlots(state);
          if(!slots.includes(job.id)){
            const cell=slots.indexOf('construction');
            slots[cell>=0?cell:slots.indexOf(null)]=job.id;
          }
          home.buildings[job.id]=job.level;
          saveFloor(state,slots);
          state.log=[{text:'Completed '+buildings[job.id].name+' level '+job.level+'.',kind:'flight'},...state.log].slice(0,60);
        } else if (job.recipe === 'hull') {
          const hull = hulls[job.index];
          home.serial++;
          home.ships.push({ id: 'P-' + String(home.serial).padStart(2,'0'), name: hull.name + ' ' + home.serial,
            hull: job.index, hullHP:hull.hull, drive: 0, tank: 0, weapon: 0, cargoTier: 0, fuel: 42 });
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
    function handle(state,command,now) {
      const { type, target, tier } = command;
      const home = state.home;
      const fail = error => ({ error });
      const done = message => ({ message });
      if (type === 'base-found') {
        if (home) return fail('A homebase is already founded.');
        const planet = planetAt(state,target);
        if (!planet) return fail('Survey and choose a landable planet.');
        if (state.scoop) return fail('Finish fuel collection before landing.');
        state.home = { system: state.location, planet: planet.name, world: planet.type, docked: true,
          buildings: { dock: 1 }, stock: {}, jobs: {}, serial: 1, routes: [], research: [],
          owner: 'local', groupId: null,
          ships: [{ id: state.activeShip, name: 'Pathfinder', hull: state.hull, drive: state.drive, weapon: state.weapon,
            tank: state.tank, cargoTier: state.cargoTier, fuel: state.fuel }] };
        return done('Founded homebase on ' + planet.name + '.');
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
        return done('Used a tool kit to load 6 alloy and 2 crystal.');
      }
      if (!home) return fail('Found a homebase first.');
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
        home.docked = true;
        return done('Landed at ' + home.planet + '.');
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
          if (!['balanced','alloy','crystal'].includes(value)) return fail('Choose a cargo priority.');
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
      const error = dockError(state);
      if (error) return fail(error);
      if (state.scoop) return fail('Finish or cancel fuel collection first.');
      switch(type) {
        case 'base-repair': {
          const max=F.modules.stats(state).hull;
          const cost=Math.ceil((max-state.hullHP)/4);
          if(cost<=0)return fail('Hull is already repaired.');
          if(state.resources[0]<cost)return fail('Repair requires '+cost+' homebase alloy.');
          state.resources[0]-=cost;state.hullHP=max;
          return done('Repaired the hull for '+cost+' alloy.');
        }
        case 'base-unload':
          if (!hasCargo(state)) return fail('Cargo hold is empty.');
          home.delivered=(home.delivered||0)+count(state.cargo.materials);
          state.resources = state.resources.map((amount,i) => amount + state.cargo.materials[i]);
          for (const id of Object.keys(items).filter(id=>id!=='parcel')) home.stock[id] = (home.stock[id] || 0) + (state.cargo.items[id] || 0);
          const parcel=state.cargo.items.parcel;
          state.cargo = { materials: [0,0,0], items: parcel?{parcel}:{} };
          return done('Unloaded ship cargo into homebase storage.');
        case 'base-load':
          if (!Object.hasOwn(items,target) || !availableItem(state,target)) return fail('That item is unavailable.');
          if (occupied(state)+itemSpace[target] > spaces(state)) return fail('Insufficient free cargo spaces.');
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
          if (!state.resources[1] || cargoError(state,[0,1,0])) return fail('One crystal and room aboard are required.');
          state.resources[1]--;
          addCargo(state,[0,1,0]);
          return done('Loaded one crystal for remote probes.');
        case 'base-build': {
          const problem = buildingQuote(state,target);
          if (problem) return fail(problem);
          const slots=floorSlots(state);
          const current=slots.indexOf(target);
          const cell=current>=0?current:Number.isInteger(command.cell)?command.cell:slots.indexOf(null);
          if(cell<0||cell>=slots.length||(slots[cell]&&slots[cell]!==target))return fail('Choose an open construction bay.');
          saveFloor(state,slots);
          pay(state,buildCost(state,target));
          const tier=level(state,target)+1;
          home.jobs.construction={recipe:'building',id:target,level:tier,cell,endsAt:now+constructionTime(state,target)};
          return done('Started construction on '+buildings[target].name+' level '+tier+'.');
        }
        case 'base-place': {
          const slots=floorSlots(state);
          const current=slots.indexOf(target);
          const cell=command.cell;
          if(current<0||home.jobs.construction?.id===target)return fail('Choose a completed facility.');
          if(!Number.isInteger(cell)||cell<0||cell>=slots.length||slots[cell])return fail('Choose an empty bay.');
          slots[current]=null;slots[cell]=target;saveFloor(state,slots);
          return done('Moved '+buildings[target].name+' to bay '+(cell+1)+'.');
        }
        case 'base-produce': {
          const problem = productionQuote(state,target);
          if (problem) return fail(problem);
          const recipe=recipes[target];
          pay(state,recipe.cost);
          home.jobs[recipe.lane]={ recipe:target,endsAt:now+jobDuration(state,recipe.lane,recipe.time) };
          return done('Queued ' + recipe.name + '.');
        }
        case 'base-hull': {
          const problem=hullQuote(state,tier);
          if (problem) return fail(problem);
          const hull=hulls[tier];
          pay(state,hull.cost);
          spendItem(state,'parts',hull.parts);
          home.jobs.shipyard={ recipe:'hull',index:tier,endsAt:now+jobDuration(state,'shipyard',hull.time) };
          return done('Started construction on a ' + hull.name + '.');
        }
        case 'base-select': {
          const ship=home.ships.find(item=>item.id===target);
          if (!ship || ship.id===state.activeShip || home.routes.some(route=>route.ships.includes(target))) return fail('Choose an available garage ship.');
          const old=home.ships.find(item=>item.id===state.activeShip);
          Object.assign(old,{ hull:state.hull,drive:state.drive,tank:state.tank,weapon:state.weapon,cargoTier:state.cargoTier,
            fuel:state.fuel,cargo:state.cargo,layout:state.layout,hullHP:state.hullHP,passengerGroups:state.passengerGroups });
          for (const key of ['hull','drive','tank','weapon','cargoTier','fuel']) state[key]=ship[key];
          state.activeShip=ship.id;
          state.cargo=ship.cargo || { materials:[0,0,0],items:{} };
          state.layout=ship.layout||null;
          state.passengerGroups=ship.passengerGroups||[];
          F.modules.sync(state);
          state.hullHP=ship.hullHP??F.modules.stats(state).hull;
          delete ship.cargo;
          return done('Boarded ' + ship.name + '.');
        }
        default: return fail('Unknown homebase command.');
      }
    }
    return { buildings,hulls,recipes,items,itemSpace,init,advance,handle,docked,dockError,fittingError,
      spaces,used,occupied,hasCargo,holdLimits,cargoError,addCargo,level,grid,buildCost,buildingQuote,constructionTime,jobDuration,productionQuote,hullQuote,fleet,routeEligibility,rates,
      beaconOffers,beaconRange,barterQuote,floorSlots,factorySlots,factoryUsed,availableItem,spendItem };
  }
  if (typeof module === 'object') module.exports = attach;
  else root.Frontier.logistics = attach(root.Frontier);
})(globalThis);

