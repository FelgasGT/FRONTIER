'use strict';
// Homebase hangar: 3D view of the active ship, modular refits on sockets, and paint.

const hangar = { viewer: null, draft: null, paint: null, selected: null, explode: false, tab: 'build', key: '' };
const HANGAR_KINDS = { bow: 'Bow', spine: 'Spine segment', radial: 'Radial pair', hardpoint: 'Dorsal hardpoint', engine: 'Engine block' };
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function hangarClean(assembly) {
  return { bow: assembly.bow, engine: assembly.engine, spine: assembly.spine.map(({ part, radial, hardpoint }) => ({ part, radial, hardpoint })),
    armor:F.modules.armorOf(assembly) };
}
function hangarReset() {
  const M = F.modules;
  hangar.draft = hangarClean(M.assemblyOf(state));
  hangar.paint = M.paintOf(state);
  hangar.key = state.activeShip + '/' + JSON.stringify(state.assembly || null);
}
function hangarLabels() {
  return Object.fromEntries(hangar.draft.spine.map((_, i) => ['spine:' + i, 'Row ' + (i + 1) + ' · ' + rowModules(i)]));
}
function hangarWeapons() {
  return F.modules.layout(state).weapons.map(tier => tier === null || tier === undefined ? null : F.weapons[tier].type);
}
function hangarSubject(assembly = hangar.draft) { return { ...state, assembly: { ...assembly, paint: hangar.paint } }; }
function slotOf(id) {
  if (!id) return null;
  if (id === 'spine:add') return { kind: 'spine-add' };
  const [kind, index] = id.split(':');
  return { kind, index: index === undefined ? null : Number(index) };
}
function currentPart(slot) {
  const d = hangar.draft;
  if (slot.kind === 'bow' || slot.kind === 'engine') return d[slot.kind];
  if (slot.kind === 'spine') return d.spine[slot.index]?.part;
  if (slot.kind === 'radial' || slot.kind === 'hardpoint') return d.spine[slot.index]?.[slot.kind];
  return null;
}
function statRows() {
  const M = F.modules, now = M.stats(state), next = M.calculateShipStats(hangarSubject());
  const rows = [['Hull', 'hull'], ['Module cells', 'cells'], ['Item slots', 'slots'], ['Jump range', 'range', ' ly'], ['Shield', 'shield'], ['Mass', 'mass', ' t'],
    ['Agility', 'agility'], ['Route yield', 'efficiency', '×']];
  return '<dl class="hangar-stats">' + rows.map(([label, key, unit = '']) => {
    const a = now[key] ?? 0, b = next[key] ?? 0, diff = Math.round((b - a) * 100) / 100;
    const better = key === 'mass' ? diff < 0 : diff > 0;
    return '<div><dt>' + label + '</dt><dd>' + b + unit + (diff ? ' <span class="' + (better ? 'up' : 'down') + '">' + (diff > 0 ? '+' : '') + diff + '</span>' : '') + '</dd></div>';
  }).join('') + '</dl>';
}
function partOptions(slot) {
  const M = F.modules, yard = logistics.level(state, 'shipyard'), stock = state.home.shipParts || {};
  const kind = slot.kind;
  const current = currentPart(slot);
  const owned = new Set(M.assemblyParts(M.assemblyOf(state)).map(([k, id]) => k + '/' + id));
  return Object.entries(M.shipParts[kind]).map(([id, part]) => {
    const stocked = stock[kind + '/' + id] || 0;
    const fitted = owned.has(kind + '/' + id);
    const locked = !fitted && !stocked && part.yard > yard ? 'Needs shipyard level ' + part.yard + '.' : '';
    const price = fitted ? 'Fitted now' : stocked ? stocked + ' in shipyard store' : materials(part.cost) || 'Free';
    const stats = ['hull', 'cells', 'slots', 'range', 'shield', 'thrust', 'mass'].filter(key => part[key]).map(key => (key === 'mass' ? '' : '+') + part[key] + ' ' + key).join(' · ');
    return '<button type="button" class="hangar-part" data-action="hangar-part" data-value="' + kind + '/' + id + '" aria-pressed="' + (id === current) + '"' + (locked ? ' disabled' : '') + '>' +
      '<b>' + part.name + '</b><small>' + part.info + '</small><small>' + (stats || 'No stat change') + '</small><small class="hangar-price">' + (locked || price) + '</small></button>';
  }).join('');
}
function rowModules(index) {
  const M = F.modules, grid = M.layout(state).grid.filter(item => Math.floor(item.at / 4) === index);
  return grid.length ? grid.map(item => M.specs[item.kind][item.tier].name).join(', ') : 'Empty row';
}
function hangarInspector() {
  const M = F.modules, slot = slotOf(hangar.selected);
  const frame = M.frames[state.hull ?? 0];
  if (!slot) return '<p class="subtle">Click a section of the ship, or a glowing socket, to change it. Drag to orbit, scroll or pinch to zoom.</p>';
  if (slot.kind === 'spine-add') {
    const full = hangar.draft.spine.length >= frame.segments[1];
    return '<h4>Add spine segment</h4><p>Each segment adds a row of four module cells and its own radial and dorsal mounts.</p>' +
      '<div class="actions">' + button('Add frame segment', 'hangar-add', '', full ? 'This frame takes at most ' + frame.segments[1] + ' segments.' : '') + '</div>';
  }
  const title = HANGAR_KINDS[slot.kind] + (slot.index !== null ? ' ' + (slot.index + 1) : '');
  let extra = '';
  if (slot.kind === 'spine') {
    extra = '<p class="detail-note">Module row ' + (slot.index + 1) + ': ' + rowModules(slot.index) + '</p>' +
      '<div class="actions">' + button('Remove segment', 'hangar-remove', slot.index, hangar.draft.spine.length <= frame.segments[0] ? 'This frame needs at least ' + frame.segments[0] + '.' : '') + '</div>';
  }
  if (slot.kind === 'radial') extra = '<p class="subtle">Radial parts mount as a mirrored pair.</p>';
  return '<h4>' + title + '</h4>' + extra + '<div class="hangar-parts">' + partOptions(slot) + '</div>';
}
function hangarPaintPanel() {
  const M = F.modules, p = hangar.paint;
  const color = (key, label) => '<label class="hangar-color"><span>' + label + '</span><input type="color" data-hangar-paint="' + key + '" value="' + p[key] + '"></label>';
  const choice = (key, table) => '<label><span>' + (key === 'pattern' ? 'Pattern' : 'Emblem') + '</span><select data-hangar-paint="' + key + '">' + Object.entries(table).map(([id, entry]) => {
    const open = M.paintUnlocked(state, entry);
    return '<option value="' + id + '"' + (id === p[key] ? ' selected' : '') + (open ? '' : ' disabled') + '>' + entry.name + (open ? '' : ' · ' + entry.unlock[2]) + '</option>';
  }).join('') + '</select></label>';
  return '<div class="hangar-paint">' + color('primary', 'Hull') + color('secondary', 'Accent') + color('trim', 'Trim') + color('glow', 'Engine glow') + color('lights', 'Running lights') +
    choice('pattern', M.paintPatterns) + choice('emblem', M.emblems) +
    '<label><span>Wear</span><input type="range" min="0" max="3" step="1" data-hangar-paint="wear" value="' + p.wear + '" aria-valuetext="' + ['Factory fresh', 'Light wear', 'Worn', 'Frontier weathered'][p.wear] + '"></label>' +
    '<label><span>Registry</span><input type="text" maxlength="12" data-hangar-paint="registry" value="' + p.registry + '" placeholder="FX-01" pattern="[A-Za-z0-9 .\\-]{0,12}"></label></div>' +
    '<div class="actions">' + button('Apply paint', 'hangar-paint-apply', '', sameJSON(p, M.paintOf(state)) ? 'No changes yet.' : '', 'class="primary"') +
    button('Revert', 'hangar-paint-reset', '', sameJSON(p, M.paintOf(state)) ? 'No changes yet.' : '') + '</div>';
}
function hangarFooter() {
  const M = F.modules, changed = !sameJSON(hangar.draft, hangarClean(M.assemblyOf(state)));
  let quote = '';
  if (changed) {
    const q = M.refitQuote(state, hangar.draft);
    const fee=FrontierPorts.refitLabor(state);
    quote = q.error ? '<p class="detail-note">' + q.error + '</p>' : '<p class="trade-rate">Refit cost · ' + (materials(q.cost) || 'No materials') + ' · ' + formatMorrows(fee) + ' labor</p>';
    var reason = q.error || logistics.dockError(state) || (!logistics.level(state, 'shipyard') ? 'Build a Shipyard first.' : '') ||
      (FrontierPorts.wallet(state)<fee?'Requires '+formatMorrows(fee)+' for labor.':'');
  }
  return statRows() + quote + '<div class="actions">' + button('Apply refit', 'hangar-apply', '', changed ? reason : 'No changes yet.', 'class="primary"') +
    button('Reset', 'hangar-reset', '', changed ? '' : 'No changes yet.') + '</div>';
}
function renderHangarPanels() {
  const side = $('hangar-side');
  if (!side) return;
  side.innerHTML = '<nav class="tabs hangar-tabs" aria-label="Hangar tools">' + button('Build', 'hangar-tab', 'build', '', 'aria-pressed="' + (hangar.tab === 'build') + '"') +
    button('Paint', 'hangar-tab', 'paint', '', 'aria-pressed="' + (hangar.tab === 'paint') + '"') + '</nav>' +
    (hangar.tab === 'paint' ? hangarPaintPanel() : hangarInspector() + hangarFooter());
  const stock = Object.entries(state.home.shipParts || {});
  $('hangar-store').innerHTML = stock.length ? 'Stored sections · ' + stock.map(([key, n]) => { const [kind, id] = key.split('/'); return n + '× ' + F.modules.shipParts[kind][id].name; }).join(' · ') : '';
}
function renderHangar() {
  const M = F.modules;
  const key = state.activeShip + '/' + JSON.stringify(state.assembly || null);
  if (!hangar.draft || hangar.key !== key) hangarReset();
  const ship = state.home.ships.find(s => s.id === state.activeShip);
  const frame = logistics.hulls[state.hull ?? 0];
  const html = '<div class="hangar-layout"><section class="panel hangar-stage" aria-label="Ship hangar"><div class="hangar-tools">' +
    '<strong>' + (ship?.name || 'Pathfinder') + '</strong><span class="subtle">' + frame.name + ' frame · ' + frame.role + '</span>' +
    button(hangar.explode ? 'Assemble view' : 'Exploded view', 'hangar-explode', '', '', 'aria-pressed="' + hangar.explode + '"') + '</div>' +
    '<canvas id="hangar-canvas" tabindex="0" aria-label="3D view of your ship. Drag or use the arrow keys to orbit, scroll to zoom, click a section to change it."></canvas>' +
    '<p class="subtle hangar-store" id="hangar-store"></p></section><aside class="panel hangar-side" id="hangar-side"></aside></div>';
  return html;
}
function mountHangar() {
  const canvas = $('hangar-canvas');
  if (!canvas) return;
  if (hangar.viewer?.canvas !== canvas) {
    hangar.viewer?.destroy();
    hangar.viewer = ShipMesh.viewer(canvas, { onPick: id => { hangar.selected = id?.startsWith('weapon:')?'bow':id; if (hangar.tab !== 'build') hangar.tab = 'build'; renderHangarPanels(); } });
    hangar.viewer.editing = true;
    hangar.viewer.explode = hangar.viewer.explodeTarget = hangar.explode ? 1 : 0;
  }
  hangar.viewer.selected = hangar.selected;
  hangar.viewer.set(hangar.draft, hangar.paint, { weapons: hangarWeapons(), labels: hangarLabels() });
  hangar.viewer.start();
  renderHangarPanels();
}
function hangarAction(action, value) {
  const d = hangar.draft;
  if (action === 'hangar-tab') hangar.tab = value;
  if (action === 'hangar-explode') {
    hangar.explode = !hangar.explode;
    hangar.viewer?.setExplode(hangar.explode);
    const toggle = document.querySelector('[data-action=hangar-explode]');
    if (toggle) { toggle.textContent = hangar.explode ? 'Assemble view' : 'Exploded view'; toggle.setAttribute('aria-pressed', String(hangar.explode)); }
    return;
  }
  if (action === 'hangar-part') {
    const [kind, id] = value.split('/'), slot = slotOf(hangar.selected);
    if (kind === 'bow' || kind === 'engine') d[kind] = id;
    else if (kind === 'spine') d.spine[slot.index].part = id;
    else d.spine[slot.index][kind] = id;
  }
  if (action === 'hangar-add') { d.spine.push({ part: 'frame', radial: 'none', hardpoint: 'none' }); hangar.selected = 'spine:' + (d.spine.length - 1); }
  if (action === 'hangar-remove') { d.spine.splice(Number(value), 1); hangar.selected = null; }
  if (action === 'hangar-reset') { hangar.draft = hangarClean(F.modules.assemblyOf(state)); hangar.selected = null; }
  if (action === 'hangar-paint-reset') hangar.paint = F.modules.paintOf(state);
  if (action === 'hangar-apply') { change({ type: 'base-refit', assembly: hangar.draft }); return; }
  if (action === 'hangar-paint-apply') { change({ type: 'base-paint', paint: hangar.paint }); return; }
  if (hangar.viewer) { hangar.viewer.selected = hangar.selected; hangar.viewer.set(hangar.draft, hangar.paint, { weapons: hangarWeapons(), labels: hangarLabels() }); }
  renderHangarPanels();
}
function hangarPaintInput(input) {
  const key = input.dataset.hangarPaint;
  let value = input.value;
  if (key === 'wear') value = Number(value);
  if (key === 'registry') { if (!/^[A-Za-z0-9 .\-]{0,12}$/.test(value)) return; value = value.toUpperCase(); }
  hangar.paint = { ...hangar.paint, [key]: value };
  hangar.viewer?.set(hangar.draft, hangar.paint, { weapons: hangarWeapons(), labels: hangarLabels() });
  const apply = document.querySelector('[data-action=hangar-paint-apply]'), revert = document.querySelector('[data-action=hangar-paint-reset]');
  const same = sameJSON(hangar.paint, F.modules.paintOf(state));
  for (const b of [apply, revert]) if (b) { b.disabled = same; b.title = same ? 'No changes yet.' : ''; }
}
document.addEventListener('input', event => { if (event.target.matches?.('[data-hangar-paint]')) hangarPaintInput(event.target); });
document.addEventListener('change', event => { if (event.target.matches?.('select[data-hangar-paint]')) hangarPaintInput(event.target); });
