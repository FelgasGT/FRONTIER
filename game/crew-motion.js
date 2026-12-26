'use strict';
// A watch is a view of the current roster. Positions and animation time stay local.
(function(factory){
  if(typeof module==='object')module.exports=factory(require('./deckplans'));
  else globalThis.CrewMotion=factory(DeckPlans);
})(function(D){
  const colors={pilot:'#ecf2f7',engineer:'#ff863f',explorer:'#499ffe',flight_chief:'#bd8bff',
    gunner:'#fb4c54',medic:'#49e6aa',quartermaster:'#ffcc44',tactician:'#6cbdde'};
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const clamp=x=>Math.min(1,Math.max(0,x));
  const smooth=x=>clamp(x)**2*(3-2*clamp(x));
  const angle=(a,b)=>Math.atan2(b.x-a.x,a.y-b.y);
  const turn=(a,b,f)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*f;
  const local=(r,x,y)=>({x:r.x+x*r.w,y:r.y+y*r.h});
  const contains=(r,p)=>Math.abs(r.x-p.x)<r.w/2-.001&&Math.abs(r.y-p.y)<r.h/2-.001;
  // Floor lanes and work positions, relative to each tile in deck-rooms.png.
  // Position triples are x, y, facing clockwise from the bow.
  const stations=[
    [0,.24,[0,.02,0],[-.275,.09,-32],[.275,.09,32]],                // cockpit
    [.21,.27,[.21,-.19,90],[.21,.22,-90],[.21,.01,-90]],           // bunks
    [-.25,.31,[-.25,-.14,90],[.24,.19,80],[-.25,.16,95]],          // reactor
    [.18,0,[.18,-.21,-90],[.18,.21,-90],[-.2,0,-12]],              // cargo
    [0,.26,[0,.008,0],[-.265,.03,-10],[.265,.03,10]],              // bridge
    [0,.28,[0,.04,-90],[-.24,.29,5],[.23,.29,0]],                   // mess
    [.24,.29,[.24,.07,-90],[-.24,.1,90],[0,.31,0]],                 // medbay
    [.15,.28,[.15,-.04,-85],[-.21,.27,0],[.15,.23,90]],            // armory
    [.04,.27,[.04,-.2,75],[.23,.26,-8],[-.27,.26,0]],               // lab
    [-.31,.29,[0,.29,0],[-.31,0,85],[.31,.03,-90]],                 // ops
    [0,.28,[0,-.16,-90],[.24,.32,0],[0,.13,90]],                   // atrium
    [-.3,.29,[-.3,-.05,90],[.21,.32,0],[-.23,.3,0]],              // cabin
    [-.31,.34,[-.31,-.085,91],[.31,.1,-86],[-.29,.34,20]],         // hangar
    [.2,.3,[.2,-.12,-80],[.2,.22,90],[-.2,.31,0]],                 // furnace
    [0,.22,[0,-.16,-35],[.28,.23,0],[-.22,.23,34]],                // workshop
    [0,.29,[0,-.08,-90],[0,.19,90],[-.25,.3,0]]                    // brig
  ];
  // Use the very same segments that draw the corridors. Split at intersections
  // and at each room wall. Inside rooms, route around fixed equipment.
  function network(hull,level,rooms){
    const paths=D.passages(hull.id,rooms,level),edges=new Map(),doors=[],vertices=new Map();
    function node(x,y){
      const key=x.toFixed(3)+','+y.toFixed(3);
      if(!vertices.has(key)){
        const p={x,y};vertices.set(key,p);edges.set(p,[]);
      }
      return vertices.get(key);
    }
    function join(a,b){
      if(a===b)return;
      edges.get(a).push(b);edges.get(b).push(a);
    }
    function bend(a,b,vertical){
      const via=vertical?node(a.x,b.y):node(b.x,a.y);
      join(a,via);join(via,b);
    }
    for(const [x,y,a,b] of paths){
      node(x,y);node(a,b);
      if(x===a)for(const [u,v,w,z] of paths){
        if(v===z&&x>=Math.min(u,w)&&x<=Math.max(u,w)&&v>=Math.min(y,b)&&v<=Math.max(y,b))node(x,v);
      }
    }
    const bays=rooms.map(r=>{
      const [x,y,...spots]=stations[r.tile],hub=node(r.x+x*r.w,r.y+y*r.h);
      const positions=spots.map(([u,v,f])=>{
        const p=local(r,u,v),anchor=node(p.x,p.y);
        bend(hub,anchor,Math.abs(u-x)<.08);
        return {anchor,face:f*Math.PI/180};
      });
      return {r,hub,positions,occupied:[]};
    });
    const onLine=(x,y,a,b,p)=>p.x>=Math.min(x,a)-.001&&p.x<=Math.max(x,a)+.001&&
      p.y>=Math.min(y,b)-.001&&p.y<=Math.max(y,b)+.001;
    for(const [x,y,a,b] of paths){
      const side=y===b;
      for(const {r,hub,positions} of bays)for(const sign of [-1,1]){
        const u=side?r.x+sign*r.w/2:x,v=side?y:r.y+sign*r.h/2;
        if(!onLine(x,y,a,b,{x:u,y:v})||Math.abs(u-r.x)>r.w/2+.001||Math.abs(v-r.y)>r.h/2+.001)continue;
        const door=node(u,v);
        if(doors.some(d=>d.p===door))continue;
        const depth=Math.min(1.7,(side?r.w:r.h)*.14);
        const inside=node(side?u-sign*depth:u,side?v:v-sign*depth);
        // Inset the hatch into the room rather than stacking two leaves in
        // short connections. Paths still meet at the physical wall.
        const hatch={x:side?u-sign*.5:u,y:side?v:v-sign*.5};
        doors.push({p:door,side,inside,hatch,room:r});
        join(door,inside);
        bend(inside,hub,side);
        // Where a workstation is beside a door, stay on that side of the
        // room instead of circling the furniture to reach the central lane.
        for(const {anchor} of positions){
          const depth=side?(anchor.x-r.x)*sign/r.w:(anchor.y-r.y)*sign/r.h;
          if(depth>.16)bend(inside,anchor,!side);
        }
      }
    }
    for(const [x,y,a,b] of paths){
      const nodes=Array.from(vertices.values()).filter(p=>onLine(x,y,a,b,p)&&!rooms.some(r=>contains(r,p)))
        .sort((a,b)=>a.x-b.x||a.y-b.y);
      for(let j=1;j<nodes.length;j++){
        const p=nodes[j-1],q=nodes[j];
        if(!rooms.some(r=>contains(r,{x:(p.x+q.x)/2,y:(p.y+q.y)/2})))join(p,q);
      }
    }
    // Reserve the best work positions for assigned staff before adding visitors.
    function reserve(bay,off=false,from){
      const {r,positions,occupied}=bay;
      if(off&&(r.tile===6||r.tile===1)){
        const bed=r.tile===6?local(r,0,.03):local(r,-.12,[-.28,-.04,.23][occupied.length%3]);
        if(occupied.every(q=>distance(q,bed)>1.7)){
          occupied.push(bed);return {anchor:bed,face:r.tile===1?Math.PI/2:0};
        }
      }
      const options=positions.filter(p=>occupied.every(q=>distance(q,p.anchor)>2.05));
      if(from)options.sort((a,b)=>distance(a.anchor,from)-distance(b.anchor,from));
      let spot=options[0];
      if(!spot){
        let best=-1;
        for(let x=-.32;x<=.33;x+=.16)for(let y=-.32;y<=.33;y+=.16){
          const p=local(r,x,y),d=Math.min(...occupied.map(q=>distance(q,p)));
          if(d>best){best=d;spot={anchor:p,face:angle(p,r)}}
        }
        // Extra staff assigned to a crowded compartment work in place.
        spot.fixed=true;
      }
      occupied.push(spot.anchor);
      return spot;
    }
    function route(start,end){
      const dist=new Map([[start,0]]),via=new Map(),open=new Set([start]);
      while(open.size){
        let p;
        for(const v of open)if(!p||dist.get(v)<dist.get(p))p=v;
        if(p===end){
          const out=[p];while(via.has(p)){p=via.get(p);out.push(p)}
          return out.reverse();
        }
        open.delete(p);
        for(const q of edges.get(p)||[]){
          const d=dist.get(p)+distance(p,q);
          if(d<(dist.get(q)??Infinity)){dist.set(q,d);via.set(q,p);open.add(q)}
        }
      }
      return [];
    }
    // Rejoin a passage from the current walking position when a pilot changes
    // somebody's post mid-round. The nearest point may be between junctions.
    function redirect(from,to){
      let point,left,right,best=Infinity;
      for(const [a,neighbours] of edges)for(const b of neighbours){
        const x=Math.max(Math.min(a.x,b.x),Math.min(from.x,Math.max(a.x,b.x)));
        const y=Math.max(Math.min(a.y,b.y),Math.min(from.y,Math.max(a.y,b.y)));
        const d=distance(from,{x,y});
        if(d<best){point={x,y};left=a;right=b;best=d}
      }
      if(!point||best>.1)return [];
      // A dispatch can interrupt a walk between junctions. Its temporary
      // start must not accumulate in the graph on every new hit.
      if(distance(point,left)<.001)return route(left,to);
      if(distance(point,right)<.001)return route(right,to);
      edges.set(point,[left,right]);
      const path=route(point,to);
      edges.delete(point);
      return path;
    }
    return {doors,bays,route,reserve,redirect};
  }

  const postActions=['keys','tablet','fit','scan','keys','tablet','scan','fit','scan','keys','scan','tablet','fit','tablet','fit','keys'];
  const controls=[0,4,9];
  function activity(p,tile){
    switch(p.task){
      case 'helm':return 'helm';
      case 'rest':return 'rest';
      case 'damage':return 'weld';
      case 'fault':return [2,13,14].includes(tile)?'weld':'scan';
      case 'engineer':return [2,13,14].includes(tile)?'fit':'tablet';
      case 'post':return postActions[tile];
      case 'flight_chief':return tile===12?'guide':'keys';
      case 'medic':case 'treat':case 'explorer':case 'empty':case 'scan':return 'scan';
      case 'gunner':case 'quartermaster':return controls.includes(tile)?'keys':'fit';
      default:return 'keys';
    }
  }
  // An automatic post can include a service round on this deck. Explicit posts,
  // casualties and urgent assignments stay in the room the watch selected.
  const visits={
    engineer:[1,14,2,13],flight_chief:[12,14],explorer:[8,3,9],medic:[6,1],
    gunner:[7,12,9],quartermaster:[3,12,14],empty:[3,9],tactician:[9,7],pilot:[9]
  };
  function destination(actor,bays){
    const {p,home}=actor;
    if(!p.manual)for(const tile of visits[p.task]||[]){
      const options=bays.filter(b=>b!==home&&b.r.tile===tile&&b.occupied.length<b.positions.length);
      if(options.length)return options.sort((a,b)=>a.occupied.length-b.occupied.length||distance(home.r,a.r)-distance(home.r,b.r))[0];
    }
    return home;
  }
  function visitAction(p,r){
    if(r.tile===12&&p.task==='flight_chief')return 'guide';
    if(p.task==='engineer'&&[2,14].includes(r.tile))return 'fit';
    if(p.task==='quartermaster'||p.task==='gunner')return 'fit';
    if(['medic','explorer','empty'].includes(p.task))return 'scan';
    return controls.includes(r.tile)?'keys':'tablet';
  }
  function trip(points,speed=4.45){
    const route=[];
    for(const p of points){
      const a=route.at(-2),b=route.at(-1);
      if(a&&((a.x===b.x&&b.x===p.x)||(a.y===b.y&&b.y===p.y)))route.pop();
      if(route.at(-1)!==p)route.push(p);
    }
    const legs=[];let length=0;
    for(let i=1;i<route.length;i++){
      const a=route[i-1],b=route[i],d=distance(a,b);
      if(d<.001)continue;
      legs.push({a,b,d,start:length,angle:angle(a,b)});length+=d;
    }
    return {legs,length,duration:length/speed+.4};
  }
  // Guests use short, separate stretches of floor, never the passage graph.
  // Split the aisle by the bunks, or place up to two people in each barred cell.
  const jackets=['#51decc','#f88fae','#c7adff','#f2ca78'];
  function guestRound(a,i,group){
    const r=a.home.r,brig=r.tile===15,side=i%2?1:-1;
    // Crew stations and visiting specialists use the centre of the aisle.
    const shared=a.home.occupied.length>0;
    const columns=brig||group.length>2?2:1,pair=group.length>columns+i%columns;
    const aisle=shared?.19+side*.15:columns===2?.19+side*.105:.205;
    const x=brig?side*(shared?.24:.218):aisle;
    const y=pair?(i<columns?-1:1)*(brig?.105:.185):0;
    const dx=brig&&pair?(shared?.06:.075):0,dy=brig?(pair?0:.155):pair?.085:.27;
    const face=side*Math.PI/2;
    const post={anchor:local(r,x-dx,y-dy),face};
    const away={anchor:local(r,x+dx,y+dy),face:-face};
    const path=trip([post.anchor,away.anchor],1.45+(a.seed%1)*.65);
    const work=1.2+a.seed%1.8,visit=1.6+(a.seed+i*.7)%2;
    const period=work+2*path.duration+visit,offset=(work+path.duration*.45+i*period*.31)%period;
    a.post=post;a.action='idle';
    a.color=brig?'#ff7728':jackets[i%jackets.length];
    a.size=Math.min(.8,Math.min(r.w,r.h)*(shared?.064:group.length>2?.073:.086));
    a.round={target:a.home,away,path,work,visit,period,offset,action:brig?'idle':'tablet'};
  }
  function build(hull,level,roster,moves){
    const rooms=D.plans(hull)[level].rooms,net=network(hull,level,rooms);
    const actors=[],guests=new Map(),evacuations=[];
    // The stretcher follows the real passage graph. For a transfer between
    // decks, the two halves meet at the central service lift on each deck.
    const lift=net.bays.slice().sort((a,b)=>Math.hypot(a.hub.x,a.hub.y-50)-Math.hypot(b.hub.x,b.hub.y-50))[0];
    const alerts=(roster.find(p=>p.task==='helm')?.alerts||[]).filter(a=>rooms.some(r=>r.title===a.room));
    for(const p of roster){
      const home=net.bays.find(b=>b.r.title===p.room);
      if(p.evac&&!home){
        const from=net.bays.find(b=>b.r.title===p.evac.from);
        if(from){
          const path=trip(net.route(from.positions[0].anchor,lift.hub));
          evacuations.push({actor:{p,home:from,color:colors[p.roleId]||colors.pilot},path,
            start:p.evac.start,end:(p.evac.start+p.evac.end)/2,to:lift.r});
        }
      }
      if(!home)continue;
      let seed=31;
      for(const ch of String(p.id??'pilot'))seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
      const a={p,home,seed:(seed%977)/87,look:p.id==null?2:(p.face??seed)%6};
      if(p.guest){
        if(home.r.tile!==(p.roleId==='prisoner'?15:1))continue;
        if(!guests.has(home))guests.set(home,[]);
        guests.get(home).push(a);
      }else{
        a.post=net.reserve(home,p.off);
        a.color=colors[p.roleId]||colors.pilot;
        a.action=activity(p,home.r.tile);
      }
      const call=p.evac||p.responding;
      if(call){
        const from=net.bays.find(b=>b.r.title===call.from);
        const start=p.evac&&!from?(call.start+call.end)/2:call.start;
        const source=from?.positions[0].anchor||lift.hub;
        const path=trip([...net.route(source,home.hub),a.post.anchor]);
        a.run={path,start,end:p.evac?call.end:Math.min(call.end,start+Math.min(8000,path.duration*500)),to:home.r};
      }
      actors.push(a);
    }
    let moving=0;
    for(const a of actors){
      const {p,post,home}=a;
      if(p.guest||p.off||p.responding||p.task==='helm'||post.fixed)continue;
      const move=moves?.get(p.id);
      if(move?.level===level&&move.room===p.room){
        const path=trip(net.redirect(move,post.anchor));
        if(path.length>.2)a.transfer={path,start:move.time,face:move.angle};
      }
      const target=destination(a,net.bays);
      if(target.occupied.length>=target.positions.length)continue;
      const away=net.reserve(target,false,home.r);
      if(away.fixed)continue;
      const path=trip(net.route(post.anchor,away.anchor));
      if(!path.legs.length)continue;
      const shift=moving++;
      const work=10+(a.seed%4),visit=4+(a.seed%2),period=work+2*path.duration+visit;
      // Stagger the rounds, with the first specialist already returning to work.
      const offset=p.task==='flight_chief'&&target.r.tile===12?work:shift===0?period-Math.min(path.duration,5):shift*5.7%period;
      a.round={target,away,path,work,visit,period,offset,action:visitAction(p,target.r)};
    }
    for(const group of guests.values())group.forEach(guestRound);
    return {actors,rooms,doors:net.doors,level,net,alerts,evacuations};
  }

  function responders(deck){
    const team=deck.actors.filter(({p,post})=>!p.guest&&!p.off&&!post.fixed&&!p.responding&&
      p.roleId!=='pilot'&&p.task!=='helm'&&p.task!=='rest'&&p.task!=='treat');
    const engineers=team.filter(a=>a.p.roleId==='engineer');
    return engineers.length?engineers:team;
  }
  // Local damage-control animation only. A hit interrupts an ordinary round,
  // then the responder returns to their assigned post and resumes the watch.
  function respond(deck,t,room){
    if(deck.response&&t<deck.response.end)return deck.response;
    const {net}=deck,candidates=responders(deck).map(a=>sample(a,t));
    if(!candidates.length)return null;
    let bay=net.bays.find(b=>b.r.title===(room?.title??room));
    if(!bay){
      // Generic hull hits favour vulnerable machinery outside the current room.
      const here=candidates[0];
      const score=b=>Math.abs(distance(here,b.r)-30)+(contains(b.r,here)?80:0)+
        ([2,3,7,9,12,13,14].includes(b.r.tile)?0:50);
      bay=net.bays.slice().sort((a,b)=>score(a)-score(b))[0];
    }
    const from=candidates.sort((a,b)=>distance(a,bay.r)-distance(b,bay.r))[0];
    const {actor}=from;
    // Take an unoccupied station where possible. Do not reserve a permanent
    // slot in the duty roster for a temporary repair.
    const options=bay.positions.filter(p=>bay.occupied.every(q=>distance(q,p.anchor)>2.05));
    const work=options.sort((a,b)=>distance(a.anchor,from)-distance(b.anchor,from))[0]||
      (bay===actor.home?actor.post:{anchor:bay.hub,face:angle(bay.hub,bay.r)});
    const out=net.redirect(from,work.anchor),back=net.route(work.anchor,actor.post.anchor);
    if(!out.length||!back.length)return null;
    const run=trip(out,13),home=trip(back,8);
    const arrive=t+(run.length?run.duration:0),leave=arrive+3.6,end=leave+(home.length?home.duration:0);
    const job={room:bay.r,start:t,arrive,leave,end};
    actor.repair={...job,face:from.angle,work,run,home};
    deck.response={...job,actor};
    return deck.response;
  }
  function atPost(a,spot,room,action,lapse,left){
    const {p}=a;
    const fade=smooth(Math.min(lapse,left)/.36);
    if(lapse%9>6.8&&!['helm','rest','guide'].includes(action))action='tablet';
    if(action==='fit'&&p.roleId==='engineer'&&[2,13,14].includes(room.tile)&&lapse%9>2.2&&lapse%9<=6.8)action='weld';
    return {actor:a,...spot.anchor,angle:spot.face,action,fade,gait:0,stride:0,room};
  }
  function walking(a,path,t,reverse,from,to,destination){
    const {length,duration,legs}=path;
    const ramp=Math.min(.4,duration/2),left=duration-t;
    const speed=length/(duration-ramp);
    const travelled=speed*(t<ramp?t*t/(2*ramp):left<ramp?duration-ramp-left*left/(2*ramp):t-ramp/2);
    const d=reverse?length-travelled:travelled;
    const i=legs.findIndex(l=>l.start+l.d+.0001>=d);
    const leg=legs[i],f=clamp((d-leg.start)/leg.d),r=a.round;
    let heading=leg.angle;
    if(i>0)heading=turn(legs[i-1].angle,heading,smooth(.5+(d-leg.start)/1.4));
    if(i+1<legs.length)heading=turn(heading,legs[i+1].angle,smooth(.5-(leg.start+leg.d-d)/1.4));
    if(reverse)heading+=Math.PI;
    from??=reverse?r.away:a.post;
    to??=reverse?a.post:r.away;
    heading=turn(from.face,heading,smooth(t/.32));
    heading=turn(to.face,heading,smooth(left/.32));
    const carry=!destination&&['medic','quartermaster'].includes(a.p.task)&&r.target!==a.home;
    return {actor:a,x:leg.a.x+(leg.b.x-leg.a.x)*f,y:leg.a.y+(leg.b.y-leg.a.y)*f,angle:heading,
      action:carry?'carry':'walk',fade:1,gait:clamp(Math.min(t,left)/ramp),stride:travelled*2.35+a.seed,
      ...(a.p.guest?{room:a.home.r}:{destination:destination||(reverse?a.home.r:r.target.r)})};
  }
  function responseRun(actor,{path,start,end,to},now){
    if(!path.legs.length||now>=end)return;
    const t=clamp((now-start)/(end-start))*path.duration;
    const spot=walking(actor,path,t,false,{face:path.legs[0].angle},{face:path.legs.at(-1).angle},to);
    if(actor.p.evac)spot.action='stretcher';
    else spot.repair='running';
    return spot;
  }
  function sample(a,time,now=Date.now()){
    if(a.run){
      const moving=responseRun(a,a.run,now);
      if(moving)return moving;
      if(a.p.responding&&a.p.responding.end>now)
        return {...atPost(a,a.post,a.home.r,'weld',time,Infinity),repair:'working'};
      if(a.p.responding)return atPost(a,a.post,a.home.r,'tablet',time,Infinity);
    }
    const r=a.round,job=a.repair&&time>=a.repair.start?a.repair:null;
    if(job){
      const {room,start,arrive,leave,end,work,run,home}=job;
      if(time<arrive)return {...walking(a,run,time-start,false,job,work,room),repair:'running'};
      if(time<leave)return {...atPost(a,work,room,'weld',time-arrive,leave-time),repair:'working'};
      if(time<end)return {...walking(a,home,time-leave,false,work,a.post,a.home.r),repair:'returning'};
      time-=end;
    }else if(a.transfer){
      const {path,start}=a.transfer;
      time=Math.max(0,time-start);
      if(time<path.duration)return walking(a,path,time,false,a.transfer,a.post,a.home.r);
      time-=path.duration;
    }
    if(!r)return atPost(a,a.post,a.home.r,a.action,time+a.seed,Infinity);
    let t=(time+(a.transfer||job?0:r.offset))%r.period;
    if(t<r.work)return atPost(a,a.post,a.home.r,a.action,t,r.work-t);
    t-=r.work;
    if(t<r.path.duration)return walking(a,r.path,t,false);
    t-=r.path.duration;
    if(t<r.visit)return atPost(a,r.away,r.target.r,r.action,t,r.visit-t);
    return walking(a,r.path,t-r.visit,true);
  }
  function frame(deck,t,now=Date.now()){
    if(deck.response&&t>=deck.response.end)deck.response=null;
    const crew=deck.actors.filter(a=>!a.p.evac||!a.run||a.run.start<=now).map(a=>sample(a,t,now));
    for(const job of deck.evacuations){
      const moving=responseRun(job.actor,job,now);
      if(moving)crew.push(moving);
    }
    // Give way in a passage or when passing a colleague at a console.
    for(let i=0;i<crew.length;i++)for(let j=0;j<i;j++){
      const a=crew[i],b=crew[j];
      if(a.actor.p.guest||b.actor.p.guest||a.action==='stretcher'||b.action==='stretcher')continue;
      const d=distance(a,b);
      if(d>=2.25||(!a.destination&&!b.destination))continue;
      const walker=a.destination?a:b,other=walker===a?b:a;
      const nx=Math.cos(walker.angle),ny=Math.sin(walker.angle);
      const side=(walker.x-other.x)*nx+(walker.y-other.y)*ny;
      const amount=(side<0?-1:1)*smooth((2.25-d)/1.6)*(other.destination?.59:1.04);
      walker.x+=nx*amount;walker.y+=ny*amount;
      if(other.destination){other.x-=nx*amount;other.y-=ny*amount}
    }
    return crew;
  }
  return {build,responders,respond,frame,sample,contains,network};
});
