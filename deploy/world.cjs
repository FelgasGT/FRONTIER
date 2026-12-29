'use strict';

const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {Pool}=require('pg');
const files=['engine.js','logistics.js','modules.js','contracts.js','planner.js'];
const hash=dir=>createHash('sha256').update(files.map(file=>readFileSync(dir+'/'+file,'utf8')).join('\n')).digest('hex');
const game='/app/game',previous='/previous';
const [mode,oldHash]=process.argv.slice(2);
const nextHash=hash(game);
const stable=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
function configure(F,world){
  const preserved={
    preserveCatalogSystems:'catalog_preserved',preserveHumanSignals:'human_signal_preserved',
    preserveBodyCatalog:'body_catalog_preserved',preserveAmmoniaCatalog:'ammonia_catalog_preserved',
    preserveEarthlikeCatalog:'earthlike_catalog_preserved',preserveRogueCatalog:'rogue_catalog_preserved',
    preserveVarietyCatalog:'variety_catalog_preserved',preserveNebulaCatalog:'nebula_catalog_preserved',
    preserveNebulaFinds:'nebula_finds_preserved',preserveStellarStages:'stellar_stages_preserved',
    preserveStellarFamilies:'stellar_families_preserved',preserveStellarVariables:'stellar_variables_preserved',
    preserveStellarEnvironments:'stellar_environments_preserved',
    preserveStellarBinaries:'stellar_binaries_preserved',preserveRogueWorlds:'rogue_worlds_preserved',
  };
  for(const [method,column] of Object.entries(preserved))F[method]?.(world[column]??[]);
}
async function run(){
  if(!['migrate','rollback'].includes(mode)||!(/^[a-f0-9]{64}$/).test(oldHash??''))throw Error('Invalid migration arguments');
  const pool=new Pool({connectionString:process.env.DATABASE_URL,statement_timeout:120000});
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(7659001)');
    let {rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE");
    // Rogue systems join generation: before checking, every system the world knows keeps the star it had (once).
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveRogueCatalog==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS rogue_catalog_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET rogue_catalog_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved)) q ORDER BY x) WHERE w.id='frontier-main' AND w.rogue_catalog_preserved IS NULL RETURNING cardinality(rogue_catalog_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems out of rogue generation');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // The same for the newer kinds of star, planet and moon. Stars seen only through a deep scan count as known too.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveVarietyCatalog==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS variety_catalog_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET variety_catalog_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id='frontier-main' AND w.variety_catalog_preserved IS NULL RETURNING cardinality(variety_catalog_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems out of the newer types');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // And for the three newer kinds of nebula: known systems, and the clouds in and around them, stay as they are.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveNebulaCatalog==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS nebula_catalog_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET nebula_catalog_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id='frontier-main' AND w.nebula_catalog_preserved IS NULL RETURNING cardinality(nebula_catalog_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems out of the newer nebulae');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // The finds in those nebulae: systems charted before they joined keep the signals they were surveyed with.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveNebulaFinds==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS nebula_finds_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET nebula_finds_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id='frontier-main' AND w.nebula_finds_preserved IS NULL RETURNING cardinality(nebula_finds_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems without the newer nebula finds');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // Preserve the primaries of visited and remotely scanned systems before comparing engines.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveStellarStages==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_stages_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET stellar_stages_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id='frontier-main' AND w.stellar_stages_preserved IS NULL RETURNING cardinality(stellar_stages_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems with their original stellar classes');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // Keep discoveries made since the original stages joined, including nova donors.
    // Reusing the stages snapshot would erase those stages on subsequent loads.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveStellarFamilies==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_families_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET stellar_families_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id='frontier-main' AND w.stellar_families_preserved IS NULL RETURNING cardinality(stellar_families_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems with their original stars and donors');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // Keep the latest stellar families on known charts, including systems seen only by deep scan.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveStellarVariables==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_variables_preserved text[]');
      const filled=await c.query("UPDATE worlds w SET stellar_variables_preserved=ARRAY(SELECT x FROM (SELECT system_id AS x FROM systems WHERE world_id=w.id UNION SELECT unnest(w.catalog_preserved) UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object') q ORDER BY x) WHERE w.id='frontier-main' AND w.stellar_variables_preserved IS NULL RETURNING cardinality(stellar_variables_preserved) AS n");
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' known systems with their original stars and companions');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // The existing variable-star snapshot already covers the older discoveries.
    // Only send newly charted IDs to the client with this generation change.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveStellarEnvironments==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_environments_preserved text[]');
      const filled=await c.query(`UPDATE worlds w SET stellar_environments_preserved=ARRAY(
        SELECT system_id AS x FROM systems WHERE world_id=w.id
        UNION SELECT unnest(w.catalog_preserved)
        UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object'
        EXCEPT SELECT unnest(w.stellar_variables_preserved) ORDER BY x
      ) WHERE w.id='frontier-main' AND w.stellar_environments_preserved IS NULL RETURNING cardinality(stellar_environments_preserved) AS n`);
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' additional systems with their original stellar environments');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveStellarBinaries==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_binaries_preserved text[]');
      const filled=await c.query(`UPDATE worlds w SET stellar_binaries_preserved=ARRAY(
        SELECT system_id AS x FROM systems WHERE world_id=w.id
        UNION SELECT unnest(w.catalog_preserved)
        UNION SELECT jsonb_object_keys(p.state->'deepScans') FROM players p WHERE p.world_id=w.id AND jsonb_typeof(p.state->'deepScans')='object'
        EXCEPT SELECT unnest(w.stellar_variables_preserved)
        EXCEPT SELECT unnest(w.stellar_environments_preserved) ORDER BY x
      ) WHERE w.id='frontier-main' AND w.stellar_binaries_preserved IS NULL RETURNING cardinality(stellar_binaries_preserved) AS n`);
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' additional systems with their original companions');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    // Keep previously encountered rogue layouts, including remote parallax fixes.
    if(mode==='migrate'&&typeof require(game+'/engine.js').preserveRogueWorlds==='function'){
      await c.query('ALTER TABLE worlds ADD COLUMN IF NOT EXISTS rogue_worlds_preserved text[]');
      const filled=await c.query(`UPDATE worlds w SET rogue_worlds_preserved=ARRAY(
        SELECT system_id AS x FROM systems WHERE world_id=w.id AND data->>'type'='Rogue system'
        UNION SELECT scan.key FROM players p CROSS JOIN LATERAL
          jsonb_each_text(CASE WHEN jsonb_typeof(p.state->'deepScans')='object' THEN p.state->'deepScans' ELSE '{}'::jsonb END) scan
          WHERE p.world_id=w.id AND scan.value='Rogue system' ORDER BY x
      ) WHERE w.id='frontier-main' AND w.rogue_worlds_preserved IS NULL RETURNING cardinality(rogue_worlds_preserved) AS n`);
      if(filled.rowCount)console.log('Kept '+filled.rows[0].n+' previously detected rogue systems with their original planets');
      ({rows:[world]}=await c.query("SELECT * FROM worlds WHERE id='frontier-main' FOR UPDATE"));
    }
    const from=mode==='rollback'?nextHash:oldHash,to=mode==='rollback'?oldHash:nextHash;
    if(!world||world.engine_hash!==from)throw Error('Stored engine hash does not match the previous deployment');
    if(mode==='migrate'){
      if(hash(previous)!==oldHash)throw Error('Previous engine could not be verified');
      const old=require(previous+'/engine.js'),next=require(game+'/engine.js');
      if(next.catalogVersion!==world.generator_version||old.catalogVersion!==world.generator_version)
        throw Error('A catalogue version change requires a reviewed world migration');
      configure(old,world);configure(next,world);
      const {rows}=await c.query('SELECT system_id FROM systems WHERE world_id=$1',[world.id]);
      // One-time size migration. Apply only the reviewed dwarf sizing transform
      // to the previous catalogue, retaining the original database records.
      const resizeDwarfs=!old.dwarfPlanets&&typeof next.dwarfPlanets==='function';
      let resized=0;
      for(const {system_id:id} of rows){
        const before=old.recordAt(world.seed,id),after=next.recordAt(world.seed,id);
        const expected=before&&old.generateSystem(world.seed,before);
        if(resizeDwarfs&&expected){
          const planets=next.dwarfPlanets(world.seed,expected,expected.planets);
          if(planets!==expected.planets){
            if(planets.length!==expected.planets.length||
              planets.some((p,i)=>p.name!==expected.planets[i].name||p.phase!==expected.planets[i].phase)||
              planets.filter(p=>p.diameterKm>=expected.diameterKm*.4).length>1)
              throw Error('Invalid dwarf planet migration at '+id);
            expected.planets=planets;
            resized++;
          }
        }
        if(Boolean(before)!==Boolean(after)||(before&&stable(expected)!==stable(next.generateSystem(world.seed,after))))
          throw Error('Generated data changed at '+id+'; a reviewed world migration is required');
      }
      if(resizeDwarfs)console.log('Verified dwarf sizing in '+resized+' systems');
      console.log('Verified '+rows.length+' generated system records');
    }
    await c.query(`CREATE TABLE IF NOT EXISTS world_engine_migrations(
      id bigserial PRIMARY KEY,world_id text REFERENCES worlds(id),previous_hash text NOT NULL,
      next_hash text NOT NULL,kind text NOT NULL,created_at timestamptz NOT NULL DEFAULT now())`);
    await c.query('INSERT INTO world_engine_migrations(world_id,previous_hash,next_hash,kind) VALUES($1,$2,$3,$4)',
      [world.id,from,to,'git-deploy-'+mode]);
    await c.query('UPDATE worlds SET engine_hash=$2 WHERE id=$1',[world.id,to]);
    await c.query('COMMIT');
  }catch(error){await c.query('ROLLBACK');throw error;}
  finally{c.release();await pool.end();}
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
