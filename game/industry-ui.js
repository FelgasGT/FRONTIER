'use strict';
const IndustryPanel=(()=>{
  const L=Frontier.logistics,I=L.industry;
  let selected='0',batches=1,chain=true,busy=false;
  const icon=id=>{
    const d=ShipInventory.details((Number.isInteger(Number(id))?'g':'i')+id);
    return '<span class="mill-icon" style="color:'+d.tint+'">'+d.art+'</span>';
  };
  const name=id=>FrontierPorts.goods[id]?.name||L.items[id];
  const time=ms=>Math.floor(Math.ceil(ms/1000)/60)+'m '+String(Math.ceil(ms/1000)%60).padStart(2,'0')+'s';
  const lane=r=>L.buildings[r.lane].name+' · L'+r.level;
  function orders(){
    const jobs=state.home.orders||[];
    return '<section class="mill-queue"><header><b>Production queue</b><small>'+jobs.length+' / '+I.slots(state)+'</small></header>'+
      (jobs.map(j=>{
        const current=j.steps[j.stage],final=j.steps.at(-1),r=I.byOutput.get(String(final.out));
        return '<article>'+icon(r.out)+'<div><b>'+final.n*r.count+' × '+name(r.out)+'</b><br><small>Step '+(j.stage+1)+'/'+j.steps.length+' · '+name(current.out)+'</small></div>'+
          (j.endsAt?'<strong data-base-clock="'+j.endsAt+'">'+time(Math.max(0,j.endsAt-Date.now()))+'</strong>':'<small>Waiting</small>')+
          '<button data-cancel-order="'+j.id+'" title="Return unused inputs and completed parts">Cancel</button></article>';
      }).join('')||'<p>Line idle. Queued work continues while you’re away.</p>')+'</section>';
  }
  function warehouse(){
    const docked=L.docked(state);
    const rows=FrontierPorts.goods.map(g=>{
      const id=Number(g.id),stock=I.stock(state,id),held=state.cargo.goods?.[id]||0;
      if(!stock&&!held)return '';
      const load=Math.min(stock,L.roomFor(state,'g'+id));
      const quantity=Math.min(32,load&&held?Math.min(load,held):load||held||1);
      const button=(side,max)=>'<button data-move="'+side+'" data-id="'+id+'" '+(!docked||!max?'disabled':'')+'>'+ (side==='load'?'Load':'Store')+'</button>';
      return '<article>'+icon(id)+'<div><b>'+g.name+'</b><br><small>'+stock+' stored · '+held+' aboard</small></div>'+
        (docked?'<input type="number" aria-label="'+g.name+' transfer quantity" value="'+quantity+'" step="1" min="1" max="'+Math.max(1,load,held)+'">'+button('store',held)+button('load',load):'')+'</article>';
    });
    return '<section class="mill-storage"><header><b>Warehouse</b><small>'+L.used(state)+' / '+L.spaces(state)+' ship slots</small></header>'+
      (docked?'<p>Transfer by quantity or unload all cargo. Sealed freight stays aboard.</p>':'<p>Land at home to transfer goods. You can place orders remotely.</p>')+
      (docked&&(L.unloadable(state)||Object.values(state.cargo.goods||{}).some(Boolean))?'<button data-move="all">Unload cargo</button>':'')+
      '<div class="mill-stock">'+(rows.join('')||'<p>Warehouse empty. Bring mined ore or assign a ship to a raw materials route.</p>')+'</div></section>';
  }
  function plan(){
    const r=I.byOutput.get(selected),q=I.quote(state,selected,batches,chain),debug=Frontier.debugMode(state);
    const costs=Object.keys({...q.reserved,...q.missing}).map(id=>{
      const missing=q.missing[id]||0,required=missing+(q.reserved[id]||0);
      return '<article>'+icon(id)+'<div>'+name(id)+(missing?'<br><small class="mill-short">Need '+missing+' more</small>':'')+'</div><b>'+I.stock(state,id)+' / '+required+'</b></article>';
    });
    const xp=q.steps.reduce((sum,step)=>sum+step.n*I.experience(I.byOutput.get(String(step.out))),0);
    return '<section class="mill-plan"><header><b>Work order</b><small>'+lane(r)+'</small></header>'+
      '<div class="mill-target">'+icon(r.out)+'<div><small>OUTPUT</small><h2>'+r.count*batches+' × '+name(r.out)+'</h2></div></div>'+
      '<div class="mill-batch"><span>Batches</span>'+[1,2,4,8,16,32].map(n=>'<button data-batches="'+n+'" aria-pressed="'+(n===batches)+'">'+n+'</button>').join('')+'</div>'+
      '<label><input type="checkbox" data-chain '+(chain?'checked':'')+'> Make missing components from stock</label>'+
      '<header><b>Inputs</b><small>Stored / required</small></header>'+costs.join('')+
      '<header><b>Production steps</b><small>'+(debug?'':xp+' XP · ')+time(q.duration)+'</small></header>'+
      q.steps.map((step,i)=>'<div class="mill-step"><small>'+String(i+1).padStart(2,'0')+'</small><span>'+step.n*I.byOutput.get(String(step.out)).count+' × '+name(step.out)+'</span><small>'+time(step.duration)+'</small></div>').join('')+
      '<p>'+(debug?'Debug · Instant output without cost':q.error||'Inputs are reserved when queued. Surplus returns to storage.')+'</p>'+
      '<button class="primary" data-order '+(q.error?'disabled':'')+'>'+(debug?'Produce now':'Queue order')+'</button></section>';
  }
  function render(){
    const list=I.recipes.map(r=>'<button data-recipe="'+r.out+'" aria-pressed="'+(selected===String(r.out))+'">'+icon(r.out)+'<span>'+name(r.out)+'<small>'+lane(r)+'</small></span><b>×'+r.count+'</b></button>');
    return '<div class="mill"><section class="mill-recipes"><header><b>Blueprints</b><small>'+list.length+' recipes</small></header><div>'+list.join('')+'</div></section><div>'+plan()+orders()+'</div>'+warehouse()+'</div>';
  }
  const repaint=()=>{const scroll=document.querySelector('.mill-recipes>div').scrollTop;renderHomebase();document.querySelector('.mill-recipes>div').scrollTop=scroll;};
  document.addEventListener('change',e=>{if(e.target.matches('.mill [data-chain]')){chain=e.target.checked;repaint();}});
  document.addEventListener('click',async e=>{
    const b=e.target.closest('.mill button');
    if(!b||busy)return;
    const d=b.dataset;
    if(d.recipe){selected=d.recipe;repaint();return;}
    if(d.batches){batches=Number(d.batches);repaint();return;}
    let cmd;
    if('order' in d)cmd={type:'base-industry-order',id:selected,quantity:batches,chain};
    if(d.cancelOrder)cmd={type:'base-industry-cancel',id:Number(d.cancelOrder)};
    if(d.move)cmd=d.move==='all'?{type:'base-unload'}:{type:'base-industry-transfer',id:Number(d.id),side:d.move,quantity:b.closest('article').querySelector('input').valueAsNumber};
    if(!cmd)return;
    busy=true;
    try{
      if(!await change(cmd)){
        const box=document.querySelector('.mill');
        if(box){let msg=box.querySelector('[role=alert]')||document.createElement('p');msg.setAttribute('role','alert');msg.textContent=$('feedback').textContent;box.prepend(msg);}
      }
    }finally{busy=false;}
  });
  return {render};
})();
