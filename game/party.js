'use strict';
// Crews and squadrons on this side: which party you fly in, its fights, and the badge that says so.
// The server keeps the party (backend/party.cjs). Everyone in it sees the leader's ship; the pilot at the helm flies it.
// In a fight the helm hosts and the others join: a crew on the turrets, a squadron's wingmen in their own ships.
const FrontierParty = (() => {
  let info = null, own = null, ownRevision = null, joined = null, hooks = null, pending = false, timer = 0;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (path, data) => fetch('/api' + path, { method: data ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Frontier-CSRF': '1' }, body: data ? JSON.stringify(data) : undefined }).then(async r => {
    const value = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(value.error || 'Server request failed'), { status: r.status });
    return value;
  });
  // app.js hands over what the party needs from it: the shown state, the fight scene, a refresh, a full switch of the
  // shown ship (which also closes any tuning puzzle) and the feedback line.
  function hook(h) { hooks = h; schedule(1500); }
  const say = text => { try { hooks?.feedback(text); } catch {} };
  const shape = value => value ? value.kind + '/' + value.leader + '/' + value.members.map(m => m.pilot).join(',') : '';
  // The party as the server has it. A change of who you fly with changes the ship shown.
  function take(next) {
    const before = shape(info);
    info = next || null;
    badge();
    if (shape(info) !== before && hooks) hooks.switch();
    autoJoin();
    schedule();
  }
  function accept(data) {
    if (!data || !('party' in data)) return;
    own = data.ownState || null;
    ownRevision = data.ownRevision ?? null;
    info = data.party || null;
    badge();
    autoJoin();
  }
  // A light poll of the party: quick while in one, slow otherwise, paused while the page is hidden.
  function schedule(wait) {
    clearTimeout(timer);
    timer = setTimeout(poll, wait ?? (info ? 4000 : 20000));
  }
  async function poll() {
    if (document.hidden || pending || !hooks) { schedule(); return; }
    pending = true;
    try { const status = await api('/party'); pending = false; take(status.party); }
    catch { pending = false; schedule(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(500); });
  const active = () => Boolean(info);
  // A fight the helm has opened: everyone else joins it on their own.
  function autoJoin() {
    if (!info?.room || !info.battle || info.helm === info.you || joined === info.room || ShipCombat.active || !hooks) return;
    join();
  }
  async function join() {
    const room = info.room, kind = info.kind, leader = info.leader;
    joined = room;
    let data;
    try { data = await FrontierOnline.refresh(); } catch (error) { say(error.message); joined = null; return; }
    accept(data);
    const shown = data.state;
    if (!shown?.battle || ShipCombat.active) return;
    ShipCombat.partyFight({ role: kind === 'crew' ? 'gun' : 'wing', kind, code: room, leader, state: shown, ownState: data.ownState || shown,
      enemy: shown.battle.enemy, enemyClass: shown.battle.fauna, ambush: shown.battle.ambush || null, scene: hooks.scene(), status: say,
      onEnd: result => { if (kind === 'squad') report(result); else hooks.refresh(); } });
  }
  // A wingman's own ship comes out of the fight with its own damage.
  async function report(result) {
    for (let tries = 0; tries < 2; tries++) {
      try {
        await FrontierOnline.command({ type: 'squad-hull', hull: result.down ? 0 : result.hull }, ownRevision, FrontierOnline.requestId());
        break;
      } catch (error) {
        if (error.status !== 409 || tries) { say(error.message); break; }
        try { accept(await FrontierOnline.refresh()); } catch {}
      }
    }
    hooks.refresh();
  }
  // Called instead of a solo fight. Returns false when the pilot flies alone.
  function fight(o) {
    if (!info || info.members.length < 2) return false;
    if (info.helm !== info.you) {
      if (info.room && info.battle) { joined = null; join(); }
      else say(info.helm + ' has the helm. You join the fight when they open it.');
      return true;
    }
    return ShipCombat.partyFight({ role: 'host', kind: info.kind, extra: info.kind === 'squad' ? info.members.length - 1 : 0, ...o, status: say,
      onRoom: code => api('/social', { type: 'party-room', code }).catch(() => {}) });
  }
  // After a party action in the social panel: the answer carries the party as it is now.
  function changed(status) { if (status && 'party' in status) take(status.party); else schedule(200); }
  function badge() {
    let el = document.getElementById('party-badge');
    if (!info) { el?.remove(); return; }
    if (!document.getElementById('party-badge-style')) {
      const style = document.createElement('style');
      style.id = 'party-badge-style';
      style.textContent = '#party-badge{position:fixed;left:12px;bottom:12px;z-index:40;display:flex;gap:8px;align-items:center;padding:6px 10px;border-radius:10px;' +
        'background:#0b1422e6;border:1px solid #2c4a6b;color:#cfe3ff;font:600 12px system-ui,sans-serif;box-shadow:0 4px 14px #0008}' +
        '#party-badge b{color:#8fd0ff}#party-badge button{font:inherit;padding:3px 8px;border-radius:7px;border:1px solid #3d5f86;background:#13243a;color:#cfe3ff;cursor:pointer}';
      document.head.append(style);
    }
    if (!el) { el = document.createElement('div'); el.id = 'party-badge'; el.setAttribute('role', 'status'); document.body.append(el); }
    const crew = info.kind === 'crew', mine = info.leader === info.you;
    const html = '<span><b>' + (crew ? 'Crew' : 'Squadron') + '</b> · ' + (mine ? (crew ? 'your ship' : 'you lead') : escape(info.leader) + (crew ? '\'s ship' : ' leads')) +
      ' · ' + info.members.length + (crew ? ' aboard' : ' ships') + ' · helm: ' + (info.helm === info.you ? 'you' : escape(info.helm)) + (info.battle ? ' · in a fight' : '') + '</span>' +
      '<button type="button" data-view="social">Party</button>';
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  return { hook, accept, active, fight, changed, get info() { return info; } };
})();
globalThis.FrontierParty = FrontierParty;
