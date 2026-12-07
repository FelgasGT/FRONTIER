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

const fields=({type,mass,primaryMass,diameterKm})=>({type,mass,primaryMass,diameterKm});

async function main(){
  const pool=new Pool({connectionString:process.env.DATABASE_URL});
  const client=await pool.connect();
  const forward=action==='migrate';
  const previousHash=forward?oldHash:hash,nextHash=forward?hash:oldHash;
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(7659001)');
    const {rows:[world]}=await client.query('SELECT * FROM worlds WHERE id=$1 FOR UPDATE',[worldId]);
    if(world?.generator_version!==F.catalogVersion||world.engine_hash!==previousHash){
      throw new Error('Unexpected Beta catalogue or engine hash.');
    }
    const record=F.recordAt(world.seed,systemId);
    if(record?.type!=='Accreting black hole'||!record.depot)throw new Error('Unexpected Anchorage definition.');
    const hole=fields(F.withStellarDiameters(record));
    const prior=fields(F.withStellarDiameters({...record,type:'Yellow dwarf',mass:1.28,primaryMass:1.28}));
    const from=forward?prior:hole,to=forward?hole:prior;
    const {rows:[stored]}=await client.query('SELECT data FROM systems WHERE world_id=$1 AND system_id=$2 FOR UPDATE',[worldId,systemId]);
    if(stored&&['type','mass','primaryMass'].some(key=>stored.data[key]!==from[key])){
      throw new Error('The saved primary differs from the expected Anchorage definition.');
    }
    await client.query('UPDATE systems SET data=data || $3::jsonb WHERE world_id=$1 AND system_id=$2',[worldId,systemId,JSON.stringify(to)]);
    const revised=await client.query(
      "UPDATE players SET state=jsonb_set(state,ARRAY['deepScans',$2],to_jsonb($4::text),false),revision=revision+1 "+
      "WHERE world_id=$1 AND state->'deepScans'->>$2=$3",[worldId,systemId,from.type,to.type]);
    await client.query('UPDATE worlds SET engine_hash=$2 WHERE id=$1',[worldId,nextHash]);
    await client.query('COMMIT');
    console.log(JSON.stringify({action,engineHash:nextHash,materialized:Boolean(stored),revisedSpectralScans:revised.rowCount}));
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{
    client.release();
    await pool.end();
  }
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
