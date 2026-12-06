const CombatArena = (() => {
  const scenarios = {
    ambush:{name:'Survive the ambush',player:'active',range:0,heat:0,hull:38,damage:9},
    disable:{name:'Disable the raider',player:'escort',range:1,heat:0,hull:46,damage:8},
    hot:{name:'Escape while hot',player:'freighter',range:1,heat:76,hull:42,damage:8}
  };
  const presets = {
    escort:{name:'Vanguard escort',hull:60,shield:18,recharge:5,supply:6,drive:1,weaponPower:13,kinetic:true},
    freighter:{name:'Bulk Hauler',hull:44,shield:20,recharge:6,supply:5,drive:0,weaponPower:10,kinetic:false}
  };
  const ranges=['Close','Medium','Far'];
  const orders={
    fire:{label:'Fire volley',cost:2,heat:18},
    disable:{label:'Target subsystem',cost:3,heat:22},
    guard:{label:'Reinforce shields',cost:2,heat:0},
    vent:{label:'Vent heat',cost:0,heat:0},
    jump:{label:'Charge jump drive',cost:3,heat:10}
  };
  const subsystems=['Engines','Weapons','Jump drive'];
  let battle=null;
  const clampHeat=value=>Math.max(0,Math.min(100,value));
  function loadout(state){
    const fit=F.modules.stats(state);
    return {...fit,name:F.logistics.hulls[state.hull??0].name,
      kinetic:F.modules.layout(state).weapons.includes(1)};
  }
  function start(key,state,useActive=false){
    const scenario=scenarios[key];
    const fit=useActive||scenario.player==='active'?loadout(state):presets[scenario.player];
    const enemyFit={name:'Iron Reaver · Scrapjack',hull:scenario.hull,shield:8};
    battle={key,useActive,fit,enemyFit,player:{hp:fit.hull,shield:fit.shield,systems:[2,2,2]},
      enemy:{hp:enemyFit.hull,shield:enemyFit.shield,systems:[2,2,2]},
      turn:1,range:scenario.range,heat:scenario.heat,charge:0,
      report:'Hostile contact confirmed. The raider is closing.',outcome:''};
  }
  const tell=b=>b.enemy.systems[1]===0?'Weapons offline':b.turn%3===0?'Heavy volley':b.turn%3===2?'Closing and firing':'Tracking shot';
  function blocked(b,maneuver,order){
    if(b.outcome)return 'The exercise has ended.';
    if(maneuver&&!b.player.systems[0])return 'Engines offline. Hold your current range.';
    if(orders[order].cost+Math.abs(maneuver)>b.fit.supply)return 'Insufficient power for that maneuver and order.';
    if((order==='fire'||order==='disable')&&(!b.fit.weaponPower||!b.player.systems[1]))return 'No operational weapons.';
    if(order==='jump'&&!b.player.systems[2])return 'Jump drive offline.';
    if(order==='guard'&&!b.fit.shield)return 'No fitted shield generator.';
    if(b.heat+orders[order].heat>100)return 'Too hot. Vent before committing that order.';
    return '';
  }
  function hit(target,damage){
    const absorbed=Math.min(target.shield,damage);
    target.shield-=absorbed;
    const through=damage-absorbed;
    target.hp=Math.max(0,target.hp-through);
    return through;
  }
  function resolve(maneuver,order,target){
    const b=battle;
    if(blocked(b,maneuver,order))return;
    const {fit,player,enemy}=b;
    const intent=tell(b);
    const notes=[];
    const heavy=intent==='Heavy volley';
    const pursuit=intent==='Closing and firing'&&enemy.systems[0]>0?1:0;
    b.range=Math.max(0,Math.min(2,b.range+maneuver-pursuit));
    const damage=scenarios[b.key].damage+(heavy?5:0);
    const incoming=enemy.systems[1]?Math.max(1,damage-b.range*3-(maneuver===1?1:0)):0;
    b.heat=clampHeat(b.heat+orders[order].heat-(order==='vent'?28:5));
    if(order==='guard')player.shield=Math.min(fit.shield,player.shield+Math.max(4,fit.recharge));
    if(order==='fire'||order==='disable'){
      const multiplier=(fit.kinetic?[.85,1,.95]:[1,.9,.6])[b.range];
      const volley=Math.max(1,Math.round(fit.weaponPower*multiplier*(order==='disable'?.65:1)));
      const through=hit(enemy,volley);
      notes.push(through?('Raider hull −'+through+'.'):'Raider shields absorbed the volley.');
      if(order==='disable'&&through&&enemy.systems[target]>0){
        enemy.systems[target]--;
        notes.push('Raider '+subsystems[target].toLowerCase()+(enemy.systems[target]?' damaged.':' offline.'));
      }
    }
    const through=hit(player,order==='guard'?Math.ceil(incoming/2):incoming);
    if(through){
      notes.push('Your hull −'+through+'.');
      const part=Math.floor((b.turn-1)/3)%3;
      if(heavy&&player.systems[part]>0){
        player.systems[part]--;
        notes.push('Your '+subsystems[part].toLowerCase()+(player.systems[part]?' damaged.':' offline.'));
      }
    }else if(incoming)notes.push('Shields held.');
    if(order==='jump'){
      b.charge=Math.min(2,b.charge+(fit.drive>=2?2:1));
      notes.push(b.range<2&&b.charge===2?'Drive ready. Open the range to jump.':'Jump charge '+b.charge+'/2.');
    }
    if(!player.hp)b.outcome='Exercise lost · ship disabled';
    else if(!enemy.hp)b.outcome='Exercise won · raider destroyed';
    else if(!enemy.systems[1]||(!enemy.systems[0]&&!enemy.systems[2]))b.outcome='Exercise won · raider disabled';
    else if(b.charge===2&&b.range===2&&player.systems[2])b.outcome='Exercise complete · escaped';
    b.report=notes.join(' ')||'No hull damage this round.';
    b.turn++;
  }
  function draw(target,b){
    const ctx=target.getContext('2d');
    const {width:w,height:h}=target;
    const sky=ctx.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#080d19'); sky.addColorStop(1,'#17243a');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    for(let i=0;i<195;i++){
      ctx.fillStyle=i%8?'#96b6d266':'#cadff1';
      ctx.fillRect((i*i*27.37+15)%w,(i*53.93+4)%h,i%8?1:2,i%8?1:2);
    }
    const size=[1.36,1.04,.74][b.range];
    if(!b.enemy.hp)ctx.globalAlpha=.35;
    ctx.translate(w*.57,h*.45);
    ctx.scale(size,size);
    ctx.rotate(-.11);
    const hull=ctx.createLinearGradient(0,-72,0,76);
    hull.addColorStop(0,'#958372'); hull.addColorStop(.42,'#514f55'); hull.addColorStop(1,'#242a34');
    function panel(points,fill,edge='#a4988b'){
      ctx.beginPath();
      points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.closePath();
      ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=1.5;ctx.stroke();
    }
    panel([[-122,42],[-97,-14],[-60,-24],[-41,-59],[44,-69],[73,-35],[116,-16],[142,40],[100,69],[44,54],[-21,65],[-72,52]],hull);
    panel([[-72,-22],[-47,-51],[-31,-58],[-41,35],[-65,53],[-93,49]],'#6f5849');
    panel([[49,-59],[75,-37],[111,-24],[121,34],[97,53],[60,33]],'#785446');
    panel([[-41,35],[-29,-43],[38,-51],[64,29],[30,53],[-16,52]],'#414753');
    panel([[-20,-15],[-1,-35],[31,-37],[46,-17],[19,-5],[-11,-5]],'#111e2a','#9bb9c6');
    panel([[-128,30],[-106,11],[-83,16],[-89,53],[-121,48]],'#2a3039');
    panel([[108,11],[135,10],[151,31],[136,50],[111,44]],'#2a3039');
    ctx.strokeStyle='#ad886b';ctx.lineWidth=2;
    for(const x of [-62,-52,65,75,85]){
      ctx.beginPath();ctx.moveTo(x,-11);ctx.lineTo(x+6,10);ctx.stroke();
    }
    ctx.shadowColor='#ff8354'; ctx.shadowBlur=15;
    ctx.fillStyle=b.enemy.systems[1]?'#ff9b60':'#534647';
    ctx.fillRect(-115,33,19,4);ctx.fillRect(117,30,22,4);
    ctx.shadowBlur=0;
  }
  function meter(label,value,max){
    return '<label class="arena-meter"><span>'+label+' <b>'+value+'/'+max+'</b></span><progress max="'+max+'" value="'+value+'"></progress></label>';
  }
  function render(root,state){
    const old=root.querySelector('.arena-orders');
    const prior=old&&new FormData(old);
    const key=battle?.key??'ambush';
    root.innerHTML='<header class="arena-header"><div><h2>Combat arena</h2><p>Simulated engagements. Your ship and supplies are safe.</p></div>'+
      '<form class="arena-launch"><label>Exercise <select name="scenario">'+Object.entries(scenarios).map(([id,s])=>'<option value="'+id+'"'+(id===key?' selected':'')+'>'+s.name+'</option>').join('')+'</select></label>'+
      '<label><input type="checkbox" name="active"'+(battle?.useActive?' checked':'')+'> Use my fitted ship</label><button type="submit">'+(battle?'Restart':'Launch')+'</button></form></header>'+
      '<div class="arena-cockpit"><p>Cockpit exercise · fly the patrol fight in first person with your fitted weapons. Nothing is saved.</p>'+
      '<button type="button" data-cockpit-exercise="Pirate">Raider exercise</button><button type="button" data-cockpit-exercise="Alien">Bioship exercise</button></div>';
    for(const launch of root.querySelectorAll('[data-cockpit-exercise]'))
      launch.onclick=()=>CockpitCombat.open({state,practice:true,enemy:launch.dataset.cockpitExercise,onEnd:()=>launch.focus()});
    root.querySelector('.arena-launch').onsubmit=event=>{
      event.preventDefault();
      const form=new FormData(event.currentTarget);
      start(form.get('scenario'),state,form.has('active'));
      render(root,state);
      root.querySelector('[name="maneuver"]').focus();
    };
    if(!battle)return;
    const b=battle;
    root.insertAdjacentHTML('beforeend','<div class="arena-window"><canvas width="840" height="360" role="img" aria-label="Iron Reaver raider with armored hull and two gun pods"></canvas>'+
      '<div class="arena-contact"><strong>'+b.enemyFit.name+'</strong><span>'+ranges[b.range]+' range · '+tell(b)+'</span></div></div>'+
      '<div class="arena-readouts"><section><h3>'+b.fit.name+'</h3>'+meter('Hull',b.player.hp,b.fit.hull)+(b.fit.shield?meter('Shields',b.player.shield,b.fit.shield):'')+
      meter('Heat',b.heat,100)+'<p>'+subsystems.map((s,i)=>s+' '+['offline','damaged','ready'][b.player.systems[i]]).join(' · ')+'</p></section>'+
      '<section><h3>Raider</h3>'+meter('Hull',b.enemy.hp,b.enemyFit.hull)+meter('Shields',b.enemy.shield,b.enemyFit.shield)+
      '<p>'+subsystems.map((s,i)=>s+' '+['offline','damaged','ready'][b.enemy.systems[i]]).join(' · ')+'</p></section></div>'+
      '<p class="arena-report" role="status">'+(b.outcome?'<strong>'+b.outcome+'</strong> · ':'')+b.report+'</p>');
    draw(root.querySelector('canvas'),b);
    if(b.outcome)return;
    root.insertAdjacentHTML('beforeend','<form class="arena-orders"><label>Maneuver <select name="maneuver"><option value="0">Hold range</option><option value="-1">Close in · 1 power</option><option value="1">Pull away · 1 power</option></select></label>'+
      '<label>Order <select name="order">'+Object.entries(orders).map(([id,o])=>'<option value="'+id+'">'+o.label+' · '+o.cost+' power</option>').join('')+'</select></label>'+
      '<label class="arena-subsystem">Subsystem <select name="target">'+subsystems.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')+'</select></label>'+
      '<button type="submit">Commit turn '+b.turn+'</button><output aria-live="polite"></output></form>');
    const form=root.querySelector('.arena-orders');
    form.elements.order.value=prior?.get('order')??(b.key==='hot'?'vent':b.fit.weaponPower?'fire':'jump');
    form.elements.maneuver.value=prior?.get('maneuver')??'0';
    form.elements.target.value=prior?.get('target')??'0';
    function update(){
      form.querySelector('.arena-subsystem').hidden=form.elements.order.value!=='disable';
      const move=Number(form.elements.maneuver.value),order=form.elements.order.value;
      const reason=blocked(b,move,order);
      form.querySelector('button').disabled=Boolean(reason);
      form.querySelector('output').textContent=reason||((orders[order].cost+Math.abs(move))+'/'+b.fit.supply+' power · Jump charge '+b.charge+'/2');
    }
    form.onchange=update;
    form.onsubmit=event=>{
      event.preventDefault();
      resolve(Number(form.elements.maneuver.value),form.elements.order.value,Number(form.elements.target.value));
      render(root,state);
      (root.querySelector('.arena-orders button:not(:disabled)')||root.querySelector('.arena-orders select')||root.querySelector('.arena-launch button')).focus();
    };
    update();
  }
  return {render};
})();