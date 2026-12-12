const FrontierOddities=(()=>{
  // Charted exceptions, deliberately excluded from procedural stellar odds.
  const dysonCharts={
    '0:0:24500130:11':{name:'The Gilded Shell',type:'Yellow dwarf'},
    '0:0:24524427:2':{name:'The Silent Armillary',type:'Black hole'}
  };
  function objects(star){
    const shell=dysonCharts[star.id];
    const deep=['Deep Dark','Outer Void'].includes(F.regionName(F.worldPoint(star)));
    if(shell&&star.type===shell.type&&(star.type!=='Black hole'||!blackHoleActive(star)))
      return [{key:'oddity-dyson',name:shell.name,type:'Dyson sphere',note:'A segmented artificial shell with a lattice of independently orbiting collector panels.'}];
    if(!deep||F.random(star.id+'/oddity')>=.0015)return [];
    return F.random(star.id+'/oddity-family')<.5
      ? [{key:'oddity-echo',name:'Echo lattice',type:'Anomaly',note:'A repeating grid of reflected starlight with no matching source.'}]
      : [{key:'oddity-parallax',name:'Parallax fracture',type:'Anomaly',note:'A displaced starfield. Its apparent distance changes with the observer’s bearing.'}];
  }
  function shell(ctx,x,y,r,time,dark=false,center){
    ctx.save();ctx.translate(x,y);
    const layers=[
      {radius:r,tilt:-.27+time*.042,planes:[[.88,.17],[1.13,.97],[.75,1.81],[1.24,2.50],[.62,3.05],[1.47,3.77]]},
      {radius:r*.44,tilt:.28-time*.066,planes:[[.87,.15],[1.1,1.12],[.73,2.2],[1.36,3.02],[.7,4.1]]}
    ];
    const segments=[];
    for(const layer of layers){
      for(const [inclination,heading] of layer.planes){
        const u=Math.cos(heading+layer.tilt),v=Math.sin(heading+layer.tilt);
        const point=t=>{
          const a=Math.cos(t)*layer.radius,b=Math.sin(t)*layer.radius;
          return {x:a*u-b*v*Math.cos(inclination),y:a*v+b*u*Math.cos(inclination),z:b*Math.sin(inclination)};
        };
        const steps=96;
        for(let i=0;i<steps;i++){
          const a=point(i*2*Math.PI/steps),b=point((i+1)*2*Math.PI/steps),z=(a.z+b.z)/2;
          segments.push({a,b,z,i,width:Math.max(.7,layer.radius*.045)});
        }
      }
    }
    const paint=front=>{
      for(const {a,b,z,i,width} of segments){
        if((z>=0)!==front)continue;
        const light=.5+.5*Math.sin(i*.25+z/r);
        ctx.strokeStyle=front?'#383036':'#5f412e';ctx.lineWidth=width;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
        const edge=width*(front?.22:.52);
        ctx.strokeStyle=dark?'rgba(181,183,181,'+(.32+light*.37)+')':
          'rgba(255,199,112,'+(.35+light*.52)+')';
        ctx.lineWidth=Math.max(.4,edge);
        ctx.beginPath();ctx.moveTo(a.x,a.y-width*.25);ctx.lineTo(b.x,b.y-width*.25);ctx.stroke();
      }
    };
    segments.sort((a,b)=>a.z-b.z);
    paint(false);
    if(center){
      if(!dark)glow(ctx,0,0,r*.69,'#ffb96aa0');
      center(ctx,r);
    }
    paint(true);
    ctx.restore();
  }
  function fracture(ctx,x,y,r,kind,time){
    ctx.save();ctx.translate(x,y);ctx.rotate(-.23);
    for(let i=9;i>=0;i--){
      ctx.globalAlpha=.12+.077*(9-i);
      ctx.strokeStyle=kind==='oddity-echo'?'#65eed7':'#ce9bf7';
      const shift=Math.sin(time+i*.55)*r*.09;
      ctx.beginPath();
      if(kind==='oddity-echo')ctx.rect(-r+i*r*.12+shift,-r*.55+i*r*.044,2*r-i*r*.24,r*1.1-i*r*.088);
      else ctx.ellipse(shift,r*.024*i,r*(.29+i*.067),r*(.11+i*.038),i*.15,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.restore();
  }
  const mirrorGlyphs=[
    [[-.70,.70],[0,-.78],[.70,.70],null,[-.39,.14],[.40,.17]],
    [[-.55,-.77],[-.50,.70],null,[-.52,-.30],[.57,-.69],[.41,.03],[-.52,.23]],
    [[-.63,-.52],[.05,-.77],[.65,-.42],[.43,.57],[-.34,.73],[-.63,-.52],null,[.06,-.44],[.12,.42]],
    [[-.65,.59],[-.35,-.67],[.42,-.49],[.63,.69],null,[-.43,.21],[.46,-.08]],
    [[-.65,-.39],[.57,-.68],[.14,.47],[-.58,.65],null,[-.16,-.50],[-.31,.27]],
    [[-.54,-.74],[.51,.60],null,[.42,-.66],[-.45,.64],null,[-.40,-.12],[.43,.02]]
  ];
  function mirror(ctx,w,h,time,label=true,distort=false){
    const x=w*.5,y=h*.44,r=Math.min(w,h)*.044;
    if(distort){
      ctx.save();
      const squeeze=.68+.10*Math.sin(time*5.2);
      ctx.translate(x,y);
      ctx.rotate(-1.25+Math.sin(time*3.71)*.43);
      ctx.scale(1,squeeze);
      for(const side of [-1,1]){
        const slip=r*.22*Math.sin(time*6.4+side*.9);
        const dx=side*r*3.9;
        const echo=ctx.createRadialGradient(dx,slip,r*.1,dx,slip,r*5.2);
        echo.addColorStop(0,side<0?'#697cc553':'#b279b147');
        echo.addColorStop(.52,'#41508322');
        echo.addColorStop(1,'#36345600');
        ctx.filter='blur('+Math.max(1,r*.14)+'px)';
        disc(ctx,dx,slip,r*5.2,echo);
      }
      ctx.restore();
    }
    ctx.save();ctx.translate(x,y);ctx.rotate(-1.25+Math.sin(time*3.71)*.43);
    const plume=StellarPlasma.plume('mirror','mirror','#c1eff1');
    if(plume)paintJetPair(ctx,plume,0,time,0,w*.7,r*5.25);
    for(const direction of [-1,1]){
      const length=w*.7;
      const light=ctx.createLinearGradient(0,0,direction*length,0);
      light.addColorStop(0,'#e6f8f2');light.addColorStop(.24,'#758ca0ae');light.addColorStop(1,'#11101d0a');
      ctx.fillStyle=light;
      if(distort){
        const drift=Math.sin(time*6.5+direction)*r*.29;
        ctx.save();ctx.translate(0,drift);ctx.globalAlpha=.43;
        ctx.filter='blur('+Math.max(1,r*.17)+'px)';
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(direction*length,-r*2.4);
        ctx.lineTo(direction*length,r*2.4);ctx.closePath();ctx.fill();ctx.restore();
      }
      if(!plume){
        ctx.beginPath();ctx.moveTo(0,-r*.12);ctx.lineTo(direction*length,-r*2.7);ctx.lineTo(direction*length,r*2.7);ctx.lineTo(0,r*.12);ctx.fill();
      }
      for(let index=0;index<10;index++){
        const key=index*2+(direction===1?1:0);
        const clock=time*(.50+(key%4)*.06)+F.random('mirror-glyph/'+key);
        const phase=clock%1,cycle=Math.floor(clock);
        if(phase>.74)continue;
        const distance=(.085+index*.047+phase*.058)*length;
        if(distance<r*1.34)continue;
        const size=r*(.35+(index%4)*.065);
        const glyph=mirrorGlyphs[(key+cycle)%mirrorGlyphs.length];
        ctx.save();
        ctx.globalAlpha=Math.sin(Math.PI*phase/.74)**1.45*(.94-index*.054);
        ctx.translate(direction*distance,Math.sin(time*.85+index*2.4)*r*.47);
        ctx.rotate(Math.PI*.5+Math.sin(index+phase)*.24);
        ctx.strokeStyle='#e7fff3';ctx.shadowColor='#9ce1d7';ctx.shadowBlur=size*.42;
        ctx.lineWidth=Math.max(.65,size*.105);ctx.lineCap='round';ctx.lineJoin='round';
        ctx.beginPath();
        let start=true;
        for(const point of glyph){
          if(!point){start=true;continue;}
          const [px,py]=point;
          if(start){ctx.moveTo(px*size,py*size);start=false;}
          else ctx.lineTo(px*size,py*size);
        }
        ctx.stroke();ctx.restore();
      }
    }
    const remnant=ctx.createRadialGradient(-r*.25,-r*.26,0,0,0,r);
    remnant.addColorStop(0,'#292c3c');remnant.addColorStop(.65,'#11131e');remnant.addColorStop(1,'#070910');
    if(!plasmaCore(ctx,'Mirror-Flare Pulsar','mirror',time,r,'#beb5ff'))disc(ctx,0,0,r,remnant);
    ctx.strokeStyle='#c2dfdbb5';ctx.lineWidth=1;
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();ctx.restore();
    if(!label)return;
    ctx.save();ctx.fillStyle='#dff6f1';ctx.textAlign='center';ctx.font='600 15px system-ui';
    ctx.fillText('The Mirror-Flare Pulsar',x,h*.22);ctx.restore();
  }
  const stationAtlas=new Image();
  stationAtlas.src='station-atlas.webp?v=1';
  // The antenna tips of adjacent rows have different clearances.
  const stations={
    trade_concourse:[0,0,512,472,252,13],
    fuel_depot:[512,0,512,475,761,16],
    orbital_foundry:[1024,0,512,492,1236,9],
    freeport:[0,472,512,552,254,479],
    reaver_bastion:[512,487,510,537,755,498],
    deep_drydock:[1022,497,514,527,1290,511]
  };
  function station(ctx,x,y,r,subtype,time=0){
    const box=stations[subtype];
    if(box&&StellarPlasma.enabled&&!StellarPlasma.failed&&stationAtlas.naturalWidth){
      const [sx,sy,w,h,lx,ly]=box;
      const scale=r*3.1/512;
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(scale,scale);
      ctx.translate(-w/2,-h/2);
      ctx.drawImage(stationAtlas,sx,sy,w,h,0,0,w,h);
      if(r>14){
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha=.15+.85*Math.pow(.5+.5*Math.cos(time*3.4),10);
        glow(ctx,lx-sx,ly-sy,12,'#ff5533');
        disc(ctx,lx-sx,ly-sy,1.8,'#fff9ce');
        if(subtype==='orbital_foundry'){
          ctx.globalAlpha=.47+.12*Math.sin(time*4);
          glow(ctx,213,244,77,'#ff6a17');
          glow(ctx,330,208,64,'#ff7b13');
        }
      }
      ctx.restore();
      return;
    }
    const freight=subtype==='orbital_foundry'||subtype==='trade_concourse';
    ctx.save();ctx.translate(x,y);ctx.scale(r/12,r/12);ctx.rotate(-.3);
    const metal=ctx.createLinearGradient(0,-10,0,10);
    metal.addColorStop(0,'#a4bac8');metal.addColorStop(.45,'#556e80');metal.addColorStop(1,'#172732');
    ctx.fillStyle=metal;ctx.strokeStyle='#a5bac6';ctx.lineWidth=.85;
    ctx.fillRect(-18,-3,36,6);ctx.strokeRect(-18,-3,36,6);
    ctx.fillRect(-5,-10,10,20);ctx.strokeRect(-5,-10,10,20);
    if(subtype==='orbital_foundry'){
      ctx.fillStyle=metal;ctx.fillRect(-18,-9,11,18);ctx.fillRect(7,-9,11,18);
      ctx.strokeRect(-18,-9,11,18);ctx.strokeRect(7,-9,11,18);
      ctx.fillStyle='#ffaf71';ctx.fillRect(-16,-4,7,2);ctx.fillRect(9,3,7,2);
    }else if(subtype==='fuel_depot'){
      for(const tank of [-12,12]){
        ctx.fillStyle=metal;
        ctx.beginPath();ctx.roundRect(tank-5,-9,10,18,4);ctx.fill();ctx.stroke();
        ctx.fillStyle='#ffd78c';ctx.fillRect(tank-4,-1,8,2);
      }
    }else if(freight){
      ctx.beginPath();ctx.ellipse(0,0,18,8,0,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#78939e';ctx.fillRect(-15,-6,5,12);ctx.fillRect(10,-6,5,12);
    }else{
      ctx.fillStyle='#355267';ctx.fillRect(-15,-6,6,12);ctx.fillRect(9,-6,6,12);
    }
    ctx.fillStyle='#ffe2a1';ctx.fillRect(-3,-8,6,2);ctx.fillRect(-3,6,6,2);
    ctx.fillStyle='#a4f6e5';ctx.fillRect(-7,-1,14,2);ctx.restore();
  }
  const mirrorClue='“Through the mirror, another sky remembers you. Carry this echo to a dead star with a different rhythm.”';
  return {objects,shell,fracture,mirror,station,stationAtlas,mirrorClue};
})();
