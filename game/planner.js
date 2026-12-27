(function(root){
  function attach(F){
    function plan(state,target){
      const origin=F.originFor(state);
      const record=F.recordAt(state.seed,target);
      if(!record)return null;
      const radius=Math.max(100,Math.min(170,F.navigationDistance(origin,record)+1));
      const stars=F.visibleCatalog(state,F.worldPoint(origin),radius);
      const known=new Set([...F.surveys(state),...Object.keys(state.deepScans??{})]);
      if(!stars.some(star=>star.id===target)){
        if(!known.has(target))return null;
        const from=F.address(origin.id),to=F.address(target);
        if(from.galaxy!==to.galaxy||from.sector!==to.sector)return null;
        stars.push(record);
      }
      const debug=F.debugFuel(state),profile=F.modules.stats(state);
      const names=new Map(stars.map(star=>[star.id,star]));
      const ready=[{id:state.location,fuel:state.fuel,cost:0,steps:[]}], seen=new Map();
      const neighbors=new Map(stars.map(star=>[star.id,stars.flatMap(other=>{
        if(star.id===other.id)return [];
        const ly=F.navigationDistance(star,other);
        return ly<=profile.range&&(ly<=F.revealRange||known.has(other.id))?[{next:other,ly,fuel:debug?0:F.jumpFuel(state,ly)}]:[];
      })]));
      const sources=new Map(stars.map(star=>{
        if(!F.surveys(state).includes(star.id)){
          const source=F.primaryFuelSource(star,profile.scoop);
          return [star.id,source?{...source,scan:true}:null];
        }
        const system=F.generateSystem(state.seed,star);
        const ranked=F.fuelSources(system,state).sort((a,b)=>b.fuelPerMinute-a.fuelPerMinute);
        return [star.id,ranked[0]?{...ranked[0],name:F.orbitalName(system,ranked[0].name)}:null];
      }));
      function push(node,id,fuel,cost,step){
        const key=id+'/'+fuel;
        if(seen.get(key)<=node.cost+cost)return;
        seen.set(key,node.cost+cost);
        ready.push({id,fuel,cost:node.cost+cost,steps:[...node.steps,step]});
      }
      while(ready.length){
        ready.sort((a,b)=>a.cost-b.cost);
        const node=ready.shift(),current=names.get(node.id);
        if(seen.get(node.id+'/'+node.fuel)<node.cost)continue;
        if(node.id===target)return node.steps;
        for(const {next,ly,fuel} of neighbors.get(node.id)){
          if(fuel>node.fuel)continue;
          push(node,next.id,node.fuel-fuel,1+ly*.01,{kind:'jump',id:next.id,name:next.name,ly,fuel,left:node.fuel-fuel,
            scoop:!!sources.get(next.id),depot:next.depot});
        }
        if(!debug&&node.fuel<profile.fuel){
          const dock=current.depot||state.home?.system===node.id;
          const scoop=sources.get(node.id);
          if(dock)push(node,node.id,profile.fuel,.25,{kind:'refuel',name:current.name,dock:!current.depot});
          else if(scoop)push(node,node.id,profile.fuel,F.fuelCollectionDuration(scoop,profile.fuel-node.fuel)/60000,{
            kind:'scoop',name:current.name,source:scoop.name,scan:scoop.scan});
        }
      }
      return null;
    }
    function homePlan(state){
      if(!state.home)return null;
      const target=F.address(state.home.system),here=F.address(state.location);
      const sameRegion=target.galaxy===here.galaxy&&target.sector===here.sector;
      const goal=sameRegion?F.recordAt(state.seed,state.home.system):F.catalog(state.seed,state.galaxy,state.sector)[0];
      const origin=F.originFor(state);
      const distance=F.navigationDistance(origin,goal);
      const regional=target.galaxy*4+target.sector-here.galaxy*4-here.sector;
      const homeName=F.orbitalNameAt(state,state.home.system,state.home.planet);
      const destination=sameRegion?homeName:goal.name;
      const instructions=sameRegion?'': 'From '+goal.name+', take '+Math.abs(regional)+' '+
        (regional>0?'outbound':'inbound')+' regional link'+(Math.abs(regional)===1?'':'s')+', then plan the final approach to '+homeName+'.';
      const direct=distance<=145?plan(state,goal.id):null;
      if(direct)return {steps:direct,arrival:destination,instructions};
      const waypoints=F.visibleCatalog(state,F.worldPoint(origin),88).filter(star=>F.navigationDistance(star,goal)<distance-4)
        .sort((a,b)=>F.navigationDistance(a,goal)-F.navigationDistance(b,goal));
      for(const waypoint of waypoints.slice(0,4)){
        const steps=plan(state,waypoint.id);
        if(steps)return {steps,arrival:waypoint.name,instructions:'Waypoint toward '+destination+'. Replan from there. '+instructions};
      }
      return {steps:null,arrival:destination,instructions};
    }
    return {plan,homePlan};
  }
  if(typeof module==='object')module.exports=attach;
  else root.Frontier.planner=attach(root.Frontier);
})(globalThis);
