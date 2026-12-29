(function (root) {
  const drives = [
    { name: 'Survey Drive', range: 17, cost: [0, 0, 0], clearance: 0 },
    { name: 'Veil Drive', range: 29, cost: [26, 12, 0], clearance: 1 },
    { name: 'Halo Drive', range: 51, cost: [54, 30, 9], clearance: 3 },
    { name: 'Slipstream Drive', range: 125, cost: [92, 60, 24], clearance: 6 },
  ];
  const galaxies = ['Morrow', 'Vesper', 'Aster Deep'];
  const sectors = ['Local Reach', 'Outer Veil', 'Deep Halo', 'Galactic Core'];
  const resources = ['Hull plates', 'Optical glass', 'Flux coils'];
  const planetTypes = { Rocky: [5, 1, 0], 'Ice world': [1, 5, 0], 'Gas giant': [0, 3, 3],
    'Ocean world': [0, 5, 1], Desert: [4, 2, 0], 'Debris field': [1, 1, 1],
    'Barren / Airless': [5, 0, 0], 'Volcanic / Magma': [4, 0, 2], 'Toxic / Greenhouse': [0, 4, 2],
    'Asteroid / Proto-belt': [3, 3, 0], 'Anomalous / Ruin': [0, 3, 3], 'Ice giant':[0,4,2], 'Iron world':[8,1,0], 'Ammonia ocean world':[0,4,3], 'Ammonia terrestrial world':[2,4,2], 'Earthlike world':[3,5,1],
    'Sub-Neptune':[0,4,1], 'Eyeball world':[4,3,1], 'Carbon world':[6,1,3] };
  const lifeChance = { Rocky: .28, 'Ice world': .17, 'Gas giant': .08, 'Ocean world': .52, Desert: .22,
    'Debris field': 0, 'Barren / Airless': 0, 'Volcanic / Magma': .03, 'Toxic / Greenhouse': .11,
    'Asteroid / Proto-belt': 0, 'Anomalous / Ruin': .06, 'Ice giant':.01, 'Iron world':0, 'Ammonia ocean world':.12, 'Ammonia terrestrial world':.05, 'Earthlike world':.72,
    'Sub-Neptune':.02, 'Eyeball world':.46, 'Carbon world':.01 };
  const bodyTypes = ['Rocky','Gas giant','Barren / Airless','Ice world','Desert','Asteroid / Proto-belt',
    'Ocean world','Toxic / Greenhouse','Volcanic / Magma','Debris field','Anomalous / Ruin','Ice giant','Iron world','Ammonia ocean world','Ammonia terrestrial world','Earthlike world',
    'Sub-Neptune','Eyeball world','Carbon world'];
  const moonTypes = ['Rocky moon','Ice moon','Asteroid moon','Volcanic moon','Ocean moon','Haze moon','Two-faced moon','Living moon'];
  const bodyFamilies = [
    { name:'Main-sequence', count:[2,7], odds:[22,20,16,12,10,7,6,4,2,.8,.2] },
    { name:'Young / Hyper-energetic', count:[1,5], odds:[10,16,14,4,8,20,1,10,12,4.5,.5] },
    { name:'Cold / Substellar', count:[0,4], odds:[12,22,24,26,2,4,1,1,1,6,1] },
    { name:'Remnant / Singularity', count:[0,3], odds:[6,8,22,14,4,10,0,2,4,27,3] },
  ];
  const bodyRegionWeights = [
    { Rocky:1.3, 'Ocean world':1.4, 'Gas giant':1.2, 'Anomalous / Ruin':.1 },
    { 'Asteroid / Proto-belt':1.4, 'Debris field':1.4, 'Barren / Airless':1.2, 'Anomalous / Ruin':.6 },
    { 'Ice world':1.3, 'Barren / Airless':1.3, 'Debris field':1.5, 'Anomalous / Ruin':1.8, 'Ocean world':.5 },
    { 'Debris field':1.8, 'Volcanic / Magma':1.4, 'Anomalous / Ruin':3, 'Ocean world':.2, Rocky:.6 },
  ];
  const legacyBodyTiles = new Set([0,5999,6000,11999,23998,41996,47994,59994,71992,83990,95989,107988,125986]);
  const giantBody = type => type==='Gas giant'||type==='Ice giant'||type==='Sub-Neptune';
  const fieldBody = type => type==='Debris field'||type==='Asteroid / Proto-belt';
  const landableBody = type => !giantBody(type)&&!fieldBody(type);
  const preservedBodyCatalog=new Set(), preservedAmmoniaCatalog=new Set(), preservedEarthlikeCatalog=new Set(), preservedRogueCatalog=new Set(), preservedVarietyCatalog=new Set();
  // Systems already charted or classified when the newer stars, worlds and moons joined generation stay as they were.
  function preserveVarietyCatalog(ids){
    preservedVarietyCatalog.clear();
    for(const id of ids)preservedVarietyCatalog.add(id);
  }
  // Systems already charted when three more kinds of nebula joined generation keep their signals and salvage, and the
  // clouds in and around their tiles keep the kind and the star they had.
  const preservedNebulaCatalog=new Set(), preservedNebulaTiles=new Set();
  function preserveNebulaCatalog(ids){
    preservedNebulaCatalog.clear();
    preservedNebulaTiles.clear();
    for(const id of ids){
      preservedNebulaCatalog.add(id);
      const {galaxy,sector,cell}=address(id),column=cell%frontierSide,row=Math.floor(cell/frontierSide);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)preservedNebulaTiles.add([galaxy,sector,
        ((row+dy+frontierHeight)%frontierHeight)*frontierSide+(column+dx+frontierSide)%frontierSide].join(':'));
    }
  }
  // Systems already charted when the newer nebulae got finds of their own keep the signals they were surveyed with.
  const preservedNebulaFinds=new Set();
  function preserveNebulaFinds(ids){
    preservedNebulaFinds.clear();
    for(const id of ids)preservedNebulaFinds.add(id);
  }
  // Systems the world had already charted when rogue systems joined generation keep the stars they had.
  function preserveRogueCatalog(ids){
    preservedRogueCatalog.clear();
    for(const id of ids)preservedRogueCatalog.add(id);
  }
  // Keep the original three planets and their site IDs once a rogue has been found.
  const preservedRogueWorlds=new Set();
  function preserveRogueWorlds(ids){
    preservedRogueWorlds.clear();
    for(const id of ids)preservedRogueWorlds.add(id);
  }
  function preserveEarthlikeCatalog(ids){
    preservedEarthlikeCatalog.clear();
    for(const id of ids)preservedEarthlikeCatalog.add(id);
  }
  function preserveAmmoniaCatalog(ids){
    preservedAmmoniaCatalog.clear();
    for(const id of ids)preservedAmmoniaCatalog.add(id);
  }
  function preserveBodyCatalog(ids){
    preservedBodyCatalog.clear();
    for(const id of ids)preservedBodyCatalog.add(id);
  }
  function bodyFamily(type) {
    if (['Yellow dwarf','Red dwarf','Blue giant','Orange giant','Red giant','White star'].includes(type)) return 0;
    if (['Protostar','Red supergiant','Blue supergiant','Wolf–Rayet','Thorne–Żytkow object'].includes(type)) return 1;
    if (['Brown dwarf','Black dwarf','Rogue system'].includes(type)) return 2;
    return 3;
  }
  function bodyWeights(family, region) {
    return bodyFamilies[family].odds.map((weight,index) => weight * (bodyRegionWeights[region][bodyTypes[index]] ?? 1));
  }
  function drawBody(weights, roll) {
    let remaining = roll * weights.reduce((sum,weight) => sum + weight, 0);
    for (const [index,weight] of weights.entries()) {
      remaining -= weight;
      if (remaining < 0) return bodyTypes[index];
    }
    return bodyTypes[0];
  }
  const lifeTypes = {
    Microbial: { description: 'Microbial colonies and biofilms', reward: [0, 1, 1] },
    Complex: { description: 'Complex organisms with no threat response', reward: [0, 0, 2] },
    Territorial: { description: 'Aggressive organisms. A remote probe costs 1 optical glass', reward: [0, 0, 3] },
  };
  const signalTypes = {
    wreck: { name: 'Crashed ship', action: 'Recover scrap', reward: [6, 3, 0] },
    cache: { name: 'Buried cache', action: 'Open cache', reward: [4, 2, 0] },
    beacon: { name: 'Silent beacon', action: 'Decode beacon', reward: [0, 3, 1] },
    dust: { name: 'Anomalous dust', action: 'Research anomaly', reward: [0, 2, 2] },
    echo: { name: 'Gravitational echo', action: 'Research anomaly', reward: [0, 0, 3] },
    rescue: { name: 'Distress capsule', action: 'Locate survivors', reward: [4, 6, 1] },
    ruins: { name: 'Buried observatory', action: 'Decode the ruins', reward: [2, 7, 3] },
    fossil: { name: 'Stellar fossil', action: 'Analyze the fossil', reward: [0, 4, 5] },
    relay: { name: 'Derelict relay', action: 'Recover relay components', reward: [9, 5, 2] },
    wr_collector: { name: 'Wind-Siphon Wreck', action: 'Recover superheated core', reward: [10, 4, 5] },
    hh_probe: { name: 'Outflow Research Probe', action: 'Download jet telemetry', reward: [4, 14, 4] },
    plerion_relay: { name: 'Pulsar Ghost Relay', action: 'Stabilize phantom carrier', reward: [3, 5, 8] },
  };
  // Each of the three newer kinds of nebula holds a find of its own: always at the star that lights the cloud, and at
  // about half of the others inside it.
  const nebulaFinds = { 'Wolf–Rayet wind bubble':'wr_collector', 'Herbig–Haro jet nursery':'hh_probe', 'Pulsar wind plerion':'plerion_relay' };
  const humanSignalKinds = new Set(['wreck','cache','beacon','rescue','ruins','relay']);
  const preservedHumanSignals = new Set();
  function preserveHumanSignals(ids) {
    preservedHumanSignals.clear();
    for (const id of ids) preservedHumanSignals.add(id);
  }
  function humanActivity(seed, record) {
    const {galaxy,sector} = address(record.id);
    if (!isMorrow(galaxy,sector)) return true;
    const zone=regionName(worldPoint(record));
    const chance=zone==='Outer Void'?.002:zone==='Deep Dark'?.08:1;
    return random(seed+'/'+record.id+'/human-activity-v1') < chance;
  }
  function filterHumanSignals(seed, record, signals) {
    if (humanActivity(seed,record)) return signals;
    return signals.filter(signal=>!humanSignalKinds.has(signal.kind)||preservedHumanSignals.has(signal.id));
  }
  // A location is fixed for the life of a system. The flash only determines
  // when the pilot can first see it, never whether a reload creates salvage.
  function echoWreck(seed,system){
    if(!system.lightEcho||random(seed+'/'+system.id+'/echo-wreck-v1')>=.25||!humanActivity(seed,system))return null;
    return {...signalTypes.wreck,id:system.id+'/echo-wreck',kind:'wreck',viaEcho:true,
      name:'Echo wreck',site:'Light echo',
      detail:'The flash picked out a fractured hull. Match its drift and hold alongside to attach the salvage winch.'};
  }
  // Overlay additional salvage on the actual orbiting clusters. Every system
  // has an aggregate debris yield, even if it has no field to investigate.
  // Leave stored surveys untouched so existing sites keep their IDs and rolls.
  const fieldNames={wreck:'Drifting wreck',cache:'Salvage cache'};
  function systemSignals(seed,system) {
    const original=system.signals||[];
    const wreck=echoWreck(seed,system);
    let rows=wreck&&!original.some(s=>s.id===wreck.id)?[...original,wreck]:original;
    system.planets?.forEach((body,p)=>{
      if(!fieldBody(body.type))return;
      const existing=original.findIndex(signal=>signal.site===body.name);
      if(existing>=0){
        const signal=original[existing],name=fieldNames[signal.kind];
        if(name&&name!==signal.name){
          if(rows===original)rows=original.slice();
          rows[existing]={...signal,name};
        }
        return;
      }
      const key=seed+'/'+system.id+'/field-v1/'+p;
      if(random(key)>=(body.type==='Debris field'?.70:.24))return;
      // Beyond human traffic the scanner finds only natural remnants.
      const pick=random(key+'/kind'),human=humanActivity(seed,system);
      let kind=pick<.5?'dust':'fossil';
      if(human){
        if(pick<.22)kind='wreck';
        else if(pick<.38)kind=rows.some(s=>s.kind==='rescue')?'wreck':'rescue';
        else if(pick<.56)kind='relay';
        else if(pick<.70)kind='cache';
        else if(pick<.80)kind='beacon';
        else kind=pick<.9?'fossil':'dust';
      }
      if(rows===original)rows=original.slice();
      rows.push({id:system.id+'/field-'+p,kind,site:body.name,...signalTypes[kind],name:fieldNames[kind]||signalTypes[kind].name});
    });
    return rows;
  }
  const nebulaTypes = Object.freeze([
    { name: 'Emission', color: '#843253', haze: '#f786ab',
      detail: 'Ultraviolet light from blue giants, hot main-sequence stars, helium stars or Wolf–Rayet stars lights the gas. Rarely, a luminous blue variable illuminates its own ejecta.',
      effectsSummary: '+25% fuel scooping from ionized hydrogen · moderate scanner dust.',
      effects: Object.freeze({ fuelMult: 1.25, heatMult: 1.08, miningMult: 1.0, capRegenMult: 1.0, scanNoise: .90, anomalyOdds: .58, salvageBonus: Object.freeze([0, 0, 0]) }) },
    { name: 'Reflection', color: '#354f89', haze: '#8eb8ff',
      detail: 'Dust scatters light from a blue giant, a blue-white dwarf, a Be star or an embedded protostar.',
      effectsSummary: '38% less scanner interference · mild thermal cooling.',
      effects: Object.freeze({ fuelMult: 1.0, heatMult: .95, miningMult: 1.0, capRegenMult: 1.0, scanNoise: .62, anomalyOdds: .54, salvageBonus: Object.freeze([0, 0, 0]) }) },
    { name: 'Dark', color: '#242540', haze: '#696586',
      detail: 'Dense dust hides the background stars. Look inside for a protostar or a red dwarf.',
      effectsSummary: 'Heavy scan interference (+22%) · −15% scoop heat · +15% ring mining yield.',
      effects: Object.freeze({ fuelMult: 1.0, heatMult: .85, miningMult: 1.15, capRegenMult: 1.0, scanNoise: 1.22, anomalyOdds: .62, salvageBonus: Object.freeze([4, 2, 0]) }) },
    { name: 'Planetary', color: '#2e7169', haze: '#94ffe3',
      detail: 'A white dwarf or hot post-AGB core lights its expelled gas. A rare helium flash can inflate the core into a born-again giant.',
      effectsSummary: '+15% fuel scooping · +8% combat capacitor regen · low scan noise · trace exotics.',
      effects: Object.freeze({ fuelMult: 1.15, heatMult: 1.0, miningMult: 1.10, capRegenMult: 1.08, scanNoise: .72, anomalyOdds: .60, salvageBonus: Object.freeze([0, 2, 2]) }) },
    { name: 'Supernova remnant', color: '#814b33', haze: '#ffb379',
      detail: 'Follow the filaments back to a neutron star, pulsar, magnetar or, occasionally, a stellar black hole.',
      effectsSummary: 'Rich heavy-element salvage · +20% ring mining · +10% capacitor regen · high anomaly odds.',
      effects: Object.freeze({ fuelMult: 1.0, heatMult: 1.12, miningMult: 1.20, capRegenMult: 1.10, scanNoise: 1.05, anomalyOdds: .68, salvageBonus: Object.freeze([6, 3, 2]) }) },
    { name: 'Molecular cloud', color: '#53556e', haze: '#bca8e9',
      detail: 'Cold gas feeds a protostar, sometimes with jets or a small cluster of siblings.',
      effectsSummary: 'Coldest clouds (−18% scoop heat) · +25% ring mining yield · rich protostar crystals.',
      effects: Object.freeze({ fuelMult: 1.0, heatMult: .82, miningMult: 1.25, capRegenMult: 1.0, scanNoise: 1.0, anomalyOdds: .58, salvageBonus: Object.freeze([2, 6, 1]) }) },
    { name: 'Wolf–Rayet wind bubble', color: '#156f82', haze: '#4eeaff',
      detail: 'A luminous cyan shell carved by ferocious stellar winds from a dying Wolf–Rayet star.',
      effectsSummary: '2× fuel scoop speed with +32% scoop heat · +12% capacitor regen · high anomaly & exotic yields.',
      effects: Object.freeze({ fuelMult: 2.0, heatMult: 1.32, miningMult: 1.15, capRegenMult: 1.12, scanNoise: .95, anomalyOdds: .72, salvageBonus: Object.freeze([5, 2, 4]) }) },
    { name: 'Herbig–Haro jet nursery', color: '#7c471b', haze: '#ffb959',
      detail: 'Twin supersonic shock jets erupt from an infant protostar through dense amber dust.',
      effectsSummary: '+45% ring mining yield & crystal-rich salvage · guaranteed protostar jets · heavy dust (+25% scan noise).',
      effects: Object.freeze({ fuelMult: .90, heatMult: .92, miningMult: 1.45, capRegenMult: 1.0, scanNoise: 1.25, anomalyOdds: .62, salvageBonus: Object.freeze([4, 12, 3]), jetDrift: true }) },
    { name: 'Pulsar wind plerion', color: '#4d2f87', haze: '#c69cff',
      detail: 'A pulsar wind lights the surrounding gas. In rare cases a magnetar powers the wind.',
      effectsSummary: '+30% combat capacitor regen · highest anomaly & exotic odds · severe EM static (+40% scan noise, light missile drift).',
      effects: Object.freeze({ fuelMult: 1.10, heatMult: 1.15, miningMult: 1.0, capRegenMult: 1.30, scanNoise: 1.40, anomalyOdds: .80, salvageBonus: Object.freeze([0, 3, 6]), ecmShimmer: true }) },
  ].map(Object.freeze));
  // The first six are the original kinds. Clouds draw from them exactly as they always did.
  const firstNebulaTypes = 6;
  const nebulaEffectsByName = Object.freeze(Object.fromEntries(nebulaTypes.map(t => [t.name, t.effects])));
  const defaultNebulaEffects = Object.freeze({ fuelMult: 1, heatMult: 1, miningMult: 1, capRegenMult: 1, scanNoise: 1, anomalyOdds: .58, salvageBonus: Object.freeze([0, 0, 0]) });
  const nebulaEffects = cloudOrType => {
    if (!cloudOrType) return defaultNebulaEffects;
    const key = typeof cloudOrType === 'string' ? cloudOrType : (cloudOrType.type || cloudOrType.name);
    return nebulaEffectsByName[key] ?? defaultNebulaEffects;
  };
  const cloudNames = ['Cinder', 'Mothlight', 'Harrow', 'Knell', 'Sable', 'Glasswake', 'Vesper', 'Ashfall', 'Rime', 'Horizon', 'Vigil', 'Ember'];
  const cloudForms = ['Veil', 'Shroud', 'Drift', 'Wreath', 'Reach', 'Coil', 'Basin', 'Lace'];
  const cloudChance = .025;
  const ringOdds = { 'Gas giant': .82, 'Ice giant':.35, Rocky: .012, 'Ice world': .02, 'Ocean world': .003, Desert: .008, 'Sub-Neptune': .14, 'Carbon world': .02 };
  const diskOdds = { 'Yellow dwarf': .15, 'Red dwarf': .06, 'Blue giant': .08, 'Orange giant': .03, 'White dwarf': .04, 'White star': .17, 'Red giant': .03 };
  const weapons = [
    { name: 'Pulse Array', type: 'Energy', power: 10, cost: [0, 0, 0],
      strengths:'Steady precision fire with no ammo slots.', weaknesses:'Heat builds under sustained fire. Modest damage against armor.' },
    { name: 'Rail Emitter', type: 'Kinetic', power: 13, cost: [12, 5, 0],
      strengths:'High damage against armor and exposed hull.', weaknesses:'Needs a charge and an ammo slot. Shields blunt the shot.' },
    { name: 'Ion Lance', type: 'Disruption', power: 13, cost: [8, 9, 0],
      strengths:'Strips shields quickly with a spread of ion pulses.', weaknesses:'Spread makes it less precise. Weak against armor and hull.' },
    { name: 'Kestrel Missile Rack', type: 'Missile', power: 18, cost: [28, 16, 3], missiles: 3,
      strengths:'Guided burst damage against exposed hull. Adds three missiles per engagement.', weaknesses:'Needs target lock and ammo space. Shields and point defense blunt it.' },
    { name:'Mining Laser',type:'Energy',power:5,draw:2,mass:3,miningYield:2,cost:[16,9,1],
      strengths:'Recovers up to 95% of ore on softer deposits. Scan before cutting.',weaknesses:'Short-range cutting beam with low combat damage.' },
  ];
  const factions = ['Patrolled space', 'Pirate territory', 'Alien territory', 'Contested space'];
  const opponents = {
    Pirate: { hp: 33, damage: 8, weak: 'Disruption', resist: 'Energy', reward: [8, 4, 0] },
    Alien: { hp: 39, damage: 9, weak: 'Kinetic', resist: 'Disruption', reward: [6, 5, 2] },
  };
  const density = [1, .88, .73, .58];
  // Mass and radius in solar units, effective temperature in K. Fractions apply
  // within the parent class only. The original catalogue roll stays intact.
  const stellarFamilies = {
    'Orange dwarf':            {base:'Red dwarf',       mass:[.58,.88], radius:[.6,.9],     temperature:[3850,5100],   color:'#ff984d', fraction:.25},
    'Yellow-white dwarf':      {base:'Yellow dwarf',    mass:[1.05,1.55],radius:[1.1,1.7],  temperature:[6100,7400],   color:'#fff3ce', fraction:.18},
    'Blue-white dwarf':        {base:'Blue giant',      mass:[2.2,16],  radius:[1.8,7.2],   temperature:[10500,29900], color:'#b6daff', fraction:.31},
    'Blue main-sequence star': {base:'Blue giant',      mass:[16,65],   radius:[6.5,17],    temperature:[31000,50000], color:'#6ea5ff', fraction:.08},
    'White giant':             {base:'Blue giant',      mass:[2.2,5.5], radius:[3,12],      temperature:[7500,9900],   color:'#f1f7ff', fraction:.12},
    'White supergiant':        {base:'Blue supergiant', mass:[9,35],    radius:[45,190],    temperature:[7500,9900],   color:'#fff9ea', fraction:.15},
    'Be star':                 {base:'Blue giant',      mass:[3,16],    radius:[2.5,8],     temperature:[11000,29000], color:'#8ac4ff', fraction:.06},
    'Symbiotic binary':        {base:'Nova star',       mass:[.92,1.34],radius:[.0055,.009],temperature:[50000,150000],color:'#ffc596', fraction:.15},
  };
  const stellarVariables = {
    'Luminous blue variable': {base:'Blue supergiant',mass:[35,90], radius:[25,280],temperature:[12000,28000],color:'#85dcff',fraction:.04},
    'R Coronae Borealis':     {base:'Red giant',      mass:[.7,.95],radius:[40,110],temperature:[5300,7300], color:'#ffe09a',fraction:.02},
  };
  const stellarStages = Object.freeze({
    'Subgiant':         {base:'Yellow dwarf',     mass:[.8,1.3],    radius:[1.7,4.2], temperature:[4900,6300],  color:'#ffe0ad', fraction:.09},
    'Red clump':        {base:'Orange giant',     mass:[1.6,2.6],   radius:[8,14],    temperature:[4500,5100],  color:'#ffbf65', fraction:.30},
    'Asymptotic giant': {base:'Red giant',        mass:[1.6,2.6],   radius:[130,370], temperature:[2500,3500],  color:'#ff6933', fraction:.26},
    'Mira variable':    {base:'Red giant',        mass:[1.6,2.6],   radius:[240,470], temperature:[2200,3200],  color:'#ff493d', fraction:.08},
    'Post-AGB star':    {base:'White dwarf',      mass:[.52,.92],   radius:[10,45],   temperature:[7000,16000], color:'#daeaff', fraction:.008,
      planetary:{radius:[.15,2],temperature:[30000,100000]}},
    'Born-again giant': {base:'White dwarf',      mass:[.53,.92],   radius:[75,150],  temperature:[3500,5500],  color:'#ff8a59', fraction:0},
    'Blue straggler':   {base:'White star',       mass:[1.55,2.6],  radius:[1.4,2.6], temperature:[8000,12500], color:'#8bcaff', fraction:.11},
    'Helium star':      {base:'Wolf–Rayet',       mass:[3,20],      radius:[.55,3.8], temperature:[40000,85000],color:'#c8bbff', fraction:.10},
    'Cepheid variable': {base:'Blue giant',       mass:[4,11],      radius:[25,105],  temperature:[5000,6900],  color:'#ffda91', fraction:.07},
    'Hypergiant':       {base:'Blue supergiant',  mass:[40,82],     radius:[360,960], temperature:[6000,8000],  color:'#fff0af', fraction:.035},
    // Append to the existing intervals. Earlier stages keep their exact rolls.
    ...stellarFamilies,
    ...stellarVariables,
  });
  const stagesByBase = new Map();
  for(const [type,stage] of Object.entries(stellarStages)){
    if(!stage.fraction)continue;
    if(!stagesByBase.has(stage.base))stagesByBase.set(stage.base,[]);
    stagesByBase.get(stage.base).push(type);
  }
  const preservedStellarSystems=new Set();
  function preserveStellarStages(ids){
    preservedStellarSystems.clear();
    for(const id of ids)preservedStellarSystems.add(id);
  }
  const preservedStellarFamilies=new Set();
  function preserveStellarFamilies(ids){
    preservedStellarFamilies.clear();
    for(const id of ids)preservedStellarFamilies.add(id);
  }
  const preservedStellarVariables=new Set();
  function preserveStellarVariables(ids){
    preservedStellarVariables.clear();
    for(const id of ids)preservedStellarVariables.add(id);
  }
  const preservedStellarEnvironments=new Set();
  function preserveStellarEnvironments(ids){
    preservedStellarEnvironments.clear();
    for(const id of ids)preservedStellarEnvironments.add(id);
  }
  const preservedStellarBinaries=new Set();
  function preserveStellarBinaries(ids){
    preservedStellarBinaries.clear();
    for(const id of ids)preservedStellarBinaries.add(id);
  }
  // The new snapshot contains only IDs added since the variable-star migration.
  const originalEnvironment=id=>preservedStellarVariables.has(id)||preservedStellarEnvironments.has(id);
  // An unrelated field star can share a cloud's sky. Embedded protostars
  // require star-forming gas, unlike a remnant or a stellar wind cavity.
  const starFormingClouds=new Set(['Dark','Molecular cloud','Herbig–Haro jet nursery','Emission','Reflection']);
  function stageProfile(type,nebulaHost){
    const stage=stellarStages[type];
    return nebulaHost==='Planetary'&&stage?.planetary?stage.planetary:stage;
  }
  const classes = {
    'Yellow dwarf': '#ffc288', 'Red dwarf': '#ff7969', 'Blue giant': '#a6ceff',
    'White dwarf': '#dce8ff', 'Orange giant': '#ffa266', 'Wolf–Rayet': '#aaa0ff',
    'Neutron star': '#94edff', Magnetar: '#f1a1ff', 'Black hole': '#ff884f',
    'Supermassive black hole': '#ffc36c', Quasar: '#c5a6ff',
    'Brown dwarf': '#bb795f', 'Red supergiant': '#ff9070', 'Blue supergiant': '#8ed6ff',
    'Protostar': '#ffc0ab', 'Pulsar': '#b3f8ff',
    'Accreting black hole': '#ff9bce', 'Thorne–Żytkow object': '#f6a66f',
    'Binary black hole': '#bfa5ff', 'Rogue system': '#9da7bb',
    // Keep the order above: the oldest charts draw their types from it.
    'Red giant': '#ff6a45', 'White star': '#eef3ff', 'Nova star': '#ffb7a0',
    ...Object.fromEntries(Object.entries(stellarStages).map(([type,stage])=>[type,stage.color])),
  };
  const anchors = [
    [0, 0, 'Haven', 'Yellow dwarf'], [-5, -11, 'Eos', 'Red dwarf'], [10, -7, 'Meridian', 'White dwarf'],
    [4, 13, 'Kestrel', 'Orange giant'], [-12, 6, 'Vela', 'Blue giant'], [-19, -13, 'Nacre', 'Red dwarf'],
    [19, 3, 'Cygnus', 'Wolf–Rayet'], [17, -18, 'Sable', 'Neutron star'],
    [-20, 18, 'Threnody', 'Magnetar'], [24, 16, 'Obsidian', 'Black hole'],
    [6, -23, 'Lumen', 'Blue giant'], [-8, 23, 'Cinder', 'White dwarf'],
    [3, 4, 'Crown', 'Supermassive black hole'], [20, -14, 'Beacon', 'Quasar'],
  ];
  const regular = Object.keys(classes).slice(0, 5);
  const rare = Object.keys(classes).slice(5, 9);
  function random(key) {
    let hash = 2166136261;
    for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x7feb352d);
    hash ^= hash >>> 15;
    return (hash >>> 0) / 4294967296;
  }
  const systemRoll = (seed, galaxy, sector, index) => tag => random([seed, galaxy, sector, index, tag].join('/'));
  function cloudShape(roll) {
    return { rotation: roll('rotation') * Math.PI * 2, aspect: .52 + roll('aspect') * .48,
      lobes: 2 + Math.floor(roll('lobes') * 5), phase: roll('phase') * Math.PI * 2,
      roughness: .08 + roll('roughness') * .18 };
  }
  function nebulaEdge(cloud, angle) {
    return cloud.radius * (1 + cloud.roughness * Math.sin(angle * cloud.lobes + cloud.phase) +
      .06 * Math.cos(angle * (cloud.lobes + 3) - cloud.phase));
  }
  function nebulaPatch(seed, galaxy, sector, cell = 0) {
    if (!cell) {
      if (galaxy !== 0 || sector !== 0) return null;
      const anchor = catalog(seed, galaxy, sector)[8];
      const roll = tag => random([seed, 'threnody-shape', tag].join('/'));
      return { ...nebulaTypes[0], type: nebulaTypes[0].name, name: 'Threnody Nebula',
        ...cloudShape(roll), ...worldPoint(anchor), radius: 15 };
    }
    const roll = tag => random([seed, 'nebula-v2', galaxy, sector, cell, tag].join('/'));
    if (roll('presence') >= cloudChance) return null;
    let type = nebulaTypes[Math.floor(roll('type') * firstNebulaTypes)];
    // A third of the clouds that nobody has come near are one of the newer kinds, so all nine are equally common there.
    if (roll('newer-v1') < 1 / 3 && !preservedNebulaTiles.has([galaxy, sector, cell].join(':')))
      type = nebulaTypes[firstNebulaTypes + Math.floor(roll('newer-kind-v1') * (nebulaTypes.length - firstNebulaTypes))];
    const name = cloudNames[Math.floor(roll('name') * cloudNames.length)];
    const form = cloudForms[Math.floor(roll('form') * cloudForms.length)];
    const designation = (((galaxy * sectors.length + sector) * frontierSide * frontierHeight) + cell)
      .toString(36).toUpperCase();
    const center = worldPoint({ id: [galaxy, sector, cell, 0].join(':'), x: 0, y: 0 });
    return { ...type, type: type.name, name: name + ' ' + form + ' ' + designation, ...cloudShape(roll),
      x: center.x, y: center.y, radius: 11 + roll('radius') * 13 };
  }
  function insideNebula(cloud, point) {
    const dx = point.x - cloud.x, dy = point.y - cloud.y;
    const cos = Math.cos(cloud.rotation), sin = Math.sin(cloud.rotation);
    const x = dx * cos + dy * sin, y = (-dx * sin + dy * cos) / cloud.aspect;
    return Math.hypot(x, y) <= nebulaEdge(cloud, Math.atan2(y, x));
  }
  function localNebula(seed, galaxy, sector, record) {
    if (!record) return null;
    const { cell } = address(record.id);
    const point = worldPoint(record);
    const wrap = isMorrow(galaxy, sector);
    const column = cell % frontierSide, row = Math.floor(cell / frontierSide);
    const own = nebulaPatch(seed, galaxy, sector, cell);
    // Keep the Threnody landmark discoverable at the original surveyed systems.
    if (own && (insideNebula(own, point) || !cell && Math.hypot(point.x - own.x, point.y - own.y) <= 15)) return own;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = column + dx, y = row + dy;
      if (!wrap && (x < 0 || y < 0 || x >= frontierSide || y >= frontierHeight)) continue;
      const neighbor = ((y + frontierHeight) % frontierHeight) * frontierSide + (x + frontierSide) % frontierSide;
      const cloud = nebulaPatch(seed, galaxy, sector, neighbor);
      if (cloud && insideNebula(cloud, point)) return cloud;
    }
    return null;
  }
  // Existing signal IDs and scan progress depend on the original anomaly distribution.
  function anomalyRichSystem(seed, galaxy, sector, record) {
    const { cell } = address(record.id);
    if (cell) return random([seed, 'cloud', galaxy, sector, cell].join('/')) < .22;
    if (sector === 1 || (galaxy === 2 && sector === 2)) return true;
    if (galaxy !== 0 || sector !== 0) return false;
    const anchor = catalog(seed, galaxy, sector)[8];
    return distance(record, anchor) <= 15;
  }
  function stellarDisk(seed, record) {
    // The Be star already carries its own equatorial gas disk.
    if(record.type==='Be star')return null;
    const {galaxy,sector,cell,index}=address(record.id);
    const chance=cell?random(seed+'/'+record.id+'/disk'):systemRoll(seed,galaxy,sector,index)('circumstellarDisk');
    return chance < (diskOdds[stellarStages[record.type]?.base??record.type] || 0) ? 'debris' : null;
  }
  const frontierSide=6000, frontierHeight=5000;
  const address=id=>{
    const data=id.split(':').map(Number);
    return {galaxy:data[0],sector:data[1],cell:data.length===4?data[2]:0,index:data.at(-1)};
  };
  const rolledStarTypes = ['Yellow dwarf','Red dwarf','Orange giant','Blue giant','Brown dwarf','White dwarf',
    'Protostar','Red supergiant','Blue supergiant','Wolf–Rayet','Black dwarf','Neutron star','Pulsar','Black hole','Magnetar'];
  const rolledStarOdds = [
    [30,26,14,10,8,6,3,1.5,1,.25,.10,.08,.05,.02,0],
    [23,21,11,8,14,12,4,3,2,1.2,.8,.5,.3,.15,.05],
    [14,16,8,6,18,16,5,3.5,2.5,2.5,4,2.5,2,2.5,1.5],
    [11,10,6,6,15,16,5,3,3,5.5,8,4.5,2,4.5,2.5],
  ];
  // Keep the original roll boundaries so existing coordinates retain their systems.
  const retiredStarIndex = rolledStarTypes.indexOf('Black dwarf');
  const whiteDwarfIndex = rolledStarTypes.indexOf('White dwarf');
  const regionalStarTypes = rolledStarTypes.filter((_,index)=>index!==retiredStarIndex);
  const regionalStarOdds = rolledStarOdds.map(weights=>weights
    .map((weight,index)=>index===whiteDwarfIndex?weight+weights[retiredStarIndex]:weight)
    .filter((_,index)=>index!==retiredStarIndex));
  const specialCharts = {
    15000510: ['Supermassive black hole','Crown of Silence'],
    15001020: ['Quasar','Far Lantern'],
    15001530: ['Accreting black hole','The Furnace'],
    15002040: ['Thorne–Żytkow object','The Double Heart'],
    15002550: ['Binary black hole','The Last Duet'],
    9002300: ['Rogue system','Lightless Anchorage']
  };
  // Preserve the catalogue of tiles already explored in the shared Morrow save.
  const legacyMorrowTiles = new Set([5999,6000,11999,23998]);
  const primaryMasses = { 'Yellow dwarf':1, 'Red dwarf':.25, 'Blue giant':13, 'White dwarf':.65, 'Orange giant':2,
    'Wolf–Rayet':21,'Neutron star':1.5,Magnetar:1.65,'Black hole':9,'Brown dwarf':.05,
    'Red supergiant':17,'Blue supergiant':65,'Black dwarf':.6,Protostar:1.8,Pulsar:1.6,
    'Supermassive black hole':4e6,Quasar:9e7,'Accreting black hole':14,
    'Thorne–Żytkow object':19,'Binary black hole':47,'Rogue system':.004,
    'Red giant':1.8,'White star':2.1,'Nova star':1.15 };
  function regionalPrimary(seed, record, randomValue) {
    const point = worldPoint(record);
    const zone = regionName(point);
    const region = Math.max(0, galaxyZones.findIndex(entry => entry.name === zone));
    const cloud = localNebula(seed, 0, 0, record);
    const weights = rolledStarOdds[region].map((weight,index) => index === 6 && !cloud ? 0 : weight);
    let cursor = randomValue * weights.reduce((sum,weight) => sum + weight, 0);
    for (const [index, weight] of weights.entries()) {
      cursor -= weight;
      if (cursor < 0) {
        const type=rolledStarTypes[index];
        if(type==='Protostar'&&!starFormingClouds.has(cloud?.type)&&!originalEnvironment(record.id))return 'Red dwarf';
        return type;
      }
    }
    return rolledStarTypes[0];
  }
  const protoplanetaryShowcaseId='0:0:286:6';
  const protoplanets=[['Rocky',18],['Gas giant',72],['Gas giant',230],['Ice giant',510],['Ice world',930]];
  const anomalyShowcaseId='0:0:284:10';
  const moonShowcaseId='0:0:283:4';
  const bodyShowcases={...Object.fromEntries([
    ['Cinder Crucible','Volcanic / Magma'],['Caustic Garden','Toxic / Greenhouse'],
    ['Dune Meridian','Desert'],['Bedrock Array','Rocky'],
    ['Banded Court','Gas giant'],['Silent Impacts','Barren / Airless'],
    ['Glacial Choir','Ice world'],['Proto Arc','Asteroid / Proto-belt'],
    ['Pelagic Quartet','Ocean world'],['Wreck Drift','Debris field'],
    ['Fold Archive','Anomalous / Ruin'],['Azure Giants','Ice giant'],
    ['Ferric Range','Iron world'],['Viridian Basin','Ammonia ocean world'],
    ['Ochre Continents','Ammonia terrestrial world'],['Temperate Quartet','Earthlike world'],
  ].map(([name,type],index)=>['0:0:'+(index<11?285:286)+':'+(index%11+1),{name,type}])),
    '0:0:283:1':{name:'Misted Quartet',type:'Sub-Neptune'},'0:0:283:2':{name:'Watchful Eyes',type:'Eyeball world'},
    '0:0:283:3':{name:'Graphite Shore',type:'Carbon world'},[moonShowcaseId]:{name:'Moonwright',type:'Gas giant'},
  };
  const compactTestSystems = {
    ...Object.fromEntries(Object.entries(bodyShowcases).map(([id,{name}])=>[id,[name,'Yellow dwarf',1.04]])),
    [protoplanetaryShowcaseId]: ['The Cradle', 'Protostar', 1.65],
    [anomalyShowcaseId]: ['Broken Geometry','Yellow dwarf',1.04],
    '0:0:209979:4': ['Ashmouth','Black hole',18.4],
    '0:0:209978:9': ['The Iron Bell','Magnetar',1.9],
    '0:0:209979:5': ['The Hollow Crown','Supermassive black hole',4200000],
    '0:0:215978:10': ['Last Ember','Neutron star',1.45],
    '0:0:283:5': ['Old Cinderlight','Red giant',1.7],
    '0:0:283:11': ['Sootveil','Red giant',1.9],
    '0:0:283:7': ['Whitefire','White star',2.06],
    '0:0:283:8': ['Stolen Fire','Nova star',1.18],
  };
  const supergiantShowcaseId = '0:0:29982002:8';
  const pulsarAnchorageId = '0:0:29316004:0';
  const smallBlackHoleId = '0:0:29988002:5';
  const galacticCoreId = '0:0:520:0';
  const accretingAnchorageId = '0:0:1785058:0';
  const closeBinaryId = '0:0:29988002:6';
  const cinderAndPearlId = '0:0:29988002:7';
  const ordinalNames = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII',
    'XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];
  // Saved sites, missions and procedural textures use the original slot name.
  // Assign chart designations separately, in orbit order, without re-keying them.
  function orbitalName(system, name, prefix=system.name) {
    if(!name||!system.planets)return name;
    let planets=0, fields=0, belts=0;
    for(const body of system.planets){
      let code;
      if(body.type==='Debris field')code='DF-'+(++fields);
      else if(body.type==='Asteroid / Proto-belt')code='AB-'+(++belts);
      else {planets++;code=ordinalNames[planets-1]??planets;}
      if(name===body.name)return prefix+' '+code;
      if(body.moons?.some(moon=>moon.name===name))return prefix+' '+code+name.slice(body.name.length);
    }
    return name;
  }
  function orbitalNameAt(state,id,name){
    const record=recordAt(state.seed,id);
    return record?orbitalName(generateSystem(state.seed,record),name):name;
  }
  function supermassiveCompanions(seed, id) {
    const roll = salt => random(seed+'/'+id+'/supermassive-companion/'+salt);
    const starMass = Number((.65+roll('stellar-mass')*8).toFixed(2));
    const companions = [{type:starMass>2.5?'Blue giant':'Yellow dwarf',mass:starMass}];
    if (id==='0:0:209979:5' || roll('compact')<.32) {
      companions.push({type:'Black hole',mass:Number((9+roll('compact-mass')*48).toFixed(2))});
    } else if (roll('binary')<.52) {
      companions.push({type:'Red dwarf',mass:Number((.20+roll('secondary-mass')*.37).toFixed(2))});
    }
    return companions;
  }
  // Some outer brown-dwarf slots are starless. Their locations are independent
  // of the planet roll, so the same parallax sweep still finds the same target.
  const rogueOdds = { 'Core & Inner Reach':.005, Fringes:.02, 'Deep Dark':.05, 'Outer Void':.08 };
  const rogueBodies={frozen:'Ice world',wandering_giant:'Gas giant',geothermal:'Volcanic / Magma'};
  function rogueRoll(seed,record) {
    if(record.depot||preservedRogueCatalog.has(record.id)||preservedSystems.has(record.id))return false;
    const {galaxy,sector,cell}=address(record.id);
    if(!isMorrow(galaxy,sector)||legacyMorrowTiles.has(cell))return false;
    const odds=rogueOdds[regionName(worldPoint(record))]??0;
    return odds>0&&random(seed+'/'+record.id+'/rogue-system-v1')<odds;
  }
  function classifyRogue(seed,record) {
    if(record.type!=='Brown dwarf'||!rogueRoll(seed,record))return record;
    // Lightless Anchorage uses the named-system path and always keeps its original trio.
    if(!preservedRogueWorlds.has(record.id)){
      const roll=random(seed+'/'+record.id+'/rogue-world-v1');
      const rogueKind=roll<.65?'frozen':roll<.95?'wandering_giant':'geothermal';
      const {massEarth}=planetDimensions(seed,record.id,0,rogueBodies[rogueKind]);
      const mass=massEarth/332946;
      return {...record,type:'Rogue system',rogueKind,primaryMass:mass,mass,companions:[]};
    }
    const mass=Number((primaryMasses['Rogue system']*(.8+random(seed+'/'+record.id+'/rogue-mass-v1')*.5)).toFixed(4));
    return {...record,type:'Rogue system',primaryMass:mass,mass,companions:[]};
  }
  // The newer kinds of star are carved out of older rolls, so every other star keeps its type.
  function classifyVariety(seed,record) {
    if(record.depot||preservedVarietyCatalog.has(record.id)||preservedSystems.has(record.id))return record;
    const {galaxy,sector,cell}=address(record.id);
    if(!isMorrow(galaxy,sector)||legacyMorrowTiles.has(cell))return record;
    const roll=tag=>random(seed+'/'+record.id+'/star-variety-v1/'+tag);
    const chance=roll('kind');
    if(record.type==='Orange giant'&&chance<.30)return {...record,type:'Red giant'};
    if(record.type==='Yellow dwarf'&&chance<.10){
      const primaryMass=Number((1.55+roll('mass')*1.05).toFixed(2));
      return {...record,type:'White star',primaryMass,
        mass:Number((primaryMass+record.companions.reduce((sum,body)=>sum+body.mass,0)).toFixed(2))};
    }
    // A white dwarf close enough to strip its neighbour. The donor belongs to the primary object.
    if(record.type==='White dwarf'&&!record.coolRemnant&&!record.companions.length&&chance<.07){
      const primaryMass=Number((.92+roll('mass')*.42).toFixed(2)),donorMass=Number((.18+roll('donor')*.44).toFixed(2));
      return {...record,type:'Nova star',primaryMass,donorMass,mass:Number((primaryMass+donorMass).toFixed(2))};
    }
    return record;
  }
  function classifyBinary(seed,record) {
    if(preservedSystems.has(record.id)||record.depot)return record;
    const roll=random(seed+'/'+record.id+'/binary-kind-v1');
    const {type,companions,id,primaryMass}=record;
    // Catalogue tuning rates, conditional on the eligible parent population.
    if(type==='Black hole'&&!companions.length&&roll<.0005){
      const secondaryMass=Number((primaryMass*.72).toFixed(2));
      return {...record,type:'Binary black hole',systemKind:'binary_black_hole',
        secondaryMass,mass:Number((primaryMass+secondaryMass).toFixed(2))};
    }
    if(['Neutron star','Pulsar'].includes(type)&&!companions.length&&roll<.005){
      const companionType=roll<.0008?'Black hole':roll<.0015?'White dwarf':
        random(seed+'/'+id+'/binary-pulsar')<.45?'Pulsar':'Neutron star';
      const companionMass={ 'Black hole':8.3,'White dwarf':.7,'Neutron star':1.39,Pulsar:1.55 }[companionType];
      const systemKind={ 'Black hole':'neutron_black_hole','White dwarf':'neutron_white_dwarf',
        'Neutron star':'double_neutron_star',Pulsar:'double_neutron_star' }[companionType];
      return {...record,systemKind,companions:[{type:companionType,mass:companionMass}],
        mass:Number((primaryMass+companionMass).toFixed(2))};
    }
    if(companions.length!==1||!['Yellow dwarf','Red dwarf'].includes(type)||roll>=.006)return record;
    const [companion]=companions;
    const radii=stellarDiameterKm(type,primaryMass,id)+stellarDiameterKm(companion.type,companion.mass,id+'/companion/0');
    return {...record,systemKind:'close_binary',binarySeparationAu:Number((radii*.46/149597870.7).toPrecision(3))};
  }
  // Secondary rolls come after the primary, remnant, contact and variable
  // passes. These are conditional game weights for a single free companion.
  const binaryKinds=Object.freeze({
    wide_binary:'Wide binary',circumbinary:'Circumbinary system',hierarchical_triple:'Hierarchical triple',
    wr_o_binary:'Wolf–Rayet + O star',be_neutron_binary:'Be + neutron star',
    double_white_dwarf:'Double white dwarf',blue_black_hole:'Blue supergiant + black hole',
    red_neutron_binary:'Red giant + neutron star',
  });
  const specialPairs={
    'Wolf–Rayet':{kind:'wr_o_binary',chance:.32,type:'Blue main-sequence star',mass:[16,48],au:[.4,9],ecc:.55},
    'Be star':{kind:'be_neutron_binary',chance:.25,type:'Neutron star',mass:[1.2,2.1],au:[.3,2],minEcc:.34,ecc:.55},
    'White dwarf':{kind:'double_white_dwarf',chance:.10,type:'White dwarf',mass:[.35,1.08],au:[.0015,.08],ecc:.025},
    'Blue supergiant':{kind:'blue_black_hole',chance:.10,type:'Accreting black hole',mass:[5,23],au:[.4,1.4],ecc:.08},
    'Red giant':{kind:'red_neutron_binary',chance:.06,type:'Neutron star',mass:[1.2,2.1],au:[2,7],ecc:.25},
  };
  function classifyStellarBinary(seed,record){
    const {id,companions,type}=record;
    if(!companions.length||record.systemKind||record.depot||record.coolRemnant||record.lightEcho||
       ['Protostar','Neutron star','Pulsar','Magnetar','Thorne–Żytkow object','Black hole',
         'Accreting black hole','Supermassive black hole','Quasar'].includes(type)||stellarDisk(seed,record)||
       originalEnvironment(id)||preservedStellarBinaries.has(id)||preservedStellarSystems.has(id)||
       preservedStellarFamilies.has(id)||preservedSystems.has(id)||preservedVarietyCatalog.has(id)||
       preservedNebulaCatalog.has(id))return record;
    if(companions.length===2)return buildStellarBinary(seed,record,'hierarchical_triple');
    const special=specialPairs[type];
    const kind=special&&random(seed+'/'+id+'/special-pair-v1')<special.chance?special.kind:
      random(seed+'/'+id+'/shared-orbit-v1')<.28?'circumbinary':'wide_binary';
    return buildStellarBinary(seed,record,kind);
  }
  const significant=value=>Number(value.toPrecision(5));
  const periodDays=(au,mass)=>significant(365.25*Math.sqrt(au**3/mass));
  function ordinaryCompanion(primary,limit,roll){
    // Mature remnants get a surviving low-mass partner. A substellar
    // primary never gets a heavier stellar B.
    const max=Math.min(limit,['White dwarf','R Coronae Borealis','Post-AGB star','Born-again giant'].includes(primary) ? .88 : 15.99);
    const mass=Number(Math.max(.013,max*(.32+.66*roll)).toFixed(3));
    const type=mass<.075?'Brown dwarf':mass<.58?'Red dwarf':
      mass<.88?'Orange dwarf':mass<1.05?'Yellow dwarf':mass<1.55?'Yellow-white dwarf':
      mass<2.2?'White star':'Blue-white dwarf';
    return {type,mass};
  }
  function buildStellarBinary(seed,record,systemKind){
    const {id,type,primaryMass}=record;
    const roll=key=>random(seed+'/'+id+'/architecture-v1/'+key);
    const sample=([min,max],key)=>min+(max-min)*roll(key);
    const triple=systemKind==='hierarchical_triple',wide=systemKind==='wide_binary';
    const pair=specialPairs[type],special=pair?.kind===systemKind?pair:null;
    const secondary=special?{type:special.type,mass:Number(sample(special.mass,'mass').toFixed(2))}:
      ordinaryCompanion(type,primaryMass,roll('mass'));
    const companions=[secondary];
    if(triple)companions.push(ordinaryCompanion(type,secondary.mass,roll('outer-mass')));
    const innerMass=primaryMass+secondary.mass;
    const mass=Number((innerMass+(companions[1]?.mass??0)).toFixed(3));
    const binaryEccentricity=Number(sample([special?.minEcc??0,special?.ecc??(wide ? .55 : .23)],'eccentricity').toFixed(3));
    // Keep even the largest expanded giants clear at closest approach.
    const radii=(stellarDiameterKm(type,primaryMass,id)+
      stellarDiameterKm(secondary.type,secondary.mass,id+'/companion/0'))/(2*149597870.7);
    const binarySeparationAu=significant(Math.max(radii*(wide?160:2.7)/(1-binaryEccentricity),
      sample(special?.au??(wide?[85,580]:[.06,.62]),'separation')));
    const result={...record,systemKind,companions,mass,binaryEccentricity,binarySeparationAu,
      binaryPeriodDays:periodDays(binarySeparationAu,innerMass)};
    if(triple){
      const outerEccentricity=Number((roll('outer-eccentricity')*.4).toFixed(3));
      const outerSeparationAu=significant(Math.max(100,200*binarySeparationAu)*sample([1,3],'outer-separation'));
      Object.assign(result,{outerEccentricity,outerSeparationAu,outerPeriodDays:periodDays(outerSeparationAu,mass)});
    }
    return result;
  }
  function binaryPlanetOrbits(seed,host,bodies){
    if(!Object.hasOwn(binaryKinds,host.systemKind))return bodies;
    const {id,primaryMass,binarySeparationAu:a,binaryEccentricity:e,companions:[secondary]}=host;
    const wide=host.systemKind==='wide_binary';
    // Keep both wells populated when possible. A negative index means
    // the inner barycentre, never the outer member of a triple.
    const hosts=bodies.map((_,i)=>wide?(i<2?i:Number(random(seed+'/'+id+'/planet-host-v1/'+i)<.34)):-1);
    const orbitCounts=new Map(),placed=new Map();
    for(const i of hosts)orbitCounts.set(i,(orbitCounts.get(i)??0)+1);
    return bodies.map((body,i)=>{
      const hostIndex=hosts[i],slot=placed.get(hostIndex)??0;
      placed.set(hostIndex,slot+1);
      const star=hostIndex===1?secondary:host;
      const mass=wide?(hostIndex===1?secondary.mass:primaryMass):primaryMass+secondary.mass;
      // A conservative stability band. Wide orbits stay inside a fraction
      // of periastron. Shared orbits start beyond four times apastron.
      const inner=wide?Math.max(.06,star.diameterKm*1.5/149597870.7):Math.max(.08,4*a*(1+e));
      const outer=wide ? .12*a*(1-e) : host.outerSeparationAu ? .12*host.outerSeparationAu*(1-host.outerEccentricity) : inner*50;
      const spacing=Math.min(1.75,(outer/inner)**(1/Math.max(1,orbitCounts.get(hostIndex)-1)));
      const orbitAu=significant(inner*spacing**slot);
      return {...body,hostIndex,orbitAu,orbitPeriodDays:periodDays(orbitAu,mass)};
    });
  }
  function binaryExample(kind,id='binary-preview'){
    if(!Object.hasOwn(binaryKinds,kind))throw new RangeError('Unknown binary kind');
    const type=Object.keys(specialPairs).find(key=>specialPairs[key].kind===kind)??'Yellow dwarf';
    const record={id,name:binaryKinds[kind],type,primaryMass:primaryMasses[type]??9,x:0,y:0,depot:false};
    const seed='binary-preview';
    const star=withStellarDiameters(buildStellarBinary(seed,record,kind));
    const bodies=['Rocky','Ice world','Gas giant'].map((type,i)=>({
      type,name:record.name+' '+ordinalNames[i],phase:i*2.4,rings:null,moons:[],diameterKm:[9970,7100,89700][i],
    }));
    return {...star,planets:binaryPlanetOrbits(seed,star,bodies),disk:null};
  }
  const donorMasses={
    'Red dwarf':[.10,.57],'Orange dwarf':stellarFamilies['Orange dwarf'].mass,
    Subgiant:stellarStages.Subgiant.mass,'Red giant':[1.5,2.6],'Brown dwarf':[.03,.074],
  };
  const symbioticMasses={
    'Red giant':donorMasses['Red giant'],'Asymptotic giant':stellarStages['Asymptotic giant'].mass,
    'Mira variable':stellarStages['Mira variable'].mass,'Red clump':stellarStages['Red clump'].mass,
    'Orange giant':[1.6,2.6],
  };
  const symbioticDonorTypes=Object.freeze(Object.keys(symbioticMasses));
  // The donor is part of the central pair. It never takes up a separate orbit
  // or fuel target. Older novae have only a mass, and Stolen Fire has neither.
  function novaDonor(star){
    if(star?.type!=='Nova star'&&star?.type!=='Symbiotic binary')return null;
    const key=star.id??star.name??star.type,id=key+'/donor';
    const roll=random(key+'/nova-donor-v1/type');
    let type=star.donorType;
    const symbiotic=star.type==='Symbiotic binary';
    if(symbiotic)type=symbioticDonorTypes.includes(type)?type:'Red giant';
    else if(!Object.hasOwn(donorMasses,type)){
      if(star.donorMass!=null)type=star.donorMass<.08?'Brown dwarf':star.donorMass<.58?'Red dwarf':
        star.donorMass<.9?'Orange dwarf':star.donorMass<1.5?'Subgiant':'Red giant';
      else type=roll<.55?'Red dwarf':roll<.75?'Orange dwarf':roll<.87?'Subgiant':roll<.97?'Red giant':'Brown dwarf';
    }
    const [min,max]=(symbiotic?symbioticMasses:donorMasses)[type];
    const mass=star.donorMass??Number((min+(max-min)*random(key+'/nova-donor-v1/mass')).toFixed(type==='Brown dwarf'?3:2));
    return {id,type,mass,diameterKm:stellarDiameterKm(type,mass,id)};
  }
  function withNovaDonor(record,type=record.type){
    const donor=novaDonor({id:record.id,type});
    return {...record,type,donorType:donor.type,donorMass:donor.mass,
      mass:Number((record.primaryMass+donor.mass).toFixed(3))};
  }
  const detailRoll=(seed,id,tag)=>random([seed,'frontier-detail-v1',id,tag].join('/'));
  const eclipsePeriod=star=>16+Math.round(random((star.id??star.name)+'/eclipse-period-v1')*16);
  const eclipsePrimaries=new Set(['Red dwarf','Orange dwarf','Yellow dwarf','Yellow-white dwarf','White star']);
  function classifyVariableSystem(seed,record){
    const {id,type,companions}=record;
    const roll=tag=>random(seed+'/'+id+'/'+tag);
    if(type==='Luminous blue variable'||type==='Hypergiant'){
      const chance=type==='Hypergiant'?.15:.33;
      return roll('light-echo-v1')<chance?{...record,lightEcho:true}:record;
    }
    // A nursery belongs to the cloud's own host. Keep existing jet disks intact.
    if(type==='Protostar'&&record.nebulaHost==='Molecular cloud'&&
       detailRoll(seed,id,'jet-protostar')>=.21&&roll('nursery-v1')<.4){
      const companions=Array.from({length:roll('nursery-size')<.5?2:3},(_,i)=>({
        type:'Protostar',mass:Number((.1+(record.primaryMass-.1)*roll('nursery-mass/'+i)).toFixed(2)),
      }));
      const mass=Number(companions.reduce((sum,c)=>sum+c.mass,record.primaryMass).toFixed(2));
      return {...record,systemKind:'stellar_nursery',companions,mass};
    }
    if(companions.length===1&&eclipsePrimaries.has(type)&&roll('eclipsing-binary-v1')<.04&&!stellarDisk(seed,record)){
      // Eight display seconds per orbital day. Kepler's law in years, AU and solar masses.
      const years=eclipsePeriod(record)/(8*365.25);
      const binarySeparationAu=Number(Math.cbrt(record.mass*years**2).toPrecision(4));
      return {...record,systemKind:'eclipsing_binary',binarySeparationAu};
    }
    return record;
  }
  // An independent roll keeps previously charted systems, close binaries and
  // neighbouring stars intact. Only certain stages can light their own nebula.
  function classifyStage(seed,record){
    const {id}=record;
    if(record.depot||record.systemKind||record.coolRemnant||preservedStellarSystems.has(id)||
       preservedSystems.has(id)||preservedVarietyCatalog.has(id)||preservedNebulaCatalog.has(id))return record;
    const preserved=preservedStellarFamilies.has(id);
    const variables=!preserved&&!preservedStellarVariables.has(id);
    const star=applyStellarStage(seed,record,preserved,variables);
    return variables?classifyVariableSystem(seed,star):star;
  }
  function applyStellarStage(seed,record,preserved,variables){
    const {id,nebulaHost,type}=record;
    const candidates=stagesByBase.get(type);
    // Low-mass K companions used to be grouped with the yellow dwarfs.
    if(!preserved&&record.companions.some(body=>body.type==='Yellow dwarf')){
      record={...record,companions:record.companions.map(body=>
        body.type==='Yellow dwarf'&&body.mass>=.58&&body.mass<=.88?{...body,type:'Orange dwarf'}:body)};
    }
    if(!candidates)return record;
    let roll=random(seed+'/'+id+'/stellar-stage-v1');
    let selected;
    if(nebulaHost){
      // The hot post-AGB nucleus lights the outgoing shell. A rare late
      // helium flash can inflate it again inside the old planetary nebula.
      if(nebulaHost==='Planetary')selected=roll<.02?'Born-again giant':roll<.24?'Post-AGB star':null;
      // 37.5% of the 8% Wolf–Rayet roll, so 3% of all emission hosts.
      if(nebulaHost==='Emission'&&type==='Wolf–Rayet'&&roll<.375)selected='Helium star';
      if(nebulaHost==='Emission'&&type==='Blue giant'){
        if(roll<.4)selected='Blue main-sequence star';
        // A hot LBV can photoionize its own ejecta. Keep the existing O and
        // helium star rolls unchanged and reserve a small tail of the giants.
        else if(roll>=.98&&!originalEnvironment(id))selected='Luminous blue variable';
      }
      if(nebulaHost==='Reflection'&&type==='Blue giant')selected=roll<.10?'Be star':roll<.55?'Blue-white dwarf':null;
    }else{
      for(const stage of candidates){
        roll-=stellarStages[stage].fraction;
        if(roll<0){selected=stage;break;}
      }
    }
    if(preserved&&stellarFamilies[selected]||!variables&&stellarVariables[selected])return record;
    if(type==='Nova star'&&!preserved)return withNovaDonor(record,selected??type);
    if(!selected)return record;
    const [min,max]=stellarStages[selected].mass;
    const primaryMass=record.primaryMass>=min&&record.primaryMass<=max?record.primaryMass:
      Number((min+(max-min)*random(seed+'/'+id+'/stage-mass-v1')).toFixed(2));
    const mass=Number((primaryMass+record.mass-record.primaryMass).toFixed(2));
    return {...record,type:selected,primaryMass,mass};
  }
  // A separate slot keeps old IDs, surveyed bodies and routes intact even in sparse cells.
  function nebulaHost(seed,galaxy,sector,cell,cloud,records){
    const id=[galaxy,sector,cell,14].join(':');
    const roll=tag=>random(seed+'/nebula-host/'+id+'/'+tag);
    const choice=roll('type');
    // These are gameplay weights, not measured population frequencies.
    // A remnant can also hide a stellar black hole. Wind nebulae are
    // overwhelmingly pulsar powered, with rare magnetar exceptions.
    const fresh=!originalEnvironment(id);
    const [type,min,max]={
      Emission:choice<.08?['Wolf–Rayet',12,45]:['Blue giant',16,40],
      Reflection:fresh&&choice<.10?['Protostar',.3,2.4]:['Blue giant',3,8],
      Dark:choice<.65?['Protostar',.16,1.3]:['Red dwarf',.12,.55],
      Planetary:['White dwarf',.53,.92],
      'Supernova remnant':choice<.04?['Magnetar',1.25,2]:choice<.38?['Pulsar',1.2,2]:
        fresh&&choice>=.95?['Black hole',5,16]:['Neutron star',1.2,2.1],
      'Molecular cloud':['Protostar',.18,2.4],
      'Wolf–Rayet wind bubble':['Wolf–Rayet',15,48],
      'Herbig–Haro jet nursery':['Protostar',.3,3.2],
      'Pulsar wind plerion':choice<(fresh ? .02 : .35)?['Magnetar',1.3,2.1]:['Pulsar',1.2,2],
    }[cloud.type];
    const mass=Number((min+(max-min)*roll('mass')).toFixed(2));
    // Sample the inner ellipse in cloud coordinates, leaving existing map markers clear.
    const cos=Math.cos(cloud.rotation),sin=Math.sin(cloud.rotation);
    let x,y,best=-1;
    const phase=roll('position')*2*Math.PI;
    for(let i=0;i<16;i++){
      const angle=phase+i*Math.PI/8;
      const r=cloud.radius*(.27+.16*roll('offset'+i));
      const u=r*Math.cos(angle),v=r*Math.sin(angle)*cloud.aspect;
      const px=u*cos-v*sin,py=u*sin+v*cos;
      const gap=Math.min(...records.map(star=>(star.x-px)**2+(star.y-py)**2));
      if(gap>best){best=gap;x=px;y=py;}
    }
    const record={id,name:cloud.name,x,y,type,primaryMass:mass,mass,companions:[],depot:false,nebulaHost:cloud.type};
    return isMorrow(galaxy,sector)&&!legacyMorrowTiles.has(cell)?classifyStage(seed,record):record;
  }
  function catalogCandidates(seed,galaxy,sector,cell=0){
    const records=baseCatalog(seed,galaxy,sector,cell);
    // Cell zero already has Threnody at its center. Its shape depends on that catalog.
    const cloud=cell&&nebulaPatch(seed,galaxy,sector,cell);
    if(cloud)records.push(nebulaHost(seed,galaxy,sector,cell,cloud,records));
    return records;
  }
  function baseCatalog(seed, galaxy, sector, cell=0, roguesOnly=false) {
    if(cell) {
      const roll=(index,tag)=>random([seed,'frontier-v1',galaxy,sector,cell,index,tag].join('/'));
      const columns=['K','M','N','V','Z'];
      return Array.from({length:sector===3?14:12},(_,index)=>{
        const id = [galaxy,sector,cell,index].join(':');
        const [baseX,baseY] = anchors[index];
        const x = index ? (baseX+(roll(index,'x')-.5)*5)*density[sector] : 0;
        const y = index ? (baseY+(roll(index,'y')-.5)*5)*density[sector] : 0;
        const revised = isMorrow(galaxy,sector) && !legacyMorrowTiles.has(cell);
        const special = revised && index === 11 ? specialCharts[cell] : null;
        // Check rare candidate slots before generating all stellar families and nebulae.
        if(roguesOnly && special?.[0]!=='Rogue system' && (!index||!rogueRoll(seed,{id,x,y})))return null;
        if(id===galacticCoreId){
          const mass=40_000_000_000;
          return {id,name:'Anchorage 520',type:'Supermassive black hole',x,y,primaryMass:mass,
            mass:mass+1.4,companions:[{type:'Neutron star',mass:1.4}],depot:false};
        }
        const testSystem = compactTestSystems[id];
        if (testSystem) {
          const [name,type,mass] = testSystem;
          const companions = type==='Supermassive black hole' ? supermassiveCompanions(seed,id) : [];
          const totalMass = Number((mass+companions.reduce((sum,body)=>sum+body.mass,0)).toFixed(2));
          const record={id,name,type,x,y,primaryMass:mass,mass:totalMass,companions,depot:false};
          return type==='Nova star'&&!preservedStellarFamilies.has(id)?withNovaDonor(record):record;
        }
        const type = index === 0 ? 'Yellow dwarf' : special ? special[0] :
          revised ? regionalPrimary(seed,{id,x,y},roll(index,'regional-class')) :
          roll(index,'rare') < .09 ? rare[Math.floor(roll(index,'rareType')*rare.length)] :
          regular[Math.floor(roll(index,'class')*regular.length)];
        const mass = Number((primaryMasses[type]*(.8+roll(index,'mass')*.5)).toFixed(type==='Rogue system'?4:2));
        const multiplicity=roll(index,'companions');
        const companions=type==='Supermassive black hole'?supermassiveCompanions(seed,id):Array.from({length:index===0||type==='Rogue system'?0:multiplicity<.04?2:multiplicity<.29?1:0},(_,n)=>{
          const companionMass=Number((.12+roll(index,'companion'+n)*.6).toFixed(2));
          return {type:companionMass<.58?'Red dwarf':'Yellow dwarf',mass:companionMass};
        });
        const record = { id, name: special ? special[1] : index === 0 ? 'Anchorage '+cell :
          columns[index%columns.length]+String(cell)+'-'+(index+1), x, y,
          mass:Number((mass+companions.reduce((sum,body)=>sum+body.mass,0)).toFixed(type==='Rogue system'?4:2)),
          primaryMass:mass,type,companions,depot:index===0 };
        if (id === supergiantShowcaseId) {
          const companion = {type:'Red dwarf',mass:.47};
          return {...record,type:'Red supergiant',primaryMass:60,primaryRadiusSolar:2400,
            mass:60.47,companions:[companion]};
        }
        if (id === accretingAnchorageId) {
          return {...record,type:'Accreting black hole',primaryMass:16,mass:16,depot:false};
        }
        if (id === pulsarAnchorageId) {
          return {...record,type:'Pulsar',primaryMass:1.6,mass:1.6};
        }
        if (id === smallBlackHoleId) {
          return {...record,type:'Black hole',primaryMass:5.2,mass:5.83,compactScale:.48};
        }
        if (id === cinderAndPearlId) {
          return {...record,name:'Cinder and Pearl',type:'Blue supergiant',systemKind:'close_binary',primaryMass:24,mass:24.92,
            diameterKm:42600000,binarySeparationAu:(42600000+13000)/299195741.4,
            companions:[{type:'White dwarf',mass:.92,diameterKm:13000}]};
        }
        if (id === closeBinaryId) {
          return {...record,name:'Twin Furnaces',type:'Blue supergiant',systemKind:'close_binary',primaryMass:55,mass:98,
            diameterKm:155837920,binarySeparationAu:1.08,
            companions:[{type:'Blue supergiant',mass:43,diameterKm:122444080}]};
        }
        if(special)return record;
        const primary=classifyBinary(seed,classifyVariety(seed,classifyRogue(seed,classifyCoolRemnant(record))));
        if(!revised)return primary;
        return classifyStellarBinary(seed,classifyStage(seed,primary));
      });
    }
    return anchors.slice(0, sector === 3 ? 14 : 12).map(([x, y, name, type], i) => {
      const roll = systemRoll(seed, galaxy, sector, i);
      if (sector === 0 && i >= 6 && i <= 9) type = i === 6 ? 'Wolf–Rayet' : regular[i % regular.length];
      if (sector !== 0 && i > 0 && i < 6) type = roll('rare') < 0.13 ? rare[Math.floor(roll('r') * rare.length)] : regular[Math.floor(roll('type') * regular.length)];
      if (i === 0 && sector > 0) name = ['Haven', 'Outrider', 'Farwatch', 'Crown Anchorage'][sector];
      if (i === 12 && galaxy === 1) type = 'Quasar';
      if (i === 13 && galaxy === 1) type = 'Supermassive black hole';
      if (i === 13 && sector === 3) { x = 27; y = -9; }
      const id = galaxy + ':' + sector + ':' + i;
      const mass = type === 'Quasar' || type === 'Supermassive black hole' ? Math.round((2 + roll('mass') * 49) * 1e6) :
        Number(({ 'Yellow dwarf': 0.8, 'Red dwarf': 0.18, 'Blue giant': 9, 'White dwarf': 0.55, 'Orange giant': 1.4,
          'Wolf–Rayet': 18, 'Neutron star': 1.25, Magnetar: 1.35, 'Black hole': 7 }[type] * (1 + roll('mass') * 0.67)).toFixed(2));
      const companions = type==='Supermassive black hole' ? supermassiveCompanions(seed,id) : [];
      const multiplicity = roll('multiplicity');
      if (i > 0 && i < 12 && multiplicity < .32) {
        const count = multiplicity < .05 ? 2 : 1;
        for (let c = 0; c < count; c++) {
          const companionMass = Number((.12 + roll('companion' + c) * Math.min(.95, mass * .6)).toFixed(2));
          companions.push({ type: companionMass < .58 ? 'Red dwarf' : 'Yellow dwarf', mass: companionMass });
        }
      }
      return { id, name, x: (x + (i ? (roll('x') - 0.5) * 3 : 0)) * density[sector],
        y: (y + (i ? (roll('y') - 0.5) * 3 : 0)) * density[sector],
        mass: Number((mass + companions.reduce((sum, star) => sum + star.mass, 0)).toFixed(2)),
        primaryMass: mass, type, companions, depot: i === 0 };
    });
  }
  const preservedSystems = new Set();
  const catalogVersion = 'frontier-catalog-20261202-spiral-v2';
  function preserveCatalogSystems(ids) {
    preservedSystems.clear();
    for (const id of ids) preservedSystems.add(id);
  }
  function catalog(seed, galaxy, sector, cell=0) {
    const records = catalogCandidates(seed,galaxy,sector,cell);
    if (!cell || !isMorrow(galaxy,sector)) return records;
    return records.filter(star => {
      if (star.nebulaHost || preservedSystems.has(star.id) || compactTestSystems[star.id] || star.id==='0:0:209978:3' ||
          star.id===pulsarAnchorageId || star.id===supergiantShowcaseId || star.id===smallBlackHoleId || star.id===closeBinaryId || star.id===galacticCoreId ||
          star.id===accretingAnchorageId || (specialCharts[cell] && address(star.id).index===11)) return true;
      return random(seed+'/spiral-population-v2/'+star.id) < galacticStructure(worldPoint(star)).population;
    });
  }
  // Discovery belongs to the pilot. Never remove hidden bodies from the shared universe.
  function chartable(state,star){
    return !!star&&(star.type!=='Rogue system'||star.id===state.location||Object.hasOwn(state.deepScans??{},star.id)||
      state.visited?.includes(star.id)===true||state.surveyed?.includes(star.id)===true);
  }
  const stateCatalog=state=>catalog(state.seed,state.galaxy,state.sector,state.cell||0).filter(star=>chartable(state,star));
  const originFor=state=>stateCatalog(state).find(star=>star.id===state.location);
  const chartSpacing = 42, revealRange = 100;
  const startingColumn = 2480, startingRow = 2500;
  const galaxyWidth = frontierSide * chartSpacing, galaxyHeight = frontierHeight * chartSpacing;
  const galaxyZones = Object.freeze([
    Object.freeze({ name: 'Core & Inner Reach', edge: .30, color: '#b0978b', arm:.96, gap:.58 }),
    Object.freeze({ name: 'Fringes', edge: .51, color: '#aa9373', arm:.88, gap:.20 }),
    Object.freeze({ name: 'Deep Dark', edge: .84, color: '#7099a9', arm:.62, gap:.065 }),
    Object.freeze({ name: 'Outer Void', edge: 1, color: '#7885af', arm:.25, gap:.012 })
  ]);
  const isMorrow = (galaxy, sector) => galaxy === 0 && sector === 0;
  // A monotonic grid keeps all existing IDs while spacing tiles farther apart toward the rim.
  function galacticAxis(tile, count) {
    const half = count / 2;
    const offset = tile - half;
    return offset * (33 + 9 * Math.abs(offset) / half);
  }
  function galacticTile(position, count) {
    let low = 0, high = count;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (galacticAxis(middle, count) < position) low = middle + 1;
      else high = middle;
    }
    return low;
  }
  const mainBubble = Object.freeze({ x: galacticAxis(startingColumn, frontierSide), y: 0, radius: 500 });
  const alienNear = mainBubble.radius+80;
  const deepDarkMidpoint = (galaxyZones[1].edge+galaxyZones[2].edge)/2;
  const alienFar = galaxyHeight/2*Math.sqrt(deepDarkMidpoint**2-(mainBubble.x/(galaxyWidth/2))**2);
  const activityZones = Object.freeze([
    Object.freeze({id:'alien',name:'Alien activity',x:mainBubble.x,y:-(alienNear+alienFar)/2,
      rx:8200,ry:(alienFar-alienNear)/2,color:'#ba9bff',encounter:'Alien',chance:.38}),
    Object.freeze({id:'pirate',name:'Pirate activity',x:mainBubble.x+785,y:0,
      rx:350,ry:350,color:'#ff9471',encounter:'Pirate',chance:.52}),
    Object.freeze({id:'hidden',name:'Hidden Mini-Bubble',x:0,y:28000,
      rx:380,ry:380,color:'#7ed4c5',hidden:true}),
  ]);
  const inActivityZone = (point,zone) =>
    ((point.x-zone.x)/zone.rx)**2+((point.y-zone.y)/zone.ry)**2<=1;
  function activityZone(record) {
    const {galaxy,sector} = address(record.id);
    if (!isMorrow(galaxy,sector)) return null;
    const point=worldPoint(record);
    return activityZones.find(zone=>inActivityZone(point,zone)) ?? null;
  }
  function activityEncounter(seed,record) {
    const zone=activityZone(record);
    return zone?.encounter && random(seed+'/'+record.id+'/territory-patrol-v1')<zone.chance
      ? zone.encounter : null;
  }
  const armCount = 5, armTwist = 5.2;
  const primaryGalaxy = Object.freeze({ width: galaxyWidth, height: galaxyHeight, bubble: mainBubble, zones: galaxyZones, activityZones, armCount, armTwist });
  function worldPoint(record) {
    const { galaxy, sector, cell } = address(record.id);
    const column = cell % frontierSide, row = Math.floor(cell / frontierSide);
    if (!isMorrow(galaxy, sector)) {
      return { x: record.x + column * chartSpacing, y: record.y + row * chartSpacing };
    }
    return {
      x: record.x + galacticAxis((column + startingColumn) % frontierSide, frontierSide),
      y: record.y + galacticAxis((row + startingRow) % frontierHeight, frontierHeight)
    };
  }
  function regionName(point) {
    if (distance(point, mainBubble) <= mainBubble.radius) return 'Main Bubble';
    const radius = Math.hypot(point.x / (galaxyWidth / 2), point.y / (galaxyHeight / 2));
    return (galaxyZones.find(zone => radius <= zone.edge) || galaxyZones.at(-1)).name;
  }
  function galacticStructure(point) {
    if (distance(point,mainBubble)<=mainBubble.radius) return {band:'Main Bubble',population:1};
    if (inActivityZone(point,activityZones[2])) return {band:'Hidden Mini-Bubble',population:1};
    const x=point.x/(galaxyWidth/2), y=point.y/(galaxyHeight/2);
    const radius=Math.hypot(x,y);
    if (radius<.10) return {band:'Central core',population:1};
    const zone=galaxyZones.find(entry=>radius<=entry.edge) ?? galaxyZones.at(-1);
    const spacing=2*Math.PI/armCount;
    const winding=(Math.atan2(y,x)-radius*armTwist)/spacing;
    const armIndex=Math.round(winding);
    const offset=Math.abs(winding-armIndex);
    const arm=1+(armIndex%armCount+armCount)%armCount;
    const band=offset<=.13?'Spiral Arm '+arm:offset<=.27?'Arm '+arm+' edge':'Interarm gap';
    const blend=Math.max(0,Math.min(1,(.30-offset)/.20));
    const population=zone.gap+(zone.arm-zone.gap)*blend*blend*(3-2*blend);
    return {band,population};
  }
  const compass=Object.freeze(['E','SE','S','SW','W','NW','N','NE']);
  function jumpHeading(from,to,previous){
    const dx=to.x-from.x,dy=to.y-from.y;
    if(!dx&&!dy)return compass.includes(previous)?previous:'E';
    return compass[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
  }
  const navigationDistance=(a,b)=>distance(worldPoint(a),worldPoint(b));
  function recordAt(seed,id){
    if(typeof id!=='string'||!/^\d+:\d+:(?:\d+:)?\d+$/.test(id))return null;
    const {galaxy,sector,cell}=address(id);
    if(galaxy>=galaxies.length||sector>=sectors.length||cell>=frontierSide*frontierHeight)return null;
    return catalog(seed,galaxy,sector,cell).find(star=>star.id===id)||null;
  }
  function exploredOrigins(state){
    const charts=new Map();
    return state.visited.flatMap(id=>{
      const {galaxy,sector,cell}=address(id);
      if(galaxy!==state.galaxy||sector!==state.sector)return [];
      if(!charts.has(cell))charts.set(cell,catalog(state.seed,galaxy,sector,cell));
      const record=charts.get(cell).find(star=>star.id===id);
      return record?[worldPoint(record)]:[];
    });
  }
  function withinRadius(state,center,radius,readCatalog,include){
    const primary = isMorrow(state.galaxy, state.sector);
    const padding = 32;
    const tileAt = (position, count) => primary ? galacticTile(position, count) : Math.ceil(position / chartSpacing);
    const x0 = Math.max(0, tileAt(center.x - radius - padding, frontierSide));
    const y0 = Math.max(0, tileAt(center.y - radius - padding, frontierHeight));
    const x1 = Math.min(frontierSide, tileAt(center.x + radius + padding, frontierSide) + 1);
    const y1 = Math.min(frontierHeight, tileAt(center.y + radius + padding, frontierHeight) + 1);
    const visible = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const column = primary ? (x - startingColumn + frontierSide) % frontierSide : x;
      const row = primary ? (y - startingRow + frontierHeight) % frontierHeight : y;
      for (const star of readCatalog(state.seed, state.galaxy, state.sector, row * frontierSide + column)) {
        const point=worldPoint(star);
        if(distance(center,point)<=radius&&include(star,point))visible.push(star);
      }
    }
    return visible;
  }
  function visibleCatalog(state,center,radius,origins=exploredOrigins(state),readCatalog=catalog,reach=revealRange,keep=null){
    return withinRadius(state,center,radius,readCatalog,(star,point)=>
      chartable(state,star)&&(origins.some(origin=>distance(origin,point)<=reach)||keep?.(star)));
  }
  function nearbyRogues(state,center,radius){
    if(!isMorrow(state.galaxy,state.sector)||distance(center,mainBubble)+radius<=mainBubble.radius)return [];
    return withinRadius(state,center,radius,(seed,galaxy,sector,cell)=>{
      if(!cell||!baseCatalog(seed,galaxy,sector,cell,true).some(r=>r?.type==='Rogue system'))return [];
      // The final catalogue also applies spiral-arm density and preservation rules.
      return catalog(seed,galaxy,sector,cell).filter(r=>r.type==='Rogue system');
    },()=>true);
  }
  function generateSystem(seed, record) {
    const { id, name } = record;
    // Keep the existing planets and survey contacts when replacing this primary.
    const type=id===accretingAnchorageId?'Yellow dwarf':(stellarStages[record.type]?.base??record.type);
    if(id===galacticCoreId||id===cinderAndPearlId)return {...withStellarDiameters(record),disk:null,planets:[],debris:[0,0,0],yield:[0,0,0],encounter:null,signals:[]};
    const {galaxy,sector,cell,index:i}=address(id);
    const roll = cell?tag=>detailRoll(seed,id,tag):systemRoll(seed, galaxy, sector, i);
    const revised = isMorrow(galaxy,sector) && !legacyBodyTiles.has(cell);
    const showcase = id === supergiantShowcaseId;
    const bodyPrimary = id===smallBlackHoleId ? 'Blue supergiant' :
      showcase || id===pulsarAnchorageId ? 'Yellow dwarf' : record.coolRemnant ? 'Black dwarf' : type;
    const family = bodyFamily(bodyPrimary);
    const zone = regionName(worldPoint(record));
    const region = Math.max(0, galaxyZones.findIndex(entry => entry.name === zone));
    const weights = revised ? bodyWeights(family, region) : null;
    const [minBodies,maxBodies] = bodyFamilies[family].count;
    const rawCount = revised ? minBodies + Math.floor(roll('body-count-v2') * (maxBodies-minBodies+1)) :
      i === 0 ? 3 : type === 'Quasar' ? 0 : Math.floor(roll('planets') * (cell?13:5));
    const fallback = revised && rawCount === 0 && roll('debris-fallback-v2') < .90;
    const bodyShowcase=bodyShowcases[id];
    const expandedGasShowcase = bodyShowcase?.name === 'Banded Court';
    const systemCloud=localNebula(seed,galaxy,sector,record);
    const cloudFx=systemCloud&&!preservedNebulaCatalog.has(id)?nebulaEffects(systemCloud):null;
    const jetProtostar=type==='Protostar'&&(systemCloud?.type==='Herbig–Haro jet nursery'||
      systemCloud?.type==='Molecular cloud'&&roll('jet-protostar')<.21);
    const youngDisk=id===protoplanetaryShowcaseId;
    const rogueBody=rogueBodies[record.rogueKind];
    const count = rogueBody ? 1 : youngDisk ? protoplanets.length : bodyShowcase ? (expandedGasShowcase ? 14 : 4) : id===anomalyShowcaseId ? 3 : id===closeBinaryId ? 2 : showcase ? 20 : type === 'Rogue system' ? 3 :
      type === 'Brown dwarf' || fallback ? Math.max(1,rawCount) : rawCount;
    const showcaseWeights = showcase
      ? weights.map((weight,index) => bodyTypes[index]==='Asteroid / Proto-belt'||bodyTypes[index]==='Debris field' ? 0 : weight)
      : null;
    const varied=revised&&i&&!youngDisk&&!showcase&&!bodyShowcase&&id!==closeBinaryId&&type!=='Rogue system'&&!preservedVarietyCatalog.has(id);
    const planets = Array.from({ length: count }, (_, p) => {
      let world = rogueBody || (youngDisk ? protoplanets[p][0] : bodyShowcase ? bodyShowcase.type : id===anomalyShowcaseId ? 'Anomalous / Ruin' : id===closeBinaryId ? (p?'Gas giant':'Rocky') : type === 'Rogue system' ? (p ? 'Ice world' : 'Gas giant') :
        type === 'Brown dwarf' && !p ? 'Gas giant' : fallback ? 'Debris field' :
        revised ? drawBody(showcase && p>=2 ? showcaseWeights : weights,roll('body-type-v2'+p)) :
        ['Rocky', 'Ice world', 'Gas giant', 'Ocean world', 'Desert'][Math.floor(roll('planet' + p) * 5)]);
      if(revised&&i&&!youngDisk&&!showcase&&!bodyShowcase&&id!==closeBinaryId&&type!=='Rogue system'&&!preservedBodyCatalog.has(id)){
        const variant=roll('body-variant-v1/'+p);
        if(['Gas giant','Ice world'].includes(world)&&p>=Math.floor(count/2)&&variant<[.06,.12,.19,.24][region])world='Ice giant';
        if(['Rocky','Barren / Airless'].includes(world)&&variant<[.014,.025,.038,.045][region])world='Iron world';
      }
      if(revised&&i&&!youngDisk&&!showcase&&!bodyShowcase&&id!==closeBinaryId&&type!=='Rogue system'&&!preservedAmmoniaCatalog.has(id)){
        const chance=roll('ammonia-world/'+p);
        if(['Ocean world','Ice world'].includes(world)&&chance<[.012,.03,.065,.09][region])world='Ammonia ocean world';
        else if(['Ice world','Barren / Airless','Toxic / Greenhouse'].includes(world)&&chance<[.025,.055,.10,.14][region])world='Ammonia terrestrial world';
      }
      if(revised&&i&&!youngDisk&&!showcase&&!bodyShowcase&&!preservedEarthlikeCatalog.has(id)&&world==='Ocean world'
        &&['Yellow dwarf','Red dwarf','Orange giant'].includes(type)&&roll('earthlike-world/'+p)<.18)world='Earthlike world';
      if(varied){
        const chance=roll('world-variety-v1/'+p);
        // Close to a small star a world keeps one face to it: scorched there, frozen behind.
        const facing=type==='Red dwarf'?[.34,.18,.06][p]??0:type==='Yellow dwarf'?[.07,.02][p]??0:0;
        const carbon=[.012,.022,.035,.05][region]*(type==='Red giant'?4:1);
        if(['Rocky','Ocean world','Ice world','Desert','Earthlike world'].includes(world)&&chance<facing)world='Eyeball world';
        else if(['Rocky','Barren / Airless','Desert'].includes(world)&&chance>=.5&&chance<.5+carbon)world='Carbon world';
        else if(chance>=1-({'Gas giant':.20,Rocky:.11,'Ocean world':.08}[world]??0))world='Sub-Neptune';
      }
      const ringRoll = roll('planetRing' + p);
      return { name: name + ' ' + (ordinalNames[p] ?? p+1), type: world, phase: roll('phase' + p) * Math.PI * 2,
        ...(youngDisk?{orbitAu:protoplanets[p][1]}:{}),
        rings: ringRoll < ringOdds[world] ? world === 'Gas giant' && ringRoll < .18 ? 'broad' : 'faint' : null };
    });
    const disk = youngDisk||jetProtostar ? 'protoplanetary' : stellarDisk(seed, id===accretingAnchorageId?{...record,type}:record);
    const signals = [];
    const addSignal = (kind, site, suffix, life) => signals.push({
      id: id + '/' + suffix, kind, site, life,
      ...(kind === 'bio' ? { name: life + ' life', action: life === 'Territorial' ? 'Research remotely' : 'Research biosignature',
        reward: lifeTypes[life].reward } : signalTypes[kind]),
    });
    planets.forEach((planet, p) => {
      // Vent colonies can survive on internal heat. The other sunless worlds
      // have no surface biosphere, though their moons can have subsurface seas.
      const chance=rogueBody?(record.rogueKind==='geothermal'?.24:0):lifeChance[planet.type];
      if (roll('biosphere' + p) < chance) {
        const behavior = roll('behavior' + p);
        planet.life = rogueBody||behavior < .55 ? 'Microbial' : behavior < .84 ? 'Complex' : 'Territorial';
        addSignal('bio', planet.name, 'bio' + p, planet.life);
      }
      const secret = roll('secret' + p);
      if (i && secret < .31) {
        addSignal(secret < .12 ? 'wreck' : secret < .22 ? 'cache' : 'beacon', planet.name, 'site' + p);
      }
    });
    if (i && (roll('wreckage') < .18 || (sector === 0 && i === 1))) addSignal('wreck', 'Outer orbit', 'wreck');
    if (i && (roll('anomaly') < Math.max(cloudFx?.anomalyOdds ?? 0, anomalyRichSystem(seed, galaxy, sector, record) ? .58 : .14) ||
        (sector === 1 && i === 2) || id === '0:0:8')) {
      addSignal(roll('anomalyType') < .7 ? 'dust' : 'echo', 'Deep-system signal', 'anomaly');
    }
    if (['Pulsar','Binary black hole','Accreting black hole','Thorne–Żytkow object'].includes(type)) addSignal('echo','Deep-system signal','compact-echo');
    if(i===1||i===4||i&&roll('distress')<.15)addSignal('rescue','Outer orbit','rescue');
    const ruin=planets.find(planet=>landableBody(planet.type));
    if(ruin&&i&&roll('ruin')<.18)addSignal('ruins',ruin.name,'ruins');
    if(i&&roll('fossil')<(cell ? .14 : .06))addSignal('fossil','Deep-system signal','fossil');
    if(i&&roll('relay')<.12)addSignal('relay','Outer orbit','relay');
    const find=nebulaFinds[systemCloud?.type];
    if(i&&find&&!preservedNebulaFinds.has(id)&&(record.nebulaHost===systemCloud.type||roll('nebula-event')<.55))
      addSignal(find,systemCloud.name,'nebula-event');
    const salvage = i === 0 ? [0, 0, 0] : [9 + sector * 5 + Math.floor(roll('a') * 7),
      5 + sector * 3 + Math.floor(roll('c') * 5), sector + (rare.includes(type) || i >= 12 ? 5 : 0)];
    if (type === 'Protostar') { salvage[1] += 18; salvage[2] += 6; }
    if (i && cloudFx) cloudFx.salvageBonus.forEach((bonus, resource) => { salvage[resource] += bonus; });
    const debrisSource = { name: 'Debris field', type: 'Debris field', deposit: [0, 0, 0] };
    planets.forEach(planet => { planet.deposit = [0, 0, 0]; });
    const sources = [...(expandedGasShowcase ? planets.slice(0,4) : planets), debrisSource];
    salvage.forEach((total, resource) => {
      const weights = sources.map(source => planetTypes[source.type][resource]);
      const sum = weights.reduce((a, b) => a + b);
      let used = 0;
      sources.forEach((source, index) => {
        const amount = index === sources.length - 1 ? total - used : Math.floor(total * weights[index] / sum);
        source.deposit[resource] = amount;
        used += amount;
      });
    });
    if (revised) for (const body of planets) {
      planetTypes[body.type].forEach((weight,index) => {
        if (weight && !body.deposit[index]) {
          body.deposit[index] = 1;
          salvage[index]++;
        }
      });
    }
    const legacyEncounter = sector && i && (i === 2 || roll('hostile') < .32)
      ? (sector === 1 || (sector === 3 && i % 2 === 0) ? 'Pirate' : 'Alien') : null;
    const encounter = activityEncounter(seed,record) ?? legacyEncounter;
    const host=withStellarDiameters(record);
    const bodies=binaryPlanetOrbits(seed,host,withPlanetaryBodies(seed,id,planets,host));
    // Seas under a moon's ice, or under open sky, can hold life of their own.
    bodies.forEach((planet,p)=>(planet.moons??[]).forEach((moon,m)=>{
      const odds={'Living moon':.86,'Ocean moon':.30}[moon.type];
      if(!odds||roll('moon-biosphere-v1/'+p+'/'+m)>=odds)return;
      const behavior=roll('moon-behavior-v1/'+p+'/'+m);
      moon.life=moon.type==='Ocean moon'?behavior<.8?'Microbial':'Complex':behavior<.35?'Microbial':behavior<.84?'Complex':'Territorial';
      addSignal('bio',moon.name,'moon-bio'+p+'-'+m,moon.life);
    }));
    return { ...host, disk, ...(youngDisk?{diskRadiusAu:2150}:jetProtostar?{jetProtostar:true,diskRadiusAu:Math.round(95+roll('jet-disk-radius')*480)}:{}), planets:bodies, debris: sources.at(-1).deposit, yield: salvage, encounter,
      signals:filterHumanSignals(seed,record,signals) };
  }
  const nominalSolarDiameters={
    'Red dwarf':.35,'Yellow dwarf':1,'Orange giant':12,'Blue giant':7,'Red supergiant':650,
    'Blue supergiant':45,Protostar:3,'Wolf–Rayet':5,'Brown dwarf':.10,
    'White dwarf':.009,'Black dwarf':.009,'Thorne–Żytkow object':520,
    'Red giant':140,'White star':1.75,'Nova star':.007,
  };
  function stellarDiameterKm(type,mass,key,nebulaHost) {
    const stage=stageProfile(type,nebulaHost);
    if(stage){
      const [min,max]=stage.radius;
      let radius=min+(max-min)*random(key+'/diameter');
      if(type==='Post-AGB star'||type==='Luminous blue variable'){
        // Keep hotter photospheres smaller at a given luminosity.
        const luminosity=type==='Post-AGB star'?2500+15000*((mass??.6)-.5):16000*(mass??60);
        const temp=stellarTemperatureValue({id:key,type,nebulaHost});
        radius=Math.max(min,Math.min(max,Math.sqrt(luminosity)*(5772/temp)**2));
      }
      return Math.round(1391410*radius);
    }
    if(/black hole|quasar/i.test(type))return Math.max(1,Math.round(mass*5.906));
    if(['Neutron star','Pulsar','Magnetar'].includes(type))return 20+Math.floor(random(key+'/diameter')*9);
    if(type==='Rogue system')return null;
    return Math.round(1391410*(nominalSolarDiameters[type]??1)*(.78+random(key+'/diameter')*.44));
  }
  function classifyCoolRemnant(record) {
    return record.type==='Black dwarf' ? {...record,type:'White dwarf',coolRemnant:true} : record;
  }
  function withStellarDiameters(record) {
    record = classifyCoolRemnant(record);
    if(record.binarySeparationAu&&!record.systemKind)record={...record,systemKind:'close_binary'};
    if(record.type==='Binary black hole')record={...record,systemKind:'binary_black_hole'};
    return {...record,diameterKm:record.diameterKm??
      (record.primaryRadiusSolar ? Math.round(record.primaryRadiusSolar*1391410) :
        stellarDiameterKm(record.type,record.primaryMass,record.id,record.nebulaHost)),
      companions:record.companions.map((star,index)=>({...star,diameterKm:star.diameterKm??
        stellarDiameterKm(star.type,star.mass,record.id+'/companion/'+index)}))};
  }
  const bodyDimensions = {
    Rocky:[5500,15500,1], 'Ice world':[1300,9500,.55], 'Gas giant':[46000,155000,.24],
    'Ocean world':[8000,18000,.85], Desert:[4200,14000,.86], 'Barren / Airless':[750,8800,.69],
    'Volcanic / Magma':[2700,14500,1.04], 'Toxic / Greenhouse':[6400,16800,.94],
    'Anomalous / Ruin':[3600,14600,.81], 'Ice giant':[36000,58000,.26], 'Iron world':[3300,12900,1.42], 'Ammonia ocean world':[7200,17200,.76], 'Ammonia terrestrial world':[2600,12300,.69], 'Earthlike world':[8700,15600,.96],
    'Sub-Neptune':[18000,36000,.38], 'Eyeball world':[6400,15800,.95], 'Carbon world':[5200,15200,.92],
  };
  const bodyMass = (diameterKm,density) => (diameterKm/12742)**3*density;
  // One size budget per system. Compact remnants use a separate orbital scale.
  function dwarfPlanets(seed,host,bodies) {
    const D=host?.diameterKm;
    if(!D||!['White dwarf','Brown dwarf','Red dwarf'].includes(host.type)||D*.4>155000)return bodies;
    const eligible=bodies.filter(p=>bodyDimensions[p.type]);
    if(!eligible.length||eligible.every(p=>p.dwarfSizing===1))return bodies;
    const key=seed+'/'+host.id;
    const tier=random(key+'/planet-ratios');
    const largest=eligible.reduce((a,b)=>a.diameterKm>=b.diameterKm?a:b);
    const smallMax=Math.ceil(D*.4)-1;
    return bodies.map((p,i)=>{
      if(!bodyDimensions[p.type])return p;
      const exceptional=p===largest&&tier>=.75;
      const oversize=exceptional&&tier>=.95;
      const limit=oversize?Infinity:exceptional?D:smallMax;
      const roll=random(key+'/dwarf-size/'+i);
      let type=p.type;
      // Keep giants in a giant's size range, replacing incompatible ones with smaller worlds.
      if(giantBody(type)&&bodyDimensions[type][0]>limit){
        type=limit>=36000?'Ice giant':type==='Ice giant'?'Ice world':'Rocky';
      }
      const [min,max,density]=bodyDimensions[type];
      let diameterKm=p.diameterKm;
      if(host.type==='White dwarf'&&exceptional&&!giantBody(type)){
        const lo=oversize?D+1:smallMax+1;
        const hi=oversize?Math.max(max,Math.round(D*1.25)):D;
        if(diameterKm<lo||diameterKm>hi)diameterKm=Math.round(lo+roll*(hi-lo));
      }else if(diameterKm>limit){
        const hi=Math.min(limit,max);
        const lo=giantBody(type)?min:Math.min(min,Math.floor(hi*.42));
        diameterKm=Math.round(lo+(hi-lo)*roll);
      }
      if(diameterKm===p.diameterKm&&type===p.type)return {...p,dwarfSizing:1};
      const scale=diameterKm/p.diameterKm;
      const massEarth=p.massEarth*scale**3*density/bodyDimensions[p.type][2];
      const moons=p.moons.map(m=>{
        const size=Math.max(8,Math.round(m.diameterKm*Math.min(1,scale)));
        return {...m,diameterKm:size,massEarth:m.massEarth*(size/m.diameterKm)**3,
          orbitKm:Math.round(m.orbitKm*scale)};
      });
      return {...p,type,diameterKm,massEarth,moons,dwarfSizing:1};
    });
  }
  function planetDimensions(seed,id,index,type) {
    const key=seed+'/'+id+'/body-dimensions/'+index;
    const roll=salt=>random(key+'/'+salt);
    const [min,max,density]=bodyDimensions[type];
    const size=roll('diameter');
    const diameterKm=Math.round(min+(max-min)*(.12*size+.88*size**1.4));
    const massEarth=bodyMass(diameterKm,density*(.74+.52*roll('density')));
    return {diameterKm,massEarth,roll};
  }
  function withPlanetaryBodies(seed,id,planets,host) {
    const bodies=planets.map((planet,index)=>{
      if(!bodyDimensions[planet.type]||planet.diameterKm&&Array.isArray(planet.moons))return planet;
      const {diameterKm,massEarth,roll}=planetDimensions(seed,id,index,planet.type);
      const mode=roll('moon-count');
      const giant=giantBody(planet.type);
      const count=host?.rogueKind ? (giant?2+Math.floor(roll('moon-group')*6):0) : giant
        ? mode<.10?0:mode<.63?1+Math.floor(roll('moon-group')*3):
          mode<.95?4+Math.floor(roll('moon-group')*4):mode<.99?8+Math.floor(roll('moon-group')*2):10+Math.floor(roll('moon-group')*3)
        :mode<.73?0:mode<.95?1:mode<.998?2:3;
      const moons=Array.from({length:count},(_,moonIndex)=>{
        const salt='moon/'+moonIndex+'/';
        const sample=tag=>roll(salt+tag);
        const maximum=Math.min(giant?5900:3200,diameterKm*(giant?.095:.29));
        const ceiling=Math.max(8,maximum);
        const moonDiameter=Math.round(8+(ceiling-8)*sample('diameter')**2.5);
        const ice=sample('type')<(giant||planet.type==='Ice world'?.66:.24);
        return {id:id+'/planet/'+index+'/moon/'+moonIndex,name:planet.name+'-'+String.fromCharCode(97+moonIndex),
          type:ice?'Ice moon':'Rocky moon',diameterKm:moonDiameter,
          massEarth:bodyMass(moonDiameter,(ice?.37:.64)*(.78+.44*sample('density'))),
          orbitKm:Math.round(diameterKm*(2.5+(moonIndex+1)**1.37*.88+sample('spacing')*.55))};
      });
      return {...planet,diameterKm,massEarth,moons};
    });
    // Keep the original world's size budget and moon rolls, even for an
    // exposed core which now has a different stellar radius.
    const base=stellarStages[host?.type]?.base;
    const parent=base?{...host,type:base,diameterKm:stellarDiameterKm(base,host.primaryMass,id)}:host;
    return moonVariety(seed,id,dwarfPlanets(seed,parent,bodies),parent);
  }
  // What a moon is like follows from its size, its place in line and the world it circles.
  function moonVariety(seed,id,bodies,host) {
    const {galaxy,sector,cell,index}=address(id);
    if(!index||!isMorrow(galaxy,sector)||legacyBodyTiles.has(cell)||preservedVarietyCatalog.has(id))return bodies;
    if(id===moonShowcaseId)return bodies.map((planet,p)=>p?planet:{...planet,moons:[
      ['Asteroid moon',190],['Volcanic moon',3650],['Ocean moon',1560],['Haze moon',5150],['Two-faced moon',1470],['Living moon',5600],
    ].map(([type,diameterKm],m)=>({id:id+'/planet/0/moon/'+m,name:planet.name+'-'+String.fromCharCode(97+m),type,diameterKm,
      massEarth:bodyMass(diameterKm,type==='Volcanic moon'||type==='Living moon'?.64:.37),
      orbitKm:Math.round(planet.diameterKm*(2.6+(m+1)**1.37*.88))}))});
    return bodies.map(planet=>planet.moons?.length?{...planet,moons:planet.moons.map((moon,m)=>{
      const kind=moonKind(random(seed+'/'+moon.id+'/moon-variety-v1'),moon,m,giantBody(planet.type),host?.type);
      return kind===moon.type?moon:{...moon,type:kind};
    })}:planet);
  }
  function moonKind(roll,moon,order,giant,star) {
    const {type,diameterKm:km}=moon,ice=type==='Ice moon';
    if(!ice&&type!=='Rocky moon')return type;
    // Too small for gravity to pull it round.
    if(km<300)return 'Asteroid moon';
    if(giant&&km>=2500&&['Yellow dwarf','Orange giant','White star','Red dwarf'].includes(star)&&roll>=.985)return 'Living moon';
    // Tides heat the innermost large moons of a giant.
    if(giant&&order<2&&km>=1200&&roll<(order?.10:.32))return 'Volcanic moon';
    if(ice&&giant&&km>=2200&&roll>=.35&&roll<.55)return 'Haze moon';
    if(ice&&km>=420&&roll>=.55&&roll<.72)return 'Ocean moon';
    if(ice&&giant&&order&&km>=700&&roll>=.72&&roll<.81)return 'Two-faced moon';
    return type;
  }
  const chart = (seed, galaxy, sector) => catalog(seed, galaxy, sector).map(record => generateSystem(seed, record));
  function create(seed = "frontier-morrow-v1") {
    return { version: 1, seed, galaxy: 0, sector: 0, location: '0:0:0', fuel: 42,
      resources: [8, 3, 0], drive: 0, fabricatedDrives: [0], tank: 0, visited: ['0:0:0'], mined: [],
      weapon: 0, fabricatedWeapons: [0], victories: [], battle: null, surveyed: [], faintScans: [], investigated: [],
      deepScans: {},
      log: [{ text: 'Flight control released the Pathfinder at Haven.', kind: 'flight' }] };
  }
  const tanks = [{ name: 'Scout Cell', capacity: 42, cost: [0, 0, 0] },
    { name: 'Reserve Cell', capacity: 80, cost: [18, 10, 0] },
    { name: 'Deep Storage', capacity: 144, cost: [42, 24, 6] }];
  const capacity = state => api.modules.stats(state).fuel;
  const range = state => api.modules.stats(state).range;
  const currentChart = state => stateCatalog(state).map(record=>generateSystem(state.seed,record));
  const surveys = state => state.surveyed ?? state.visited;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const peopleAboard = state => 1+(state.cargo?.rescued||0)+(state.passengerGroups||[]).reduce((sum,group)=>sum+group.people,0);
  const factionNames = Object.freeze({vane_krupp:'Vane-Krupp',freehold:'Freehold Compact',iron_reavers:'Iron Reavers',
    meridian_drift:'Meridian Drift',fold:'The Fold',independent:'Independent',pirates:'Independent Pirates'});
  const siteDefinitions = Object.freeze({
    core_world: ['Core World / Metro-Colony','populated_world','repair market shipyard passenger_dropoff missions','hull_plates','optical_glass flux_coils'],
    agri_world: ['Agri / Bio-Dome World','populated_world','market passenger_dropoff','life_support','hull_plates'],
    frontier_colony: ['Frontier Colony','populated_world','market repair passenger_dropoff','hull_plates','optical_glass'],
    shadow_enclave: ['Shadow Enclave','populated_world','refuel repair missions','catalyst','flux_coils'],
    strip_mine: ['Strip-Mining Rig','planetary_outpost','market passenger_dropoff','hull_plates optical_glass','parts'],
    cryo_refinery: ['Cryo-Refinery / Gas Extractor','planetary_outpost','market refuel passenger_dropoff','fuel_cells','hull_plates'],
    smuggler_den: ['Smuggler Den / Scrap-Yard','planetary_outpost','black_market','flux_coils','salvage'],
    listening_post: ['Listening Post / Relay Bunker','planetary_outpost','intel','','survey_data'],
    research_dome: ['Research Dome / Xenolab','planetary_outpost','market missions passenger_dropoff','','flux_coils survey_data'],
    trade_concourse: ['Trade Concourse / Orbital Exchange','space_station','market refuel repair passenger_dropoff missions','hull_plates','optical_glass flux_coils'],
    fuel_depot: ['Fuel Depot & Waystation','space_station','refuel repair passenger_dropoff','fuel_cells','hull_plates'],
    orbital_foundry: ['Orbital Refinery & Foundry','space_station','market passenger_dropoff','hull_plates parts','salvage optical_glass'],
    freeport: ['Freeport / Lawless Bazaar','space_station','black_market passenger_dropoff','salvage','flux_coils'],
    reaver_bastion: ['Reaver Bastion / Hulk-Station','space_station','black_market repair','weapons','salvage'],
    deep_drydock: ['Deep-Space Drydock / Salvage Rig','space_station','refuel repair passenger_dropoff','parts','hull_plates'],
    lunar_settlement: ['Lunar Settlement','lunar_site','market repair passenger_dropoff','parts','hull_plates'],
    lunar_refinery: ['Lunar Refinery','lunar_site','refuel repair','fuel_cells','hull_plates'],
    lunar_listening_post: ['Lunar Listening Post','lunar_site','intel','','survey_data'],
  });
  const splitList = values => values ? values.split(' ') : [];
  // Territory follows a continuous front. A secured system keeps its own garrison even
  // when the line moves past it. Existing independent and clandestine ports never flip.
  const neutralRadius=120;
  const frontFactions=['vane_krupp','freehold'];
  function frontLine(y,front){
    const t=(y-mainBubble.y)/100;
    const i=Math.floor(t),u=t-i;
    const offset=(front?.pressure?.[i]||0)*(1-u)+(front?.pressure?.[i+1]||0)*u;
    return {x:mainBubble.x+38*Math.sin(t*1.72)+19*Math.sin(t*4.8)+offset,
      half:57.5+17.5*Math.sin(t*2.7+.3)};
  }
  function garrison(star,owner,front){
    if(!frontFactions.includes(owner))return owner;
    const point=worldPoint(star);
    if(regionName(point)!=='Main Bubble')return owner;
    if(distance(point,mainBubble)<neutralRadius)return 'independent';
    return front?.control?.[star.id]??frontFactions[point.x<frontLine(point.y,front).x?0:1];
  }
  function portController(star, owner, lawLevel) {
    if (lawLevel!=='regulated' || !['vane_krupp','independent'].includes(owner)) return owner;
    const { galaxy,sector } = address(star.id);
    const bubble = isMorrow(galaxy,sector) && regionName(worldPoint(star))==='Main Bubble';
    const roll = random('port-control-v1/'+star.id);
    if(bubble)return roll>=.9?'independent':garrison(star,'vane_krupp');
    return roll<.35?'vane_krupp':roll<.7?'freehold':'independent';
  }
  function siteRecord(star, subtype, ownerFaction, lawLevel, body) {
    ownerFaction = portController(star, ownerFaction, lawLevel);
    const [label,category,services,exports,imports] = siteDefinitions[subtype];
    return { id:star.id+'/'+subtype+(body?'/'+body.name:''),
      name:(body?orbitalName(star,body.name):star.name)+' '+label.split(' / ')[0], category, subtype, ownerFaction, lawLevel,
      services:splitList(services), exports:splitList(exports), imports:splitList(imports), ...(body ? {body:body.name} : {}) };
  }
  function settlementDensity(star) {
    const {galaxy,sector}=address(star.id);
    if(!isMorrow(galaxy,sector))return 1;
    const distanceToBubble=distance(worldPoint(star),mainBubble);
    const limit=Math.hypot(mainBubble.x,mainBubble.y)*1.1;
    if(distanceToBubble<=mainBubble.radius)return 1;
    return Math.max(0,1-(distanceToBubble-mainBubble.radius)/(limit-mainBubble.radius))**2;
  }
  function publicStation(seed, star) {
    if (!star) return null;
    if (activityZone(star)?.hidden) return null;
    const { galaxy,sector } = address(star.id);
    const zone = isMorrow(galaxy,sector) ? regionName(worldPoint(star)) : 'Fringes';
    const roll = salt => random(seed+'/'+star.id+'/station/'+salt);
    if (zone === 'Outer Void') return null;
    if (zone === 'Main Bubble') {
      if (!star.depot && roll('present') >= .24) return null;
      return siteRecord(star,star.depot?'fuel_depot':roll('type')<.72?'trade_concourse':'orbital_foundry','vane_krupp','regulated');
    }
    if (zone === 'Core & Inner Reach' || zone === 'Fringes') {
      if (roll('present') >= (star.depot?.78:.105)*settlementDensity(star)) return null;
      const type = roll('type');
      if (zone==='Fringes' && !star.depot && type<.14) return siteRecord(star,'reaver_bastion','iron_reavers','lawless');
      if (zone==='Fringes' && !star.depot && type<.46) return siteRecord(star,'freeport','pirates','lawless');
      if (type>.86) return siteRecord(star,'orbital_foundry','independent','lawless');
      return siteRecord(star,star.depot?'fuel_depot':'trade_concourse',type>.5?'vane_krupp':'independent',
        zone==='Fringes'?'lawless':'regulated');
    }
    const favorable = ['Neutron star','Pulsar','Magnetar'].includes(star.type) || localNebula(seed,galaxy,sector,star);
    if (roll('present') >= (favorable?.016:.0025)*settlementDensity(star)) return null;
    return siteRecord(star,roll('type')<.48?'freeport':'deep_drydock','independent','lawless');
  }
  function populatedSite(seed, star, planets) {
    if (activityZone(star)?.hidden) return null;
    const { galaxy,sector } = address(star.id);
    const zone = isMorrow(galaxy,sector) ? regionName(worldPoint(star)) : 'Fringes';
    const roll = random(seed+'/'+star.id+'/colony');
    if (!['Main Bubble','Core & Inner Reach','Fringes'].includes(zone)) return null;
    if (roll >= (zone==='Main Bubble'?.68:zone==='Fringes'?.08:.11)*settlementDensity(star)) return null;
    const body = planets.find(planet => ['Rocky','Ocean world','Earthlike world','Desert','Ice world','Eyeball world'].includes(planet.type));
    if (!body) return null;
    const subtype = zone==='Fringes'?'frontier_colony':
      zone==='Main Bubble' && body.type!=='Ice world' && roll<.28?'core_world':'agri_world';
    const owner = subtype==='core_world'||roll<.045?'vane_krupp':'independent';
    return siteRecord(star,subtype,owner,zone==='Fringes'?'lawless':'regulated',body);
  }
  function sitesAt(seed, star, revealHidden = false, front) {
    if(star.id===galacticCoreId)return [];
    const { galaxy,sector } = address(star.id);
    const zone = isMorrow(galaxy,sector) ? regionName(worldPoint(star)) : 'Fringes';
    if (activityZone(star)?.hidden) {
      const world=star.planets.find(planet=>['Ice world','Barren / Airless','Rocky'].includes(planet.type));
      return world && random(seed+'/'+star.id+'/hidden-enclave')<.12
        ? [siteRecord(star,'shadow_enclave','meridian_drift','hidden',world)] : [];
    }
    if (zone==='Outer Void') {
      const body = revealHidden && humanActivity(seed,star) && random(seed+'/'+star.id+'/abandoned-relay') < .12
        ? star.planets.find(planet=>landableBody(planet.type)) : null;
      return body ? [{...siteRecord(star,'listening_post','independent','hidden',body),name:orbitalName(star,body.name)+' Abandoned Relay'}] : [];
    }
    if (revealHidden && star.type==='Rogue system') {
      const refuge = star.planets.find(planet=>planet.type==='Ice world');
      return refuge ? [siteRecord(star,'shadow_enclave','meridian_drift','hidden',refuge)] : [];
    }
    const site = publicStation(seed,star);
    const colony = populatedSite(seed,star,star.planets);
    const sites = [site,colony].filter(Boolean);
    const density=settlementDensity(star);
    for (const planet of star.planets) {
      for (const moon of planet.moons||[]) {
        if(moon.diameterKm<300)continue;
        const chance=zone==='Main Bubble'?.045:zone==='Core & Inner Reach'?.016:zone==='Fringes'?.007:.002;
        const lunarRoll=random(seed+'/'+moon.id+'/lunar-site');
        if(lunarRoll>=chance*(zone==='Deep Dark'?1:density))continue;
        if(zone==='Deep Dark'){
          if(revealHidden)sites.push(siteRecord(star,'lunar_listening_post','meridian_drift','hidden',moon));
        }else{
          const subtype=['Ice moon','Ocean moon','Haze moon','Two-faced moon'].includes(moon.type)?'lunar_refinery':'lunar_settlement';
          const owner=zone==='Main Bubble'?'vane_krupp':'independent';
          sites.push(siteRecord(star,subtype,owner,zone==='Fringes'?'lawless':'regulated',moon));
        }
      }
      const chance = zone==='Main Bubble'?.23:zone==='Fringes'?.12:zone==='Deep Dark'?.012:.09;
      const roll = random(seed+'/'+star.id+'/'+planet.name+'/outpost');
      if (roll >= chance*(zone==='Deep Dark'?1:density)) continue;
      const type = planet.type;
      if (zone==='Deep Dark') {
        if (revealHidden && ['Barren / Airless','Ice world'].includes(type)) sites.push(siteRecord(star,'listening_post','meridian_drift','hidden',planet));
        continue;
      }
      if (zone==='Fringes' && ['Barren / Airless','Asteroid / Proto-belt','Debris field'].includes(type) && roll<.036) {
        sites.push(siteRecord(star,'smuggler_den','iron_reavers','lawless',planet));
      } else if (['Ocean world','Earthlike world','Eyeball world','Anomalous / Ruin','Toxic / Greenhouse'].includes(type)) {
        sites.push(siteRecord(star,'research_dome','independent','regulated',planet));
      } else if (['Ice world','Gas giant','Sub-Neptune'].includes(type)) {
        sites.push(siteRecord(star,'cryo_refinery','independent','regulated',planet));
      } else if (['Rocky','Barren / Airless','Volcanic / Magma','Desert','Carbon world'].includes(type)) {
        sites.push(siteRecord(star,'strip_mine',zone==='Main Bubble'?'vane_krupp':'independent',
          zone==='Fringes'?'lawless':'regulated',planet));
      }
    }
    if(front&&zone==='Main Bubble')for(const s of sites)s.ownerFaction=garrison(star,s.ownerFaction,front);
    return sites;
  }
  function portService(state, site, service) {
    if (!site || !['refuel','repair'].includes(service) || !site.services.includes(service)) return {error:'Port service unavailable.'};
    const reputation = state.factionReputation?.[site.ownerFaction] ?? 0;
    const cost = Math.max(1,(service==='repair'?5:4) - (reputation>=80?3:reputation>=50?2:reputation>=25?1:0));
    const error = reputation<=-25 ? 'This port refuses your transponder.' :
      state.scoop ? 'Finish fuel collection before using port services.' :
      service==='refuel' && state.fuel>=capacity(state) ? 'Fuel tank is full.' :
      service==='repair' && state.hullHP>=api.modules.stats(state).hull ? 'Hull is intact.' :
      api.logistics.components(state.cargo)[0]<cost ? 'Requires '+cost+' hull plates aboard.' : '';
    return {cost,error};
  }
  function nearbyRescueStops(state, system) {
    const { galaxy,sector } = address(system.id);
    const point = worldPoint(system);
    return visibleCatalog({...state,galaxy,sector},point,90,[point])
      .filter(star => star.id !== system.id)
      .sort((a,b) => distance(point,worldPoint(a))-distance(point,worldPoint(b)));
  }
  function nearestRescuePort(state, system, stops = nearbyRescueStops(state,system)) {
    for (const record of stops) {
      const station = publicStation(state.seed,record);
      if(station)station.ownerFaction=garrison(record,station.ownerFaction,state.warFront);
      if (station?.services.includes('passenger_dropoff') && (state.factionReputation?.[station.ownerFaction] ?? 0)>-25) return {record,site:station};
      const {galaxy,sector} = address(record.id);
      if (isMorrow(galaxy,sector) && ['Deep Dark','Outer Void'].includes(regionName(worldPoint(record)))) continue;
      const site = sitesAt(state.seed,generateSystem(state.seed,record),false,state.warFront)
        .find(entry => entry.category==='planetary_outpost' && entry.services.includes('passenger_dropoff') && (state.factionReputation?.[entry.ownerFaction] ?? 0)>-25);
      if (site) return {record,site};
    }
    return null;
  }
  function quickRescueTarget(state,group) {
    if(group.contract==='port')return null;
    if (!group.quickTarget || group.quickTarget===group.target) return null;
    const source=recordAt(state.seed,group.source);
    const quick=recordAt(state.seed,group.quickTarget);
    const full=recordAt(state.seed,group.target);
    return source && quick && full && navigationDistance(source,quick)<navigationDistance(source,full) ? quick.id : null;
  }
  function rescueGroup(state,system,signal) {
    const roll=random(state.seed+'/survivors/'+signal.id);
    const minimum=state.contract?.id==='rescue'&&state.contract.target===system.id || [1,4].includes(address(system.id).index)?1:0;
    const people=minimum?1+Math.floor(roll*3):Math.floor(roll*4);
    if(!people)return null;
    const nearby = nearbyRescueStops(state,system);
    const port = nearestRescuePort(state,system,nearby);
    const colonies = [];
    for (const star of nearby.slice(0,50)) {
      const colony = populatedSite(state.seed,star,generateSystem(state.seed,star).planets);
      if (colony) colonies.push({star,colony:{...colony,ownerFaction:garrison(star,colony.ownerFaction,state.warFront)}});
    }
    const alternate = port ? colonies.filter(entry => navigationDistance(system,entry.star)>navigationDistance(system,port.record)) : colonies;
    const homes = alternate.length ? alternate : colonies;
    const home = homes[Math.floor(random(state.seed+'/homeworld/'+signal.id)*homes.length)];
    const local=stateCatalog(state).filter(star=>star.id!==system.id&&distance(system,star)<=30);
    const reachable=local.filter(star=>navigationDistance(system,star)<=range(state));
    const choices=reachable.length?reachable:local;
    const fallback=choices[Math.floor(random(state.seed+'/rendezvous/'+signal.id)*choices.length)];
    const target=home?.star || fallback || port?.record;
    if(!target)return null;
    const quickPort = port && navigationDistance(system,port.record)<navigationDistance(system,target) ? port : null;
    return {id:signal.id,source:system.id,site:signal.site,target:target.id,name:target.name, people,
      ly:navigationDistance(system,target), faction:home?.colony.ownerFaction || 'independent', homeSite:home?.colony.name,
      quickTarget:quickPort?.record.id || null, quickSite:quickPort?.site.name, quickFaction:quickPort?.site.ownerFaction};
  }
  function changeStanding(state, amount, faction, reputation) {
    if (perk(state,'good-name')) { if (amount > 0) amount = Math.round(amount * 1.5); if (reputation > 0) reputation = Math.round(reputation * 1.5); }
    state.frontierStanding = Math.min(100,Math.max(0,(state.frontierStanding ?? 50)+amount));
    state.factionReputation ??= {};
    state.factionReputation[faction] = Math.min(100,Math.max(-100,(state.factionReputation[faction] || 0)+reputation));
  }
  function awardRescueMaterials(state, id, materials) {
    if (!api.logistics.cargoError(state,materials)) {
      api.logistics.addCargo(state,materials);
      return false;
    }
    state.cargoDrops[id] = (state.cargoDrops[id] || [0,0,0]).map((value,index) => value+materials[index]);
    return true;
  }
  function rescueLead(state, group) {
    if (random(state.seed+'/'+group.id+'/rescue-lead') >= 1-Math.pow(.94,group.people)) return null;
    const charts = Object.keys(specialCharts).filter(cell=>specialCharts[cell][0]!=='Rogue system');
    const cell = charts[Math.floor(random(state.seed+'/'+group.id+'/lead-location')*charts.length)];
    const record = recordAt(state.seed,'0:0:'+cell+':11');
    const point = worldPoint(record);
    return { system:record.id, name:record.name, x:Math.round(point.x), y:Math.round(point.y) };
  }
  const harvestProfiles = Object.freeze({
    gas_giant_skim: { name: 'Gas skimming', fuelPerMinute: 15 },
    main_sequence_siphon: { name: 'Corona tapping', fuelPerMinute: 30 },
    dead_star_core_siphon: { name: 'Core siphoning', fuelPerMinute: 120 },
    singularity_tap: { name: 'Singularity tapping', fuelPerMinute: 90 }
  });
  const hotStarClasses = ['O','B','A'];
  // Old giants that dredged up more carbon than oxygen: redder, and wrapped in soot.
  const carbonStar = star => star.type==='R Coronae Borealis'||star.type==='Red giant'&&random(star.id+'/spectral-class')<.36;
  const temperatureBand=t=>t>=30000?'O':t>=10000?'B':t>=7500?'A':t>=6000?'F':t>=5200?'G':t>=3800?'K':'M';
  const stellarClass = star => {
    if(stellarStages[star.type])return temperatureBand(stellarTemperatureValue(star))+' class · '+star.type;
    switch (star.type) {
      case 'Brown dwarf': return ['L','T','Y'][Math.floor(random(star.id + '/spectral-class') * 3)] + ' class · Brown dwarf';
      case 'Red supergiant': return 'M Ia/Ib · Red supergiant';
      case 'Blue supergiant': return 'O/B Ia+ · Blue supergiant';
      case 'Red giant': return carbonStar(star) ? 'C class · Carbon star' : 'M class · Red giant';
      case 'White star': return 'A class · White star';
      case 'Protostar': return star.nebulaHost==='Herbig–Haro jet nursery' ? 'Protostar · Herbig–Haro' : 'Protostar · T Tauri';
      case 'Blue giant':
        if(star.nebulaHost==='Emission')return 'O class';
        if(star.nebulaHost==='Reflection')return 'B class';
        return hotStarClasses[Math.floor(random(star.id + '/spectral-class') * hotStarClasses.length)] + ' class';
      case 'Yellow dwarf': return (random(star.id + '/spectral-class') < .25 ? 'F' : 'G') + ' class';
      case 'Red dwarf': return (!String(star.id).endsWith('/donor')&&random(star.id + '/spectral-class') < .20 ? 'K' : 'M') + ' class';
      default: return star.type;
    }
  };
  const spectralTemperatures={
    O:[31000,50000],B:[10500,30000],A:[7500,10000],F:[6100,7400],G:[5300,6000],
    K:[3850,5100],M:[2450,3800],L:[1300,2300],T:[500,1300],Y:[250,500],
  };
  const stellarTemperatures={
    'Orange giant':[3900,5000],'Red supergiant':[3350,4150],'Blue supergiant':[11500,42000],
    Protostar:[2900,5300],'Wolf–Rayet':[55000,200000],'White dwarf':[5000,35000],
    'Neutron star':[170000,1100000],Pulsar:[250000,1600000],Magnetar:[2000000,6500000],
    'Thorne–Żytkow object':[3150,4200],'Red giant':[2200,3100],'Nova star':[18000,70000],
  };

  function stellarTemperatureValue({id,type,coolRemnant,nebulaHost}){
    let bounds=stageProfile(type,nebulaHost)?.temperature;
    if(type==='Luminous blue variable'&&nebulaHost==='Emission')bounds=[22000,28000];
    if(!bounds){
      const spectral=stellarClass({id,type,nebulaHost}).match(/^([OBAFGKMLTY]) class/);
      bounds=nebulaHost==='Planetary'?[50000,150000]:coolRemnant?[3000,5000]:spectral?spectralTemperatures[spectral[1]]:stellarTemperatures[type];
    }
    if(!bounds)return null;
    const [min,max]=bounds, value=min+(max-min)*random(id+'/temperature');
    const step=value>=100000?10000:value>=10000?100:10;
    return Math.round(value/step)*step;
  }


  // Approximate subtypes for the survey display. Keep the existing survey
  // band and temperature rolls intact, including those on older charts.
  const subtypeKelvin={
    O:[null,null,49000,44900,42900,41400,39500,37100,35100,33300],
    B:[31400,26000,20600,17000,16400,15700,14500,14000,12300,10700],
    A:[9700,9300,8800,8600,8250,8100,7910,7760,7590,7400],
    F:[7220,7020,6820,6750,6670,6550,6350,6280,6180,6050],
    G:[5930,5860,5770,5720,5680,5660,5600,5550,5480,5380],
    K:[5270,5170,5100,4830,4600,4440,4300,4100,3990,3930],
    M:[3850,3660,3560,3430,3210,3060,2810,2680,2570,2380],
    L:[2300,2100,1960,1830,1700,1590,1490,1410,1350,1300],
    T:[1300,1240,1190,1140,1080,1000,880,750,640,520],
    Y:[490,390,300,250],
  };
  function stellarClassification(star){
    const type=star.type;
    switch(type){
      case 'Rogue system':return '';
      case 'Neutron star':return 'NS';
      case 'Pulsar':return 'PSR';
      case 'Magnetar':return 'Magnetar';
      case 'Binary black hole':case 'Accreting black hole':case 'Black hole':return 'BH';
      case 'Supermassive black hole':return 'SMBH';
      case 'Quasar':return 'QSO';
      case 'Light-Eater':return 'Inverted void star';
      case 'Mirror-Flare Pulsar':return 'Anomalous PSR';
    }
    const kelvin=stellarTemperatureValue(star);
    if(!kelvin)return type;
    if(type==='Wolf–Rayet'){
      // Synthetic wind composition. Hotter winds favour earlier subtypes.
      const wind=random(star.id+'/wr-wind');
      if(kelvin>=145000&&wind<.12)return kelvin>=180000?'WO2':'WO3';
      if(wind<.47)return 'WC'+Math.max(4,Math.min(9,Math.round(9-(kelvin-50000)/14000)));
      return 'WN'+Math.max(2,Math.min(7,Math.round(7-(kelvin-55000)/13000)));
    }
    if(type==='White dwarf'||type==='Nova star'||type==='Symbiotic binary'){
      // Synthetic atmospheres. Hydrogen-fed accretors use the DA sequence.
      const helium=type==='White dwarf'&&kelvin>=12000&&kelvin<30000&&random(star.id+'/wd-atmosphere')<.2;
      const index=50400/kelvin;
      return (kelvin<4500?'DC':helium?'DB':'DA')+(index<1?Math.round(index*10)/10:Math.round(index*2)/2);
    }
    const letter=stellarClass(star).match(/^([OBAFGKMLTY]) class/)?.[1]??
      temperatureBand(kelvin);
    const scale=subtypeKelvin[letter];
    let digit=scale.findIndex(Number.isFinite);
    for(let i=digit+1;i<scale.length;i++){
      if(Math.abs(kelvin-scale[i])<Math.abs(kelvin-scale[digit]))digit=i;
    }
    const code=letter+digit;
    switch(type){
      case 'Brown dwarf':return code;
      case 'Protostar':return code+' · '+(star.jetProtostar||star.nebulaHost==='Herbig–Haro jet nursery'?'Herbig–Haro':'T Tauri');
      case 'Subgiant':return code+' IV';
      case 'Orange giant':case 'Red clump':case 'Blue giant':case 'White giant':
      case 'Asymptotic giant':case 'Mira variable':case 'Born-again giant':return code+' III';
      case 'Red giant':return carbonStar(star)?'C-N III':code+' III';
      case 'Cepheid variable':return code+' Ib';
      case 'White supergiant':case 'Blue supergiant':case 'Red supergiant':return code+' Ia';
      case 'Thorne–Żytkow object':return code+' Ia · TŻO';
      case 'Hypergiant':return code+' Ia+';
      case 'Luminous blue variable':return code+' Ia+ · LBV';
      case 'R Coronae Borealis':return code+' I · R CrB';
      case 'Helium star':return 'He '+code;
      case 'Post-AGB star':return star.nebulaHost==='Planetary'?'O(H) · CSPN':code+' I';
      case 'Be star':return code+' Ve';
      default:return code+' V';
    }
  }
  function systemClassification(star){
    if(star.type==='Binary black hole')return 'BH + BH';
    const classes=[stellarClassification(star)];
    const donor=novaDonor(star);
    if(donor)classes.push(stellarClassification(donor));
    for(const [i,companion] of (star.companions??[]).entries()){
      classes.push(stellarClassification({...companion,id:star.id+'/companion/'+i}));
    }
    return classes.filter(Boolean).join(' + ');
  }

  function harvestKind(type) {
    if (giantBody(type)) return 'gas_giant_skim';
    if(stellarStages[type])return type==='Post-AGB star'||type==='Helium star'||type==='Symbiotic binary'?'dead_star_core_siphon':'main_sequence_siphon';
    if (['Blue giant','Yellow dwarf','Red dwarf','Orange giant','Red supergiant','Blue supergiant','Protostar','Thorne–Żytkow object','Red giant','White star'].includes(type)) return 'main_sequence_siphon';
    if (['White dwarf','Black dwarf','Wolf–Rayet','Nova star'].includes(type)) return 'dead_star_core_siphon';
    if (['Black hole','Supermassive black hole','Magnetar','Neutron star','Pulsar','Quasar','Accreting black hole','Binary black hole'].includes(type)) return 'singularity_tap';
    return null;
  }
  const fuelCollectionMethod = type => harvestProfiles[harvestKind(type)]?.name;
  const harvestStress = (type,tier) => type === 'Red supergiant' && tier === 1 ? 2 :
    type === 'Accreting black hole' ? 5 : type === 'Quasar' ? 4 : type === 'Nova star'||type==='Symbiotic binary' ? 2 : 0;
  function fuelSource(source, tier) {
    const kind = harvestKind(source.type);
    const rate = api.modules.specs.scoop[tier]?.harvestRates[kind];
    if (!rate) return null;
    const profile = harvestProfiles[kind];
    const sourceRate={
      Protostar:25,'Red giant':35,'Red supergiant':40,'Nova star':140,'Blue supergiant':50,'Thorne–Żytkow object':45,
      'Asymptotic giant':38,'Mira variable':40,'Born-again giant':42,'Cepheid variable':40,Hypergiant:55,
      'White supergiant':50,'Symbiotic binary':140,'Luminous blue variable':55,'R Coronae Borealis':40,
      'Binary black hole':105,'Supermassive black hole':120,'Accreting black hole':135,Quasar:150,
    }[source.type]??profile.fuelPerMinute;
    return {...source,method:profile.name,fuelPerMinute:sourceRate*rate,stress:harvestStress(source.type,tier)};
  }
  // Integrate the 12-second pulse rather than multiplying the entire elapsed
  // time by the current rate. A fading star cannot take fuel back out.
  const miraOmega=Math.PI/6, miraAmplitude=.35;
  const miraCycle=seconds=>Math.sin(seconds*miraOmega);
  const miraFlow=ms=>ms+1000*miraAmplitude*(1-Math.cos(ms*miraOmega/1000))/miraOmega;
  function fuelCollectionDuration(source,fuel){
    const needed=fuel*60000/source.fuelPerMinute;
    let end=Math.max(1,Math.ceil(needed));
    if(source.type!=='Mira variable'||!Number.isFinite(end))return end;
    // The integral's gain is bounded by the maximum of 1 - cos(phase).
    let start=Math.max(1,end-Math.ceil(2000*miraAmplitude/miraOmega));
    while(start<end){
      const middle=Math.floor((start+end)/2);
      if(miraFlow(middle)>=needed)end=middle;
      else start=middle+1;
    }
    return end;
  }
  function scoopFuelAt(state,now=Date.now()) {
    const job=state.scoop;
    if(!job||job.location!==state.location||!Number.isFinite(job.fuelAtStart))return state.fuel;
    const duration=Math.max(1,job.endsAt-job.startedAt);
    const ms=Math.max(0,Math.min(duration,now-job.startedAt));
    const elapsed=job.type==='Mira variable'?miraFlow(ms)/miraFlow(duration):ms/duration;
    return Math.min(capacity(state),Math.max(state.fuel,job.fuelAtStart+job.fuel*elapsed));
  }
  function advanceScoopFuel(state,now) {
    const job=state.scoop;
    if(!job||job.location!==state.location)return false;
    const legacy=!Number.isFinite(job.fuelAtStart);
    if(legacy)job.fuelAtStart=state.fuel;
    const fuel=Math.floor(scoopFuelAt(state,now));
    const changed=fuel!==state.fuel;
    state.fuel=fuel;
    return legacy||changed;
  }
  const heatCoolingRate=1.1;
  const coreLockTolerance=8;
  function coreFrequency(job,now){
    const t=Math.max(0,(now-job.startedAt)/1000);
    return 50+21*Math.sin(t*.32)+13*Math.sin(t*.53);
  }
  function thermalReading(state,now=Date.now()){
    const job=state.scoop,thermal=job?.thermal;
    if(!thermal){
      const recorded=state.thermal;
      const heat=recorded?Math.max(0,recorded.heat-heatCoolingRate*Math.max(0,now-recorded.at)/1000):0;
      return {heat,locked:Boolean(recorded?.locked&&heat>25)};
    }
    const until=Math.max(thermal.at,Math.min(now,job.endsAt));
    let heat=thermal.heat,ejectAt=null;
    if(thermal.mode!=='core'){
      const pulse=job.type==='Mira variable'?6*(1+miraCycle((until-job.startedAt)/1000)):0;
      const target=Math.max(heat,thermal.target+pulse);
      heat=target+(heat-target)*Math.exp(-(until-thermal.at)/(thermal.mode==='accretion'?3600:4700)*(thermal.calm||1));
    }else{
      const warmup=thermal.warmup??9000;
      const warmUntil=job.startedAt+warmup;
      const warmRate=Math.max(0,75-thermal.startHeat)*1000/warmup;
      let at=thermal.at;
      if(at<warmUntil){
        const warmEnd=Math.min(warmUntil,until);
        heat=Math.min(75,heat+warmRate*(warmEnd-at)/1000);
        at=warmEnd;
      }
      while(at<until&&ejectAt===null){
        const span=Math.min(200,until-at);
        const synced=Math.abs(thermal.frequency-coreFrequency(job,at+span/2))<=coreLockTolerance;
        const rate=synced?-2.4:(thermal.warmup?6:3.3)*(thermal.calm||1);
        const next=Math.max(75,heat+rate*span/1000);
        if(next>=95){
          ejectAt=at+(95-heat)/rate*1000;
          heat=95;
        }else heat=next;
        at+=span;
      }
    }
    const cooledSince=ejectAt??job.endsAt;
    if(now>cooledSince)heat=Math.max(0,heat-heatCoolingRate*(now-cooledSince)/1000);
    return {heat,locked:ejectAt!==null&&heat>25,ejectAt};
  }
  function advanceHarvest(state,now){
    const reading=thermalReading(state,now);
    const fuelChanged=advanceScoopFuel(state,reading.ejectAt??now);
    if(reading.ejectAt==null)return {fuelChanged};
    state.thermal={heat:95,at:reading.ejectAt,locked:true};
    state.scoop=null;
    const message='Emergency ejection at 95% heat. Cool to 25% before another stellar pass.';
    state.log=[{text:message,kind:'flight'},...state.log].slice(0,60);
    return {fuelChanged,ejected:message};
  }
  function rememberHarvestHeat(state,now){
    if(state.scoop?.thermal)state.thermal={heat:thermalReading(state,now).heat,at:now,locked:false};
  }
  function primaryFuelSource(system, tier) {
    return fuelSource({ id: 'primary', name: system.name + ' primary', type: system.type, rings: system.disk }, tier);
  }
  function accretingBlackHole(system){
    if(['Accreting black hole','Quasar','Binary black hole'].includes(system?.type))return true;
    return system?.type==='Supermassive black hole'&&(system.id==='0:0:520:0'||
      Boolean(system.companions?.length||system.planets?.some(body=>
        !['Asteroid / Proto-belt','Debris field'].includes(body.type))));
  }
  function harvestStellarObject(system,sourceId){
    if(sourceId==='primary')return system;
    if(sourceId==='compact-core'&&system.type==='Thorne–Żytkow object')
      return {id:system.id+'/compact-core',type:'Neutron star'};
    const match=/^companion-(\d+)$/.exec(sourceId);
    if(!match)return null;
    const index=Number(match[1]),companion=system.companions?.[index];
    return companion?{...companion,id:system.id+'/companion/'+index}:null;
  }
  function fuelSources(system, state) {
    const stats = state && api.modules.stats(state);
    const tier = state ? stats.scoop : 0;
    const { galaxy, sector } = address(system.id);
    const cloud = state ? localNebula(state.seed, galaxy, sector, system) : null;
    const collectionFactor = state ? stats.utilityFactor*(perk(state,'quick-scoop')?1.15:1)*nebulaEffects(cloud).fuelMult : 1;
    return [
      primaryFuelSource(system, tier),
      ...(system.companions??[]).map((body,index)=>fuelSource({
        id:'companion-'+index,
        name:system.name+' '+String.fromCharCode(66+index),
        type:body.type,
        rings:body.disk,
      },tier)),
      system.type === 'Thorne–Żytkow object' ? fuelSource({id:'compact-core',name:system.name+' compact core',type:'Neutron star'},tier) : null,
      ...system.planets.map(planet => giantBody(planet.type)
        ? fuelSource({ id: planet.name, name: planet.name, type: planet.type, rings: planet.rings }, tier) : null)
    ].filter(Boolean).map(source => collectionFactor!==1 ? {...source, fuelPerMinute: Math.round(source.fuelPerMinute * collectionFactor * 100) / 100} : source);
  }
  function signalBackdrop(seed, system, signal) {
    const planet = system.planets.find(body => body.name === signal.site);
    const [galaxy, sector] = system.id.split(':').map(Number);
    const cloud = localNebula(seed, galaxy, sector, system);
    if (planet && landableBody(planet.type)) return { setting: 'surface', body: planet };
    if (planet) return { setting: 'space', body: planet, cloud };
    const moon = system.planets.flatMap(body => body.moons ?? []).find(body => body.name === signal.site);
    if (moon) return { setting: 'space', cloud,
      body: { ...moon, type: { 'Ice moon': 'Ice world', 'Rocky moon': 'Rocky' }[moon.type] ?? moon.type } };
    const angle = random(seed + '/scene/' + signal.id) * Math.PI * 2;
    const radius = signal.site === 'Outer orbit' ? 5.7 : 2.3 + random(signal.id + '/radius') * 5;
    const location = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    const candidates = [{ name: system.name, type: system.type, rings: system.disk, primary: true, x: 0, y: 0 },
      ...system.planets.map((body, i) => ({
        ...body, x: Math.cos(body.phase) * (i + 2), y: Math.sin(body.phase) * (i + 2),
      }))];
    const nearest = candidates.reduce((a, b) => distance(location, b) < distance(location, a) ? b : a);
    return { setting: 'space', body: nearest, cloud };
  }
  const signalMode = signal => ['bio','rescue'].includes(signal.kind) ? 'echo' :
    ['wreck', 'cache','relay','wr_collector'].includes(signal.kind) ? 'triangulate' : 'reconstruct';
  const faintSignal = signal => ['beacon','echo','fossil','plerion_relay'].includes(signal.kind);
  const approachLimits = {
    rescue: {range:100, speed:32, hold:1},
    wreck: {range:92, speed:24, hold:1.35},
    derelict: {range:88, speed:18, hold:1.6}
  };
  // Resolve the target from this pilot's system. The flight reports only
  // its final telemetry, never the contact class, site or rewards.
  function investigationCheck(state,command,here) {
    if(state.interstice)return {error:'Leave In-Between before taking another flight action.'};
    if(state.battle)return {error:'Finish the engagement or disengage first.'};
    if(!surveys(state).includes(state.location))return {error:'Complete the system scan first.'};
    here ??= generateSystem(state.seed,originFor(state));
    if(here.id!==state.location)return {error:'Return to the contact system first.'};
    const signal=systemSignals(state.seed,here).find(item=>item.id===command.target);
    if(!signal||state.investigated?.includes(signal.id))return {error:'No new signal to investigate.'};
    if(signal.viaEcho){
      if(!state.echoTraces?.includes(signal.id))return {error:'Trace the light echo at the star first.'};
      if(!Object.hasOwn(command,'approach'))return {error:'Approach the wreck to recover its cargo.'};
    }
    if(faintSignal(signal)&&!state.faintScans?.includes(here.id))return {error:'Isolate the faint signal first.'};
    if(!Object.hasOwn(command,'approach')){
      if(String(command.proof)!==String(signalPuzzle(state.seed,signal).answer))return {error:'The signal is still unresolved. Try again.'};
      return {signal,here,mode:signalMode(signal)};
    }
    if(state.scoop||state.sortie||state.portDock||state.home?.docked||state.clanDocked)return {error:'Return to flight before approaching a contact.'};
    if(state.rescueOffers?.[signal.id])return {error:'Survivors are already waiting for your decision.'};
    const field=here.planets.some(body=>body.name===signal.site&&fieldBody(body.type));
    if(!['rescue','wreck'].includes(signal.kind)||(!field&&signal.site!=='Outer orbit'&&!signal.viaEcho))return {error:'This contact cannot be approached in space.'};
    const a=command.approach,limits=approachLimits[signal.kind];
    if(!a||typeof a!=='object'||Array.isArray(a)||![a.distance,a.speed,a.hold].every(v=>Number.isFinite(v)&&v>=0))
      return {error:'Invalid approach telemetry.'};
    if(a.distance>limits.range||a.speed>limits.speed||a.hold<limits.hold)return {error:'Move closer and hold your position at low relative speed.'};
    return {signal,here,mode:'approach'};
  }
  function spectrum(state, id, mode) {
    const roll = tag => random([state.seed, id, mode, tag].join('/'));
    const center = 12 + Math.floor(roll('center') * 77);
    const record = stateCatalog(state).find(star => star.id === id);
    const cloud = localNebula(state.seed, state.galaxy, state.sector, record);
    const decoy = center > 50 ? 17 : 83;
    const array=api.modules.stats(state).survey;
    const width = (mode === 'faint' ? 3 : 5)+array*(mode==='faint'?2:1);
    const strength = frequency => Math.max(0, Math.round(100 - Math.abs(center - frequency) *
      (mode === 'faint' ? 18 : 20)/width));
    const noise = cloud ? Math.max(.08, .9*nebulaEffects(cloud).scanNoise-array*.31) : 0;
    const bands = Array.from({ length: 26 }, (_, i) => {
      const peak = Math.exp(-(((i * 4 - center) / (width + 3)) ** 2) / 2);
      const dust = noise * Math.exp(-(((i * 4 - decoy) / 14) ** 2) / 2);
      return Math.min(100, Math.round((peak * .76 + dust + roll('noise' + i) * .12 + .08) * 100));
    });
    return { bands, strength, center, width };
  }
  function signalPuzzle(seed, signal) {
    const roll = tag => random(seed + '/signal/' + signal.id + '/' + tag);
    const mode = signalMode(signal);
    if (mode === 'triangulate') {
      const row = Math.floor(roll('row') * 5), column = Math.floor(roll('column') * 5);
      return { mode, row, diagonal: column - row, answer: row * 5 + column };
    }
    if (mode === 'echo') {
      const first = Math.floor(roll('bearing') * 8);
      const offset = ['Territorial', 'Patrol'].includes(signal.life) ? (roll('drift') < .5 ? -2 : 2) : signal.life === 'Complex' ? 1 : 0;
      const bearings = [first, (first + offset + 8) % 8];
      return { mode, bearings, answer: bearings.join(',') };
    }
    const scramble = (items, key) => [...items].sort((a, b) => roll(key + a) - roll(key + b));
    const symbols = scramble(['▲', '●', '■', '◆', '✚', '≋', '◉'], 'symbol');
    const strips = [0, 1, 2].map(index => symbols.slice(index * 2, index * 2 + 3));
    return { mode, strips, order: scramble([0, 1, 2], 'strip'), answer: '0,1,2' };
  }
  // The scanner always reaches past the jump drive: a bare scanner sees `margin` ly beyond jump range, and every
  // survey array in the bay adds its own range on top.
  const deepScanner = { margin: 10, testAccess: true, requiredTier: 2 };
  const deepScanRange = state => {
    const stats = api.modules.stats(state);
    return Math.round((stats.range + deepScanner.margin + (stats.surveyRange ?? 0)) * (perk(state,'long-eyes') ? 1.15 : 1));
  };
  const patrolSignal = star => ({ id: star.id + '/patrol', kind: 'bio', life: 'Patrol' });
  function deepQuote(state, target) {
    const here = originFor(state);
    const next = recordAt(state.seed,target);
    if (!chartable(state,next) || next.id === here.id) return 'Choose a nearby system.';
    if (surveys(state).includes(target) || state.deepScans?.[target]) return 'Primary already identified.';
    if (debugMode(state)) return '';
    const targetAddress=address(next.id);
    if(targetAddress.galaxy!==state.galaxy||targetAddress.sector!==state.sector)return 'Choose a system in this region.';
    if (!deepScanner.testAccess && (state.scannerTier ?? 0) < deepScanner.requiredTier) return 'Requires an upgraded Deep Scanner.';
    const range=deepScanRange(state);
    if (navigationDistance(here, next) > range) return 'Outside Deep Scan range (' + range + ' ly).';
    return '';
  }
  function deepPuzzle(seed, record) {
    const types = Object.keys(classes);
    const roll = tag => random(seed + '/deep/' + record.id + '/' + tag);
    const lines = type => {
      const i = types.indexOf(type);
      return [12 + (i % 4) * 8, 43 + (Math.floor(i / 4) % 3) * 8, 73 + (i % 3) * 8];
    };
    const pick = (items, key) => [...items].sort((a, b) => roll(key + a) - roll(key + b));
    const alternatives = pick(types.filter(type => type !== record.type), 'decoy').slice(0, 3);
    return { observed: lines(record.type), options: pick([record.type, ...alternatives], 'order').map(type => ({ type, lines: lines(type) })) };
  }
  const fuelFor = distance => Math.ceil(distance * 0.56) + 2;
  // Pilot career perks (career.js registers itself as api.career at load time).
  const perk = (state, id) => !!api.career?.has(state, id);
  const jumpFuel = (state, ly) => perk(state,'efficient-burns') ? Math.ceil(fuelFor(ly) * .9) : fuelFor(ly);
  const debugMode = state => state.debugMode ?? (state.debugJumps === true);
  const debugFuel = debugMode;
  const debugJumps = debugMode;
  const bookmarks = state => Array.isArray(state.bookmarks) ? state.bookmarks : [];
  function debugDestination(state, x, y) {
    if (!debugJumps(state) || !isMorrow(state.galaxy, state.sector)) return null;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > galaxyWidth / 2 || Math.abs(y) > galaxyHeight / 2) return null;
    const point = { x, y };
    let nearest = null, nearestDistance = Infinity;
    for (const star of visibleCatalog(state, point, revealRange, [point])) {
      const gap = distance(point, worldPoint(star));
      if (gap < nearestDistance) {
        nearest = star;
        nearestDistance = gap;
      }
    }
    return nearest;
  }
  function systemsNamed(seed, name) {
    const normalize = value => String(value).trim().replace(/\s+/g,' ').toLowerCase();
    const query = normalize(name);
    if (!query) return [];
    const tile = /^(?:anchorage (\d+)|[kmnvz](\d+)-\d+)$/.exec(query);
    if (tile) {
      const cell = Number(tile[1] ?? tile[2]);
      return cell > 0 && cell < frontierSide*frontierHeight
        ? catalog(seed,0,0,cell).filter(star => normalize(star.name)===query) : [];
    }
    // The base-36 suffix encodes the chart and cell. Verify the whole name after lookup.
    const cloudQuery=/^[a-z]+ [a-z]+ ([0-9a-z]+)$/.exec(query);
    if(cloudQuery){
      const code=parseInt(cloudQuery[1],36),size=frontierSide*frontierHeight;
      const chart=Math.floor(code/size),cell=code%size;
      if(cell&&chart<galaxies.length*sectors.length){
        const host=recordAt(seed,[Math.floor(chart/sectors.length),chart%sectors.length,cell,14].join(':'));
        if(host&&normalize(host.name)===query)return [host];
      }
    }
    const named = [...Object.keys(compactTestSystems),closeBinaryId].map(id => recordAt(seed,id));
    for (const cell of Object.keys(specialCharts)) {
      named.push(recordAt(seed,'0:0:'+cell+':11'));
    }
    for (const [galaxy] of galaxies.entries()) {
      for (const [sector] of sectors.entries()) named.push(...catalog(seed,galaxy,sector));
    }
    return named.filter(star => star && normalize(star.name)===query);
  }
  function jumpQuote(state, target, teleport = false) {
    if (teleport && !debugJumps(state)) return {error:'Enable Debug jumps before teleporting.'};
    const current = originFor(state);
    const next = recordAt(state.seed,target);
    if (!chartable(state,next) || current.id === target) return { error: 'Choose another system.' };
    const targetAddress=address(next.id);
    if(!teleport&&(targetAddress.galaxy!==state.galaxy||targetAddress.sector!==state.sector))return {error:'Use a regional jump link.'};
    const ly = navigationDistance(current, next);
    const fuel = debugJumps(state) || debugFuel(state) ? 0 : jumpFuel(state,ly);
    const error = !teleport&&(state.portDock||state.home?.docked) ? 'Take off before jumping.' :
      state.scoop ? 'Finish or cancel fuel collection before departure.' :
      !debugJumps(state) && !surveys(state).includes(target) && !Object.hasOwn(state.deepScans??{},target) ? 'Spectral Survey required before jumping.' :
      !debugJumps(state) && ly > range(state) ? 'Target outside jump range.' :
      state.fuel < fuel ? 'Insufficient fuel for this jump.' : '';
    return { ly, fuel, error };
  }
  function intersticeQuote(state,target=state.interstice?.target) {
    const current=state.interstice;
    const destination=recordAt(state.seed,target);
    if(!current||!chartable(state,destination))return {error:'The return vector is unavailable.'};
    const ly=distance(current,worldPoint(destination));
    // Signal sites keep the original return fare even if the ship took on freight.
    if(target===current.target)return {ly,fuel:current.site?.returnFuel??0};
    const addressOfTarget=address(target);
    if(!debugJumps(state)&&(addressOfTarget.galaxy!==state.galaxy||addressOfTarget.sector!==state.sector))
      return {error:'Choose a system in this chart.'};
    const fuel=jumpFuel(state,ly);
    const error=!debugJumps(state)&&!surveys(state).includes(target)&&!Object.hasOwn(state.deepScans??{},target)
      ? 'Spectral Survey required for a new exit vector.'
      : !debugJumps(state)&&ly>range(state) ? 'Outside jump range from here.'
      : state.fuel<fuel?'Insufficient fuel for this exit vector.':'';
    return {ly,fuel,error};
  }
  function route(state, direction) {
    if(state.portDock||state.home?.docked)return {error:'Take off before jumping.'};
    if (direction !== -1 && direction !== 1) return { error: 'Choose a neighboring chart.' };
    if (direction === 1) return { error: 'Intergalactic links are unavailable.' };
    const index = state.galaxy * sectors.length + state.sector + direction;
    const link = Math.min(index, state.galaxy * sectors.length + state.sector);
    const ly = [24, 43, 69, 82][((link % 4) + 4) % 4];
    const galaxy = Math.floor(index / sectors.length);
    const sector = index % sectors.length;
    const fuel = debugFuel(state) ? 0 : jumpFuel(state,ly);
    const error = (state.cell||0)!==0 ? 'Return to the original chart for regional links.' :
      index < 0 || galaxy >= galaxies.length ? 'No further chart in this direction.' :
      state.scoop ? 'Finish or cancel fuel collection before departure.' :
      !state.location.endsWith(':0') ? 'Depart from the chart depot.' :
      !debugJumps(state) && !surveys(state).includes(catalog(state.seed,galaxy,sector)[0].id) ? 'Survey the destination depot first.' :
      range(state) < ly ? 'Requires a drive with ' + ly + ' ly range.' :
      state.fuel < fuel ? 'Refuel at the depot.' : '';
    return { galaxy, sector, ly, fuel, error };
  }
  function buildQuote(state, tier) {
    const drive = drives[tier];
    if (!drive || tier !== Math.max(...state.fabricatedDrives) + 1) return 'Fabricate the preceding drive first.';
    const dock = api.logistics.fittingError(state);
    if (dock) return dock;
    if (tier > 1 && !api.logistics.availableItem(state,'modules')) return 'Fabricate a module chassis first.';
    if (surveys(state).filter(id => !id.endsWith(':0')).length < drive.clearance) return 'Survey ' + drive.clearance + ' field systems.';
    if (drive.cost.some((amount, i) => state.resources[i] < (perk(state,'workshop') ? Math.ceil(amount * .85) : amount))) return 'Gather the listed materials.';
    return '';
  }
  function act(state, command, now = Date.now(), intersticeRoll = false) {
    const stars = stateCatalog(state);
    const record = stars.find(star => star.id === state.location);
    const here = surveys(state).includes(record.id)&&['mine','faint','investigate','track','engage','scoop-start'].includes(command.type)
      ? generateSystem(state.seed, record) : record;
    const next = JSON.parse(JSON.stringify(state));
    const logistics = api.logistics;
    logistics.init(next);
    logistics.advance(next,now);
    next.fabricatedWeapons ??= [0];
    api.modules.sync(next);
    const harvest=advanceHarvest(next,now);
    if(harvest.ejected)return {state:next,message:harvest.ejected};
    next.hullHP??=next.battle?.hull??api.modules.stats(next).hull;
    next.victories ??= [];
    next.battle ??= null;
    next.surveyed ??= [...state.visited];
    next.investigated ??= [];
    next.deepScans ??= {};
    next.faintScans ??= [];
    next.patrolsTracked ??= [];

    let message, kind = 'flight', scanned;
    const fail = error => ({ error, state });
    if(next.interstice&&command.type!=='exit-interstice')return fail('Jump out before taking another flight action.');
    if (next.battle && !['retreat', 'ship-rename', 'debug-mode', 'debug-fuel', 'debug-jumps', 'bookmark-add', 'bookmark-remove'].includes(command.type)) {
      return fail('Finish the engagement or disengage first.');
    }
    if (command.type.startsWith('base-')) {
      const result = logistics.handle(next,command,now);
      if (result.error) return fail(result.error);
      next.log = [{ text: result.message, kind: 'flight' }, ...next.log].slice(0,60);
      return { state: next, message: result.message };
    }
    if (command.type==='power-route') {
      const result=api.modules.setRouting(next,command.routing);
      if(result.error)return fail(result.error);
      return {state:next,message:result.message};
    }
    if (command.type.startsWith('module-')) {
      const result=api.modules.apply(next,command);
      if(result.error)return fail(result.error);
      next.log=[{text:result.message,kind:'flight'},...next.log].slice(0,60);
      return {state:next,message:result.message};
    }
    if(command.type.startsWith('contract-')){
      const result=api.contracts.handle(next,command,now);
      if(result.error)return fail(result.error);
      next.log=[{text:result.message,kind:'flight'},...next.log].slice(0,60);
      return {state:next,message:result.message};
    }
    if (next.home && ['mine','investigate','scoop-start','engage'].includes(command.type)) next.home.docked = false;
    function arrive(target, fuel) {
      // Only record uninterrupted catalogue-to-catalogue legs for the chart and parallax.
      if(!state.interstice?.site){
        const recent = Array.isArray(next.recentJumps) ? next.recentJumps : [];
        next.recentJumps = [...recent.slice(-5), { from: next.location, to: target.id }];
      }
      next.fuel -= fuel;
      next.location = target.id;
      if (next.home) next.home.docked = false;
      const first = !next.visited.includes(target.id);
      if (first) next.visited.push(target.id);
      if (perk(next,'field-patch')) next.hullHP = Math.min(api.modules.stats(next).hull, (next.hullHP ?? 0) + Math.ceil(api.modules.stats(next).hull * .05));
      senseFaint(target);
      message = 'Arrived at ' + target.name + (surveys(next).includes(target.id) ? '.' : ' · scan pending.');
    }
    // Signal sense: faint interference shows from orbit in surveyed systems.
    function senseFaint(target, system) {
      if (!perk(next,'signal-sense') || !surveys(next).includes(target.id) || next.faintScans.includes(target.id)) return;
      if (systemSignals(next.seed,system || generateSystem(next.seed, target)).some(faintSignal)) next.faintScans.push(target.id);
    }
    function jumpTo(target,fuel,allowInterception){
      next.heading=jumpHeading(state.interstice||worldPoint(record),worldPoint(target),next.heading);
      if(intersticeRoll==='forced'||(allowInterception&&intersticeRoll)){
        const from=worldPoint(record),to=worldPoint(target);
        next.interstice={target:target.id,x:(from.x+to.x)/2,y:(from.y+to.y)/2};
        next.fuel-=fuel;
        if(next.home)next.home.docked=false;
        message='Jump interrupted. Arrived in In-Between.';
        return;
      }
      const {galaxy,sector,cell}=address(target.id);
      Object.assign(next,{galaxy,sector,cell});
      arrive(target,fuel);
    }
    switch (command.type) {
      case 'exit-interstice': {
        if(!next.interstice)return fail('You are not in In-Between.');
        const target=command.target||next.interstice.target;
        const quote=intersticeQuote(next,target);
        if(quote.error)return fail(quote.error);
        const destination=recordAt(next.seed,target);
        const site=next.interstice.site;
        if(site&&!site.outcome&&next.radio?.journal?.length)
          next.radio.journal[0].message='Left the source untouched. Its signal has gone silent.';
        delete next.interstice;
        jumpTo(destination,quote.fuel,false);
        break;
      }
      case 'port-service': {
        if (!surveys(next).includes(here.id)) return fail('Survey the system to locate port services.');
        const [service, siteId] = String(command.target).split('|');
        const revealed = (next.rescueIntel||[]).some(lead=>lead.system===here.id) || next.faintScans.includes(here.id);
        const site = sitesAt(next.seed, generateSystem(next.seed,record), revealed,next.warFront).find(entry=>entry.id===siteId);
        const quote = portService(next,site,service);
        if (quote.error) return fail(quote.error);
        logistics.adjustGood(next.cargo,0,-quote.cost);
        if (service==='refuel') { next.fuel = capacity(next); next.fuelled = true; }
        else next.hullHP = api.modules.stats(next).hull;
        message = (service==='refuel'?'Refueled':'Repaired hull')+' at '+site.name+' for '+quote.cost+' hull plates.';
        break;
      }
      case 'rescue-choice': {
        const [decision, signalId] = String(command.target).split('|');
        const offer = next.rescueOffers?.[signalId];
        if (!offer || offer.source!==here.id || next.investigated.includes(offer.id)) return fail('There is no survivor decision here.');
        if (decision!=='take' && decision!=='leave') return fail('Choose whether to take or leave the survivors.');
        if (decision==='take') {
          if (peopleAboard(next)+offer.people>api.modules.stats(next).people) return fail('Not enough passenger seats for these survivors.');
          next.passengerGroups.push(offer);
          message = 'Took aboard '+offer.people+(offer.people===1?' survivor.':' survivors.')+' Requested drop-off at '+offer.name+'.';
        } else {
          next.fuel = Math.min(capacity(next),next.fuel+3);
          const left = awardRescueMaterials(next,here.id,[2,0,0]);
          changeStanding(next,-6,offer.faction,-2);
          message = 'Left the survivors and stripped the pod’s emergency supplies. Frontier Standing fell by 6.' +
            (left?' Hull plates remain in recoverable cargo.':' Recovered 2 hull plates and up to 3 fuel.');
        }
        next.investigated.push(offer.id);
        delete next.rescueOffers[signalId];
        kind = 'discovery';
        break;
      }
      case 'passenger-drop': {
        const quick = command.target === 'quick';
        const groups=next.passengerGroups.filter(group=>group.contract!=='port'&&(quick ? quickRescueTarget(next,group)===here.id : group.target===here.id));
        if(!groups.length)return fail('No eligible survivor drop-off here.');
        if (quick && groups.some(group=>(next.factionReputation?.[group.quickFaction] ?? 0)<=-25)) return fail('This port refuses your transponder.');
        const people=groups.reduce((count,group)=>count+group.people,0);
        const reward = [0,0,0];
        const leads = [];
        let contractPaid=false;
        for (const group of groups) {
          reward[0] += quick ? 2+group.people : 5+group.people*3;
          reward[1] += quick ? 1+group.people : 3+group.people*2;
          changeStanding(next,quick?2:5,quick?(group.quickFaction||'independent'):(group.faction||'independent'),quick?2:8);
          if (!quick) {
            const bonus=api.contracts.rescueReward(next,group.source,now);
            if(bonus){
              bonus.forEach((amount,i)=>reward[i]+=amount);
              contractPaid=true;
            }
            const lead = rescueLead(next,group);
            if (lead && ![...(next.rescueIntel||[]),...leads].some(item=>item.system===lead.system)) leads.push(lead);
          }
        }
        if (leads.length) next.rescueIntel = [...(next.rescueIntel||[]),...leads].slice(-20);
        const left = awardRescueMaterials(next,here.id,reward);
        next.passengerGroups=next.passengerGroups.filter(group=>!groups.includes(group));
        message='Dropped off '+people+(people===1?' survivor':' survivors')+' at '+here.name+'. '+
          (left?'Reward held here as recoverable cargo: ':'Loaded into your hold: ')+
          reward.map((amount,i)=>amount?amount+' '+resources[i].toLowerCase():'').filter(Boolean).join(', ')+'.'+
          (contractPaid?' Search and rescue contract reward included.':'')+
          (leads.length?' Received a special-chart lead.':'');
        kind='discovery';
        break;
      }
      case 'mission-claim': {
        const mission=missions.find(entry=>entry.id===command.target);
        if(!mission||!next.home)return fail('Found a homebase to receive mission rewards.');
        next.missionClaims??=[];
        if(next.missionClaims.includes(mission.id))return fail('Already claimed.');
        if(mission.progress(next)<mission.goal)return fail('Complete this mission first.');
        next.missionClaims.push(mission.id);
        next.resources=next.resources.map((amount,i)=>amount+mission.reward[i]);
        message='Claimed '+mission.title+'. Supplies delivered to homebase.';
        kind='discovery';
        break;
      }
      case 'bookmark-add':
      case 'bookmark-remove': {
        const target = recordAt(state.seed,command.target);
        if (!target||command.type==='bookmark-add'&&!chartable(state,target)) return fail('Choose a system to bookmark.');
        const saved = bookmarks(next).filter(id=>id!==target.id);
        const adding = command.type==='bookmark-add';
        next.bookmarks = adding ? [...saved,target.id] : saved;
        return {state:next,message:adding ? 'Bookmarked '+target.name+'.' : 'Removed '+target.name+' from bookmarks.'};
      }
      case 'debug-mode':
      case 'debug-jumps':
      case 'debug-fuel':
        next.debugMode = !debugMode(state);
        next.debugJumps = next.debugFuel = next.debugMode;
        message = next.debugMode ? 'Debug mode ON.' : 'Debug mode OFF.';
        break;
      case 'jump':
      case 'debug-teleport': {
        const quote = jumpQuote(state, command.target, command.type==='debug-teleport');
        if (quote.error) return fail(quote.error);
        const target=recordAt(state.seed,command.target);
        jumpTo(target,quote.fuel,command.type==='jump');
        break;
      }
      case 'route': {
        const quote = route(state, command.direction);
        if (quote.error) return fail(quote.error);
        jumpTo(catalog(state.seed,quote.galaxy,quote.sector)[0],quote.fuel,true);
        break;
      }
      case 'scan': {
        if (surveys(next).includes(here.id)) return fail('This system is already surveyed.');
        const scan = spectrum(next, here.id, 'survey');
        if (!Number.isInteger(command.frequency) || Math.abs(command.frequency - scan.center) > scan.width) {
          return fail('No lock. Keep the tuner on the drifting signal until the lock reaches 100%.');
        }
        scanned=generateSystem(state.seed,record);
        next.surveyed.push(here.id);
        api.contracts.record(next,'survey',here.id,1);
        if(scanned.planets.some(body=>body.type==='Iron world'))api.contracts.record(next,'iron-survey',here.id,1);
        senseFaint(record, scanned);
        message = 'Survey complete at ' + here.name + ' · ' + here.type + '.';
        kind = rare.includes(here.type) || here.mass > 1e6 || systemSignals(next.seed,scanned).length ? 'discovery' : 'flight';
        break;
      }
      case 'trace-echo': {
        if(!surveys(next).includes(here.id))return fail('Complete the system scan first.');
        const wreck=echoWreck(next.seed,here);
        if(!wreck||wreck.id!==command.target||next.investigated.includes(wreck.id))return fail('No wreck to trace here.');
        next.echoTraces??=[];
        if(next.echoTraces.includes(wreck.id))return fail('Wreck already marked.');
        next.echoTraces.push(wreck.id);
        message='Light caught on a hull. Wreck marked in orbit at '+here.name+'.';
        kind='discovery';
        break;
      }
      case 'faint': {
        if (!surveys(next).includes(here.id)) return fail('Complete the system survey first.');
        if (next.faintScans.includes(here.id) || !systemSignals(next.seed,here).some(faintSignal)) return fail('No faint contacts to isolate.');
        const scan = spectrum(next, here.id, 'faint');
        if (!Number.isInteger(command.frequency) || Math.abs(command.frequency - scan.center) > scan.width) {
          return fail('No lock. Keep the tuner on the drifting signal until the lock reaches 100%.');
        }
        next.faintScans.push(here.id);
        message = 'Isolated faint signatures at ' + here.name + '.';
        kind = 'discovery';
        break;
      }
      case 'deep': {
        const error = deepQuote(state, command.target);
        if (error) return fail(error);
        const target = recordAt(state.seed,command.target);
        if (command.proof !== target.type) return fail('That reference does not match all three spectral lines.');
        next.deepScans[target.id] = target.type;
        message = 'Deep Scan classified ' + target.name + ' · ' + target.type + '.';
        kind = 'discovery';
        break;
      }
      case 'investigate': {
        const {signal,mode,error}=investigationCheck(state,command,here);
        if(error)return fail(error);
        if (signal.life === 'Territorial') {
          if (!next.cargo.goods[1]) return fail('A remote probe requires 1 optical glass aboard.');
          logistics.adjustGood(next.cargo,1,-1);
        }
        const group=signal.kind==='rescue'?rescueGroup(next,here,signal):null;
        if (group) {
          next.rescueOffers ??= {};
          if(mode==='approach')group.approached=true;
          next.rescueOffers[signal.id] = group;
          message = 'Survivors found. Choose whether to take them aboard or leave them.';
          kind = 'discovery';
          break;
        }
        const reward=perk(next,'rich-veins')?signal.reward.map(n=>n>0?Math.ceil(n*1.15):n):signal.reward;
        const cargoIssue=logistics.cargoError(next,reward);
        if(cargoIssue&&!group)return fail(cargoIssue);
        next.investigated.push(signal.id);
        if(!cargoIssue){
          logistics.addCargo(next,reward);
          if(reward[0]>0)api.contracts.record(next,'salvage',here.id,reward.reduce((sum,n)=>sum+n,0));
        }
        else next.cargoDrops[here.id]=(next.cargoDrops[here.id]||[0,0,0]).map((amount,i)=>amount+reward[i]);
        message = (group?'Rescued '+group.people+(group.people===1?' survivor':' survivors')+' · requested drop-off at '+group.name+'. ':
          signal.kind==='rescue'?'The capsule was empty. ':'')+ (cargoIssue?'Salvage remains at the site.':signal.name + ' at ' + orbitalName(here,signal.site) + ' · recovered ' +
          reward.map((amount, i) => amount ? amount + ' ' + resources[i].toLowerCase() : '').filter(Boolean).join(', ') + '.');
        kind = signal.kind === 'wreck' || signal.kind === 'cache' ? 'salvage' : 'discovery';
        break;
      }
      case 'refuel':
        if (next.scoop) return fail('Finish or cancel fuel collection first.');
        if (!logistics.docked(next) || state.fuel >= capacity(state)) return fail('Land at your homebase or request refueling from a docked port.');
        next.fuel = capacity(next);
        next.fuelled = true;
        message = 'Refueled at ' + here.name + '.';
        break;
      case 'scoop-start': {
        if (next.scoop) return fail('Fuel collection is already running.');
        if (!surveys(next).includes(here.id)) return fail('Survey the system before collecting fuel.');
        if (next.fuel >= capacity(next)) return fail('Fuel tank is full.');
        const source = fuelSources(here,next).find(item => item.id === command.target);
        if (!source) return fail('Choose a fuel source compatible with the installed scoop.');
        const method=fuelCollectionMethod(source.type);
        const core=method==='Core siphoning';
        const corona=method==='Corona tapping';
        const stellarSource=harvestStellarObject(here,source.id);
        const accretion=accretingBlackHole(stellarSource);
        const reading=thermalReading(next,now);
        if((core||corona||accretion)&&reading.locked)return fail('Heat lockout. Cool to 25% before another stellar pass.');
        if(core&&reading.heat>75)return fail('Cool to 75% before approaching the core.');
        const fuel=capacity(next)-next.fuel;
        const duration=fuelCollectionDuration(source,fuel);
        next.scoop = { location: here.id, sourceId: source.id, name: source.name, type: source.type, rings: source.rings, fuel,
          fuelAtStart:next.fuel,startedAt:now,endsAt:now+duration };
        if(accretion){
          next.scoop.thermal={mode:'accretion',heat:reading.heat,at:now,target:75};
        }else if(core||corona){
          const kelvin=stellarTemperatureValue(stellarSource)??5000;
          const relative=Math.max(0,Math.min(1,Math.log(kelvin/2450)/Math.log(50000/2450)));
          next.scoop.thermal={mode:core?'core':'corona',heat:reading.heat,startHeat:reading.heat,at:now,
            target:core?75:25+50*relative,frequency:50};
          if(core)next.scoop.thermal.warmup=2000;
        }
        if(next.scoop.thermal){
          // Below 1 the scoop warms slower: training helps, and so does cold gas. Hot clouds push it past 1.
          const calm=(perk(next,'heat-discipline')?.8:1)*nebulaEffects(localNebula(next.seed,next.galaxy,next.sector,here)).heatMult;
          if(calm!==1)next.scoop.thermal.calm=Number(calm.toFixed(3));
        }
        message = fuelCollectionMethod(source.type) + ' started at ' + orbitalName(here,source.name) + '.';
        break;
      }
      case 'scoop-tune': {
        const job=next.scoop;
        if(job?.thermal?.mode!=='core'||now>=job.endsAt)return fail('No active core frequency to tune.');
        if(!Number.isFinite(command.frequency)||command.frequency<0||command.frequency>100)return fail('Choose a frequency between 0 and 100.');
        job.thermal={...job.thermal,heat:thermalReading(next,now).heat,at:now,frequency:command.frequency};
        return {state:next};
      }
      case 'scoop-finish': {
        if (!next.scoop || next.scoop.location !== here.id || now < next.scoop.endsAt) return fail('Fuel collection is still running.');
        const recovered=next.fuel-next.scoop.fuelAtStart;
        if (recovered > 0) next.fuelled = true;
        message = fuelCollectionMethod(next.scoop.type) + ' recovered ' + recovered + ' fuel at ' + next.scoop.name + '.';
        const sourceType = next.scoop.type;
        const stress = harvestStress(sourceType, api.modules.stats(next).scoop);
        if (stress) {
          const damage = Math.min(Math.max(0,next.hullHP-1),stress);
          next.hullHP -= damage;
          if (damage) message += ' Harvest stress damaged the hull by ' + damage + '.';
        }
        if (['Accreting black hole','Quasar'].includes(sourceType)) {
          const alreadySampled = next.harvestSamples || [];
          const exotics = sourceType === 'Quasar' ? 5 :
            Number(random(next.seed + '/' + here.id + '/harvest-sample') < .30) * 2;
          if (!alreadySampled.includes(here.id) && (!exotics || !logistics.cargoError(next,[0,0,exotics]))) {
            next.harvestSamples = [...alreadySampled,here.id];
            if (exotics) {
              logistics.adjustGood(next.cargo,2,exotics);
              message += ' Recovered ' + exotics + ' flux coils.';
            }
          }
        }
        if (next.scoop.thermal && recovered > 0 && perk(next,'mother-lode') && random(next.seed + '/mother-lode/' + next.scoop.startedAt) < .15 && !logistics.cargoError(next,[0,0,2])) {
          logistics.adjustGood(next.cargo,2,2);
          message += ' Mother Lode: recovered 2 bonus flux coils.';
        }
        rememberHarvestHeat(next,now);
        next.scoop = null;
        break;
      }
      case 'scoop-cancel':
        if (!next.scoop) return fail('No active fuel collection to cancel.');
        {
          const job=next.scoop;
          const collected=next.fuel-job.fuelAtStart;
          const stress=harvestStress(job.type,api.modules.stats(next).scoop);
          const damage=Math.min(Math.max(0,next.hullHP-1),Math.ceil(stress*Math.max(0,collected)/job.fuel));
          next.hullHP-=damage;
          rememberHarvestHeat(next,now);
          next.scoop=null;
          message='Fuel collection stopped. Retained '+collected+' fuel.'+
            (damage?' Harvest stress damaged the hull by '+damage+'.':'');
        }
        break;
      case 'engage':
        if(next.weapon===null)return fail('Install a weapon before engaging.');
        if (next.scoop) return fail('Finish or cancel fuel collection before engaging.');
        if (!surveys(next).includes(here.id)) return fail('Complete the system scan first.');
        if (!here.encounter || next.victories.includes(here.id)) return fail('No hostile contact to engage.');
        if (!next.patrolsTracked.includes(here.id)) return fail('Track the patrol before engaging.');
        next.battle = { enemy: here.encounter, hp: opponents[here.encounter].hp, hull: next.hullHP,
          shield:api.modules.stats(next).shield, turn: 1, focused: false };
        message = 'Engaged a ' + here.encounter.toLowerCase() + ' patrol.';
        kind = 'combat';
        break;
      case 'track':
        if (!surveys(next).includes(here.id) || !here.encounter || next.patrolsTracked.includes(here.id)) {
          return fail('No new patrol to track.');
        }
        if (command.proof !== signalPuzzle(next.seed, patrolSignal(here)).answer) return fail('Both bearings need a clean lock.');
        next.patrolsTracked.push(here.id);
        message = 'Tracked a ' + here.encounter.toLowerCase() + ' patrol at ' + here.name + '.';
        kind = 'combat';
        break;
      case 'ship-rename': {
        const name=String(command.name??'').trim().replace(/\s+/g,' ');
        if(!/^[\p{L}\p{N} .'\-]{1,24}$/u.test(name))return fail('Ship names use 1–24 letters, digits, spaces, dots, dashes or apostrophes.');
        const entry=next.home?.ships?.find(ship=>ship.id===next.activeShip);
        if(entry)entry.name=name;
        next.shipName=name;
        message='Renamed the ship to '+name+'.';
        break;
      }
      case 'retreat':
        if (!next.battle) return fail('No active engagement.');
        next.hullHP=Math.max(1,next.battle.hull);
        next.battle = null;
        message = 'Disengaged. The patrol remains in the system.';
        kind = 'combat';
        break;
      default:
        return fail('Unknown command.');
    }
    next.log = [{ text: message, kind }, ...next.log].slice(0, 60);
    return { state: next, message, scanned };
  }
  // Flight school: a short guided chain for new pilots. Each step is read from state, so returning pilots keep their progress.
  const tutorial=[
    {id:'scan',title:'Survey Haven',hint:'On the star chart, drag the tuner to follow the drifting frequency. Stay inside the band until the lock reaches 100% to survey your current system; drifting out drops it back to 0%.',view:'chart',
      done:s=>surveys(s).length>0},
    {id:'jump',title:'Make your first jump',hint:'Pick a nearby system on the star chart and jump. Every jump burns fuel, so keep an eye on the gauge.',view:'chart',
      done:s=>s.visited.length>1},
    {id:'signal',title:'Investigate a signal',hint:'Survey a field system, then open one of its signals and solve the reading. Signals pay out materials.',view:'chart',
      done:s=>s.investigated.length>0},
    {id:'fuel',title:'Top up the tank',hint:'Collect fuel by skimming a star or gas giant in a surveyed system, or refuel at a depot or port.',view:'chart',
      done:s=>!!(s.fuelled||s.harvestSamples?.length)},
    {id:'home',title:'Found a homebase',hint:'Choose a landable planet in a surveyed system and found your homebase there. It stores materials and builds upgrades.',view:'chart',
      done:s=>!!s.home},
    {id:'unload',title:'Unload your cargo',hint:'Land at homebase and unload the hold. Materials in the hold are only useful once they are home.',view:'homebase',
      done:s=>(s.home?.delivered||0)>0},
    {id:'build',title:'Start a construction',hint:'In the homebase colony view, place a Factory or Parts depot next to the dock to start building.',view:'homebase',
      done:s=>!!s.home&&(Object.keys(s.home.buildings||{}).length>1||!!s.home.jobs?.construction)},
  ];
  const missions=[
    {id:'tutorial',title:'Flight school',detail:'Learn the basics: survey, jump, fuel, and set up a homebase.',goal:tutorial.length,reward:[20,12,2],
      progress:s=>tutorial.filter(step=>step.done(s)).length},
    {id:'home',title:'Break ground',detail:'Found a homebase on a surveyed, landable world.',goal:1,reward:[10,5,0],progress:s=>Number(!!s.home)},
    {id:'survey',title:'Chart the frontier',detail:'Survey three field systems. Public depots do not count.',goal:3,reward:[12,6,1],
      progress:s=>surveys(s).filter(id=>!id.endsWith(':0')).length},
    {id:'haul',title:'Bring it home',detail:'Deliver 30 new commodity units to your homebase. Returning warehouse stock does not count.',goal:30,reward:[12,8,0],progress:s=>s.home?.delivered||0},
    {id:'factory',title:'Build the workshop',detail:'Finish the Factory and fit a Veil Drive or better.',goal:2,reward:[18,10,2],
      progress:s=>Number(!!s.home?.buildings.factory)+Number(s.fabricatedDrives.some(tier=>tier>=1))},
    {id:'shield',title:'Hold the line',detail:'Absorb at least 8 damage in combat with a shield. Optional.',goal:8,reward:[16,8,3],
      progress:s=>s.shieldAbsorbed||0},
    {id:'trade',title:'Open a supply line',detail:'Deploy a trade depot and assign a ship to an unpaused route.',goal:1,reward:[24,16,4],
      progress:s=>Number(!!(s.home?.openedTrade||s.home?.routes.some(route=>!route.paused&&route.ships.length)))},
    {id:'vesper',title:'First light in Vesper',detail:'Reach Vesper and survey an arrival system.',goal:2,reward:[35,20,8],
      progress:s=>Number(s.visited.some(id=>id.startsWith('1:')))+Number(surveys(s).some(id=>id.startsWith('1:')))},
  ];
  const campaignComplete = state => ['trade','vesper'].every(id=>{
    const mission=missions.find(entry=>entry.id===id);
    return state.missionClaims?.includes(id)||mission.progress(state)>=mission.goal;
  });
  const api = { drives, tanks, weapons, opponents, planetTypes, bodyTypes, moonTypes, carbonStar, bodyFamilies, bodyRegionWeights, bodyWeights, giantBody, landableBody, preserveBodyCatalog, preserveAmmoniaCatalog, preserveEarthlikeCatalog, preserveRogueCatalog, preserveVarietyCatalog, preserveNebulaCatalog, preserveNebulaFinds, lifeChance, lifeTypes, signalTypes, nebulaTypes, nebulaEffects, nebulaEdge, regionalStarTypes, regionalStarOdds, surveys,missions,tutorial,campaignComplete,
    stellarStages,preserveStellarStages,preserveStellarFamilies,preserveStellarVariables,preserveStellarEnvironments,novaDonor,symbioticDonorTypes,miraCycle,eclipsePeriod,
    binaryKinds,binaryExample,preserveStellarBinaries,
    jumpFuel, spectrum, signalMode, signalPuzzle, faintSignal, fieldBody, orbitalName, orbitalNameAt, systemSignals, echoWreck, approachLimits, investigationCheck, patrolSignal, deepQuote, deepPuzzle, deepScanner, deepScanRange, catalog,stateCatalog,
    generateSystem,address,frontierSide,frontierHeight,originFor,recordAt,worldPoint,chartable,nearbyRogues,preserveRogueWorlds,
    compass,jumpHeading,navigationDistance,exploredOrigins,visibleCatalog,revealRange,primaryGalaxy,isMorrow,mainBubble,regionName,galacticStructure,
    activityZone,activityEncounter,withStellarDiameters,withPlanetaryBodies,dwarfPlanets,
    catalogCandidates,preserveCatalogSystems,catalogVersion,preserveHumanSignals,filterHumanSignals,
    scoopFuelAt,advanceScoopFuel,advanceHarvest,thermalReading,coreFrequency,coreLockTolerance,stellarTemperatureValue,stellarClassification,systemClassification,accretingBlackHole,harvestStellarObject,fuelSources, primaryFuelSource, fuelCollectionMethod, fuelCollectionDuration, stellarClass, harvestProfiles, signalBackdrop, localNebula, nebulaPatch, stellarDisk, ringOdds, diskOdds, debugMode, debugFuel, debugJumps, debugDestination,
    factions, density, capacity, range, galaxies, sectors, resources, classes, chart, create, currentChart,
    distance, jumpQuote, intersticeQuote, systemsNamed, bookmarks, route, buildQuote, act, random,peopleAboard,neutralRadius,frontFactions,frontLine,garrison,factionNames,siteDefinitions,sitesAt,publicStation,nearestRescuePort,quickRescueTarget,portService,changeStanding };
  if (typeof module === 'object') {
    api.logistics = require('./logistics.js')(api);
    api.modules = require('./modules.js')(api);
    api.contracts = require('./contracts.js')(api);
    api.planner = require('./planner.js')(api);
    module.exports = api;
  }
  else root.Frontier = api;
})(globalThis);





