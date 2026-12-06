(function (root) {
  function attach(F){
    const offers=[
      {id:'survey',title:'Chart three systems',detail:'Survey three new field systems after accepting.',goal:3,reward:[16,12,2]},
      {id:'iron-survey',title:'Iron world survey',detail:'Survey two new systems containing Iron Worlds after accepting.',goal:2,reward:[28,5,0]},
      {id:'salvage',title:'Salvage requisition',detail:'Recover 45 material units from Alloy-bearing signal investigations.',goal:45,reward:[15,9,2]},
      {id:'rescue',title:'Search and rescue',detail:'Find survivors at the named system and drop them off at their requested stop.',goal:1,reward:[14,10,3]},
      {id:'delivery',title:'Sealed delivery',detail:'Carry a sealed parcel in one item slot to the named system.',goal:1,reward:[17,12,1]},
    ];
    function localTarget(state,id) {
      if(!state.home)return null;
      const {galaxy,sector,cell}=F.address(state.home.system);
      const stars=F.catalog(state.seed,galaxy,sector,cell);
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
      if(id==='delivery'&&F.logistics.occupied(state)>=F.logistics.spaces(state))return 'Reserve one item slot for the parcel.';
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
      const hold=contract.carrier===state.activeShip?state.cargo:state.home.ships.find(ship=>ship.id===contract.carrier)?.cargo;
      if(hold?.items.parcel)delete hold.items.parcel;
    }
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
        if(current.id!=='delivery'||current.target!==state.location||!state.cargo.items.parcel)return fail('Take the parcel to the contract destination.');
        takeParcel(state,current);record(state,'delivery',state.location,1);
        return done('Parcel delivered. Return home to collect the reward.');
      }
      if(command.type==='contract-abandon'){
        takeParcel(state,current);state.contract=null;
        return done('Contract abandoned.');
      }
      if(command.type!=='contract-claim')return fail('Unknown contract action.');
      if(!F.logistics.docked(state))return fail('Land at homebase to collect this reward.');
      if(current.progress<offer.goal)return fail('Contract unfinished.');
      state.resources=state.resources.map((amount,i)=>amount+offer.reward[i]);
      state.completedContracts=(state.completedContracts||0)+1;
      if (offer.id==='delivery') F.changeStanding(state,3,'independent',1);
      state.contractCooldown??={};
      state.contractCooldown[offer.id]=now+8*60000;
      state.contract=null;
      return done('Contract completed. Supplies deposited at homebase.');
    }
    return {offers,localTarget,quote,record,handle};
  }
  if(typeof module==='object')module.exports=attach;
  else root.Frontier.contracts=attach(root.Frontier);
})(globalThis);
