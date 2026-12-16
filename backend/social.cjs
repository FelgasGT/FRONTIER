'use strict';
const {randomUUID}=require('node:crypto');
const F=require('./game/engine.js');
require('./game/homebase-v2.js')(F);
const Clan=require('./game/clanbase.js')(F);
const Career=require('./game/career.js')(F);

async function membership(db,world,user){
  const found=await db.query(`SELECT c.id,c.name,c.owner_id,m.role,m.permissions FROM social_clan_members m JOIN social_clans c
    ON c.world_id=m.world_id AND c.id=m.clan_id WHERE m.world_id=$1 AND m.user_id=$2`,[world,user]);
  return found.rows[0]??null;
}
async function status(db,world,user){
  const friends=await db.query(`SELECT u.username AS pilot, f.accepted, f.requested_by=$2 AS outgoing
    FROM social_friendships f JOIN users u ON u.id=CASE WHEN f.first_user=$2 THEN f.second_user ELSE f.first_user END
    WHERE f.world_id=$1 AND $2 IN (f.first_user,f.second_user) ORDER BY u.username`,[world,user.id]);
  const clan=await membership(db,world,user.id);
  if(clan){
    const members=await db.query(`SELECT u.username AS pilot,u.id=$3 AS owner,m.role,m.permissions,p.state->'career'->'xp' AS xp FROM social_clan_members m
      JOIN users u ON u.id=m.user_id LEFT JOIN players p ON p.user_id=m.user_id AND p.world_id=m.world_id
      WHERE m.world_id=$1 AND m.clan_id=$2 ORDER BY owner DESC,u.username`,
      [world,clan.id,clan.owner_id]);
    const base=(await db.query('SELECT data FROM bases WHERE world_id=$1 AND clan_id=$2',[world,clan.id])).rows[0]?.data??null;
    clan.standing=Career.clanSummary(members.rows.map(row=>row.xp),base);
    clan.leader=clan.owner_id===user.id;
    const self={role:clan.role,permissions:clan.permissions,leader:clan.leader};
    clan.perms=Clan.effective(self);
    clan.role=Clan.roleOf(self);
    clan.members=members.rows.map(row=>{
      const target={role:row.role,permissions:row.permissions,leader:row.owner};
      const rank=Object.values(row.xp||{}).reduce((sum,xp)=>sum+Career.levelOf(Number(xp)||0),0);
      return {pilot:row.pilot,owner:row.owner,role:Clan.roleOf(target),overrides:row.permissions||{},perms:Clan.effective(target),manageable:Clan.canManage(self,target),rank};
    });
    clan.permissionNames=Clan.permissions;
    delete clan.owner_id;delete clan.permissions;
  }
  const invites=await db.query(`SELECT c.id,c.name,u.username AS leader FROM social_clan_invites i JOIN social_clans c
    ON c.world_id=i.world_id AND c.id=i.clan_id JOIN users u ON u.id=c.owner_id
    WHERE i.world_id=$1 AND i.user_id=$2 ORDER BY c.name`,[world,user.id]);
  return {friends:friends.rows,clan,invites:invites.rows};
}
async function run(db,world,user,action,error){
  const fail=(message,code=400)=>{throw error(code,message);};
  if(!action||typeof action.type!=='string')fail('Choose a social action.');
  await db.query('SELECT id FROM worlds WHERE id=$1 FOR UPDATE',[world]);
  const findPilot=async()=>{
    const name=typeof action.pilot==='string'?action.pilot.trim().toLowerCase():'';
    if(!/^[a-z0-9_.-]{3,32}$/.test(name))fail('Enter a pilot name.');
    const result=await db.query(`SELECT u.id FROM users u JOIN players p ON p.user_id=u.id
      WHERE p.world_id=$1 AND u.username=$2`,[world,name]);
    const id=result.rows[0]?.id;
    if(!id||id===user.id)fail('Choose another pilot in this world.');
    return id;
  };
  if(['friend-request','friend-accept','friend-remove'].includes(action.type)){
    const target=await findPilot();
    const [first,second]=[user.id,target].sort();
    const params=[world,first,second];
    if(action.type==='friend-request'){
      const created=await db.query(`INSERT INTO social_friendships(world_id,first_user,second_user,requested_by)
        VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[...params,user.id]);
      if(!created.rowCount)fail('A friendship or request already exists.');
    }else if(action.type==='friend-accept'){
      const accepted=await db.query(`UPDATE social_friendships SET accepted=true
        WHERE world_id=$1 AND first_user=$2 AND second_user=$3 AND requested_by=$4 AND NOT accepted`,[...params,target]);
      if(!accepted.rowCount)fail('There is no incoming request from this pilot.');
    }else{
      const removed=await db.query('DELETE FROM social_friendships WHERE world_id=$1 AND first_user=$2 AND second_user=$3',params);
      if(!removed.rowCount)fail('There is no friendship or request to remove.');
    }
  }else if(action.type==='clan-create'){
    if(await membership(db,world,user.id))fail('Leave your current clan first.');
    const name=typeof action.name==='string'?action.name.normalize('NFKC').trim().replace(/ +/g,' '):'';
    if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'\-]{2,31}$/u.test(name))fail('Choose a clan name with 3–32 letters, numbers, or spaces.');
    const id=randomUUID();
    const created=await db.query('INSERT INTO social_clans(id,world_id,name,owner_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [id,world,name,user.id]);
    if(!created.rowCount)fail('A clan already uses that name.');
    await db.query('INSERT INTO social_clan_members(world_id,clan_id,user_id) VALUES($1,$2,$3)',[world,id,user.id]);
    await db.query('DELETE FROM social_clan_invites WHERE world_id=$1 AND user_id=$2',[world,user.id]);
  }else if(action.type==='clan-invite'){
    const clan=await membership(db,world,user.id);
    if(!clan||!Clan.can({...clan,leader:clan.owner_id===user.id},'invite'))fail('Your clan role cannot invite pilots.',403);
    const target=await findPilot();
    if(await membership(db,world,target))fail('This pilot already belongs to a clan.');
    await db.query('INSERT INTO social_clan_invites(world_id,clan_id,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [world,clan.id,target]);
  }else if(action.type==='clan-accept'||action.type==='clan-decline'){
    if(typeof action.clan!=='string'||!/^([a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(action.clan))fail('Choose a clan invitation.');
    if(action.type==='clan-accept'&&await membership(db,world,user.id))fail('Leave your current clan first.');
    const invite=await db.query('DELETE FROM social_clan_invites WHERE world_id=$1 AND clan_id=$2 AND user_id=$3',
      [world,action.clan,user.id]);
    if(!invite.rowCount)fail('This invitation is unavailable.');
    if(action.type==='clan-accept'){
      await db.query('INSERT INTO social_clan_members(world_id,clan_id,user_id) VALUES($1,$2,$3)',[world,action.clan,user.id]);
      await db.query('DELETE FROM social_clan_invites WHERE world_id=$1 AND user_id=$2',[world,user.id]);
    }
  }else if(action.type==='clan-leave'){
    const clan=await membership(db,world,user.id);
    if(!clan)fail('You do not belong to a clan.');
    await db.query('DELETE FROM social_clan_members WHERE world_id=$1 AND user_id=$2',[world,user.id]);
    if(clan.owner_id===user.id){
      const roster=await db.query(`SELECT user_id FROM social_clan_members WHERE world_id=$1 AND clan_id=$2
        ORDER BY joined_at,user_id LIMIT 1`,[world,clan.id]);
      const successor=roster.rows[0]?.user_id;
      if(successor)await db.query('UPDATE social_clans SET owner_id=$3 WHERE world_id=$1 AND id=$2',[world,clan.id,successor]);
      else{
        // A dissolved clan's base is removed and its systems become unowned.
        await db.query('DELETE FROM bases WHERE world_id=$1 AND clan_id=$2',[world,clan.id]);
        await db.query('UPDATE systems SET owner_clan_id=NULL,claimed_at=NULL WHERE world_id=$1 AND owner_clan_id=$2',[world,clan.id]);
        await db.query('DELETE FROM social_clans WHERE world_id=$1 AND id=$2',[world,clan.id]);
      }
    }
  }else if(['clan-role','clan-permission','clan-remove'].includes(action.type)){
    const clan=await membership(db,world,user.id);
    if(!clan)fail('You do not belong to a clan.');
    const self={role:clan.role,permissions:clan.permissions,leader:clan.owner_id===user.id};
    const target=await findPilot();
    const row=(await db.query('SELECT role,permissions FROM social_clan_members WHERE world_id=$1 AND clan_id=$2 AND user_id=$3 FOR UPDATE',[world,clan.id,target])).rows[0];
    if(!row)fail('That pilot is not in your clan.');
    const other={role:row.role,permissions:row.permissions,leader:target===clan.owner_id};
    if(action.type==='clan-remove'){
      if(other.leader||!(self.leader||Clan.can(self,'invite')&&Clan.canManage(self,other)))fail('You cannot remove this pilot.',403);
      await db.query('DELETE FROM social_clan_members WHERE world_id=$1 AND user_id=$2',[world,target]);
    }else if(action.type==='clan-role'){
      if(!Clan.roles[action.role]||!Clan.canManage(self,other,action.role))fail('You cannot give this pilot that role.',403);
      await db.query('UPDATE social_clan_members SET role=$3 WHERE world_id=$1 AND user_id=$2',[world,target,action.role]);
    }else{
      if(!self.leader)fail('Only the clan leader can set individual permissions.',403);
      if(other.leader)fail('The leader already has every permission.');
      if(!Clan.permissions[action.permission]||!['allow','deny','default'].includes(action.value))fail('Choose a permission and a setting.');
      const overrides={...(row.permissions||{})};
      if(action.value==='default')delete overrides[action.permission];else overrides[action.permission]=action.value==='allow';
      await db.query('UPDATE social_clan_members SET permissions=$3 WHERE world_id=$1 AND user_id=$2',[world,target,overrides]);
    }
  }else fail('Unknown social action.');
  return status(db,world,user);
}
module.exports={status,run};
