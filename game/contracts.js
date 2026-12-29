(function (root) {
  function attach(F){
    const offers=[
      {id:'survey',title:'Chart three systems',detail:'Survey three new field systems after accepting.',goal:3,reward:[16,12,2]},
      {id:'iron-survey',title:'Iron world survey',detail:'Survey two new systems containing Iron Worlds after accepting.',goal:2,reward:[28,5,0]},
      {id:'salvage',title:'Salvage requisition',detail:'Recover 45 material units from salvage signals.',goal:45,reward:[15,9,2]},
      {id:'rescue',title:'Search and rescue',detail:'Find survivors at the named system and drop them off at their requested stop.',goal:1,reward:[14,10,3]},
      {id:'delivery',title:'Sealed delivery',detail:'Carry a sealed parcel in one item slot to the named system.',goal:1,reward:[17,12,1]},
    ];
    function localTarget(state,id) {
      if(!state.home)return null;
      const {galaxy,sector,cell}=F.address(state.home.system);
      const stars=F.catalog(state.seed,galaxy,sector,cell).filter(star=>F.chartable(state,star));
      if(id==='rescue')return stars.find(star=>[1,4].includes(F.address(star.id).index)&&
        !state.investigated?.includes(star.id+'/rescue')&&F.generateSystem(state.seed,star).signals.some(signal=>signal.kind==='rescue'));
      const home=stars.find(star=>star.id===state.home.system);
      const targets=stars.filter(star=>star.id!==home.id&&F.distance(home,star)<=F.range(state));
      const preferred=targets.filter(star=>!star.depot);
      const choices=preferred.length?preferred:targets;
      return choices[(state.completedContracts||0)%choices.length];
    }
    function quote(state,id,now=Date.now()) {
      if(!state.home||!F.logistics.docked(state))return 'Land at homebase to accept a contract.';
      if(state.contract)return 'Complete or abandon the current contract first.';
      if(id==='delivery'&&!F.logistics.roomFor(state,'iparcel'))return 'Reserve one item slot for the parcel.';
      if(['rescue','delivery'].includes(id)&&!localTarget(state,id))return 'No suitable destination.';
      const remaining=(state.contractCooldown?.[id]||0)-now;
      if(remaining>0)return 'New contract in '+Math.ceil(remaining/60000)+' min.';
      return '';
    }
    function record(state,id,system,amount) {
      const contract=state.contract;
      if(contract?.id===id&&(!contract.target||contract.target===system))contract.progress+=amount;
    }
    function takeParcel(state,contract) {
      const hold=!contract.carrier||contract.carrier===state.activeShip?state.cargo:
        state.home?.ships?.find(ship=>ship.id===contract.carrier)?.cargo;
      if(hold?.items.parcel)delete hold.items.parcel;
    }
    function finish(state,offer,now){
      state.completedContracts=(state.completedContracts||0)+1;
      state.contractCooldown??={};
      state.contractCooldown[offer.id]=now+8*60000;
      state.contract=null;
    }
    function claimQuote(state){
      const current=state.contract,offer=offers.find(offer=>offer.id===current?.id);
      if(!offer)return 'No active contract.';
      if(current.progress<offer.goal)return 'Contract unfinished.';
      if(!state.home)return 'Found a homebase to receive this reward.';
      return '';
    }
    function deliveryQuote(state){
      const current=state.contract;
      if(current?.id!=='delivery'||current.progress>=1||current.target!==state.location||
          !state.cargo.items.parcel||(current.carrier&&current.carrier!==state.activeShip))
        return 'Take the parcel to the contract destination.';
      return F.logistics.cargoError(state,payout(state,offers.find(offer=>offer.id==='delivery').reward));
    }
    function rescueReward(state,source,now){
      const current=state.contract;
      if(current?.id!=='rescue'||current.target!==source)return null;
      const offer=offers.find(offer=>offer.id==='rescue');
      if(current.progress>=offer.goal)return null;
      record(state,'rescue',source,1);
      if(current.progress<offer.goal)return null;
      finish(state,offer,now);
      return payout(state,offer.reward);
    }
    // Contract broker perk: payouts +20%.
    const payout=(state,reward)=>F.career?.has(state,'contract-broker')?reward.map(n=>Math.ceil(n*1.2)):reward;
    function handle(state,command,now) {
      const fail=error=>({error}), done=message=>({message});
      if(command.type==='contract-accept'){
        const offer=offers.find(offer=>offer.id===command.target);
        if(!offer)return fail('Choose a contract.');
        const error=quote(state,offer.id,now);
        if(error)return fail(error);
        const target=['delivery','rescue'].includes(offer.id)?localTarget(state,offer.id):null;
        state.contract={id:offer.id,progress:0,target:target?.id||null,name:target?.name||null,carrier:state.activeShip};
        if(offer.id==='delivery')state.cargo.items.parcel=1;
        return done('Accepted '+offer.title+'.');
      }
      const current=state.contract;
      const offer=offers.find(offer=>offer.id===current?.id);
      if(!offer)return fail('No active contract.');
      if(command.type==='contract-deliver'){
        const error=deliveryQuote(state);
        if(error)return fail(error);
        takeParcel(state,current);
        F.logistics.addCargo(state,payout(state,offer.reward));
        F.changeStanding(state,3,'independent',1);
        finish(state,offer,now);
        return done('Parcel delivered. Contract reward loaded into your hold.');
      }
      if(command.type==='contract-abandon'){
        takeParcel(state,current);state.contract=null;
        return done('Contract abandoned.');
      }
      if(command.type!=='contract-claim')return fail('Unknown contract action.');
      const error=claimQuote(state);
      if(error)return fail(error);
      const reward=payout(state,offer.reward);
      state.resources=state.resources.map((amount,i)=>amount+reward[i]);
      if(offer.id==='delivery')F.changeStanding(state,3,'independent',1);
      finish(state,offer,now);
      return done('Contract completed. Supplies delivered to homebase.');
    }
    return {offers,localTarget,quote,claimQuote,deliveryQuote,record,rescueReward,handle};
  }
  if(typeof module==='object')module.exports=attach;
  else root.Frontier.contracts=attach(root.Frontier);
})(globalThis);
