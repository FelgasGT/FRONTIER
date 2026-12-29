'use strict';
const DerelictUI=(()=>{
  const D=FrontierDerelicts,C=FrontierCrew,esc=v=>portEscape(String(v));
  let modal,site,frame,rooms,selected,team,ship,atlas,observer,busy=false;
  const find=q=>modal.querySelector(q);
  const number=n=>String(n).padStart(2,'0');
  const hands=()=>D.hands(state);
  function openRoom(key){
    const target=rooms.find(r=>r.key===key);
    if(!target||busy)return;
    const old=selected;
    selected=target;
    if(old.floor!==target.floor)map();
    else for(const button of modal.querySelectorAll('[data-hatch]'))
      button.setAttribute('aria-pressed',String(button.dataset.hatch===key));
    controls();
  }
  function map(){
    const area=find('.wreck-chart');
    if(!area||!area.clientWidth||!ship.naturalWidth||!atlas.naturalWidth)return;
    const width=area.clientWidth,height=area.clientHeight;
    const canvas=find('canvas'),scale=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    DeckPlans.draw(canvas.getContext('2d'),canvas.width,canvas.height,ship,atlas,frame,selected.floor);
    const unit=Math.min(height,width*ship.height/ship.width)/100;
    const pos=(x,y,w,h)=>'left:'+(width/2+x*unit)+'px;top:'+(height/2+(y-50)*unit)+'px;width:'+
      Math.max(19,w*unit)+'px;height:'+Math.max(19,h*unit)+'px';
    find('.wreck-locks').innerHTML=rooms.filter(r=>r.floor===selected.floor).map(r=>
      `<button type="button" class="${r.searched?'swept':r.bridge?'signal':''}" data-hatch="${r.key}" aria-pressed="${selected.key===r.key}" aria-label="${esc(r.title)}" title="${esc(r.title)}" style="${pos(r.x,r.y,r.w,r.h)}">${r.searched?'✓':r.bridge?'◆':''}</button>`).join('');
  }
  function refresh(){
    const modalTitle=site.drill?'Boarding drill':'Derelict vessel';
    const log=site.log;
    const steps=['Breach','Sweep','Extract'];
    const deckNames=DeckPlans.plans(frame).map(d=>d.name);
    modal.innerHTML=`
      <header><div><small>${modalTitle} &nbsp; / &nbsp; ${esc(frame.name)} class</small><h2 id="wreck-title">${esc(site.name)}</h2></div>
        <div class="wreck-tether" aria-label="Crossings remaining">${steps.map((step,i)=>`<span class="${i===log.length?'live':i<log.length?'done':''}">${i<log.length?'✓':number(i+1)} ${step}</span>`).join('')}</div>
        <button type="button" aria-label="Close boarding" data-dismiss>×</button></header>
      <div class="wreck-body">
        <section class="wreck-visual"><nav aria-label="Deck">${deckNames.map((name,i)=>`<button type="button" data-floor="${i}">${number(i+1)} ${esc(name)}</button>`).join('')}</nav>
          <div class="wreck-chart"><canvas aria-hidden="true"></canvas><div class="wreck-locks"></div></div>
          <div class="wreck-caption"><span>◆ Flight recorder</span><span>${site.complete?'Signal lost':'Select a compartment'}</span></div>
        </section>
        <section class="wreck-orders">
          <div class="wreck-intro">${site.drill?'<b>Simulation · No cargo or crew changes</b>':''}
          ${esc(site.signal)} <strong>${site.complete?'Tether released.':log.length===2?'One crossing left. The bridge is open.':'Search two rooms to unlock the bridge.'}</strong></div>
          <div class="wreck-team"></div>
          <div class="wreck-command"></div>
          <div class="wreck-log" aria-live="polite">
            <small>Suit radio &nbsp; / &nbsp; ${log.length?number(log.length)+' transmissions':'Open channel'}</small>
            ${[...log].reverse().map(entry=>`<div><b>${esc(entry.speaker)} · ${esc(rooms.find(r=>r.key===entry.key).title)}</b>
              <p>${esc(entry.report)}</p><span>+ ${esc(D.format(entry.loot))}</span>${entry.hurt?'<em>Suit breach · '+esc(entry.hurt)+'</em>':''}</div>`).join('')||
            '<p>“A line only holds for three crossings out here. Everyone comes back after each sweep.”</p>'}
          </div>
        </section>
      </div>`;
    observer.disconnect();observer.observe(find('.wreck-chart'));
    controls();map();
  }
  function controls(){
    const teamBox=find('.wreck-team'),orders=find('.wreck-command');
    const crew=hands();
    const selectedTeam=team.map(id=>crew.find(m=>m.id===id)).filter(Boolean);
    for(const b of modal.querySelectorAll('[data-floor]'))b.setAttribute('aria-pressed',String(Number(b.dataset.floor)===selected.floor));
    if(site.complete){
      teamBox.hidden=true;
      orders.innerHTML=`<h3>${site.log.some(e=>rooms.find(r=>r.key===e.key).bridge)?'Recorder retrieved':'Recorder left behind'}</h3>
        <p>${site.drill?'Simulated haul':'In the hold'} · ${esc(D.format(site.log.reduce((sum,e)=>sum.map((n,i)=>n+e.loot[i]),[0,0,0])))}</p>
        <button class="primary" data-dismiss>Return to orbit</button>`;
      return;
    }
    const {risk,error}=D.preview(state,site,selected,selectedTeam);
    teamBox.innerHTML=`<small>Boarding party &nbsp; / &nbsp; ${selectedTeam.length} of 2</small>
      ${[0,1].map((i)=>`<label>${selectedTeam[i]?'<img alt="" src="'+esc(C.portrait(selectedTeam[i]))+'">':'<span>+</span>'}
        <select data-hand="${i}" aria-label="Boarding crewmate ${i+1}">
        ${i?'<option value="">Add a second specialist</option>':crew.length?'':'<option>No crew on duty</option>'}
        ${crew.map(m=>`<option value="${esc(m.id)}" ${m.id===team[i]?'selected':''} ${m.id===team[1-i]?'disabled':''}>${esc(m.nick)} · ${esc(C.ROLES[m.role].name)} L${m.level}${C.injured(m)?' · Injured':''}</option>`).join('')}
        </select></label>`).join('')}`;
    orders.innerHTML=`<small>Search target</small>
      <select aria-label="Compartment" data-room>${rooms.map(r=>`<option value="${r.key}" ${r.key===selected.key?'selected':''}>${number(r.floor+1)} / ${esc(r.title)}${r.searched?' ✓':r.locked?' · Locked':''}</option>`).join('')}</select>
      <div class="wreck-risk"><strong>${esc(selected.hazard)}</strong><span>${risk}% injury risk</span></div>
      <p>Send ${selected.role==='engineer'||selected.role==='explorer'?'an':'a'} ${C.ROLES[selected.role].name.toLowerCase()} to reduce risk. A medic can help.</p>
      <div class="wreck-yield">${selected.searched?'Recovered':'Salvage'} · ${esc(D.format(selected.loot))}${selected.bridge&&!site.drill?' · Flight recorder · '+D.recorderValue+' Mr at port':''}</div>
      <button class="primary" type="button" data-sweep ${error?'disabled':''}>${selected.bridge?'Retrieve recorder':'Send boarding party'}</button>
      <div role="status">${esc(error)}</div>`;
  }
  async function search(){
    if(busy||site.complete)return;
    const command={type:'derelict',op:'search',id:site.id,drill:site.drill,step:site.log.length,team,room:selected.key};
    busy=true;
    modal.classList.add('crossing');
    const send=find('[data-sweep]');
    send.disabled=true;send.textContent='Crossing the tether…';
    try{
      const [ok]=await Promise.all([change(command),new Promise(resolve=>setTimeout(resolve,850))]);
      const updated=D.inspect(state,site.drill);
      if(!updated||updated.id!==site.id){modal.close();return;}
      if(updated.log.length===site.log.length&&!ok){
        controls();
        find('[role=status]').textContent=document.getElementById('feedback')?.textContent||'Contact interrupted. Try again.';
        return;
      }
      site=updated;rooms=D.rooms(site);
      selected=rooms.find(r=>r.bridge&&!r.locked&&!r.searched)||
        rooms.find(r=>r.floor===selected.floor&&!r.searched&&!r.locked)||rooms.find(r=>!r.searched&&!r.locked)||selected;
      refresh();
    }finally{busy=false;modal.classList.remove('crossing');}
  }
  async function open(drill=false){
    if(busy||modal?.open)return;
    if(drill===true){
      busy=true;
      try{if(!await change({type:'derelict',op:'debug'}))return;}finally{busy=false;}
    }
    site=D.inspect(state,drill===true);
    if(!site||site.complete)return;
    frame=Frontier.logistics.hulls[site.hull];
    rooms=D.rooms(site);
    selected=rooms.find(r=>r.bridge&&!r.locked)||rooms.find(r=>!r.locked&&!r.searched);
    team=hands().slice(0,1).map(m=>m.id);
    if(!modal){
      modal=document.createElement('dialog');modal.className='wreck-link';modal.setAttribute('aria-labelledby','wreck-title');
      document.body.append(modal);
      observer=new ResizeObserver(map);
      modal.onclose=()=>observer.disconnect();
      modal.oncancel=e=>{if(busy)e.preventDefault();};
      modal.onchange=e=>{
        if(busy)return;
        if(e.target.matches('[data-room]'))openRoom(e.target.value);
        if(e.target.matches('[data-hand]')){
          team[Number(e.target.dataset.hand)]=e.target.value;
          team=team.filter(Boolean);controls();
        }
      };
      modal.onclick=e=>{
        const b=e.target.closest('button');
        if(!b||busy)return;
        if(b.hasAttribute('data-dismiss'))modal.close();
        if(b.dataset.hatch)openRoom(b.dataset.hatch);
        if(b.dataset.floor)openRoom(rooms.find(r=>r.floor===Number(b.dataset.floor)).key);
        if(b.hasAttribute('data-sweep'))search();
      };
    }
    ship=new Image();atlas=new Image();
    ship.onload=atlas.onload=map;
    ship.src=hullSprite(frame.id);atlas.src='deck-rooms.png';
    refresh();modal.showModal();
  }
  return {open};
})();
