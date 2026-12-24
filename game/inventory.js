'use strict';
const ShipInventory=(()=>{
  const L=Frontier.logistics;
  const dialog=document.createElement('dialog');
  dialog.className='pilot-dialog freight-window';
  dialog.setAttribute('aria-label','Ship inventory');
  document.body.append(dialog);
  const shapes={
    plates:'M4 13 21 5 38 13 21 21Z M4 19 21 27 38 19 M4 25 21 33 38 25 M4 30 21 38 38 30',
    optics:'M8 11 33 5 37 31 12 37Z M16 13 12 20 M22 11 14 26 M30 19 24 30',
    coil:'M10 8V5H32V9H10V8 M10 33H32V37H10Z M13 10V33 M29 10V33 M8 16 34 10 M8 22 34 16 M8 28 34 22 M10 33 34 28',
    gem:'M21 3 35 13 28 34 15 38 6 22 12 8Z M21 3 17 20 15 38 M17 20 35 13 M17 20 28 34 M17 20 6 22',
    relic:'M21 3 37 21 21 39 5 21Z M21 11 29 21 21 31 13 21Z M5 21H13 M29 21H37',
    pack:'M5 10 21 4 37 10V32L21 38 5 32Z M5 10 21 17 37 10 M21 17V38 M13 7 29 14V22',
    tank:'M11 10Q11 4 21 4T31 10V32Q31 38 21 38T11 32Z M11 12H31 M11 30H31 M16 12V30',
    medical:'M4 10H38V35H4Z M14 10V5H28V10 M21 16V29 M14 22H28',
    chip:'M8 8H34V34H8Z M15 15H27V27H15Z M14 4V8 M21 4V8 M28 4V8 M14 34V38 M21 34V38 M28 34V38 M4 14H8 M4 21H8 M4 28H8 M34 14H38 M34 21H38 M34 28H38',
    food:'M21 37V10 M21 22Q5 23 5 9Q21 9 21 22 M21 29Q37 29 37 15Q21 15 21 29 M21 14Q13 7 21 3Q29 7 21 14',
    sealed:'M6 17H36V36H6Z M12 17V12A9 9 0 0 1 30 12V17 M21 24V30'
  };
  function details(key){
    const id=key.slice(1),good=key[0]==='g'?FrontierPorts.goods[id]:null;
    const evidence=key[0]==='e';
    const name=good?.name||(evidence?(id==='organism'?'Living sample':Discoveries.names[id]):L.items[id])||'Unknown cargo';
    const n=good?Number(id):-1;
    const kind=evidence?'Sealed evidence':!good?'Equipment':n<3?'Fabricated component':n<15||n>=30?'Mineral':good.rare?'High value':'Commodity';
    const tint=evidence?'#e1a4ff':['#e6aa73','#80e7ff','#d79bff'][n]||['#7bc9e6','#9ce6b8','#f4be73','#ee9384','#d2acf8'][(n+5)%5];
    const shape=evidence?'sealed':({0:'plates',1:'optics',2:'coil',15:'tank',16:'tank',17:'food',18:'food',19:'medical',20:'chip',22:'chip',24:'chip',25:'tank',26:'relic',27:'gem',28:'chip',29:'chip'})[n]||'pack';
    const art=kind==='Mineral'?'<img alt="" src="'+ShipCombat.mineralIconURL(name,48)+'">':
      '<svg viewBox="0 0 42 42" aria-hidden="true"><path stroke="currentColor" fill="currentColor" fill-opacity=".16" stroke-linejoin="round" stroke-width="2.1" d="'+shapes[shape]+'"/></svg>';
    return {name,kind,tint,art};
  }
  function grid(){
    const bag=L.counts(state.cargo),used=L.cells(bag),capacity=L.spaces(state);
    const stacks=[],size=L.stackSize;
    for(const [key,total] of Object.entries(bag)){
      const {name,kind,tint,art}=details(key);
      const label=portEscape(name);
      for(let n=total;n>0;n-=size){
        const amount=Math.min(n,size);
        stacks.push('<button type="button" class="hold-cell" style="color:'+tint+'" data-stack="'+portEscape(key)+'" data-qty="'+amount+
          '" title="'+label+' · '+amount+'/'+size+'" aria-label="'+label+', '+amount+' of '+total+'">'+art+'<b>'+amount+'</b></button>');
      }
    }
    const empty=Math.max(0,capacity-used);
    const rows=Object.entries(bag).map(([key,total])=>{
      const {name,tint,art}=details(key);
      return '<button type="button" data-stack="'+portEscape(key)+'" style="color:'+tint+'">'+art+'<span>'+portEscape(name)+'</span><b>'+total+'</b></button>';
    });
    return '<section class="hold-board"><header><div><small>'+portEscape(shipDisplayName())+'</small><h2>Inventory</h2></div>'+
      '<div><strong>'+used+' / '+capacity+'</strong> slots<br>'+Frontier.modules.stats(state).cargoMass.toLocaleString()+' t aboard</div></header>'+
      (used>capacity?'<p role="alert">Over capacity by '+(used-capacity)+' slots. Cargo preserved. Unload or add a bay.</p>':'')+
      '<div class="hold-layout"><div><div class="hold-grid">'+stacks.join('')+'<span class="hold-cell"></span>'.repeat(empty)+'</div>'+
      '<p class="hold-focus" aria-live="polite">'+empty+' empty · Stacks hold up to '+size+' units each</p></div>'+
      '<aside><small>Manifest · '+rows.length+' types</small>'+(rows.join('')||'<p>No cargo aboard</p>')+'</aside></div></section>';
  }
  function open(){
    dialog.innerHTML='<form method="dialog"><button aria-label="Close inventory">×</button></form>'+grid();
    if(!dialog.open)dialog.showModal();
  }
  function inspect(e){
    const b=e.target.closest('[data-stack]');
    if(!b)return;
    const board=b.closest('.hold-board'),key=b.dataset.stack;
    const {name,kind}=details(key);
    const total=L.counts(state.cargo)[key]||0;
    for(const row of board.querySelectorAll('[data-stack]'))row.classList.toggle('is-stack',row.dataset.stack===key);
    board.querySelector('.hold-focus').textContent=name+' · '+kind+' · '+total+' aboard'+
      (b.dataset.qty?' · Stack '+b.dataset.qty+'/'+L.stackSize:'')+' · Room for '+L.roomFor(state,key)+' more';
  }
  document.addEventListener('focusin',inspect);
  document.addEventListener('pointerover',inspect);
  document.addEventListener('click',e=>{if(e.target.closest('[data-inventory]'))open();else inspect(e);});
  return {grid,open,details};
})();
