// node tools/primary-star-odds.cjs [output directory]
// Reproduce the primary-star guide with Node alone. No save or server required.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, '../outputs'));

// Evaluate the browser engine in isolation. Intercept only the environment and
// uniform draws for one ordinary slot or its cell's cloud host. The engine
// still makes every classification decision, including which rolls it skips.
let source = fs.readFileSync(path.join(root, 'game/engine.js'), 'utf8');
const probe = { draws: new Map() };
function inject(marker, code) {
  assert(source.includes(marker), 'Review generator hook for ' + marker);
  source = source.replace(marker, marker + code);
}
inject('function random(key) {', 'if (probe.draws.has(key)) return probe.draws.get(key);');
inject('function regionName(point) {', 'if (probe.zone) return probe.zone;');
inject('function localNebula(seed, galaxy, sector, record) {', 'if (probe.zone) return probe.cloud;');
inject('const api = {', `
  rolledStarTypes, rolledStarOdds, baseCatalog, nebulaHost, rogueOdds, starFormingClouds,
  specialCharts, compactTestSystems, legacyMorrowTiles, regular, rare, cloudChance, specialPairs,
  overrides:[supergiantShowcaseId,pulsarAnchorageId,smallBlackHoleId,galacticCoreId,
    accretingAnchorageId,closeBinaryId,cinderAndPearlId],
`);
const sandbox = { probe };
vm.runInNewContext(source, sandbox);
const F = sandbox.Frontier;
const types = Object.keys(F.classes);
const zones = ['Main Bubble', ...F.primaryGalaxy.zones.map(z => z.name)];
const clouds = F.nebulaTypes.map(t => t.name);
const skies = ['Clear space', 'Star-forming cloud', 'Other nebula'];
const sum = a => a.reduce((s, n) => s + n, 0);
const blank = () => Object.fromEntries(types.map(t => [t, 0]));
const round = (p, places = 9) => Number(p.toFixed(places));
const pct = p => round(p * 100, p < .00001 ? 9 : p < .001 ? 6 : 4) + '%';
const check = (a, b, label) => assert(Math.abs(a - b) < 1e-12, label + ' ' + a + ' vs ' + b);
const checkTotal = (row, label) => {
  assert(Object.values(row).every(p => p >= 0 && p <= 1 + 1e-12), label);
  check(sum(Object.values(row)), 1, label);
  return row;
};

// Integrate each outcome over its interval of the uniform roll. Each axis is
// independent. When game thresholds change, update these cuts and the checks.
function partition(key, cuts, visit) {
  let low = 0;
  for (const high of [...cuts, 1]) {
    assert(high >= low && high <= 1);
    if (high > low) {
      probe.draws.set(key, (low + high) / 2);
      visit(high - low);
    }
    low = high;
  }
  probe.draws.delete(key);
}
const rowKey = 'odds/frontier-v1/0/0/1/1/';
const starKey = 'odds/0:0:1:1/';
const stageKey = starKey + 'stellar-stage-v1';
const readStar = () => F.baseCatalog('odds', 0, 0, 1)[1];
function field(zone, sky) {
  const result = blank();
  probe.zone = zone;
  probe.cloud = [null, { type: 'Dark' }, { type: 'Planetary' }][sky];
  const weights = F.rolledStarOdds[Math.max(0, zones.indexOf(zone) - 1)].map((w, i) =>
    !sky && F.rolledStarTypes[i] === 'Protostar' ? 0 : w);
  const total = sum(weights);
  let offset = 0;
  for (const [i, weight] of weights.entries()) {
    if (!weight) continue;
    probe.draws.set(rowKey + 'regional-class', (offset + weight / 2) / total);
    offset += weight;
    const raw = F.rolledStarTypes[i];
    const parent = sky === 2 && raw === 'Protostar' ? 'Red dwarf' : raw;
    const variety = { 'Orange giant': .30, 'Yellow dwarf': .10, 'White dwarf': .07 }[parent];
    const binary = { 'Black hole': .0005, 'Red dwarf': .006, 'Yellow dwarf': .006 }[parent];
    const rogue = parent === 'Brown dwarf' && F.rogueOdds[zone];
    partition(rowKey + 'companions', [.04, .29], pm =>
      partition(starKey + 'rogue-system-v1', rogue ? [rogue] : [], pr =>
        partition(starKey + 'star-variety-v1/kind', variety ? [variety] : [], pv =>
          partition(starKey + 'binary-kind-v1', binary ? [binary] : [], pb => {
            // The unconverted tail gives the parent for the stage intervals.
            probe.draws.set(stageKey, .999999999);
            const base = readStar().type;
            let cumulative = 0;
            const cuts = Object.values(F.stellarStages)
              .filter(s => s.base === base && s.fraction)
              .map(s => cumulative += s.fraction);
            assert(cumulative < .999999999);
            partition(stageKey, cuts, ps => {
              const { type } = readStar();
              result[type] += weight / total * pm * pr * pv * pb * ps;
            });
          }))));
  }
  probe.draws.clear();
  probe.zone = null;
  // Independent checks for the easy-to-miss filters and split branches.
  const share = t => weights[F.rolledStarTypes.indexOf(t)] / total;
  check(result['Rogue system'], share('Brown dwarf') * (F.rogueOdds[zone] || 0), 'Rogues');
  check(result['Binary black hole'], share('Black hole') * .71 * .0005, 'Black hole pairs');
  check(result['Nova star'] + result['Symbiotic binary'], share('White dwarf') * .71 * .07, 'Novae');
  check(result['White dwarf'], share('Black dwarf') + share('White dwarf') * (1 - .71 * .07) * .992, 'Cool remnants');
  check(result['Orange dwarf'], (share('Red dwarf') + (sky === 2 ? share('Protostar') : 0)) * (1 - .25 * .006) * .25, 'K stars');
  check(result['Protostar'], sky === 1 ? share('Protostar') : 0, 'Protostars');
  return { total, values: checkTotal(result, zone + ' / ' + skies[sky]) };
}
const fields = skies.map((_, s) => zones.map(z => field(z, s)));

// Dedicated hosts bypass all field weights. Integrate their separate type
// and stage rolls, using the union of boundaries from the nine host paths.
function host(type, legacy = false) {
  const result = blank();
  const cell = legacy ? 5999 : 1;
  const key = '0:0:' + cell + ':14';
  const cloud = { type, name: type, rotation: 0, radius: 15, aspect: 1 };
  partition('odds/nebula-host/' + key + '/type', [.02, .04, .08, .10, .38, .65, .95], p =>
    partition('odds/' + key + '/stellar-stage-v1', [.02, .10, .24, .375, .4, .55, .98], q => {
      const primary = F.nebulaHost('odds', 0, 0, cell, cloud, [{ x: 0, y: 0 }]);
      result[primary.type] += p * q;
    }));
  return checkTotal(result, type);
}
const hosts = Object.fromEntries(clouds.map(c => [c, host(c)]));
const legacyHosts = Object.fromEntries(clouds.map(c => [c, host(c, true)]));
check(hosts.Emission['Luminous blue variable'], .0184, 'LBV');
check(hosts.Planetary['Post-AGB star'], .22, 'Planetary post-AGB');
check(hosts.Reflection['Blue-white dwarf'], .405, 'Reflection');
check(hosts['Pulsar wind plerion'].Magnetar, .02, 'Magnetar plerions');
check(hosts['Supernova remnant']['Neutron star'], .57, 'Neutron remnants');
const origin = F.baseCatalog('odds', 0, 0);
const ids = [...Object.keys(F.compactTestSystems), ...F.overrides,
  ...Object.keys(F.specialCharts).map(cell => '0:0:' + cell + ':11')];
const fixed = [...origin, ...ids.map(id => {
  const { cell, index } = F.address(id);
  const star = F.baseCatalog('odds', 0, 0, cell)[index];
  assert.equal(star.id, id);
  assert.equal(F.baseCatalog('another-seed', 0, 0, cell)[index].type, star.type);
  return star;
})];
assert.equal(new Set(fixed.map(s => s.id)).size, fixed.length);
for (const type of types) assert(fields.some(f => f.some(d => d.values[type])) ||
  Object.values(hosts).some(d => d[type]) || fixed.some(s => s.type === type), type);

// Vesper (and every other non-regional chart) has its own common/rare
// branch. Its origin chart skips the binary and multiplicity conversions.
const legacyTypes = (cell, rare) => {
  const values = blank();
  const key = cell ? 'odds/frontier-v1/1/1/1/1/' : 'odds/1/1/1/';
  partition(key + 'rare', [rare], p => {
    const isRare = probe.draws.get(key + 'rare') < rare;
    const pool = isRare ? F.rare : F.regular;
    const tag = cell ? (isRare ? 'rareType' : 'class') : (isRare ? 'r' : 'type');
    partition(key + tag, pool.slice(1).map((_, i) => (i + 1) / pool.length), q =>
      partition(key + 'companions', cell ? [.04, .29] : [], m =>
        partition('odds/1:1:1:1/binary-kind-v1', cell ? [.0005] : [], b => {
          values[F.baseCatalog('odds', 1, 1, cell)[1].type] += p * q * m * b;
        })));
  });
  check(values['Yellow dwarf'], (1 - rare) / F.regular.length, 'Legacy common branch');
  check(values['Binary black hole'], cell ? rare / F.rare.length * .71 * .0005 : 0, 'Legacy binaries');
  return checkTotal(values, 'Legacy');
};
const oldField = legacyTypes(1, .09), oldOrigin = legacyTypes(0, .13);
const otherOrigins = [];
for (const [g,galaxy] of F.galaxies.entries()) {
  for (const [s,sector] of F.sectors.entries()) {
    if (F.isMorrow(g,s)) continue;
    const tile = F.baseCatalog('odds', g, s);
    for (const [i,star] of tile.entries()) {
      if (s && i > 0 && i < 6) continue;
      assert.equal(star.type, F.baseCatalog('another-seed', g, s)[i].type);
      otherOrigins.push([galaxy + ' / ' + sector, star]);
    }
  }
}
const mix = values => types.filter(t => values[t]).sort((a,b) => values[b] - values[a])
  .map(t => t + ' ' + pct(values[t])).join(' · ');
const fixedRows = fixed.map(s => [s.name, s.type, s.id]);
const hostRows = clouds.map(c => [c, F.starFormingClouds.has(c) ? 'Yes' : 'No', mix(hosts[c])]);
const stageRows = [...new Set(Object.values(F.stellarStages).map(s => s.base))].map(base => {
  const stages = Object.entries(F.stellarStages).filter(([,s]) => s.base === base && s.fraction);
  return [base, pct(1 - sum(stages.map(([,s]) => s.fraction))), stages.map(([t,s]) => t + ' ' + pct(s.fraction)).join(' · ')];
});
const binaryRows = Object.entries(F.specialPairs).map(([type, s]) => [
  type, s.type, pct(s.chance), pct((1 - s.chance) * .28), pct((1 - s.chance) * .72)
]);
binaryRows.push(['Other eligible primary', 'Ordinary companion', '0%', '28%', '72%']);
const fieldRows = fields.map(group => types.map(type => [type, ...group.map(d => d.values[type])])
  .sort((a,b) => b[1] - a[1] || b[5] - a[5] || a[0].localeCompare(b[0], 'en')));
const headers = ['Primary', ...zones];
const sections = [
  ['How to read the odds', [
    'Each column covers one fresh, ordinary system in Morrow, after companion selection and stellar evolution. A primary is the catalogue entry for the system. A pair still counts once. Rogue systems count as a starless outcome.',
    'These are probabilities from the generator. A seed fixes the result at each address. Counting stars in a save also depends on which regions were explored, the number of anchorages and cloud hosts, fixed systems and older discoveries.',
    'Ordinary rolls use slots 1–11 of a nonzero cell. Slot 0 normally gives an Anchorage with a yellow dwarf. In a full ordinary cell where all 11 other stars share one environment, multiply the column by 11/12 and add 1/12 to yellow dwarfs to include that Anchorage. Dedicated nebula hosts and fixed replacements have separate rules.',
    'The Main Bubble uses Core weights with zero rogue chance. Outside the Bubble the normalized radius is hypot(x / 126000, y / 105000). Core ends at 0.30, Fringes at 0.51 and Deep Dark at 0.84. The Outer Void includes everything beyond that. The Hidden Mini-Bubble uses its geographic region.',
  ]],
  ['Nebula hosts', [
    'A nonzero cell has a ' + pct(F.cloudChance) + ' chance of a nebula. Each of the nine types has a 1 in 9 share on new tiles. Each cloud adds one host in slot 14, even if ordinary stars are filtered out. Its class comes from the host table. An ordinary neighbour inside the same gas uses one of the two cloud columns instead.',
    'The cloud chance is per cell. A system can lie outside its own cloud or inside a neighbouring cloud. Distant nebula art has no effect on primary type. Threnody Nebula in cell 0 has its own fixed white dwarf and no extra host.',
  ], ['Nebula', 'Star-forming', 'Dedicated primary distribution'], hostRows],
  ['Regional roll weights', [
    'Divide each weight by the applicable total before any conversions. In clear space the generator drops the protostar weight. In star-forming gas it keeps that weight. In other nebulae it transfers that weight to red dwarfs before the next steps.',
  ], ['Initial roll', ...zones], [
    ...F.rolledStarTypes.map((t,i) => [t === 'Black dwarf' ? 'Cool remnant (old black dwarf slot)' : t,
      ...zones.map((_,z) => F.rolledStarOdds[Math.max(z - 1, 0)][i])]),
    ['Clear total', ...fields[0].map(d => round(d.total))],
    ['Cloud total', ...fields[1].map(d => round(d.total))],
  ]],
  ['Conversions in order', [
    'The first companion roll gives 71% alone, 25% with one companion and 4% with two. The retired black dwarf roll becomes a cool white dwarf and skips the nova and post-AGB branches.',
    'Brown dwarfs become starless rogue systems at the following rates. ' + zones.map(z => z + ' ' + pct(F.rogueOdds[z] || 0)).join(' · ') + '. A rogue loses any companions.',
    '30% of orange giants become red giants. 10% of yellow dwarfs become white stars. A warm white dwarf with no initial companion has a 7% chance of becoming a nova, or 4.97% of the original warm white dwarf roll after the companion check. The stage roll below splits that 4.97% into 4.2245% ordinary novae and 0.7455% symbiotic systems.',
    'Of lone black holes, 0.05% become binary black holes. That is 0.0355% of the initial black hole roll. A lone neutron star or pulsar has a 0.08% chance of gaining a black hole, 0.07% a white dwarf and 0.35% a neutron star or pulsar. The last branch splits 55% neutron star and 45% pulsar. The primary keeps its type.',
    'Red and remaining yellow dwarfs with one companion have a 0.6% chance of a contact binary. These keep their dwarf class and skip the stage roll. The following splits apply to each remaining eligible parent, once. For example, 30% of the 70% of orange giants that stay orange become red clump stars.',
  ], ['Eligible parent', 'Keeps type', 'Stage outcomes'], stageRows],
  ['Binary systems', [
    'A red, orange, yellow or yellow-white dwarf or a white star with one companion and no circumstellar debris disk has a 4% eclipse roll after the stage changes. Earlier special pairs keep their existing kind.',
    'The final pairing pass changes companions and orbits only. Its percentages are conditional on one eligible companion. Two eligible companions form a hierarchical triple. A special pair gets first choice, then the remaining cases split 28% circumbinary and 72% wide.',
    'This pass skips fixed stars, depots, preserved records, existing special systems, cool remnants, light echoes, circumstellar debris disks, protostars, neutron stars, pulsars, magnetars, Thorne–Żytkow objects, black holes and quasars. A Be star’s equatorial gas disk is eligible.',
  ], ['Primary', 'Special partner', 'Special', 'Circumbinary', 'Wide'], binaryRows],
  ['Variants and encounters', [
    'Brown dwarfs split equally between L, T and Y. 36% of ordinary red giants are carbon stars. Every R Coronae Borealis star has the carbon flag. These classifications stay within their parent rows.',
    'Herbig–Haro protostars always have jets. In molecular clouds 21% have jets. Of the remaining molecular cloud hosts, 40% are nurseries with two or three companions in equal shares. That gives 31.6% nurseries across all fresh molecular cloud hosts.',
    'Light echoes occur on 33% of luminous blue variables and 15% of hypergiants. Where human activity is possible, an echo has a 25% wreck roll.',
    'Ordinary black holes are inactive. Binary black holes, accreting black holes and quasars are active. A supermassive black hole is active at Anchorage 520 or with a companion or a planet other than a debris field or proto-belt.',
    'Mirror-Flare and the Light-Eater are temporary encounters. Neither occupies a random primary slot. Last Ember and V209978-4 have special arrival triggers.',
  ]],
  ['Fixed primaries in Morrow', [
    'These catalogue addresses specify the primary directly. Original names appear here even if a player has renamed a system. The first 12 entries are the starting chart. V209978-4 is guaranteed a location but rolls its primary normally.',
  ], ['System', 'Primary', 'Address'], fixedRows],
  ['Population and older charts', [
    'Spiral density filters ordinary candidates independently of primary class. The central 10% in normalized radius, Main Bubble and Hidden Mini-Bubble keep all candidates. Elsewhere the chance ranges from interarm to arm. ' + F.primaryGalaxy.zones.map(z => z.name + ' ' + pct(z.gap) + '–' + pct(z.arm)).join(' · ') + '.',
    'Only Morrow’s Local Reach (galaxy 0, sector 0) uses the regional tables. The rest of Morrow, all of Vesper and Aster Deep, and legacy Morrow cells ' + [...F.legacyMorrowTiles].join(', ') + ' use the older charts. Ordinary slots in nonzero cells use five common and four rare types. Each common type starts at 18.2%, each rare at 2.25%. The lone black hole conversion still applies. These charts skip later stellar stages. Their extra nebula hosts use the initial host choices below.',
    'Outside Morrow’s Local Reach there is no spiral population filter. Each ordinary nonzero cell has an Anchorage, 11 ordinary rolls (13 in sector 3) and a possible nebula host.',
    'On the old sector-zero origin charts the first 12 entries match the Morrow starting chart. In sectors 1–3, origin slots 1–5 use the 13% rare pool. Slot 0 stays a yellow dwarf. Slots 6–11 are Wolf–Rayet, neutron star, magnetar, black hole, blue giant and white dwarf. Sector 3 adds Crown and Beacon, a supermassive black hole and quasar respectively, reversed in Vesper.',
    'Migration snapshots freeze different steps for previously known IDs. The oldest preserved records can skip rogue, variety, binary and stage conversions. Later saves can keep earlier stages while skipping newer families, variables, environments or pairings. Preserved cloud tiles keep the original six nebula kinds, each at 1 in 6.',
    'Old environment rules allow protostar rolls in any nebula. Reflection hosts start with a blue giant only. Emission hosts omit the luminous blue variable branch. Supernova remnants keep the 5% black hole share as neutron stars. Old plerions split 35% magnetar and 65% pulsar. A preserved ID may also skip host stage changes.',
  ], ['Legacy case', 'Distribution'], [
    ['Nonzero cell, ordinary slot', mix(oldField)], ['Sectors 1–3, origin slots 1–5', mix(oldOrigin)],
    ...clouds.map(c => [c + ' host before stages', mix(legacyHosts[c])]),
  ]],
];

const section = ([title, paragraphs, headings, rows]) => {
  let text = '## ' + title + '\n\n' + paragraphs.join('\n\n');
  if (rows) text += '\n\n' + [headings, headings.map(() => '---'), ...rows]
    .map(row => '| ' + row.join(' | ') + ' |').join('\n');
  return text;
};
const descriptions = [
  'Ordinary systems outside all local nebulae.',
  'Ordinary systems inside ' + [...F.starFormingClouds].join(', ') + '.',
  'Ordinary systems inside ' + clouds.filter(c => !F.starFormingClouds.has(c)).join(', ') + '.',
];
const wiki = [
  '# Primary Star Probabilities',
  '[[Morrow Galaxy]] · Each column totals 100% before rounding. A zero means the type needs a different environment or a fixed address.',
  section(sections[0]),
  ...skies.map((sky,i) => section([sky, [descriptions[i]], headers,
    fieldRows[i].map(([type,...row]) => [type, ...row.map(pct)])])),
  ...sections.slice(1).map(section),
  '## Rebuild',
  'Run ' + String.fromCharCode(96) + 'node tools/primary-star-odds.cjs' + String.fromCharCode(96) +
    ' from the repository root. The script integrates the primary-changing roll intervals in game/engine.js, checks totals and writes this page plus HTML and CSV in ../outputs. It treats the tagged draws as independent and uniform. When editing thresholds, update the cuts in the script as well.',
].join('\n\n') + '\n';

const csv = [['Population', 'Region or address', 'Environment or name', 'Primary', 'Probability', 'Percent', 'Per million']];
function exportRows(population, region, environment, probabilities) {
  for (const [type,p] of Object.entries(probabilities))
    csv.push([population, region, environment, type, round(p, 14), round(p * 100, 12), round(p * 1e6, 8)]);
}
fields.forEach((f,i) => f.forEach(({values},z) => exportRows('Ordinary', zones[z], skies[i], values)));
for (const c of clouds) {
  exportRows('Cloud host', 'Any', c, hosts[c]);
  exportRows('Legacy cloud host', 'Any', c, legacyHosts[c]);
}
exportRows('Legacy field', 'Any', 'Nonzero ordinary', oldField);
exportRows('Legacy origin', 'Sectors 1–3', 'Slots 1–5', oldOrigin);
exportRows('Anchorage', 'Any', 'Ordinary slot 0', { 'Yellow dwarf': 1 });
for (const [name, type, id] of fixedRows) exportRows('Fixed', id, name, { [type]: 1 });
for (const [where, star] of otherOrigins) exportRows('Fixed origin', star.id, where + ' / ' + star.name, { [star.type]: 1 });
const quote = v => typeof v === 'string' ? '"' + v.replaceAll('"', '""') + '"' : String(v);
const data = { fields: fieldRows, headers, skies, descriptions, sections, colors: F.classes };
const html = fs.readFileSync(path.join(__dirname, 'primary-star-odds.html'), 'utf8')
  .replace('/* DATA */', () => JSON.stringify(data).replaceAll('<', '\\u003c'));
const filename = 'Primary Star Probabilities';
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(root, 'wiki', filename + '.md'), wiki);
fs.writeFileSync(path.join(output, filename + '.csv'), '\uFEFF' + csv.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n');
fs.writeFileSync(path.join(output, filename + '.html'), html);
console.log(types.length + ' primary outcomes, ' + fields.flat().length + ' field distributions, ' + clouds.length +
  ' nebula types, ' + fixed.length + ' fixed records. All distributions checked.');
