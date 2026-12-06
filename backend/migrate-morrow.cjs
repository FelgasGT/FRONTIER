'use strict';

const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {Pool} = require('pg');
const F = require('./game/engine.js');

const worldId = 'frontier-main';
const legacyVersion = 'frontier-catalog-20261201-v1';
const engineHash = createHash('sha256').update([
  'engine.js','logistics.js','modules.js','contracts.js','planner.js'
].map(file=>readFileSync(__dirname+'/game/'+file,'utf8')).join('\n')).digest('hex');
const [action, oldHash] = process.argv.slice(2);
if (!['migrate','rollback'].includes(action) || !/^[a-f0-9]{64}$/.test(oldHash ?? '')) {
  throw new Error('Provide migrate or rollback and the exact previous engine hash.');
}

function collectReferences(value,ids) {
  if (typeof value === 'string') {
    const match=/^\d+:\d+:\d+(?::\d+)?(?=$|[/|])/.exec(value);
    if (match) ids.add(match[0]);
  } else if (Array.isArray(value)) {
    for (const entry of value) collectReferences(entry,ids);
  } else if (value && typeof value === 'object') {
    for (const [key,entry] of Object.entries(value)) {
      collectReferences(key,ids);
      collectReferences(entry,ids);
    }
  }
}

async function migration(c,world) {
  const {rows: systems}=await c.query('SELECT system_id,data FROM systems WHERE world_id=$1',[worldId]);
  const {rows: pilots}=await c.query('SELECT state FROM players WHERE world_id=$1',[worldId]);
  const {rows: bases}=await c.query('SELECT system_id,data FROM bases WHERE world_id=$1',[worldId]);
  const references = new Set(systems.map(row=>row.system_id));
  for (const {state} of pilots) collectReferences(state,references);
  for (const base of bases) collectReferences(base,references);
  const known = [...references].filter(id=>{
    const {galaxy,sector,cell}=F.address(id);
    return cell && galaxy>=0 && galaxy<F.galaxies.length && sector>=0 && sector<F.sectors.length &&
      cell<F.frontierSide*F.frontierHeight &&
      F.catalogCandidates(world.seed,galaxy,sector,cell).some(record=>record.id===id);
  });
  F.preserveCatalogSystems(known);
  for (const {system_id} of systems) {
    if (!F.recordAt(world.seed,system_id)) throw new Error('Existing system would be lost: '+system_id);
  }

  const safetyNeighbors=new Set();
  for (const {state} of pilots) {
    const here=F.originFor(state);
    if (!here) throw new Error('Pilot location would be lost: '+state.location);
    if (!F.isMorrow(state.galaxy,state.sector)) continue;
    const range=Math.min(F.range(state),F.revealRange);
    const point=F.worldPoint(here);
    const neighbors=F.visibleCatalog(state,point,range,[point],F.catalogCandidates)
      .filter(record=>record.id!==here.id)
      .sort((a,b)=>F.navigationDistance(here,a)-F.navigationDistance(here,b));
    if (neighbors.length && !neighbors.some(record=>F.recordAt(world.seed,record.id))) {
      safetyNeighbors.add(neighbors[0].id);
    }
  }
  const retained=[...new Set([...known,...safetyNeighbors])].sort();
  await c.query('UPDATE worlds SET generator_version=$2,engine_hash=$3,catalog_preserved=$4 WHERE id=$1',
    [worldId,F.catalogVersion,engineHash,retained]);
  return {existingSystems:systems.length,retainedReferences:known.length,safetyNeighbors:safetyNeighbors.size};
}

async function main() {
  const pool=new Pool({connectionString:process.env.DATABASE_URL});
  const c=await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(7659001)');
    const {rows:[world]}=await c.query('SELECT * FROM worlds WHERE id=$1 FOR UPDATE',[worldId]);
    const forward=action==='migrate';
    const expectedVersion=forward?legacyVersion:F.catalogVersion;
    const expectedHash=forward?oldHash:engineHash;
    if (world?.generator_version!==expectedVersion || world.engine_hash!==expectedHash) {
      throw new Error('Unexpected world generator or engine hash.');
    }
    let result;
    if (forward) {
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS catalog_preserved text[] NOT NULL DEFAULT ARRAY[]::text[]');
      result=await migration(c,world);
    } else {
      await c.query('UPDATE worlds SET generator_version=$2,engine_hash=$3,catalog_preserved=ARRAY[]::text[] WHERE id=$1',
        [worldId,legacyVersion,oldHash]);
      result={rolledBack:true};
    }
    await c.query('COMMIT');
    console.log(JSON.stringify(result));
  } catch (error) {
    await c.query('ROLLBACK');
    throw error;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
