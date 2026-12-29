(function (root) {
  function attach(F) {
    const categories = { cargo:'Cargo', drive:'Jump drive', power:'Power Cell', weapon:'Weaponry', largeWeapon:'Large weapons', scoop:'Scoop', shield:'Shield Generator', survey:'Survey Array', passenger:'Passenger Bay', countermeasure:'Countermeasures' };
    const cells = 16;
    const equipmentKinds=['drive','power','scoop','shield','survey','countermeasure'];
    const equipmentWidths=[[1,1,1,1,1,1],[1,2,2,1,1,1],[2,3,2,2,1,1],[3,4,2,2,2,2],[3,4,2,2,2,2],[3,4,2,2,2,2]]; // by size class, Tiny to Carrier
    const specs = {
      cargo:[
        {name:'Cargo rack',size:2,draw:0,mass:4,itemSlots:20,cost:[30,14,0]},
        {name:'Compact Cargo Bay',size:1,draw:0,mass:2,itemSlots:10,cost:[16,7,0]},
        {name:'Freight Bay',size:3,draw:0,mass:6,itemSlots:35,cost:[52,25,2]},
        {name:'Bulk Cargo Hold',size:4,draw:0,mass:9,itemSlots:50,cost:[80,40,5]},
      ],
      passenger:[
        {name:'Passenger Bay',size:2,draw:1,mass:6,seats:4,cost:[34,18,0]},
        {name:'Compact Passenger Bay',size:1,draw:1,mass:3,seats:2,cost:[18,9,0]},
        {name:'Passenger Cabin',size:3,draw:2,mass:9,seats:7,cost:[58,32,2]},
        {name:'Passenger Deck',size:4,draw:3,mass:13,seats:10,cost:[92,52,6]},
      ],
      drive:F.drives.map((drive,tier)=>({ ...drive,size:tier===3?2:1,draw:[2,4,6,9][tier] })),
      power:F.tanks.map((tank,tier)=>({ ...tank,size:1,output:[6,9,13][tier],cost:tier?tank.cost:[18,8,0] })),
      scoop:[
        { name:'Field Skimmer',size:1,draw:0,cost:[10,5,0],harvestRates:{gas_giant_skim:1} },
        { name:'Corona Siphon',size:1,draw:1,cost:[26,14,3],harvestRates:{gas_giant_skim:2,main_sequence_siphon:1} },
        { name:'Abyssal Tap',size:2,draw:2,cost:[48,28,8],
          harvestRates:{gas_giant_skim:3,main_sequence_siphon:2,dead_star_core_siphon:1,singularity_tap:1} },
      ],
      shield:[
        { name:'Shield Generator',size:1,draw:2,shield:12,recharge:3,cost:[24,14,2] },
        { name:'Reinforced Shield',size:2,draw:3,shield:20,recharge:5,cost:[52,30,7] },
        { name:'Directional Shield',size:1,draw:1,shield:18,recharge:4,arc:120,cost:[24,14,2] },
        { name:'Reinforced Directional Shield',size:1,draw:2,shield:28,recharge:6,arc:120,cost:[52,30,7] },
      ],
      survey:[
        { name:'Survey Array',size:1,draw:2,cost:[24,16,1],surveyRange:15 },
        { name:'Longwave Survey Array',size:1,draw:3,cost:[44,28,5],surveyRange:35 },
        { name:'Prospector',size:1,draw:1,surveyLevel:0,cost:[26,18,2],art:'fitting-prospector-radar.webp',
          description:'Mining survey bay designed to scan individual rocks and reveal their mineral contents before extraction.' },
      ],
      countermeasure:[
        {name:'Chaff Dispenser',size:1,draw:0,counters:'Kinetic',reduction:.25,cost:[20,8,0]},
        {name:'Phase Jammer',size:1,draw:1,counters:'Disruption',reduction:.35,cost:[24,16,2]},
        {name:'Point-Defense Grid',size:1,draw:2,counters:'Missile',reduction:.5,cost:[42,20,4]},
      ],
      largeWeapon:[
        {name:'Rail Gun',type:'Kinetic',power:34,draw:5,mass:16,ammo:4,magazine:24,rounds:4,cost:[75,39,10],
          strengths:'Long-range armor penetration.',weaknesses:'Slow reload and four slugs per shot.'},
        {name:'Concentrated Laser',type:'Energy',power:34,draw:9,mass:13,ammo:0,charge:24,beam:true,cost:[64,50,12],
          strengths:'A continuous forward beam that burns for as long as you hold it on target. No ammunition hold.',weaknesses:'Drains 24 capacitor charge per second while firing.'},
        {name:'Chain Bumper',type:'Kinetic',ram:true,power:36,draw:6,mass:19,ammo:0,charge:18,cost:[56,33,8],
          strengths:'A powered, chain-driven ram that tears through plating up close.',weaknesses:'You need to bring the bow almost into contact. Uses 18 capacitor charge.'},
        {name:'Scattergun',type:'Kinetic',power:28,draw:4,mass:14,ammo:3,magazine:24,rounds:3,cost:[59,35,7],
          strengths:'Eight heavy pellets punish wide targets at short range.',weaknesses:'Wide spread and three slugs per shot.'},
        {name:'Large Mining Drill',type:'Kinetic',power:15,draw:6,mass:18,ammo:0,charge:14,miningYield:4,cost:[54,31,6],
          strengths:'A continuous high-output laser drill. Preserves up to 100% of ore, cuts hard metal efficiently and benefits from a Prospector lock.',weaknesses:'Heavy and power-hungry. Short reach.'},
        {name:'Seismic Charge',type:'Mining',power:0,draw:3,mass:16,ammo:0,cost:[48,26,4],miningHardware:true,fittingOnly:true,art:'fitting-seismic-charge.webp',
          description:'Detonates after a short delay. Fractures metal for easier follow-up cuts, with better recovery on scanned deposits.'},
      ],
      weapon:F.weapons.map((weapon,tier)=>({...weapon,cost:tier?weapon.cost:[8,4,0],draw:weapon.draw??(weapon.type==='Kinetic'?0:weapon.type==='Energy'?1:2),
        ammo:weapon.type==='Missile'?2:weapon.type==='Kinetic'?1:0,magazine:weapon.type==='Missile'?6:weapon.type==='Kinetic'?24:0})),
    };
    const identifiers={weapon:['weapon-0','weapon-1','weapon-2','weapon-3','mining-laser'],largeWeapon:['large-weapon-0','large-weapon-1','large-weapon-2','large-weapon-3','large-mining-drill','seismic-charge'],drive:['survey-drive','veil-drive','halo-drive','slipstream-drive'],power:['scout-cell','reserve-cell','deep-storage'],cargo:['cargo-rack','compact-cargo-bay','freight-bay','bulk-cargo-hold'],passenger:['passenger-bay','compact-passenger-bay','passenger-cabin','passenger-deck'],scoop:['field_skimmer','corona_siphon','abyssal_tap'],shield:['shield-generator','reinforced-shield','directional-shield','reinforced-directional-shield'],survey:['survey-array','longwave-survey-array','prospector'],countermeasure:['chaff-dispenser','phase-jammer','point-defense-grid']};
    const categoryTags={drive:['jump_drive'],power:['power_supply','fuel_storage'],cargo:['cargo_storage'],passenger:['passenger_transport'],shield:['shield_generator'],survey:['survey_array','deep_scan']};
    for(const [category,list] of Object.entries(specs))list.forEach((definition,index)=>{
      definition.id=identifiers[category]?.[index]||(category==='largeWeapon'?'large-weapon-':'weapon-')+index;
      definition.category=category;definition.tier=index+1;
      definition.tags=['weapon','largeWeapon'].includes(category)?['weapon_'+definition.type.toLowerCase()]:[...(categoryTags[category]||[])];
      if(definition.miningYield||definition.miningHardware)definition.tags.push('mining');
      if(definition.id==='prospector')definition.tags=['mining'];
      if (category==='scoop') {
        const harvestTags={gas_giant_skim:'scoop_gas',main_sequence_siphon:'scoop_cool_star',dead_star_core_siphon:'scoop_dead_star',singularity_tap:'scoop_singularity'};
        definition.tags=Object.keys(definition.harvestRates).map(rate=>harvestTags[rate]);
        definition.powerDraw=definition.draw;
      }
      definition.footprint=['weapon','largeWeapon'].includes(category)?null:[definition.size,1];
    });
    const blueprints=Object.fromEntries(Object.values(specs).flat().map(definition=>[
      definition.id,definition.category==='scoop'?{...definition,size:definition.footprint}:definition
    ]));
    const tagLabels={scoop_gas:'Gas skimming',scoop_cool_star:'Corona tapping',scoop_dead_star:'Core siphoning',scoop_singularity:'Singularity tapping',survey_array:'Enhanced surveys',shield_generator:'Shields',passenger_transport:'Passenger transport',mining:'Mining equipment'};
    const spec = item => specs[item.kind][item.tier];

    // ---------- Modular hull assembly ----------
    // A ship is a bow, a spine of 1–3 segments (each a row of four module cells, with a mirrored radial pair and
    // a dorsal hardpoint), and an engine block. The hulls built at the shipyard are frame classes; each starts
    // as a preset assembly whose derived stats equal the original hull exactly, and parts change stats by deltas.
    // `yard` is the shipyard level a part needs before it can be fitted.
    const shipParts = {
      bow: {
        'scout-nose':{ name:'Scout nose', mass:4, hull:6, cost:[12,6,0], yard:0, info:'Light, open canopy.' },
        'armored-prow':{ name:'Armored prow', mass:9, hull:16, cost:[40,18,2], yard:1, info:'Heavy plating ahead of the bridge.' },
        'sensor-bow':{ name:'Sensor bow', mass:5, hull:6, range:1, cost:[30,24,3], yard:2, info:'Long-baseline nav sensors. +1 ly.' },
        'freight-bow':{ name:'Freight bow', mass:7, hull:8, slots:1, cost:[34,14,1], yard:2, info:'Clamshell nose with a cargo bay.' },
      },
      spine: {
        light:{ name:'Light plating', cells:4, mass:4, hull:5, cost:[14,6,0], yard:1, info:'Light alloy sheathing. One row of module cells.' },
        frame:{ name:'Frame segment', cells:4, mass:6, hull:8, cost:[18,8,0], yard:0, info:'Open truss. One row of module cells.' },
        armored:{ name:'Armored segment', cells:4, mass:10, hull:16, cost:[44,20,2], yard:2, info:'Double-skinned row of module cells.' },
        freight:{ name:'Freight segment', cells:4, mass:8, hull:5, slots:1, cost:[36,14,1], yard:1, info:'Module row plus an item hold.' },
      },
      armor: {
        light:{name:'Light plating',mass:4,hull:5,cost:[14,6,0],yard:1},
        standard:{name:'Standard plating',mass:6,hull:8,cost:[18,8,0],yard:1},
        heavy:{name:'Heavy plating',mass:10,hull:16,cost:[44,20,2],yard:2},
      },
      radial: {
        none:{ name:'Bare', mass:0, cost:[0,0,0], yard:0, info:'Nothing mounted.' },
        'stub-wings':{ name:'Stub wings', mass:2, thrust:2, cost:[10,4,0], yard:0, info:'Control surfaces. Better agility.' },
        'cargo-pods':{ name:'Cargo pods', mass:5, slots:1, efficiency:.1, cost:[26,10,1], yard:1, info:'+10 inventory slots, +10% route yield.' },
        'drop-tanks':{ name:'Drop tanks', mass:4, range:2, cost:[22,12,1], yard:1, info:'+2 ly jump range.' },
        sponsons:{ name:'Armor sponsons', mass:7, hull:10, shield:2, cost:[38,18,3], yard:2, info:'+10 hull, +2 shield with a generator.' },
      },
      hardpoint: {
        none:{ name:'Empty', mass:0, cost:[0,0,0], yard:0, info:'Nothing mounted.' },
        turret:{ name:'Gun turret', mass:2, hull:2, cost:[14,8,0], yard:0, info:'Visible mount for your weapons.' },
        mast:{ name:'Antenna mast', mass:1, cost:[6,6,0], yard:0, info:'Comms and running lights.' },
        dish:{ name:'Nav dish', mass:2, range:1, cost:[20,16,2], yard:1, info:'+1 ly jump range.' },
        emitter:{ name:'Shield emitter', mass:3, shield:4, cost:[40,26,5], yard:3, info:'+4 shield with a generator.' },
      },
      engine: {
        ion:{ name:'Ion cluster', mass:5, thrust:10, cost:[20,10,0], yard:0, info:'Reliable twin ion nozzles.' },
        racer:{ name:'Racing thrusters', mass:6, thrust:16, range:2, cost:[52,30,4], yard:2, info:'+2 ly, high thrust.' },
        heavy:{ name:'Heavy burners', mass:10, thrust:22, cost:[60,28,4], yard:2, info:'Big thrust for big hulls.' },
      },
    };
    const frames = [
      { segments:[2,3], preset:{ bow:'scout-nose', spine:[{part:'frame',radial:'stub-wings',hardpoint:'turret'},{part:'frame',radial:'none',hardpoint:'mast'}], engine:'ion' } },
      , // Retired hull ID 1.
      { segments:[2,3], preset:{ bow:'freight-bow', spine:[{part:'freight',radial:'cargo-pods',hardpoint:'mast'},{part:'frame',radial:'none',hardpoint:'none'},{part:'frame',radial:'none',hardpoint:'turret'}], engine:'heavy' } },
      { segments:[2,3], preset:{ bow:'armored-prow', spine:[{part:'armored',radial:'sponsons',hardpoint:'turret'},{part:'armored',radial:'none',hardpoint:'turret'},{part:'frame',radial:'stub-wings',hardpoint:'mast'}], engine:'heavy' } },
      { segments:[2,3], preset:{ bow:'armored-prow', spine:[{part:'armored',radial:'sponsons',hardpoint:'turret'},{part:'armored',radial:'sponsons',hardpoint:'turret'}], engine:'heavy', armor:{ front:'heavy',right:'heavy',rear:'standard',left:'heavy' } } },
      { segments:[3,3], preset:{ bow:'armored-prow', spine:[{part:'armored',radial:'sponsons',hardpoint:'turret'},{part:'armored',radial:'sponsons',hardpoint:'turret'},{part:'armored',radial:'sponsons',hardpoint:'turret'}], engine:'ion', armor:{ front:'heavy',right:'heavy',rear:'heavy',left:'heavy' } } },
    ];
    // Every later hull lists its finished mass and thrust, so its frame is generated: a spine as long as the cargo deck
    // needs, plating to suit the yard that built it.
    F.logistics.hulls.forEach((hull,index)=>{
      if(frames[index])return;
      const rows=hull.sizeClass===0?1:hull.cells<=8?2:3, heavy=hull.faction==='krupp', big=hull.sizeClass>=4;
      const plate=hull.stealth||hull.sizeClass===0&&!heavy?'light':(heavy&&hull.sizeClass>=2)||(big&&hull.faction!=='halcyon')?'heavy':'standard';
      const part=heavy||big?'armored':hull.faction==='halcyon'?'light':'frame';
      frames[index]={ segments:[rows,rows], preset:{ bow:hull.tag==='bulk'?'freight-bow':hull.tag==='combat'&&hull.sizeClass?'armored-prow':'scout-nose',
        spine:Array.from({length:rows},()=>({part,radial:'none',hardpoint:'none'})), engine:'ion',
        armor:{ front:plate,right:plate,rear:plate==='heavy'&&!big?'standard':plate,left:plate } } };
    });
    const paintPatterns = {
      solid:{ name:'Solid', unlock:null }, split:{ name:'Two-tone split', unlock:null }, stripe:{ name:'Racing stripe', unlock:null },
      hazard:{ name:'Hazard bands', unlock:['victories',1,'Win an engagement'] },
      camo:{ name:'Frontier camo', unlock:['victories',3,'Win three engagements'] },
      chevron:{ name:'Chevrons', unlock:['surveys',10,'Survey ten systems'] },
      aurora:{ name:'Aurora fade', unlock:['surveys',30,'Survey thirty systems'] },
    };
    const emblems = {
      none:{ name:'None', unlock:null }, star:{ name:'Pathfinder star', unlock:null }, wing:{ name:'Flight wing', unlock:null },
      ring:{ name:'Survey ring', unlock:['surveys',10,'Survey ten systems'] },
      fang:{ name:'Raider fang', unlock:['victories',5,'Win five engagements'] },
    };
    const defaultPaint = { primary:'#c4c8cd', secondary:'#5a8cc0', trim:'#2b2f35', pattern:'stripe', emblem:'star', wear:1, glow:'#7fc8ff', lights:'#ff4a3a', registry:'' };
    const hexColor = /^#[0-9a-f]{6}$/;
    const presetAssembly = frame => structuredClone(frames[frame]?.preset ?? frames[0].preset);
    const armorFacings=['front','left','right','rear'];
    const armorOf=assembly=>Object.fromEntries(armorFacings.map(facing=>[facing,assembly.armor?.[facing]??'standard']));
    function assemblyOf(subject) {
      const frame = subject.hull ?? 0;
      const own = subject.assembly;
      return own && Array.isArray(own.spine) ? own : { ...presetAssembly(frame), paint:own?.paint };
    }
    function assemblyParts(assembly) {
      const list = [['bow',assembly.bow],['engine',assembly.engine]];
      for (const segment of assembly.spine) list.push(['spine',segment.part],['radial',segment.radial],['hardpoint',segment.hardpoint]);
      for (const armor of Object.values(armorOf(assembly))) list.push(['armor',armor]);
      return list;
    }
    function contribution(assembly) {
      const total = { cells:0, mass:0, hull:0, slots:0, shield:0, range:0, efficiency:0, thrust:0 };
      for (const [kind,id] of assemblyParts(assembly)) {
        const part = shipParts[kind]?.[id];
        if (!part) continue;
        if(kind==='armor'){
          total.mass+=part.mass-shipParts.armor.standard.mass;
          total.hull+=part.hull-shipParts.armor.standard.hull;
          continue;
        }
        for (const key of Object.keys(total)) total[key] += part[key] || 0;
      }
      return total;
    }
    const presetTotals = frames.map(frame => contribution(frame.preset));
    F.logistics.hulls.forEach((hull,index)=>{
      if(hull.mass===undefined)return;
      hull.frameMass=hull.mass-presetTotals[index].mass;
      hull.frameThrust=hull.thrust-presetTotals[index].thrust;
      hull.fixedCargoCells=Math.max(0,hull.cells-presetTotals[index].cells);
    });
    function hullSpec(subject) {
      const frame = Math.min(frames.length - 1, Math.max(0, subject.hull ?? 0));
      const base = F.logistics.hulls[frame];
      const own = contribution(assemblyOf(subject)), preset = presetTotals[frame];
      const delta = key => own[key] - preset[key];
      const mass = own.mass + (base.frameMass || 0);
      return { ...base, frame,
        cells:Math.min(base.cells, own.cells + (base.fixedCargoCells || 0)), hull:Math.max(10, base.hull + delta('hull')), slots:Math.max(1, base.slots + delta('slots')),
        inventorySlots:Math.max(1,base.inventorySlots+10*delta('slots')),
        shield:Math.max(0, (base.shield || 0) + delta('shield')), efficiency:Math.round((base.efficiency + delta('efficiency')) * 100) / 100,
        range:(base.range || 0) + delta('range') + Math.round((preset.mass - own.mass) / 10),
        mass, thrust:own.thrust + (base.frameThrust || 0), agility:Math.round((own.thrust + (base.frameThrust || 0)) / mass * 100) / 100 };
    }
    const progress = (state, kind) => kind === 'victories' ? (state.victories?.length || 0) : F.surveys(state).length;
    function paintUnlocked(state, entry) { return !entry?.unlock || progress(state, entry.unlock[0]) >= entry.unlock[1]; }
    function paintOf(subject) { return { ...defaultPaint, ...(assemblyOf(subject).paint || {}) }; }
    function assemblyError(state, candidate) {
      const frame = frames[state.hull ?? 0];
      if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.spine)) return 'Send a complete assembly.';
      if (!shipParts.bow[candidate.bow]) return 'Choose a bow section.';
      if (!shipParts.engine[candidate.engine]) return 'Choose an engine block.';
      const fixedEngine=F.logistics.hulls[state.hull ?? 0]?.fixedEngine;
      if (fixedEngine && candidate.engine !== fixedEngine) return 'The ' + F.logistics.hulls[state.hull ?? 0].name + ' keeps its own engine cluster.';
      if(Object.values(armorOf(candidate)).some(id=>!Object.hasOwn(shipParts.armor,id)))return 'Choose valid hull armor for each facing.';
      const [min,max] = frame.segments;
      if (candidate.spine.length < min || candidate.spine.length > max) return 'This frame takes ' + (min === max ? min : min + '–' + max) + ' spine segments.';
      for (const segment of candidate.spine) {
        if (!segment || !shipParts.spine[segment.part]) return 'Choose a spine segment.';
        if (!shipParts.radial[segment.radial]) return 'Choose a radial mount.';
        if (!shipParts.hardpoint[segment.hardpoint]) return 'Choose a hardpoint mount.';
      }
      return '';
    }
    function partKeys(assembly) { return assemblyParts(assembly).filter(([kind,id]) => !['none'].includes(id) && shipParts[kind]?.[id]).map(([kind,id]) => kind + '/' + id); }
    function refitQuote(state, candidate) {
      const issue = assemblyError(state, candidate);
      if (issue) return { error:issue };
      const current=assemblyOf(state);
      const currentArmor=armorOf(current);
      const clean = { bow:candidate.bow, engine:candidate.engine, spine:candidate.spine.map(({part,radial,hardpoint}) => ({part,radial,hardpoint})),
        armor:armorOf(candidate.armor===undefined?current:candidate) };
      const before = partKeys(current), after = partKeys(clean);
      const spare = { ...(state.home?.shipParts || {}) };
      const debug=F.debugMode(state);
      const pool = [...before];
      const added = [];
      for (const key of after) { const at = pool.indexOf(key); if (at >= 0) pool.splice(at, 1); else added.push(key); }
      if (!added.length && !pool.length&&clean.bow===current.bow&&clean.engine===current.engine&&
        clean.spine.length===current.spine.length&&clean.spine.every((row,i)=>['part','radial','hardpoint'].every(key=>row[key]===current.spine[i][key]))&&
        armorFacings.every(facing=>clean.armor[facing]===currentArmor[facing]))return { error:'That is the current layout.' };
      let cost = [0,0,0];
      const yard = F.logistics.level(state,'shipyard');
      const fromStock = [];
      for (const key of debug?[]:added) {
        const [kind,id] = key.split('/'), part = shipParts[kind][id];
        if (spare[key] > 0) { spare[key]--; fromStock.push(key); continue; }
        if (part.yard > yard) return { error:part.name + ' needs shipyard level ' + part.yard + '.' };
        cost = cost.map((value,i) => value + part.cost[i]);
      }
      const subject = { ...state, assembly:{ ...clean, paint:assemblyOf(state).paint } };
      const next = hullSpec(subject);
      const fit = layout(state);
      if (fit.grid.some(item => !item.legacyCargo&&item.at<cells&&covered(item).some(cell => cell >= next.cells))) return { error:'Remove modules from the last cargo row before dropping that segment.' };
      const stats = calculateShipStats(subject, fit);
      if (F.logistics.used(state)>stats.slots && stats.slots<F.logistics.spaces(state))return {error:'Unload cargo before reducing inventory space.'};
      if (cost.some((amount,i) => state.resources[i] < amount)) return { error:'Refit needs ' + cost.map((v,i) => v ? v + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).join(', ') + '.' };
      return { assembly:clean, cost, fromStock, removed:pool, stats:next };
    }
    function paintQuote(state, paint) {
      if (!paint || typeof paint !== 'object') return { error:'Choose a paint scheme.' };
      const next = { ...paintOf(state) };
      for (const key of ['primary','secondary','trim','glow','lights']) if (paint[key] !== undefined) {
        if (typeof paint[key] !== 'string' || !hexColor.test(paint[key])) return { error:'Colours must be #rrggbb.' };
        next[key] = paint[key];
      }
      if (paint.pattern !== undefined) {
        if (!paintPatterns[paint.pattern]) return { error:'Unknown paint pattern.' };
        if (!paintUnlocked(state, paintPatterns[paint.pattern])) return { error:paintPatterns[paint.pattern].unlock[2] + ' to unlock that pattern.' };
        next.pattern = paint.pattern;
      }
      if (paint.emblem !== undefined) {
        if (!emblems[paint.emblem]) return { error:'Unknown emblem.' };
        if (!paintUnlocked(state, emblems[paint.emblem])) return { error:emblems[paint.emblem].unlock[2] + ' to unlock that emblem.' };
        next.emblem = paint.emblem;
      }
      if (paint.wear !== undefined) { if (![0,1,2,3].includes(paint.wear)) return { error:'Wear runs from 0 to 3.' }; next.wear = paint.wear; }
      if (paint.registry !== undefined) {
        if (typeof paint.registry !== 'string' || !/^[A-Za-z0-9 .\-]{0,12}$/.test(paint.registry)) return { error:'Registry: up to 12 letters, digits, spaces, dots or dashes.' };
        next.registry = paint.registry.trim().toUpperCase();
      }
      return { paint:next };
    }
    const reinforcedShield=item=>item.kind==='shield'&&item.tier===1;
    function equipmentBays(subject) {
      const size=F.logistics.hulls[subject.hull??0].sizeClass;
      return equipmentKinds.map((kind,index)=>({kind,start:cells+index*4,width:equipmentWidths[size][index]}));
    }
    function covered(item) {
      const width=item.debugCompact||item.legacyShieldFootprint||item.legacyDriveFootprint||item.kind==='scoop'&&item.tier===2&&item.legacyFootprint===true?1:spec(item).size;
      if (!Number.isInteger(item.at)||item.at<0||item.at>=cells+equipmentKinds.length*4||item.at%4+width>4) return [];
      return Array.from({length:width},(_,i)=>item.at+i);
    }
    function legacy(subject) {
      const drive=subject.drive??0;
      const tier=subject.cargoTier??0;
      const grid=[{kind:'drive',tier:drive,at:0},{kind:'power',tier:subject.tank??0,at:2}];
      const weapons=[subject.weapon??0,null];
      const required=spec(grid[0]).draw+specs.weapon[weapons[0]].draw;
      const extra=required>spec(grid[1]).output;
      if (extra) grid.push({kind:'power',tier:0,at:3});
      if (tier>0) grid.push({kind:'cargo',tier:0,at:4});
      if (tier>2) grid.push({kind:'cargo',tier:0,at:6});
      const used=new Set(grid.flatMap(covered));
      const open=[7,3,6,1,5,4].find(at=>!used.has(at));
      if (open!==undefined) grid.push({kind:'scoop',tier:0,at:open});
      return {grid,weapons};
    }
    function layout(subject) {
      let current = subject.layout || legacy(subject);
      // Hulls with more than two turret hardpoints get the extra points, empty. Hulls with fewer drop the spare ones.
      const mounts=F.logistics.hulls[subject.hull??0]?.hardpoints??2;
      if(Array.isArray(current.weapons)&&current.weapons.length<mounts)current={...current,weapons:[...current.weapons,...Array(mounts-current.weapons.length).fill(null)]};
      else if(Array.isArray(current.weapons)&&current.weapons.length>mounts)current={...current,weapons:current.weapons.slice(0,mounts)};
      // The fourth cargo row takes the old equipment addresses. Shift saved sockets once, on every hull.
      if(current.equipmentLayout && !current.equipmentStart){
        current={...current,equipmentStart:cells,grid:current.grid.map(item=>
          item.at>=12 ? {...item,at:item.at+cells-12} : item)};
      }
      const driveBay=equipmentBays(subject)[0];
      if(driveBay.width===1&&current.grid.some(item=>item.kind==='drive'&&item.at===driveBay.start&&spec(item).size>1&&!item.legacyDriveFootprint)){
        current={...current,grid:current.grid.map(item=>item.kind==='drive'&&item.at===driveBay.start&&spec(item).size>1?
          {...item,legacyDriveFootprint:true}:item)};
      }
      if(current.grid.some(item=>item.debugCompact)){
        const limit=hullSpec(subject).cells;
        const grid=current.grid.slice();
        for(const [index,item] of grid.entries()){
          if(!item.debugCompact)continue;
          const occupied=new Set(grid.filter((_,position)=>position!==index).flatMap(covered));
          const full={...item};
          delete full.debugCompact;
          const fits=at=>{
            const tiles=covered({...full,at});
            return tiles.length&&tiles.every(tile=>tile<limit&&!occupied.has(tile));
          };
          const at=fits(item.at)?item.at:Array.from({length:limit},(_,cell)=>cell).find(fits);
          if(at!==undefined)grid[index]={...full,at};
        }
        current={...current,grid};
      }
      // Existing one-cell shields keep working until replaced, or moved to an available two-cell bay.
      if(current.grid.some(item=>reinforcedShield(item)&&!item.fullShieldBay&&!item.legacyShieldFootprint)){
        current={...current,grid:current.grid.map(item=>reinforcedShield(item)&&!item.fullShieldBay?
          {...item,legacyShieldFootprint:true}:item)};
      }
      if(current.equipmentLayout)return fitCargoDeck(subject,current);
      const bays=new Map(equipmentBays(subject).map(bay=>[bay.kind,bay]));
      const next=new Map();
      const grid=current.grid.map(item=>{
        const bay=bays.get(item.kind);
        if(!bay)return item;
        const start=next.get(item.kind)??bay.start;
        const fitted={...item,at:start};
        if(start+spec(item).size<=bay.start+bay.width){
          delete fitted.debugCompact;
          delete fitted.legacyFootprint;
          delete fitted.legacyShieldFootprint;
          if(reinforcedShield(fitted))fitted.fullShieldBay=true;
        }
        const tiles=covered(fitted);
        if(tiles.length&&tiles.at(-1)<bay.start+bay.width){
          next.set(item.kind,start+tiles.length);
          return fitted;
        }
        // Keep pre-existing equipment that exceeds the new capacity in its original cell until moved.
        return {...item,legacySocket:true};
      });
      return fitCargoDeck(subject,{...current,grid,equipmentLayout:true,equipmentStart:cells});
    }
    function fitCargoDeck(subject,current){
      if(current.cargoDeckLayout)return current;
      const limit=hullSpec(subject).cells;
      const overflow=item=>item.at<cells&&covered(item).some(at=>at>=limit);
      const occupied=new Set(current.grid.filter(item=>!overflow(item)).flatMap(covered));
      const grid=current.grid.map(item=>{
        if(!overflow(item))return item;
        const range=Array.from({length:limit},(_,at)=>at).find(at=>{
          const tiles=covered({...item,at});
          return tiles.length&&tiles.every(tile=>tile<limit&&!occupied.has(tile));
        });
        if(range===undefined)return {...item,legacyCargo:true};
        const moved={...item,at:range};
        for(const at of covered(moved))occupied.add(at);
        return moved;
      });
      return {...current,grid,cargoDeckLayout:true};
    }
    // The equipment budget is static. Routing diverts available current between
    // running systems without changing hardware limits, cargo, range or reserves.
    const powerPresets = {
      Balanced:[2,2,2,2], Flight:[4,1,2,1], Gunnery:[2,4,1,1],
      Defence:[2,1,4,1], Mining:[1,3,0,4]
    };
    function validRouting(r){
      return Array.isArray(r) && r.length===4 &&
        r.every(p=>Number.isInteger(p)&&p>=0&&p<=4) && r.reduce((a,b)=>a+b,0)===8;
    }
    function routingOf(subject){
      return validRouting(subject.powerRouting) ? subject.powerRouting : powerPresets.Balanced;
    }
    function powerScale(pips){return (70+pips*15)/100;}
    function setRouting(state,r){
      if(state.scoop||state.sortie||state.battle||state.interstice)return {error:'Finish the current operation before routing power.'};
      if(!validRouting(r))return {error:'Assign all eight power points, with at most four per system.'};
      state.powerRouting=r.slice();
      return {message:'Power routed · '+r.join(' / ')};
    }
    // Wear never reduces drive range, tank capacity or the power available for fitting.
    const serviceParts=['bulkheads','scanner','thrusters','reactor','shield'];
    function condition(subject,part){
      const wear=Math.min(100,Math.max(0,subject.shipWatch?.wear?.[part]||0));
      const patch=subject.shipWatch?.patch?.[part]||0;
      const fault=subject.systemFault?.part===part;
      const factor=fault?(subject.systemFault.bypass ? .9 : .65):patch?1:1-Math.max(0,wear-50)*(part==='scanner' ? .007 : .004);
      return {wear,patch,fault,factor,price:Math.ceil(wear/4)};
    }
    function serviceCost(subject){
      return serviceParts.reduce((sum,key)=>sum+condition(subject,key).price,0);
    }
    function calculateShipStats(subject, proposed=layout(subject)) {
      const {grid,weapons}=proposed;
      const driveTiers=grid.filter(item=>item.kind==='drive').map(item=>item.tier).sort((a,b)=>b-a);
      const drive=driveTiers[0]??0;
      const boostRange=driveTiers.slice(1).reduce((sum,tier)=>sum+Math.round(F.drives[tier].range*.35),0);
      const power=grid.filter(item=>item.kind==='power');
      const supply=power.reduce((sum,item)=>sum+spec(item).output,0);
      const hardware=mountedWeapons(subject,proposed).map(({weapon})=>weapon);
      const draw=grid.reduce((sum,item)=>sum+(spec(item).draw||0),0)+hardware.reduce((sum,weapon)=>sum+weapon.draw,0);
      const cargo=grid.filter(item=>item.kind==='cargo').map(spec);
      const passengerBays=grid.filter(item=>item.kind==='passenger').map(spec);
      const shape=hullSpec(subject);
      const bayMass=[...cargo,...passengerBays].reduce((sum,item)=>sum+item.mass,0);
      const hold=subject.cargo;
      const cargoMass=[...Object.values(hold?.evidence??{}),...(hold?.materials??[]),...Object.values(hold?.items??{}),...Object.values(hold?.goods??{})]
        .reduce((sum,quantity)=>sum+(Number.isFinite(quantity)?Math.max(0,quantity):0),0);
      const flightMass=shape.hangar?hangarSlots(subject,proposed).reduce((sum,id)=>sum+(tinyCraft(id)?.mass||0),0):0;
      const mass=shape.mass+bayMass+flightMass+cargoMass+hardware.reduce((sum,item)=>sum+(item.mass??0),0);
      // Inertial compensation affects manoeuvres only. Collision and inventory mass remain literal tonnes.
      const dry=mass-cargoMass;
      const driveMass=shape.freighter?dry*(1+.55*Math.log1p(cargoMass/(.55*dry))):mass;
      const hullSlots=shape.slots+(shape.freighter?Math.floor(shape.inventorySlots/5):0);
      const inventorySlots=shape.inventorySlots+cargo.reduce((sum,item)=>sum+item.itemSlots,0);
      const shield=grid.find(item=>item.kind==='shield');
      const arrays=grid.filter(item=>item.kind==='survey');
      const array=arrays.reduce((best,item)=>!best||(spec(item).surveyLevel??item.tier+1)>(spec(best).surveyLevel??best.tier+1)?item:best,null);
      const countermeasures={};
      for(const module of grid.filter(item=>item.kind==='countermeasure').map(spec))
        countermeasures[module.counters]=Math.min(.6,(countermeasures[module.counters]??0)+module.reduction);
      const activeTags=[...new Set([...(shape.tags||[]),...grid.flatMap(item=>spec(item).tags),...hardware.flatMap(item=>item.tags)])].sort();
      const weaponPower=hardware.reduce((sum,item)=>sum+item.power,0);
      // Pilot career perks apply to the flown ship (the state carries the career; garage ships do not).
      const perk=id=>!!F.career?.has(subject,id);
      const driveFactor=condition(subject,'thrusters').factor,shieldFactor=condition(subject,'shield').factor;
      const escort=subject.discoveries?.escort;
      const generator=condition(subject,'reactor').factor*(subject.shipWatch?.echo?.active ? .88 : 1)*
        (escort?.step>=2&&!escort.done ? .82 : 1);
      const [engines,capacitors,shields,utility]=routingOf(subject);
      const thrust=Number((shape.thrust*driveFactor*powerScale(engines)).toFixed(4));
      const output=supply+(perk('forge-master')?3:0);
      const shieldValue=shield?Math.round(shieldFactor*(spec(shield).shield+(shape.shield||0))*(perk('shield-tuning')?1.1:1)):0;
      return { activeTags,capabilities:activeTags.filter(t=>tagLabels[t]).map(t=>tagLabels[t]),weaponPower,defenseScore:shieldValue+weaponPower, drive, tank:Math.max(0,...power.map(item=>item.tier)), weapon:weapons.find(tier=>tier!==null)??null,
        utilityFactor:powerScale(utility),capRegen:(2+(output||6)*1.3)*powerScale(capacitors)*generator,
        supply:output,draw,range:Math.round((F.drives[drive].range+boostRange+Math.max(0,power.length-1)*3+(shape.range||0))*(perk('range-extension')?1.1:1)),
        fuel:power.length?14+power.reduce((sum,item)=>sum+spec(item).capacity-14,0):0,
        routeSlots:hullSlots+cargo.reduce((sum,item)=>sum+2*item.itemSlots,0),
        slots:Math.floor(inventorySlots*(perk('deep-hold')?1.2:1)*(perk('bigger-manifests')?1.25:1)),
        ammo:hardware.reduce((sum,weapon)=>sum+weapon.ammo,0), missiles:hardware.reduce((sum,weapon)=>sum+(weapon.missiles??0),0),
        countermeasures, boostRange, scoop:grid.find(item=>item.kind==='scoop')?.tier??null,
        shield:shieldValue,recharge:shield?spec(shield).recharge*powerScale(shields):0,shieldArc:shield?(spec(shield).arc??360):0,
        survey:array?(spec(array).surveyLevel??array.tier+1):0,
        surveyRange:arrays.reduce((sum,item)=>sum+(spec(item).surveyRange??0),0),
        cells:shape.cells,hull:shape.hull,hullArmor:armorOf(assemblyOf(subject)),mass,bayMass,flightMass,cargoMass,thrust,
        driveMass,mining:shape.mining||1,agility:Math.round(thrust/driveMass*1000)/1000,efficiency:shape.efficiency,people:(shape.sizeClass?Math.max(6,shape.crew.max):shape.crew.max)+(shape.seats||0)+passengerBays.reduce((sum,item)=>sum+item.seats,0) };
    }
    const stats=calculateShipStats;
    // Kinetic slugs and missiles are carried between fights and restocked at homebase or a port. A type the ship has
    // never tracked counts as full, so a newly fitted launcher arrives loaded.
    function largeWeaponSlots(subject,proposed=layout(subject)) {
      const count=F.logistics.hulls[subject.hull??0].largeHardpoints;
      return Array.from({length:count},(_,index)=>proposed.largeWeapons?.[index]??null);
    }
    // Independent launch sockets use stable hull IDs. An old carrier has empty
    // pads, and an unknown or incompatible craft can never reach combat.
    const tinyCraft=id=>F.logistics.hulls.find(h=>h?.sizeClass===0&&h.id===id);
    function hangarSlots(subject,proposed=layout(subject)){
      const length=F.logistics.hulls[subject.hull??0]?.hangar||0;
      return Array.from({length},(_,i)=>tinyCraft(proposed.hangar?.[i])?.id??null);
    }
    const miningHardpoint=subject=>Boolean(F.logistics.hulls[subject.hull??0].miningHardpoints);
    function mountedWeapons(subject,proposed=layout(subject)) {
      return [['weapon',proposed.weapons],['largeWeapon',largeWeaponSlots(subject,proposed)]]
        .flatMap(([kind,tiers])=>tiers.flatMap((tier,point)=>specs[kind][tier]?[{kind,tier,point,weapon:specs[kind][tier]}]:[]));
    }
    function miningTool(subject) {
      return mountedWeapons(subject).reduce((best,{weapon})=>weapon.miningYield>(best?.miningYield??0)?weapon:best,null);
    }
    function magazines(subject,proposed=layout(subject)){
      const capacity={};
      for(const {weapon} of mountedWeapons(subject,proposed)){
        if(weapon?.magazine)capacity[weapon.type]=(capacity[weapon.type]??0)+weapon.magazine;
      }
      return capacity;
    }
    function ammoOf(subject){
      return Object.fromEntries(Object.entries(magazines(subject)).map(([type,capacity])=>{
        const held=subject.ammo?.[type];
        return [type,Number.isInteger(held)?Math.max(0,Math.min(capacity,held)):capacity];
      }));
    }
    function rearmNeed(subject){
      const capacity=magazines(subject),held=ammoOf(subject);
      return Object.fromEntries(Object.keys(capacity).map(type=>[type,capacity[type]-held[type]]));
    }
    const shieldCovers=(arc,alignment)=>arc>0&&(arc>=360||alignment>=Math.cos(arc*Math.PI/360));
    const hasTag=(subject,tag)=>calculateShipStats(subject).activeTags.includes(tag);
    function sync(state) {
      state.layout = layout(state);
      delete state.layout.active;
      const result=stats(state);
      state.drive=result.drive;
      state.tank=result.tank;
      state.weapon=result.weapon;
      return result;
    }
    function validation(state,candidate) {
      const {grid}=candidate;
      if (!grid.some(x=>x.kind==='drive')) return 'Keep at least one jump drive installed.';
      if (!grid.some(x=>x.kind==='power')) return 'Keep at least one power cell installed.';
      if (grid.filter(x=>x.kind==='scoop').length>1) return 'Only one scoop can be installed.';
      if (grid.filter(x=>x.kind==='shield').length>1) return 'Only one shield generator can be installed.';
      const tiles=grid.flatMap(covered);
      const limit=hullSpec(state).cells;
      if (grid.some(item=>!covered(item).length||!item.legacyCargo&&item.at<cells&&covered(item).some(cell=>cell>=limit))) return 'That module extends past the edge of the grid.';
      if (new Set(tiles).size!==tiles.length) return 'Those grid cells are already occupied.';
      const next=stats(state,candidate);
      if (next.draw>next.supply) return 'Needs '+next.draw+' power. Installed cells provide '+next.supply+'.';
      const current=stats(state);
      if(next.people<current.people&&F.peopleAboard(state)>next.people)return 'Drop off passengers before removing this bay.';
      if(F.logistics.used(state)>next.slots&&next.slots<current.slots)return 'Unload cargo before reducing inventory space.';
      return '';
    }
    function quote(state,command) {
      const debug=F.debugMode(state);
      const unlocked=debug?'':F.logistics.fittingError(state);
      if (unlocked || state.scoop) return {error:unlocked||'Finish fuel collection before refitting.'};
      const { type,target,tier }=command;
      const current=layout(state);
      const candidate={...current,grid:current.grid.map(item=>({...item})),weapons:[...current.weapons],largeWeapons:largeWeaponSlots(state,current),equipmentLayout:true,cargoDeckLayout:true};
      let cost=[0,0,0], part=null, stored=null, name, placed;
      const returned=[];
      const key=(kind,tier)=>kind+'/'+tier;
      const stock=state.home?.moduleStock??{};
      if((type==='module-mount'||type==='module-unmount')&&typeof target==='string'&&target.startsWith('hangar/')){
        const mounted=hangarSlots(state,current);
        const point=Number(target.slice(7));
        if(!Number.isInteger(point)||point<0||point>=mounted.length||target!=='hangar/'+point)
          return {error:'Choose an available launch pad.'};
        const previous=mounted[point],flags=[...(current.debugHangar||[])];
        const storeKey=id=>key('hangar',id);
        if(previous&&!flags[point])returned.push(storeKey(previous));
        if(type==='module-unmount'){
          if(!previous)return {error:'That launch pad is empty.'};
          mounted[point]=null;flags[point]=false;
          name='Cleared launch pad '+(point+1);
        }else{
          const hull=Number.isInteger(tier)&&F.logistics.hulls[tier];
          if(hull?.sizeClass!==0)return {error:'Only tiny craft fit on a launch pad.'};
          if(hull.id===previous)return {error:'That craft is already fitted.'};
          const storedKey=storeKey(hull.id);
          if(stock[storedKey]>0)stored=storedKey;
          else if(!debug&&F.logistics.level(state,'shipyard')<hull.yard)
            return {error:'Requires a level '+hull.yard+' Shipyard.'};
          mounted[point]=hull.id;flags[point]=debug;
          name='Fitted '+hull.name+' on pad '+(point+1);
          cost=hull.cost;
        }
        candidate.hangar=mounted;
        if(flags.some(Boolean))candidate.debugHangar=flags;else delete candidate.debugHangar;
      }else if(type==='module-mount'||type==='module-unmount'){
        const large=String(target).startsWith('large/');
        const point=large?Number(target.slice(6)):Number(target);
        const kind=large?'largeWeapon':'weapon';
        const mounted=large?candidate.largeWeapons:candidate.weapons;
        const debugKey=large?'debugLargeWeapons':'debugWeapons';
        const debugWeapons=[...(current[debugKey]??[])];
        if(!Number.isInteger(point)||point<0||point>=mounted.length)return {error:'Choose an available weapon hardpoint.'};
        if(type==='module-unmount'){
          if(mounted[point]===null)return {error:'Hardpoint is empty.'};
          if(!debugWeapons[point])returned.push(key(kind,mounted[point]));
          mounted[point]=null;
          debugWeapons[point]=false;
          name='Cleared weapon hardpoint';
        } else {
          const weapon=specs[kind][tier];
          if(!weapon||mounted[point]===tier)return {error:'Choose a different weapon.'};
          if(large&&miningHardpoint(state)&&!weapon.miningYield&&!weapon.miningHardware)return {error:'This mount only takes mining equipment.'};
          if(!debug&&!large&&tier>0&&!weapon.miningYield&&!state.fabricatedDrives.includes(1))return {error:'Fabricate the Veil Drive first.'};
          if(!debug&&large&&F.logistics.level(state,'shipyard')<2)return {error:'Large weapons require a level 2 Shipyard.'};
          if(mounted[point]!==null&&!debugWeapons[point])returned.push(key(kind,mounted[point]));
          mounted[point]=tier;
          debugWeapons[point]=debug;
          cost=weapon.cost;name='Mounted '+weapon.name;
          if(stock[key(kind,tier)]>0)stored=key(kind,tier);
        }
        if(debugWeapons.some(Boolean))candidate[debugKey]=debugWeapons;else delete candidate[debugKey];
      } else if(type==='module-remove'){
        const item=candidate.grid.find(item=>item.at===Number(target));
        if(!item)return {error:'Choose an installed module.'};
        candidate.grid=candidate.grid.filter(other=>other!==item);
        if(!item.debugOnly)returned.push(key(item.kind,item.tier));
        name='Removed '+spec(item).name;
      } else if(type==='module-move'){
        const [from,to]=target.split('/').map(Number);
        const item=candidate.grid.find(item=>item.at===from);
        if(!item||from===to)return {error:'Choose a new cell for this module.'};
        item.at=to;delete item.legacyFootprint;delete item.debugCompact;delete item.legacySocket;delete item.legacyCargo;delete item.legacyDriveFootprint;
        placed=item;name='Moved '+spec(item).name;
      } else {
        const [kind,cell]=target.split('/');
        const item={kind,tier,at:Number(cell)};
        if(!specs[kind]?.[tier]||kind==='weapon'||kind==='largeWeapon')return {error:'Choose a grid module.'};
        const itemSpec=spec(item);
        // Cargo and cabins share expansion cells. Exchanging one at its
        // origin returns the old module and still validates capacity and fit.
        const expansion=k=>k==='cargo'||k==='passenger';
        let existing=candidate.grid.find(x=>x.at===item.at&&(x.kind===kind||expansion(kind)&&expansion(x.kind)));
        if(!debug&&['scoop','shield'].includes(kind)) existing=candidate.grid.find(x=>x.kind===kind);
        if(existing&&existing.kind===kind&&existing.tier===tier){
          if(existing.at===item.at)return {error:'Already installed here.'};
          return {error:'Use Move to reposition the installed module.'};
        }
        if(existing&&existing.at!==item.at)return {error:'Select the installed module to replace it.'};
        candidate.grid=candidate.grid.filter(x=>x!==existing);
        if(debug)item.debugOnly=true;
        candidate.grid.push(item);
        if(existing&&!existing.debugOnly)returned.push(key(existing.kind,existing.tier));
        placed=item;
        if(stock[key(kind,tier)]>0)stored=key(kind,tier);
        cost=itemSpec.cost;name='Installed '+itemSpec.name;
        if(kind==='cargo')part='parts';
        if(!debug&&kind==='drive'&&!state.fabricatedDrives.includes(tier)){
          const error=F.buildQuote(state,tier);
          if(error)return {error};
          if(tier>1)part='modules';
        }
      }
      if(placed&&reinforcedShield(placed)){
        if(equipmentBays(state).find(bay=>bay.kind==='shield').width>=spec(placed).size){
          delete placed.legacyShieldFootprint;
          placed.fullShieldBay=true;
        }
      }
      if(placed){
        const bay=equipmentBays(state).find(entry=>entry.kind===placed.kind);
        const tiles=covered(placed);
        if(bay){
          if(!tiles.length||tiles.some(at=>at<bay.start||at>=bay.start+bay.width))
            return {error:'Use the '+categories[placed.kind].toLowerCase()+' bay. It fits '+bay.width+' cell'+(bay.width===1?'':'s')+'.'};
        }else if(!tiles.length||tiles.some(at=>at>=hullSpec(state).cells)){
          return {error:'That module needs its full footprint in the same expansion row.'};
        }
      }
      // Workshop perk: drives and weapons cost 15% less to fabricate.
      if(F.career?.has(state,'workshop')&&(type==='module-mount'||target?.startsWith?.('drive/')))cost=cost.map(n=>Math.ceil(n*.85));
      if(debug){
        if(placed){
          const tiles=new Set(covered(placed));
          // Occupied cells are replaced, so every installed module stays selectable.
          candidate.grid=candidate.grid.filter(item=>{
            if(item===placed||!covered(item).some(at=>tiles.has(at)))return true;
            if(!item.debugOnly)returned.push(key(item.kind,item.tier));
            return false;
          });
        }
        return {candidate,cost:[0,0,0],returned,name};
      }
      const error=validation(state,candidate);
      if(error)return {error};
      if(stored){cost=[0,0,0];part=null;}
      if(part&&!F.logistics.availableItem(state,part))return {error:'Requires a '+(part==='parts'?'ship component':'module chassis')+'.'};
      if(cost.some((amount,i)=>state.resources[i]<amount))return {error:'Gather the listed materials.'};
      return {candidate,cost,part,stored,returned,name};
    }
    function apply(state,command) {
      const result=quote(state,command);
      if(result.error)return result;
      const priorFuel=state.fuel;
      state.layout=result.candidate;
      state.resources=state.resources.map((amount,i)=>amount-result.cost[i]);
      if(result.part)F.logistics.spendItem(state,result.part);
      if(state.home&&(result.stored||result.returned.length)){
        state.home.moduleStock??={};
        if(result.stored)state.home.moduleStock[result.stored]--;
        for(const key of result.returned)state.home.moduleStock[key]=(state.home.moduleStock[key]||0)+1;
      }
      const current=sync(state);
      for(const drive of state.layout.grid.filter(item=>item.kind==='drive'&&!item.debugOnly))
        if(!state.fabricatedDrives.includes(drive.tier))state.fabricatedDrives.push(drive.tier);
      state.layout.weapons.forEach((tier,point)=>{
        if(tier!==null&&!state.layout.debugWeapons?.[point]&&!state.fabricatedWeapons.includes(tier))state.fabricatedWeapons.push(tier);
      });
      state.fuel=Math.min(state.fuel,current.fuel);
      return {message:result.name+'.'+(state.fuel<priorFuel?' Fuel adjusted to the new tank capacity.':'')};
    }
    return {condition,serviceCost,serviceParts,powerPresets,routingOf,setRouting,powerScale,categories,cells,specs,blueprints,covered,equipmentBays,layout,stats,largeWeaponSlots,hangarSlots,mountedWeapons,miningTool,miningHardpoint,magazines,ammoOf,rearmNeed,calculateShipStats,shieldCovers,hasTag,sync,quote,apply,
      shipParts,frames,armorFacings,armorOf,paintPatterns,emblems,defaultPaint,presetAssembly,assemblyOf,assemblyParts,hullSpec,paintOf,paintUnlocked,assemblyError,refitQuote,paintQuote};
  }
  if (typeof module==='object') module.exports=attach;
  else root.Frontier.modules=attach(root.Frontier);
})(globalThis);
