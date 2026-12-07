'use strict';

const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {Pool}=require('pg');
const F=require('./game/engine.js');

const worldId='frontier-main';
const systemId='0:0:1785058:0';
const hash=createHash('sha256').update(['engine.js','logistics.js','modules.js','contracts.js','planner.js']
  .map(file=>readFileSync(__dirname+'/game/'+file,'utf8')).join('\n')).digest('hex');
const [action,oldHash]=process.argv.slice(2);
if(!['migrate','rollback'].includes(action)||!(/^[a-f0-9]{64}$/).test(oldHash??'')){
  throw new Error('Provide migrate or rollback and the exact previous engine hash.');
}

async function main(){
  const pool=new Pool({connectionString:process.env.DATABASE_URL});
  const client=await pool.connect();
  const forward=action==='migrate';
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(7659001)');
    const {rows:[world]}=await client.query('SELECT * FROM worlds WHERE id=$1 FOR UPDATE',[worldId]);
    if(world?.generator_version!==F.catalogVersion||world.engine_hash!==(forward?oldHash:hash)){
      throw new Error('Unexpected Beta catalogue or engine hash.');
    }
    const record=F.recordAt(world.seed,systemId);
    if(record?.type!=='Accreting black hole'||record.depot!==false)throw new Error('Unexpected Anchorage definition.');
    const {rowCount}=await client.query(
      "UPDATE systems SET data=jsonb_set(data,'{depot}',to_jsonb($3::boolean)) WHERE world_id=$1 AND system_id=$2",
      [worldId,systemId,!forward]);
    const nextHash=forward?hash:oldHash;
    await client.query('UPDATE worlds SET engine_hash=$2 WHERE id=$1',[worldId,nextHash]);
    await client.query('COMMIT');
    console.log(JSON.stringify({action,engineHash:nextHash,updatedSystems:rowCount}));
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{
    client.release();
    await pool.end();
  }
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
