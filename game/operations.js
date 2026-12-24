'use strict';
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.Operations=factory(Frontier,FrontierPorts);
})(function(F,P,D){
  function damage(s,lost){
    if(s.systemFault||lost<F.modules.stats(s).hull*.25)return;
    const part=F.modules.stats(s).shield&&lost%2?'shield':'thrusters';
    s.systemFault={part};
    s.log=[{kind:'flight',text:'Damage to '+part+' · open Ship for repair options.'},...(s.log||[])].slice(0,60);
  }
  function act(state,star,ledger,cmd,now){
    const fail=error=>({error});
    const s=structuredClone(state);
    const finish=message=>{
      s.log=[{kind:'flight',text:message},...(s.log||[])].slice(0,60);
      return {state:s,ledger,message};
    };
    if(cmd.type==='field-repair'){
      if(!s.systemFault||s.battle||s.sortie)return fail('No accessible damaged subsystem.');
      if(cmd.bypass===true){
        if(s.systemFault.bypass)return fail('Bypass already active.');
        s.systemFault.bypass=true;return finish('Emergency bypass active until the next jump.');
      }
      const [plates,glass]=F.logistics.components(s.cargo);
      if(!(plates>=3&&glass>=1))return fail('Carry 3 hull plates and 1 optical glass for field repairs.');
      F.logistics.addCargo(s,[-3,-1,0]);
      const part=s.systemFault.part;
      if(s.shipWatch?.wear)delete s.shipWatch.wear[part];
      if(s.shipWatch?.patch)delete s.shipWatch.patch[part];
      delete s.systemFault;
      return finish('Subsystem restored.');
    }
    if(cmd.type==='front-start'&&cmd.side==='convoy'){
      if(s.location!==star.id||s.interstice||s.battle||s.scoop||s.sortie||s.portDock||s.home?.docked||s.clanDocked)
        return fail('Launch into free flight first.');
      if(!['record','inspect'].includes(cmd.action))return fail('Invalid recovery objective.');
      const check=D.act(s,{id:'convoy',step:cmd.step,action:cmd.action,lock:true});
      if(check.error)return check;
      s.sortie={side:'convoy',action:cmd.action,step:cmd.step,system:star.id,hull:s.hullHP,started:now};
      return finish('Approaching the Silent Convoy.');
    }
    const site=P.sites(s.seed,star,s.warFront)[0];
    if(cmd.type==='front-start'){
      if(!site||!F.surveys(s).includes(star.id)||s.location!==star.id||s.interstice||s.battle||s.scoop||s.sortie||s.portDock||s.home?.docked||s.clanDocked)
        return fail('Survey the system and launch into free flight first.');
      const info=P.report(s,star,site,ledger,now);
      const escort=cmd.side==='escort';
      if(escort?!info.relief:!info.sides.length||info.winner!==-1||![0,1,2].includes(cmd.side))return fail('This operation is no longer available.');
      const key=star.id+'/'+(escort?'escort':'battle');
      if(s.frontClaims?.[key]===info.epoch)return fail('Already completed this watch.');
      if(!F.modules.stats(s).weaponPower)return fail('Mount a weapon before deployment.');
      s.sortie={...info,side:cmd.side,key,started:now,system:star.id,hull:s.hullHP};
      return finish(escort?'Relief convoy inbound.':'Entering the contested sector.');
    }
    const op=s.sortie;
    if(!op||cmd.type!=='front-end')return fail('No active operation.');
    delete s.sortie;
    s.ammo={...(s.ammo??{})};
    for(const [type,count] of Object.entries(F.modules.ammoOf(state))){
      const left=cmd.ammo?.[type];
      s.ammo[type]=Number.isInteger(left)?Math.max(0,Math.min(count,left)):count;
    }
    const escort=op.side==='escort',rogue=op.side===2;
    const victory=cmd.outcome==='win'&&now-op.started>=10000&&now-op.started<1800000&&
      star.id===op.system&&site&&s.frontClaims?.[op.key]!==op.epoch;
    const hp=Number.isInteger(cmd.hp)?Math.max(1,Math.min(cmd.hp,op.hull)):1;
    s.hullHP=Math.min(s.hullHP,hp);
    damage(s,op.hull-s.hullHP);
    if(op.side==='convoy'){
      if(cmd.outcome==='win'&&star.id===op.system&&now-op.started>=4500){
        const recovered=D.act(s,{id:'convoy',action:op.action,step:op.step,lock:true});
        if(!recovered.error)return {...recovered,ledger};
        return finish(recovered.error);
      }
      return finish('Recovery interrupted. Return to the wreck to try again.');
    }
    const rep=(id,n)=>{s.factionReputation??={};s.factionReputation[id]=(s.factionReputation[id]||0)+n;};
    if(rogue)op.sides.forEach(id=>rep(id,-5));
    if(!victory)return finish('Operation ended · no bounty claimed.');
    s.frontClaims=Object.fromEntries(Object.entries(s.frontClaims||{}).filter(([,v])=>v>=op.epoch));
    s.frontClaims[op.key]=op.epoch;
    let message='';
    if(escort){
      const item=P.market(s,star,site,ledger,now).find(g=>g.id===op.relief.id);
      const units=Math.max(0,Math.min(12,item.target-item.stock));
      ledger={...ledger,[item.id]:{stock:item.stock+units,at:now}};
      message=units+' × '+item.name+' delivered';
    }else{
      const info=P.report(s,star,site,ledger,now);
      if(info.epoch!==op.epoch||!info.conflict||info.winner>=0)
        return finish('The front moved or the watch ended. No battle credit awarded.');
      const scores=info.scores.slice();
      if(rogue)scores.fill(0);else scores[op.side]++;
      ledger={...ledger,_front:{epoch:op.epoch,scores}};
      P.applyBattle(s.warFront??={},star,scores,op.epoch);
      if(!rogue){rep(op.sides[op.side],5);rep(op.sides[1-op.side],-3);}
      message=rogue?'Both carriers destroyed · battle score reset':scores[op.side]===3?
        F.factionNames[op.sides[op.side]]+' secured the system · front advanced':
        'Enemy carrier destroyed · '+scores.join(' / ');
    }
    const pay=escort?180:rogue?450:300;
    s.credits=P.wallet(s)+pay;
    return finish(message+' · '+pay+' Mr');
  }
  return {act,damage};
});
