'use strict';
// Colony plot rework: rules changed (free placement, links, colony kit), saved bases keep working
// because layouts resolve from legacy saves. Only the engine hash needs to move.

const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {Pool} = require('pg');
const F = require('./game/engine.js');

const worldId = 'frontier-main';
const engineHash = createHash('sha256').update([
  'engine.js','logistics.js','modules.js','contracts.js','planner.js'
].map(file=>readFileSync(__dirname+'/game/'+file,'utf8')).join('\n')).digest('hex');
const [action, oldHash] = process.argv.slice(2);
if (!['migrate','rollback'].includes(action) || !/^[a-f0-9]{64}$/.test(oldHash ?? '')) {
  throw new Error('Provide migrate or rollback and the exact previous engine hash.');
}

async function main() {
  const pool = new Pool({connectionString:process.env.DATABASE_URL});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(7659001)');
    const {rows:[world]} = await client.query('SELECT * FROM worlds WHERE id=$1 FOR UPDATE',[worldId]);
    const forward = action==='migrate';
    if (world?.generator_version!==F.catalogVersion || world.engine_hash!==(forward?oldHash:engineHash)) {
      throw new Error('Unexpected Beta generator or engine hash.');
    }
    await client.query('UPDATE worlds SET engine_hash=$2 WHERE id=$1',[worldId,forward?engineHash:oldHash]);
    await client.query('COMMIT');
    console.log(JSON.stringify({action,engineHash:forward?engineHash:oldHash}));
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
