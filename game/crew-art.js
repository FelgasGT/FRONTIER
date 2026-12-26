'use strict';
// Local hull coordinates, shared by the overview and tracking camera.
const CrewArt=(()=>{
const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos,abs=Math.abs,mod=(x,m)=>(x%m+m)%m,span=(t,d)=>mod(t,d)/d;
let c;
function rect(x,y,w,h,fill){c.fillStyle=fill;c.fillRect(x,y,w,h)}
function round(x,y,w,h,r,fill,line,lw=.05){
 c.beginPath();c.roundRect(x,y,w,h,r);
 if(fill){c.fillStyle=fill;c.fill()}
 if(line){c.lineWidth=lw;c.strokeStyle=line;c.stroke()}
}
function dot(x,y,r,fill){c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
function oval(x,y,w,h,f){c.fillStyle=f;c.beginPath();c.ellipse(x,y,w,h,0,0,tau);c.fill()}
function line(x,y,a,b,w,f){c.strokeStyle=f;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()}
function path(pts,w,f,close=false){
 c.beginPath();c.moveTo(...pts[0]);for(const pt of pts.slice(1))c.lineTo(...pt);
 if(close){c.closePath();c.fillStyle=f;c.fill()}else{c.lineWidth=w;c.strokeStyle=f;c.stroke()}
}
function glow(x,y,r,col,a=1){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
 c.save();c.globalAlpha*=a;c.globalCompositeOperation='lighter';rect(x-r,y-r,2*r,2*r,g);c.restore();
}
function gradient(x,y,b,d,...cols){let g=c.createLinearGradient(x,y,b,d);cols.forEach((v,i)=>g.addColorStop(i/(cols.length-1),v));return g}
function aisle(x,y,w,h){
 c.save();c.translate(x,y);
 rect(-w/2,-h/2,w,h,'#10151b');
 for(let i=0;i<Math.ceil(w/1.26);i++){
  let b=w/Math.ceil(w/1.26);
  rect(-w/2+i*b+.04,-h/2+.1,b-.08,h-.2,gradient(0,-h/2,0,h/2,'#24292a','#4c4945','#37312c','#26282a'));
  for(const j of [-1,1]){
    let x=-w/2+i*b;
    for(const k of [.17,.83])dot(x+b*k,h*j*.39,.044,'#101318');
    line(x+.08,h*j*.435,x+b-.08,h*j*.435,.04,'#a49e8c99');
    for(let k=0;k<4;k++)line(x+b*.18,h*j*(.06+k*.075),x+b*.82,h*j*(.06+k*.075),.056,'#10131c8e');
   }
 }
 c.restore();
}

function hatch({hatch:{x,y},side},crew){
  let approach=Infinity;
  for(const s of crew){
   if(s.actor.p.guest||!s.destination)continue;
   const across=side?s.y-y:s.x-x;
   if(Math.abs(across)<1.6)approach=Math.min(approach,Math.hypot(s.x-x,s.y-y));
  }
  const u=Math.max(0,Math.min(1,(3.9-approach)/2.45)),f=u*u*(3-2*u);
  c.save();c.translate(x,y);if(side)c.rotate(pi/2);
  c.scale(.92,.84);
  rect(-1.43,-.86,2.86,1.72,'#181b1e');
  for(let q=-3;q<=3;q++)rect(-1.35,.24*q-.08,2.7,.16,'#484742');
  for(const a of [-1,1]){
   c.save();c.scale(a,1);
   c.save();c.beginPath();c.rect(0,-1,1.3,2);c.clip();c.translate(1.3*f,0);
   round(.015,-.5,1.28,1,.05,gradient(0,-.5,0,.5,'#8e9493','#343d45','#50585b','#131518'),'#0b0e13',.1);
   rect(.12,-.32,.08,.64,'#11161b');rect(.3,-.24,.63,.48,'#323334');
   for(let n=0;n<3;n++)line(.31+n*.19,.22,.46+n*.19,-.22,.09,'#c38b37');
   c.restore();round(1.23,-.83,.4,1.66,.08,'#11181b','#81827b');
   const color=f>.45?'#6affe1':'#ffb552';
   rect(1.354,-.55,.14,1.1,color);glow(1.43,0,.83,color,.2+.31*f);c.restore();
  } c.restore();
 }
function radar(x,y,r,t){
 c.save();c.translate(x,y);c.scale(1,.68);c.globalCompositeOperation='lighter';
 c.beginPath();c.arc(0,0,r,t*1.72-1,t*1.72);c.lineTo(0,0);c.fillStyle='#39dfff37';c.fill();
 line(0,0,r*cos(t*1.72),r*sin(t*1.72),.04,'#86fff9');
 dot(-.35,.47,.08,'#7effe2');dot(.61,-.3,.07,'#ffdea4');c.restore();
}

function scanners(t,crew){
 for(const s of crew){
  if(s.action!=='scan')continue;
  const dir=s.angle-pi/2+.43*sin(t*4),k=s.fade;
  c.save();c.translate(s.x,s.y);c.rotate(dir);c.globalAlpha=k;
  path([[.57,0],[3.23,-.84],[3.23,.84]],0,gradient(.45,0,3.23,0,'#44e9fe86','#19dcc318'),true);
  line(.48,0,3.12,0,.047,'#b4fff7');
  line(3.14,-.84,3.14,.84,.075,'#72fff3');glow(3.1,0,1.35,'#26faff',.43);c.restore();
 }
}
function weld(t,seed,x,y,k,repair){
 const power=k*(.7+.17*sin(t*37)+.15*sin(t*113));
 if(mod(t+seed,1.53)>1.21||power<.01)return;
 c.save();c.translate(x,y);
 if(repair)glow(0,0,4.4,'#47c6ff',power*.6);
 glow(0,0,2.65,'#4e8bfd',power*.7);glow(0,0,.87,'#a4faff',power);
 c.globalCompositeOperation='lighter';dot(0,0,.127,'#f2ffff');
 for(let n=0;n<16;n++){
  let a=n*49.87+seed,f=span(t+seed+n*.829,.32+(n%4)*.085),r=(1-(1-f)**2)*(1.25+1.05*sin(n*123.7));
  if(repair)r*=1.35;
  let xx=r*cos(a),yy=r*sin(a)+f*f*.33;
  c.globalAlpha=k*(1-f);
  line(xx,yy,xx+.22*cos(a),yy+.22*sin(a),.045+(n%3)*.008,n%3?'#ffc162':'#ffe6c0');
  if(n%4===0)glow(xx,yy,.29,'#ff6c14',.75)
 }
 c.restore();
}

const skinTones=['#c98259','#f6be91','#945333','#d89466','#b47750','#edb992'];
const hairTones=['#483229','#87492e','#292027','#b1aaa1','#2c2321','#dbad70'];
function walker(w,t,scale){
 const {actor:p,gait:g,stride:ph,fade}=w,k=p.seed,r=w.action,work=r==='weld'||r==='fit';
 const running=w.repair==='running';
 const col=p.color,dark='#0b1017',idle=sin(t*3.1+k),st=sin(ph),swing=st*g*(running?1.18:1);
 const guest=p.p.guest,prisoner=guest&&p.p.roleId==='prisoner',skinTone=skinTones[p.look];
 const cycle=sin(6*t+k),busy=sin(10*t+k),bend=work?.18:running?.21*g:.02;
 c.save();c.translate(w.x,w.y);c.scale(scale,scale);
 oval(.12,.22,1.19,1.09,'#00000061');oval(.06,.12,1,1,'#00000068');
 c.rotate(w.angle);c.lineCap='round';c.lineJoin='round';
 if(r==='stretcher'){
  // A low profile powered litter with side runners, patient restraints,
  // a pulse trace and a pair of cyan guide lamps on the leading edge.
  glow(0,0,3.8,'#39e4e6',.3+.1*sin(t*6));
  round(-.93,-1.7,1.86,3.4,.37,'#14283c','#98dbed',.12);
  round(-.74,-1.48,1.48,2.95,.32,'#d7e4dc');
  for(const s of [-1,1]){
   rect(s*.93-.1,-1.22,.2,2.5,'#527793');
   dot(s*.71,-1.49,.12,'#dcffff');glow(s*.71,-1.49,.8,'#4cfafe',.68);
  }
  oval(0,-.83,.42,.46,col);rect(-.39,-1,.78,.26,'#182a34');
  round(-.55,-.29,1.1,1.52,.23,'#2d4d62');
  for(const y of [.04,.81])rect(-.71,y,1.42,.15,'#99c1c4');
  rect(-.32,.42,.64,.15,'#ff746d');rect(-.08,.18,.16,.63,'#ff746d');
  c.restore();return;
 }
 if(r==='rest'){
  round(-.74,-.35,1.48,1.96,.4,'#375066',dark,.1);
  for(const a of [-1,1])line(-.64,.8+a*.33,.64,.8+a*.33,.095,'#557488');
  oval(0,-.52,.47,.49,col);c.restore();return;
 }
 if(r!=='helm'){
  for(const a of [-1,1]){
   const y=a*swing*.68+.2+(g<.3?.16*a:0),x=a*(.42-.086*g);
   round(x-.225,y-.52,.46,.91,.16,dark,'#080d10',.08);
   round(x-.17,y-.45,.34,.5,.13,'#505158');
   line(a*.34,.18,x,y-.02,.44,'#141a22');line(a*.34,.18,x,y-.02,.29,prisoner?'#c45326':'#37414a');
   line(x-.13,y-.24,x+.13,y-.24,.075,'#82878a');
  }
 }
 c.translate(.068*swing,-.04*abs(swing)+.025*idle-bend*fade);
 c.rotate(-.08*swing+(1-g)*.042*sin(2*t+k));
 const body=gradient(-.8,0,.8,0,'#1c2432',col,col,'#1c2432');
 round(-.73,-.48,1.46,1.22,.42,body,dark,.11);
 if(prisoner){
  round(-.64,.21,1.28,.62,.18,col,dark,.08);
  rect(-.55,.36,1.1,.29,'#222128');
  for(let n=0;n<6;n++)rect(-.35+n*.13,.41,n%2?.052:.082,.19,'#ffecbc');
 }else if(guest){
  // Soft jacket with a contrasting collar and a cross-body travel bag.
  round(-.61,.17,1.22,.62,.23,col,dark,.08);
  line(-.58,.57,.65,-.25,.17,'#4e3530');
  round(-.8,.26,.76,.61,.15,'#895541',dark,.065);
  round(-.75,.31,.66,.27,.09,'#bc7954');rect(-.49,.51,.15,.15,'#fadb8d');
 }else{
  round(-.64,.25,1.28,.6,.18,'#252e3d',dark,.08);
  round(-.44,.34,.88,.26,.06,col);rect(-.33,.42,.66,.07,'#ffffffe0');
 }
 for(let a of [-1,1]){
  const arm=a*swing;
  let xx=a*.9,yy=-.2-arm*.74;
  if(r==='guide'){xx=a*(1.15+.22*cycle);yy=-.56+.56*cycle}
  if(r==='keys'||r==='helm'){xx=a*(.67+.12*sin(7*t+2*a));yy=-1+.15*sin(t*9+4*a)}
  if(r==='tablet'||r==='carry'){
   const reach=guest?fade:1;
   xx+=(a*.62-xx)*reach;yy+=(-.88-yy)*reach;
  }
  if(work){xx=a*.46+.14*cycle;yy=-.9+(a===1?.06*busy:.18*cycle)}
  if(r==='scan'){xx=a===1?.14+.48*sin(t*4):-.91;yy=a===1?-1.03:-.16}
  const elbowX=a*(1.01-.18*g),elbowY=yy*.48+.17;
  const armPath=[[a*.66,0],[elbowX,elbowY],[xx,yy]];
  path(armPath,.58,'#090d13');path(armPath,.43,col);path(armPath,.36,'#1017225c');
  line(elbowX,elbowY,xx,yy,.29,guest?col:'#434b53');
  round(xx-.19,yy-.21,.38,.43,.13,guest?skinTone:'#343c42','#080d14',.064);
  if(guest){
   oval(a*.8,-.08-arm*.21,.31,.38,col);
   if(prisoner)line(a*.8-.18,-.21-arm*.21,a*.8+.18,-.21-arm*.21,.135,'#282124');
  }else{
   dot(xx-.045,yy-.085,.091,'#9b9d96');
   round(a*.79-.245,-.4-arm*.21,.48,.68,.18,col,dark,.07);
   line(a*.79-.13,-.25-arm*.21,a*.79+.12,-.25-arm*.21,.094,'#ffffffc0');
  }
  if(r==='guide'){
   const tipX=xx+a*(.52+.45*cycle),tipY=yy-.9+.38*cycle;
   line(xx,yy,tipX,tipY,.21,dark);line(xx,yy,tipX,tipY,.114,'#a1ffe9');glow(tipX,tipY,.83,'#62ffbf',.7)
  }
 }
 if(r==='carry'){
  const medic=p.p.roleId==='medic';
  round(-.72,-1.37,1.44,.91,.12,medic?'#cdd7d8':'#da8d32',dark,.09);
  for(const a of [-1,1])rect(a*.49-.06,-1.34,.12,.87,'#293039');
  if(medic){rect(-.3,-1.01,.6,.19,'#ec4034');rect(-.09,-1.21,.18,.59,'#ec4034')}
  else{rect(-.31,-1.24,.62,.34,'#454e56');rect(-.18,-1.13,.36,.1,'#7affe5')}
 }
 if(r==='tablet'||r==='scan'){
  if(guest){c.save();c.globalAlpha*=fade}
  if(r==='scan')c.rotate(.35*sin(t*4));
  round(-.58,-1.33,1.16,.65,.1,'#1a2e3b','#030b10',.075);
  rect(-.46,-1.24,.92,.44,'#138693');
  for(let n=0;n<3;n++)rect(-.4,-1.19+n*.13,.68+.13*sin(t*4+n),.055,'#a7feff');
  glow(0,-1,.91,'#2fd7ee',.46);if(r==='scan')c.rotate(-.35*sin(t*4))
  if(guest)c.restore();
 }
 if(work){
  line(.43+.12*cycle,-.89,.12,-1.55,.18,'#161b23');
  line(.43+.12*cycle,-.89,.12,-1.55,.096,'#d7dcde');
  if(r==='weld')weld(t,k,.12,-1.55,fade,w.repair==='working');
  else{dot(.1,-1.55,.13,'#89e4ff');glow(.1,-1.55,.6,'#a6e2fc',.37+.2*busy)}
 }
 // Top-down headset, face, hair, crown or rigid helmet.
 c.save();c.translate(0,-.18-.095*abs(swing)-bend*.75);
 c.rotate(.064*sin(ph)*g+.18*sin(t*1.86+k)*(1-g)+(r==='scan'?.28*sin(t*4):0));
 oval(0,.01,.58,.61,dark);
 if(guest){
  const hair=hairTones[p.look];
  oval(0,-.08,.49,.5,skinTone);oval(0,-.56,.09,.11,skinTone);
  for(const a of [-1,1])oval(a*.48,0,.082,.14,skinTone);
  oval(0,.044,.48,.474,hair);oval(-.08,-.095,.36,.29,'#fff2dc28');
  if(p.look%3===1){dot(.04,.44,.244,dark);dot(.02,.42,.206,hair)}
  if(p.look%3===2)for(const a of [-1,0,1])dot(a*.235,-.28,.18,hair);
 }else if(p.look===0||p.look===2||p.look===5){
  const helm=p.look===2?'#f7f5e6':col;
  round(-.5,-.59,1,1.1,.42,gradient(-.5,.4,.18,-.6,'#3b434e',helm,helm,'#fff8dd'),'#111820',.063);
  round(-.42,-.57,.84,.38,.16,'#0b1720');
  line(-.29,-.47,.15,-.47,.075,'#7ffbfe');
  rect(-.11,-.11,.22,.54,'#262b36a0');
 }else{
  const skin=p.look===1?'#e1ab79':p.look===4?'#b47750':'#a66a45';
  oval(0,-.09,.456,.51,skin);oval(0,-.56,.09,.11,skin);
  const hair=p.look===1?'#713c22':p.look===4?'#362a25':'#151820';
  oval(0,.044,.46,.47,hair);oval(-.08,-.095,.36,.29,'#f3d9bb22');
  if(p.look===1){dot(.04,.44,.24,'#402418');dot(.02,.42,.18,'#7a3d24')}
  line(-.44,0,.44,0,.14,'#131d29');line(-.38,-.025,.38,-.025,.035,'#b3c2c7');
 }
 if(!guest)for(const a of [-1,1]){
  round(a*.51-.093,-.206,.186,.39,.066,'#242a34',dark,.04);
  rect(a*.51-.033,-.126,.074,.21,'#b2c4cd')
 }
 c.restore();c.restore();
}


function frame(x,y,w,h,col,a=16,thick=2){
 for(const i of [0,1])for(const j of [0,1]){
  const X=x+w*i,Y=y+h*j;
  path([[X+(1-i*2)*a,Y],[X,Y],[X,Y+(1-j*2)*a]],thick,col);
 }
}

function hangar(r,t,crew){
 const signal=crew.find(w=>w.room===r&&w.action==='guide');
 const fire=signal&&r.craft?signal.fade*Math.max(0,sin(t*1.35+signal.actor.seed)):0;
 c.save();c.translate(r.x,r.y);c.scale(r.w/11,r.h/14);
 for(const side of [-1,1]){
  if(fire>.02){
   const x=side*.74,y=3.5,length=2.2+.22*sin(t*55+side);
   c.save();c.globalAlpha=fire;c.globalCompositeOperation='lighter';
   glow(x,y+.28,2.5,'#1c95ff',.65);
   path([[x-.33,y],[x+.33,y],[x+.13,y+length],[x-.13,y+length]],0,
        gradient(x,y,x,y+length,'#fbffff','#50caffcc','#2280ff00'),true);
   oval(x,y,.29,.12,'#fcffff');glow(x,y,.84,'#82eaff',1);c.restore();
  }
  for(let n=0;n<4;n++){
   const l=fire>.2?'#79f7f5':'#ffad38',k=.3+.65*Math.max(0,cos(t*3.5-n*1.1));
   dot(4.18*side,-4.1+n*2.45,.063,l);glow(4.18*side,-4.1+n*2.45,.53,l,k*.67);
  }
 }
 c.restore();
}
function floor(context,deck){
 c=context;
 for(const {p,inside,side} of deck.doors){
  c.save();
  c.translate((p.x+inside.x)/2,(p.y+inside.y)/2);
  if(!side)c.rotate(pi/2);
  aisle(0,0,Math.hypot(p.x-inside.x,p.y-inside.y)+.4,2.22);
  c.restore();
 }
 c=null;
}
function emergency(r,kind,t){
 const x=r.x-r.w/2,y=r.y-r.h/2,breach=kind==='breach',bay=kind==='bay';
 const ink=breach?'#87ddff':bay?'#ffbf57':'#ff623f';
 c.save();c.beginPath();c.rect(x,y,r.w,r.h);c.clip();
 rect(x,y,r.w,r.h,ink+'23');
 frame(x+.18,y+.18,r.w-.36,r.h-.36,ink,1.6,.33);
 c.translate(r.x-r.w*.12,r.y-r.h*.2);
 if(breach){
  // Torn plate with cold gas escaping toward the hull.
  c.rotate(r.x>0?pi:0);
  path([[-1,-1.54],[.66,-.81],[-.38,-.16],[1.16,.65],[-.78,1.49],[.14,.67],[-1.28,-.01]],0,'#05080f',true);
  path([[-1,-1.54],[.66,-.81],[-.38,-.16],[1.16,.65],[-.78,1.49]],.12,ink);
  for(let i=0;i<18;i++){
   const f=span(t+i*.41,.59);
   c.globalAlpha=1-f;
   const u=-f*4,v=sin(i*17)*(.41+f);
   line(u,v,u-.8,v*1.14,.08,ink);
  }
 }else if(bay){
  weld(t,1,0,0,.92,true);
  c.rotate(pi*.25);rect(-1.3,-.17,2.6,.34,ink);rect(-.17,-1.3,.34,2.6,ink);
 }else{
  glow(0,0,5,'#fc5d12',.42+.1*cos(t*19));
  for(let i=0;i<18;i++){
   const f=span(t+i*1.34,.73+(i%3)*.17),x=sin(i*3.4)*1.23+f*.42*sin(i+t*7);
   c.globalAlpha=(1-f)*.94;
   if(f>.65)dot(x,-f*2.7,.64,'#3b373b');
   else oval(x,-f*2.6+.5,.4-f*.25,.9-f*.72,f<.16?'#ffeb91':f<.4?'#ff9721':'#ff4629');
  }
 }
 c.restore();
}
function draw(context,deck,crew,t,camera,focus){
 c=context;
 const {x,y,w,h}=camera;
 const visible=p=>abs(p.x-x)<w/2+4&&abs(p.y-y)<h/2+4;
 for(const door of deck.doors)if(visible(door.p))hatch(door,crew);
 for(const r of deck.rooms){
  if((abs(r.x-x)>(w+r.w)/2||abs(r.y-y)>(h+r.h)/2))continue;
  if(r.tile===12)hangar(r,t,crew);
  if(r.tile===0||r.tile===4)radar(r.x,r.y-r.h*.275,r.w*.09,t);
  if(r.tile===9)radar(r.x,r.y,r.w*.178,t);
  if(r.tile===2)glow(r.x,r.y-r.h*.08,r.w*.28,'#00cbf9',.2+.05*sin(t*3.4));
  const alert=deck.alerts?.find(a=>a.room===r.title&&a.end>Date.now());
  if(alert)emergency(r,alert.kind,t);
  if(deck.incident?.room===r.title&&deck.incident.until>t)emergency(r,deck.incident.kind,t);
 }
 const job=deck.response;
 if(job&&t<job.leave){
  const r=job.room,pulse=.5+.5*cos((t-job.start)*5.5);
  c.save();
  c.globalAlpha=(.58+.42*pulse)*Math.min(1,(job.leave-t)*2.8);
  const x=r.x-r.w/2,y=r.y-r.h/2;
  rect(x,y,r.w,r.h,'#ff76001f');
  frame(x,y,r.w,r.h,'#ffaf50',Math.min(1.7,r.w*.27),.34);
  c.restore();
 }
 scanners(t,crew);
 for(const a of crew){
  if(!visible(a))continue;
  const count=a.actor.home.occupied.length;
  const size=a.actor.size??Math.max(.48,Math.min(.88,1.8/Math.sqrt(count),Math.min(a.actor.home.r.w,a.actor.home.r.h)*.103));
  if(a.repair==='running'){
   glow(a.x,a.y,3.8,'#ff9b35',.45+.13*sin(t*8));
   frame(a.x-1.6,a.y-1.6,3.2,3.2,'#ffcd79',.75,.22);
  }
  walker(a,t,size);
 }
 if(focus){
  const reach=1.86;
  frame(focus.x-reach,focus.y-reach,2*reach,2*reach,'#ffe09a',.53,.125);
 }
 c=null;
}
return {floor,draw};
})();
