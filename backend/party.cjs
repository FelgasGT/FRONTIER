'use strict';
// Crews and squadrons: friends flying together.
//
// A party has a leader, whose ship is the one the party flies, and one pilot at the helm (the leader unless they hand
// it over). Every member's screen shows the leader's ship; only the helm can give it commands, which run on the
// leader's save. Each member gets the full XP of what the party does and every survey, scan and investigation.
//
// Crew: friends aboard the leader's ship. Their own ships stay parked where they were. Everything the ship gains goes
// to the leader. Up to 8 crew, and no more than the ship has free seats.
// Squadron: friends in the same system, each in their own ship. Jumps carry everyone, each ship burning its own fuel;
// materials and credits the party gains are split evenly; in a fight everyone flies their own ship. Up to 4 ships.
const F = require('./game/engine.js');
const Career = require('./game/career.js')(F);

const CREW_MAX = 8, SQUAD_MAX = 4;
// What a pilot at someone else's helm may not touch: the owner's base, clan, market prices and home naming.
const OWNER_ONLY = /^(ship-watch$|base-|clan-|economy-|name-home-system$)/;
// Movement a squadron makes together. Anything else that moves the leader is refused while in a squadron.
const SQUAD_MOVES = new Set(['jump', 'route', 'debug-teleport']);
const EXPLORATION_LISTS = ['visited', 'surveyed', 'faintScans', 'echoTraces', 'investigated'];

async function pilotId(db, world, name, fail) {
  const pilot = typeof name === 'string' ? name.trim().toLowerCase() : '';
  if (!/^[a-z0-9_.-]{3,32}$/.test(pilot)) fail('Choose a pilot.');
  const row = (await db.query('SELECT u.id,u.username FROM users u JOIN players p ON p.user_id=u.id WHERE p.world_id=$1 AND u.username=$2', [world, pilot])).rows[0];
  if (!row) fail('That pilot is not in this world.');
  return row;
}
async function friends(db, world, a, b) {
  const [first, second] = [a, b].sort();
  return Boolean((await db.query('SELECT 1 FROM social_friendships WHERE world_id=$1 AND first_user=$2 AND second_user=$3 AND accepted', [world, first, second])).rowCount);
}
// The party a pilot belongs to, with its members in joining order (the leader first).
async function partyOf(db, world, userId) {
  const row = (await db.query(`SELECT p.* FROM social_party_members m JOIN social_parties p ON p.id=m.party_id
    WHERE m.world_id=$1 AND m.user_id=$2`, [world, userId])).rows[0];
  if (!row) return null;
  const members = (await db.query(`SELECT m.user_id AS id,u.username AS pilot FROM social_party_members m JOIN users u ON u.id=m.user_id
    WHERE m.party_id=$1 ORDER BY m.user_id=$2 DESC,m.joined_at,u.username`, [row.id, row.leader_id])).rows;
  return { ...row, members };
}
async function playerRow(db, world, userId) {
  return (await db.query('SELECT * FROM players WHERE user_id=$1 AND world_id=$2 FOR UPDATE', [userId, world])).rows[0] || null;
}
// Free seats on a ship for crew: its people capacity, less passengers already aboard.
function seats(state) {
  try { return Math.max(0, F.modules.stats(state).people - F.peopleAboard(state)); } catch { return 0; }
}
const crewRoom = state => Math.min(CREW_MAX, seats(state));
function busy(state) {
  if (state.battle) return 'is in a fight';
  if (state.interstice) return state.interstice.site?'is at a temporary signal site':'is in In-Between';
  if (state.scoop) return 'is collecting fuel';
  return '';
}

// What a member's screen shows about the party.
async function view(db, world, userId, h) {
  const party = await partyOf(db, world, userId);
  if (!party) return null;
  const rows = [];
  let leaderState = null;
  for (const m of party.members) {
    const p = (await db.query('SELECT state FROM players WHERE user_id=$1 AND world_id=$2', [m.id, world])).rows[0];
    const s = p?.state || {};
    if (m.id === party.leader_id) leaderState = s;
    let hullMax = 0;
    try { hullMax = F.modules.stats(F.logistics.init(structuredClone(s))).hull; } catch {}
    rows.push({ pilot: m.pilot, leader: m.id === party.leader_id, helm: m.id === party.helm_id, you: m.id === userId,
      hull: Math.round(s.hullHP ?? hullMax), hullMax, fuel: Math.round(s.fuel ?? 0), location: s.location || null });
  }
  const leader = rows.find(r => r.leader), helm = rows.find(r => r.helm);
  let room = null;
  if (leaderState?.battle && party.room) room = party.room;
  return { kind: party.kind, leader: leader?.pilot, helm: helm?.pilot, you: rows.find(r => r.you)?.pilot,
    members: rows, max: party.kind === 'crew' ? CREW_MAX + 1 : SQUAD_MAX, seats: party.kind === 'crew' && leaderState ? crewRoom(F.logistics.init(structuredClone(leaderState))) : null,
    room, battle: Boolean(leaderState?.battle) };
}

async function status(db, world, user, h) {
  const party = await view(db, world, user.id, h);
  const invites = (await db.query(`SELECT u.username AS pilot,i.kind FROM social_party_invites i JOIN users u ON u.id=i.from_id
    WHERE i.world_id=$1 AND i.user_id=$2 ORDER BY i.created_at`, [world, user.id])).rows;
  const sent = (await db.query(`SELECT u.username AS pilot,i.kind FROM social_party_invites i JOIN users u ON u.id=i.user_id
    WHERE i.world_id=$1 AND i.from_id=$2 ORDER BY i.created_at`, [world, user.id])).rows;
  // Friends in the same system can form a squadron.
  const me = (await db.query('SELECT state->>\'location\' AS location FROM players WHERE user_id=$1 AND world_id=$2', [user.id, world])).rows[0];
  const here = me?.location ? (await db.query(`SELECT u.username AS pilot FROM social_friendships f
    JOIN users u ON u.id=CASE WHEN f.first_user=$2 THEN f.second_user ELSE f.first_user END
    JOIN players p ON p.user_id=u.id AND p.world_id=f.world_id
    WHERE f.world_id=$1 AND $2 IN (f.first_user,f.second_user) AND f.accepted AND p.state->>'location'=$3`, [world, user.id, me.location])).rows.map(r => r.pilot) : [];
  return { party, invites, sent, here };
}

async function run(db, world, user, action, error, h) {
  const fail = (message, code = 400) => { throw error(code, message); };
  if (!action || typeof action.type !== 'string') fail('Choose a crew or squadron action.');
  await db.query('SELECT id FROM worlds WHERE id=$1 FOR UPDATE', [world]);
  const mine = await partyOf(db, world, user.id), leading = mine && mine.leader_id === user.id;
  const type = action.type;
  if (type === 'crew-invite' || type === 'squad-invite') {
    const kind = type === 'crew-invite' ? 'crew' : 'squad';
    const target = await pilotId(db, world, action.pilot, fail);
    if (target.id === user.id) fail('Choose another pilot.');
    if (!await friends(db, world, user.id, target.id)) fail('You can only invite friends.');
    if (mine && !leading) fail('Only the ' + (mine.kind === 'crew' ? 'ship\'s owner' : 'squadron leader') + ' can invite pilots.');
    if (mine && mine.kind !== kind) fail(mine.kind === 'crew' ? 'You already have a crew aboard. Release them before forming a squadron.' : 'You lead a squadron. Disband it before taking on crew.');
    if (await partyOf(db, world, target.id)) fail(target.username + ' is already flying with someone.');
    const me = await h.hydrate(db, await playerRow(db, world, user.id));
    await checkRoom(db, world, kind, mine, me, target, fail, h);
    await db.query(`INSERT INTO social_party_invites(world_id,from_id,user_id,kind) VALUES($1,$2,$3,$4)
      ON CONFLICT(world_id,from_id,user_id) DO UPDATE SET kind=excluded.kind,created_at=now()`, [world, user.id, target.id, kind]);
  } else if (type === 'party-accept') {
    const from = await pilotId(db, world, action.pilot, fail);
    const invite = (await db.query('DELETE FROM social_party_invites WHERE world_id=$1 AND from_id=$2 AND user_id=$3 RETURNING kind', [world, from.id, user.id])).rows[0];
    if (!invite) fail('This invitation is no longer open.');
    if (mine) fail(leading && mine.members.length > 1 ? 'Release your own ' + (mine.kind === 'crew' ? 'crew' : 'squadron') + ' first.' : 'Leave your current ' + (mine.kind === 'crew' ? 'crew' : 'squadron') + ' first.');
    let party = await partyOf(db, world, from.id);
    if (party && party.leader_id !== from.id) fail(from.username + ' is now flying in someone else\'s ' + (party.kind === 'crew' ? 'crew' : 'squadron') + '.');
    if (party && party.kind !== invite.kind) fail(from.username + ' changed plans. Ask for a new invitation.');
    const leaderState = await h.hydrate(db, await playerRow(db, world, from.id));
    await checkRoom(db, world, invite.kind, party, leaderState, user, fail, h);
    const mineState = await h.hydrate(db, await playerRow(db, world, user.id));
    const why = busy(mineState);
    if (why) fail('Your ship ' + why + '. Finish that first.');
    if (!party) {
      const id = require('node:crypto').randomUUID();
      await db.query('INSERT INTO social_parties(id,world_id,kind,leader_id,helm_id) VALUES($1,$2,$3,$4,$4)', [id, world, invite.kind, from.id]);
      await db.query('INSERT INTO social_party_members(world_id,party_id,user_id) VALUES($1,$2,$3)', [world, id, from.id]);
      party = { id };
    }
    await db.query('INSERT INTO social_party_members(world_id,party_id,user_id) VALUES($1,$2,$3)', [world, party.id, user.id]);
    await db.query('DELETE FROM social_party_invites WHERE world_id=$1 AND user_id=$2', [world, user.id]);
  } else if (type === 'party-decline') {
    const from = await pilotId(db, world, action.pilot, fail);
    const gone = await db.query('DELETE FROM social_party_invites WHERE world_id=$1 AND from_id=$2 AND user_id=$3', [world, from.id, user.id]);
    if (!gone.rowCount) fail('This invitation is no longer open.');
  } else if (type === 'party-cancel') {
    const to = await pilotId(db, world, action.pilot, fail);
    await db.query('DELETE FROM social_party_invites WHERE world_id=$1 AND from_id=$2 AND user_id=$3', [world, user.id, to.id]);
  } else if (type === 'party-leave') {
    // Leaving a crew puts you back in your own ship where you left it; splitting from a squadron leaves you where the
    // squadron is. The leader leaving breaks the party up.
    if (!mine) fail('You are not flying with anyone.');
    const shipState = (await db.query('SELECT state FROM players WHERE user_id=$1 AND world_id=$2', [mine.leader_id, world])).rows[0]?.state;
    if (mine.kind === 'squad' && shipState?.battle) fail('Finish the fight before splitting from the squadron.');
    if (leading) {
      await db.query('DELETE FROM social_parties WHERE id=$1', [mine.id]);
      await db.query('DELETE FROM social_party_invites WHERE world_id=$1 AND from_id=$2', [world, user.id]);
    } else {
      await db.query('DELETE FROM social_party_members WHERE world_id=$1 AND user_id=$2', [world, user.id]);
      if (mine.helm_id === user.id) await db.query('UPDATE social_parties SET helm_id=leader_id WHERE id=$1', [mine.id]);
      await dissolveIfAlone(db, mine.id);
    }
  } else if (type === 'party-remove') {
    if (!leading) fail('Only the leader can send a pilot off.', 403);
    const target = await pilotId(db, world, action.pilot, fail);
    if (target.id === user.id || !mine.members.some(m => m.id === target.id)) fail('That pilot is not in your ' + (mine.kind === 'crew' ? 'crew' : 'squadron') + '.');
    await db.query('DELETE FROM social_party_members WHERE world_id=$1 AND user_id=$2', [world, target.id]);
    if (mine.helm_id === target.id) await db.query('UPDATE social_parties SET helm_id=leader_id WHERE id=$1', [mine.id]);
    await dissolveIfAlone(db, mine.id);
  } else if (type === 'party-helm') {
    // The leader hands the helm to a member, or takes it back.
    if (!leading) fail('Only the ' + (mine?.kind === 'crew' ? 'ship\'s owner' : 'squadron leader') + ' decides who has the helm.', 403);
    const target = await pilotId(db, world, action.pilot, fail);
    if (!mine.members.some(m => m.id === target.id)) fail('That pilot is not in your ' + (mine.kind === 'crew' ? 'crew' : 'squadron') + '.');
    const shipState = (await db.query('SELECT state FROM players WHERE user_id=$1 AND world_id=$2', [mine.leader_id, world])).rows[0]?.state;
    if (shipState?.battle) fail('Change the helm after the fight.');
    await db.query('UPDATE social_parties SET helm_id=$2 WHERE id=$1', [mine.id, target.id]);
  } else if (type === 'party-room') {
    // The pilot at the helm opened an online fight for the party: the others join it with this code.
    if (!mine || mine.helm_id !== user.id) fail('Only the pilot at the helm opens the party\'s fight.', 403);
    const code = action.code == null ? null : String(action.code);
    if (code !== null && !/^[A-Z]{4}$/.test(code)) fail('Invalid room code.');
    await db.query('UPDATE social_parties SET room=$2 WHERE id=$1', [mine.id, code]);
  } else fail('Unknown crew or squadron action.');
  return status(db, world, user, h);
}
async function dissolveIfAlone(db, partyId) {
  const left = Number((await db.query('SELECT count(*) FROM social_party_members WHERE party_id=$1', [partyId])).rows[0].count);
  if (left <= 1) await db.query('DELETE FROM social_parties WHERE id=$1', [partyId]);
}
// Room for one more: free seats for crew, four ships and the same system for a squadron.
async function checkRoom(db, world, kind, party, leaderState, joining, fail, h) {
  const size = party ? party.members.length : 1;
  if (kind === 'crew') {
    const room = crewRoom(leaderState);
    if (size - 1 >= room) fail(room ? 'Every crew seat is taken (' + room + ').' : 'No free seats aboard. Drop off passengers or fit a passenger bay.');
  } else {
    if (size >= SQUAD_MAX) fail('A squadron holds at most ' + SQUAD_MAX + ' ships.');
    const other = (await db.query('SELECT state FROM players WHERE user_id=$1 AND world_id=$2', [joining.id, world])).rows[0]?.state;
    if (!other || other.location !== leaderState.location || other.interstice || leaderState.interstice) fail('Squadrons form between ships in the same system.');
    const why = busy(leaderState);
    if (why) fail('The squadron leader ' + why + '.');
  }
}

// --- Commands ---
// Whose save a command runs on. Out of a party, or for a squadron pilot's own hull report, that is your own; in a
// party, the leader's, and only from the helm.
async function route(db, world, actor, command, error, lockPlayer) {
  const fail = (message, code = 409) => { throw error(code, message); };
  const own = async () => ({ user: actor, actor, p: await lockPlayer(db, actor), party: null, routed: false });
  await db.query('SELECT id FROM worlds WHERE id=$1 FOR UPDATE', [world]);
  const party = await partyOf(db, world, actor.id);
  if (command?.type === 'squad-hull') {
    if (!party || party.kind !== 'squad' || party.leader_id === actor.id) fail('Only squadron wingmen report their own hull.', 400);
    return { ...await own(), party };
  }
  if (!party) return own();
  const helm = party.members.find(m => m.id === party.helm_id);
  if (party.helm_id !== actor.id) fail((helm?.pilot || 'Another pilot') + ' has the helm. Ask ' + (party.leader_id === actor.id ? 'them' : 'the ' + (party.kind === 'crew' ? 'owner' : 'leader')) + ' for it.');
  const leader = party.members.find(m => m.id === party.leader_id);
  if (party.leader_id !== actor.id && OWNER_ONLY.test(command.type)) fail('Only ' + leader.pilot + ' can manage their base, clan and markets.', 403);
  const owner = { id: leader.id, username: leader.pilot };
  return { user: owner, actor, p: await lockPlayer(db, owner), party, routed: party.leader_id !== actor.id };
}
// A squadron wingman's hull after a fight: it can only go down. A ship that was destroyed limps home with 1 hull.
function hull(state, command) {
  const next = structuredClone(state);
  const reported = Number.isInteger(command.hull) ? command.hull : 1;
  const max = state.hullHP ?? reported;
  next.hullHP = Math.max(1, Math.min(max, reported));
  const text = reported <= 0 ? 'Your ship was knocked out of the squadron\'s fight. Emergency jump with 1 hull.' : 'Squadron fight over. Hull at ' + next.hullHP + '.';
  next.log = [{ text, kind: 'combat' }, ...(next.log || [])].slice(0, 60);
  return { state: next, message: text };
}
// After a command on the party's ship: everyone shares the XP and the exploration; a squadron flies on together and
// splits what it gained.
async function after(db, world, ctx, before, next, command, h) {
  const party = ctx.party;
  if (!party || command.type === 'squad-hull') return;
  const others = party.members.filter(m => m.id !== party.leader_id);
  if (!others.length) return;
  const moved = next.location !== before.location || Boolean(next.interstice) !== Boolean(before.interstice);
  if (party.kind === 'squad' && moved && (next.interstice || !SQUAD_MOVES.has(command.type))) {
    throw h.error(409, 'A squadron cannot go there together. Split from the squadron first.');
  }
  // A career that starts now is seeded from what the save already holds; only the gain past that is shared.
  const xp = {}, start = (before.career?.xp ? before.career : Career.seed(before)).xp;
  for (const path of Object.keys(Career.paths)) {
    const gain = (next.career?.xp?.[path] || 0) - (start[path] || 0);
    if (gain > 0) xp[path] = gain;
  }
  const n = party.kind === 'squad' ? party.members.length : 1;
  const gained = n > 1 && !command.type.startsWith('base-industry-') ? F.logistics.components(next.cargo).map((v, i) => Math.max(0, v - F.logistics.components(before.cargo)[i])) : null;
  const credits = n > 1 ? Math.max(0, h.wallet(next) - h.wallet(before)) : 0;
  for (const m of others) {
    const mp = await playerRow(db, world, m.id);
    if (!mp) continue;
    let ms = await h.hydrate(db, mp);
    const was = structuredClone(ms), balance = h.balances(ms);
    // The leader's surveys and scans first, so a wingman can follow a jump the leader charted.
    for (const key of EXPLORATION_LISTS) if (Array.isArray(next[key])) ms[key] = [...new Set([...(ms[key] || []), ...next[key]])];
    if (next.deepScans) ms.deepScans = { ...(ms.deepScans || {}), ...next.deepScans };
    if (party.kind === 'squad' && moved) {
      // Each ship makes the jump on its own fuel.
      if (ms.location !== before.location) throw h.error(409, m.pilot + ' is not with the squadron. They need to split off first.');
      let result;
      try { result = F.act(ms, command, Date.now()); } catch { result = { error: 'cannot make that jump' }; }
      if (result.error) throw h.error(409, m.pilot + ' cannot follow: ' + result.error);
      if (result.state.location !== next.location || result.state.interstice) throw h.error(409, m.pilot + ' cannot follow on that route.');
      ms = result.state;
      h.onWingJump?.(was,ms,command);
      // The fight the squadron meets lives on the leader's ship; everyone joins it from there.
      ms.battle = null;
      // The jump itself moved the wingman's own counters; the XP for it is the leader's, granted below.
    }
    h.onWingProgress?.(was,ms,party.kind==='squad'&&moved?command:{type:'share-charts'});
    // New surveys move the career counters without paying for them twice; the XP itself is the leader's gain.
    Career.award(was, ms, { type: 'debug-party-sync' }, h.wallet);
    for (const [path, amount] of Object.entries(xp)) Career.grant(ms, path, amount);
    if (gained) {
      // A wingman's share goes into their own hold as far as it fits; the rest stays with the leader.
      const share = gained.map((g,i)=>{
        const units=Math.min(Math.floor(g/n),F.logistics.roomFor(ms,'g'+i));
        if(units>0)F.logistics.adjustGood(ms.cargo,i,units);
        return Math.max(0,units);
      });
      if (share.some(Boolean)) {
        F.logistics.addCargo(next,share.map(n=>-n));
      }
      const coin = Math.floor(credits / n);
      if (coin) { ms.credits = h.wallet(ms) + coin; next.credits = h.wallet(next) - coin; }
      const split = share.map((a, i) => a ? a + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).concat(coin ? [coin + ' Mr'] : []);
      if (split.length) ms.log = [{ text: 'Squadron share: ' + split.join(', ') + '.', kind: 'flight' }, ...(ms.log || [])].slice(0, 60);
    }
    if (moved) await h.system(db, mp, ms.location, true);
    await h.persist(db, mp, ms, 'party-' + command.type, balance);
  }
}
// The leader's ship as a member sees it: the leader's save, with the member's own name, own ship and the party.
async function state(db, world, user, own, h) {
  const party = await partyOf(db, world, user.id);
  if (!party) return { ...own, party: null };
  const info = await view(db, world, user.id, h);
  if (party.leader_id === user.id) return { ...own, party: info };
  const leader = party.members.find(m => m.id === party.leader_id);
  const lp = await playerRow(db, world, leader.id);
  const ls = await h.hydrate(db, lp);
  const shown = await h.payload(db, lp, ls, { id: leader.id, username: leader.pilot });
  return { ...shown, pilot: user.username, canImport: false, party: info, ownState: own.state, ownRevision: own.revision };
}
async function dress(db, world, ctx, response) {
  if (!ctx.party || !response || typeof response !== 'object') return response;
  const info = await view(db, world, ctx.actor.id, null);
  return { ...response, pilot: ctx.actor.username, party: info };
}
module.exports = { status, run, route, after, state, dress, hull, CREW_MAX, SQUAD_MAX };
