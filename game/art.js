'use strict';

const terrain = {
  Rocky: ['#171c33', '#82685e', '#423735', '#a9866f'],
  'Ice world': ['#172c55', '#9bdce9', '#325c72', '#c5f5ff'],
  'Ocean world': ['#0c284d', '#479ca8', '#0d425e', '#6ad9d4'],
  Desert: ['#352139', '#d78e53', '#61384b', '#f8b97c'],
  'Barren / Airless': ['#121623','#a0a4ad','#434951','#bcc1c5'],
  'Volcanic / Magma': ['#2b1327','#f4803e','#531f22','#ffa750'],
  'Toxic / Greenhouse': ['#24312d','#9dbc5e','#354a33','#c6ce70'],
  'Anomalous / Ruin': ['#282043','#ac8cda','#42346a','#79caca'],
};
const planetTones = {
  Rocky: ['#e7ba98', '#673f37'], 'Ice world': ['#d7f5ff', '#367399'],
  'Gas giant': ['#ffe0aa', '#6f465d'], 'Ocean world': ['#6de3d5', '#153b92'], Desert: ['#ffd091', '#974345'],
  'Barren / Airless': ['#beb8ae','#50515f'], 'Volcanic / Magma': ['#ff944b','#631f37'],
  'Toxic / Greenhouse': ['#c5d784','#446759'], 'Anomalous / Ruin': ['#baa4ec','#523b82'],
  'Asteroid / Proto-belt': ['#d6a881','#5e484d'], 'Debris field': ['#b2c4cd','#586c7a'],
};

function sketch(ctx, points, fill, stroke) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}
function paintRings(ctx, x, y, r, kind, front) {
  const bands = kind === 'broad' ? [[1.42,.21,'#e8cf9cbb'],[1.7,.19,'#d6b992a9'],[1.91,.09,'#b39bc58f']] :
    kind === 'debris' ? [[1.8,.16,'#e2b88675'],[2.06,.09,'#f7dca458']] :
      [[1.56,.10,'#b9c8e692'],[1.76,.055,'#9fa6cd59']];
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(-.32);
  for (const [radius, width, color] of bands) {
    ctx.strokeStyle=color;
    ctx.lineWidth=Math.max(.6,r*width);
    ctx.beginPath();
    ctx.ellipse(0,0,r*radius,r*radius*.27,0,front?0:Math.PI,front?Math.PI:Math.PI*2);
    ctx.stroke();
  }
  ctx.restore();
}
function paintBody(ctx, x, y, r, type, key, rings) {
  const planet = planetTones[type];
  if (type === 'Asteroid / Proto-belt' || type === 'Debris field') {
    for (let fragment = 0; fragment < 13; fragment++) {
      const offsetX = (F.random(key + '/fragment-x/' + fragment) - .5) * r * 2.7;
      const offsetY = (F.random(key + '/fragment-y/' + fragment) - .5) * r * 1.5;
      const size = r * (.055 + F.random(key + '/fragment-size/' + fragment) * .16);
      disc(ctx, x + offsetX, y + offsetY, size, planet[fragment % 2]);
    }
    return;
  }
  const color = F.classes[type] || '#d4ecff';
  const compact = /hole|Quasar/.test(type);
  const beam = /Neutron|Magnetar|Pulsar|Quasar/.test(type);
  if (!planet) glow(ctx, x, y, r * 2, color + '86');
  if (rings) paintRings(ctx,x,y,r,rings,false);
  if (compact) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.38);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, r * .18);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.55, r * .40, 0, 0, Math.PI * 2); ctx.stroke();
    disc(ctx, 0, 0, r * .62, '#050611');
    ctx.restore();
  } else {
    const shade = ctx.createRadialGradient(x - r * .42, y - r * .42, 0, x + r * .12, y + r * .1, r * 1.25);
    shade.addColorStop(0, planet ? planet[0] : '#fff7df');
    shade.addColorStop(.54, planet ? planet[0] : color);
    shade.addColorStop(1, planet ? planet[1] : color + '65');
    disc(ctx, x, y, r, shade);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    if (type === 'Gas giant') {
      for (let band = 0; band < 11; band++) {
        const offset = y + (band / 5 - 1) * r;
        ctx.strokeStyle = band % 3 ? '#4a274f38' : '#fff7d76c';
        ctx.lineWidth = r * (.07 + F.random(key + band) * .11);
        ctx.beginPath();
        ctx.moveTo(x - r, offset - r * .2);
        ctx.quadraticCurveTo(x, offset + r * .18, x + r, offset - r * .03);
        ctx.stroke();
      }
    } else {
      for (let mark = 0; mark < 20; mark++) {
        const roll = tag => F.random(key + '/' + mark + tag);
        const dx = (roll('x') * 2 - 1) * r;
        const dy = (roll('y') * 2 - 1) * r;
        const tint = planet ? (mark % 2 ? planet[1] : '#ffe9c5') + '36' : (mark % 2 ? '#fff9d94b' : '#f7653f29');
        disc(ctx, x + dx, y + dy, r * (.02 + roll('r') * .19), tint);
      }
    }
    const night = ctx.createLinearGradient(x - r * .2, y - r * .5, x + r, y + r);
    night.addColorStop(0, 'transparent');
    night.addColorStop(1, planet ? '#050919d8' : '#1111256a');
    disc(ctx, x, y, r, night);
    ctx.restore();
  }
  if (beam) {
    ctx.strokeStyle = color + 'ba'; ctx.lineWidth = Math.max(1, r * .1);
    ctx.beginPath(); ctx.moveTo(x - r * .44, y + r * 1.55); ctx.lineTo(x + r * .44, y - r * 1.55); ctx.stroke();
  }
  if (rings) paintRings(ctx,x,y,r,rings,true);
}
function paintSurface(ctx, w, h, body, key) {
  const [sky, haze, ground, highlight] = terrain[body.type];
  const gradient = ctx.createLinearGradient(0, 0, 0, h * .73);
  gradient.addColorStop(0, sky);
  gradient.addColorStop(1, haze);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * .76, h * .27, h * .75, highlight + '6e');
  disc(ctx, w * .76, h * .27, h * .095, highlight + 'bd');
  for (let layer = 0; layer < 3; layer++) {
    const ridge = Array.from({ length: 13 }, (_, i) => {
      const noise = F.random(key + '/ridge/' + layer + '/' + i);
      const depth = body.type === 'Ocean world' ? .09 : body.type === 'Ice world' ? .32 : .23;
      return [i * w / 12, h * (.53 + layer * .15 - noise * depth)];
    });
    sketch(ctx, [...ridge, [w, h], [0, h]], [haze, ground, '#101520'][layer] + (layer < 2 ? 'bf' : 'e9'));
  }
  for (let i = 0; i < 28; i++) {
    const x = F.random(key + '/shore/' + i) * w;
    const y = h * (.65 + F.random(key + '/ground/' + i) * .39);
    ctx.strokeStyle = highlight + '53'; ctx.lineWidth = .6 + (i % 3) * .35;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + w * (.02 + i % 4 * .01), y + (body.type === 'Ice world' ? -4 : 1)); ctx.stroke();
  }
}
function paintContact(ctx, w, h, signal, surface) {
  const x = w * .43, y = h * (surface ? .68 : .52);
  const size = Math.min(w / 6, h / 2.9);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  ctx.lineWidth = .033;
  if (surface) {
    ctx.save(); ctx.scale(1, .22); disc(ctx, .12, 2.15, .95, '#090b16b7'); ctx.restore();
  } else if (signal.kind === 'wreck') ctx.rotate(-.29);
  if (signal.kind === 'wreck') {
    sketch(ctx, [[-.96,.25],[-.38,-.31],[.12,-.38],[.25,-.15],[.07,.06],[.33,.29],[-.23,.49]], '#333b54', '#9aaec1');
    sketch(ctx, [[.26,-.41],[.85,-.26],[1,.05],[.83,.24],[.42,.14],[.31,-.10],[.48,-.23]], '#45516a', '#c2d1d5');
    sketch(ctx, [[-.52,.06],[-.22,-.19],[.08,-.22],[-.06,-.06]], '#7bbdcc', '#abdae4');
    sketch(ctx, [[-.71,.25],[-.19,.13],[.07,.27],[-.32,.38]], '#713e3d');
    for (let i = 0; i < 8; i++) {
      const a = F.random(signal.id + '/scrap/' + i) * 6.28;
      const r = .53 + F.random(signal.id + '/radius/' + i) * .5;
      disc(ctx, Math.cos(a) * r, Math.sin(a) * r * .65, .023, i % 2 ? '#e2b184' : '#6badc7');
    }
  } else if (signal.kind === 'rescue') {
    glow(ctx,0,0,.95,'#ffac7166');
    sketch(ctx,[[-.66,.19],[-.45,-.27],[.28,-.36],[.62,-.06],[.46,.31],[-.45,.34]],'#6b5348','#efc68c');
    sketch(ctx,[[-.24,-.18],[.17,-.24],[.32,-.05],[-.06,.04]],'#367d90','#92f8ef');
    pipeBeacon(ctx,-.74,.16);
  } else if (signal.kind==='ruins') {
    sketch(ctx,[[-.81,.45],[-.61,.34],[.65,.34],[.86,.46]],'#654d55','#cca98c');
    for(const cy of [-.53,0,.53]){
      sketch(ctx,[[cy-.095,.33],[cy-.05,-.37],[cy+.12,-.47],[cy+.14,.33]],'#8e7772','#c8b5a1');
    }
    ctx.strokeStyle='#99ffe3';ctx.beginPath();ctx.arc(.05,-.46,.22,Math.PI,2*Math.PI);ctx.stroke();
  } else if (signal.kind==='fossil') {
    glow(ctx,0,0,1.1,'#d9a2ff83');
    sketch(ctx,[[-.58,.11],[-.49,-.35],[-.01,-.6],[.46,-.31],[.62,.11],[.27,.43],[-.25,.45]],'#675078','#d5afff');
    sketch(ctx,[[-.49,-.35],[-.01,-.6],[-.06,.13],[.27,.43],[-.25,.45]],'#a880b9','#dac6fc');
    disc(ctx,-.07,.02,.075,'#f1d9ff');
  } else if (signal.kind === 'beacon'||signal.kind==='relay') {
    glow(ctx, 0, -.22, .97, '#75e7ed61');
    if(signal.kind==='relay'){
      sketch(ctx,[[-.84,.17],[-.41,-.31],[.56,-.25],[.82,.15],[.33,.36],[-.30,.43]],'#3d5268','#92babe');
      sketch(ctx,[[.41,-.13],[.74,-.67],[.87,-.56],[.54,.06]],'#294873','#9abadd');
    } else if (surface) {
      sketch(ctx, [[-.4,.40],[.4,.40],[.29,.2],[-.26,.2]], '#33415a', '#99b5d0');
    } else {
      sketch(ctx, [[-.81,.08],[.76,.05],[.76,.23],[-.81,.26]], '#283d69', '#99b5d0');
      for (let i = 0; i < 6; i++) {
        const panel = i * .24 - .72;
        sketch(ctx, [[panel,.10],[panel+.13,.10],[panel+.13,.21],[panel,.21]], '#4f87b3');
      }
    }
    sketch(ctx, [[-.11,.30],[.08,.30],[.13,-.31],[-.06,-.31]], '#606d83', '#b9d7dc');
    ctx.strokeStyle = '#94eff1'; ctx.beginPath(); ctx.ellipse(.03,-.29,.52,.17,-.25,0,Math.PI); ctx.stroke();
    disc(ctx, .04, -.44, .08, '#d5ffff');
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = '#9df9ff84'; ctx.beginPath(); ctx.arc(.04,-.44,.25 + i * .18,-2.31,-.64); ctx.stroke();
    }
  } else if (signal.kind === 'cache') {
    sketch(ctx, [[-.66,-.12],[-.41,-.35],[.48,-.35],[.68,-.09],[.54,.36],[-.57,.36]], '#766b54', '#d5c095');
    sketch(ctx, [[-.65,-.09],[.67,-.09],[.55,.32],[-.56,.32]], '#455269', '#9cacc7');
    sketch(ctx, [[-.34,-.07],[-.19,-.07],[-.19,.33],[-.34,.33]], '#baa37c');
    sketch(ctx, [[.22,-.07],[.37,-.07],[.37,.33],[.22,.33]], '#baa37c');
    disc(ctx, 0, .06, .063, '#ffc884');
  } else if (signal.kind === 'bio') {
    const color = signal.life === 'Territorial' ? '#ff987f' : '#89f5c3';
    glow(ctx, 0, -.13, 1.05, color + '73');
    for (const [i, offset] of [-.49,-.19,.12,.42].entries()) {
      const height = .26 + F.random(signal.id + i) * .54;
      ctx.strokeStyle = color + 'b5';
      ctx.beginPath(); ctx.moveTo(offset * .68, .47); ctx.quadraticCurveTo(offset - .22, .23, offset, -height); ctx.stroke();
      disc(ctx, offset, -height, .053 + height * .16, color + '91');
      disc(ctx, offset - .03, -height - .03, .026, '#fcffeb');
    }
  } else {
    const color = signal.kind === 'dust' ? '#f4adf8' : '#84ddff';
    glow(ctx, 0, -.06, 1.14, color + '86');
    for (let i = 0; i < 27; i++) {
      const r = F.random(signal.id + '/fleck/' + i), a = i * 2.399;
      disc(ctx, Math.cos(a) * r, Math.sin(a) * r * .63, .018 + (i % 3) * .01, color);
    }
    if (signal.kind === 'echo') for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = color + 'a0'; ctx.beginPath(); ctx.ellipse(0,-.05,.23+i*.17,.13+i*.085,-.35,0,Math.PI*2); ctx.stroke();
    }
  }
  ctx.restore();
}
function pipeBeacon(ctx,x,y){
  glow(ctx,x,y,.22,'#ffb99080');disc(ctx,x,y,.065,'#ffe3b3');
  ctx.strokeStyle='#ffc78e9c';ctx.beginPath();ctx.arc(x,y,.15,0,Math.PI*2);ctx.stroke();
}
function paintNebula(ctx, width, height, cloud) {
  if (!cloud) return;
  ctx.fillStyle = cloud.color + '3a';
  ctx.fillRect(0, 0, width, height);
  glow(ctx, width * .70, height * .48, width * .70, cloud.haze + '6e');
  glow(ctx, width * .15, height * .75, width * .46, cloud.haze + '30');
}
function renderSurveyArt(system, signals) {
  const cloud = F.localNebula(state.seed,state.galaxy,state.sector,system);
  for (const icon of document.querySelectorAll('#inspect canvas[data-body-icon]')) {
    const surface = canvas(icon);
    if (!surface) continue;
    const { ctx, width, height } = surface;
    const portrait=icon.classList.contains('planet-portrait');
    const key=icon.dataset.bodyKey || icon.dataset.bodyIcon;
    if (portrait) {
      backdrop(ctx,width,height,55,key);
      paintNebula(ctx,width,height,cloud);
    }
    paintBody(ctx, width / 2, height / 2, Math.min(width, height) * (portrait ? .36 : .28), icon.dataset.bodyIcon, key, icon.dataset.rings);
  }
  signals.forEach((signal, index) => {
    const art = canvas('signal-art-' + index);
    if (!art) return;
    const { ctx, width: w, height: h } = art;
    const scene = F.signalBackdrop(state.seed, system, signal);
    if (scene.setting === 'surface') {
      paintSurface(ctx, w, h, scene.body, signal.id);
    } else {
      backdrop(ctx, w, h, 108, signal.id);
      paintNebula(ctx,w,h,scene.cloud);
      paintBody(ctx, w * .81, h * .28, Math.min(w * .23, h * .58), scene.body.type, scene.body.name, scene.body.rings);
    }
    paintContact(ctx, w, h, signal, scene.setting === 'surface');
  });
}

function compactMotionType(type) {
  if (/black hole|quasar/i.test(type)) return 'disk';
  if (type === 'Pulsar' || type === 'Neutron star') return 'polar';
  if (type === 'Magnetar') return 'magnetar';
  return null;
}

function pulsarPeriod(id) {
  if (id === '0:0:209978:6') return 50;
  const speed = F.random(id + '/pulsar-period');
  return speed < .20 ? Math.round((1.5 + speed * 77.5)*10)/10 : Math.round(80 + (speed-.20)*1350);
}

function paintPolarBeams(ctx, type, id, time, phase, span, radius) {
  const pulsar = type === 'Pulsar';
  const roll = salt => F.random(id + '/polar/' + salt);
  const inclination = .9 + roll('inclination')*.47;
  const tilt = .10 + roll('obliquity')*(pulsar ? .52 : .39);
  const orientation = (roll('orientation')-.5)*1.20;
  const rotationRate = pulsar ? Math.PI * 2000 / pulsarPeriod(id) : .85;
  const spin = phase + time * rotationRate;
  const exposure = Math.min(Math.PI*2,rotationRate*.033);
  const samples = exposure > .55 ? 14 : 1;
  for (let sample=0; sample<samples; sample++) {
    const offset = samples===1 ? 0 : exposure*((sample+.5)/samples-.5);
    paintPolarBeamSample(ctx,pulsar,inclination,tilt,orientation,spin+offset,span,radius,1/samples);
  }
}

function paintPolarBeamSample(ctx,pulsar,inclination,tilt,orientation,spin,span,radius,opacity) {
  // Project a magnetic pole orbiting a fixed 3D spin axis onto the chart.
  const px = Math.sin(tilt)*Math.cos(spin);
  const py = -Math.cos(tilt)*Math.sin(inclination) + Math.sin(tilt)*Math.sin(spin)*Math.cos(inclination);
  const depth = Math.cos(tilt)*Math.cos(inclination) + Math.sin(tilt)*Math.sin(spin)*Math.sin(inclination);
  const angle = Math.atan2(py,px)+orientation;
  ctx.save();
  ctx.rotate(angle);
  for (const side of [-1,1]) {
    const length = span * (.95 + .05*side*depth);
    const start = radius*.86;
    const spread = (pulsar ? 6.1 : 4.7) + depth*side;
    const tail = length*1.3;
    const fadeStart = (length-start)/(tail-start);
    const beam = ctx.createLinearGradient(side*start,0,side*tail,0);
    beam.addColorStop(0,'#e1faffef');
    beam.addColorStop(.24,pulsar ? '#86c9ffff' : '#82c2f5c2');
    beam.addColorStop(fadeStart,'#548bf1b8');
    beam.addColorStop(1,'#305ce000');
    for (const width of [2.4,1]) {
      ctx.globalAlpha = opacity * (width > 1 ? .23 : .87);
      ctx.fillStyle = beam;
      ctx.beginPath(); ctx.moveTo(side*start,0);
      ctx.quadraticCurveTo(side*length*.55,-spread*.54*width,side*length,-spread*width);
      ctx.quadraticCurveTo(side*length*1.17,-spread*.86*width,side*tail,0);
      ctx.quadraticCurveTo(side*length*1.17,spread*.86*width,side*length,spread*width);
      ctx.quadraticCurveTo(side*length*.55,spread*.54*width,side*start,0);
      ctx.fill();
    }
  }
  ctx.restore();
}

function bendBlackHoleLight(ctx,x,y,radius,type) {
  const scale=ctx.getTransform().a;
  const centerX=Math.round(x*scale),centerY=Math.round(y*scale);
  const reach=Math.floor(Math.min(radius*1.35*scale,centerX,centerY,ctx.canvas.width-centerX,ctx.canvas.height-centerY));
  if (reach<4) return;
  const size=reach*2;
  const left=centerX-reach,top=centerY-reach;
  const background=ctx.getImageData(left,top,size,size);
  const lensed=ctx.createImageData(size,size);
  lensed.data.set(background.data);
  const strength=reach*(type==='Supermassive black hole'?.42:.34);
  for (let row=0; row<size; row++) for (let col=0; col<size; col++) {
    const dx=col-reach,dy=row-reach;
    const distance=Math.hypot(dx,dy);
    if (distance<reach*.14 || distance>=reach) continue;
    const falloff=1-Math.pow(distance/reach,2);
    const projection=1-strength*strength*falloff/(distance*distance);
    const sx=Math.max(0,Math.min(size-1,reach+dx*projection));
    const sy=Math.max(0,Math.min(size-1,reach+dy*projection));
    const x0=Math.floor(sx),y0=Math.floor(sy);
    const x1=Math.min(size-1,x0+1),y1=Math.min(size-1,y0+1);
    const fx=sx-x0,fy=sy-y0;
    const out=(row*size+col)*4;
    for (let channel=0; channel<3; channel++) {
      const top=(background.data[(y0*size+x0)*4+channel]*(1-fx)+background.data[(y0*size+x1)*4+channel]*fx);
      const bottom=(background.data[(y1*size+x0)*4+channel]*(1-fx)+background.data[(y1*size+x1)*4+channel]*fx);
      lensed.data[out+channel]=top*(1-fy)+bottom*fy;
    }
  }
  ctx.putImageData(lensed,left,top);
}

function blackHoleActive(system) {
  return Boolean(system.companions?.length || system.planets?.some(body =>
    body.type !== 'Asteroid / Proto-belt' && body.type !== 'Debris field'));
}

function paintAccretionDisk(ctx,span,time,phase) {
  glow(ctx,0,0,span,'#bd3c143e');
  const heat = ctx.createLinearGradient(-span,0,span,0);
  heat.addColorStop(0,'#7c16040d');
  heat.addColorStop(.24,'#ed4e18a3');
  heat.addColorStop(.42,'#ffb83dee');
  heat.addColorStop(.64,'#fd6c20ce');
  heat.addColorStop(1,'#77130518');
  ctx.strokeStyle=heat;
  for (let strand=0; strand<30; strand++) {
    const t=strand/29;
    const r=span*(.24+t*.76), lift=span*(.17+t*.18), lowerDepth=span*(.18+t*.23)*.73;
    ctx.globalAlpha=.54+.29*Math.sin(strand*2.7+time*1.6+phase);
    ctx.lineWidth=1.15+t*.7;
    // Back-side light wraps above the shadow and forms a fainter image below it.
    ctx.beginPath();
    ctx.moveTo(-r,0);
    ctx.bezierCurveTo(-r*.24,0,-r*.36,-lift,r*.02,-lift);
    ctx.bezierCurveTo(r*.38,-lift,r*.24,0,r,0);
    ctx.stroke();
    ctx.globalAlpha*=.52;
    ctx.beginPath();
    ctx.ellipse(0,0,span*(.235+t*.15),lowerDepth,0,.06,Math.PI-.06);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  disc(ctx,0,0,span*.22,'#020309');
  ctx.strokeStyle='#ff88438e';
  ctx.lineWidth=.85;
  ctx.beginPath(); ctx.arc(0,0,span*.23,.08,Math.PI*1.98); ctx.stroke();
  ctx.strokeStyle=heat;
  for (let strand=0; strand<29; strand++) {
    const t=strand/28, r=span*(.29+t*.71);
    ctx.globalAlpha=.58+.27*Math.sin(strand*2.4-time*2+phase);
    ctx.lineWidth=.9+t*.52;
    ctx.beginPath(); ctx.ellipse(0,0,r,span*(.04+t*.105),0,0,Math.PI);ctx.stroke();
  }
  ctx.globalAlpha=1;
}

function paintMagnetarJets(ctx,span,time,phase,color) {
  ctx.save();
  ctx.rotate(-.30+Math.sin(phase+time*.65)*.18);
  for (const side of [-1,1]) {
    const gradient=ctx.createLinearGradient(0,0,0,side*span*.77);
    gradient.addColorStop(0,'#e5e9ffdc');
    gradient.addColorStop(.4,color+'a0');
    gradient.addColorStop(1,color+'18');
    ctx.strokeStyle=gradient;
    for (let thread=0;thread<5;thread++) {
      const sway=Math.sin(phase+time*2.2+thread*.75)*span*.09;
      const curl=span*(.31+thread*.045);
      ctx.lineWidth=1.15-thread*.13;
      ctx.globalAlpha=.74-thread*.085;
      ctx.beginPath();ctx.moveTo(0,side*4);
      ctx.bezierCurveTo(sway,side*span*.67,side*curl,side*span*.96,side*curl,side*span*.38);
      ctx.quadraticCurveTo(side*curl,side*span*.15,side*span*.19,side*span*.12);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function paintCompactMotion(ctx, x, y, type, id, time, maxRadius, active = true) {
  const mode = compactMotionType(type);
  const color = F.classes[type];
  const phase = F.random(id + '/compact-motion') * Math.PI * 2;
  const span = Math.min(maxRadius,type === 'Supermassive black hole' ? 178 : mode === 'disk' ? 110 : mode === 'polar' ? 130 : 75);

  ctx.save();
  ctx.translate(x,y);
  if (mode === 'disk') {
    if (active) paintAccretionDisk(ctx,span,time,phase);
    else disc(ctx,0,0,span*.16,'#020309');
  } else {
    const pulse = .5 + .5*Math.sin(phase + time*(type === 'Pulsar' ? 3.2 : 2.1));
    glow(ctx,0,0,span*(.39+pulse*.15),color+'94');
    const radius = mode === 'polar' ? 4.25 + pulse*.65 : 7.5 + pulse*1.35;
    if (mode === 'polar') paintPolarBeams(ctx,type,id,time,phase,span,radius);
    else {
      paintMagnetarJets(ctx,span,time,phase,color);
      ctx.globalAlpha = .15 + pulse*.32;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.15;
      ctx.beginPath(); ctx.arc(0,0,13+pulse*5,0,Math.PI*2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    disc(ctx,0,0,radius,color);
    disc(ctx,-1,-1.5,mode === 'polar' ? 1.8 : 3.55,'#f1ffff');
  }
  ctx.restore();
}
