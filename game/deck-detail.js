'use strict';
// Draw fitted equipment into the static deck plate. All coordinates in this
// file are local to the aperture, in hundredths of the ship's length.
const DeckDetail=(()=>{
  function room(c,r,atlas,fit,ships){
    const {w,h}=r,sw=atlas.width/4,sh=atlas.height/4;
    const rect=(x,y,a,b,color)=>{c.fillStyle=color;c.fillRect(x,y,a,b)};
    const outline=(x,y,a,b,color,width=.065)=>{
      c.lineWidth=width;c.strokeStyle=color;c.strokeRect(x,y,a,b);
    };
    function tile(n,x,y,u,v,a,b,d,e){
      c.drawImage(atlas,(n%4+x)*sw,(Math.floor(n/4)+y)*sh,u*sw,v*sh,a,b,d,e);
    }
    function deck(){
      const g=c.createLinearGradient(0,0,w,h);
      ['#191e24','#494844','#26272c','#11161b'].forEach((col,i)=>g.addColorStop(i/3,col));
      rect(0,0,w,h,g);
      for(let y=.4;y<h;y+=1.36)for(let x=.35;x<w;x+=1.36){
        outline(x,y,1.34,1.34,'#080c0f69',.044);
        rect(x+.08,y+.05,1.14,.043,'#e1efd328');
        rect(x+.13,y+.14,.077,.077,'#080c0f');
      }
    }
    // Keep the three berths aligned with sleeping crew and leave a full aisle
    // on the right, where passengers walk past the bunks.
    function quarters(){
      deck();
      rect(.075*w,.1*h,.398*w,.8*h,'#17130e');
      for(let i=0;i<3;i++){
        const y=.125+i*.262;
        tile(1,.092,.122+i*.261,.59,.226,.083*w,y*h,.39*w,.205*h);
        rect(.472*w,(y+.043)*h,.05,.115*h,'#ffb355');
      }
      for(const i of [0,.912]){
        tile(1,i,0,.088,1,i*w,0,w*.088,h);
        tile(1,0,i,1,.088,0,i*h,w,h*.088);
      }
    }
    // Preserve the hangar trusses but replace the painted-in fighter and its shadow.
    function hangar(){
      deck();
      for(const i of [0,.9]){
        tile(12,i,0,.1,1,i*w,0,w*.1,h);
        tile(12,0,i,1,.1,0,i*h,w,h*.1);
      }
      const size=Math.min(w,h);
      for(const [x,y,a,b] of [[.14,.14,.72,.72],[.18,.18,.64,.64]]){
        DeckPlans.outline(c,w*x,h*y,w*a,h*b,size*.098);
        c.strokeStyle=x===.14?'#06080b':'#b8b7ab93';c.lineWidth=size*.012;c.stroke();
      }
      const id=fit?.craft[r.pad],img=ships?.get(id);
      const ready=!!img?.naturalWidth;
      const col=id?'#86ecd7':'#ffc667';
      for(const side of [.19,.81])for(let n=0;n<6;n++){
        const y=h*(.26+n*.09);
        rect(side*w-.13,y-.07,.26,.24,'#0d1414');
        rect(side*w-.065,y,.13,.12,col);
      }
      c.font='bold '+size*.27+'px monospace';c.textAlign='center';c.textBaseline='middle';
      c.fillStyle='#ffedbf65';c.fillText('0'+(r.pad+1),w*.5,h*.51);
      for(const side of [.23,.67])for(let n=0;n<4;n++){
        for(const y of [.165,.815])rect(w*(side+n*.029),h*y,w*.018,h*.022,'#f3bb52');
      }
      if(ready){
        const scale=Math.min(w*.55/img.naturalWidth,h*.61/img.naturalHeight);
        const a=img.naturalWidth*scale,b=img.naturalHeight*scale;
        c.shadowBlur=12;c.shadowColor='#030405';c.shadowOffsetY=6;
        c.drawImage(img,(w-a)/2,(h-b)/2,a,b);
      }
    }
    function weapon(){
      const gun=fit?.weapons[r.turret],col=gun?.miningYield?'#83efce':
        ({Kinetic:'#ffe092',Missile:'#ff865a',Energy:'#90d6ff',Disruption:'#c794ff'})[gun?.type]||'#697584';
      deck();
      // Internal loading ring, side feeds and an operator console.
      tile(7,.09,.08,.54,.24,.05*w,.055*h,.9*w,.25*h);
      for(const x of [.03,.8])tile(7,.73,.11,.21,.76,w*x,.33*h,w*.17,h*.55);
      c.save();c.translate(w/2,h*.46);
      for(const [k,tint] of [[.33,'#0a0c11'],[.303,'#75746a'],[.27,'#25272b'],[.208,'#0e1114']]){
        c.fillStyle=tint;c.beginPath();c.arc(0,0,w*k,0,Math.PI*2);c.fill();
      }
      for(let i=0;i<16;i++){
        c.rotate(Math.PI/8);
        rect(-.032*w,.218*w,.064*w,.065*w,i%4?'#57595a':col);
      }
      if(gun){
        tile(2,.1,.79,.53,.105,-.145*w,-.08*h,.29*w,.16*h);
        for(const z of [-1,1])rect(-w*.1,z*.104*h,w*.2,.018*h,col);
      }else{
        rect(-.107*w,-.022*h,.214*w,.044*h,col);
      }
      c.restore();
      tile(0,.12,.07,.76,.19,w*.24,h*.775,w*.52,h*.17);
      rect(.36*w,.907*h,.28*w,.018*h,col);
    }
    function expansion(){
      deck();
      const rows=Math.ceil(r.cells/4),dx=(w-1.25)/4,dy=(h-1.3)/rows;
      const gap=Math.min(.56,dy*.12);
      for(let n=0;n<r.cells;n++){
        const x=.625+dx*(n%4),y=.65+dy*Math.floor(n/4);
        rect(x+.05,y+.04,dx-.1,dy-.08,'#161b20c2');
        outline(x+.12,y+.15,dx-.24,dy-.30,'#69696497');
        for(let i=0;i<5;i++)rect(x+dx*.27,y+dy*(.29+i*.1),dx*.46,.08,'#05080b99');
      }
      for(const m of fit?.modules||[]){
        if(m.legacy||m.at<0||m.at>=r.cells)continue;
        const x=.625+dx*(m.at%4)+.075,y=.65+dy*Math.floor(m.at/4)+gap/2;
        const span=Math.min(m.size,4-m.at%4,r.cells-m.at),a=dx*span-.15,b=dy-gap;
        const cabin=m.kind==='passenger',stripe=cabin?'#8aeee5':'#e6a14e';
        rect(x,y,a,b,'#090d11');
        for(let j=0;j<span;j++){
          const sx=x+a*j/span,slot=a/span;
          if(cabin){
            tile(11,.12,.08,.75,.56,sx+.05,y+.12,slot-.1,b*.68);
            tile(11,.2,.685,.61,.215,sx+.05,y+b*.72,slot-.1,b*.22);
          }else{
            // Mix orange containers and dark restraint crates along long racks.
            const dark=(j+Math.floor(m.at/4))%3===2;
            tile(3,dark?.68:.067,.072,dark?.26:.42,.372,sx+.07,y+.125,slot-.14,b-.25);
          }
        }
        outline(x,y,a,b,cabin?'#4c908e':'#8c6841',.09);
        rect(x+.12,y+b-.11,a-.24,.08,stripe);
        rect(x+.12,y+.04,.25,.12,stripe);
      }
      for(const side of [.21,w-.48])tile(2,.034,.1,.072,.77,side,.3,.28,h-.6);
    }
    if(r.tile===1)quarters();
    else if(r.pad!==undefined)hangar();
    else if(r.turret!==undefined)weapon();
    else if(r.cells)expansion();
    else return false;
    return true;
  }
  return {room};
})();
