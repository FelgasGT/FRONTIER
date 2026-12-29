'use strict';

const FrontierLanding = (() => {
  const width=1120,height=720;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const TAU=Math.PI*2;
  const canvasOf=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
  // A repeatable 0–1 value for a spot on the map, so every tile paints the same detail at the same place.
  const hash=(x,y,salt=0)=>{let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul(salt,2246822519);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296;};
  const seeded=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const inRect=(p,r)=>p.x>=r.x0&&p.x<=r.x1&&p.y>=r.y0&&p.y<=r.y1;
  const touches=(r,R)=>r.x1>=R.x0&&r.x0<=R.x1&&r.y1>=R.y0&&r.y0<=R.y1;

  // Numbered branches share the same bay convention across all six station plans.
  const WALL=40,TUN=230,BAY_W=270,BAY_D=250,SPINE=370,TANK_W=380,TANK_H=760,ARRAY_W=220;
  const INNER_CEIL=40,ARRAY_HEIGHT=30,PARKED_HEIGHT=22,SCALE=.8;
  const atlas=new Image();
  atlas.src='docking-deck.webp?v=1';
  // Dock wings, entry half-width, guidance paint and hull livery.
  const layouts={
    trade_concourse:[4,174,'#7ff6ee','#183d50','EXCHANGE'],
    fuel_depot:[3,150,'#ffc460','#59360e','FUEL DEPOT'],
    orbital_foundry:[3,165,'#ff8644','#622d17','FOUNDRY'],
    freeport:[2,144,'#cfadff','#472866','FREEPORT'],
    reaver_bastion:[2,130,'#ff6756','#631e20','BASTION'],
    deep_drydock:[4,193,'#91c7ff','#173558','DRYDOCK']
  };
  function buildStation(subtype='fuel_depot',name='Haven'){
    const [PER_SIDE,gate,accent,paint,title]=layouts[subtype]??layouts.trade_concourse;
    const ring=subtype==='trade_concourse',dock=subtype==='deep_drydock';
    const depot=subtype==='fuel_depot',forge=subtype==='orbital_foundry';
    const bazaar=subtype==='freeport',fort=subtype==='reaver_bastion';
    const CX=ring?2420:dock?2140:depot?2260:forge?2070:1840;
    const Y0=ring?1260:420,spacing=ring?1270:dock?1550:forge?1550:bazaar?1240:fort?980:850;
    const blocks=[Y0+WALL,Y0+WALL+spacing],wingBottom=Y0+spacing+890;
    const cyRing=Y0+445+spacing/2,spineTop=ring?cyRing-2140:Y0-260;
    const spineBottom=ring?cyRing+2140:wingBottom+(fort?760:dock?320:400);
    const rect=(x0,y0,x1,y1,extra={})=>({x0,y0,x1,y1,...extra});
    const footprint=[],rooms=[],bays=[],tanks=[],arrays=[],struts=[],pipes=[],tunnels=[];
    if(!dock)footprint.push(rect(CX-SPINE,spineTop,CX+SPINE,spineBottom));
    else footprint.push(rect(CX-1610,spineTop,CX+1610,Y0+100));
    const features=[];
    if(ring){
      // Thin slices give the collision mask and the navigation inset the same annulus.
      for(let y=-2140;y<2140;y+=10){
        const edge=Math.sqrt(2140**2-(y+5)**2),hole=Math.sqrt(Math.max(0,1640**2-(y+5)**2));
        for(const s of [-1,1])footprint.push(rect(CX+Math.min(s*hole,s*edge),cyRing+y,CX+Math.max(s*hole,s*edge),cyRing+y+10));
      }
    }
    for(const s of [-1,1]){
      const flank=(x,y,w,h)=>footprint.push(rect(CX+s*x-w/2,y,CX+s*x+w/2,y+h));
      if(dock){
        flank(860,Y0,980,spineBottom-Y0);
        flank(760,spineBottom-210,1140,210);
        for(let i=0;i<5;i++)flank(420,Y0+i*480,330,76);
      }
      if(forge){
        flank(1040,Y0,1420,wingBottom-Y0);
        features.push({kind:'kiln',x:CX+s*925,y:Y0+1215,r:285});
        flank(890,wingBottom,880,245);
      }
      if(fort){
        for(let j=0;j<20;j++){
          const extent=1390-j*49;
          flank((extent+340)/2,Y0+650+j*90,extent-340,92);
        }
        flank(875,Y0-245,185,470);
      }
      if(bazaar){
        for(let i=0;i<6;i++)flank(480+i*160,Y0+820,176,160+hash(s,i)*295);
        flank(650,wingBottom-90,350,240);
      }
    }
    const chamber=rect(CX-310,blocks[0]+290,CX+310,blocks[1]+520+(bazaar?170:0));
    const entry=rect(CX-gate,chamber.y1-10,CX+gate,spineBottom+6);
    rooms.push(chamber,entry);
    for(const side of [-1,1])for(let k=0;k<2;k++){
      const number=(side<0?1:3)+k;
      const count=dock?3:forge&&k===1?2:fort&&k===1?1:bazaar?[3,1,1,3][number-1]:PER_SIDE;
      const shift=ring?440:dock?140:bazaar?70:0;
      const blockY=blocks[k]+(bazaar&&side>0?170:0);
      const ty0=blockY+290,ty1=ty0+TUN;
      const WING=count*BAY_W+(count+1)*WALL+shift;
      const extent=SPINE+WING;
      const wing=(inner,outer,y,h)=>footprint.push(rect(CX+(side<0?-outer:inner),y,CX+(side<0?-inner:outer),y+h));
      wing(SPINE+shift-5,extent,blockY-WALL,890);
      wing(310,SPINE+shift,ty0-WALL,TUN+2*WALL);
      const xIn=CX+side*300,xOut=CX+side*(SPINE+WING-WALL);
      const tunnel=rect(Math.min(xIn,xOut),ty0,Math.max(xIn,xOut),ty1,{number,side,y:(ty0+ty1)/2,first:number*10+1,last:number*10+count*2});
      tunnels.push(tunnel);rooms.push(tunnel);
      for(let i=0;i<count;i++){
        const near=CX+side*(SPINE+shift+WALL+i*(BAY_W+WALL)),far=near+side*BAY_W,bx0=Math.min(near,far),bx1=Math.max(near,far);
        for(const north of [true,false]){
          const by0=north?blockY:ty1+WALL,by1=by0+BAY_D;
          const room=rect(bx0,by0,bx1,by1),door=north?rect(bx0+30,by1-4,bx1-30,ty0+4):rect(bx0+30,ty1-4,bx1-30,by0+4);
          rooms.push(room,door);
          bays.push({id:number*10+i*2+(north?1:2),room,door,north,tunnel:number,
            pad:{x:(bx0+bx1)/2,y:(by0+by1)/2+(north?-6:6),w:200,h:190,heading:north?-Math.PI/2:Math.PI/2}});
        }
      }
      if(!depot)continue;
      // A fuel tank on the wing's end, struts and fuel lines to it, and a solar array beyond.
      const cy=blocks[k]+405,wingEnd=CX+side*(SPINE+WING);
      const tx0=side<0?wingEnd-20-TANK_W:wingEnd+20;
      tanks.push(rect(tx0,cy-TANK_H/2,tx0+TANK_W,cy+TANK_H/2,{side}));
      for(const dy of [-230,0,230])struts.push(rect(Math.min(wingEnd,wingEnd+side*24),cy+dy-26,Math.max(wingEnd,wingEnd+side*24),cy+dy+26));
      const ax=side<0?tx0-40-ARRAY_W:tx0+TANK_W+40;
      for(const dy of [-180,180])arrays.push(rect(ax,cy+dy-150,ax+ARRAY_W,cy+dy+150,{side,truss:side<0?[ax+ARRAY_W,tx0]:[tx0+TANK_W,ax]}));
      for(const dy of [-120,120])pipes.push({x0:wingEnd-side*120,y0:cy+dy,x1:tx0+TANK_W*.5,y1:cy+dy});
    }
    // Fuel mains along the spine, from the tanks' lines up to the tower.
    // They dive under the deck where a tunnel passes.
    if(depot||forge)for(const s of [-1,1]){
      let y=spineTop+120;
      for(const t of tunnels.filter(t=>t.side===s).sort((a,b)=>a.y0-b.y0)){pipes.push({x0:CX+s*(SPINE-26),y0:y,x1:CX+s*(SPINE-26),y1:t.y0-14});y=t.y1+14;}
      pipes.push({x0:CX+s*(SPINE-26),y0:y,x1:CX+s*(SPINE-26),y1:wingBottom+60});
    }
    const W=CX*2,H=spineBottom+1100;
    // The drydock's handling lane is open vacuum between two service arms.
    const decks=dock?rooms.filter(r=>r!==chamber&&r!==entry).map(r=>r.side?
      {...r,x0:r.side>0?CX+370:r.x0,x1:r.side<0?CX-370:r.x1}:r):rooms;
    return {W,H,CX,Y0,decks,features,cyRing,accent,paint,title,name,subtype,spineTop,spineBottom,wingBottom,chamber,entry,footprint,rooms,bays,tanks,arrays,struts,pipes,tunnels,
      solids:[...footprint,...tanks,...struts],start:[CX,spineBottom+900]};
  }
  const station=buildStation();

  const courses={
    surface:{
      name:'Eos II Strip-Mining Rig', site:'0:0:1/strip_mine/Eos II', start:[530,1680],
      pad:{x:790,y:240,w:224,h:200,heading:-Math.PI/2}, altitude:55, scale:SCALE, w:2*width, h:3*height, ceiling:65,
      structures:[
        {x:445,y:275,w:145,h:195,hull:72,label:'CRUSHER'},
        {x:965,y:120,w:144,h:300,hull:85,label:'ORE STORAGE'},
        {x:640,y:70,w:170,h:106,hull:68,label:'PROCESSING'},
        {x:170,y:505,w:245,h:100,hull:58,label:'HAUL ROAD'},
      ],
      // Things standing up off the ground. x,y,w,h is the footprint; hull is the height in metres.
      props:[
        {kind:'tower',x:300,y:120,w:40,h:40,hull:90,hit:'Hit the comms tower'},
        {kind:'crane',x:985,y:470,w:30,h:30,hull:82,jib:[-150,22],hit:'Hit the loading crane'},
        {kind:'mast',x:662,y:356,w:16,h:16,hull:50,hit:'Hit a floodlight mast'},
        {kind:'mast',x:918,y:356,w:16,h:16,hull:50,hit:'Hit a floodlight mast'},
        {kind:'silo',x:220,y:300,w:60,h:60,hull:36,hit:'Hit a fuel silo'},
        {kind:'silo',x:292,y:340,w:48,h:48,hull:30,hit:'Hit a fuel silo'},
        {kind:'gantry',x:809,y:62,w:168,h:20,hull:30,hit:'Hit the ore conveyor'},
        {kind:'dish',x:110,y:250,w:52,h:52,hull:18,hit:'Hit the radar dish'},
        {kind:'containers',x:1010,y:600,w:66,h:30,hull:12,hit:'Clipped a container stack'},
        {kind:'containers',x:1010,y:636,w:66,h:30,hull:9,hit:'Clipped a container stack'},
        {kind:'containers',x:935,y:650,w:30,h:66,hull:12,hit:'Clipped a container stack'},
        {kind:'rock',x:70,y:380,w:42,h:38,hull:9,hit:'Clipped a boulder'},
        {kind:'rock',x:720,y:625,w:34,h:30,hull:8,hit:'Clipped a boulder'},
        {kind:'rock',x:1090,y:300,w:38,h:34,hull:10,hit:'Clipped a boulder'},
      ],
    },
    hangar:{
      name:'Haven Fuel Depot & Waystation',site:'0:0:0/fuel_depot',start:station.start,station,
      altitude:38, w:station.W, h:station.H, ceiling:65, scale:SCALE,
      marks:[[INNER_CEIL,'DECK'],[ARRAY_HEIGHT,'ARRAY']],
    }
  };
  function homeCourse(system,planet,world,home){
    const subtype=/ice|cryo/i.test(world)?'cryo_refinery':/barren|iron|magma|volcanic/i.test(world)?'strip_mine':
      /ocean|ammonia|toxic/i.test(world)?'research_dome':'frontier_colony';
    const course=courseAt({id:'home/'+system.id+'/'+planet,name:'Homebase · '+planet,subtype,orbit:planet},system);
    course.homebase=true;
    // The colony's own ground, greening with its terraforming as the base does. From stage two an ocean colony stands on
    // reclaimed land.
    const v2=home?.v2,stage=v2?.tfStage||0,native=v2?.originalWorld||world,reclaimed=native==='Ocean world'&&stage>1;
    course.world=reclaimed?'Earthlike world':native;
    course.water=!reclaimed&&Boolean(home?.site?.water);
    course.green=[0,.22,.48,.76,.94][Math.min(4,stage)];
    course.structures.forEach((s,i)=>s.label=['HAB 01','HANGAR','POWER','STORAGE'][i]||s.label);
    return course;
  }
  function courseAt(site,system){
    // The planet or moon it stands on.
    const world=site.body&&system.planets.flatMap(p=>[p,...p.moons||[]]).find(p=>p.name===site.body)?.type;
    const base={name:site.name,site:site.id,system,world,host:system.planets.find(p=>p.name===site.orbit),owner:site.ownerFaction,
      representative:FrontierPortComms.representative(site)};
    if(site.category==='space_station'){
      const st=buildStation(site.subtype,site.name);
      return {...courses.hangar,...base,station:st,start:st.start,w:st.W,h:st.H,painted:null};
    }
    const lunar=site.category==='lunar_site',field=courses.surface;
    const [west,heading,labels,feature,offset]=fields[site.subtype]??fields.frontier_colony;
    const flip=x=>west?width-x:x;
    const approach={...field,...base,lunar,feature,subtype:site.subtype,industry:feature==='ore',
      pad:{...field.pad,x:flip(field.pad.x),heading:heading*Math.PI/2},
      start:[flip(408+offset),1680]};
    // Metropolis already has a skyline baked into its surface. Keep collision geometry in sync.
    if(site.largeSettlement)return {...approach,metro:true,structures:[],props:[]};
    const structures=field.structures.map((s,i)=>({...s,x:flip(s.x),label:labels[i]}));
    const props=field.props.filter(p=>p.kind!=='rock'&&
      (feature==='ore'||!['crane','gantry'].includes(p.kind))&&
      (!['signal','lab'].includes(feature)||p.kind!=='silo')).map(p=>({...p,x:flip(p.x),
        jib:p.jib&&[west?-p.jib[0]:p.jib[0],p.jib[1]]}));
    const add=(kind,x,y,size,hull,hit)=>props.push({kind,x:flip(x),y,w:size,h:size,hull,hit:'Contact with '+hit});
    if(feature==='signal'||feature==='lab'){
      for(const [x,y] of [[205,310],[286,346],[135,95]])add('dish',x,y,72,29,'receiver array');
      add('tower',595,244,42,78,'relay tower');
    }
    if(feature==='ice')for(const x of [115,205,295])add('silo',x,190,66,55,'cryo tank');
    if(feature==='city'||feature==='green'||feature==='lab'){
      for(const x of [110,220,330])add('dome',x,635,96,46,'pressure dome');
    }
    if(feature==='city'){
      structures.push({x:flip(170),y:190,w:124,h:218,hull:91,label:'HAB 02'});
      props.find(p=>p.kind==='dish').x=flip(54);
      props.find(p=>p.kind==='silo').y=368;
    }
    if(feature==='scrap')for(let i=0;i<5;i++)add('containers',100+i*70,625,60,15+6*i,'salvage stack');
    if(lunar||feature==='ore')for(const [x,y] of [[70,380],[70,80],[1054,364]])add('rock',x,y,54,18,'boulder');
    // A cross-route obstacle with a clear lane on the pad side.
    add(feature==='signal'?'tower':'silo',470+offset,456,54,feature==='signal'?76:34,'service equipment');
    return {...approach,structures,props};
  }
  // Pad side, bow direction, installations, obstacle family and entry offset.
  const fields={
    core_world:[false,0,['TRANSIT','ARCOLOGY','MEDICAL','TERMINAL'],'city',76],
    agri_world:[true,-1,['NURSERY','BIOLAB','SEED BANK','IRRIGATION'],'green',65],
    frontier_colony:[false,-1,['HAB 01','HANGAR','POWER','FREIGHT'],'green',12],
    shadow_enclave:[true,2,['VAULT','BAZAAR','RELAY','CUSTOMS'],'scrap',110],
    strip_mine:[false,-1,['CRUSHER','ORE STORAGE','PROCESSING','HAUL ROAD'],'ore',122],
    cryo_refinery:[true,0,['COOLANT','INTAKE','PUMPS','FUEL LINE'],'ice',22],
    smuggler_den:[false,1,['SALVAGE','GARAGE','BROKER','SCRAP YARD'],'scrap',92],
    listening_post:[false,2,['RECEIVER','UPLINK','POWER','RELAY'],'signal',118],
    research_dome:[true,1,['LAB 01','XENOLAB','ISOLATION','CLEAN ROOM'],'lab',80],
    lunar_settlement:[true,-1,['AIRLOCK','HAB 01','LIFE SUPPORT','ROVER BAY'],'city',40],
    lunar_refinery:[false,0,['FILTER','ICE STORAGE','REFINERY','PIPELINE'],'ice',100],
    lunar_listening_post:[true,2,['ANTENNA','RELAY','UPLINK','TELEMETRY'],'signal',10]
  };
  const box=(ctx,x,y,w,h,fill,edge)=>{
    ctx.fillStyle=fill;
    ctx.fillRect(x-w/2,y-h/2,w,h);
    if(edge){ctx.strokeStyle=edge;ctx.strokeRect(x-w/2+.5,y-h/2+.5,w-1,h-1);}
  };
  const label=(ctx,value,x,y,color='#ded8bb',size=13,weight=600)=>{
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px monospace';
    ctx.fillText(value,x,y);
  };

  // ---------- Eos II surface ----------
  function plate(ctx,index,x,y,w,h){
    if(!atlas.naturalWidth)return;
    const s=atlas.naturalWidth/2,t=atlas.naturalHeight/2;
    ctx.drawImage(atlas,index%2*s+3,Math.floor(index/2)*t+3,s-6,t-6,x,y,w,h);
  }
  function plating(ctx,R,index){
    const step=index?310:340;
    for(let y=Math.floor(R.y0/step)*step;y<R.y1;y+=step)
      for(let x=Math.floor(R.x0/step)*step;x<R.x1;x+=step){
        ctx.save();ctx.translate(x+step/2,y+step/2);
        ctx.rotate(Math.floor(hash(x,y,18)*4)*Math.PI/2);
        plate(ctx,index,-step/2,-step/2,step+.35,step+.35);ctx.restore();
      }
  }
  const architecture=new Image();
  const buildingCells=[
    [14,6,391,388],[438,6,378,406],[831,98,423,280],
    [5,422,403,390],[421,455,408,351],[849,416,401,395],
    [7,851,405,368],[422,826,407,393],[835,824,419,395]
  ];
  function buildingKind(name){
    if(/HAB|ARCOLOGY/.test(name))return 0;
    if(/AIRLOCK|VAULT|ISOLATION|CUSTOMS|TRANSIT/.test(name))return 1;
    if(/GARAGE|BAY|HANGAR|FREIGHT|ROAD|YARD|TERMINAL/.test(name))return 2;
    if(/CRUSHER|REFINERY|PROCESSING|SALVAGE/.test(name))return 3;
    if(/LAB|NURSERY|SEED|MEDICAL|CLEAN/.test(name))return 4;
    if(/ANTENNA|RELAY|TELEMETRY|RECEIVER|UPLINK/.test(name))return 5;
    if(/POWER|PUMPS|INTAKE/.test(name))return 6;
    if(/BAZAAR|BROKER/.test(name))return 8;
    return 7;
  }
  function facility(ctx,kind,x,y,w,h){
    const cell=buildingCells[kind];
    const scale=Math.min(w/cell[2],h/cell[3]);
    const sw=Math.min(w,cell[2]*scale*1.14),sh=Math.min(h,cell[3]*scale*1.14);
    ctx.drawImage(architecture,...cell,x-sw/2,y-sh/2,sw,sh);
  }
  function platform(ctx,{x,y,w,h,label:name}){
    const kind=buildingKind(name);
    ctx.save();
    ctx.translate(x,y);
    // Chamfered apron and inset service lights mark the physical footprint.
    ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,13);
    ctx.fillStyle='#212731';ctx.fill();ctx.strokeStyle='#829395';ctx.stroke();
    ctx.save();ctx.clip();ctx.globalAlpha=.55;plate(ctx,1,-w/2,-h/2,w,h);ctx.restore();
    for(const side of [-1,1])for(let i=16;i<h-8;i+=24){
      box(ctx,side*(w/2-4),i-h/2,4,10,'#161b20');
      box(ctx,side*(w/2-4),i-h/2,2,6,'#a8e7ed');
    }
    if(architecture.naturalWidth){
      ctx.save();
      ctx.shadowOffsetX=4;ctx.shadowOffsetY=6;ctx.shadowColor='#080c11df';ctx.shadowBlur=5;
      if(h>w*1.6){
        // Stagger the rear structure behind its attached street-facing wing.
        facility(ctx,kind,0,-h*.245,w-9,h*.51);
        facility(ctx,kind===5?6:kind,0,h*.19,w-9,h*.55);
      }else if(w>h*1.85){
        facility(ctx,kind===2?2:6,-w*.245,-4,w*.49,h-12);
        facility(ctx,kind,w*.245,-4,w*.49,h-12);
      }else{
        if(h>w*1.25)facility(ctx,kind===1?7:6,0,-h*.25,w*.82,h*.53);
        facility(ctx,kind,0,h>w*1.25?h*.064:-4,w-8,h-12);
      }
      ctx.restore();
    }
    const signWidth=Math.min(w-8,Math.max(58,name.length*7+14));
    box(ctx,0,h/2-9,signWidth,17,'#0b1118ed','#788587');
    ctx.textAlign='center';label(ctx,name,0,h/2-5,'#ffdea5',11);
    ctx.restore();
  }
  function paintPad(ctx,{x,y,w,h,heading=-Math.PI/2},name,size=29){
    box(ctx,x+7,y+6,w+20,h+20,'#13181cd9');
    box(ctx,x,y,w+14,h+14,'#536065','#9a9d8e');
    box(ctx,x,y,w,h,'#202c32','#a6c1b999');
    ctx.strokeStyle='#d5b67590';ctx.lineWidth=2;ctx.setLineDash([8,10]);ctx.strokeRect(x-w/2+12,y-h/2+12,w-24,h-24);ctx.setLineDash([]);
    plate(ctx,3,x-w/2,y-h/2,w,h);
    ctx.save();ctx.translate(x,y);ctx.rotate(heading+Math.PI/2);
    ctx.strokeStyle='#89f9dd';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-15,-20);ctx.lineTo(0,-38);ctx.lineTo(15,-20);ctx.stroke();
    ctx.restore();
    ctx.textAlign='center';label(ctx,name,x,y+size*.32+(size>40?(heading>0?-22:22):0),'#f1eadaaf',size);ctx.textAlign='start';
  }
  const terrain=new Image(),armor=new Image(),city=new Image();

  // ---------- The ground ----------
  // The settlement sheet holds four close-up grounds, by cell: moon, red rock, meadow and ice. Four worlds have an aerial
  // picture of their own, shared with the homebase, with one of those cells over it for grit at ship scale.
  // `flip` mirrors a picture so its shadows fall the same way as the buildings'. `dust` is what the engines blow up,
  // `rock` the light, middle and dark of a boulder.
  const GROUNDS={
    moon:{cell:0,shade:'#1421334f',soil:'#484a50',dust:'#bababe',rock:['#8f9098','#5a5b63','#2c2d33']},
    rock:{cell:1,shade:'#241d1640',soil:'#885238',dust:'#cda073',rock:['#a07a5c','#6b4c39','#3e2c22']},
    meadow:{cell:2,shade:'#241d1640',soil:'#4f5930',dust:'#b2a67e',rock:['#97978a','#66675c','#34362d']},
    ice:{cell:3,shade:'#10263d66',soil:'#7d95a6',dust:'#deebf4',rock:['#c3d3de','#7f93a2','#40505e']},
    desert:{art:'desert',cell:1,flip:true,shade:'#2a1a0e38',soil:'#b0733f',dust:'#e8be84',rock:['#c08a5a','#865633','#46291a']},
    volcanic:{art:'volcanic',cell:0,shade:'#0d0a0c1c',soil:'#2b2320',dust:'#847a76',rock:['#5e5a5c','#353235','#161416']},
    ocean:{art:'ocean',sea:true,flip:true,shade:'#04121c24',soil:'#0a3a44',dust:'#ceeaf0',rock:['#7d8280','#4b5150','#23292a']},
    ammonia:{art:'ammonia',cell:3,shade:'#0e2a2c30',soil:'#7d9a98',dust:'#d6e8e4',rock:['#a9aea6','#6b6f6a','#33383a']}
  };
  // What each world has underfoot, tinted where its surface is another colour, with a shade of its own where it needs one.
  const WORLD_GROUNDS={
    Rocky:['rock','#9b7459b0'],'Barren / Airless':['moon'],'Iron world':['rock','#747c84e0'],'Ice world':['ice'],
    Desert:['desert'],'Volcanic / Magma':['volcanic','#54372455'],'Earthlike world':['meadow'],'Eyeball world':['meadow'],
    'Ocean world':['ocean','#14335a80'],'Ammonia ocean world':['ocean','#17492f99'],'Ammonia terrestrial world':['ammonia','#5f776366'],
    'Toxic / Greenhouse':['rock','#98a268d8','#1c1c0c20'],'Anomalous / Ruin':['moon','#856eb28c'],'Carbon world':['moon','#3c3d4480','#07080a80'],
    'Asteroid / Proto-belt':['moon'],'Debris field':['moon'],
    'Rocky moon':['moon'],'Asteroid moon':['moon'],'Two-faced moon':['moon'],'Ice moon':['ice'],'Ocean moon':['ice'],
    'Living moon':['meadow'],'Haze moon':['desert','#8a561f99','#2a160850'],'Volcanic moon':['volcanic','#b59a4a80']
  };
  const groundArt=new Map(),worn=new Map();
  let scratch;
  function groundOf(course){
    // Extractors at gas giants have no ground, and practice pads no world: they take what suits the settlement.
    const usual=course.lunar?'moon':course.feature==='ice'?'ice':['green','lab'].includes(course.feature)?'meadow':'rock';
    const world=!course.water?course.world:/Ammonia/.test(course.world)?'Ammonia ocean world':'Ocean world';
    const [id,tint,shade]=WORLD_GROUNDS[world]||[usual];
    const own=GROUNDS[id],dye=color=>'rgb('+tinted(color,tint)+')';
    return {...own,tint,shade:shade||own.shade,rock:own.rock.map(dye),dust:dye(own.dust)};
  }
  // Takes on the tint but stays as light or dark as it was, like the ground around it.
  function tinted(color,tint=color){
    const part=(hex,i)=>parseInt(hex.slice(i*2+1,i*2+3)||'ff',16),light=hex=>.3*part(hex,0)+.59*part(hex,1)+.11*part(hex,2);
    const k=light(color)/light(tint),share=part(tint,3)/255;
    return [0,1,2].map(i=>Math.round(clamp(part(color,i)*(1-share)+part(tint,i)*k*share,0,255)));
  }
  function groundPicture({art}){
    if(!art)return null;
    if(!groundArt.has(art))groundArt.set(art,Object.assign(new Image(),{src:'outpost/terrain-'+art+'.webp'}));
    return groundArt.get(art);
  }
  // Smooth random hills, 0 to 1.
  function hills(x,y,salt){
    const i=Math.floor(x),j=Math.floor(y),u=(x-i)**2*(3-2*(x-i)),v=(y-j)**2*(3-2*(y-j));
    const a=hash(i,j,salt),b=hash(i+1,j,salt),c=hash(i,j+1,salt),d=hash(i+1,j+1,salt);
    return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
  }
  // A copy of a ground picture with its left and top edges worn away, for laying over the copies before it.
  function wornCopy(key,image,[sx,sy,sw,sh],scale,overlap,flip){
    if(worn.has(key))return worn.get(key);
    const w=Math.round(sw*scale),h=Math.round(sh*scale),c=canvasOf(w,h),ctx=c.getContext('2d');
    if(flip){ctx.translate(w,0);ctx.scale(-1,1);}
    ctx.drawImage(image,sx,sy,sw,sh,0,0,w,h);
    const mask=canvasOf(Math.ceil(w/8),Math.ceil(h/8)),g=mask.getContext('2d'),pixels=g.createImageData(mask.width,mask.height);
    for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++){
      const wander=.62*hills(x/9,y/9,71)+.38*hills(x/3,y/3,72);
      const a=clamp((Math.min(x,y)*8-overlap*.6*wander)/(overlap*.35),0,1);
      pixels.data[(y*mask.width+x)*4+3]=255*a*a*(3-2*a);
    }
    g.putImageData(pixels,0,0);
    ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0,w,h);
    const copy={c,w,h,across:w-overlap,down:h-overlap};
    worn.set(key,copy);
    return copy;
  }
  // Lays the copies like bricks over the map, seen through a window at x0,y0.
  function quilt(ctx,copy,x0,y0){
    const {c,w,h,across,down}=copy;
    for(let r=Math.floor((y0-h)/down);r*down<y0+height;r++){
      const shift=Math.round(across*((r&1)*.5+.22*hash(r,0,73)));
      for(let q=Math.floor((x0-shift-w)/across);q*across+shift<x0+width;q++)ctx.drawImage(c,q*across+shift-x0,r*down-y0);
    }
  }
  function sheetCopy(cell){
    const w=terrain.naturalWidth/2,h=terrain.naturalHeight/2;
    return wornCopy('cell '+cell,terrain,[cell%2*w+2,Math.floor(cell/2)*h+2,w-4,h-4],1.47,210);
  }
  // One 1120 by 720 sector of open ground. Every site has its own stretch of it.
  function groundSector(course,i,j){
    const c=canvasOf(width,height),ctx=c.getContext('2d'),ground=groundOf(course),art=groundPicture(ground);
    const seed=[...String(course.site)].reduce((n,ch)=>Math.imul(n,31)+ch.charCodeAt(0)|0,7);
    const x0=i*width+Math.floor(hash(seed,1,74)*9000),y0=j*height+Math.floor(hash(seed,2,74)*9000);
    const blend=(mode,alpha,paint)=>{ctx.save();ctx.globalCompositeOperation=mode;ctx.globalAlpha=alpha;paint();ctx.restore();};
    // A layer is finished on its own before it is blended in, or its overlaps would count twice.
    const layer=(cell,mode,alpha)=>{
      scratch??=canvasOf(width,height);
      quilt(scratch.getContext('2d'),sheetCopy(cell),x0,y0);
      blend(mode,alpha,()=>ctx.drawImage(scratch,0,0));
    };
    ctx.fillStyle=ground.soil;ctx.fillRect(0,0,width,height);
    if(art?.naturalWidth)quilt(ctx,wornCopy(ground.art,art,[2,2,art.naturalWidth-4,art.naturalHeight-4],1.2,300,ground.flip),x0,y0);
    if(terrain.naturalWidth){
      if(!art)quilt(ctx,sheetCopy(ground.cell),x0,y0);
      else if(art.naturalWidth&&ground.cell!=null)layer(ground.cell,'soft-light',.7);
    }
    if(ground.tint)blend('color',1,()=>{ctx.fillStyle=ground.tint;ctx.fillRect(0,0,width,height);});
    if(course.green&&!ground.sea&&terrain.naturalWidth)layer(GROUNDS.meadow.cell,'source-over',course.green);
    ctx.fillStyle=ground.shade;ctx.fillRect(0,0,width,height);
    return c;
  }
  // On open water everything stands on a floating steel deck, like a homebase offshore.
  function floatingDeck(ctx,{x,y,w,h},margin=13){
    const plate=(grow,round)=>{ctx.beginPath();ctx.roundRect(x-w/2-margin-grow,y-h/2-margin-grow,w+2*(margin+grow),h+2*(margin+grow),round);};
    ctx.save();
    ctx.save();ctx.translate(6,8);plate(0,10);ctx.fillStyle='#030d1699';ctx.fill();ctx.restore();
    plate(3,13);ctx.strokeStyle='#c4ecf83a';ctx.lineWidth=6;ctx.stroke();
    plate(7,16);ctx.strokeStyle='#dcf6ff40';ctx.lineWidth=1.3;ctx.stroke();
    const steel=ctx.createLinearGradient(x-w/2,y-h/2,x+w/2,y+h/2);
    steel.addColorStop(0,'#4a5a66');steel.addColorStop(1,'#26313b');
    plate(0,9);ctx.fillStyle=steel;ctx.fill();ctx.strokeStyle='#a5cddc78';ctx.lineWidth=1.5;ctx.stroke();
    for(const a of [-1,1])for(const b of [-1,1]){
      const px=x+a*(w/2+margin-7),py=y+b*(h/2+margin-7);
      ctx.fillStyle='#5c6d7a';ctx.beginPath();ctx.arc(px,py,4,0,TAU);ctx.fill();
      ctx.fillStyle='#f2b857';ctx.beginPath();ctx.arc(px,py,1.6,0,TAU);ctx.fill();
    }
    ctx.restore();
  }
  function citySector(i,j){
    const c=canvasOf(width,height),ctx=c.getContext('2d');
    ctx.fillStyle='#192330';ctx.fillRect(0,0,width,height);
    if(city.naturalWidth){
      ctx.save();ctx.translate(i&1?width:0,j&1?height:0);ctx.scale(i&1?-1:1,j&1?-1:1);
      ctx.drawImage(city,0,0,width,height);ctx.restore();
      ctx.fillStyle='#08122088';ctx.fillRect(0,0,width,height);
    }
    return c;
  }
  function settlementRoads(course){
    const road=points=>transitPath(points.map(([x,y])=>[course.pad.x<width/2?width-x:x,y]));
    // Route the roads through the service gaps, mirroring them with the landing pad.
    const circuits=[
      road([[440,410],[337,410],[337,151],[543,151],[543,410],[440,410]]),
      road([[650,410],[750,410],[750,554],[337,554],[337,410],[650,410]])
    ];
    const links=[
      [[170,505],[170,410],[390,410]],[[700,410],[966,410],[966,220]],
      [[445,410],[445,345]],[[543,224],[543,151],[640,151],[640,90]],
      [[790,410],[790,328]],[[750,509],[750,735]]
    ];
    if(course.feature==='city')links.push([[337,205],[209,205]]);
    if(course.props?.some(p=>p.kind==='dome'))links.push([[337,502],[337,569],[110,569],[110,610]],[[220,569],[220,609]],[[330,569],[330,610]]);
    return {circuits,segments:[...circuits,...links.map(road)]};
  }
  function drawRoads(ctx,{segments},sea){
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    const route=new Path2D();
    for(const line of segments){
      route.moveTo(line[0].x,line[0].y);
      for(const p of line)route.lineTo(p.x,p.y);
    }
    // Over water a road is a causeway: foam along its sides and a steel kerb.
    const verge=sea?[[45,'#c4ecf82e'],[35,'#030d1699'],[28,'#71848f']]:[[37,'#221d182e'],[31,'#15161677'],[27,'#817868']];
    for(const [w,color] of [...verge,[24,'#33373a'],[19,'#444648']]){
      ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke(route);
    }
    ctx.lineWidth=1;ctx.setLineDash([6,8]);ctx.strokeStyle='#e7c68cbb';ctx.stroke(route);
    ctx.setLineDash([]);
    for(const line of segments){
      for(let d=40;d<line.at(-1).s-15;d+=82){
        const p=along(line,d),q=along(line,d+1);
        const a=Math.atan2(q.y-p.y,q.x-p.x);
        const x=p.x-15*Math.sin(a),y=p.y+15*Math.cos(a);
        const glow=ctx.createRadialGradient(x,y,0,x,y,27);
        glow.addColorStop(0,'#ffd092a8');glow.addColorStop(1,'#ffb35a00');
        ctx.fillStyle=glow;ctx.fillRect(x-27,y-27,54,54);
        box(ctx,x+1,y+1,5,5,'#16191d');box(ctx,x,y,3,3,'#ffefbb');
      }
    }
    ctx.restore();
  }
  function surfaceTraffic(ctx,run){
    const circuits=run.raster.roads.circuits;
    for(let i=0;i<5;i++){
      const path=circuits[i%2],length=path.at(-1).s;
      const direction=i<2?1:-1;
      const s=(length*((i*.26+.13)%1)+direction*run.time*(i%2?34:27)%length+length)%length;
      const p=along(path,s),q=along(path,(s+direction*3+length)%length);
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));ctx.translate(0,5);
      const beam=ctx.createLinearGradient(6,0,34,0);
      beam.addColorStop(0,'#fff6ca80');beam.addColorStop(1,'#fff6ca00');
      ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(6,-2);ctx.lineTo(34,-9);ctx.lineTo(34,9);ctx.lineTo(6,2);ctx.fill();
      box(ctx,1,1,16,9,'#03050798');
      for(const x of [-5,0,5])box(ctx,x,0,3,9,'#141416');
      box(ctx,0,0,14,6,'#9b9484');box(ctx,-2,0,9,6,['#d58236','#8fb5bd','#b3bab2'][i%3]);
      box(ctx,4,0,2,6,'#1c313d');
      for(const y of [-2,2]){box(ctx,7,y,2,1.6,'#ffffd8');box(ctx,-7,y,1,2,'#ff5034');}
      ctx.restore();
    }
  }
  function paintField(course){
    const ground=groundOf(course),sea=ground.sea&&!course.metro,lane=course.pad?.x<width/2?width-750:750;
    // A sector of open ground, with the road that runs south from the port.
    const open=(i,j)=>{
      if(course.metro)return citySector(i,j);
      const c=groundSector(course,i,j);
      if(course.survey){
        for(const site of course.survey.sites){
          if(Math.floor(site.x/width)!==i||Math.floor(site.y/height)!==j)continue;
          FrontierSurface.landmark(c.getContext('2d'),site,{facility,available:architecture.naturalWidth,seeded,hills,hash,ground,floatingDeck},site.x-i*width,site.y-j*height);
        }
        return c;
      }
      if(!i&&j>0)drawRoads(c.getContext('2d'),{segments:[transitPath([[lane,-20],[lane,height+20]])]},sea);
      return c;
    };
    const tiles=[],beyond=new Map();
    const sector=(i,j)=>{
      const key=i+','+j;
      if(!beyond.has(key)){
        if(beyond.size>11)beyond.delete(beyond.keys().next().value);
        beyond.set(key,open(i,j));
      }
      return beyond.get(key);
    };
    // No landing pad to prepaint. Only build terrain that has entered the camera.
    if(course.survey)return {roads:null,tiles,sector,dust:ground.dust};
    const raster=open(0,0),ctx=raster.getContext('2d');
    // The local port retains its save coordinates, surrounded by eleven approach sectors.
    for(let j=-1;j<=2;j++)for(let i=-1;i<=1;i++){
      if(i||j)tiles.push({c:open(i,j),x:i*width,y:j*height,w:width,h:height});
    }
    const roads=course.metro||course.survey?null:settlementRoads(course);
    if(roads)drawRoads(ctx,roads,sea);
    if(course.feature==='green'){
      const x=course.pad.x<width/2?width-220:60;
      if(sea)floatingDeck(ctx,{x:x+73.5,y:88,w:165,h:112},9);
      for(let i=0;i<8;i++){
        box(ctx,x+i*21,88,18,112,'#122e26','#749060');
        for(let j=0;j<20;j++)box(ctx,x+i*21,37+j*5,14,2,'#83ad64');
      }
    }
    course.structures.forEach(item=>{
      if(sea)floatingDeck(ctx,item,8);
      castShadow(ctx,item,c=>{
        c.beginPath();c.roundRect(item.x-item.w*.47,item.y-item.h*.46,item.w*.94,item.h*.92,18);c.fill();
      });
      platform(ctx,item);
    });
    // A tall building reaches past the port's own sector, into the one above.
    const north=tiles.find(t=>!t.x&&t.y<0).c.getContext('2d');
    north.save();north.translate(0,height);
    for(const item of course.structures)if(item.y<item.h/2){if(sea)floatingDeck(north,item,8);platform(north,item);}
    north.restore();
    if(course.pad){
      if(sea)floatingDeck(ctx,course.pad,22);
      paintPad(ctx,course.pad,course.homebase?'HOME':course.lunar?'L 04':course.industry===false?'P 04':'M 04');
    }
    for(const p of course.props||[])groundProp(ctx,p,ground);
    tiles.push({c:raster,x:0,y:0,w:width,h:height});
    return {roads,tiles,sector,dust:course.metro?GROUNDS.rock.dust:ground.dust};
  }
  // The sun is up and to the left, as for the ship: a prop of height m throws its shadow m·(0.7, 0.45) along the ground.
  const SUN=[.7,.45];
  // The shadow is the footprint swept from the ground to the top, drawn solid on a layer just big enough and laid down once.
  function castShadow(ctx,p,shape){
    const reach=Math.max(p.w,p.h)/2+8,left=Math.floor(p.x-reach),top=Math.floor(p.y-reach);
    const layer=canvasOf(Math.ceil(reach*2+SUN[0]*p.hull)+1,Math.ceil(reach*2+SUN[1]*p.hull)+1),x=layer.getContext('2d');
    x.translate(-left,-top);
    x.fillStyle='#100c0a';
    const steps=Math.max(6,Math.ceil(p.hull/3));
    for(let i=0;i<=steps;i++){const m=p.hull*i/steps;x.save();x.translate(SUN[0]*m,SUN[1]*m);shape(x,1-i/steps);x.restore();}
    // Without the clip the blur is worked out for the whole sector.
    ctx.save();ctx.beginPath();ctx.rect(left,top,layer.width,layer.height);ctx.clip();
    ctx.globalAlpha=.4;ctx.filter='blur(2px)';ctx.drawImage(layer,left,top);ctx.restore();
  }
  // Low things and every footing are painted into the ground picture; tall parts are drawn each frame.
  function groundProp(ctx,p,ground){
    const {x,y,w,h}=p;
    if(ground.sea&&p.kind!=='rock')floatingDeck(ctx,p);
    if(p.kind==='dome'){
      castShadow(ctx,p,c=>{c.beginPath();c.arc(x,y,w/2,0,TAU);c.fill();});
      if(architecture.naturalWidth){facility(ctx,4,x,y,w,h);return;}
      const g=ctx.createRadialGradient(x-14,y-19,2,x,y,w*.5);
      g.addColorStop(0,'#d6faff');g.addColorStop(.32,'#61cbb2');g.addColorStop(.95,'#153f4e');g.addColorStop(1,'#90abac');
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,w/2,0,TAU);ctx.fill();
      ctx.strokeStyle='#e2faff75';ctx.lineWidth=1.6;
      for(let i=0;i<6;i++){ctx.beginPath();ctx.ellipse(x,y,w*.49,w*.18,i*Math.PI/6,0,TAU);ctx.stroke();}
      return;
    }
    if(p.kind==='rock'){
      castShadow(ctx,p,c=>{c.beginPath();c.ellipse(x,y,w/2,h/2,.4,0,TAU);c.fill();});
      const g=ctx.createRadialGradient(x-w*.18,y-h*.2,2,x,y,w*.6);[0,.6,1].forEach((at,i)=>g.addColorStop(at,ground.rock[i]));
      ctx.fillStyle=g;ctx.beginPath();
      for(let i=0;i<9;i++){const a=i/9*TAU,r=.42+.12*hash(i,x|0,31);ctx.lineTo(x+Math.cos(a)*w*r,y+Math.sin(a)*h*r);}
      ctx.closePath();ctx.fill();ctx.lineWidth=ground.sea?3:1;ctx.strokeStyle=ground.sea?'#dcf6ff70':'#0000004d';ctx.stroke();
      return;
    }
    if(p.kind==='containers'){
      castShadow(ctx,p,c=>c.fillRect(x-w/2,y-h/2,w,h));
      const across=w>h,n=3,colors=['#a3502f','#2f6a78','#b9893a','#5d6b3a'];
      for(let i=0;i<n;i++){
        const cw=across?w/n:w,ch=across?h:h/n,cx=across?x-w/2+i*cw:x-w/2,cy=across?y-h/2:y-h/2+i*ch;
        ctx.fillStyle=colors[(i+(x|0))%colors.length];ctx.fillRect(cx+1,cy+1,cw-2,ch-2);
        ctx.fillStyle='#0000002e';for(let s=3;s<(across?cw:ch)-2;s+=4)across?ctx.fillRect(cx+s,cy+2,1.5,ch-4):ctx.fillRect(cx+2,cy+s,cw-4,1.5);
        ctx.fillStyle='#ffffff22';ctx.fillRect(cx+1,cy+1,cw-2,2);
      }
      return;
    }
    if(p.kind==='dish'){
      castShadow(ctx,p,c=>{c.beginPath();c.arc(x,y,w/2,0,TAU);c.fill();});
      box(ctx,x,y,18,18,'#3a3532');
      const g=ctx.createRadialGradient(x-8,y-8,2,x,y,w/2);g.addColorStop(0,'#e9e4d8');g.addColorStop(.7,'#a39d90');g.addColorStop(1,'#5f5a52');
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,w/2,0,TAU);ctx.fill();
      ctx.strokeStyle='#6d675e';ctx.lineWidth=1.5;for(let i=0;i<4;i++){const a=i/4*TAU+.4;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*w*.46,y+Math.sin(a)*w*.46);ctx.stroke();}
      ctx.fillStyle='#3a3532';ctx.beginPath();ctx.arc(x,y,4,0,TAU);ctx.fill();
      return;
    }
    // Tall things: a concrete footing and a shadow down the ground.
    const r=Math.max(w,h)/2;
    if(p.kind==='silo')castShadow(ctx,p,c=>{c.beginPath();c.arc(x,y,r,0,TAU);c.fill();});
    else if(p.kind==='gantry'){castShadow(ctx,p,c=>c.fillRect(x-w/2,y-h/2,w,h));}
    else castShadow(ctx,p,(c,k)=>{const s=r*(.35+.65*k);c.fillRect(x-s,y-s,s*2,s*2);});
    if(p.kind==='crane'){const [jx,jy]=p.jib,m=p.hull;ctx.save();ctx.strokeStyle='rgba(16,12,10,.32)';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(x+SUN[0]*m,y+SUN[1]*m);ctx.lineTo(x+jx+SUN[0]*m,y+jy+SUN[1]*m);ctx.stroke();ctx.restore();}
    if(p.kind==='mast'){const pool=ctx.createRadialGradient(x,y,4,x,y,90);pool.addColorStop(0,'rgba(255,226,170,.16)');pool.addColorStop(1,'rgba(255,226,170,0)');ctx.fillStyle=pool;ctx.fillRect(x-90,y-90,180,180);}
    if(p.kind==='gantry')for(const ex of [x-w/2+8,x+w/2-8])box(ctx,ex,y,18,h+8,'#4d453c','#2a241e');
    else box(ctx,x,y,w+10,h+10,'#5a5047','#2f2822');
  }
  // Where a point m metres up shows on screen: higher things sit a little further from the view's centre and look bigger,
  // matching how the ship is drawn.
  function lift(run,x,y,m){
    const {course,cam}=run,S=cam.scale,cx=cam.x+width/S/2,cy=cam.y+height/S/2,k=m/course.ceiling;
    return {x:cx+(x-cx)*(1+k*.08),y:cy+(y-cy)*(1+k*.08),s:1+k*.32};
  }
  function standingProp(ctx,run,p){
    const {x,y,w,h,hull:H}=p,t=run.time;
    if(p.kind==='tower'||p.kind==='crane'){
      const half=w/2,top=p.kind==='tower'?6:9,levels=7;
      const ring=i=>{const m=H*i/levels,q=lift(run,x,y,m),r=(half+(top-half)*i/levels)*q.s;return [[q.x-r,q.y-r],[q.x+r,q.y-r],[q.x+r,q.y+r],[q.x-r,q.y+r]];};
      const rings=Array.from({length:levels+1},(_,i)=>ring(i));
      ctx.lineCap='round';
      for(let i=0;i<levels;i++){
        const a=rings[i],b=rings[i+1];
        ctx.strokeStyle='#2b241e';ctx.lineWidth=1.6;ctx.beginPath();
        for(let c=0;c<4;c++){const n=(c+1)%4;ctx.moveTo(...a[c]);ctx.lineTo(...b[n]);ctx.moveTo(...a[n]);ctx.lineTo(...b[c]);}
        ctx.stroke();
        ctx.strokeStyle=p.kind==='crane'?'#d6a23e':'#9c8c78';ctx.lineWidth=2.6;ctx.beginPath();
        for(let c=0;c<4;c++){ctx.moveTo(...a[c]);ctx.lineTo(...b[c]);}
        ctx.stroke();
        ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(...b[0]);for(const c of [1,2,3,0])ctx.lineTo(...b[c]);ctx.stroke();
      }
      const q=lift(run,x,y,H);
      if(p.kind==='crane'){
        const [jx,jy]=p.jib,end=lift(run,x+jx,y+jy,H),back=lift(run,x-jx*.32,y-jy*.32,H);
        ctx.strokeStyle='#2b241e';ctx.lineWidth=9*q.s;ctx.beginPath();ctx.moveTo(back.x,back.y);ctx.lineTo(end.x,end.y);ctx.stroke();
        ctx.strokeStyle='#e0ac45';ctx.lineWidth=6*q.s;ctx.stroke();
        ctx.strokeStyle='#6d5320';ctx.lineWidth=1;ctx.beginPath();
        for(let i=0;i<=12;i++){const f=i/12;ctx.moveTo(q.x+(end.x-q.x)*f,q.y+(end.y-q.y)*f-3*q.s);ctx.lineTo(q.x+(end.x-q.x)*f,q.y+(end.y-q.y)*f+3*q.s);}ctx.stroke();
        box(ctx,back.x,back.y,16*q.s,16*q.s,'#4b4f54','#23272b');
        box(ctx,q.x,q.y,14*q.s,12*q.s,'#3a4552','#1d242b');ctx.fillStyle='#9fd3ff';ctx.fillRect(q.x-4*q.s,q.y-4*q.s,8*q.s,3*q.s);
        // The hook hangs on its cable, swinging a little.
        const sway=Math.sin(t*.9)*6,hook=lift(run,x+jx*.82+sway,y+jy*.82,22);const tr=lift(run,x+jx*.82,y+jy*.82,H);
        ctx.strokeStyle='#1d1a17';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(tr.x,tr.y);ctx.lineTo(hook.x,hook.y);ctx.stroke();
        box(ctx,hook.x,hook.y,7*hook.s,7*hook.s,'#d6a23e','#3b2e12');
      }else{
        box(ctx,q.x,q.y,16*q.s,16*q.s,'#5c544b','#2b241e');
        ctx.strokeStyle='#cfc8bb';ctx.lineWidth=2;ctx.beginPath();ctx.arc(q.x+6*q.s,q.y-2*q.s,7*q.s,-.6,2.2);ctx.stroke();
      }
      // A red warning beacon on top.
      const blink=Math.pow(.5+.5*Math.cos(t*3+x),8);
      ctx.save();ctx.globalAlpha=.3+.7*blink;ctx.fillStyle='#ff4a33';ctx.shadowColor='#ff4a33';ctx.shadowBlur=18*blink;
      ctx.beginPath();ctx.arc(q.x,q.y,3.5*q.s,0,TAU);ctx.fill();ctx.restore();
      return;
    }
    if(p.kind==='mast'){
      const b=lift(run,x,y,0),q=lift(run,x,y,H);
      ctx.strokeStyle='#2a2420';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(q.x,q.y);ctx.stroke();
      ctx.strokeStyle='#8d8273';ctx.lineWidth=3;ctx.stroke();
      ctx.save();ctx.translate(q.x,q.y);ctx.scale(q.s,q.s);
      box(ctx,0,0,24,8,'#3a3430','#1c1815');
      ctx.globalCompositeOperation='lighter';
      const glow=ctx.createRadialGradient(0,0,1,0,0,26);glow.addColorStop(0,'rgba(255,236,190,.85)');glow.addColorStop(1,'rgba(255,220,150,0)');
      ctx.fillStyle=glow;ctx.fillRect(-26,-26,52,52);
      for(const lx of [-7,0,7]){ctx.fillStyle='#fff6dc';ctx.fillRect(lx-2.5,-2,5,4);}
      ctx.restore();
      return;
    }
    if(p.kind==='silo'){
      const r=w/2,b=lift(run,x,y,0),q=lift(run,x,y,H),rt=r*q.s,dx=q.x-b.x,dy=q.y-b.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;
      const body=ctx.createLinearGradient(b.x-nx*r,b.y-ny*r,b.x+nx*r,b.y+ny*r);
      body.addColorStop(0,'#5d5548');body.addColorStop(.45,'#d9d0bd');body.addColorStop(1,'#6a6252');
      ctx.fillStyle=body;ctx.beginPath();ctx.arc(b.x,b.y,r,0,TAU);ctx.fill();
      ctx.beginPath();ctx.moveTo(b.x+nx*r,b.y+ny*r);ctx.lineTo(q.x+nx*rt,q.y+ny*rt);ctx.lineTo(q.x-nx*rt,q.y-ny*rt);ctx.lineTo(b.x-nx*r,b.y-ny*r);ctx.closePath();ctx.fill();
      // An orange band partway up, as on Haven's tanks.
      const m=lift(run,x,y,H*.55),rm=r*m.s;ctx.strokeStyle='#d0912e';ctx.lineWidth=7*m.s;ctx.beginPath();ctx.arc(m.x,m.y,rm-3*m.s,0,TAU);ctx.stroke();
      const cap=ctx.createRadialGradient(q.x-rt*.35,q.y-rt*.35,2,q.x,q.y,rt);cap.addColorStop(0,'#f4eddc');cap.addColorStop(.8,'#c4bba6');cap.addColorStop(1,'#80786a');
      ctx.fillStyle=cap;ctx.beginPath();ctx.arc(q.x,q.y,rt,0,TAU);ctx.fill();
      ctx.strokeStyle='#7d7465';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(q.x,q.y,rt*.62,0,TAU);ctx.stroke();
      ctx.save();ctx.translate(q.x,q.y);ctx.scale(rt/30,rt/30);
      ctx.strokeStyle='#4b4945';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,28,0,TAU);ctx.stroke();
      for(let j=0;j<12;j++){
        ctx.rotate(TAU/12);
        box(ctx,0,25,4,8,'#454947');box(ctx,-.7,24,2,6,'#a5a299');
        box(ctx,0,14,1,9,'#817970');
      }
      box(ctx,0,0,15,15,'#34393b','#646361');box(ctx,0,0,9,9,'#939287');
      box(ctx,-13,0,12,5,'#4e4a43');box(ctx,-13,-1,12,2,'#d7c7a6');
      box(ctx,12,-9,5,4,'#293338');box(ctx,12,-9,3,2,'#84ffff');
      ctx.restore();
      return;
    }
    if(p.kind==='gantry'){
      // An ore conveyor on two legs, ore riding along its belt.
      const ends=[x-w/2+8,x+w/2-8];
      for(const ex of ends){const b=lift(run,ex,y,0),q=lift(run,ex,y,H);ctx.strokeStyle='#2b241e';ctx.lineWidth=12;ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(q.x,q.y);ctx.stroke();ctx.strokeStyle='#7a6c5a';ctx.lineWidth=7;ctx.stroke();}
      const a=lift(run,x-w/2,y-h/2,H),c=lift(run,x+w/2,y+h/2,H);
      box(ctx,(a.x+c.x)/2,(a.y+c.y)/2,c.x-a.x,c.y-a.y,'#3d3833','#1f1b17');
      box(ctx,(a.x+c.x)/2,(a.y+c.y)/2,c.x-a.x-6,(c.y-a.y)*.5,'#25211d');
      ctx.fillStyle='#a07a5c';
      for(let i=0;i<14;i++){const f=((i/14+t*.07)%1),px=a.x+3+(c.x-a.x-6)*f;ctx.fillRect(px,(a.y+c.y)/2-2+2*hash(i,1,41),4,4);}
      ctx.fillStyle='#d9a13a';for(const ex of [a.x,c.x-4])ctx.fillRect(ex,a.y,4,c.y-a.y);
    }
  }

  // ---------- Painting the station ----------
  // The station is painted once into tiles at view resolution. Each tile paints the whole station clipped to itself;
  // everything random comes from the map position, so the tiles meet without seams.
  const rectPath=(ctx,rects)=>{ctx.beginPath();for(const r of rects)ctx.rect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0);};
  function paintDeck(ctx,R,st){
    const P=50;
    for(let y=Math.floor(R.y0/P)*P;y<R.y1;y+=P)for(let x=Math.floor(R.x0/P)*P;x<R.x1;x+=P){
      const tone=hash(x,y,1);
      ctx.fillStyle=tone<.2?'#2a333c':tone<.8?'#2e3842':'#333e49';ctx.fillRect(x,y,P,P);
      ctx.fillStyle='#3f4b57';ctx.fillRect(x+1,y+1,P-2,1);ctx.fillRect(x+1,y+1,1,P-2);
      ctx.fillStyle='#151b21';ctx.fillRect(x,y+P-1,P,1);ctx.fillRect(x+P-1,y,1,P);
      ctx.fillStyle='#4e5c69';ctx.fillRect(x+4,y+4,2,2);ctx.fillRect(x+P-6,y+P-6,2,2);
      if(hash(x,y,2)<.08){ctx.globalAlpha=.22;ctx.fillStyle='#0b1014';ctx.beginPath();ctx.ellipse(x+P*hash(x,y,3),y+P*hash(x,y,4),5+14*hash(x,y,5),4+8*hash(x,y,6),hash(x,y,7)*3,0,TAU);ctx.fill();ctx.globalAlpha=1;}
    }
    plating(ctx,R,1);
    ctx.fillStyle=st.paint+'44';ctx.fillRect(R.x0,R.y0,R.x1-R.x0,R.y1-R.y0);
    // Work lights pool on the deck.
    for(const r of st.rooms){
      if(r.x1-r.x0<120||r.y1-r.y0<120||!touches(r,R))continue;
      const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,rad=Math.min(260,Math.max(r.x1-r.x0,r.y1-r.y0)*.6);
      const pool=ctx.createRadialGradient(cx,cy,10,cx,cy,rad);
      pool.addColorStop(0,'rgba(180,215,255,.13)');pool.addColorStop(1,'rgba(180,215,255,0)');
      ctx.fillStyle=pool;ctx.fillRect(cx-rad,cy-rad,rad*2,rad*2);
    }
  }
  // Station machinery seen from above: grey plates crowded with vents, boxes and conduit, like the depot's spine.
  function paintHull(ctx,R){
    ctx.fillStyle='#575c61';ctx.fillRect(R.x0,R.y0,R.x1-R.x0,R.y1-R.y0);
    const C=46;
    for(let y=Math.floor(R.y0/C)*C;y<R.y1;y+=C)for(let x=Math.floor(R.x0/C)*C;x<R.x1;x+=C){
      const a=hash(x,y,11),b=hash(x,y,12),c=hash(x,y,13);
      ctx.fillStyle=a<.3?'#4f5459':a<.7?'#5b6066':'#656a70';ctx.fillRect(x,y,C,C);
      ctx.fillStyle='#3a3e43';ctx.fillRect(x,y+C-1,C,1);ctx.fillRect(x+C-1,y,1,C);
      ctx.fillStyle='#777d83';ctx.fillRect(x,y,C-1,1);
      if(b<.4){const w=10+26*c,h=8+20*hash(x,y,14),ox=x+4+(C-8-w)*hash(x,y,15),oy=y+4+(C-8-h)*hash(x,y,16);
        ctx.fillStyle='#2f3337';ctx.fillRect(ox+2,oy+2,w,h);ctx.fillStyle=b<.15?'#7a8087':'#686d73';ctx.fillRect(ox,oy,w,h);
        if(b<.1){ctx.fillStyle='#2b2f33';for(let i=3;i<w-2;i+=4)ctx.fillRect(ox+i,oy+2,2,h-4);}}
      else if(b<.5){ctx.fillStyle='#3c4146';ctx.beginPath();ctx.arc(x+C/2,y+C/2,7+8*c,0,TAU);ctx.fill();ctx.fillStyle='#80868c';ctx.beginPath();ctx.arc(x+C/2-1,y+C/2-1,4+6*c,0,TAU);ctx.fill();}
      else if(b<.53){ctx.fillStyle=c<.5?'#ffb84a':'#7ff0ff';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=6;ctx.fillRect(x+C/2,y+C/2,3,3);ctx.shadowBlur=0;}
      else if(b<.6){ctx.fillStyle='#a88a3a';ctx.fillRect(x+2,y+C/2-3,C-4,6);ctx.fillStyle='#e0c470';ctx.fillRect(x+2,y+C/2-3,C-4,1.5);}
    }
  }
  function paintTank(ctx,t){
    const w=t.x1-t.x0,h=t.y1-t.y0,x=t.x0,y=t.y0,rad=w/2;
    ctx.save();
    ctx.fillStyle='rgba(0,0,0,.5)';ctx.filter='blur(10px)';ctx.beginPath();ctx.roundRect(x+10,y+14,w,h,rad);ctx.fill();ctx.filter='none';
    ctx.beginPath();ctx.roundRect(x,y,w,h,rad);ctx.clip();
    const body=ctx.createLinearGradient(x,0,x+w,0);
    body.addColorStop(0,'#7a7466');body.addColorStop(.18,'#d8d0bc');body.addColorStop(.38,'#f3ecda');body.addColorStop(.7,'#d2c9b3');body.addColorStop(1,'#6d675a');
    ctx.fillStyle=body;ctx.fillRect(x,y,w,h);
    // Panel seams and rivet rows.
    ctx.fillStyle='rgba(60,52,40,.28)';
    for(let s=y+40;s<y+h;s+=58)ctx.fillRect(x,s,w,1.5);
    for(let s=x+w*.25;s<x+w;s+=w*.25)ctx.fillRect(s,y,1.5,h);
    ctx.fillStyle='rgba(70,60,45,.35)';
    for(let s=y+40;s<y+h;s+=58)for(let r=x+12;r<x+w;r+=16)ctx.fillRect(r,s-4,2,2);
    // Orange bands, as on the depot's tanks.
    for(const f of [.24,.71]){
      const band=ctx.createLinearGradient(x,0,x+w,0);
      band.addColorStop(0,'#8a5a1c');band.addColorStop(.35,'#e4a640');band.addColorStop(.7,'#d0912e');band.addColorStop(1,'#7a4c15');
      ctx.fillStyle=band;ctx.fillRect(x,y+h*f-18,w,36);
      ctx.fillStyle='rgba(255,240,200,.35)';ctx.fillRect(x,y+h*f-18,w,2);
    }
    // Grime.
    for(let i=0;i<40;i++){const a=hash(i,t.x0|0,21),b=hash(i,t.y0|0,22);ctx.globalAlpha=.06+.08*hash(i,7,23);ctx.fillStyle='#3a3226';ctx.beginPath();ctx.ellipse(x+w*a,y+h*b,8+30*hash(i,3,24),5+14*hash(i,4,25),0,0,TAU);ctx.fill();}
    ctx.globalAlpha=1;
    ctx.restore();
    // The filler hub on the end cap.
    const hx=x+w/2,hy=y+h-70;
    ctx.fillStyle='#4a4840';ctx.beginPath();ctx.arc(hx,hy,34,0,TAU);ctx.fill();
    ctx.fillStyle='#8d887a';ctx.beginPath();ctx.arc(hx,hy,26,0,TAU);ctx.fill();
    ctx.fillStyle='#2c2b27';ctx.beginPath();ctx.arc(hx,hy,12,0,TAU);ctx.fill();
    ctx.fillStyle='#c9c2ae';for(let i=0;i<8;i++){const a=i/8*TAU;ctx.fillRect(hx+Math.cos(a)*30-1.5,hy+Math.sin(a)*30-1.5,3,3);}
    ctx.strokeStyle='rgba(255,250,235,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,rad);ctx.stroke();
  }
  function paintArray(ctx,a){
    const [t0,t1]=a.truss,cy=(a.y0+a.y1)/2;
    ctx.fillStyle='#3b3f44';ctx.fillRect(Math.min(t0,t1),cy-7,Math.abs(t1-t0),14);
    ctx.strokeStyle='#6c737a';ctx.lineWidth=1.5;ctx.beginPath();
    for(let x=Math.min(t0,t1);x<Math.max(t0,t1);x+=14){ctx.moveTo(x,cy-7);ctx.lineTo(x+7,cy+7);ctx.lineTo(x+14,cy-7);}ctx.stroke();
    ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(a.x0+8,a.y0+10,a.x1-a.x0,a.y1-a.y0);
    ctx.fillStyle='#9aa1a6';ctx.fillRect(a.x0-4,a.y0-4,a.x1-a.x0+8,a.y1-a.y0+8);
    const cells=ctx.createLinearGradient(a.x0,a.y0,a.x1,a.y1);
    cells.addColorStop(0,'#2b4f93');cells.addColorStop(.5,'#1a3368');cells.addColorStop(1,'#132653');
    ctx.fillStyle=cells;ctx.fillRect(a.x0,a.y0,a.x1-a.x0,a.y1-a.y0);
    ctx.fillStyle='#5f7fbf55';
    for(let x=a.x0+22;x<a.x1;x+=22)ctx.fillRect(x,a.y0,1.5,a.y1-a.y0);
    for(let y=a.y0+30;y<a.y1;y+=30)ctx.fillRect(a.x0,y,a.x1-a.x0,1.5);
    ctx.fillStyle='#c9d1d6';ctx.fillRect(a.x0,cy-2,a.x1-a.x0,4);
    const glint=ctx.createLinearGradient(a.x0,a.y0,a.x1,a.y1);
    glint.addColorStop(0,'rgba(255,255,255,0)');glint.addColorStop(.45,'rgba(200,225,255,.16)');glint.addColorStop(.55,'rgba(200,225,255,0)');
    ctx.fillStyle=glint;ctx.fillRect(a.x0,a.y0,a.x1-a.x0,a.y1-a.y0);
  }
  function paintPipe(ctx,p){
    const horizontal=p.y0===p.y1,len=horizontal?Math.abs(p.x1-p.x0):Math.abs(p.y1-p.y0);
    ctx.save();ctx.translate(p.x0,p.y0);ctx.rotate(horizontal?(p.x1>p.x0?0:Math.PI):(p.y1>p.y0?Math.PI/2:-Math.PI/2));
    ctx.fillStyle='rgba(0,0,0,.4)';ctx.fillRect(0,-5,len,18);
    const g=ctx.createLinearGradient(0,-9,0,9);g.addColorStop(0,'#f2d27a');g.addColorStop(.4,'#c99a30');g.addColorStop(1,'#6e5215');
    ctx.fillStyle=g;ctx.fillRect(0,-9,len,18);
    for(let s=40;s<len;s+=90){ctx.fillStyle='#5a4512';ctx.fillRect(s-3,-12,6,24);ctx.fillStyle='#e8c35e';ctx.fillRect(s-3,-12,6,2);}
    ctx.restore();
  }
  function hazard(ctx,r,size=22){
    ctx.save();ctx.beginPath();ctx.rect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0);ctx.clip();
    ctx.fillStyle='#d9a13a';ctx.fillRect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0);ctx.fillStyle='#16191c';
    const span=(r.x1-r.x0)+(r.y1-r.y0);
    for(let i=-span;i<span;i+=size*2){ctx.beginPath();ctx.moveTo(r.x0+i,r.y0);ctx.lineTo(r.x0+i+size,r.y0);ctx.lineTo(r.x0+i+size-span,r.y0+span);ctx.lineTo(r.x0+i-span,r.y0+span);ctx.fill();}
    ctx.restore();
  }
  function sign(ctx,text,x,y,size,color='#e8eef2',alpha=.85){
    ctx.save();ctx.globalAlpha=alpha;ctx.textAlign='center';ctx.font='800 '+size+'px monospace';
    ctx.lineWidth=Math.max(3,size*.12);ctx.strokeStyle='rgba(10,14,18,.75)';ctx.strokeText(text,x,y);
    ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore();
  }
  // Material passes are baked into the same masked tiles as the collision walls.
  function wallFinish(ctx,st,R){
    const type=st.subtype;
    const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    if(type==='fuel_depot')return;
    if(type==='reaver_bastion'){
      if(!armor.naturalWidth)return;
      const tile=740;
      for(let j=Math.floor(R.y0/tile);j*tile<R.y1;j++)for(let i=Math.floor(R.x0/tile);i*tile<R.x1;i++){
        ctx.save();ctx.translate((i+.5)*tile,(j+.5)*tile);ctx.scale(i%2?-1:1,j%2?-1:1);
        ctx.drawImage(armor,-tile/2,-tile/2,tile+.5,tile+.5);ctx.restore();
      }
      return;
    }
    if(type==='trade_concourse'){
      rect(R.x0,R.y0,R.x1-R.x0,R.y1-R.y0,'#e6d9c486');
      ctx.save();ctx.translate(st.CX,st.cyRing);
      for(const [r,w,col] of [[1890,477,'#ede2c97d'],[1670,50,'#182c41'],[2092,62,'#142d44'],[1880,5,'#625949'],[2127,8,'#dcd3be']]){
        ctx.lineWidth=w;ctx.strokeStyle=col;ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.stroke();
      }
      for(let i=0;i<180;i++){
        ctx.rotate(TAU/180);
        rect(1660,-3,27,6,'#9bfbff');rect(2080,-4,30,8,'#80dfff');
        if(i%3===0)rect(1710,0,342,4,'#352f2899');
        if(i%15===0)rect(1710,4,342,80,'#29527cbf');
      }
      ctx.restore();
    }
    const size=type==='freeport'?96:144;
    for(let y=Math.floor(R.y0/size)*size;y<R.y1;y+=size)for(let x=Math.floor(R.x0/size)*size;x<R.x1;x+=size){
      const f=hash(x,y,59);
      if(type==='trade_concourse'){
        rect(x,y,size,3,'#493f3366');rect(x,y,2,size,'#64574466');
        if(f>.6)rect(x+4,y+6,47,5,'#f8f2d4');
      }else if(type==='deep_drydock'){
        rect(x,y,size-4,size-4,'#d4e4eba0');
        rect(x+8,y,22,size,'#da9521db');rect(x+32,y,4,size,'#252824');
        rect(x+46,y+8,80,20,'#202830');
        for(let i=0;i<5;i++)rect(x+50+i*15,y+14,10,6,'#8adaff');
      }else if(type==='orbital_foundry'){
        rect(x,y,size,size,'#48260b77');
        for(let i=0;i<3;i++){
          rect(x+14+i*18,y,16,size,'#1b1617');rect(x+15+i*18,y,12,size,'#954025');
          rect(x+17+i*18,y,3,size,'#d78852');
        }
        rect(x+9,y+10,63,12,'#645446');
        for(let i=0;i<6;i++)rect(x+81,y+14+i*11,41,4,i===1?'#ff9b43':'#241912');
      }else if(type==='freeport'){
        const col=['#65fcff','#ff7bcf','#ffca58','#af96ff'][Math.floor(f*4)];
        rect(x+3,y+3,90,90,col+'34');rect(x+7,y+6,80,18,'#181728');
        for(let j=0;j<7;j++)rect(x+10+j*11,y+9,7,10,col);
        rect(x+12,y+82,72,3,col);
      }
    }
  }
  function furnace(ctx,x,y,r){
    ctx.save();ctx.translate(x,y);
    const heat=ctx.createRadialGradient(0,0,0,0,0,r);
    for(const [k,c] of [[0,'#fffed9'],[.32,'#ffcd42'],[.49,'#ff6314'],[.53,'#651d0a'],[.58,'#291c19'],[.63,'#955f41'],[.92,'#38241f'],[1,'#15141a']])heat.addColorStop(k,c);
    ctx.shadowColor='#ff6416';ctx.shadowBlur=42;ctx.fillStyle=heat;ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();ctx.shadowBlur=0;
    for(let i=0;i<36;i++){ctx.rotate(TAU/36);box(ctx,r*.8,0,r*.36,9,'#171217');box(ctx,r*.9,9,13,6,'#ffa744');}
    ctx.restore();
  }
  function paintStationTile(st,R){
    const pw=Math.ceil((R.x1-R.x0)*SCALE),ph=Math.ceil((R.y1-R.y0)*SCALE);
    const frame=c=>{const x=c.getContext('2d');x.setTransform(SCALE,0,0,SCALE,-R.x0*SCALE,-R.y0*SCALE);return x;};
    const flat=x=>x.setTransform(1,0,0,1,0,0);
    const out=canvasOf(pw,ph),o=frame(out);
    // Deck inside the rooms.
    o.save();rectPath(o,st.decks);o.clip();paintDeck(o,R,st);o.restore();
    // The station's solid structure: its footprint less the rooms.
    const mask=canvasOf(pw,ph),m=frame(mask);
    m.fillStyle='#000';rectPath(m,st.footprint);m.fill();m.globalCompositeOperation='destination-out';rectPath(m,st.rooms);m.fill();
    // Walls throw a soft shadow on the deck.
    flat(o);o.save();o.globalCompositeOperation='source-atop';o.filter='blur(7px)';o.globalAlpha=.7;o.drawImage(mask,4,6);o.restore();
    const hull=canvasOf(pw,ph),h=frame(hull);paintHull(h,R);plating(h,R,0);
    h.fillStyle=st.paint+'50';h.fillRect(R.x0,R.y0,R.x1-R.x0,R.y1-R.y0);wallFinish(h,st,R);flat(h);h.globalCompositeOperation='destination-in';h.drawImage(mask,0,0);
    o.drawImage(hull,0,0);
    // Bevels: a lit top-left edge and a dark bottom-right one.
    for(const [dx,dy,col] of [[2,2,'rgba(190,200,210,.55)'],[-2,-2,'rgba(10,12,16,.7)']]){
      const rim=canvasOf(pw,ph),r=rim.getContext('2d');
      r.drawImage(mask,0,0);r.globalCompositeOperation='source-in';r.fillStyle=col;r.fillRect(0,0,pw,ph);
      r.globalCompositeOperation='destination-out';r.drawImage(mask,dx,dy);o.drawImage(rim,0,0);
    }
    o.setTransform(SCALE,0,0,SCALE,-R.x0*SCALE,-R.y0*SCALE);
    paintDetails(o,st,R);
    return out;
  }
  function paintDetails(ctx,st,R){
    for(const f of st.features)furnace(ctx,f.x,f.y,f.r);
    // Struts, fuel lines, tanks and arrays on the outside.
    for(const s of st.struts){ctx.fillStyle='#43484e';ctx.fillRect(s.x0,s.y0,s.x1-s.x0,s.y1-s.y0);ctx.fillStyle='#6d747b';ctx.fillRect(s.x0,s.y0,s.x1-s.x0,2);}
    for(const a of st.arrays)if(touches({x0:a.x0-60,y0:a.y0,x1:a.x1+60,y1:a.y1},R))paintArray(ctx,a);
    for(const t of st.tanks)if(touches({x0:t.x0-20,y0:t.y0-20,x1:t.x1+30,y1:t.y1+30},R))paintTank(ctx,t);
    for(const p of st.pipes)paintPipe(ctx,p);
    const {CX,spineTop,chamber,entry,spineBottom}=st;
    if(st.subtype==='deep_drydock'){
      ctx.save();
      for(const s of [-1,1])for(let y=st.Y0+12;y<spineBottom-16;y+=55){
        if(st.tunnels.some(t=>t.side===s&&y>=t.y0-10&&y<=t.y1+10))continue;
        const x=CX+s*390;
        box(ctx,x,y,32,42,'#0c1826','#65788a');
        ctx.shadowColor='#12bfff';ctx.shadowBlur=14;
        box(ctx,x,y,9,23,'#bdecff');ctx.shadowBlur=0;
      }
      ctx.restore();
    }
    // The tower: a dish and antenna mast at the spine's head, and the station's name on the roof below it.
    ctx.fillStyle='#3d4247';ctx.beginPath();ctx.arc(CX,spineTop+150,92,0,TAU);ctx.fill();
    const dish=ctx.createRadialGradient(CX-30,spineTop+120,10,CX,spineTop+150,84);
    dish.addColorStop(0,'#d9dde0');dish.addColorStop(.7,'#8b9298');dish.addColorStop(1,'#50565c');
    ctx.fillStyle=dish;ctx.beginPath();ctx.arc(CX,spineTop+150,82,0,TAU);ctx.fill();
    ctx.strokeStyle='#5d646a';ctx.lineWidth=3;ctx.beginPath();for(let i=0;i<6;i++){const a=i/6*TAU;ctx.moveTo(CX,spineTop+150);ctx.lineTo(CX+Math.cos(a)*82,spineTop+150+Math.sin(a)*82);}ctx.stroke();
    ctx.fillStyle='#2b2f33';ctx.fillRect(CX-4,spineTop-40,8,190);
    sign(ctx,st.name.toUpperCase(),CX,spineTop+340,Math.min(64,860/st.name.length),'#e8e1cf',.9);
    sign(ctx,st.title,CX,spineTop+390,24,st.accent,.95);
    // Hydraulic locks flank the pressure gate. Keep their edges outside the flight path.
    for(const side of [-1,1]){
      const edge=side<0?entry.x0:entry.x1;
      const span=SPINE-(entry.x1-CX)-48;
      const mid=edge+side*(40+span/2);
      if(st.subtype==='fuel_depot')for(let j=0;j<2;j++)plate(ctx,2,mid-span/2,spineBottom-2*span+j*span,span,span);
      if(st.subtype==='deep_drydock')box(ctx,mid,spineBottom-106,span+12,212,'#233c52','#dea941');
      if(st.subtype==='orbital_foundry')furnace(ctx,mid,spineBottom-278,79);
      box(ctx,mid,spineBottom-97,span,74,'#09131bf5',st.accent);
      sign(ctx,st.title,mid,spineBottom-104,15,st.accent);
      sign(ctx,'SOUTH  01',mid,spineBottom-77,19,'#e1eaf2');
      for(let i=0;i<6;i++)box(ctx,edge+side*7,spineBottom-300-i*54,7,32,st.accent);
    }
    // The docking mouth: hazard-striped jambs and a painted approach on the roof.
    hazard(ctx,{x0:entry.x0-34,y0:spineBottom-260,x1:entry.x0,y1:spineBottom});
    hazard(ctx,{x0:entry.x1,y0:spineBottom-260,x1:entry.x1+34,y1:spineBottom});
    for(const side of [-1,1])box(ctx,CX+side*105,spineBottom-300,3,565,st.accent+'66');
    // Inside: entry chevrons, the chamber directory and a sign at every tunnel mouth.
    for(let y=entry.y1-90;y>chamber.y1;y-=110)sign(ctx,'▲',CX,y,40,'#9fd3ff',.35);
    const midY=(chamber.y0+chamber.y1)/2;
    ctx.strokeStyle='rgba(159,211,255,.22)';ctx.lineWidth=6;ctx.beginPath();ctx.arc(CX,midY,150,0,TAU);ctx.stroke();
    sign(ctx,'MAIN CHAMBER',CX,midY-30,26,'#c8d6e0',.7);
    sign(ctx,'◄ PORT 11–'+st.tunnels[1].last,CX,midY+14,24,'#ffd27a',.85);
    sign(ctx,'31–'+st.tunnels[3].last+' STARBOARD ►',CX,midY+48,24,'#ffd27a',.85);
    for(const t of st.tunnels){
      const x=CX+t.side*215,txt=t.side<0?'◄ '+t.first+'–'+t.last:t.first+'–'+t.last+' ►';
      sign(ctx,txt,x,t.y+12,30,'#ffd27a',.95);
      sign(ctx,'TUNNEL '+t.number,x,t.y-34,16,'#c8d6e0',.7);
      // A dashed centreline down each tunnel, and the tunnel's range at its far end.
      ctx.fillStyle='rgba(217,161,58,.55)';
      for(let x2=t.x0+30;x2<t.x1-30;x2+=56)if(Math.abs(x2-CX)>330)ctx.fillRect(x2,t.y-2,28,4);
      sign(ctx,t.first+'–'+t.last,t.side<0?t.x0+70:t.x1-70,t.y+10,26,'#c8d6e0',.55);
    }
    // Every bay: a striped threshold, its number with an arrow on the tunnel floor, and the number on its pad.
    for(const b of st.bays){
      if(!touches({x0:b.room.x0-20,y0:Math.min(b.room.y0,b.door.y0)-80,x1:b.room.x1+20,y1:Math.max(b.room.y1,b.door.y1)+80},R))continue;
      const t=st.tunnels.find(t=>t.number===b.tunnel);
      hazard(ctx,{x0:b.door.x0,y0:b.north?b.room.y1-12:b.room.y0,x1:b.door.x1,y1:b.north?b.room.y1:b.room.y0+12},14);
      sign(ctx,(b.north?'▲ ':'▼ ')+b.id,(b.room.x0+b.room.x1)/2,t.y+(b.north?-58:76),30,'#ffffff',.85);
      paintPad(ctx,b.pad,String(b.id),56);
    }
  }
  function paintStation(course){
    const st=course.station,step=Math.floor(1024/SCALE),tiles=[];
    const parts=[...st.solids,...st.arrays];
    for(let y=0;y<st.H;y+=step)for(let x=0;x<st.W;x+=step){
      const R={x0:x,y0:y,x1:Math.min(st.W,x+step),y1:Math.min(st.H,y+step)};
      if(!parts.some(r=>touches({x0:r.x0-120,y0:r.y0-120,x1:r.x1+120,y1:r.y1+120},R)))continue;
      tiles.push({c:paintStationTile(st,R),x:R.x0,y:R.y0,w:R.x1-R.x0,h:R.y1-R.y0});
    }
    return {tiles};
  }
  // Space behind the station: the system's sky and its star, drifting a little as the view moves.
  function paintSky(state,course){
    const w=Math.ceil(width*1.35),h=Math.ceil(height*1.35),c=canvasOf(w,h),ctx=c.getContext('2d');
    const F=globalThis.Frontier;
    const star=course.system??F?.recordAt?.(state.seed,'0:0:0');
    try{
      if(typeof backdrop==='function')backdrop(ctx,w,h,220,'landing/'+(star?.id||'haven'));
      else{
        ctx.fillStyle='#060a14';ctx.fillRect(0,0,w,h);
        const rng=seeded(735);
        for(let i=0;i<1500;i++)box(ctx,rng()*w,rng()*h,1.3,1.3,rng()<.8?'#8497bf72':'#f9efdf');
      }
      const type=star?.type,x=w*.14,y=h*.84,r=Math.min(w,h)*.3;
      let painted=false;
      if(course.host){
        const body=course.host;
        paintBody(ctx,x,y,r,body.type,body.name,body.rings);
        painted=true;
      }else if(type){
        const model=typeof StellarPlasma!=='undefined'&&StellarPlasma.prepare?.(r,type,star.id);
        if(model){model(ctx,x,y,0);painted=true;}
        else if(typeof paintStellarCorona==='function'&&typeof paintBody==='function'){paintStellarCorona(ctx,x,y,r,type);paintBody(ctx,x,y,r,type,star.id);painted=true;}
      }
      if(!painted){
        const sun=ctx.createRadialGradient(x,y,0,x,y,r*1.6);sun.addColorStop(0,'#fff6d8');sun.addColorStop(.35,'#ffc66b');sun.addColorStop(1,'rgba(255,150,60,0)');
        ctx.fillStyle=sun;ctx.fillRect(0,0,w,h);
      }
    }catch(error){console.warn('Landing sky',error);}
    const v=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.3,w/2,h/2,Math.max(w,h)*.75);
    v.addColorStop(0,'#0000');v.addColorStop(1,'#000a');ctx.fillStyle=v;ctx.fillRect(0,0,w,h);
    return c;
  }

  // ---------- Flight ----------
  function overlaps(ship,w,rect){
    const fx=Math.cos(ship.a),fy=Math.sin(ship.a),sx=-fy,sy=fx;
    const halfLength=ship.L*.44,halfWidth=w*.42;
    const dx=rect.x-ship.x,dy=rect.y-ship.y,rx=rect.w/2,ry=rect.h/2;
    return [
      [Math.abs(dx),rx+halfLength*Math.abs(fx)+halfWidth*Math.abs(sx)],
      [Math.abs(dy),ry+halfLength*Math.abs(fy)+halfWidth*Math.abs(sy)],
      [Math.abs(dx*fx+dy*fy),halfLength+rx*Math.abs(fx)+ry*Math.abs(fy)],
      [Math.abs(dx*sx+dy*sy),halfWidth+rx*Math.abs(sx)+ry*Math.abs(sy)],
    ].every(([distance,reach])=>distance<reach);
  }
  // Points around the hull's outline, for checking it against the station's walls.
  function hullPoints(ship,w){
    const fx=Math.cos(ship.a),fy=Math.sin(ship.a),hl=ship.L*.44,hw=w*.42,pts=[];
    for(const [a,b] of [[1,0],[1,.6],[1,-.6],[.5,1],[.5,-1],[0,1],[0,-1],[-.5,1],[-.5,-1],[-1,1],[-1,-1],[-1,0]])
      pts.push({x:ship.x+fx*hl*a-fy*hw*b,y:ship.y+fy*hl*a+fx*hw*b});
    return pts;
  }
  const interior=(st,p)=>st.rooms.some(r=>inRect(p,r));
  const bayAt=(st,p)=>st.bays.find(b=>inRect(p,b.room));

  function canTouchDown(run,pad){
    const {ship}=run,{x,y,w,h}=pad,heading=pad.heading??-Math.PI/2;
    const sideways=Math.abs(Math.sin(ship.a)),along=Math.abs(Math.cos(ship.a));
    const halfWidth=run.flight.width(ship)*.47,halfLength=ship.L*.47;
    const inside=Math.abs(ship.x-x)+along*halfLength+sideways*halfWidth<=w/2&&
      Math.abs(ship.y-y)+sideways*halfLength+along*halfWidth<=h/2;
    return {inside,aligned:Math.abs(Math.atan2(Math.sin(ship.a-heading),Math.cos(ship.a-heading)))<.35,
      slow:Math.hypot(ship.vx,ship.vy)<19};
  }

  const has=(set,...codes)=>codes.some(code=>set.has(code));
  const CRASH=/^(Contact|Scraped|Hit|Clipped)|lateral speed/;
  const departureRadius=900;
  const clearanceRemaining=(ship,pad)=>departureRadius-Math.hypot(ship.x-pad.x,ship.y-pad.y);
  function update(run,dt){
    const {ship,flight,keys,bindings,vertical,course}=run,st=course.station;
    run.time+=dt;
    if(run.jumpBurst!=null){
      run.warp=clamp((performance.now()-run.jumpBurst)/540,0,1);
      return run.warp===1?'departed':'';
    }
    if(run.departing&&!run.lifted){
      if(run.chargingAt==null&&has(vertical,'Space','ArrowUp')){
        run.chargingAt=performance.now();
        FlightAudio.play('lift-power');
      }
      run.charge=run.chargingAt==null?0:Math.min(1,(performance.now()-run.chargingAt)/3000);
      if(run.charge<1){if(st)traffic(run,dt);return '';}
      run.lifted=true;
      run.verticalSpeed=11;
      FlightAudio.play('lift-ready');
      flight.cue?.('boost');
    }
    const wasInside=run.inside;
    flight.step(ship,keys,bindings,dt,keys.has(bindings.brake));
    const lift=Number(has(vertical,'Space','ArrowUp'))-Number(has(vertical,'ShiftLeft','ShiftRight','ArrowDown'));
    // Close to the deck the thrusters push back off it, so the last metres of a descent come in gently.
    const sink=clamp(run.altitude*1.3,2.5,10);
    const target=lift>0?13:lift<0?-sink:0;
    run.verticalSpeed+=clamp(target-run.verticalSpeed,-24*dt,24*dt);
    if(st&&run.hold&&!wasInside&&!run.departing&&Math.abs(ship.x-st.CX)<st.entry.x1-st.CX+75&&ship.y<st.spineBottom+240){
      ship.y=st.spineBottom+240;ship.vy=Math.max(0,ship.vy);
    }
    const inside=Boolean(st&&interior(st,ship)),ceiling=inside?INNER_CEIL:course.ceiling;
    run.inside=inside;
    // Surface survey runs use terrain-following thrust over the rocks or water.
    const floor=run.survey?5:0;
    run.altitude=clamp(run.altitude+run.verticalSpeed*dt,floor,ceiling);
    if(run.survey){
      if(run.altitude<=floor&&run.verticalSpeed<0)run.verticalSpeed=0;
      FrontierSurface.sample(run,dt);
    }
    if(run.altitude>=ceiling&&run.verticalSpeed>0)run.verticalSpeed=0;
    wash(run,dt);
    const shipWidth=flight.width(ship);
    const outbound=run.departing&&(st?ship.y>st.spineBottom+135:run.survey?run.altitude>=FrontierSurface.exit:
      run.altitude>=55||(run.altitude>0&&clearanceRemaining(ship,course.pad)<=0));
    if(!run.survey&&!outbound&&(ship.x<(st?0:-width)+35||ship.x>course.w-35||ship.y<(st?0:-height)+25||ship.y>course.h-28))return 'Left the approach zone';
    if(st){
      const contact=stationContact(run,shipWidth);
      if(contact)return contact;
      traffic(run,dt);
    }else{
      if(course.structures.some(item=>run.altitude<item.hull&&overlaps(ship,shipWidth,item)))return 'Contact with a settlement structure';
      const prop=(course.props||[]).find(item=>run.altitude<item.hull&&overlaps(ship,shipWidth,item));
      if(prop)return prop.hit;
    }
    if(run.departing){
      if(outbound){
        if(!run.survey&&!run.gateClear)say(run,st?'Gate clear. Press J to charge your jump.':'Settlement clear. Press J to charge your jump.');
        run.gateClear=true;
        if(run.jumpAt!=null){
          run.jumpProgress=clamp((performance.now()-run.jumpAt)/2000,0,1);
          if(run.jumpProgress===1){
            run.jumpBurst=performance.now();
            FlightAudio.play('jump-burst');
          }
        }
        return '';
      }
      if(run.gateClear){
        run.gateClear=false;
        run.jumpAt=null;
        run.jumpProgress=0;
        if(!run.survey)say(run,st?'Clear the gate again before jumping.':'Climb or fly clear before jumping.');
      }
      if(run.altitude===0&&(inside||!st))return 'Set down before clearing the departure zone';
      return '';
    }
    if(run.altitude>0)return '';
    if(!st){
      const pad=canTouchDown(run,course.pad);
      if(!pad.inside)return 'Touchdown outside the assigned pad';
      if(!pad.aligned)return 'Hull misaligned at touchdown';
      if(!pad.slow)return 'Touchdown with too much lateral speed';
      return 'landed';
    }
    // Out in space there is nothing to touch down on.
    if(!inside)return '';
    const bay=bayAt(st,ship);
    if(!bay)return 'Set down outside a hangar bay';
    if(bay.id!==run.assigned)return 'Set down in bay '+bay.id+'. Traffic assigned bay '+run.assigned;
    const pad=canTouchDown(run,bay.pad);
    if(!pad.inside)return 'Touchdown off the pad in bay '+bay.id;
    if(!pad.aligned)return 'Hull misaligned at touchdown';
    if(!pad.slow)return 'Touchdown with too much lateral speed';
    return 'landed';
  }
  function stationContact(run,w){
    const {course,altitude}=run,st=course.station;
    for(const p of hullPoints(run.ship,w)){
      const open=interior(st,p);
      if(!open&&st.solids.some(r=>inRect(p,r)))return run.inside?'Scraped a bulkhead':'Contact with the station hull';
      if(open&&altitude>INNER_CEIL+.01)return 'Hit the top of the docking mouth: come in under '+INNER_CEIL+' m';
      if(altitude<ARRAY_HEIGHT&&st.arrays.some(a=>inRect(p,a)))return 'Clipped a solar array';
      if(altitude<PARKED_HEIGHT&&run.parked.some(b=>inRect(p,b.hull)))return 'Contact with a parked ship';
    }
    return '';
  }
  // Port traffic: assigns the bay, welcomes the ship aboard, and calls out a wrong turn.
  function say(run,text){
    run.comms={text,t:run.time};
    run.flight.cue?.('radio');
  }
  // One shared transit lane. The berth stays reserved while its ship is outside.
  // Round the route through the tunnel, spine and gate. Sample it by distance
  // so tightly spaced curve samples don't slow a ship down or snap its nose.
  function transitPath(points){
    const path=[];
    function add(x,y,i){
      const last=path.at(-1),d=last?Math.hypot(x-last.x,y-last.y):0;
      if(!last||d>.001)path.push({x,y,i,s:(last?.s||0)+d});
    }
    add(...points[0],0);
    for(let i=1;i<points.length-1;i++){
      const [x,y]=points[i],a=points[i-1],b=points[i+1];
      const da=Math.hypot(a[0]-x,a[1]-y),db=Math.hypot(b[0]-x,b[1]-y);
      const radius=Math.min(da*.43,db*.43,190);
      for(let j=0;j<=24;j++){
        const t=j/24,u=1-t,l=u*u*radius/da,r=t*t*radius/db;
        add(x+(a[0]-x)*l+(b[0]-x)*r,y+(a[1]-y)*l+(b[1]-y)*r,i);
      }
    }
    add(...points.at(-1),points.length-1);
    return path;
  }
  function along(path,d){
    const n=path.findIndex(q=>q.s>=d);
    if(n<=0)return n===0?path[0]:path.at(-1);
    const a=path[n-1],b=path[n],f=(d-a.s)/(b.s-a.s);
    return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
  }
  function scheduleTransit(run,first=false){
    const st=run.course.station;
    const visitor=run.returning&&run.away.shift();
    const available=run.parked.filter(p=>p.bay.tunnel!==st.bays.find(b=>b.id===run.assigned).tunnel);
    const p=visitor||available[Math.floor(Math.random()*available.length)];
    if(!p)return;
    const t=st.tunnels[p.bay.tunnel-1],south=st.spineBottom;
    const points=[[p.x,p.y],[p.x,t.y],[st.CX,t.y],[st.CX,south+60],
      [st.CX+260,south+245],[st.CX+970,south+510]];
    if(visitor)points.reverse();
    else run.parked.splice(run.parked.indexOf(p),1);
    if(first)points[2][1]=south-325;
    const path=transitPath(first?points.slice(2):points);
    const junction=first?0:path.find(q=>q.i===2).s;
    const edge=path.find(q=>q.i===(first?2:visitor?1:4)).s;
    run.ships.push({...p,home:p,path,junction,edge,inbound:!!visitor,x:path[0].x,y:path[0].y,
      travel:0,speed:first||visitor?210:0,heading:visitor?-2.8:first?Math.PI/2:p.heading});
  }
  function advanceTransit(run,dt){
    const st=run.course.station,s=run.ship;
    const lane=Math.abs(s.x-st.CX)<420&&s.y<st.spineBottom+250;
    // Launch a convoy in one direction, spacing arrivals before reversing the lane.
    if(run.time>=run.nextTransit&&!lane){
      if(run.pending>0){
        scheduleTransit(run,run.firstTransit);
        run.firstTransit=false;
        run.pending--;
        run.nextTransit=run.time+2.6+Math.random()*1.7;
      }else if(!run.ships.length&&run.trafficCount){
        run.returning=run.away.length>0;
        run.pending=run.away.length||run.trafficCount;
        run.nextTransit=run.time+5+Math.random()*9;
      }
    }
    for(const craft of [...run.ships])moveTransit(run,craft,dt,lane);
    const blocking=run.ships.find(p=>p.inbound?p.travel<p.junction+260:p.travel>=p.junction&&p.travel<p.edge+115);
    // A ship its patrol has targeted finds the gate shut until it leaves.
    const sealed=!!run.patrol?.hostile&&!run.inside&&!run.departing;
    const hold=sealed||!!blocking&&!run.inside&&!run.departing&&!run.welcomed;
    run.inbound=blocking?.inbound;
    if(hold!==run.hold||sealed!==!!run.sealed){
      run.hold=hold;run.sealed=sealed;
      if(sealed){
        run.cleared=false;
        say(run,'Gate sealed. '+run.callsign+', you are refused docking. Clear the approach.');
      }else if(hold){
        run.cleared=false;
        say(run,run.callsign+', hold position. '+(run.inbound?'Inbound':'Outbound')+' traffic at the south gate. Wait for clearance.');
      }else{
        run.cleared=true;
        say(run,run.callsign+', gate clear. '+(run.departing?'Follow the lights out through the south gate.':'Bay '+run.assigned+' assigned. Enter below 40 m via tunnel '+st.bays.find(b=>b.id===run.assigned).tunnel+'.'));
      }
    }
  }
  function moveTransit(run,p,dt,lane){
    const yieldLane=!p.inbound&&p.travel<p.junction&&lane;
    const length=p.path.at(-1).s,left=length-p.travel;
    const berth=p.inbound?left:p.travel;
    const cruise=125+135*clamp((berth-150)/340,0,1);
    const brake=yieldLane?p.junction-p.travel-25:p.inbound?left:Infinity;
    const target=Math.min(cruise,Math.sqrt(Math.max(0,320*brake)));
    p.speed+=clamp(target-p.speed,-210*dt,135*dt);
    p.travel=Math.min(length,p.travel+p.speed*dt);
    const pos=along(p.path,p.travel),ahead=along(p.path,p.travel+55),behind=along(p.path,p.travel-22);
    p.vx=dt?(pos.x-p.x)/dt:0;p.vy=dt?(pos.y-p.y)/dt:0;
    p.x=pos.x;p.y=pos.y;
    const bearing=Math.atan2(ahead.y-behind.y,ahead.x-behind.x);
    // Back out of the bay, then blend the heading onto the outbound tangent.
    const blend=p.inbound||!p.junction?1:clamp((p.travel-85)/190,0,1);
    const turn=Math.atan2(Math.sin(bearing-p.home.heading),Math.cos(bearing-p.home.heading));
    const aim=p.home.heading+turn*blend*blend*(3-2*blend);
    const delta=Math.atan2(Math.sin(aim-p.heading),Math.cos(aim-p.heading));
    p.heading+=delta*(1-Math.exp(-10*dt));
    if(p.travel>=length-.05){
      if(p.inbound)run.parked.push(p.home);
      else run.away.push(p.home);
      run.ships.splice(run.ships.indexOf(p),1);
    }
  }
  function traffic(run,dt){
    advanceTransit(run,dt);
    if(run.hold)return;
    const {ship,course,assigned}=run,st=course.station,want=st.bays.find(b=>b.id===assigned);
    if(run.departing)return;
    if(!run.cleared&&run.time>1.2){
      run.cleared=true;
      say(run,run.callsign+', bay '+assigned+' is yours. Enter the south gate below '+INNER_CEIL+' m. Follow the green lights to tunnel '+want.tunnel+'.');
    }
    if(!run.cleared)return;
    if(run.inside&&!run.welcomed){run.welcomed=true;say(run,'Welcome to '+course.name+'. Take tunnel '+want.tunnel+' to bay '+assigned+'.');}
    const tunnel=st.tunnels.find(t=>inRect(ship,t)&&Math.abs(ship.x-st.CX)>320);
    if(tunnel&&tunnel.number!==want.tunnel&&run.wrongTunnel!==tunnel.number){
      run.wrongTunnel=tunnel.number;
      say(run,'Negative, that is tunnel '+tunnel.number+', bays '+tunnel.first+' to '+tunnel.last+'. Your bay is '+assigned+'.');
    }
    if(tunnel&&tunnel.number===want.tunnel)run.wrongTunnel=0;
    const bay=bayAt(st,ship);
    if(bay&&bay.id!==assigned){
      run.wrongBayT=(run.wrongBayT||0)+dt;
      if(run.wrongBayT>1.2&&run.wrongBay!==bay.id){run.wrongBay=bay.id;say(run,'You are over bay '+bay.id+(run.parked.some(p=>p.bay===bay)?', and it is occupied':'')+'. Bay '+assigned+' is yours.');}
    }else run.wrongBayT=0;
  }
  // Thruster wash: low over a deck the lift jets throw dust (or a shimmer of hot air) outward.
  function wash(run,dt){
    const {ship,altitude,course}=run,reach=24;
    for(const p of run.wash){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=1-dt*1.6;p.vy*=1-dt*1.6;}
    run.wash=run.wash.filter(p=>p.t<p.life);
    if(altitude>=reach||course.station&&!run.inside)return;
    const strength=1-altitude/reach;
    run.washAcc=(run.washAcc||0)+dt*70*strength;
    while(run.washAcc>=1&&run.wash.length<220){
      run.washAcc--;
      const a=Math.random()*TAU,r=ship.L*(.2+.2*Math.random()),v=(60+120*Math.random())*(.5+strength);
      run.wash.push({x:ship.x+Math.cos(a)*r,y:ship.y+Math.sin(a)*r,vx:Math.cos(a)*v+ship.vx*.5,vy:Math.sin(a)*v+ship.vy*.5,t:0,life:.6+.7*Math.random(),s:3+5*Math.random()});
    }
  }

  // ---------- Drawing ----------
  function silhouette(run){
    const {ship,flight}=run,size=Math.ceil(Math.max(ship.L,flight.width(ship))*1.5);
    const c=run.shadowCanvas||(run.shadowCanvas=canvasOf(size,size));
    if(c.width!==size){c.width=c.height=size;}
    const x=c.getContext('2d');
    x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-over';x.clearRect(0,0,size,size);
    x.translate(size/2-ship.x,size/2-ship.y);flight.paint(x,ship);
    x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-in';x.fillStyle='#000';x.fillRect(0,0,size,size);
    x.globalCompositeOperation='source-over';
    return c;
  }
  // Match parked hulls to the fitting art and keep a berth's neighbours on departure.
  const fleet=[['pathfinder'],['solstice'],['bulk-hauler'],['kiln'],['celeste'],['bastion'],['argosy'],['rivet'],['vanguard','heavy']];
  // Scale fleet lengths together so even the 300-unit hull fits a 190-unit pad. Capital ships and carriers are far
  // longer than any hangar bay, so they dock squeezed, and the tiny craft are drawn a little large to stay readable.
  const hullLengths={pathfinder:104,vanguard:200,'bulk-hauler':300,bastion:300,supercarrier:380,wasp:66,lark:66,mule:70,needle:66,
    solstice:108,rivet:104,wraith:100,celeste:200,charter:206,kiln:206,spectre:200,argosy:310,aurelia:314,smelter:304,
    citadel:346,sovereign:326,foundry:346,mammoth:350,ark:376,gantry:362};
  const landingLength=id=>(hullLengths[id]??104)*.54;
  const deckZoom=1.43;
  const sprites=new Map();
  function parkedCraft(bay,index){
    const {x,y,heading}=bay.pad,[id,engine]=fleet[index],{src:model,ratio}=fleetHullArt(id,engine);
    if(!sprites.has(model))sprites.set(model,Object.assign(new Image(),{src:model}));
    const h=landingLength(id),w=h*ratio;
    return {bay,x,y,heading,image:sprites.get(model),h,w,hull:{x0:x-w/2,y0:y-h/2,x1:x+w/2,y1:y+h/2}};
  }
  function parkedShip(ctx,p,scale=1){
    if(!p.image.naturalWidth)return;
    const h=p.h*scale,w=h*p.image.naturalWidth/p.image.naturalHeight;
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.heading+Math.PI/2);
    ctx.shadowColor='#000c';ctx.shadowBlur=6;ctx.shadowOffsetY=5;
    ctx.drawImage(p.image,-w/2,-h/2,w,h);
    ctx.restore();
  }
  function surfaceGuidance(ctx,run){
    const {course,altitude,ship}=run;
    ctx.save();ctx.textAlign='center';
    for(const o of [...course.structures,...course.props]){
      const {x,y,w,h,hull}=o;
      const danger=altitude<hull,near=Math.hypot(x-ship.x,y-ship.y)<Math.max(w,h)*.6+155;
      const color=danger?'#ff9664':'#81ecdf';
      ctx.lineWidth=near?3:2;ctx.strokeStyle=color;
      const edgeX=w/2+3,edgeY=h/2+3;
      for(const a of [-1,1])for(const b of [-1,1]){
        const u=x+a*edgeX,v=y+b*edgeY;
        ctx.beginPath();ctx.moveTo(u-a*9,v);ctx.lineTo(u,v);ctx.lineTo(u,v-b*9);ctx.stroke();
      }
      if(near||hull>=50){
        const ty=y-edgeY-11;
        box(ctx,x,ty,43,17,'#080f18e6');label(ctx,hull+' m',x,ty+4,color,11);
      }
    }
    if(!run.departing){
      const {x,y,heading}=course.pad;
      ctx.translate(x,y);ctx.rotate((heading??-Math.PI/2)+Math.PI/2);
      ctx.strokeStyle='#7affd9';ctx.lineWidth=4;ctx.shadowColor='#49ffca';ctx.shadowBlur=10;
      for(let i=0;i<3;i++){
        const v=-52-i*14;
        ctx.globalAlpha=.6+.4*Math.sin(run.time*4-i);
        ctx.beginPath();ctx.moveTo(-17,v+10);ctx.lineTo(0,v);ctx.lineTo(17,v+10);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function draw(run){
    const {ctx,ship,raster,course,altitude,flight,cam}=run,st=course.station;
    // The camera descends with the pilot. Only the scenery changes scale.
    const intro=run.intro**2,base=course.scale||1;
    const S=base*(1+(deckZoom-1)*(1-altitude/course.ceiling))*(1-(st?.52:.23)*intro);
    const VW=width/S,VH=height/S;
    cam.scale=S;
    // The camera follows the ship, a little ahead of where it is going.
    const axis=(value,span,field)=>span>=field?(field-span)/2:clamp(value-span/2,0,field-span);
    const ox=st?0:width,oy=st?0:height;
    const goalX=run.gateClear||run.survey?ship.x+ship.vx*.35-VW/2:axis(ship.x+ship.vx*.35+ox,VW,course.w+ox)-ox;
    const goalY=run.gateClear||run.survey?ship.y+ship.vy*.35-VH/2:axis(ship.y+ship.vy*.35+oy,VH,course.h+oy)-oy;
    if(cam.snap||run.intro>0){cam.x=goalX;cam.y=goalY;cam.snap=false;}else{cam.x+=(goalX-cam.x)*.12;cam.y+=(goalY-cam.y)*.12;}
    if(run.sky){
      const sx=(run.sky.width-width)*(VW>=course.w?.5:cam.x/(course.w-VW)),sy=(run.sky.height-height)*(VH>=course.h?.5:cam.y/(course.h-VH));
      ctx.drawImage(run.sky,-clamp(sx,0,run.sky.width-width),-clamp(sy,0,run.sky.height-height));
      if(run.gateClear&&!run.reduced){
        // Near dust keeps scrolling after the distant backdrop reaches its limit.
        const alpha=clamp((ship.y-st.spineBottom-135)/250,0,1);
        ctx.fillStyle='rgba(185,222,255,'+alpha*.6+')';
        for(let i=1;i<=110;i++){
          const x=(i*371.73-cam.x*.32)%width,y=(i*i*31.37-cam.y*.32)%height;
          ctx.fillRect((x+width)%width,(y+height)%height,1.5,1.5);
        }
      }
    }else{
      ctx.fillStyle='#192330';ctx.fillRect(0,0,width,height);
    }
    ctx.save();
    if(run.shake>0)ctx.translate((Math.random()-.5)*run.shake*16,(Math.random()-.5)*run.shake*16);
    ctx.scale(S,S);ctx.translate(-cam.x,-cam.y);
    // Sectors overlap by a hair, or the backdrop shows between them.
    const lap=st?0:1/S;
    // Continue the surrounding terrain while the pilot flies beyond the approach map.
    if(!st&&run.departing){
      for(let j=Math.floor(cam.y/height);j*height<cam.y+VH;j++){
        for(let i=Math.floor(cam.x/width);i*width<cam.x+VW;i++){
          if(!run.survey&&i>=-1&&i<=1&&j>=-1&&j<=2)continue;
          ctx.drawImage(raster.sector(i,j),i*width,j*height,width+lap,height+lap);
        }
      }
    }
    for(const t of raster.tiles)if(t.x<cam.x+VW&&t.x+t.w>cam.x&&t.y<cam.y+VH&&t.y+t.h>cam.y)ctx.drawImage(t.c,t.x,t.y,t.w+lap,t.h+lap);
    const overBay=st&&bayAt(st,ship),target=st?overBay?.pad:course.pad;
    const pad=target&&canTouchDown(run,target);
    const cleared=Boolean(pad&&pad.inside&&pad.aligned&&pad.slow&&(!st||overBay?.id===run.assigned));
    if(st)stationLights(ctx,run);else{
      if(raster.roads)surfaceTraffic(ctx,run);
      if(run.survey)FrontierSurface.markers(ctx,run);
      else surfaceGuidance(ctx,run);
    }
    if(target){
      const {x,y,w,h}=target,light=cleared?'#93ffbf':'#f3c470';
      ctx.shadowColor=light;ctx.shadowBlur=10;
      for(const i of [-1,1])for(const j of [-1,1]){
        const px=x+i*(w/2-9),py=y+j*(h/2-9);
        box(ctx,px-i*8,py,22,3,light);box(ctx,px,py-j*8,3,22,light);
      }
      ctx.shadowBlur=0;
    }
    for(const p of run.parked)parkedShip(ctx,p);
    // Airborne hulls share the pilot's zoom. Blend into deck scale at each berth.
    const fixed=base*deckZoom/S;
    for(const craft of run.ships){
      const lift=clamp(Math.hypot(craft.x-craft.home.x,craft.y-craft.home.y)/160,0,1);
      parkedShip(ctx,craft,1+(fixed-1)*lift);
    }
    // Under the ship: engine glow, wash and the hull's shadow. On the station they fall only on decks and arrays.
    const k=altitude/course.ceiling;
    ctx.save();
    if(st){rectPath(ctx,[...st.decks,...st.arrays]);ctx.clip();}
    const glow=ctx.createRadialGradient(ship.x,ship.y,0,ship.x,ship.y,ship.L*(.5+k*.6));
    const glowA=clamp(1-altitude/30,0,1)*.35;
    glow.addColorStop(0,st?'rgba(140,220,255,'+glowA+')':'rgba(255,180,110,'+glowA+')');glow.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=glow;ctx.fillRect(ship.x-ship.L*1.2,ship.y-ship.L*1.2,ship.L*2.4,ship.L*2.4);
    ctx.fillStyle=st?'#bee1ff':raster.dust;
    for(const p of run.wash){
      ctx.globalAlpha=(1-p.t/p.life)*(st?.16:.32);
      ctx.beginPath();ctx.arc(p.x,p.y,p.s*(1+p.t*2.2),0,TAU);ctx.fill();
    }
    ctx.globalAlpha=1;
    const wr=run.wreck;
    if(wr){
      // A scorch spreads where the wreck came down.
      const burn=ctx.createRadialGradient(wr.x0,wr.y0,0,wr.x0,wr.y0,ship.L*.9);
      burn.addColorStop(0,'rgba(12,8,6,'+Math.min(.55,wr.t*.6)+')');burn.addColorStop(1,'rgba(12,8,6,0)');
      ctx.fillStyle=burn;ctx.fillRect(wr.x0-ship.L,wr.y0-ship.L,ship.L*2,ship.L*2);
    }else{
      // Light falls from the upper left: the higher the ship, the further the shadow slides, the softer and fainter.
      const sil=silhouette(run),size=sil.width,drift=st?[.55,.75]:[.7,.45];
      ctx.globalAlpha=clamp(.8-k*.42,.3,.8);
      ctx.filter='blur('+(altitude*.14).toFixed(1)+'px)';
      ctx.translate(ship.x+altitude*drift[0],ship.y+altitude*drift[1]);const shadowScale=base*deckZoom/S;ctx.scale(shadowScale,shadowScale);
      ctx.drawImage(sil,-size/2,-size/2);
    }
    ctx.restore();
    // Props lower than the ship are drawn under it, taller ones over it.
    const props=course.props||[];
    for(const p of props)if(p.hull<=altitude)standingProp(ctx,run,p);
    const speed=Math.hypot(ship.vx,ship.vy);
    if(speed>8&&!wr){
      ctx.strokeStyle='#8de4e4bc';ctx.lineWidth=2;ctx.setLineDash([4,6]);ctx.beginPath();
      ctx.moveTo(ship.x+ship.vx*.48,ship.y+ship.vy*.48);ctx.lineTo(ship.x+ship.vx*.94,ship.y+ship.vy*.94);ctx.stroke();ctx.setLineDash([]);
    }
    // Cancel the camera zoom about the hull centre, including the first wreck frame.
    ctx.save();
    const px=wr?wr.x0:ship.x,py=wr?wr.y0:ship.y;
    const warp=run.warp||0,launch=run.reduced?0:warp**3;
    ctx.translate(px,py);
    if(launch){
      ctx.rotate(ship.a);
      ctx.translate(launch*1500/S,0);
      ctx.scale(1+launch*2,1-launch*.8);
      ctx.rotate(-ship.a);
    }
    ctx.scale(fixed,fixed);ctx.translate(-px,-py);
    if(wr){
      flight.drawWreck(ctx,wr);
    }else{
      if(!st&&!run.reduced&&altitude>0){
        const motion=clamp(speed/100+Math.abs(run.verticalSpeed)/36,0,1)*clamp(altitude/12,0,1);
        const t=run.time,air=course.lunar?0:.65+.35*Math.sin(t*1.7);
        const sway=motion*(Math.sin(t*4.9)+air*Math.sin(t*9.3));
        ctx.translate(ship.x+1.6*sway,ship.y+motion*3*Math.sin(t*6.2));
        ctx.rotate(.023*sway);ctx.translate(-ship.x,-ship.y);
      }
      flight.paint(ctx,ship);
    }
    ctx.restore();
    for(const p of props)if(p.hull>altitude)standingProp(ctx,run,p);
    if(run.patrol)FrontierPatrols.draw(ctx,run.patrol,run,fixed);
    ctx.restore();
    if(run.jumpAt!=null&&!run.reduced){
      const power=run.jumpProgress||0;
      ctx.save();
      ctx.translate((ship.x-cam.x)*S,(ship.y-cam.y)*S);
      ctx.globalCompositeOperation='lighter';
      ctx.rotate(ship.a);
      const rng=seeded(912);
      for(let i=0;i<100;i++){
        const x=(((rng()*2300-run.time*450-warp*1250)%2300+2300)%2300)-1150;
        const y=(rng()-.5)*1580;
        ctx.fillStyle='rgba(126,213,255,'+(power**3*(.12+rng()*.52))+')';
        ctx.fillRect(x,y,2+power**4*18+warp*280,1.3);
      }
      const radius=ship.L*base*deckZoom*.66+16;
      ctx.strokeStyle='rgba(114,231,255,'+power*(1-warp)+')';
      ctx.shadowColor='#69dfff';ctx.shadowBlur=14;ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(0,0,radius*(1.7-.7*power)+warp*420,0,TAU);ctx.stroke();
      ctx.restore();
    }
    if(run.jumpBurst!=null){
      ctx.fillStyle='rgba(5,11,22,'+warp**3+')';ctx.fillRect(0,0,width,height);
      return;
    }
    if(run.intro>0){
      run.readouts[2].textContent=st?'Acquiring docking gate':run.survey?'Acquiring terrain':'Acquiring landing pad';
      run.readouts[0].textContent=Math.round(altitude)+' m';run.readouts[1].textContent='0 m/s';
      return;
    }
    altitudeTape(ctx,run);
    if(run.survey)FrontierSurface.hud(ctx,run,width,height);
    if(st)commsPanel(ctx,run);
    if(run.patrol)FrontierPatrols.hud(ctx,run.patrol,run);
    else if(!run.departing){
      const dx=course.pad.x-ship.x,dy=course.pad.y-ship.y,d=Math.hypot(dx,dy);
      if(d>290){
        ctx.save();ctx.translate((ship.x-cam.x)*S,(ship.y-cam.y)*S);
        const a=Math.atan2(dy,dx);
        ctx.rotate(a);ctx.translate(135,0);
        ctx.fillStyle='#86ffdb';ctx.beginPath();ctx.moveTo(12,0);ctx.lineTo(-7,-8);ctx.lineTo(-3,0);ctx.lineTo(-7,8);ctx.fill();
        ctx.rotate(-a);ctx.textAlign='center';box(ctx,0,23,106,21,'#091625ee');
        label(ctx,'PAD  '+Math.round(d)+' m',0,27,'#86ffdb',12);ctx.restore();
      }
    }
    if(run.departing&&!run.lifted&&run.chargingAt!=null){
      ctx.save();ctx.translate((ship.x-cam.x)*S,(ship.y-cam.y)*S);
      ctx.lineWidth=5;
      for(let i=0;i<48;i++){
        const a=i*Math.PI/24-Math.PI/2;
        ctx.strokeStyle=i<48*run.charge?'#70ffdc':'#62829580';
        ctx.beginPath();ctx.arc(0,0,124,a,a+.095);ctx.stroke();
      }
      ctx.textAlign='center';box(ctx,0,150,194,28,'#081622ed');
      label(ctx,'ENGINE START  '+(3-3*run.charge).toFixed(1)+' s',0,155,'#9bffe5',14);
      ctx.restore();
    }
    const vs=run.verticalSpeed;
    let status;
    if(run.gateClear){
      const progress=run.jumpProgress||0;
      status=run.jumpAt==null?(st?'Gate clear · Press J to jump':run.survey?'Press J to return to orbit':'Settlement clear · Press J to jump'):'Jump charging · '+Math.round(progress*100)+'%';
      ctx.save();
      ctx.translate(width/2,height*.24);
      ctx.textAlign='center';
      box(ctx,0,0,364,46,'#081622ed');
      label(ctx,status,0,3,'#9bffe5',16);
      box(ctx,0,18,300,3,'#364656');
      box(ctx,150*(progress-1),18,300*progress,3,'#70ffdc');
      ctx.restore();
    }
    else if(run.survey)status=FrontierSurface.guidance(run,speed);
    else if(run.sealed)status='GATE SEALED · patrol has you targeted';
    else if(run.hold)status='HOLD · '+(run.inbound?'Inbound':'Outbound')+' gate traffic';
    else if(run.departing)status=!run.lifted?(run.chargingAt==null?'Space · start engines':'Powering up'):!st?'Climb to 55 m or fly clear · '+Math.max(0,Math.ceil(clearanceRemaining(ship,course.pad)))+' m':
      overBay?'Reverse out of bay '+run.assigned:!run.inside?'Fly clear of the gate':
      Math.abs(ship.x-st.CX)>st.entry.x1-st.CX?'Follow lights to center':'Fly south through gate';
    else if(!st)status=cleared?'Ready to set down':!pad.inside?'Center over the pad':!pad.aligned?'Point bow toward pad chevron':'Brake lateral drift';
    else status=!run.cleared?'Contacting traffic control':
      !run.inside?(altitude>INNER_CEIL?'Bay '+run.assigned+' · descend below '+INNER_CEIL+' m to enter':'Bay '+run.assigned+' · enter the docking mouth'):
      !overBay||overBay.id!==run.assigned?'Find bay '+run.assigned:cleared?'Ready to set down':
      !pad.inside?'Center over the pad':!pad.aligned?'Point bow toward the bay wall':'Brake lateral drift';
    const readings=[Math.ceil(altitude)+' m'+(vs>.5?' ▲':vs<-.5?' ▼':''),Math.round(speed)+' m/s',status];
    for(let i=0;i<readings.length;i++)if(run.readouts[i].textContent!==readings[i])run.readouts[i].textContent=readings[i];
  }
  // Moving lights: approach buoys leading to the mouth, the mast beacon, and a status lamp by every bay door.
  function stationLights(ctx,run){
    const st=run.course.station,t=run.time;
    ctx.save();
    const bay=st.bays.find(b=>b.id===run.assigned),tunnel=st.tunnels[bay.tunnel-1];
    const gate=run.hold||run.altitude>INNER_CEIL?'#ff785f':'#74ffcf';
    ctx.fillStyle=gate;ctx.shadowColor=gate;ctx.shadowBlur=10;
    for(const edge of [st.entry.x0,st.entry.x1])ctx.fillRect(edge-3,st.spineBottom-267,6,267);
    ctx.fillStyle=gate+'20';ctx.fillRect(st.entry.x0,st.spineBottom-20,st.entry.x1-st.entry.x0,20);
    const path=[[st.CX,st.spineBottom-22],[st.CX,tunnel.y],[bay.pad.x,tunnel.y],[bay.pad.x,bay.door.y0]];
    if(run.hold){
      box(ctx,st.CX,st.spineBottom-8,st.entry.x1-st.entry.x0,6,'#ff5533');
      ctx.textAlign='center';label(ctx,'HOLD',st.CX,st.spineBottom+48,'#ffad87',24);
    }
    ctx.strokeStyle=run.hold?'#ff785f':'#73ffd5';ctx.shadowColor=gate;ctx.lineWidth=4;
    if(run.departing)path.reverse();
    ctx.setLineDash([12,25]);ctx.lineDashOffset=-t*36;ctx.beginPath();
    for(const [x,y] of path)ctx.lineTo(x,y);
    ctx.stroke();ctx.setLineDash([]);
    ctx.strokeRect(bay.room.x0+4,bay.room.y0+4,BAY_W-8,BAY_D-8);
    ctx.shadowBlur=0;
    for(let i=0;i<4;i++){
      const y=st.spineBottom+110+i*85,on=Math.max(0,Math.sin(t*5+(run.departing?-i:i)*.9));
      for(const s of [-1,1]){ctx.globalAlpha=.25+.75*on;ctx.fillStyle=gate;ctx.shadowColor=gate;ctx.shadowBlur=14*on;ctx.beginPath();ctx.arc(st.CX+s*((st.entry.x1-st.CX)+8),y,5,0,TAU);ctx.fill();}
    }
    const beacon=Math.pow(.5+.5*Math.cos(t*3.4),10);
    ctx.globalAlpha=.2+.8*beacon;ctx.fillStyle='#ff5533';ctx.shadowColor='#ff5533';ctx.shadowBlur=24*beacon;ctx.beginPath();ctx.arc(st.CX,st.spineTop-40,7,0,TAU);ctx.fill();
    for(const b of st.bays){
      const taken=run.parked.some(p=>p.bay===b),y=b.north?b.room.y1-20:b.room.y0+20,col=taken?'#ff5a4a':'#ffc65a';
      ctx.globalAlpha=taken?.9:.5+.3*Math.sin(t*2+b.id);ctx.fillStyle=col;ctx.shadowColor=col;ctx.shadowBlur=10;
      for(const x of [b.door.x0-14,b.door.x1+14]){ctx.beginPath();ctx.arc(x,y,5,0,TAU);ctx.fill();}
    }
    ctx.restore();
  }
  function commsPanel(ctx,run){
    const c=run.comms;
    if(!c)return;
    const age=run.time-c.t,fade=clamp((10-age)/1.2,0,1);
    if(fade<=0)return;
    const w=640,h=76,x=(width-w)/2,y=(run.ship.y-run.cam.y)*run.cam.scale>height-144?50:height-h-14,shown=c.text.slice(0,Math.floor(age*70));
    ctx.save();ctx.globalAlpha=fade;
    ctx.fillStyle='#08111aeb';ctx.fillRect(x,y,w,h);ctx.strokeStyle='#6fb8ff88';ctx.lineWidth=1.5;ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    if(run.portrait?.naturalWidth){const pw=run.portrait.naturalWidth/3,ph=run.portrait.naturalHeight/3;const i=run.course.representative?.portrait??0;ctx.drawImage(run.portrait,i%3*pw,Math.floor(i/3)*ph,pw,ph,x+9,y+9,58,58);}
    else{ctx.fillStyle='#172a38';ctx.fillRect(x+9,y+9,58,58);}
    ctx.font='700 11px monospace';ctx.fillStyle='#9fd3ff';ctx.fillText((run.course.representative?.name??'Iona Voss').toUpperCase()+' · '+run.course.name.toUpperCase(),x+80,y+21,w-90);
    ctx.font='600 13px system-ui,sans-serif';ctx.fillStyle='#e6eef4';
    let line='',ly=y+41;
    for(const word of shown.split(' ')){const next=line?line+' '+word:word;if(ctx.measureText(next).width>w-96){ctx.fillText(line,x+80,ly);ly+=17;line=word;}else line=next;}
    ctx.fillText(line,x+80,ly);
    ctx.restore();
  }
  function deckMap(ctx,run){
    const st=run.course.station;
    const target=st.bays.find(b=>b.id===run.assigned);
    const tunnel=st.tunnels[target.tunnel-1];
    ctx.save();ctx.translate(14,58);
    box(ctx,96,137,192,274,'#06101aeb','#587180');
    ctx.save();
    ctx.strokeStyle='#7695b224';ctx.lineWidth=1;
    for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(96,79,41+18*i,16+i*10,-.18,0,TAU);ctx.stroke();}
    FrontierOddities.station(ctx,96,77,30,st.subtype,run.time);
    ctx.restore();
    box(ctx,96,132,170,1,'#4e6977');
    ctx.translate(0,98);
    ctx.fillStyle=st.accent;ctx.font='bold 13px monospace';
    ctx.fillText(st.title,12,22);
    ctx.fillStyle='#e2f6ff';ctx.fillText('BAY '+target.id,131,22);
    const scale=Math.min(172/(st.W-400),133/st.H);
    ctx.translate(96,30);ctx.scale(scale,scale);ctx.translate(-st.CX,0);
    rectPath(ctx,[...st.solids,...st.arrays]);ctx.fillStyle='#293946';ctx.fill();
    rectPath(ctx,st.decks);ctx.fillStyle='#8096a6';ctx.fill();
    ctx.strokeStyle='#6bfad1';ctx.lineWidth=2/scale;ctx.beginPath();
    ctx.moveTo(st.CX,st.spineBottom);ctx.lineTo(st.CX,tunnel.y);ctx.lineTo(target.pad.x,tunnel.y);ctx.lineTo(target.pad.x,target.pad.y);ctx.stroke();
    box(ctx,run.departing?st.CX:target.pad.x,run.departing?st.spineBottom:target.pad.y,8/scale,8/scale,'#83ffca');
    for(const craft of run.ships)box(ctx,craft.x,craft.y,6/scale,6/scale,'#ff9068');
    ctx.translate(run.ship.x,run.ship.y);ctx.rotate(run.ship.a);ctx.scale(1/scale,1/scale);
    ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-5,-4);ctx.lineTo(-3,0);ctx.lineTo(-5,4);ctx.closePath();
    ctx.fillStyle='#ffcf70';ctx.fill();ctx.strokeStyle='#070e14';ctx.lineWidth=1;ctx.stroke();ctx.restore();
  }

  // Side elevation. The hollow tick is where the vertical thrusters will arrest drift on release.
  function altitudeTape(ctx,run){
    const {course,altitude,verticalSpeed:vs}=run,st=course.station;
    if(st)deckMap(ctx,run);
    const top=75,bottom=367,yAt=m=>bottom-m/course.ceiling*(bottom-top);
    const stopped=clamp(altitude+vs*Math.abs(vs)/48,0,course.ceiling);
    const high=st&&altitude>INNER_CEIL;
    const ink=high?'#ff9679':'#8af5d5';
    ctx.save();
    ctx.translate(st?width-156:(!run.survey&&run.ship.x<width/2?width-156:14),st?108:115);
    box(ctx,71,219,142,438,'#07131ef2','#456171');
    const text=(value,x,y,size,color='#b5ccd7',align='left')=>{
      ctx.font='bold '+size+'px monospace';ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(value,x,y);
    };
    text('ALTITUDE',12,21,12);
    text(altitude.toFixed(1)+' m',12,51,24,ink);
    box(ctx,71,62,118,1,'#426073');
    if(!st){
      if(run.departing){
        box(ctx,87,yAt(55),82,2,'#83ffca');
        text('EXIT',42,yAt(55)+4,11,'#83ffca','right');
      }
      if(run.survey){
        const line=yAt(FrontierSurface.ceiling);
        box(ctx,87,line,82,2,'#ffda91');
        text('SCAN',42,line+4,11,'#ffda91','right');
      }
      for(const obstacle of [...course.structures,...course.props]){
        if(obstacle.hull>course.ceiling)continue;
        const near=Math.hypot(run.ship.x-obstacle.x,run.ship.y-obstacle.y)<Math.max(obstacle.w,obstacle.h)*.6+run.ship.L;
        if(near)box(ctx,87,yAt(obstacle.hull),82,2,'#ffb35e');
      }
    }else{
      ctx.fillStyle='#d54f3736';ctx.fillRect(46,top,82,yAt(INNER_CEIL)-top);
      ctx.fillStyle='#39dca621';ctx.fillRect(46,yAt(INNER_CEIL),82,yAt(PARKED_HEIGHT)-yAt(INNER_CEIL));
      for(const [m,title,col] of [[INNER_CEIL,'GATE','#ff9071'],[PARKED_HEIGHT,'SHIPS','#eac080']]){
        box(ctx,87,yAt(m),82,2,col);
        text(title,125,yAt(m)-5,10,col,'right');
      }
    }
    for(let m=0;m<=course.ceiling;m+=5){
      const y=yAt(m);
      box(ctx,39,y,m%10?5:10,1,'#69838f');
      if(!(m%10))text(m,28,y+4,11,'#adc6ce','right');
    }
    box(ctx,87,bottom+1,82,3,'#9bbaa9');
    const y=yAt(altitude);
    if(Math.abs(vs)>.5){
      const stop=yAt(stopped);
      ctx.strokeStyle=ink;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(75,y);ctx.lineTo(75,stop);ctx.stroke();
      ctx.strokeRect(63,stop-2,24,4);
    }
    ctx.save();ctx.translate(74,y);
    ctx.fillStyle=ink;ctx.shadowColor=ink;ctx.shadowBlur=7;
    ctx.beginPath();ctx.moveTo(-20,4);ctx.lineTo(-14,-4);ctx.lineTo(-8,-4);ctx.lineTo(-5,0);
    ctx.lineTo(6,0);ctx.lineTo(10,-6);ctx.lineTo(15,-6);ctx.lineTo(23,4);ctx.closePath();ctx.fill();ctx.restore();
    text((vs>.05?'+':'')+vs.toFixed(1)+' m/s',71,395,15,ink,'center');
    text(high?'↓  BELOW 40 m':run.inside?'INSIDE GATE':st?'GATE CLEAR':'ABOVE GROUND',71,420,12,ink,'center');
    ctx.restore();
  }

  function open(kind,state,{land=null,departing=false,incident=null}={}){
    const course=typeof kind==='string'?courses[kind]:kind,dialog=document.getElementById('landing-dialog');
    if(!course||dialog.open)return;
    FlightAudio.unlock();
    const st=course.station,flight=ShipCombat.landingFlight,bindings=flight.controls();
    flight.wake?.();
    const keys=new Set(),vertical=new Set(),scope=new AbortController(),{signal}=scope;
    const key=(name)=>bindings[name].toUpperCase();
    dialog.querySelector('h2').textContent=course.name;
    dialog.querySelector('.landing-mode').textContent=course.survey?(land?'Surface survey':'Surface practice'):departing?(land?'Manual departure':'Departure practice'):land?'Manual approach':'Landing practice';
    dialog.querySelector('.landing-keys').textContent=key('thrust')+'/'+key('reverse')+' thrust · '+key('left')+'/'+key('right')+' turn · '+key('strafeLeft')+'/'+key('strafeRight')+' strafe · Space rise · Shift descend · '+key('brake')+' brake'+
      (course.survey?' · Scan below 28 m at ≤32 m/s · J at 55 m saves data':' · Mouse fire');
    const canvas=dialog.querySelector('canvas'),result=dialog.querySelector('.landing-result');
    const verdict=result.querySelector('strong'),finish=result.querySelector('[data-landing-finish]');
    const saved=departing?(course.homebase?state.home?.berth:state.portDock===course.site?state.portBerth:null):null;
    // Reuse the same deck tiles across retries.
    if(course.metro&&!city.src)city.src='metro-district.webp?v=1';
    if(!st&&!terrain.src)terrain.src='settlement-terrain.webp?v=1';
    if(st?.subtype==='reaver_bastion'&&!armor.src)armor.src='bastion-armor.webp?v=1';
    if(!st&&!architecture.src)architecture.src='settlement-buildings.webp?v=1';
    const renderDeck=()=>st?paintStation(course):paintField(course);
    const raster=renderDeck(),ctx=canvas.getContext('2d');
    const ground=st||course.metro?null:groundPicture(groundOf(course));
    let repaint=0;
    for(const sheet of st?(st.subtype==='reaver_bastion'?[atlas,armor]:[atlas]):course.metro?[atlas,city]:[atlas,architecture,terrain,...ground?[ground]:[]]){
      if(!sheet.complete)sheet.addEventListener('load',()=>{
        // Pictures that arrive together are painted in one go.
        clearTimeout(repaint);
        repaint=setTimeout(()=>{if(!signal.aborted)Object.assign(raster,renderDeck());},120);
      },{once:true,signal});
    }
    const sky=st?paintSky(state,course):null;
    const portrait=st?Object.assign(new Image(),{src:'port-representatives.webp?v=3'}):null;
    const callsign=state.shipName||globalThis.Frontier?.logistics?.hulls?.[state.hull??0]?.name||'Pilot';
    const readouts=dialog.querySelectorAll('.landing-readouts output');
    let run,raf=0,previous=0,completing=false;
    // What the patrol knows carries across retries: a warning, a targeting, and the hull its fire took.
    const record={hostile:Boolean(globalThis.FrontierPorts?.wanted?.(state,{system:course.system?.id,ownerFaction:course.owner})),damage:0,sent:0,report:incident};
    const clear=()=>{keys.clear();vertical.clear();};
    function start(){
      cancelAnimationFrame(raf);
      clear();
      const ship=flight.craft(state);
      ship.L=landingLength(Frontier.logistics.hulls[state.hull??0]?.id);
      [ship.x,ship.y]=course.start;
      // Traffic picks a free bay; a few others already have ships in them.
      let assigned=null;const parked=[];
      if(st){
        const bay=departing?(st.bays.find(b=>b.id===saved?.bay)??st.bays[0]):st.bays[Math.floor(Math.random()*st.bays.length)];
        assigned=bay.id;
        const order=st.bays.filter(b=>b!==bay).sort((a,b)=>hash(a.id,assigned)-hash(b.id,assigned));
        order.slice(0,fleet.length).forEach((b,i)=>parked.push(parkedCraft(b,(i+assigned)%fleet.length)));
      }
      run={ship,flight,bindings,keys,vertical,course,raster,sky,ctx,readouts,altitude:course.altitude,portrait,callsign,
        time:0,verticalSpeed:0,wash:[],cam:{x:0,y:0,snap:true},outcome:'',assigned,parked};
      run.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      run.intro=departing||run.reduced?0:1;
      run.departing=departing;
      if(course.survey){
        FrontierSurface.begin(run);
        run.departing=run.lifted=true;
      }
      run.hold=false;
      const roll=Math.random();
      run.ships=[];run.away=[];
      run.trafficCount=!st||roll<.28?0:roll<.65?1:roll<.9?2:3;
      run.pending=run.trafficCount;
      run.firstTransit=!departing&&Math.random()<.65;
      run.nextTransit=run.firstTransit?0:1+Math.random()*5;
      if(departing){
        const pad=st?st.bays.find(b=>b.id===assigned).pad:course.pad;
        Object.assign(ship,{x:pad.x,y:pad.y,a:pad.heading,vx:0,vy:0});
        if(saved&&saved.bay===assigned){
          Object.assign(ship,{x:saved.x,y:saved.y,a:saved.a});
          const check=canTouchDown(run,pad);
          if(!check.inside||!check.aligned)Object.assign(ship,{x:pad.x,y:pad.y,a:pad.heading});
        }
        run.altitude=0;
        run.inside=!!st;
        if(st)say(run,callsign+', cleared for departure. Lift off, reverse into the tunnel and follow the lights to the south gate.');
      }
      run.patrol=course.survey?null:globalThis.FrontierPatrols?.start(run,{record,callsign,state})||null;
      previous=0;
      result.hidden=true;
      canvas.focus();
      raf=requestAnimationFrame(frame);
    }
    function frame(now){
      const dt=previous?Math.min(.032,(now-previous)/1000):0;
      previous=now;
      if(run.intro>0){
        run.entered??=now;
        run.intro=clamp(1-(now-run.entered)/920,0,1);
        engine(run);
        draw(run);raf=requestAnimationFrame(frame);return;
      }
      if(!run.outcome){
        // Hold position until the pilot takes control; this also keeps backgrounded tabs from advancing.
        // Traffic still calls in while the ship holds.
        const engaged=run.engaged||keys.size||vertical.size;
        if(engaged){run.engaged=true;run.outcome=update(run,dt);}
        else{run.time+=dt;if(st)traffic(run,dt);}
        if(run.patrol&&!run.outcome&&run.jumpBurst==null)run.outcome=FrontierPatrols.step(run.patrol,run,dt);
        // Hitting something, or slamming down, blows the ship apart.
        if(run.outcome&&CRASH.test(run.outcome)&&flight.wreck){
          run.wreck=Object.assign(flight.wreck(run.ship,1),{x0:run.ship.x,y0:run.ship.y});
          run.shake=1;flight.cue?.('crunch');flight.boom?.(1.1);clear();
        }
        // The skids taking the ship's weight.

      }else run.time+=dt;
      engine(run);
      if(run.wreck&&!run.wreck.done&&!flight.stepWreck(run.wreck,dt))run.wreck.done=true;
      run.shake=Math.max(0,(run.shake||0)-dt*1.4);
      draw(run);
      const burning=run.wreck&&!run.wreck.done;
      if(!run.outcome||burning)raf=requestAnimationFrame(frame);
      // The verdict waits a moment so the blast can be seen.
      if(!run.outcome||run.shown||(run.wreck&&run.wreck.t<1.1))return;
      run.shown=true;
      clear();
      const landed=run.outcome==='landed';
      if(landed)FlightAudio.play('landing-lock');
      verdict.textContent=run.survey?'Orbit reached · '+run.survey.samples.length+' sites recorded · '+run.survey.value+' Mr'+(land?'':' (practice)'):
        run.outcome==='departed'?'Clear of '+course.name:landed?(st?'Clean touchdown in bay '+run.assigned:'Clean touchdown'):run.outcome;
      const success=landed||run.outcome==='departed';
      finish.textContent=success?(land&&landed?'Services':'Done'):'Retry approach';
      if(!success&&departing)finish.textContent='Retry departure';
      finish.hidden=false;
      result.hidden=false;
      if(run.departing&&success&&land){
        finish.hidden=true;
        complete();
        return;
      }
      finish.focus();
    }
    // The drive: silent on the pad until the pilot powers it up, humming on approach, spooling down once it is over.
    function engine(run){
      const lift=Number(has(run.vertical,'Space','ArrowUp'))-Number(has(run.vertical,'ShiftLeft','ShiftRight','ArrowDown'));
      const power=run.outcome?0:run.departing&&!run.lifted?(run.chargingAt==null?0:.25+.75*run.charge):1;
      const wind=run.course.station||run.course.lunar?0:Math.min(1,Math.hypot(run.ship.vx,run.ship.vy)/210);
      flight.sound?.(run.ship,{power,wind,traffic:run.patrol?[...run.ships,...FrontierPatrols.crafts(run.patrol)]:run.ships,inside:run.inside,lift:run.departing&&!run.lifted?0:lift});
    }
    const bind=event=>{
      flight.wake?.();
      const key=event.key.toLowerCase(),down=event.type==='keydown';
      if(run.gateClear&&!run.outcome&&key==='j'&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
        event.preventDefault();
        if(down&&!event.repeat&&run.jumpAt==null){
          run.jumpAt=performance.now();
          FlightAudio.play('jump-charge',2);
        }
        return;
      }
      const alt=['Space','ShiftLeft','ShiftRight','ArrowUp','ArrowDown'].includes(event.code);
      if(run.outcome||(!alt&&!Object.values(bindings).includes(key))||(down&&(event.ctrlKey||event.metaKey||event.altKey)))return;
      event.preventDefault();
      const held=alt?vertical:keys,value=alt?event.code:key;
      if(down)held.add(value);else held.delete(value);
    };
    // Left mouse fires the fitted guns at the cursor, as in a fight.
    const aim=event=>{if(run?.patrol)FrontierPatrols.pointer(run.patrol,event,canvas);};
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])canvas.addEventListener(type,aim,{signal});
    canvas.addEventListener('contextmenu',event=>event.preventDefault(),{signal});
    dialog.addEventListener('keydown',bind,{signal});
    dialog.addEventListener('keyup',bind,{signal});
    window.addEventListener('blur',clear,{signal});
    dialog.addEventListener('cancel',event=>{if(completing)event.preventDefault();},{signal});
    const close=dialog.querySelector('[data-landing-close]');
    close.addEventListener('click',()=>{if(!completing)dialog.close();},{signal});
    async function complete(){
      if(completing||!run.outcome)return;
      if(run.outcome!==(run.departing?'departed':'landed')){start();return;}
      if(!land){dialog.close();return;}
      completing=true;
      finish.disabled=close.disabled=true;
      try{
        if(await land(run.survey?{samples:run.survey.samples}:{bay:run.assigned,x:run.ship.x,y:run.ship.y,a:run.ship.a})){dialog.close();return;}
        verdict.textContent='Port unavailable. Please retry.';
      }catch(error){verdict.textContent=error.message||'Port unavailable. Please retry.';}
      finally{completing=false;finish.disabled=close.disabled=false;}
      finish.textContent='Retry';
      finish.hidden=false;
      finish.focus();
    }
    finish.addEventListener('click',complete,{signal});
    dialog.addEventListener('close',()=>{
      cancelAnimationFrame(raf);scope.abort();clear();flight.quiet?.();worn.clear();
      if(record.report&&record.damage>record.sent){const damage=record.damage-record.sent;record.sent=record.damage;record.report({damage});}
    },{signal,once:true});
    dialog.showModal();
    start();
  }
  return {courseAt,homeCourse,open,courses,groundOf,worlds:Object.keys(WORLD_GROUNDS)};
})();
