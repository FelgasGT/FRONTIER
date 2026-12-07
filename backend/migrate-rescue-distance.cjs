// Rescue distance migration. Apply only with the old API stopped.
const {Pool}=require('pg'),fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const F=require('./game/engine.js');
const nextHash=crypto.createHash('sha256').update(['engine.js','logistics.js','modules.js','contracts.js','planner.js'].map(n=>fs.readFileSync(__dirname+'/game/'+n,'utf8')).join('\n')).digest('hex');
const pool=new Pool({connectionString:process.env.DATABASE_URL});
(async()=>{const c=await pool.connect();try{
 await c.query('BEGIN');const w=(await c.query('SELECT * FROM worlds WHERE id=$1 FOR UPDATE',['frontier-main'])).rows[0];
 if(!w)throw new Error('Missing world');
 if(process.argv.includes('--rollback')){
  assert.equal(w.engine_hash,nextHash,'Unexpected candidate engine; rollback refused');
  const previous=process.env.PREVIOUS_ENGINE_HASH;
  assert.match(previous,/^[a-f0-9]{64}$/);
  await c.query('INSERT INTO world_engine_migrations(world_id,previous_hash,next_hash,kind) VALUES($1,$2,$3,$4)',[w.id,nextHash,previous,'rescue-distance-rollback']);
  await c.query('UPDATE worlds SET engine_hash=$1 WHERE id=$2',[previous,w.id]);await c.query('COMMIT');
  console.log('Restored previous engine metadata');
  return;
 }
 if(w.engine_hash===nextHash){await c.query('ROLLBACK');console.log('Engine metadata already current');return;}
 assert.equal(w.engine_hash,process.env.PREVIOUS_ENGINE_HASH,'Unexpected previous engine; migration refused');
 const records=await c.query('SELECT system_id,data FROM systems WHERE world_id=$1',[w.id]);
 for(const row of records.rows)assert.deepEqual(JSON.parse(JSON.stringify(F.generateSystem(w.seed,F.recordAt(w.seed,row.system_id)))),row.data,'Stored system would change');
 if(process.argv.includes('--verify')){await c.query('ROLLBACK');console.log('Verified unchanged systems:',records.rowCount);return;}
 await c.query('CREATE TABLE IF NOT EXISTS world_engine_migrations(id bigserial PRIMARY KEY,world_id text REFERENCES worlds(id),previous_hash text NOT NULL,next_hash text NOT NULL,kind text NOT NULL,created_at timestamptz NOT NULL DEFAULT now())');
 await c.query('INSERT INTO world_engine_migrations(world_id,previous_hash,next_hash,kind) VALUES($1,$2,$3,$4)',[w.id,w.engine_hash,nextHash,'rescue-distance-v1']);
 await c.query('UPDATE worlds SET engine_hash=$1 WHERE id=$2',[nextHash,w.id]);await c.query('COMMIT');
 console.log('Engine metadata migrated; verified unchanged systems:',records.rowCount);
 }catch(e){await c.query('ROLLBACK');console.error('Migration refused:',e.name,e.code||'');process.exitCode=1;}finally{c.release();await pool.end();}
})().catch(e=>{console.error(e.name);process.exitCode=1;});
