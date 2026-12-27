// Personal Homebase v2 — Colony Tiers, Population, Pressure Domes, Planetary Terraforming & Single-System Colonization
// Works alongside engine.js & logistics.js without altering ENGINE_HASH.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory;
  } else {
    root.FrontierColony = factory(root.Frontier);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (F) {
  'use strict';

  // Eligible colonizable world types with distinct starting profiles & terraforming sinks
  const ELIGIBLE_WORLDS = {
    Rocky: {
      short: 'Add water and warm it up.',
      tracks: [
        { id: 'heat', name: 'Heat', start: 22 },
        { id: 'water', name: 'Water', start: 5 },
        { id: 'air', name: 'Air', start: 18 },
        { id: 'life', name: 'Life', start: 0 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Import Comet Ice',
          track: 'water',
          desc: 'Capture orbital ice to seed aquifers and meltwater basins.',
          cost: [90, 120, 0],
          fuel: 0,
          time: 12 * 60000,
          delta: { heat: 16, water: 30, air: 15, life: 5 },
        },
        {
          stage: 2,
          title: 'Orbital Thermal Mirrors',
          track: 'heat',
          desc: 'Warm the crust so surface water stays liquid across latitudes.',
          cost: [150, 95, 8],
          fuel: 6,
          time: 22 * 60000,
          delta: { heat: 32, water: 25, air: 20, life: 15 },
        },
        {
          stage: 3,
          title: 'Nitrogen–Oxygen Seeding',
          track: 'air',
          desc: 'Thicken the atmosphere until pressure domes can retract.',
          cost: [210, 175, 22],
          fuel: 0,
          time: 35 * 60000,
          delta: { heat: 20, water: 25, air: 32, life: 30 },
        },
        {
          stage: 4,
          title: 'Temperate Biosphere',
          track: 'life',
          desc: 'Establish self-sustaining forests, wetlands, and weather cycles.',
          cost: [280, 230, 48],
          fuel: 0,
          time: 50 * 60000,
          delta: { heat: 10, water: 15, air: 15, life: 50 },
        },
      ],
    },
    Desert: {
      short: 'Bring in water. It has the air and soil already.',
      tracks: [
        { id: 'heat', name: 'Heat', start: 78 },
        { id: 'water', name: 'Water', start: 4 },
        { id: 'air', name: 'Air', start: 64 },
        { id: 'life', name: 'Life', start: 10 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Deep Aquifer Condenser',
          track: 'water',
          desc: 'Import ice and tap subterranean basins to green the dry valleys.',
          cost: [85, 130, 0],
          fuel: 0,
          time: 12 * 60000,
          delta: { heat: 6, water: 32, air: 10, life: 15 },
        },
        {
          stage: 2,
          title: 'Inland Sea Basins',
          track: 'water',
          desc: 'Flood low salt flats to cool midday peaks and form rain clouds.',
          cost: [135, 155, 10],
          fuel: 0,
          time: 22 * 60000,
          delta: { heat: 8, water: 32, air: 12, life: 22 },
        },
        {
          stage: 3,
          title: 'Humidity & Cloud Cover',
          track: 'air',
          desc: 'Balance humidity and wind belts to end dust storms permanently.',
          cost: [200, 185, 24],
          fuel: 0,
          time: 35 * 60000,
          delta: { heat: 5, water: 20, air: 14, life: 25 },
        },
        {
          stage: 4,
          title: 'Continental Grasslands',
          track: 'life',
          desc: 'Spread drought-hardy flora into thriving savanna and coastal woods.',
          cost: [275, 245, 48],
          fuel: 0,
          time: 50 * 60000,
          delta: { heat: 3, water: 12, air: 0, life: 28 },
        },
      ],
    },
    'Ocean world': {
      short: 'It only needs land and a breathable mix.',
      tracks: [
        { id: 'land', name: 'Land', start: 8 },
        { id: 'air', name: 'Air', start: 28 },
        { id: 'heat', name: 'Heat', start: 68 },
        { id: 'life', name: 'Life', start: 24 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Seamount Land Reclamation',
          track: 'land',
          desc: 'Raise basalt shoals and seawalls using heavy bulk materials.',
          cost: [155, 65, 0],
          fuel: 0,
          time: 12 * 60000,
          delta: { land: 28, air: 12, heat: 8, life: 12 },
        },
        {
          stage: 2,
          title: 'Atmospheric Oxygenation',
          track: 'air',
          desc: 'Seed pelagic algae blooms to scrub CO2 and raise oxygen levels.',
          cost: [195, 105, 10],
          fuel: 0,
          time: 22 * 60000,
          delta: { land: 22, air: 28, heat: 10, life: 22 },
        },
        {
          stage: 3,
          title: 'Archipelago Shelving',
          track: 'land',
          desc: 'Stabilize wide continental islands above storm-surge height.',
          cost: [270, 130, 22],
          fuel: 0,
          time: 35 * 60000,
          delta: { land: 24, air: 20, heat: 8, life: 20 },
        },
        {
          stage: 4,
          title: 'Coastal Biosphere',
          track: 'life',
          desc: 'Colonize new islands with temperate forests and breathable trade winds.',
          cost: [320, 190, 48],
          fuel: 0,
          time: 50 * 60000,
          delta: { land: 18, air: 12, heat: 6, life: 22 },
        },
      ],
    },
    'Ice world': {
      short: 'Melt the ice and thicken the air.',
      tracks: [
        { id: 'heat', name: 'Heat', start: 4 },
        { id: 'water', name: 'Water', start: 34 },
        { id: 'air', name: 'Air', start: 10 },
        { id: 'life', name: 'Life', start: 0 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Geothermal Melt Bore',
          track: 'heat',
          desc: 'Burn reactor fuel and dark dust across glaciers to kick-start thaw.',
          cost: [105, 70, 0],
          fuel: 8,
          time: 12 * 60000,
          delta: { heat: 30, water: 22, air: 16, life: 4 },
        },
        {
          stage: 2,
          title: 'Greenhouse Vapor Blanket',
          track: 'air',
          desc: 'Trap melt vapor and nitrogen to thicken pressure and halt refreezing.',
          cost: [155, 110, 8],
          fuel: 10,
          time: 22 * 60000,
          delta: { heat: 28, water: 20, air: 28, life: 16 },
        },
        {
          stage: 3,
          title: 'Open-Sea Thaw & Breathable Air',
          track: 'heat',
          desc: 'Open equatorial seas and push air pressure above dome threshold.',
          cost: [215, 155, 22],
          fuel: 12,
          time: 35 * 60000,
          delta: { heat: 24, water: 16, air: 30, life: 32 },
        },
        {
          stage: 4,
          title: 'Boreal Biosphere',
          track: 'life',
          desc: 'Anchor tundra and coastal conifers into a stable temperate climate.',
          cost: [270, 225, 48],
          fuel: 8,
          time: 50 * 60000,
          delta: { heat: 14, water: 8, air: 16, life: 48 },
        },
      ],
    },
    'Ammonia terrestrial world': {
      short: 'Break the ammonia down, keep the continents.',
      tracks: [
        { id: 'air', name: 'Air', start: 6 },
        { id: 'water', name: 'Water', start: 30 },
        { id: 'heat', name: 'Heat', start: 36 },
        { id: 'life', name: 'Life', start: 0 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Catalytic Ammonia Cracking',
          track: 'air',
          desc: 'Split atmospheric NH3 into inert nitrogen and free hydrogen.',
          cost: [95, 115, 4],
          fuel: 0,
          time: 12 * 60000,
          delta: { air: 26, water: 16, heat: 16, life: 6 },
        },
        {
          stage: 2,
          title: 'Hydrosphere Neutralization',
          track: 'water',
          desc: 'Bind excess ammonia out of lakes so rainfall runs clean.',
          cost: [145, 150, 14],
          fuel: 0,
          time: 22 * 60000,
          delta: { air: 24, water: 24, heat: 18, life: 18 },
        },
        {
          stage: 3,
          title: 'Oxygenated Continental Skies',
          track: 'air',
          desc: 'Purge residual haze and build a breathable oxygen layer over the continents.',
          cost: [205, 190, 28],
          fuel: 0,
          time: 35 * 60000,
          delta: { air: 28, water: 18, heat: 18, life: 32 },
        },
        {
          stage: 4,
          title: 'Continental Ecology',
          track: 'life',
          desc: 'Populate the untouched continents with a resilient Earthlike biosphere.',
          cost: [265, 235, 52],
          fuel: 0,
          time: 50 * 60000,
          delta: { air: 16, water: 12, heat: 12, life: 44 },
        },
      ],
    },
    'Iron world': {
      short: 'Dense and dry. Needs air and water brought in, solid ground.',
      tracks: [
        { id: 'water', name: 'Water', start: 0 },
        { id: 'air', name: 'Air', start: 4 },
        { id: 'heat', name: 'Heat', start: 44 },
        { id: 'life', name: 'Life', start: 0 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Volatile Ice Bombardment',
          track: 'water',
          desc: 'Drop orbital ice freight onto iron basins to create the first seas.',
          cost: [100, 110, 0],
          fuel: 4,
          time: 12 * 60000,
          delta: { water: 28, air: 18, heat: 16, life: 5 },
        },
        {
          stage: 2,
          title: 'Magneto-Retained Atmosphere',
          track: 'air',
          desc: 'Use the iron core’s strong field to lock imported nitrogen and oxygen.',
          cost: [155, 140, 10],
          fuel: 4,
          time: 22 * 60000,
          delta: { water: 26, air: 28, heat: 16, life: 18 },
        },
        {
          stage: 3,
          title: 'Topsoil & Rain Cycle',
          track: 'water',
          desc: 'Seed crushed silicates and open-air weather across the metallic plains.',
          cost: [220, 175, 24],
          fuel: 4,
          time: 35 * 60000,
          delta: { water: 26, air: 30, heat: 14, life: 32 },
        },
        {
          stage: 4,
          title: 'High-Gravity Biosphere',
          track: 'life',
          desc: 'Establish dense root networks and lush lowlands on bedrock foundations.',
          cost: [280, 230, 48],
          fuel: 0,
          time: 50 * 60000,
          delta: { water: 20, air: 20, heat: 10, life: 45 },
        },
      ],
    },
    'Earthlike world': {
      short: 'Temperature and air control only.',
      tracks: [
        { id: 'heat', name: 'Climate', start: 68 },
        { id: 'air', name: 'Air Mix', start: 70 },
        { id: 'water', name: 'Hydro', start: 86 },
        { id: 'life', name: 'Biosphere', start: 66 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Thermal Band Calibration',
          track: 'heat',
          desc: 'Tune albedo reflectors and storm-dampening grids for urban comfort.',
          cost: [110, 105, 6],
          fuel: 0,
          time: 12 * 60000,
          delta: { heat: 12, air: 8, water: 5, life: 8 },
        },
        {
          stage: 2,
          title: 'Trace Gas & Pollen Scrubbing',
          track: 'air',
          desc: 'Balance oxygen partial pressure and filter native allergens.',
          cost: [160, 145, 16],
          fuel: 0,
          time: 22 * 60000,
          delta: { heat: 8, air: 10, water: 4, life: 10 },
        },
        {
          stage: 3,
          title: 'Hemispheric Weather Control',
          track: 'heat',
          desc: 'Harmonize jet streams and ocean currents for metropolitan density.',
          cost: [220, 185, 30],
          fuel: 0,
          time: 35 * 60000,
          delta: { heat: 7, air: 7, water: 3, life: 8 },
        },
        {
          stage: 4,
          title: 'Garden World Equilibrium',
          track: 'air',
          desc: 'Lock optimal breathable mix and climate stability across every continent.',
          cost: [275, 235, 52],
          fuel: 0,
          time: 50 * 60000,
          delta: { heat: 5, air: 5, water: 2, life: 8 },
        },
      ],
    },
    'Volcanic / Magma': {
      short: 'Quench the basalt crust and scrub sulfur skies.',
      tracks: [
        { id: 'heat', name: 'Cooling', start: 12 },
        { id: 'air', name: 'Air', start: 8 },
        { id: 'water', name: 'Water', start: 4 },
        { id: 'life', name: 'Life', start: 0 },
      ],
      stages: [
        {
          stage: 1,
          title: 'Basalt Crust Quenching',
          track: 'heat',
          desc: 'Divert geothermal heat sinks and orbital sunshades to crust active lava rifts.',
          cost: [110, 95, 4],
          fuel: 4,
          time: 12 * 60000,
          delta: { heat: 30, air: 16, water: 18, life: 4 },
        },
        {
          stage: 2,
          title: 'Sulfur Scrubber Towers',
          track: 'air',
          desc: 'Strip volcanic sulfur dioxide and seed nitrogen-oxygen circulation.',
          cost: [165, 130, 12],
          fuel: 0,
          time: 22 * 60000,
          delta: { heat: 26, air: 30, water: 22, life: 14 },
        },
        {
          stage: 3,
          title: 'Geothermal Condensation Seas',
          track: 'water',
          desc: 'Condense mineral-rich caldera lakes and bring surface pressure to breathable range.',
          cost: [225, 170, 26],
          fuel: 0,
          time: 35 * 60000,
          delta: { heat: 20, air: 28, water: 30, life: 30 },
        },
        {
          stage: 4,
          title: 'Ash-Loam Biosphere',
          track: 'life',
          desc: 'Turn mineral-rich volcanic soils into dense highland forests and terraced valleys.',
          cost: [285, 235, 50],
          fuel: 0,
          time: 50 * 60000,
          delta: { heat: 12, air: 18, water: 26, life: 52 },
        },
      ],
    },
  };

  // World-specific colony biome specializations (gives every biome meaningful industrial/civic identity)
  const BIOME_BONUSES = {
    Rocky: { label: 'Stable Bedrock', summary: '+10% Surface Mining Rig output', rigMult: 1.10 },
    Desert: { label: 'High Insolation', summary: '+25% Solar Array grid power', solarMult: 1.25 },
    'Ocean world': { label: 'Pelagic Abundance', summary: '+25% Water Plant & Bio-Dome growth', hydroGrowthMult: 1.25 },
    'Ice world': { label: 'Glacial Aquifers', summary: '+30% Water Plant growth · +10% optical glass from the Core Drill', waterGrowthMult: 1.30, drillCrystalMult: 1.10 },
    'Ammonia terrestrial world': { label: 'Catalytic Feedstock', summary: '+20% Atmosphere Processor terraforming speed', atmosSpeedMult: 1.20 },
    'Iron world': { label: 'Ferric Crust', summary: '+30% hull plates from the Surface Mining Rig', rigAlloyMult: 1.30 },
    'Volcanic / Magma': { label: 'Magma Thermal Core', summary: '+35% Geothermal Core Drill power & extraction', drillPowerMult: 1.35, drillExtractMult: 1.35 },
    'Earthlike world': { label: 'Native Biosphere', summary: '+20% colony population growth', popGrowthMult: 1.20 },
  };
  function biomeBonus(worldOrState) {
    const type = typeof worldOrState === 'string'
      ? worldOrState
      : (worldOrState?.home?.v2?.originalWorld || worldOrState?.home?.world);
    return BIOME_BONUSES[type] || null;
  }
  // What one level of a building really gives on this world: its own figure times the world's specialization.
  function powerPerLevel(state, id) {
    const b = biomeBonus(state);
    return Number(((buildingSpec(id)?.powerSupply || 0) * ((id === 'solar' ? b?.solarMult : id === 'drill' ? b?.drillPowerMult : 0) || 1)).toFixed(2));
  }
  function growthPerLevel(state, id) {
    const b = biomeBonus(state), water = id === 'waterplant';
    return Number(((buildingSpec(id)?.growthPerLvl || 0) * ((water && b?.waterGrowthMult) || 1) *
      (((water || id === 'hydroponics') && b?.hydroGrowthMult) || 1)).toFixed(2));
  }

  // Colony tiers — decided strictly by Population!
  // Each tier unlocks a larger plot ring & higher building level cap.
  const TIERS = [
    { tier: 1, name: 'Outpost', minPop: 0, cols: 12, rows: 9, maxLevel: 2, maxBuildingLevel: 2, ringOffset: [0, 0] },
    { tier: 2, name: 'Settlement', minPop: 120, cols: 14, rows: 11, maxLevel: 3, maxBuildingLevel: 3, ringOffset: [1, 1] },
    { tier: 3, name: 'Town', minPop: 350, cols: 16, rows: 13, maxLevel: 4, maxBuildingLevel: 4, ringOffset: [2, 2] },
    { tier: 4, name: 'City', minPop: 800, cols: 18, rows: 15, maxLevel: 5, maxBuildingLevel: 5, ringOffset: [3, 3] },
    { tier: 5, name: 'Metropolis', minPop: 1600, cols: 20, rows: 16, maxLevel: 6, maxBuildingLevel: 6, ringOffset: [4, 3] },
  ];

  // Habitability population ceiling per completed Terraforming stage (0..4)
  // Carefully tuned so each stage gates the next Colony Tier!
  const HABITABILITY_CAPS = [115, 340, 780, 1580, 2500];

  // All 12 core personal buildings dropped at Level 1 on founding (colony ship prefabs)
  const PREFAB_IDS = [
    'dock', 'habitat', 'power', 'factory', 'depot', 'refinery',
    'garage', 'shipyard', 'lab', 'scanner', 'trade', 'beacon',
  ];

  // 8 optional Colony Expansion Buildings constructible on open tiles & newly unlocked Tier rings
  const EXPANSION_IDS = [
    'solar', 'waterplant', 'atmos', 'hydroponics', 'rig', 'drill', 'shield', 'arcology',
  ];

  // Clan-only expansion buildings: the Orbital Defense Grid is a clan base's main raid defense.
  const CLAN_EXPANSION_IDS = ['turrets'];
  const PLOT_EXPANSION_IDS = [...EXPANSION_IDS, ...CLAN_EXPANSION_IDS];
  // A clan base (served through the clan proxy) carries clanId on its home record.
  const expansionIds = state => (state?.home?.clanId ? PLOT_EXPANSION_IDS : EXPANSION_IDS);

  const ALL_V2_IDS = [...PREFAB_IDS, ...PLOT_EXPANSION_IDS];

  // Clean 12×9 starter prefab layout centered around the 3×3 Landing Pad (4, 3) with zero overlaps!
  const STARTER_POSITIONS = {
    lab: [0, 0],       // 2×2 (0..1, 0..1)
    scanner: [2, 0],   // 2×2 (2..3, 0..1)
    habitat: [4, 0],   // 2×2 (4..5, 0..1) north of landing pad
    depot: [6, 0],     // 2×2 (6..7, 0..1)
    refinery: [8, 0],  // 2×2 (8..9, 0..1)
    beacon: [10, 0],   // 2×2 (10..11, 0..1)
    power: [1, 3],     // 2×2 (1..2, 3..4) west of landing pad
    dock: [4, 3],      // 3×3 (4..6, 3..5) center landing pad
    factory: [7, 2],   // 3×2 (7..9, 2..3) touching dock & depot & refinery
    trade: [7, 4],     // 2×2 (7..8, 4..5) touching dock & factory
    shipyard: [0, 6],  // 3×3 (0..2, 6..8) southwest
    garage: [4, 6],    // 3×2 (4..6, 6..7) south of landing pad
  };

  // Extra building definitions for Personal Homebase v2 (Habitat Dome + 8 Colony Expansion Buildings)
  const EXTRA_BUILDINGS = {
    turrets: {
      name: 'Orbital Defense Grid',
      info: 'Heavy AA and railgun batteries ringing the clan base. Adds +10 raid defense per level.',
      shortBenefit: '+10 raid defense per lvl',
      max: 6,
      minTier: 1,
      power: 2,
      clanOnly: true,
      base: [60, 30, 4],
      step: [40, 22, 4],
      time: 100 * 1000,
      footprint: [2, 2],
      synergies: ['power', 'shield'],
    },
    habitat: {
      name: 'Habitat Dome',
      info: 'Pressurized residential & life-support complex. Upgrading raises colony housing capacity and population growth speed.',
      shortBenefit: '+housing & pop growth',
      max: 6,
      minTier: 1,
      power: 1,
      base: [26, 20, 0],
      step: [22, 18, 3],
      time: 90 * 1000,
      footprint: [2, 2],
      synergies: ['power', 'dock', 'waterplant', 'hydroponics', 'arcology'],
    },
    solar: {
      name: 'Solar Array',
      info: 'High-efficiency photovoltaic collector field. Adds +5 clean grid power per level with zero grid draw.',
      shortBenefit: '+5 grid power / lvl',
      max: 6,
      minTier: 1,
      power: 0,
      powerSupply: 5,
      base: [20, 14, 0],
      step: [16, 12, 2],
      time: 75 * 1000,
      footprint: [2, 2],
      synergies: ['power', 'habitat', 'waterplant'],
    },
    waterplant: {
      name: 'Water & Ice Plant',
      info: 'Subsurface aquifer extractor and atmospheric condenser. Boosts life-support housing capacity and colony growth (+4 pop/min per level).',
      shortBenefit: '+housing & +4 pop/min per lvl',
      max: 6,
      minTier: 1,
      power: 1,
      housingTable: [0, 45, 95, 180, 310, 460, 640],
      growthPerLvl: 4,
      base: [24, 18, 0],
      step: [18, 16, 2],
      time: 80 * 1000,
      footprint: [2, 2],
      synergies: ['habitat', 'hydroponics', 'atmos', 'solar'],
    },
    atmos: {
      name: 'Atmosphere Processor',
      info: 'Catalytic gas scrubber and pressure generator. Adds air life-support housing, cuts terraforming timers (−10%/lvl), and reduces terraforming cost (−4%/lvl).',
      shortBenefit: '−10% terraform time · −4% cost · +air housing',
      max: 6,
      minTier: 1,
      power: 1,
      housingTable: [0, 35, 75, 145, 250, 370, 510],
      tfSpeedPerLvl: 0.10,
      tfCostPerLvl: 0.04,
      base: [32, 26, 0],
      step: [24, 20, 4],
      time: 95 * 1000,
      footprint: [2, 2],
      synergies: ['waterplant', 'power', 'lab', 'shield'],
    },
    hydroponics: {
      name: 'Bio-Dome Greenhouse',
      info: 'Closed-loop hydroponic gardens and oxygenating algae beds. Major housing capacity boost and +6 pop/min growth per level.',
      shortBenefit: '+housing & +6 pop/min per lvl',
      max: 6,
      minTier: 2,
      power: 1,
      housingTable: [0, 65, 135, 250, 420, 620, 860],
      growthPerLvl: 6,
      base: [36, 30, 2],
      step: [26, 22, 4],
      time: 100 * 1000,
      footprint: [2, 2],
      synergies: ['habitat', 'waterplant', 'arcology'],
    },
    rig: {
      name: 'Surface Mining Rig',
      info: 'Automated planetary ore harvester. Passively extracts Hull plates (+8/h) and Optical glass (+3/h) per level straight into colony stock, boosted by terraforming & links.',
      shortBenefit: '+8 hull plates/h · +3 optical glass/h per lvl',
      max: 6,
      minTier: 2,
      power: 1,
      extractPerLvl: [8, 3, 0],
      base: [42, 24, 0],
      step: [30, 18, 3],
      time: 105 * 1000,
      footprint: [2, 2],
      synergies: ['refinery', 'depot', 'drill'],
    },
    drill: {
      name: 'Geothermal Core Drill',
      info: 'Deep-crust thermal tap and rare-mineral bore. Adds +6 grid power, passively extracts Optical glass (+6/h) & Flux coils (+1.2/h), and speeds terraforming (−6%/lvl).',
      shortBenefit: '+6 grid · +6 crys/h · +1.2 exo/h · −6% tf time',
      max: 6,
      minTier: 3,
      power: 0,
      powerSupply: 6,
      extractPerLvl: [0, 6, 1.2],
      tfSpeedPerLvl: 0.06,
      base: [54, 42, 6],
      step: [38, 30, 6],
      time: 120 * 1000,
      footprint: [2, 2],
      synergies: ['power', 'rig', 'refinery'],
    },
    shield: {
      name: 'Climate Stabilizer',
      info: 'Electromagnetic weather and radiation dome. Raises your planet’s Habitability population ceiling by +40 colonists per level and adds +3 pop/min growth.',
      shortBenefit: '+40 habitability cap · +3 pop/min per lvl',
      max: 6,
      minTier: 3,
      power: 2,
      habCapPerLvl: 40,
      growthPerLvl: 3,
      base: [60, 52, 10],
      step: [42, 36, 8],
      time: 130 * 1000,
      footprint: [2, 2],
      synergies: ['habitat', 'atmos', 'arcology'],
    },
    arcology: {
      name: 'Civic Arcology',
      info: 'Monumental 3×3 tiered eco-spire housing hundreds of colonists with integrated transit, parks, and life support (+14 pop/min growth per level).',
      shortBenefit: 'Massive housing & +14 pop/min per lvl',
      max: 6,
      minTier: 4,
      power: 2,
      housingTable: [0, 190, 380, 620, 920, 1260, 1650],
      growthPerLvl: 14,
      base: [90, 75, 16],
      step: [60, 50, 12],
      time: 160 * 1000,
      footprint: [3, 3],
      synergies: ['habitat', 'hydroponics', 'dock', 'shield'],
    },
  };

  function worldProfile(type) {
    return ELIGIBLE_WORLDS[type] || null;
  }

  function isEligibleWorld(type) {
    return Boolean(ELIGIBLE_WORLDS[type]);
  }

  function eligibleWorldNames() {
    return Object.keys(ELIGIBLE_WORLDS);
  }

  function footprintOf(id) {
    if (EXTRA_BUILDINGS[id]) return EXTRA_BUILDINGS[id].footprint;
    return F.logistics?.footprints?.[id] || [2, 2];
  }

  function buildingSpec(id) {
    if (EXTRA_BUILDINGS[id]) return EXTRA_BUILDINGS[id];
    return F.logistics?.buildings?.[id] || null;
  }

  function synergiesOf(id) {
    if (EXTRA_BUILDINGS[id]?.synergies) return EXTRA_BUILDINGS[id].synergies;
    const base = F.logistics?.synergies?.[id] ? [...F.logistics.synergies[id]] : [];
    // Include reverse links from EXTRA_BUILDINGS so base buildings highlight touching new structures
    for (const [eid, spec] of Object.entries(EXTRA_BUILDINGS)) {
      if (spec.synergies?.includes(id) && !base.includes(eid)) base.push(eid);
    }
    return base;
  }

  function tierForPop(pop) {
    let cur = TIERS[0];
    for (const t of TIERS) {
      if (pop >= t.minPop) cur = t;
    }
    return cur;
  }

  function tierByNumber(num) {
    return TIERS.find(t => t.tier === num) || TIERS[0];
  }

  function nextTierForPop(pop) {
    const cur = tierForPop(pop);
    return TIERS.find(t => t.tier === cur.tier + 1) || null;
  }

  function createTracksForWorld(worldType) {
    const profile = worldProfile(worldType) || ELIGIBLE_WORLDS.Rocky;
    const tracks = {};
    for (const tr of profile.tracks) tracks[tr.id] = tr.start;
    return tracks;
  }

  function createColonyV2(worldType, now = Date.now(), existingBuildings = null) {
    const orig = worldProfile(worldType) ? worldType : 'Rocky';
    const levels = {};
    for (const id of PREFAB_IDS) {
      levels[id] = Math.max(1, existingBuildings?.[id] || 1);
    }
    const positions = {};
    for (const [id, pos] of Object.entries(STARTER_POSITIONS)) {
      positions[id] = [pos[0], pos[1]];
    }
    return {
      version: 2,
      originalWorld: orig,
      population: 40,
      lastPopAt: now,
      lastExtractAt: now,
      extractAcc: [0, 0, 0],
      tier: 1,
      tfStage: 0,
      tfJob: null,
      tracks: createTracksForWorld(orig),
      levels,
      positions,
      plot: { cols: TIERS[0].cols, rows: TIERS[0].rows },
      completed: false,
      completedAt: null,
    };
  }

  function positionsInvalid(v2) {
    if (!v2?.positions || !v2?.plot) return true;
    const rects = [];
    const ids = [...PREFAB_IDS, ...PLOT_EXPANSION_IDS.filter(id => (v2.levels?.[id] || 0) > 0)];
    for (const id of ids) {
      const pos = v2.positions[id];
      if (!Array.isArray(pos)) return true;
      const [w, h] = footprintOf(id);
      const [x, y] = pos;
      if (x < 0 || y < 0 || x + w > v2.plot.cols || y + h > v2.plot.rows) return true;
      for (const r of rects) {
        if (x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) return true;
      }
      rects.push({ x, y, w, h });
    }
    return false;
  }

  function findFreeSpot(cols, rows, rects, w, h) {
    for (let y = 0; y <= rows - h; y++) {
      for (let x = 0; x <= cols - w; x++) {
        const hit = rects.some(r => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y);
        if (!hit) return [x, y];
      }
    }
    return null;
  }

  function ensureV2(state, now = Date.now()) {
    const home = state?.home;
    if (!home) return null;
    if (!home.v2 || home.v2.version !== 2) {
      const worldType = worldProfile(home.world) ? home.world : 'Rocky';
      home.v2 = createColonyV2(worldType, now, home.buildings);
      // Preserve existing building levels >= 1 and sync structures so legacy & clan tabs work seamlessly
      home.buildings = home.buildings || {};
      for (const id of PREFAB_IDS) {
        if (id === 'habitat') continue;
        home.buildings[id] = Math.max(1, home.buildings[id] || 1);
        home.v2.levels[id] = Math.max(home.v2.levels[id] || 1, home.buildings[id]);
      }
      // Preserve any already-built expansion facilities (e.g. clan rig, drill, atmos, shield) and place them on open tiles
      const placedRects = PREFAB_IDS.map(id => {
        const [px, py] = home.v2.positions[id] || [0, 0];
        const [w, h] = footprintOf(id);
        return { x: px, y: py, w, h };
      });
      for (const id of PLOT_EXPANSION_IDS) {
        const legacyLvl = home.buildings[id] || 0;
        if (legacyLvl <= 0) continue;
        home.v2.levels[id] = Math.max(home.v2.levels[id] || 0, legacyLvl);
        if (!Array.isArray(home.v2.positions[id])) {
          const [w, h] = footprintOf(id);
          const spot = findFreeSpot(home.v2.plot.cols, home.v2.plot.rows, placedRects, w, h);
          if (spot) {
            home.v2.positions[id] = spot;
            placedRects.push({ x: spot[0], y: spot[1], w, h });
          }
        }
      }
      home.plot = { cols: home.v2.plot.cols, rows: home.v2.plot.rows };
      home.layout = {};
      for (const id of [...PREFAB_IDS, ...PLOT_EXPANSION_IDS]) {
        if (id === 'habitat' || !(home.v2.levels[id] > 0) || !Array.isArray(home.v2.positions[id])) continue;
        home.layout[id] = [...home.v2.positions[id]];
      }
    } else if (positionsInvalid(home.v2)) {
      // Auto-heal any overlapping or out-of-bounds coordinates while keeping built expansion structures
      const ox = Math.floor((home.v2.plot.cols - TIERS[0].cols) / 2);
      const oy = Math.floor((home.v2.plot.rows - TIERS[0].rows) / 2);
      const prevPos = { ...(home.v2.positions || {}) };
      home.v2.positions = {};
      home.layout = home.layout || {};
      const rects = [];
      for (const id of PREFAB_IDS) {
        const base = STARTER_POSITIONS[id] || [0, 0];
        const px = base[0] + Math.max(0, ox);
        const py = base[1] + Math.max(0, oy);
        const [w, h] = footprintOf(id);
        home.v2.positions[id] = [px, py];
        rects.push({ x: px, y: py, w, h });
        if (id !== 'habitat') home.layout[id] = [px, py];
      }
      for (const id of PLOT_EXPANSION_IDS) {
        if (!(home.v2.levels?.[id] > 0)) continue;
        const [w, h] = footprintOf(id);
        const old = prevPos[id];
        let spot = null;
        if (Array.isArray(old) && old[0] >= 0 && old[1] >= 0 && old[0] + w <= home.v2.plot.cols && old[1] + h <= home.v2.plot.rows &&
          !rects.some(r => old[0] < r.x + r.w && old[0] + w > r.x && old[1] < r.y + r.h && old[1] + h > r.y)) {
          spot = [old[0], old[1]];
        } else {
          spot = findFreeSpot(home.v2.plot.cols, home.v2.plot.rows, rects, w, h);
        }
        if (spot) {
          home.v2.positions[id] = spot;
          rects.push({ x: spot[0], y: spot[1], w, h });
        }
      }
    }
    if (!Array.isArray(home.v2.extractAcc)) home.v2.extractAcc = [0, 0, 0];
    if (!home.v2.lastExtractAt) home.v2.lastExtractAt = now;
    if (Array.isArray(home.stock) || !home.stock || typeof home.stock !== 'object') {
      home.stock = {};
    }
    if (!Array.isArray(home.colonies)) {
      home.colonies = [];
    }
    // Clan bases converted before the Defense Grid joined the v2 plot keep their legacy grid level and get a spot for it.
    if (home.clanId) {
      for (const id of CLAN_EXPANSION_IDS) {
        const legacyLvl = home.buildings?.[id] || 0;
        if (legacyLvl <= (home.v2.levels[id] || 0)) continue;
        home.v2.levels[id] = legacyLvl;
        if (!Array.isArray(home.v2.positions[id])) {
          const rects = Object.entries(home.v2.positions).filter(([other, pos]) => other !== id && Array.isArray(pos) &&
            (PREFAB_IDS.includes(other) || (home.v2.levels[other] || 0) > 0)).map(([other, [x, y]]) => {
            const [ow, oh] = footprintOf(other);
            return { x, y, w: ow, h: oh };
          });
          const [w, h] = footprintOf(id);
          const spot = findFreeSpot(home.v2.plot.cols, home.v2.plot.rows, rects, w, h);
          if (spot) {
            home.v2.positions[id] = spot;
            home.layout = home.layout || {};
            home.layout[id] = [...spot];
          }
        }
      }
    }
    return home.v2;
  }

  function levelOf(state, id) {
    const v2 = state?.home?.v2;
    if (v2?.levels?.[id] != null) return v2.levels[id];
    if (PLOT_EXPANSION_IDS.includes(id)) return 0;
    if (id === 'habitat') return 1;
    return state?.home?.buildings?.[id] || 0;
  }

  function isBuilt(state, id) {
    return levelOf(state, id) > 0;
  }

  // Housing & life support capacity — driven by Habitat Dome, Power Plant, Colony Expansion life-support buildings & infrastructure
  function housingCapacity(state) {
    const v2 = state?.home?.v2;
    if (!v2) return 90;
    const hab = levelOf(state, 'habitat');
    const pow = levelOf(state, 'power');
    const support = ['factory', 'refinery', 'lab', 'depot', 'dock'].reduce((sum, id) => sum + Math.max(0, levelOf(state, id) - 1), 0);
    const habTable = [0, 70, 145, 360, 820, 1550, 2350];
    const powTable = [0, 20, 45, 100, 190, 320, 500];
    let total = (habTable[Math.min(6, hab)] || 70) + (powTable[Math.min(6, pow)] || 20) + support * 24;
    for (const id of EXPANSION_IDS) {
      const spec = EXTRA_BUILDINGS[id];
      const lvl = levelOf(state, id);
      if (lvl > 0 && Array.isArray(spec?.housingTable)) {
        total += spec.housingTable[Math.min(6, lvl)] || 0;
      }
    }
    return total;
  }

  function baseHabitabilityCap(stage = 0) {
    return HABITABILITY_CAPS[Math.max(0, Math.min(HABITABILITY_CAPS.length - 1, stage || 0))];
  }

  function shieldHabitabilityBonus(v2) {
    const lvl = v2?.levels?.shield || 0;
    return lvl * (EXTRA_BUILDINGS.shield.habCapPerLvl || 40);
  }

  function habitabilityCap(v2) {
    if (!v2) return HABITABILITY_CAPS[0];
    return baseHabitabilityCap(v2.tfStage || 0) + shieldHabitabilityBonus(v2);
  }

  function effectivePopCap(state) {
    const v2 = state?.home?.v2;
    if (!v2) return 90;
    return Math.min(housingCapacity(state), habitabilityCap(v2));
  }

  function growthRatePerMin(state) {
    const v2 = state?.home?.v2;
    if (!v2) return 0;
    const cap = effectivePopCap(state);
    if (v2.population >= cap) return 0;
    const hab = levelOf(state, 'habitat');
    let bonus = 0;
    for (const id of EXPANSION_IDS) bonus += Math.max(0, levelOf(state, id)) * growthPerLevel(state, id);
    const base = 8 + hab * 6 + (v2.tfStage || 0) * 5 + bonus;
    return Math.round(base * (biomeBonus(state)?.popGrowthMult || 1) * 10) / 10;
  }

  function gridStats(state) {
    const v2 = state?.home?.v2;
    if (!v2) return F.logistics.grid(state);
    const pow = levelOf(state, 'power');
    let supply = 8 + pow * 8;
    const dysonStage = state?.home?.dyson?.stage || 0;
    if (dysonStage >= 2) supply += 20;
    else if (dysonStage >= 1) supply += 10;
    let draw = 0;
    for (const id of ALL_V2_IDS) {
      const lvl = levelOf(state, id);
      if (lvl <= 0 || id === 'power') continue;
      const spec = buildingSpec(id);
      if (spec?.powerSupply) supply += Math.round(powerPerLevel(state, id) * lvl);
      if (spec?.power) draw += spec.power * lvl;
    }
    return { draw, supply };
  }

  function layoutOf(state) {
    const home = state?.home;
    if (!home) return [];
    const v2 = ensureV2(state);
    const items = [];
    for (const id of PREFAB_IDS) {
      const pos = v2.positions[id] || STARTER_POSITIONS[id] || [0, 0];
      const [w, h] = footprintOf(id);
      items.push({ id, x: pos[0], y: pos[1], w, h, level: levelOf(state, id) });
    }
    for (const id of PLOT_EXPANSION_IDS) {
      const lvl = levelOf(state, id);
      const pos = v2.positions[id];
      if (lvl > 0 && Array.isArray(pos)) {
        const [w, h] = footprintOf(id);
        items.push({ id, x: pos[0], y: pos[1], w, h, level: lvl });
      }
    }
    const job = home.jobs?.construction;
    if (job && job.v2Build && PLOT_EXPANSION_IDS.includes(job.id) && !items.some(a => a.id === job.id) && Number.isFinite(job.x) && Number.isFinite(job.y)) {
      const [w, h] = footprintOf(job.id);
      items.push({ id: job.id, x: job.x, y: job.y, w, h, level: 0 });
    }
    return items;
  }

  function linksOf(state, id) {
    const partners = synergiesOf(id);
    if (!partners.length) return [];
    const areas = layoutOf(state);
    const self = areas.find(a => a.id === id);
    if (!self) return [];
    const touching = [];
    for (const other of areas) {
      if (other.id === id || !partners.includes(other.id)) continue;
      const tx = (self.x + self.w === other.x || other.x + other.w === self.x) && self.y < other.y + other.h && other.y < self.y + self.h;
      const ty = (self.y + self.h === other.y || other.y + other.h === self.y) && self.x < other.x + other.w && other.x < self.x + self.w;
      if (tx || ty) touching.push(other.id);
    }
    return touching;
  }

  function terraformModifiers(state) {
    const atmosLvl = levelOf(state, 'atmos');
    const drillLvl = levelOf(state, 'drill');
    const b = biomeBonus(state);
    const atmosBoost = b?.atmosSpeedMult || 1;
    const speedDiscount = Math.min(0.55, atmosLvl * (EXTRA_BUILDINGS.atmos.tfSpeedPerLvl || 0.10) * atmosBoost + drillLvl * (EXTRA_BUILDINGS.drill.tfSpeedPerLvl || 0.06));
    const costDiscount = Math.min(0.24, atmosLvl * (EXTRA_BUILDINGS.atmos.tfCostPerLvl || 0.04));
    return { speedDiscount, costDiscount };
  }

  function effectiveTerraformCost(state, stageDef) {
    if (!stageDef) return [0, 0, 0];
    const { costDiscount } = terraformModifiers(state);
    return stageDef.cost.map(v => v > 0 ? Math.max(1, Math.round(v * (1 - costDiscount))) : 0);
  }

  function effectiveTerraformTime(state, stageDef) {
    if (!stageDef) return 0;
    if (F.debugMode(state)) return 0;
    const { speedDiscount } = terraformModifiers(state);
    return Math.max(60000, Math.round(stageDef.time * (1 - speedDiscount)));
  }

  function biomeExtractMult(state, id, resourceIndex) {
    const b = biomeBonus(state);
    if (!b) return 1;
    let m = 1;
    if (id === 'rig') {
      if (b.rigMult) m *= b.rigMult;
      if (resourceIndex === 0 && b.rigAlloyMult) m *= b.rigAlloyMult;
    } else if (id === 'drill') {
      if (b.drillExtractMult) m *= b.drillExtractMult;
      if (resourceIndex === 1 && b.drillCrystalMult) m *= b.drillCrystalMult;
    }
    return m;
  }

  function extractionRatesPerHour(state) {
    const v2 = state?.home?.v2;
    if (!v2) return [0, 0, 0];
    const tfMul = 1 + 0.25 * (v2.tfStage || 0);
    const rates = [0, 0, 0];
    for (const id of ['rig', 'drill']) {
      const lvl = levelOf(state, id);
      const spec = EXTRA_BUILDINGS[id];
      if (lvl <= 0 || !spec?.extractPerLvl) continue;
      const linkMul = 1 + 0.10 * linksOf(state, id).length;
      for (let i = 0; i < 3; i++) {
        rates[i] += spec.extractPerLvl[i] * lvl * tfMul * linkMul * biomeExtractMult(state, id, i);
      }
    }
    return rates.map(v => Math.round(v * 100) / 100);
  }

  function facilityExtractionRate(state, id) {
    const v2 = state?.home?.v2;
    const spec = EXTRA_BUILDINGS[id];
    const lvl = levelOf(state, id);
    if (!v2 || !spec?.extractPerLvl || lvl <= 0) return [0, 0, 0];
    const tfMul = 1 + 0.25 * (v2.tfStage || 0);
    const linkMul = 1 + 0.10 * linksOf(state, id).length;
    return spec.extractPerLvl.map((v, i) => Math.round(v * lvl * tfMul * linkMul * biomeExtractMult(state, id, i) * 10) / 10);
  }

  // Expand plot rings cleanly while keeping ALL placed facilities (prefabs + expansions) centered!
  function syncPlotToTier(home, newTierObj) {
    const v2 = home.v2;
    const oldCols = v2.plot.cols;
    const oldRows = v2.plot.rows;
    if (newTierObj.cols <= oldCols && newTierObj.rows <= oldRows) {
      v2.tier = Math.max(v2.tier || 1, newTierObj.tier);
      return false;
    }
    const dx = Math.floor((newTierObj.cols - oldCols) / 2);
    const dy = Math.floor((newTierObj.rows - oldRows) / 2);
    for (const id of Object.keys(v2.positions || {})) {
      const pos = v2.positions[id];
      if (Array.isArray(pos)) {
        pos[0] += dx;
        pos[1] += dy;
        if (PREFAB_IDS.includes(id) && id !== 'habitat' && home.layout) {
          home.layout[id] = [pos[0], pos[1]];
        }
      }
    }
    if (home.jobs?.construction?.v2Build && Number.isFinite(home.jobs.construction.x)) {
      home.jobs.construction.x += dx;
      home.jobs.construction.y += dy;
    }
    v2.plot = { cols: newTierObj.cols, rows: newTierObj.rows };
    home.plot = { cols: newTierObj.cols, rows: newTierObj.rows };
    v2.tier = newTierObj.tier;
    return true;
  }

  // Advance timers (terraforming completion), passive extraction, and live population growth
  function advance(state, now = Date.now()) {
    const home = state?.home;
    if (!home) return false;
    const v2 = ensureV2(state, now);
    if (!v2) return false;
    let changed = false;

    // 1. Check active terraforming timer
    if (v2.tfJob && now >= v2.tfJob.endsAt) {
      const profile = worldProfile(v2.originalWorld) || ELIGIBLE_WORLDS.Rocky;
      const stageDef = profile.stages.find(s => s.stage === v2.tfJob.stage);
      v2.tfStage = Math.max(v2.tfStage || 0, v2.tfJob.stage);
      if (stageDef?.delta) {
        for (const [k, d] of Object.entries(stageDef.delta)) {
          v2.tracks[k] = Math.min(100, (v2.tracks[k] || 0) + d);
        }
      }
      if (v2.tfStage >= 4) {
        for (const k of Object.keys(v2.tracks)) v2.tracks[k] = 100;
        home.world = 'Earthlike world';
      }
      v2.tfJob = null;
      changed = true;
    }

    // 2. Passive planetary extraction from built Surface Mining Rig & Geothermal Core Drill
    const elapsedHr = Math.min(72, Math.max(0, (now - (v2.lastExtractAt || now)) / 3600000));
    if (elapsedHr > 0.0005) {
      const rates = extractionRatesPerHour(state);
      if (rates.some(r => r > 0)) {
        if (!Array.isArray(v2.extractAcc)) v2.extractAcc = [0, 0, 0];
        state.resources = Array.isArray(state.resources) ? state.resources : [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          if (rates[i] <= 0) continue;
          v2.extractAcc[i] = (v2.extractAcc[i] || 0) + rates[i] * elapsedHr;
          const whole = Math.floor(v2.extractAcc[i]);
          if (whole > 0) {
            state.resources[i] = (state.resources[i] || 0) + whole;
            v2.extractAcc[i] -= whole;
            changed = true;
          }
        }
      }
    }
    v2.lastExtractAt = now;

    // 3. Grow population smoothly toward effective cap
    const elapsedMin = Math.max(0, (now - (v2.lastPopAt || now)) / 60000);
    const cap = effectivePopCap(state);
    if (elapsedMin > 0.005 && v2.population < cap) {
      const rate = growthRatePerMin(state);
      const nextPop = Math.min(cap, v2.population + elapsedMin * rate);
      if (Math.floor(nextPop) !== Math.floor(v2.population)) changed = true;
      v2.population = nextPop;
    }
    v2.lastPopAt = now;

    // 4. Recompute Colony Tier from population alone & unlock outer plot ring if promoted!
    const tierObj = tierForPop(Math.floor(v2.population));
    if (tierObj.tier > (v2.tier || 1)) {
      syncPlotToTier(home, tierObj);
      changed = true;
    }

    // 5. Mark planet 100% complete once Terraforming Stage 4 + Tier 5 Metropolis (1600+ pop) reached
    if (!v2.completed && v2.tfStage >= 4 && Math.floor(v2.population) >= TIERS[TIERS.length - 1].minPop) {
      v2.completed = true;
      v2.completedAt = now;
      changed = true;
    }

    return changed;
  }

  function needsPressureDomes(v2) {
    if (!v2) return false;
    if (v2.originalWorld === 'Earthlike world') return false;
    return (v2.tfStage || 0) < 3;
  }

  function habitabilityPct(v2) {
    if (!v2?.tracks) return 0;
    const vals = Object.values(v2.tracks);
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }

  function upgradeCost(state, id) {
    const spec = buildingSpec(id);
    if (!spec) return [0, 0, 0];
    const base = Array.isArray(spec.base) ? spec.base : (Array.isArray(spec.cost) ? spec.cost : [30, 20, 0]);
    const step = Array.isArray(spec.step) ? spec.step : base.map((b, i) => Math.round(b * 0.55 + (i === 2 && b === 0 ? 2 : 0)));
    const lvl = levelOf(state, id);
    if (lvl <= 0) return [...base];
    const mul = 1 + (lvl - 1) * 0.45;
    return base.map((b, i) => Math.round((b * 0.6 + (step[i] || 0) * lvl) * mul));
  }

  function upgradeTime(state, id) {
    if (F.debugMode(state)) return 0;
    const spec = buildingSpec(id);
    const lvl = levelOf(state, id);
    const baseMs = spec?.time || 90000;
    if (lvl <= 0) return baseMs;
    return Math.round(baseMs * (0.75 + lvl * 0.45));
  }

  // Concrete colony milestones that unlock Expansion Buildings with clear gameplay goals
  const BUILDING_GOALS = {
    turrets: {
      title: 'Clan Perimeter Defense',
      summary: 'Available from founding · counters Iron Reaver raids',
      check: () => ({ ok: true, cur: 1, target: 1, text: 'Ready to build' }),
    },
    solar: {
      title: 'Initial Power Expansion',
      summary: 'Available immediately after landing',
      check: () => ({ ok: true, cur: 1, target: 1, text: 'Ready to build' }),
    },
    waterplant: {
      title: 'First Population Surge',
      summary: 'Grow colony to 65 colonists',
      action: 'yard-focus',
      actionTarget: 'habitat',
      actionLabel: 'Focus Habitat',
      check: (state, v2) => {
        const pop = Math.floor(v2.population || 0);
        return { ok: pop >= 65, cur: Math.min(65, pop), target: 65, text: pop + ' / 65 colonists' };
      },
    },
    atmos: {
      title: 'Pressurized Life Support',
      summary: 'Upgrade Habitat Dome to Level 2',
      action: 'yard-focus',
      actionTarget: 'habitat',
      actionLabel: 'Focus Habitat',
      check: (state) => {
        const lvl = levelOf(state, 'habitat');
        return { ok: lvl >= 2, cur: Math.min(2, lvl), target: 2, text: 'Habitat L' + lvl + ' / L2' };
      },
    },
    hydroponics: {
      title: 'Meltwater Agriculture',
      summary: 'Build Water & Ice Plant and finish Terraforming Stage 1',
      action: 'base-tab',
      actionTarget: 'terraforming',
      actionLabel: 'Open Terraforming',
      check: (state, v2) => {
        const wp = isBuilt(state, 'waterplant') ? 1 : 0;
        const tf = (v2.tfStage || 0) >= 1 ? 1 : 0;
        const cur = wp + tf;
        return {
          ok: cur >= 2,
          cur,
          target: 2,
          text: (wp ? 'Water Plant built' : 'Build Water Plant') + ' · Stage ' + (v2.tfStage || 0) + '/1',
        };
      },
    },
    rig: {
      title: 'Industrial Extraction',
      summary: 'Reach Tier 2 Settlement (120 pop) and upgrade Refinery to L2',
      action: 'yard-focus',
      actionTarget: 'refinery',
      actionLabel: 'Focus Refinery',
      check: (state, v2) => {
        const popOk = Math.floor(v2.population || 0) >= 120 ? 1 : 0;
        const refLvl = levelOf(state, 'refinery');
        const refOk = refLvl >= 2 ? 1 : 0;
        return {
          ok: popOk + refOk >= 2,
          cur: popOk + refOk,
          target: 2,
          text: Math.floor(v2.population || 0) + '/120 pop · Refinery L' + refLvl + '/2',
        };
      },
    },
    drill: {
      title: 'Deep-Crust Geothermal Tap',
      summary: 'Complete Terraforming Stage 2 and build Surface Mining Rig',
      action: 'base-tab',
      actionTarget: 'terraforming',
      actionLabel: 'Open Terraforming',
      check: (state, v2) => {
        const tfOk = (v2.tfStage || 0) >= 2 ? 1 : 0;
        const rigOk = isBuilt(state, 'rig') ? 1 : 0;
        return {
          ok: tfOk + rigOk >= 2,
          cur: tfOk + rigOk,
          target: 2,
          text: 'Stage ' + (v2.tfStage || 0) + '/2 · ' + (rigOk ? 'Mining Rig built' : 'Build Mining Rig'),
        };
      },
    },
    shield: {
      title: 'Planetary Climate Shield',
      summary: 'Reach Tier 3 Town (350 pop) and upgrade Atmosphere Processor to L2',
      action: 'yard-focus',
      actionTarget: 'atmos',
      actionLabel: 'Focus Atmos',
      check: (state, v2) => {
        const popOk = Math.floor(v2.population || 0) >= 350 ? 1 : 0;
        const atLvl = levelOf(state, 'atmos');
        const atOk = atLvl >= 2 ? 1 : 0;
        return {
          ok: popOk + atOk >= 2,
          cur: popOk + atOk,
          target: 2,
          text: Math.floor(v2.population || 0) + '/350 pop · Atmos L' + atLvl + '/2',
        };
      },
    },
    arcology: {
      title: 'Civic Metropolis Crown',
      summary: 'Reach Tier 4 City (800 pop) and build Bio-Dome Greenhouse',
      action: 'yard-focus',
      actionTarget: 'hydroponics',
      actionLabel: 'Focus Bio-Dome',
      check: (state, v2) => {
        const popOk = Math.floor(v2.population || 0) >= 800 ? 1 : 0;
        const bioOk = isBuilt(state, 'hydroponics') ? 1 : 0;
        return {
          ok: popOk + bioOk >= 2,
          cur: popOk + bioOk,
          target: 2,
          text: Math.floor(v2.population || 0) + '/800 pop · ' + (bioOk ? 'Bio-Dome built' : 'Build Bio-Dome'),
        };
      },
    },
  };

  function buildingGoalStatus(state, id) {
    const v2 = ensureV2(state);
    const goal = BUILDING_GOALS[id];
    const spec = EXTRA_BUILDINGS[id];
    const built = isBuilt(state, id);
    if (!goal || !spec || !v2) {
      return { id, unlocked: true, built, title: spec?.name || id, summary: '', cur: 1, target: 1, pct: 1, text: 'Ready' };
    }
    const res = goal.check(state, v2);
    const unlocked = Boolean(res.ok || built || F.debugMode(state));
    return {
      id,
      name: spec.name,
      shortBenefit: spec.shortBenefit,
      title: goal.title,
      summary: goal.summary,
      built,
      unlocked,
      goalMet: Boolean(res.ok),
      cur: res.cur,
      target: res.target,
      pct: res.target > 0 ? Math.min(1, res.cur / res.target) : 1,
      text: built ? 'Built (L' + levelOf(state, id) + ')' : res.text,
      action: goal.action || '',
      actionTarget: goal.actionTarget || '',
      actionLabel: goal.actionLabel || '',
    };
  }

  function allBuildingGoals(state) {
    return expansionIds(state).map(id => buildingGoalStatus(state, id));
  }

  function buildQuote(state, id) {
    const home = state?.home;
    if (!home) return 'Found a homebase first.';
    if (!expansionIds(state).includes(id)) return CLAN_EXPANSION_IDS.includes(id) ? 'Clan bases only.' : 'Already deployed as a starter prefab.';
    const v2 = ensureV2(state);
    const spec = EXTRA_BUILDINGS[id];
    if (!spec) return 'Unknown building.';
    if (levelOf(state, id) > 0) return 'Already built on this colony.';
    if (home.jobs?.construction) return 'Construction queue is busy.';
    const goal = buildingGoalStatus(state, id);
    if (!F.debugMode(state) && !goal.goalMet) {
      return 'Goal: ' + goal.summary + ' (' + goal.text + ').';
    }
    const tierObj = tierForPop(Math.floor(v2.population));
    if (!F.debugMode(state) && spec.minTier > tierObj.tier) {
      const req = tierByNumber(spec.minTier);
      return 'Unlocks at Tier ' + req.tier + ' ' + req.name + ' (' + req.minPop.toLocaleString() + ' pop).';
    }
    const grid = gridStats(state);
    if (!spec.powerSupply && spec.power && grid.draw + spec.power > grid.supply) {
      return 'Need ' + spec.power + ' free grid power (' + grid.draw + '/' + grid.supply + '). Build a Solar Array or upgrade Power.';
    }
    if (!F.debugMode(state)) {
      const cost = upgradeCost(state, id);
      const lack = F.resources.find((n, i) => (state.resources?.[i] || 0) < cost[i]);
      if (lack) return 'Not enough ' + lack.toLowerCase() + ' in homebase stock.';
    }
    return '';
  }

  function upgradeQuote(state, id) {
    const home = state?.home;
    if (!home) return 'Found a homebase first.';
    const v2 = ensureV2(state);
    const spec = buildingSpec(id);
    if (!spec) return 'Unknown facility.';
    const lvl = levelOf(state, id);
    if (lvl <= 0) return buildQuote(state, id);
    const tierObj = tierForPop(Math.floor(v2.population));
    const maxCap = tierObj.maxLevel;
    if (lvl >= 6) return 'Already at maximum level 6.';
    if (lvl >= maxCap) {
      const next = nextTierForPop(Math.floor(v2.population));
      return 'Requires ' + (next ? next.name + ' (' + next.minPop + ' pop)' : 'higher colony tier') + ' to upgrade past L' + maxCap + '.';
    }
    if (home.jobs?.construction) return 'Construction queue is busy.';
    const grid = gridStats(state);
    if (id !== 'power' && !spec.powerSupply && spec.power && grid.draw + spec.power > grid.supply) {
      return 'Need more grid power (' + grid.draw + '/' + grid.supply + '). Build a Solar Array or upgrade Power.';
    }
    if (!F.debugMode(state)) {
      const cost = upgradeCost(state, id);
      const lack = F.resources.find((n, i) => (state.resources?.[i] || 0) < cost[i]);
      if (lack) return 'Not enough ' + lack.toLowerCase() + ' in homebase stock.';
    }
    return '';
  }

  function nextTerraformStage(v2) {
    if (!v2) return null;
    const profile = worldProfile(v2.originalWorld) || ELIGIBLE_WORLDS.Rocky;
    return profile.stages.find(s => s.stage === (v2.tfStage || 0) + 1) || null;
  }

  function terraformQuote(state) {
    const home = state?.home;
    if (!home) return 'Found a homebase first.';
    const v2 = ensureV2(state);
    if (v2.tfJob) return 'Terraforming stage ' + v2.tfJob.stage + ' is already running.';
    const next = nextTerraformStage(v2);
    if (!next) return 'Planet terraforming is complete.';
    if (!F.debugMode(state)) {
      const cost = effectiveTerraformCost(state, next);
      const lack = F.resources.find((n, i) => (state.resources?.[i] || 0) < cost[i]);
      if (lack) return 'Need ' + cost[F.resources.indexOf(lack)] + ' ' + lack.toLowerCase() + ' in homebase stock.';
      if (next.fuel > 0 && (state.fuel || 0) < next.fuel) {
        return 'Need ' + next.fuel + ' ship fuel aboard to fire the melt cycle.';
      }
    }
    return '';
  }

  function canPlace(state, id, x, y) {
    const home = state?.home;
    if (!home) return 'Found a homebase first.';
    const v2 = ensureV2(state);
    const [w, h] = footprintOf(id);
    if (x < 0 || y < 0 || x + w > v2.plot.cols || y + h > v2.plot.rows) {
      return 'Spot is outside the active colony plot. Reach a higher Colony Tier to unlock the outer ring.';
    }
    for (const other of layoutOf(state)) {
      if (other.id === id) continue;
      if (x < other.x + other.w && x + w > other.x && y < other.y + other.h && y + h > other.y) {
        return 'Overlaps ' + (buildingSpec(other.id)?.name || other.id) + '.';
      }
    }
    return '';
  }

  function availableExpansionCount(state) {
    const v2 = state?.home?.v2;
    if (!v2) return 0;
    const tier = tierForPop(Math.floor(v2.population || 0)).tier;
    return expansionIds(state).filter(id =>
      levelOf(state, id) === 0 &&
      state.home.jobs?.construction?.id !== id &&
      (EXTRA_BUILDINGS[id]?.minTier || 1) <= tier &&
      buildingGoalStatus(state, id).unlocked
    ).length;
  }

  function isColonyComplete(v2) {
    if (!v2) return false;
    return Boolean(v2.completed || ((v2.tfStage || 0) >= 4 && Math.floor(v2.population || 0) >= TIERS[TIERS.length - 1].minPop));
  }

  function colonyCompletionPct(v2) {
    if (!v2) return 0;
    if (isColonyComplete(v2)) return 100;
    const tfPart = (Math.min(4, v2.tfStage || 0) / 4) * 50;
    const popPart = Math.min(1, (v2.population || 0) / TIERS[TIERS.length - 1].minPop) * 50;
    return Math.min(99, Math.round(tfPart + popPart));
  }

  // System colonization helpers: players colonize planets strictly inside 1 system, completing each planet 100% before settling the next!
  function allColonies(state) {
    const home = state?.home;
    if (!home) return [];
    const v2 = ensureV2(state);
    const active = {
      planet: home.planet,
      world: home.world,
      originalWorld: v2.originalWorld,
      population: Math.floor(v2.population),
      tier: tierForPop(Math.floor(v2.population)).tier,
      tfStage: v2.tfStage || 0,
      completed: isColonyComplete(v2),
      active: true,
      v2,
    };
    const archived = (home.colonies || [])
      .filter(c => c.planet !== home.planet)
      .map(c => ({
        planet: c.planet,
        world: c.world,
        originalWorld: c.v2?.originalWorld || c.world,
        population: Math.floor(c.v2?.population || 40),
        tier: tierForPop(Math.floor(c.v2?.population || 40)).tier,
        tfStage: c.v2?.tfStage || 0,
        completed: isColonyComplete(c.v2),
        active: false,
        v2: c.v2,
      }));
    return [active, ...archived];
  }

  function colonyForPlanet(state, systemId, planetName) {
    const home = state?.home;
    if (!home || home.system !== systemId) return null;
    return allColonies(state).find(c => c.planet === planetName) || null;
  }

  function systemEligiblePlanets(state, systemId = state?.home?.system) {
    if (!systemId) return [];
    const rec = F.recordAt(state.seed, systemId);
    if (!rec) return [];
    const sys = F.generateSystem(state.seed, rec);
    return (sys.planets || []).filter(p => isEligibleWorld(p.type));
  }

  function nextPlanetStatus(state) {
    const home = state?.home;
    if (!home) return { ok: true, reason: '' };
    const existing = allColonies(state);
    const unfinished = existing.find(c => !c.completed);
    if (unfinished) {
      return {
        ok: false,
        reason: 'Complete ' + unfinished.planet + ' first (Stage 4 Terraforming & Metropolis · 1,600 pop) before colonizing another world.',
      };
    }
    return { ok: true, reason: '' };
  }

  function canColonizeNext(state, planetName, worldType, systemId) {
    if (planetName == null && worldType == null) {
      return nextPlanetStatus(state);
    }
    if (!isEligibleWorld(worldType)) {
      return 'Only Rocky, Desert, Ocean, Ice, Ammonia terrestrial, Iron, or Earthlike worlds can be colonized.';
    }
    const home = state?.home;
    if (!home) return '';
    if (systemId !== home.system) {
      return 'Personal colonies are limited to one star system (' + home.system + ').';
    }
    const existing = allColonies(state);
    if (existing.some(c => c.planet === planetName)) return 'You already have a colony on ' + planetName + '.';
    const status = nextPlanetStatus(state);
    return status.ok ? '' : status.reason;
  }

  function snapshotActiveColony(home) {
    return {
      planet: home.planet,
      world: home.world,
      site: home.site ? { ...home.site } : null,
      v2: JSON.parse(JSON.stringify(home.v2)),
      buildings: { ...(home.buildings || {}) },
      layout: JSON.parse(JSON.stringify(home.layout || {})),
      plot: { ...(home.plot || { cols: 12, rows: 9 }) },
    };
  }

  // Server-authoritative command dispatcher for Homebase v2 actions
  function act(state, command, now = Date.now()) {
    const next = JSON.parse(JSON.stringify(state));
    const type = command.type;
    if (next.home) advance(next, now);

    const fail = msg => ({ error: msg });
    const done = msg => ({ state: next, message: msg });

    if (type === 'base-v2-build') {
      const id = command.target;
      const x = Math.floor(Number(command.x));
      const y = Math.floor(Number(command.y));
      const quoteErr = buildQuote(next, id);
      if (quoteErr) return fail(quoteErr);
      const placeErr = canPlace(next, id, x, y);
      if (placeErr) return fail(placeErr);
      const v2 = ensureV2(next, now);
      const cost = upgradeCost(next, id);
      if (!F.debugMode(next)) {
        next.resources = next.resources.map((n, i) => n - cost[i]);
      }
      const dur = upgradeTime(next, id);
      if (dur <= 0) {
        v2.levels[id] = 1;
        v2.positions[id] = [x, y];
        if (id !== 'habitat') {
          next.home.buildings = next.home.buildings || {};
          next.home.buildings[id] = Math.max(next.home.buildings[id] || 0, 1);
          next.home.layout = next.home.layout || {};
          next.home.layout[id] = [x, y];
        }
        advance(next, now);
        return done('Built ' + (buildingSpec(id)?.name || id) + ' (Level 1).');
      }
      next.home.jobs = next.home.jobs || {};
      next.home.jobs.construction = {
        id,
        level: 1,
        v2: true,
        v2Build: true,
        x,
        y,
        startedAt: now,
        endsAt: now + dur,
      };
      return done('Started building ' + (buildingSpec(id)?.name || id) + '.');
    }

    if (type === 'base-v2-upgrade') {
      const id = command.target;
      if (levelOf(next, id) <= 0) return fail('Build ' + (buildingSpec(id)?.name || id) + ' on the colony plot first.');
      const err = upgradeQuote(next, id);
      if (err) return fail(err);
      const v2 = ensureV2(next, now);
      const cost = upgradeCost(next, id);
      if (!F.debugMode(next)) {
        next.resources = next.resources.map((n, i) => n - cost[i]);
      }
      const nextLvl = levelOf(next, id) + 1;
      const dur = upgradeTime(next, id);
      if (dur <= 0) {
        v2.levels[id] = nextLvl;
        if (id !== 'habitat') {
          next.home.buildings = next.home.buildings || {};
          next.home.buildings[id] = Math.max(next.home.buildings[id] || 1, nextLvl);
        }
        // In debug mode also nudge population forward cleanly when upgrading housing/life-support so testing feels instant
        if (['habitat', 'power', 'waterplant', 'atmos', 'hydroponics', 'shield', 'arcology'].includes(id) && F.debugMode(next)) {
          v2.population = Math.min(effectivePopCap(next), Math.max(v2.population, effectivePopCap(next)));
          advance(next, now);
        }
        return done('Upgraded ' + (buildingSpec(id)?.name || id) + ' to level ' + nextLvl + '.');
      }
      next.home.jobs = next.home.jobs || {};
      next.home.jobs.construction = {
        id,
        level: nextLvl,
        v2: true,
        startedAt: now,
        endsAt: now + dur,
      };
      return done('Upgrading ' + (buildingSpec(id)?.name || id) + ' to level ' + nextLvl + '.');
    }

    if (type === 'base-v2-place') {
      const id = command.target;
      const x = Math.floor(Number(command.x));
      const y = Math.floor(Number(command.y));
      if (!ALL_V2_IDS.includes(id) || levelOf(next, id) <= 0) return fail('Unknown facility.');
      const err = canPlace(next, id, x, y);
      if (err) return fail(err);
      const v2 = ensureV2(next, now);
      v2.positions[id] = [x, y];
      if (PREFAB_IDS.includes(id) && id !== 'habitat') {
        next.home.layout = next.home.layout || {};
        next.home.layout[id] = [x, y];
      }
      return done('Relocated ' + (buildingSpec(id)?.name || id) + '.');
    }

    if (type === 'base-v2-terraform') {
      const err = terraformQuote(next);
      if (err) return fail(err);
      const v2 = ensureV2(next, now);
      const stageDef = nextTerraformStage(v2);
      const cost = effectiveTerraformCost(next, stageDef);
      if (!F.debugMode(next)) {
        next.resources = next.resources.map((n, i) => n - cost[i]);
        if (stageDef.fuel > 0) next.fuel = Math.max(0, (next.fuel || 0) - stageDef.fuel);
      }
      const dur = effectiveTerraformTime(next, stageDef);
      v2.tfJob = {
        stage: stageDef.stage,
        title: stageDef.title,
        track: stageDef.track,
        startedAt: now,
        endsAt: now + dur,
      };
      if (dur <= 0) {
        advance(next, now);
        const cap = effectivePopCap(next);
        v2.population = Math.max(v2.population, cap);
        advance(next, now);
        return done('Completed Terraforming Stage ' + stageDef.stage + ': ' + stageDef.title + '.');
      }
      return done('Started Terraforming Stage ' + stageDef.stage + ': ' + stageDef.title + '.');
    }

    if (type === 'base-v2-colonize') {
      const home = next.home;
      if (!home) return fail('Found your first homebase first.');
      const rec = F.recordAt(next.seed, home.system);
      const sys = rec ? F.generateSystem(next.seed, rec) : null;
      const planet = sys?.planets?.find(p => p.name === command.target);
      if (!planet) return fail('Select an eligible planet in your home system.');
      const err = canColonizeNext(next, planet.name, planet.type, home.system);
      if (err) return fail(err);
      home.colonies = (home.colonies || []).filter(c => c.planet !== home.planet);
      home.colonies.push(snapshotActiveColony(home));
      home.planet = planet.name;
      home.world = planet.type;
      home.docked = next.location === home.system;
      home.site = command.site || null;
      home.v2 = createColonyV2(planet.type, now);
      home.plot = { cols: 12, rows: 9 };
      home.buildings = {};
      home.layout = {};
      for (const id of PREFAB_IDS) {
        if (id === 'habitat') continue;
        home.buildings[id] = 1;
        home.layout[id] = [...home.v2.positions[id]];
      }
      home.jobs = {};
      return done('Colonized ' + F.orbitalName(sys,planet.name) + ' (' + planet.type + '). Colony prefabs deployed with 40 colonists.');
    }

    if (type === 'base-v2-switch') {
      const home = next.home;
      if (!home) return fail('No colonies founded.');
      if (home.planet === command.target) return done('Already managing ' + F.orbitalNameAt(next,home.system,home.planet) + '.');
      const idx = (home.colonies || []).findIndex(c => c.planet === command.target);
      if (idx < 0) return fail('Colony not found in your home system.');
      const targetCol = home.colonies[idx];
      const currentSnap = snapshotActiveColony(home);
      home.colonies.splice(idx, 1, currentSnap);
      home.planet = targetCol.planet;
      home.world = targetCol.world;
      home.site = targetCol.site || null;
      home.v2 = targetCol.v2;
      home.buildings = targetCol.buildings;
      home.layout = targetCol.layout;
      home.plot = targetCol.plot;
      advance(next, now);
      return done('Switched colony command to ' + F.orbitalNameAt(next,home.system,home.planet) + '.');
    }

    return fail('Unknown Homebase v2 command.');
  }

  // Finalize any finished v2 construction job stored in home.jobs.construction
  function finishJobs(state, now = Date.now()) {
    const home = state?.home;
    if (!home) return false;
    let changed = advance(state, now);
    const job = home.jobs?.construction;
    if (job && job.v2 && now >= job.endsAt) {
      const v2 = ensureV2(state, now);
      v2.levels[job.id] = Math.max(v2.levels[job.id] || 0, job.level);
      if (job.v2Build && Number.isFinite(job.x) && Number.isFinite(job.y)) {
        v2.positions[job.id] = [job.x, job.y];
      }
      if (job.id !== 'habitat') {
        home.buildings = home.buildings || {};
        home.buildings[job.id] = Math.max(home.buildings[job.id] || 1, job.level);
        if (job.v2Build && Number.isFinite(job.x) && Number.isFinite(job.y)) {
          home.layout = home.layout || {};
          home.layout[job.id] = [job.x, job.y];
        }
      }
      delete home.jobs.construction;
      state.log = [{ text: 'Completed ' + (buildingSpec(job.id)?.name || job.id) + ' level ' + job.level + '.', kind: 'flight' }, ...(state.log || [])].slice(0, 60);
      changed = true;
    }
    return changed;
  }

  const api = {
    ELIGIBLE_WORLDS,
    BIOME_BONUSES,
    biomeBonus,
    biomeExtractMult,
    powerPerLevel,
    growthPerLevel,
    TIERS,
    HABITABILITY_CAPS,
    PREFAB_IDS,
    EXPANSION_IDS,
    CLAN_EXPANSION_IDS,
    expansionIds,
    ALL_V2_IDS,
    STARTER_POSITIONS,
    EXTRA_BUILDINGS,
    BUILDING_GOALS,
    buildingGoalStatus,
    allBuildingGoals,
    worldProfile,
    isEligibleWorld,
    eligibleWorldNames,
    footprintOf,
    buildingSpec,
    synergiesOf,
    tierForPop,
    tierByNumber,
    nextTierForPop,
    createColonyV2,
    ensureV2,
    levelOf,
    isBuilt,
    housingCapacity,
    baseHabitabilityCap,
    shieldHabitabilityBonus,
    habitabilityCap,
    effectivePopCap,
    growthRatePerMin,
    gridStats,
    linksOf,
    terraformModifiers,
    effectiveTerraformCost,
    effectiveTerraformTime,
    extractionRatesPerHour,
    facilityExtractionRate,
    availableExpansionCount,
    advance,
    finishJobs,
    needsPressureDomes,
    habitabilityPct,
    upgradeCost,
    upgradeTime,
    buildQuote,
    upgradeQuote,
    nextTerraformStage,
    terraformQuote,
    layoutOf,
    canPlace,
    isColonyComplete,
    colonyCompletionPct,
    allColonies,
    colonyForPlanet,
    systemEligiblePlanets,
    nextPlanetStatus,
    canColonizeNext,
    act,
  };
  F.colony = api;
  return api;
});
