'use strict';
// Cutaways use the fitted hull and equipment. Coordinates are percentages of hull
// length, measured from the centreline and bow. The first field indexes hull.rooms.
const DeckPlans=(()=>{
  const layouts={
    pathfinder:[
      ['Main', [0,0,26,13,15],[2,-7.7,46,12,16],['Hold',7.7,46,12,16],[1,0,66.5,13,15]]
    ],
    'bulk-hauler':[
      ['Freight', [0,0,15,12,13],[4,0,30,11,11],[5,0,55,23,29],[2,-11,80,10],[3,11,80,10],[1,0,81,10,12]]
    ],
    vanguard:[
      ['Main', [0,0,30,12,13],[2,0,45,11,11],[3,-11,56,9,11],[4,11,56,9,11],['Hold',0,59,9,10],[1,0,74,10,12]]
    ],
    bastion:[
      ['Main', [0,0,34,13,11],[6,-7.4,47,10,10],[4,7.4,47,10,10],[1,0,62,12,14],[3,-10,79,9],[5,10,79,9],[2,0,79,9]]
    ],
    supercarrier:[
      ['Flight', [0,0,14,14,11],[1,0,26,11,9],[2,-6.7,41,11,14],[3,6.7,41,11,14],[4,-6.7,60,11,14],[5,6.7,60,11,14],[14,0,76,15,10]],
      ['Support', [12,0,15,14,12],[8,-6.7,32,11,13],[10,6.7,32,11,13],[9,-6.7,48,11,12],[11,6.7,48,11,12],[13,-6.7,63,11,12],[7,6.7,63,11,12],[6,0,77,13,11]]
    ],
    wasp:[['Cockpit',[0,0,41,16,19]]],
    citadel:[
      ['Command',[0,0,34,14,12],[7,0,49,12,11],[6,-6.3,62.5,10,10],[8,6.3,62.5,10,10],[1,0,79,12,13]],
      ['Service',[3,0,33,13,12],[4,-5.7,49,11,12],[5,-6.3,64,10,11],[2,6.3,64,10,11],[9,0,79,13,13]]
    ],
    lark:[['Cockpit',[0,0,39,16.5,21]]],
    solstice:[['Main',[0,0,27,11,14],[2,0,39,12,13],['Hold',-6.7,59,10],[1,6.7,59,10]]],
    celeste:[['Main',[0,0,20,12,14],[2,0,37,12,13],[3,-8.5,54,10,11],[4,8.5,54,10,11],['Hold',-6.5,66.8,9.5],[1,6.5,66.8,9.5]]],
    charter:[['Main',[0,0,27,10,15],[2,0,44,11,12],[3,-7,57,11,10],[4,7,57,11,10],['Hold',-7,70,10,11],[1,7,70,10,11]]],
    argosy:[
      ['Freight',[0,0,19,12,13],[4,-5.3,35.9,9],[5,5.3,35.9,9],['Hold',0,51,19,19],[2,-6,68,10],[3,6,68,10],[1,0,82,12,12]]
    ],
    aurelia:[
      ['Passenger',[0,0,18,10,12],[3,0,34,12,13],[4,0,51,14,14],[5,0,68,12,13]],
      ['Service',[2,0,34,11,13],[6,0,46,12,13],[7,0,60,13],[1,0,72,11,12]]
    ],
    sovereign:[
      ['Diplomatic',[0,0,33,13,11],[1,0,47,13,12],[6,-5.9,59.8,9.2],[9,5.9,59.8,9.2],[5,0,72,10]],
      ['Operations',[7,0,32,12,11],[8,-6.2,46,10],[10,6.2,46,10],[4,-6.2,59,10],[3,6.2,59,10],[2,0,72,10]]
    ],
    ark:[
      ['Flight',[0,-12.7,17,9.5,12],[1,12.7,17,9.5,12],[2,0,34,10],[3,0,46,10],[4,0,58,10],[5,0,70,10],[12,-12.7,42,9.5,11],[13,12.7,42,9.5,11]],
      ['Habitat',[8,-12.7,19,9.5,12],[9,12.7,19,9.5,12],[15,0,35,13,13],[10,-7.2,51,11.5,12],[11,7.2,51,11.5,12],[14,-7.2,66,11.5,12],[7,7.2,66,11.5,12],[6,0,80,12,10]]
    ],
    mule:[['Cab',[0,-3,36,13,15]]],
    rivet:[['Salvage',[0,3,21,13,13],[2,3,38,13,13],['Hold',-11,60,16,17],[1,3,61,9,14]]],
    kiln:[['Processing',[0,0,20,13,12],[2,0,35,12],[4,-13,52,10,13],[3,0,52,11,14],[1,0,72,13,15]]],
    smelter:[
      ['Processing',[0,0,19,11,11],[2,0,33,10,11],[5,-14,50,12,15],[3,0,48,11,12],[4,13.3,50,10,15],[6,0,63,10],[1,0,78,11,13]]
    ],
    foundry:[
      ['Refinery',[0,-15,17,8.5,10],[5,15,17,8.5,10],[1,0,46,15,17],[6,-10,64,10,11],[3,9,64,10,11],[2,0,79,13,11]],
      ['Support',[4,-7,42,11,12],[9,7,42,11,12],[7,-7,58,11,13],[8,7,58,11,13]]
    ],
    mammoth:[
      ['Freight',[0,0,12,12,11],[3,0,26,11,11],[4,0,51,23,31],[8,-7,76,11,12],[1,7,76,11,12]],
      ['Support',[2,-6.4,36,10,12],[6,6.4,36,10,12],[5,-6.4,53,10,12],[7,6.4,53,10,12]]
    ],
    gantry:[
      ['Drydock',[0,-10,14,11,12],[1,-10,31,11,12],[2,9.1,30,13,10],[3,9.1,43,13,10],[4,9.1,56,13,10],[5,9.1,69,13,10],[6,-10,52,11,15],[14,-10,72,12,14]],
      ['Service',[10,-10,20,11,13],[11,8,23,12,11],[12,-10,39,11,12],[13,8,39,12,12],[8,-10,56,11,12],[9,8,56,12,12],[7,0,74,13,13]]
    ],
    needle:[['Pod',[0,0,39,11,15]]],
    wraith:[['Main',[0,0,32,11,15],['Crew Quarters',0,46,11,11],[1,0,59,12,15],['Hold',0,73,13,10]]],
    spectre:[['Main',[0,0,30,10,13],[1,0,46,11,12],[3,-6.2,61,10,12],[2,6.2,61,10,12]]]
  };
  // Each room is a complete overhead sprite. The same cutaway is used in the bay and the fleet viewer.
  const art=[
    [/Hangar Bay|Launch Pad|Landing Pad/,12],[/Cargo Control|Manifest|Telemetry|Flight Control|Tactical|Loadmaster|Sensor|EW Ops|Crane Control/,9],
    [/Cockpit|Cab$|Stealth Pod|^Bridge$|Armored Bridge|Tug Bridge/,0],[/Bridge/,4],
    [/Medbay|Hospital|Triage/,6],[/Armory/,7],[/Science/,8],[/Atrium/,10],
    [/Mess|Dining/,5],[/Security Brig|^Brig/,15],[/Suite|Stateroom|Diplomatic|Lounge/,11],
    [/Crew|Habitation|Bunk/,1],[/Crucible|Furnace|Smelter|Refinery|Foundry/,13],
    [/Workshop|Drydock|Crusher/,14],[/Engineering|Reactor|Core|Engine Room/,2],
    [/Container|Ore|Hold|Vault|Cargo/,3]
  ];
  const geometry=typeof module==='object'?require('./hull-geometry'):fleetGeometry;
  const standards=[
    ['Engineering',/Engineering|Reactor|Engine Room|Heat-Sink Core/,0],
    ['Crew Quarters',/Crew (Quarters|Bunks|Deck|Suites)|Habitation Deck|Bunk & Tool Bay|Stateroom/,1],
    ['Medbay',/Medbay|Hospital|Triage/,2],
    ['Armory',/Armory/,2],
    ['Mess Hall',/Mess Hall|Dining Hall/,3],
    ['Workshop',/Workshop|Drydock/,4],
    ['Flight Control',/Flight Control|Gantry Crane Control/,5]
  ];
  // Reuse a hull's own cargo spine where possible. Each removable module
  // occupies the corresponding contiguous cells in this compartment.
  function plans(hull){
    const size=hull.sizeClass,k=[.83,.84,.82,.8,.77,.76][size];
    const decks=(layouts[hull.id]||[]).map(([name,...tiles])=>({
      name,rooms:tiles.map(([n,x,y,w,h=w])=>{
        const title=typeof n==='number'?hull.rooms[n]:n;
        const tile=title==='Engineering'&&hull.rooms.includes('Main Reactor')?14:art.find(([re])=>re.test(title))?.[1];
        const scale=tile===12?.93:tile===3?.92:k;
        const room={title,x,y,w:w*scale,h:h*scale,tile};
        if(tile===12)room.pad=Number(title.match(/\d+$/)[0])-1;
        if(typeof n==='string')room.added=true;
        return room;
      })
    }));
    if(!decks.length)return decks;
    const base=decks.flatMap(d=>d.rooms);
    let hold=base.find(r=>r.tile===3);
    const missing=standards.filter(([,test,min])=>size>=min&&!base.some(r=>test.test(r.title))).map(([title])=>title);
    if(!size){
      const x=base[0].x;
      decks[0].rooms.push({title:'Engineering',added:true,tile:2,x,y:base[0].y+19,w:10,h:11});
      decks[0].name='Main';
    }else if(missing.length===1&&hold&&hull.id!=='smelter'){
      // One extra compartment fits into these existing deck plans.
      const [floor,x,y,w]={
        supercarrier:[1,0,23.4,6],citadel:[1,5.7,49,9],celeste:[0,0,79,7],
        charter:[0,0,81,8],aurelia:[1,0,82,7],ark:[1,-12,80,8],foundry:[1,0,72,9]
      }[hull.id]||[0,0,81,7];
      const title=missing[0];
      decks[floor].rooms.push({title,tile:art.find(([re])=>re.test(title))[1],added:true,x,y,w,h:w});
    }else if(!hold||missing.length){
      // A lower deck keeps the volume of installed bays inside narrow and split hulls.
      const name=decks.some(d=>d.name==='Service')?'Utility':'Service';
      const rooms=[];
      if(!hold){
        const full=['bastion','citadel','sovereign'].includes(hull.id);
        const w=full?17:hull.id==='aurelia'?12:14;
        const h=hull.grid.rows*4.5+2;
        hold={title:'Expansion Bays',x:0,y:size===1?52:54,w,h,tile:3,added:true};
        rooms.push(hold);
      }
      const places=hull.id==='kiln'?[[0,24],[0,82]]:hull.id==='smelter'?[[0,46],[0,79]]:rooms.length?[[0,38],[0,71],[0,82],[0,26]]:[[0,48],[0,63],[0,33],[0,78]];
      for(const [i,title] of missing.entries()){
        const [x,y]=places[i];
        rooms.push({title,tile:art.find(([re])=>re.test(title))[1],added:true,x,y,w:9,h:9});
      }
      decks.push({name,rooms});
    }
    if(hold)hold.cells=hull.cells;
    // Use the external turret coordinates, including the centreline turrets.
    // Forward fixed weapons have no rotating turret underneath them.
    const g=geometry[hull.id];
    const guns=['aurelia','smelter','kiln'].includes(hull.id)?1:0;
    for(const [i,[u,v]] of g.pads.entries()){
      const width=Math.min(size>=4?6.6:7,Math.max(5,g.turret*g.ratio*72));
      decks[guns].rooms.push({title:'Weapon bay '+(i+1),x:(u-50)*g.ratio,y:v,w:width,h:width,
        tile:7,turret:i,added:true});
    }
    return decks;
  }
  function outfit(F,s){
    const M=F.modules,fit=M.layout(s);
    return {
      weapons:fit.weapons.map(t=>M.specs.weapon[t]||null),
      craft:M.hangarSlots?.(s,fit)||[],
      modules:fit.grid.filter(it=>it.kind==='cargo'||it.kind==='passenger').map(it=>{
        const spec=M.specs[it.kind][it.tier];
        return {kind:it.kind,at:it.at,size:spec.size,name:spec.name,slots:spec.itemSlots,seats:spec.seats,
          legacy:!!it.legacyCargo};
      })
    };
  }
  function outline(c,x,y,w,h,r){
    c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.lineTo(x+w,y+r);c.lineTo(x+w,y+h-r);
    c.lineTo(x+w-r,y+h);c.lineTo(x+r,y+h);c.lineTo(x,y+h-r);c.lineTo(x,y+r);c.closePath();
  }
  // The split bows on capital hulls have no floor along the centreline.
  function passages(id,rooms,level){
    if(rooms.length<2)return [];
    const paths=[];
    function connect(x,y,u,v){paths.push([x,y,u,v]);}
    if(id==='ark'||(id==='foundry'&&!level)){
      const join=id==='ark'?29:32;
      for(const r of rooms.filter(a=>a.y<join))connect(r.x,r.y,r.x,join);
      const arms=rooms.filter(a=>a.y<join).map(r=>r.x);
      connect(Math.min(...arms),join,Math.max(...arms),join);
      rooms=[{x:0,y:join},...rooms.filter(a=>a.y>=join)];
    }
    const mid=id==='gantry'?-1:id==='rivet'?3:0;
    const ys=rooms.map(r=>r.y);
    connect(mid,Math.min(...ys),mid,Math.max(...ys));
    for(const r of rooms)if(r.x!==mid)connect(mid,r.y,r.x,r.y);
    return paths;
  }
  function passage(c,id,rooms,level){
    const paths=passages(id,rooms,level);
    c.save();c.lineCap='square';c.lineJoin='round';
    for(const [color,w] of [['#07090e',3.7],['#827565',3.1],['#1b2025',2.8],['#4a4640',2.1],['#2c2d2c',1.6]]){
      c.strokeStyle=color;c.lineWidth=w;c.beginPath();
      for(const [x,y,u,v] of paths){c.moveTo(x,y);c.lineTo(u,v);}
      c.stroke();
    }
    c.lineCap='butt';c.setLineDash([.2,.52]);c.lineWidth=1.5;c.strokeStyle='#121415aa';
    for(const [x,y,u,v] of paths){c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();}
    c.restore();
  }
  function draw(c,width,height,ship,atlas,hull,level=0,highlight=-1,exterior=false,fit,ships){
    c.clearRect(0,0,width,height);
    const length=Math.min(height,width*ship.height/ship.width),scale=length/100;
    const beam=100*ship.width/ship.height;
    c.save();c.translate(width/2,(height-length)/2);c.scale(scale,scale);
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
    c.drawImage(ship,-beam/2,0,beam,100);
    if(!exterior){
      const rooms=plans(hull)[level].rooms;
      const frame={krupp:'#bb7952',ironworks:'#92989d',halcyon:'#dce3e3',meridian:'#587580'}[hull.faction];
      passage(c,hull.id,rooms,level);
      const sw=atlas.width/4,sh=atlas.height/4;
      for(const [i,room] of rooms.entries()){
        const {tile,w,h}=room,x=room.x-w/2,y=room.y-h/2,cut=Math.min(w,h)*.135;
        const edge=c.createLinearGradient(x,y,x+w,y+h);
        edge.addColorStop(0,frame);edge.addColorStop(.28,'#23272d');edge.addColorStop(.7,frame);edge.addColorStop(1,'#222327');
        outline(c,x,y,w,h,cut);c.lineWidth=1.12;c.strokeStyle='#0a0a0be0';c.stroke();
        c.lineWidth=.62;c.strokeStyle=edge;c.stroke();
        c.save();c.clip();
        c.save();c.translate(x,y);
        const fitted=typeof DeckDetail!=='undefined'&&DeckDetail.room(c,room,atlas,fit,ships);
        c.restore();
        // Keep individual crates small in the long container spines.
        const cols=tile===3&&w>18?2:1,rows=hull.id==='mammoth'&&cols===2?3:cols;
        for(let row=0;!fitted&&row<rows;row++)for(let col=0;col<cols;col++){
          c.save();
          c.translate(x+(col?2*w/cols:0),y+row*h/rows);
          if(col)c.scale(-1,1);
          c.drawImage(atlas,tile%4*sw+3,Math.floor(tile/4)*sh+3,sw-6,sh-6,0,0,w/cols,h/rows);
          c.restore();
        }
        if(hull.faction==='meridian'){c.fillStyle='#06304247';c.fillRect(x,y,w,h);}
        if(hull.faction==='halcyon'){c.fillStyle='#aed4eb0e';c.fillRect(x,y,w,h);}
        c.restore();
        if(highlight===i){c.strokeStyle='#ffe0a2';c.lineWidth=.52;c.stroke();}
      }
    }
    c.restore();
  }
  function mount(canvas,dir,hull,src,{roomSheet='deck-rooms.png',level=0,exterior=false,onLevel,onRoom,room,labels={},live}={}){
    const decks=plans(hull);
    if(!decks.length)return;
    if(!decks[level])level=0;
    const ship=new Image(),atlas=new Image(),ctx=canvas.getContext('2d');
    canvas.width=1000;canvas.height=1200;
    const heading=document.createElement('h3');
    const tabs=document.createElement('div'),index=document.createElement('div');
    dir.replaceChildren(heading,tabs,index);
    tabs.className='cutaway-tabs';
    index.className='cutaway-rooms';
    let selected=-1,hover=-1;
    function paint(){
      if(!ship.naturalWidth||!atlas.naturalWidth)return;
      const highlight=hover<0?selected:hover;
      if(live)live.paint(ship,atlas,level,highlight);
      else draw(ctx,canvas.width,canvas.height,ship,atlas,hull,level,highlight,exterior);
    }
    function mark(i,lock=false,initial=false){
      if(lock){
        if(onRoom&&i<0)return;
        selected=!onRoom&&i===selected?-1:i;
        onRoom?.(decks[level].rooms[selected]?.title,initial);
      }
      if(hover===i&&!lock)return;
      hover=i;
      [...index.children].forEach((b,j)=>{
        b.classList.toggle('pointed',j===(hover<0?selected:hover));
        b.setAttribute('aria-pressed',j===selected);
      });
      paint();
    }
    function locate(e){
      if(exterior||!ship.naturalWidth)return -1;
      if(live)return live.locate(e);
      const rect=canvas.getBoundingClientRect(),length=Math.min(rect.height,rect.width*ship.naturalHeight/ship.naturalWidth);
      const x=100*(e.clientX-rect.x-rect.width/2)/length,y=50+100*(e.clientY-rect.y-rect.height/2)/length;
      return decks[level].rooms.findIndex(r=>Math.abs(x-r.x)<=r.w/2&&Math.abs(y-r.y)<=r.h/2);
    }
    function show(i){
      level=i;selected=hover=-1;
      const deck=decks[i];
      canvas.setAttribute('aria-label',hull.name+' · '+(exterior?'Exterior':deck.name+' deck'));
      heading.textContent=decks.length===1?'Rooms':'Decks';
      [...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
      index.replaceChildren();
      deck.rooms.forEach((room,j)=>{
        const b=document.createElement('button');
        b.type='button';b.textContent=room.title;
        if(labels[room.title]){
          const note=document.createElement('span'),label=labels[room.title];
          if(/^\d+ assigned$/.test(label)){
            note.className='room-count';note.title=label;
            b.setAttribute('aria-label',room.title+' · '+label);
            note.textContent=label.split(' ')[0];
          }else note.textContent=label;b.append(note);
        }
        b.setAttribute('aria-pressed','false');
        b.onpointerenter=b.onfocus=()=>mark(j);
        b.onpointerleave=b.onblur=()=>mark(-1);
        b.onclick=()=>mark(j,true);
        index.append(b);
      });
      paint();
    }
    if(decks.length>1)decks.forEach(({name},i)=>{
      const b=document.createElement('button');
      b.type='button';b.textContent=name;b.onclick=()=>{show(i);onLevel?.(i);if(onRoom)mark(0,true,true);};
      tabs.append(b);
    });
    canvas.onpointermove=e=>{if(!live?.dragging)mark(locate(e));};
    canvas.onpointerleave=()=>mark(-1);
    canvas.onclick=e=>{if(!live?.pick(e))mark(locate(e),true);};
    if(live)live.select=i=>mark(i,true);
    ship.onload=atlas.onload=paint;
    ship.src=src;atlas.src=roomSheet;
    show(level);
    if(room){const i=decks[level].rooms.findIndex(r=>r.title===room);if(i>=0)mark(i,true,true);}
  }
  return {plans,outfit,standards,passages,outline,draw,mount};
})();
if(typeof module==='object')module.exports=DeckPlans;
