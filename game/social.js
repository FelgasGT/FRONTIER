'use strict';
const FrontierSocial=(()=>{
  let snapshot=null,pending=false,message='';
  const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const action=(label,type,value='',field='pilot')=>'<button type="button" data-social-type="'+type+'" data-'+field+'="'+escape(value)+'">'+label+'</button>';
  const form=(type,label,name,prompt)=>'<form data-social-type="'+type+'"><label>'+label+
    '<input name="'+name+'" required maxlength="32" autocomplete="off"></label><button type="submit">'+prompt+'</button></form>';
  const row=(pilot,description,controls)=>'<li><span><strong>'+escape(pilot)+'</strong>'+(description?'<small>'+description+'</small>':'')+
    '</span><span class="social-row-actions">'+controls+'</span></li>';
  const list=(items,empty)=>items.length?'<ul class="social-list">'+items.join('')+'</ul>':'<p class="subtle">'+empty+'</p>';
  async function update(root,command){
    if(pending)return;
    pending=true;
    if(command)message='';
    try{
      const data=await FrontierOnline.social(command);
      const changed=JSON.stringify(data)!==JSON.stringify(snapshot);
      snapshot=data;
      if(command)message='Saved.';
      if(command||changed||!root.hasChildNodes())draw(root);
    }catch(error){
      message=error.message;
      draw(root);
    }finally{pending=false;}
  }
  const roleName=m=>m.leader||m.owner?'Leader':globalThis.FrontierClan?.roles[m.role]?.name||'Member';
  const roleButton=(member,role)=>'<button type="button" data-social-type="clan-role" data-pilot="'+escape(member.pilot)+'" data-role="'+role+'"'+
    (member.role===role?' aria-pressed="true" disabled':'')+'>'+globalThis.FrontierClan.roles[role].name+'</button>';
  // Each permission toggles against the role default; a change away from the default is stored as an override.
  function permissionButtons(member){
    const Clan=globalThis.FrontierClan,defaults=Clan.roles[member.role]?.perms||[];
    return '<div class="clan-perms">'+Object.entries(Clan.permissions).map(([key,label])=>{
      const on=member.perms.includes(key),next=!on,value=next===defaults.includes(key)?'default':next?'allow':'deny';
      const overridden=Object.hasOwn(member.overrides||{},key);
      return '<button type="button" class="clan-perm'+(on?' on':'')+(overridden?' custom':'')+'" data-social-type="clan-permission" data-pilot="'+escape(member.pilot)+
        '" data-permission="'+key+'" data-value="'+value+'" aria-pressed="'+on+'" title="'+(overridden?'Custom for this pilot':'Role default')+'">'+label+'</button>';
    }).join('')+'</div>';
  }
  function memberRow(clan,member){
    const custom=Object.keys(member.overrides||{}).length;
    let controls='';
    if(member.manageable){
      controls=(clan.leader?['recruit','member','officer']:['recruit','member']).map(role=>roleButton(member,role)).join('')+
        (clan.leader||clan.perms?.includes('invite')?action('Remove','clan-remove',member.pilot):'');
    }
    const details=member.manageable&&clan.leader?'<details class="clan-member-perms" data-pilot="'+escape(member.pilot)+'"><summary>Permissions'+(custom?' · '+custom+' custom':'')+'</summary>'+permissionButtons(member)+'</details>':'';
    return '<li><span><strong>'+escape(member.pilot)+'</strong><small>'+roleName(member)+(member.rank?' · rank '+member.rank:'')+(custom?' · '+custom+' custom permission'+(custom===1?'':'s'):'')+'</small>'+details+
      '</span><span class="social-row-actions">'+controls+'</span></li>';
  }
  // Clan level and the perks it unlocks for every member.
  function standingMarkup(standing){
    if(!standing)return '';
    const pct=Math.round(Math.max(0,Math.min(1,standing.progress))*100);
    return '<div class="clan-standing"><div class="clan-standing-head"><b>Clan level '+standing.level+'</b><small>'+
      (standing.next?standing.xp.toLocaleString()+' / '+standing.next.toLocaleString()+' XP':'Max level')+'</small></div>'+
      '<div class="career-bar"><progress max="100" value="'+pct+'" aria-label="Progress to the next clan level"></progress></div>'+
      '<p class="subtle">Clan XP is a fifth of every member\'s career XP, plus 150 per base building level and 300 per repelled raid.</p>'+
      '<ul class="perk-list">'+standing.perks.map(perk=>'<li class="perk'+(perk.unlocked?' on':'')+'"><b>'+escape(perk.name)+'</b><small>Level '+perk.level+' · '+escape(perk.info)+'</small></li>').join('')+'</ul></div>';
  }
  function draw(root){
    const data=snapshot??{friends:[],clan:null,invites:[]};
    const friends=data.friends.filter(f=>f.accepted).map(f=>row(f.pilot,'',action('Remove','friend-remove',f.pilot)));
    const requests=data.friends.filter(f=>!f.accepted).map(f=>row(f.pilot,f.outgoing?'Sent':'Incoming',
      f.outgoing?action('Cancel','friend-remove',f.pilot):
        action('Accept','friend-accept',f.pilot)+action('Decline','friend-remove',f.pilot)));
    const clan=data.clan;
    const invites=data.invites.map(invite=>row(invite.name,'Invited by '+escape(invite.leader),
      action('Join','clan-accept',invite.id,'clan')+action('Decline','clan-decline',invite.id,'clan')));
    const openPerms=new Set([...root.querySelectorAll('details[data-pilot][open]')].map(details=>details.dataset.pilot));
    const previousInputs=Object.fromEntries([...root.querySelectorAll('input[name]')].map(input=>[
      input.form.dataset.socialType,input.value
    ]));
    root.innerHTML='<header class="social-heading"><h2>Social</h2><button type="button" data-social-refresh>Refresh</button></header>'+
      '<p class="social-status" role="status">'+escape(message||(snapshot?'':'Loading social lists…'))+'</p>'+
      '<div class="social-layout"><section class="panel"><h3>Friends</h3>'+
      form('friend-request','Pilot name','pilot','Send request')+list(friends,'No friends added yet.')+
      '<h4>Friend requests</h4>'+list(requests,'No pending requests.')+'</section>'+
      '<section class="panel"><h3>Clan</h3>'+
      (clan?'<h4>'+escape(clan.name)+'</h4><p class="subtle">Your role: '+roleName(clan)+'</p>'+standingMarkup(clan.standing)+list(clan.members.map(member=>memberRow(clan,member)),'')+
        (clan.perms?.includes('invite')||clan.leader?form('clan-invite','Pilot name','pilot','Invite'):'')+action('Leave clan','clan-leave'):
        form('clan-create','Clan name','name','Create clan')+'<h4>Clan invitations</h4>'+list(invites,'No clan invitations.'))+
      '</section></div>';
    for(const input of root.querySelectorAll('input[name]'))input.value=previousInputs[input.form.dataset.socialType]??'';
    for(const details of root.querySelectorAll('details[data-pilot]'))details.open=openPerms.has(details.dataset.pilot);
  }
  function mount(root){
    if(!root.hasChildNodes())draw(root);
    root.onclick=event=>{
      const control=event.target.closest('button');
      if(!control||control.type==='submit')return;
      if(control.hasAttribute('data-social-refresh')){update(root);return;}
      if(!control.dataset.socialType)return;
      const {socialType:type,pilot,clan,role,permission,value}=control.dataset;
      update(root,{type,pilot,clan,role,permission,value});
    };
    root.onsubmit=event=>{
      const form=event.target;
      if(!form.dataset.socialType)return;
      event.preventDefault();
      update(root,{type:form.dataset.socialType,...Object.fromEntries(new FormData(form))});
    };
    update(root);
  }
  return {mount};
})();
