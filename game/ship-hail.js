'use strict';
const ShipHail=(()=>{
  const P=FrontierPorts,T=P.traffic;
  const roles={freighter:'Master',miner:'Foreman',patrol:'Commander',pirate:'Unknown'};
  const names=['Voss','Imani','Sato','Solano','Ilyin','Kerr','Marin','Seo','Moreau','Osei','Khan','Ortiz'];
  const hull=id=>id.includes('/')?id.slice(1)+'.webp':'ship-sprites/'+id+'.webp';
  function reply(v,target,now){
    if(v.hostile)return 'We have your signature on file. Stay clear of us.';
    if(v.kind==='pirate')return 'That hold is ours. Cut your engines and stay out of it.';
    if(v.threatened)return v.kind==='patrol'?'A Corsair is closing on '+target.code+'. Take the raider. We’ll cover the lane.':
      'Mayday! They’re cutting through our shields. Get that Corsair off us before we lose the hold!';
    if(P.wanted(state,v.authority,now))return 'The patrol has your transponder flagged. We can’t transfer cargo to you.';
    if(v.kind==='patrol')return 'You’re clear to pass. We can exchange a few supplies while we’re on watch.';
    if(v.kind==='miner')return 'Fresh from the belt. I can release some of our haul before we head back.';
    if(v.job.status==='Escorted')return 'I owe you one, pilot. We’ve still got our cargo. See anything you need?';
    return v.aid?'We’re carrying relief freight. Only the surplus is up for trade.':
      'We have time for a quick transfer. Have a look at the manifest.';
  }
  function tradeRow({item,held,op,price,left,limit}){
    const buying=op==='buy',why=limit?'':!left?(buying?'Sold out':'Order filled'):!buying?'None aboard':
      P.wallet(state)<price?'Short of funds':'Hold full';
    return '<div class="hail-order"><div><strong>'+portEscape(item.name)+'</strong><small>'+
      (buying?left+' available':left+' needed')+' · '+held+' aboard · '+formatMorrows(price)+' each</small></div>'+
      (limit?'<input type="number" step="1" min="1" max="'+limit+'" value="1" aria-label="'+
        (buying?'Buy':'Sell')+' quantity of '+portEscape(item.name)+'">':'')+
      '<button data-order="'+op+'" '+(limit?'':'disabled')+'>'+(why||((buying?'Buy':'Sell')+' · '+formatMorrows(price)))+'</button></div>';
  }

  function open(id,expectedToken){
    if(flight||puzzle||practiceFit||selected!==state.location||document.querySelector('.ship-hail[open]'))return;
    const star=FrontierRings.withRareStellarDisk(portContactSystem());
    const dialog=document.createElement('dialog');
    dialog.className='ship-hail';
    dialog.setAttribute('aria-labelledby','hail-name');
    dialog.innerHTML='<header><b>Ship comms</b><span></span><button aria-label="End transmission">×</button></header>'+
      '<div class="hail-body"></div><footer role="status"></footer>';
    const slot=dialog.querySelector('.hail-body'),line=dialog.querySelector('footer');
    const clock=dialog.querySelector('header span');
    let token=expectedToken,busy=false,confirm=false,last,orders=[];
    function draw(force=false){
      if(busy)return;
      const now=Date.now(),ships=T.contacts(state,star,now);
      const v=ships.find(ship=>ship.id===id&&(!token||token===ship.token));
      if(!v){
        if(!last){$('feedback').textContent='Contact out of range.';return false;}
        clock.textContent='Offline';
        slot.querySelectorAll('button,input').forEach(button=>button.disabled=true);
        line.textContent='Contact lost. The ship is no longer in range.';
        return;
      }
      token=v.token;
      const target=v.threatened&&ships.find(ship=>ship.id==='inbound');
      const until=target?Math.min(v.until,target.arrival-.01*target.job.lane.period):v.until;
      const seconds=Math.max(0,Math.ceil((until-now)/1000));
      clock.textContent=(target?'Distress':'In range')+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      const blocked=T.blocked(state),embargo=T.embargo(state,v,now);
      const next=[v.status,blocked,embargo,target?.token,P.wallet(state),confirm].join('/');
      if(!force&&last===next)return;
      last=next;
      const face=Math.floor(F.random(v.code+'/captain')*100000);
      const portrait=FrontierCrew.portrait({kind:['patrol','pirate'].includes(v.kind)?'merc':'crew',face});
      const route=v.job?(id==='inbound'?'From ':'To ')+systemName((id==='inbound'?v.job.lane.from:v.job.lane.to).record):
        F.factionNames[v.authority.systemOwner]||'Local traffic';
      const speaker=v.kind==='pirate'?'Open frequency':roles[v.kind]+' '+names[face%names.length];
      orders=embargo||blocked||confirm?[]:T.offers(state,v);
      const attackable=v.kind!=='pirate'&&!blocked;
      dialog.classList.toggle('distress',!!target);
      slot.innerHTML='<section><img class="hail-portrait" src="'+portrait+'" alt=""><div><small>'+portEscape(speaker)+
        '</small><h2 id="hail-name">'+portEscape(v.name)+'</h2><div class="hail-route">'+portEscape(v.status+' · '+route)+
        '</div><p>'+portEscape(reply(v,target,now))+'</p></div><img class="hail-ship" alt="" src="'+hull(v.sprite)+'"></section>'+
        (orders.length?'<div class="hail-book"><b>Ship-to-ship trade</b><strong>'+formatMorrows(P.wallet(state))+'</strong></div>'+
          orders.map(tradeRow).join(''):'')+
        (blocked?'<div class="hail-note">'+portEscape(blocked)+'</div>':
          confirm?'<div class="hail-warning">Open fire on '+portEscape(v.code)+'? '+
            (v.hostile?'':'−'+T.attackCost+' standing. ')+'Local patrols will mark you wanted for '+T.alertMinutes+' minutes.</div>':
          target?'<div class="hail-note">Keep '+portEscape(target.code)+' alive and destroy the Corsair. <strong>+'+
            formatMorrows(target.bounty)+'</strong> on rescue.</div>':'')+
        '<div class="hail-controls">'+(attackable?'<button class="hail-danger" data-order="'+(confirm?'attack':'arm')+'">'+
          (confirm?'Open fire':target?'Attack '+portEscape(v.code):'Attack')+'</button>':'')+
        '<button data-order="close">'+(confirm?'Cancel':'End call')+'</button>'+
        (target&&!blocked&&!confirm&&!v.hostile?'<button class="hail-help" data-order="assist">Defend '+portEscape(target.code)+'</button>':'')+'</div>';
      line.textContent='';
    }
    function update(input){
      const button=input.nextElementSibling,quote=orders.find(o=>o.op===button.dataset.order);
      const n=input.valueAsNumber,ok=input.validity.valid&&Number.isInteger(n)&&n>=1&&n<=quote.limit;
      button.disabled=!ok;
      button.textContent=ok?(quote.op==='buy'?'Buy':'Sell')+' · '+formatMorrows(n*quote.price):'1 – '+quote.limit;
    }
    dialog.oninput=event=>{if(event.target.matches('input'))update(event.target);};
    dialog.oncancel=event=>{if(busy)event.preventDefault();};
    dialog.querySelector('header button').onclick=()=>{if(!busy)dialog.close();};
    slot.onclick=async event=>{
      const button=event.target.closest('button'),op=button?.dataset.order;
      if(!op||busy)return;
      if(op==='close'&&!confirm){dialog.close();return;}
      if(op==='arm'||op==='close'){confirm=!confirm;draw();return;}
      if(op==='attack'&&!confirm)return;
      const cmd={type:'traffic',op,id,token};
      const offer=orders.find(x=>x.op===op);
      if(offer)Object.assign(cmd,{goods:offer.item.id,quantity:button.previousElementSibling.valueAsNumber,price:offer.price});
      busy=true;
      slot.inert=true;
      const end=performance.now()+4000;
      while((commandBusy||refreshing)&&performance.now()<end)await new Promise(r=>setTimeout(r,40));
      let message;
      try{
        if(!dialog.open)return;
        if(commandBusy||refreshing||!serverReady){message='Channel busy. Try again.';return;}
        const ok=await change(cmd);
        if(ok&&state.battle?.traffic){
          dialog.close();
          openCockpitCombat();
          return;
        }
        message=ok?state.log[0]?.text:$('feedback').textContent||'Transfer failed. Try again.';
      }finally{
        busy=false;
        if(dialog.open){
          slot.inert=false;
          confirm=false;
          draw(true);
          if(message)line.textContent=message;
        }
      }
    };
    if(draw()===false)return;
    document.body.append(dialog);
    dialog.showModal();
    const timer=setInterval(()=>draw(),500);
    dialog.onclose=()=>{clearInterval(timer);dialog.remove();};
  }
  return {open};
})();
