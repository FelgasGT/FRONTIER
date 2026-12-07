'use strict';
const FrontierOnline=(()=>{
  let latest=null;
  const legacy=(()=>{try{return JSON.parse(localStorage.getItem('frontier.flight.v2'));}catch{return null;}})();
  async function request(path,data){const r=await fetch('/api'+path,{method:data===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Frontier-CSRF':'1'},body:data===undefined?undefined:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Object.assign(new Error(value.error||'Server request failed'),{status:r.status});return value;}
  function dialog(title){const el=document.createElement('dialog');el.className='pilot-dialog';const h=document.createElement('h2');h.textContent=title;el.append(h);document.body.append(el);el.addEventListener('cancel',e=>e.preventDefault());el.showModal();return el;}
  function button(el,text,fn){const b=document.createElement('button');b.textContent=text;b.type='button';b.onclick=fn;el.append(b);return b;}
  function message(el,text){let p=el.querySelector('.pilot-error');if(!p){p=document.createElement('p');p.className='pilot-error';p.setAttribute('role','status');el.append(p);}p.textContent=text;}
  function close(el){el.close();el.remove();}
  function signin(){return new Promise(resolve=>{const el=dialog('Connect your pilot');const p=document.createElement('p');p.textContent='Your flight is saved on the server. Use the same pilot on PC and phone.';el.append(p);const form=document.createElement('form');form.innerHTML='<label>Pilot name<input name="username" autocomplete="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_.\-]+"></label><label>Password<input name="password" type="password" autocomplete="current-password" required minlength="8" maxlength="128"></label><button type="submit">Sign in</button>';el.append(form);let busy=false;async function submit(register){if(busy||!form.reportValidity())return;busy=true;message(el,'Connecting…');try{await request('/auth/'+(register?'register':'login'),Object.fromEntries(new FormData(form)));close(el);resolve();}catch(e){message(el,e.message);}finally{busy=false;}}form.onsubmit=e=>{e.preventDefault();submit(false);};button(el,'Create pilot',()=>submit(true));form.elements.username.focus();});}
  async function connect(){try{latest=await request('/state');}catch(e){if(e.status!==401)throw e;await signin();latest=await request('/state');}if(latest.canImport&&legacy?.version===1){await new Promise(resolve=>{const el=dialog('Bring your existing flight');const p=document.createElement('p');p.textContent='This browser has an older local save. Import it into this new pilot, or keep it untouched and start a fresh server flight.';el.append(p);button(el,'Import this browser’s flight',async()=>{try{latest=await request('/import',{state:legacy});try{localStorage.setItem('frontier.flight.v2.pre-database-backup',JSON.stringify(legacy));}catch{}close(el);resolve();}catch(e){message(el,e.message);}});button(el,'Start fresh; keep local save',()=>{close(el);resolve();});});}const control=document.createElement('button');control.id='pilot-account';control.textContent=latest.pilot;control.title='Pilot: '+latest.pilot;control.setAttribute('aria-label','Pilot: '+latest.pilot);control.onclick=profile;document.querySelector('.top-controls').append(control);return latest;}
  function explorationPanel(data){
    const section=document.createElement('section');
    section.className='pilot-exploration';
    const title=document.createElement('h3');
    title.textContent='Exploration data';
    const status=document.createElement('p');
    status.textContent=data.totalPoints+' exploration points · '+data.foundCount+' found · '+data.missingCount+' missing';
    section.append(title,status);
    for(const group of data.groups){
      const details=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent=group.name+' · '+group.discoveries.length+' found · '+group.missing+' missing';
      details.append(summary);
      if(group.discoveries.length){
        const list=document.createElement('ul');
        for(const discovery of group.discoveries){
          const item=document.createElement('li');
          item.textContent=stellarDisplayType(discovery.name)+' · '+discovery.points+' points';
          list.append(item);
        }
        details.append(list);
      }else{
        const empty=document.createElement('p');
        empty.textContent='No discoveries yet.';
        details.append(empty);
      }
      if(group.missingNames?.length){
        const missing=document.createElement('p');
        missing.textContent='Missing in debug mode · '+group.missingNames.map(stellarDisplayType).join(', ');
        details.append(missing);
      }
      section.append(details);
    }
    return section;
  }
  function profile(){const el=dialog('Pilot: '+latest.pilot);const p=document.createElement('p');p.textContent='One shared universe; your ship and personal inventory belong to this pilot. Group-base sharing controls are not enabled yet.';el.append(p);if(latest.exploration)el.append(explorationPanel(latest.exploration));button(el,'Download server save',()=>{const a=document.createElement('a');a.href='/api/export';a.download='frontier-pilot-save.json';a.click();});if(latest.canImport){const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.onchange=async()=>{try{const file=JSON.parse(await input.files[0].text());await request('/import',{state:file.state||file});location.reload();}catch(e){message(el,e.message);}};const label=document.createElement('label');label.textContent='Import a save into this unused pilot';label.append(input);el.append(label);}button(el,'Sign out',async()=>{await request('/auth/logout',{});location.reload();});button(el,'Back to flight',()=>close(el));}
  const requestId=()=>{const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const x=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return x.slice(0,8)+'-'+x.slice(8,12)+'-'+x.slice(12,16)+'-'+x.slice(16,20)+'-'+x.slice(20);};
  return {connect,requestId,economy:id=>request('/economy'+(id?'?system='+encodeURIComponent(id):'')),social:data=>request('/social',data),discovery:id=>request('/system-discovery?id='+encodeURIComponent(id)),async refresh(){latest=await request('/state');return latest;},async command(command,revision,id){latest=await request('/commands',{command,revision,requestId:id});return latest;}};
})();
