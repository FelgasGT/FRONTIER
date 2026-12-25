'use strict';
// A placement is [compartment, x, y, width, optional height]. Measurements
// are percentages of hull length, from the centreline and bow. Hull order
// is the additive class manifest in logistics.js. Turrets use exterior anchors.
const DeckPlans=(()=>{
  const [bridge,engineering,quarters,expansion,brig,medbay,armory,sensors,mess,workshop,cargo,
    reactor,tactical,lab,control,pad1,pad2,pad3,pad4]=Array.from({length:19},(_,i)=>i);
  const pod=(x,y,w,h)=>[['Main',[bridge,x,y,w,h],[engineering,x,y+19,10,11]]];
  // Shared service floors keep accommodation clear of the cargo spine.
  const support=()=>['Support',[sensors,0,31,10],[quarters,-6.5,46,11,12],[brig,6.5,46,10,11],
    [medbay,-6.5,60,10],[armory,6.5,60,10],[mess,-5.3,73.5,8.5],[workshop,5.3,73.5,8.5]];
  const layouts={
    wasp:pod(0,41,13,16),lark:pod(0,39,14,17),mule:pod(-3,36,11,12),needle:pod(0,39,9,12),
    pathfinder:[['Main',[bridge,0,25,11,13],[quarters,-7.7,44,10,13],[expansion,7.7,44,11,12],
      [brig,-7.7,63,10,11],[engineering,7.7,63,11,12]]],
    solstice:[['Main',[bridge,0,25,9,11],[quarters,0,38,10,11],[expansion,-6.7,60,11,10],
      [brig,6.7,60,9,10],[engineering,0,74,9]]],
    rivet:[['Salvage',[bridge,3,20,11],[quarters,3,35,11,12],[brig,3,50,10,11],
      [expansion,-11,60,14,15],[engineering,3,65,10]]],
    wraith:[['Main',[bridge,0,30,9,10],[quarters,0,42,9,10],[engineering,0,54,10],
      [brig,0,66,9,10],[expansion,0,77,11,8]]],
    vanguard:[
      ['Main',[bridge,0,30,10,11],[sensors,0,44,9],[armory,-10,57,8,9],[medbay,10,57,8,9],
        [expansion,0,58,9,10],[engineering,0,73,9,10]],
      ['Habitat',[quarters,0,45,10,12],[brig,0,62,10,11]]
    ],
    celeste:[
      ['Main',[bridge,0,20,10,12],[sensors,0,36,10],[armory,-9,54,8],[medbay,9,54,8,9],
        [expansion,-6.5,69,11,12],[engineering,6.5,69,9]],
      ['Habitat',[quarters,0,39,11,13],[brig,0,58,10,11]]
    ],
    charter:[
      ['Main',[bridge,0,27,9,12],[quarters,0,43,10,11],[armory,-7,57,9],[brig,7,57,10,11],
        [expansion,-7,71,11,10],[engineering,7,71,9]],
      ['Service',[sensors,0,44,10],[medbay,0,60,11]]
    ],
    kiln:[
      ['Processing',[bridge,0,20,11],[quarters,0,35,11,12],[sensors,0,52,9,11],
        [brig,13,52,10,11],[engineering,0,72,11,13]],
      ['Service',[armory,0,24,9],[expansion,0,53,15,16],[medbay,0,82,9]]
    ],
    spectre:[
      ['Main',[bridge,0,30,9,10],[sensors,0,45,9],[quarters,-6.2,61,10,11],[engineering,6.2,61,9,10]],
      ['Service',[medbay,0,35,9],[expansion,0,50,12,11],[armory,-6.2,65,9],[brig,6.2,65,10,11]]
    ],
    'bulk-hauler':[
      ['Freight',[bridge,0,15,11],[cargo,0,29,10],[expansion,0,54,21,27],
        [quarters,-11,80,10,11],[medbay,11,80,9],[engineering,0,81,9,10]],
      ['Service',[sensors,0,23,10],[brig,0,37,11,12],[armory,0,52,10],[mess,0,65,10],[workshop,0,79,10]]
    ],
    bastion:[
      ['Main',[bridge,0,34,11,9],[sensors,-7,47,9],[armory,7,47,9],[expansion,0,62,16,12],
        [quarters,-10,79,9,10],[medbay,10,79,9],[engineering,0,79,9]],
      ['Service',[cargo,0,36,10],[brig,0,50,11,12],[mess,0,65,10],[workshop,0,79,10]]
    ],
    argosy:[
      ['Freight',[bridge,0,20.5,10,11],[cargo,-5.7,35,9],[sensors,5.7,35,9],[expansion,0,51,17,18],
        [quarters,-6,68,10,11],[medbay,6,68,9],[engineering,0,82,10]],
      ['Service',[armory,0,31,10],[brig,0,45,11,12],[mess,0,60,10],[workshop,0,75,10]]
    ],
    aurelia:[
      ['Main',[bridge,0,17,9,10],[sensors,0,30,10],[quarters,0,43,11,12],[brig,0,57,10,11],
        [medbay,0,70,10],[mess,0,82,9]],
      ['Service',[cargo,0,34,8],[expansion,0,47,13,15],[engineering,0,61,9],[armory,0,72,8],[workshop,0,82,8]]
    ],
    smelter:[
      ['Processing',[bridge,0,19,10],[cargo,0,32,10],[sensors,-14,50,10,12],[workshop,0,48,10],
        [expansion,13,50,12,16],[medbay,0,63,9],[engineering,0,78,10,11]],
      ['Service',[armory,0,21,9],[brig,-12,49,10,11],[quarters,0,49,11,13],[mess,12,49,10]]
    ],
    citadel:[
      ['Command',[bridge,0,34,11,10],[lab,0,47,10],[tactical,-6,60,9],[cargo,6,60,9],
        [reactor,0,75,10]],
      support(),['Freight',[expansion,0,53,16,19],[engineering,0,74,10]]
    ],
    sovereign:[
      ['Command',[bridge,0,33,10],[lab,0,46,10],[tactical,-6,60,9],[cargo,6,60,9],[reactor,0,74,10]],
      support(),['Service',[expansion,0,50,17,20],[engineering,0,70,10,12]]
    ],
    foundry:[
      ['Refinery',[bridge,-16.5,15,7,9],[lab,16.5,15,7,9],[reactor,0,44,12,13],
        [tactical,-10,61,9],[cargo,10,61,9],[engineering,0,78,11]],
      ['Support',[sensors,-7,42,10],[armory,7,42,10],[quarters,-7,56,11,12],[brig,7,56,10,11],
        [mess,-7,71,10],[medbay,7,71,10]],
      ['Freight',[expansion,0,48,17,19],[workshop,0,69,12]]
    ],
    mammoth:[
      ['Freight',[bridge,0,12,11,10],[cargo,0,26,10],[expansion,0,51,21,28],
        [workshop,-7,76,10],[engineering,7,76,10,11]],
      ['Support',[sensors,0,20,10],[quarters,-6.5,35,11,12],[brig,6.5,35,10,11],
        [mess,-6.5,50,10],[armory,6.5,50,10],[medbay,-6.5,64,10],[lab,6.5,64,10],
        [tactical,-6.5,77,10],[reactor,6.5,77,10]]
    ],
    supercarrier:[
      ['Flight',[bridge,0,14,11,9],[control,0,26,9,8],[pad1,-6.7,41,10,13],[pad2,6.7,41,10,13],
        [pad3,-6.7,60,10,13],[pad4,6.7,60,10,13],[expansion,0,77,16,12]],
      ['Support',[tactical,0,15,11,10],[quarters,-6.7,32,11,13],[medbay,6.7,32,10,11],
        [mess,-6.7,48,10,11],[armory,6.7,48,10],[brig,-6.7,63,10,11],[engineering,6.7,63,10,11],[reactor,0,77,11,10]],
      ['Operations',[sensors,0,22,10],[lab,0,39,12],[cargo,0,57,11],[workshop,0,73,11]]
    ],
    ark:[
      ['Flight',[bridge,-12.7,17,9,11],[control,12.7,17,9,11],[pad1,0,35,8.5],[pad2,0,46,9],[pad3,0,58,9],
        [pad4,0,70,9],[tactical,-11.6,42,8,10],[armory,11.6,42,8,10]],
      ['Habitat',[quarters,-12.7,19,10,12],[medbay,12.7,19,9,11],[brig,0,37,11,10],
        [mess,-7.2,51,10],[lab,7.2,51,10],[engineering,-7.2,66,10],[reactor,7.2,66,10],[workshop,0,80,10]],
      ['Freight',[sensors,-12.7,20,9,11],[cargo,12.7,20,9,11],[expansion,0,52,16,22]]
    ],
    gantry:[
      ['Flight',[bridge,-10,14,9,10],[control,-10,31,9,11],[pad1,9.1,30,12,9],[pad2,9.1,43,12,9],
        [pad3,9.1,56,12,9],[pad4,9.1,69,12,9],[workshop,-10,52,10,12],[expansion,-10,73,11,15]],
      ['Support',[quarters,-10,20,10,12],[medbay,8,23,10,11],[mess,-10,39,10],[armory,8,39,10],
        [brig,-10,56,10,11],[engineering,8,56,10],[reactor,0,74,11,12]],
      ['Operations',[sensors,-10,25,11],[tactical,9,34,11],[lab,-10,50,11],[cargo,9,65,11]]
    ]
  };
  const art=[0,2,1,3,15,6,7,9,5,14,9,2,9,8,9,12,12,12,12];
  const geometry=typeof module==='object'?require('./hull-geometry'):fleetGeometry;
  function plans(hull){
    const size=hull.sizeClass;
    const decks=(layouts[hull.id]||[]).map(([name,...tiles])=>({
      name,rooms:tiles.map(([n,x,y,w,h=w])=>{
        let tile=art[n];
        if(n===bridge&&size>=3)tile=4;
        if(n===engineering&&size>=4)tile=14;
        if(n===workshop&&hull.faction==='krupp')tile=13;
        const room={title:hull.rooms[n],x,y,w,h,tile};
        if(n>=pad1)room.pad=n-pad1;
        if(n===expansion)room.cells=hull.cells;
        return room;
      })
    }));
    if(!decks.length)return decks;
    // Use the external turret coordinates, including the centreline turrets.
    // Forward fixed weapons have no rotating turret underneath them.
    const g=geometry[hull.id];
    const guns=['aurelia','smelter','kiln'].includes(hull.id)?1:0;
    for(const [i,[u,v]] of g.pads.entries()){
      const width=hull.id==='gantry'?6.5:Math.min(size>=4?6.6:7,Math.max(5,g.turret*g.ratio*72));
      decks[guns].rooms.push({title:'Weapon bay '+(i+1),x:(u-50)*g.ratio,y:v,w:width,h:width,
        tile:7,turret:i,added:true});
    }
    return decks;
  }
  // Keep the class order stable across hulls. A directory entry addresses a
  // room on the actual deck, including the bays under this hull's turrets.
  function directory(hull,decks=plans(hull)){
    const entries=decks.flatMap(({name,rooms},floor)=>rooms.map((room,slot)=>({room,name,floor,slot})));
    const rank=({room})=>room.turret===undefined?hull.rooms.indexOf(room.title):hull.rooms.length+room.turret;
    return entries.sort((a,b)=>rank(a)-rank(b));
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
  // Connect aligned hatches with a single cross-passage. Narrow neighboring
  // compartments (especially turret mounts) must agree on one wall opening.
  // Return only the exposed runs so a corridor can never draw through a room.
  function passages(id,rooms,level){
    if(rooms.length<2)return [];
    const paths=[],mid=id==='gantry'?-1:id==='rivet'?3:0;
    function run(vertical,at,a,b){
      let spans=[[Math.min(a,b),Math.max(a,b)]];
      for(const r of rooms){
        const across=vertical?r.x:r.y,half=(vertical?r.w:r.h)/2;
        if(Math.abs(at-across)>=half)continue;
        const along=vertical?r.y:r.x,len=(vertical?r.h:r.w)/2;
        const lo=along-len,hi=along+len;
        const next=[];
        for(const [start,end] of spans){
          if(start<lo)next.push([start,Math.min(end,lo)]);
          if(end>hi)next.push([Math.max(start,hi),end]);
        }
        spans=next;
      }
      for(const [lo,hi] of spans)if(hi-lo>.001)paths.push(vertical?[at,lo,at,hi]:[lo,at,hi,at]);
    }
    const split=id==='ark'||(id==='foundry'&&!level);
    const join=id==='ark'?29:35.8;
    if(split){
      // A single transverse link across solid structure behind the split bow.
      const arms=[];
      for(const sign of [-1,1]){
        const bow=rooms.filter(r=>r.y<=join&&r.x*sign>0);
        if(!bow.length)continue;
        const x=id==='ark'?sign*12.7:sign<0?-16:17;
        arms.push(x,...bow.filter(r=>r.y===join).map(r=>r.x));
        run(true,x,Math.min(...bow.map(r=>r.y)),join);
      }
      if(arms.length)run(false,join,Math.min(...arms),Math.max(...arms));
      rooms=rooms.filter(r=>r.y>join);
    }
    const rows=[];
    for(const r of [...rooms].sort((a,b)=>a.y-b.y)){
      const low=r.y-r.h/2+1.94,high=r.y+r.h/2-1.94;
      let row=rows.at(-1);
      if(!row||r.y-row.first>5.5||row.high<low||row.low>high){
        row={first:r.y,low,high,x1:mid,x2:mid};rows.push(row);
      }
      row.low=Math.max(row.low,low);row.high=Math.min(row.high,high);
      row.x1=Math.min(row.x1,r.x);row.x2=Math.max(row.x2,r.x);
      row.y=Math.max(row.low,Math.min(row.high,(row.first+r.y)/2));
    }
    if(!rows.length)return paths;
    run(true,mid,split?join:rows[0].y,rows.at(-1).y);
    for(const row of rows)if(row.x1!==row.x2)run(false,row.y,row.x1,row.x2);
    return paths;
  }
  function passage(c,id,rooms,level){
    const paths=passages(id,rooms,level);
    c.save();c.lineCap='square';c.lineJoin='round';
    for(const [color,w] of [['#07090e',2.84],['#847e70',2.5],['#181e22',2.23],['#504d48',1.93],['#2c2d2c',1.48]]){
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
  function mount(canvas,dir,hull,src,{roomSheet='deck-rooms.png',level=0,exterior=false,onLevel,onRoom,room,labels={},live,compact=false}={}){
    const decks=plans(hull);
    if(!decks.length)return;
    if(!decks[level])level=0;
    const ship=new Image(),atlas=new Image(),ctx=canvas.getContext('2d');
    canvas.width=1000;canvas.height=1200;
    const heading=document.createElement('h3');
    const tabs=document.createElement('div'),index=document.createElement('div');
    const entries=directory(hull,decks);
    if(compact)dir.replaceChildren(tabs);
    else dir.replaceChildren(tabs,heading,index);
    tabs.className='cutaway-tabs';
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label','View deck');
    heading.textContent=(decks.length>1?'All rooms':'Rooms')+' · '+entries.length;
    index.className='cutaway-rooms';
    index.setAttribute('role','group');
    index.setAttribute('aria-label','All rooms on '+hull.name);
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
        const {floor,slot}=entries[j];
        b.classList.toggle('pointed',floor===level&&slot===(hover<0?selected:hover));
        b.setAttribute('aria-pressed',floor===level&&slot===selected);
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
      [...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
      [...index.children].forEach((b,j)=>b.classList.toggle('on-deck',entries[j].floor===i));
      paint();
    }
    if(!compact)for(const {room,name,floor,slot} of entries){
      const b=document.createElement('button'),title=document.createElement('strong');
      b.type='button';title.textContent=room.title;
      if(decks.length>1){
        const deck=document.createElement('small');
        deck.textContent=name;title.append(deck);
      }
      b.append(title);
      const label=labels[room.title];
      b.setAttribute('aria-label',[room.title,name+' deck',label].filter(Boolean).join(' · '));
      if(label){
        const note=document.createElement('span');
        if(/^\d+ assigned$/.test(label)){
          note.className='room-count';note.title=label;
          note.textContent=label.split(' ')[0];
        }else note.textContent=label;
        b.append(note);
      }
      b.setAttribute('aria-pressed','false');
      b.onpointerenter=b.onfocus=()=>{if(floor===level)mark(slot);};
      b.onpointerleave=b.onblur=()=>mark(-1);
      b.onclick=()=>{
        if(floor!==level){show(floor);onLevel?.(floor);}
        mark(slot,true);
      };
      index.append(b);
    }
    if(decks.length>1)decks.forEach(({name},i)=>{
      const b=document.createElement('button');
      b.type='button';b.textContent=name;b.onclick=()=>{
        if(compact&&i===level)return;
        show(i);onLevel?.(i);if(onRoom)mark(0,true,!compact);
      };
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
  return {plans,directory,outfit,passages,outline,draw,mount};
})();
if(typeof module==='object')module.exports=DeckPlans;
