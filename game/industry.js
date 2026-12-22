'use strict';
// A work order reserves stock once. Intermediate goods stay in the order until
// completion or cancellation, so another project cannot spend them in transit.
(function(root,factory){
  if(typeof module==='object')module.exports=factory;
  else root.FrontierIndustry=factory(root.Frontier);
})(globalThis,function(F){
  const line=(lane,level,seconds,out,count,inputs)=>({lane,level,seconds,out,count,inputs});
  // Numeric IDs match port commodities. Named outputs fit the equipment depot.
  const recipes=[
    line('refinery',1,32,0,4,{9:2,14:1}),
    line('refinery',1,40,1,3,{8:1,12:3}),
    line('refinery',1,24,16,3,{3:2,4:1}),
    line('refinery',1,28,15,3,{5:2,13:1}),
    line('refinery',1,48,21,3,{6:2,7:2,13:1}),
    line('factory',1,50,20,2,{0:3,10:1}),
    line('factory',1,60,22,2,{1:2,10:1,13:1}),
    line('lab',1,80,2,2,{11:1,16:1,22:1}),
    line('lab',1,90,25,1,{30:1,31:1,11:1,16:1}),
    line('factory',1,75,24,2,{20:1,22:1,15:1}),
    line('factory',1,60,'tools',1,{20:1,0:2}),
    line('factory',1,110,'parts',1,{20:2,21:1,1:2}),
    line('factory',2,130,'modules',1,{20:2,22:2,0:4}),
    line('lab',2,165,27,1,{2:2,25:1,1:1}),
    line('factory',2,140,28,1,{2:2,21:2,16:2,22:1}),
    line('factory',3,180,29,1,{27:1,20:2,15:1})
  ];
  // Award for completed work only. Delays, cancellation and free debug orders award nothing.
  const experience=r=>Math.ceil(r.seconds/20);
  const byOutput=new Map(recipes.map(r=>[String(r.out),r]));
  const validId=id=>Number.isInteger(id)&&id>=0&&id<=31;
  function stock(s,id){
    return id<3?s.resources[id]:s.home.warehouse?.[id]||0;
  }
  function credit(s,id,n){
    if(!n)return;
    const bin=id<3?s.resources:(s.home.warehouse??={});
    const result=(bin[id]||0)+n;
    if(!Number.isSafeInteger(result)||result<0)throw Error('Invalid warehouse quantity');
    if(!result&&id>=3)delete bin[id];else bin[id]=result;
  }
  // Track warehouse withdrawals so cycling one stack cannot finish delivery goals.
  function transfer(s,id,n){
    const home=s.home;
    credit(s,id,n);
    F.logistics.adjustGood(s.cargo,id,-n);
    const outbound=home.withdrawn??={};
    const net=n-(outbound[id]||0);
    if(net<0)outbound[id]=-net;
    else delete outbound[id];
    if(net>0)home.delivered=(home.delivered||0)+net;
  }
  const slots=s=>Math.min(6,2+F.logistics.level(s,'depot'));
  function quote(s,id,batches,chain=true){
    const target=byOutput.get(String(id));
    if(!target||!Number.isInteger(batches)||batches<1||batches>32)return {error:'Choose a recipe and 1–32 batches.'};
    const debug=F.debugMode(s),reserved={},missing={},steps=[],surplus={},needs=new Set();
    function build(r,n){
      if(F.logistics.level(s,r.lane)<r.level)needs.add(F.logistics.buildings[r.lane].name+' Lv '+r.level);
      for(const [key,per] of Object.entries(r.inputs)){
        let want=per*n;
        const extra=Math.min(surplus[key]||0,want);
        want-=extra;surplus[key]=(surplus[key]||0)-extra;
        const take=Math.min(stock(s,key)-(reserved[key]||0),want);
        if(take)reserved[key]=(reserved[key]||0)+take;
        want-=take;
        if(!want)continue;
        const precursor=chain&&byOutput.get(key);
        if(precursor){
          const runs=Math.ceil(want/precursor.count);
          build(precursor,runs);
          surplus[key]+=runs*precursor.count-want;
        }else missing[key]=(missing[key]||0)+want;
      }
      const duration=F.logistics.jobDuration(s,r.lane,r.seconds*1000)*n;
      steps.push({out:r.out,n,duration});
    }
    build(target,batches);
    const error=debug?'':needs.size?'Requires '+[...needs].join(', '):Object.keys(missing).length?'Missing warehouse inputs':
      (s.home.orders?.length||0)>=slots(s)?'Production queue full':'';
    return {reserved,missing,steps,error,duration:steps.reduce((a,b)=>a+b.duration,0)};
  }
  function release(s,job){
    for(const [id,n] of Object.entries(job.bin))credit(s,id,n);
  }
  function advance(s,now){
    const jobs=s.home.orders;
    let changed=false;
    while(jobs?.length&&jobs[0].endsAt<=now){
      const job=jobs[0],step=job.steps[job.stage],r=byOutput.get(String(step.out));
      for(const [id,n] of Object.entries(r.inputs))job.bin[id]-=n*step.n;
      if(typeof r.out==='number')job.bin[r.out]=(job.bin[r.out]||0)+r.count*step.n;
      else s.home.stock[r.out]=(s.home.stock[r.out]||0)+r.count*step.n;
      F.career?.grant(s,'industry',experience(r)*step.n);
      changed=true;
      if(++job.stage===job.steps.length){
        release(s,job);
        jobs.shift();
        if(jobs.length)jobs[0].endsAt=job.endsAt+jobs[0].steps[0].duration;
      }else job.endsAt+=job.steps[job.stage].duration;
    }
    return changed;
  }
  function act(s,cmd,now){
    const L=F.logistics,h=s.home,fail=error=>({error}),done=message=>({message});
    if(!h)return fail('Found a homebase first.');
    const {id,quantity:n}=cmd;
    if(cmd.type==='base-industry-transfer'){
      if(!L.docked(s)||s.scoop)return fail('Land at your homebase to transfer cargo.');
      if(!validId(id)||!Number.isSafeInteger(n)||n<1||!['store','load'].includes(cmd.side))return fail('Choose a commodity and a whole quantity.');
      const store=cmd.side==='store';
      if(store?n>(s.cargo.goods[id]||0):n>stock(s,id))return fail('Insufficient stock.');
      if(!store&&n>L.roomFor(s,'g'+id))return fail('No room for this stack.');
      transfer(s,id,store?n:-n);
      return done((store?'Stored ':'Loaded ')+n+' units.');
    }
    if(cmd.type==='base-industry-order'){
      if(typeof id!=='string')return fail('Select a recipe.');
      const q=quote(s,id,n,cmd.chain!==false);
      if(q.error)return fail(q.error);
      const r=byOutput.get(id);
      if(F.debugMode(s)){
        if(typeof r.out==='number')credit(s,r.out,n*r.count);
        else h.stock[r.out]=(h.stock[r.out]||0)+n*r.count;
        return done('Debug production complete.');
      }
      for(const [key,v] of Object.entries(q.reserved))credit(s,key,-v);
      const jobs=h.orders??=[];
      h.orderSerial=(h.orderSerial||0)+1;
      jobs.push({id:h.orderSerial,steps:q.steps,stage:0,bin:q.reserved,endsAt:jobs.length?null:now+q.steps[0].duration});
      return done('Work order queued. Inputs reserved.');
    }
    if(cmd.type==='base-industry-cancel'){
      const i=h.orders?.findIndex(j=>j.id===id)??-1;
      if(i<0)return fail('Order has already finished.');
      release(s,h.orders.splice(i,1)[0]);
      if(!i&&h.orders.length)h.orders[0].endsAt=now+h.orders[0].steps[0].duration;
      return done('Unused materials and completed intermediates returned to storage.');
    }
    return fail('Unknown production command.');
  }
  return {recipes,byOutput,experience,quote,slots,stock,credit,transfer,advance,act};
});
