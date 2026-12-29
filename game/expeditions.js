'use strict';
// A voyage belongs to a pilot, not a particular hull. All accounting happens
// after an accepted command, including a wingman's shared jumps and surveys.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.Expeditions=factory(Frontier,FrontierPorts);
})(function(F,ports){
  const point=s=>s.interstice||F.worldPoint(F.recordAt(s.seed,s.location));
  const port=s=>s.portDock||s.home?.docked&&'home'||s.clanDocked&&'clan';
  function stop(s){
    const p=point(s);
    return {x:p.x,y:p.y,id:s.interstice?null:s.location};
  }
  function record(s){
    return {from:s.location,jumps:0,newSystems:0,charts:0,ly:0,rare:0,reports:0,
      value:0,highlights:[],route:[stop(s)]};
  }
  function highlight(q,title,id,value=0){
    q.highlights.unshift({title,id,value});
    q.highlights.length=Math.min(4,q.highlights.length);
  }
  function observe(before,s,cmd,result={}){
    const type=cmd.type;
    if(type==='debug-teleport'||type==='debug-interstice'){
      // A test teleport contributes no distance and must not draw a line across the galaxy.
      if(s.expedition)s.expedition.route=[stop(s)];
      return;
    }
    const moved=before.location!==s.location||!!before.interstice!==!!s.interstice;
    const jump=moved&&(['jump','route','exit-interstice'].includes(type)||type==='receiver'&&cmd.op==='launch');
    const landed=port(s)&&!port(before);
    const fresh=F.surveys(s).length>F.surveys(before).length?F.surveys(s).slice(F.surveys(before).length):[];
    const reports=(s.fieldReports||[]).slice(before.fieldReports?.length||0);
    const destroyed=ports.shipLost(cmd);
    if(!jump&&!fresh.length&&!reports.length&&!landed&&!destroyed)return;
    const q=s.expedition;
    if(!q&&!jump&&(!fresh.length&&!reports.length||port(before)))return;
    const trip=s.expedition??=record(before);
    if(jump){
      trip.jumps++;
      const leg=type==='route'?F.route(before,cmd.direction).ly:F.distance(point(before),point(s));
      trip.ly+=leg||0;
      if(!s.interstice&&!before.visited.includes(s.location))trip.newSystems++;
      trip.route.push(stop(s));
      if(trip.route.length>64)trip.route.shift();
      if(s.interstice&&!s.interstice.site){trip.rare++;highlight(trip,'The Light-Eater',null);}
      if(result.encounter==='mirror-flare'){trip.rare++;highlight(trip,'Mirror-Flare',s.location);}
    }
    for(const id of fresh){
      const star=F.recordAt(s.seed,id);
      if(!star)continue;
      trip.charts++;
      const value=ports.chartValue(star);
      trip.value+=value;
      if(value===35||['Rogue system','Black hole','Wolf–Rayet','Pulsar','Neutron star','Nova star'].includes(star.type)||star.systemKind==='double_neutron_star'){
        trip.rare++;highlight(trip,star.type,id,value);
      }
    }
    for(const item of reports){
      trip.reports++;trip.value+=item.value;
      highlight(trip,item.title,item.source,item.value);
    }
    if(landed||destroyed){
      trip.to=s.location;
      trip.lost=destroyed;
      delete s.expedition;
      if(!trip.jumps&&!trip.reports&&!trip.charts)return;
      s.lastExpedition=trip;
      s.log=[{kind:'discovery',text:(destroyed?'Expedition lost':'Expedition report')+' · '+trip.ly.toFixed(1)+' ly · '+trip.charts+' charts · '+trip.reports+' reports. See Scanner → Data.'},...(s.log||[])].slice(0,60);
    }
  }
  return {observe};
});
