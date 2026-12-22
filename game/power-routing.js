'use strict';
// A single local draft for the bridge and the ship inspector. Only Apply sends a command.
const ShipPower=(()=>{
  const M=Frontier.modules;
  const labels=['Thrusters','Capacitor','Shields','Utility'];
  const details=['Acceleration and handling','Recharge for weapons and boost','Shield recharge','Fuel collection and mineral scans'];
  const same=(a,b)=>a.every((n,i)=>n===b[i]);
  const name=r=>Object.keys(M.powerPresets).find(k=>same(r,M.powerPresets[k]))||'Custom';
  const ticks=n=>'<span class="route-ticks" aria-hidden="true">'+[0,1,2,3].map(i=>'<i'+(i<n?' class="lit"':'')+'></i>').join('')+'</span>';
  const hint=r=>labels.map((label,i)=>label+' '+r[i]).join(' · ');
  function summary(){
    const r=M.routingOf(state);
    return '<button class="route-summary" data-route-power type="button" title="'+hint(r)+'">'+
      '<span>Power routing <b>'+name(r)+'</b></span><strong>'+r.join(' / ')+'  ›</strong></button>';
  }
  const panel=document.createElement('dialog');
  panel.className='power-routing';
  panel.setAttribute('aria-labelledby','route-title');
  document.body.append(panel);
  let draft,sending=false;
  function show(){
    if(panel.open)return;
    const fit=M.stats(state);
    draft=M.routingOf(state).slice();
    panel.innerHTML='<header><div><small>Reactor control</small><h2 id="route-title">Power routing</h2></div>'+
      '<button data-close type="button" aria-label="Close power routing">×</button></header>'+
      '<div class="route-capacity"><span>Installed load</span><meter min="0" max="'+Math.max(fit.supply,1)+'" value="'+fit.draw+'"></meter>'+
      '<b>'+fit.draw+' / '+fit.supply+'</b></div>'+
      '<div class="route-presets" role="group" aria-label="Power presets">'+Object.keys(M.powerPresets).map(k=>
        '<button type="button" data-preset="'+k+'">'+k+'</button>').join('')+'</div>'+
      '<div class="route-allocation"><small>Distribution</small><output data-remaining aria-live="polite"></output></div>'+
      labels.map((label,i)=>'<div class="route-line"><div><strong>'+label+'</strong><div>'+
        (i===2&&!fit.shield?'No generator fitted':details[i])+'</div></div>'+
        '<button type="button" aria-label="Reduce '+label+'" data-minus="'+i+'">−</button>'+
        '<span class="route-allotment"></span>'+
        '<button type="button" aria-label="Increase '+label+'" data-plus="'+i+'">+</button>'+
        '<output aria-label="'+label+' performance"></output></div>').join('')+
      '<p role="status"></p><footer><button type="button" data-reset>Reset</button>'+
      '<button type="button" data-apply class="primary">Apply routing</button></footer>';
    paint();
    panel.showModal();
  }
  function paint(error){
    const spare=8-draft.reduce((a,b)=>a+b,0);
    const locked=state.scoop||state.sortie||state.battle||state.interstice||flight;
    panel.querySelector('[data-remaining]').textContent=spare+' / 8 free';
    panel.querySelectorAll('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(same(draft,M.powerPresets[b.dataset.preset]))));
    panel.querySelectorAll('.route-line').forEach((row,i)=>{
      row.querySelector('[data-minus]').disabled=sending||!draft[i];
      row.querySelector('[data-plus]').disabled=sending||!spare||draft[i]===4;
      row.querySelector('.route-allotment').innerHTML=ticks(draft[i]);
      const value=row.querySelector('output');
      value.textContent=Math.round(100*M.powerScale(draft[i]))+'%';
      value.dataset.balance=Math.sign(draft[i]-2);
      value.setAttribute('aria-label',labels[i]+' · '+draft[i]+' of 4 points');
    });
    panel.querySelector('[role=status]').textContent=error||(locked?'Finish the current flight action before applying a new route.':spare?
      'Use + to assign the remaining power.':'Use − to free a point, then + to redirect it. Two points give normal performance.');
    panel.querySelector('[data-apply]').disabled=!!(locked||sending||spare||same(draft,M.routingOf(state)));
  }
  panel.addEventListener('click',async e=>{
    const button=e.target.closest('button');
    if(!button||sending)return;
    const data=button.dataset;
    if('close' in data){panel.close();return;}
    if('preset' in data)draft=M.powerPresets[data.preset].slice();
    if('minus' in data)draft[+data.minus]--;
    if('plus' in data)draft[+data.plus]++;
    if('reset' in data)draft=M.routingOf(state).slice();
    if('apply' in data){
      sending=true;
      paint();
      try{
        if(await change({type:'power-route',routing:draft.slice()})){panel.close();return;}
      }finally{sending=false;}
      paint($('feedback').textContent||'Could not update power routing. Try again.');
      return;
    }
    paint();
  });
  document.addEventListener('click',e=>{if(e.target.closest('[data-route-power]'))show();});
  return {summary};
})();
