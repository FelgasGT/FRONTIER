'use strict';

// The flight console and the simulator use the same timed probe sweeps. The
// three sightings resolve the engine's original 5 x 5 signal cell.
const ProbeTriangulation = (() => {
  const tau = Math.PI * 2;
  const green = '#78f5bd';
  const white = '#edfffc';
  const spacing = [2020, 1840, 1650];

  function sweep(elapsed, step, misses) {
    // Triangle wave, with a wider capture window after a missed pass.
    const phase = elapsed / spacing[step] % 2;
    const offset = 1 - 2 * Math.abs(phase - 1);
    const tolerance = Math.min(.50, .26 + .08 * misses);
    return { offset, tolerance, ready: Math.abs(offset) <= tolerance };
  }

  function markup(id, signalId, attempt) {
    return {
      statusReadout: (attempt.fixes || 0) + ' / 3 bearings',
      stageMarkup: '<canvas id="' + id + '" class="contact-puzzle-canvas contact-triangulate-canvas" ' +
        'data-contact-mode="triangulate" data-signal-id="' + signalId + '" role="img" ' +
        'aria-label="Probe sector chart. Lock three bearings when the beam crosses each marked arc."></canvas>',
      dockMarkup: '<div class="probe-controls">' +
        '<span class="probe-instruction">Tap the scope or press <kbd>Space</kbd> as the beam crosses the bright arc.</span>' +
        '<button type="button" class="probe-lock" aria-keyshortcuts="Space" aria-label="Lock bearing">Lock bearing</button>' +
        '</div>',
    };
  }

  function mount({canvas, task, signal, attempt, readPalette, onSolve, onDispose}) {
    const panel = canvas.closest('.contact-puzzle');
    const lock = panel.querySelector('.probe-lock');
    const status = panel.querySelector('#puzzle-status');
    const head = panel.querySelector('.contact-head-status');
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const background = document.createElement('canvas');
    const row = task.row, col = task.row + task.diagonal;
    const targetCell = String.fromCharCode(65 + col) + (row + 1);
    const stops = [[.20,.56], [.80,.56], [.50,.15]];
    let width, height, density, colors, radius, nodes, target, theme;
    let elapsed = 0, last = null, misses = 0, missUntil = 0, phase;
    let step = attempt.fixes || 0;
    ContactArt.ready(signal);

    function setup(w,h,dpr) {
      width = w; height = h; density = dpr;
      canvas.width = background.width = Math.round(w * dpr);
      canvas.height = background.height = Math.round(h * dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      theme = document.documentElement.dataset.cockpitLayout;
      colors = readPalette();
      const bg = background.getContext('2d');
      bg.scale(dpr,dpr);
      bg.fillStyle = colors.bg;
      bg.fillRect(0,0,w,h);
      const veil = bg.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.max(w,h)*.54);
      veil.addColorStop(0,'rgba(39,81,98,.32)');
      veil.addColorStop(1,'rgba(0,0,3,.54)');
      bg.fillStyle = veil;
      bg.fillRect(0,0,w,h);
      const grid = Math.max(28,Math.round(h / 9));
      bg.strokeStyle = colors.grid;
      bg.lineWidth = .65;
      bg.beginPath();
      for (let x = w/2 % grid; x < w; x += grid) {
        bg.moveTo(x,0); bg.lineTo(x,h);
      }
      for (let y = h/2 % grid; y < h; y += grid) {
        bg.moveTo(0,y); bg.lineTo(w,y);
      }
      bg.stroke();
      bg.fillStyle = white;
      for (let n=1; n<=w*h/1100; n++) {
        const f = Frontier.random(signal.id+'/'+n);
        bg.globalAlpha = .14 + .48*f;
        bg.fillRect(w*Frontier.random(n+'/x'),h*Frontier.random(n+'/y'),.55+f,.55+f);
      }
      radius = Math.max(8,Math.min(16, .04*h, .035*w));
      target = { x: w*(.50 + (col-2)*.026), y: h*(.475 + (row-2)*.025) };
      nodes = stops.map(([px,py]) => {
        const x = w*px, y = h*py;
        const bearing = Math.atan2(target.y-y,target.x-x);
        return {x,y,bearing,range:Math.hypot(target.x-x,target.y-y)};
      });
    }

    function line(x1,y1,x2,y2,color,weight=1) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
      ctx.stroke();
    }
    function arc(x,y,r,from,to,color,weight=1) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.arc(x,y,r,from,to);
      ctx.stroke();
    }
    function text(message,x,y,color,size=12) {
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + size + 'px ui-monospace, Consolas, monospace';
      ctx.fillText(message,x,y);
    }
    function beam({x,y,bearing,range}) {
      // Draw the active scope in the probe's local coordinates. The arc always
      // points directly to the signal, even as the display changes aspect.
      const distance = range*.80;
      const span = Math.min(1.02, .31*height/distance, .40*width/distance);
      const offset = phase.offset*span;
      const band = phase.tolerance*span;
      const accent = phase.ready ? green : colors.accent;
      const pointer = elapsed < missUntil ? colors.bad : phase.ready ? green : white;
      const tick = (a,inside,outside,color,weight) => {
        const x = Math.cos(a), y = Math.sin(a);
        line(x*inside,y*inside,x*outside,y*outside,color,weight);
      };
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(bearing);
      const wash = ctx.createRadialGradient(0,0,0,0,0,distance);
      wash.addColorStop(0,'transparent');
      wash.addColorStop(1,accent);
      ctx.beginPath();
      ctx.moveTo(0,0); ctx.arc(0,0,distance,-span,span);
      ctx.fillStyle = wash; ctx.globalAlpha=.085; ctx.fill();
      ctx.globalAlpha=1;
      for(let j=1;j<=4;j++)arc(0,0,distance*j/4,-span,span,colors.axis);
      for(let j=-20;j<=20;j++){
        const a = span*j/20;
        tick(a,distance+5,distance+(j%5===0?13:9),j%5===0?colors.hud:colors.axis);
      }
      // Double brackets keep the target identifiable without colour cues.
      ctx.globalAlpha=.21;
      ctx.beginPath(); ctx.moveTo(0,0); ctx.arc(0,0,distance,-band,band);
      ctx.fillStyle=wash; ctx.fill();
      ctx.globalAlpha=1;
      arc(0,0,distance,-band,band,accent,7);
      for (const a of [-band,band]) tick(a,distance-11,distance+10,accent,2);
      if (!reduced) {
        const direction = elapsed % (2 * spacing[step]) < spacing[step] ? 1 : -1;
        ctx.fillStyle = pointer;
        for (let i=0; i<10; i++) {
          const near = offset - direction * span * .025 * i;
          const far = near - direction * span * .025;
          if (Math.abs(far) > span) break;
          ctx.globalAlpha = .17 * (1 - i/10);
          ctx.beginPath(); ctx.moveTo(0,0);
          ctx.arc(0,0,distance,Math.min(near,far),Math.max(near,far));
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.shadowColor=pointer;
      ctx.shadowBlur=reduced?0:9;
      tick(offset,0,distance+15,pointer,2.4);
      ctx.translate(Math.cos(offset)*distance,Math.sin(offset)*distance);
      ctx.beginPath();ctx.arc(0,0,4.2,0,tau);
      ctx.fillStyle=pointer;ctx.fill();
      ctx.restore();
    }

    function paint() {
      ctx.drawImage(background,0,0,width,height);
      ctx.save();
      ctx.setLineDash([3,6]);
      for(let i=0;i<3;i++){
        const a=nodes[i], b=nodes[(i+1)%3];
        line(a.x,a.y,b.x,b.y,colors.axis);
      }
      ctx.restore();
      for(let i=0;i<step;i++){
        const {x,y,bearing,range}=nodes[i];
        const f = reduced || i!==step-1 ? 1 : Math.min(1,elapsed/190);
        const extend = range*f;
        line(x,y,x+Math.cos(bearing)*extend,y+Math.sin(bearing)*extend,green,1.5);
      }
      if(step < 3)beam(nodes[step]);
      for (let i=0; i<3; i++){
        const {x,y,bearing}=nodes[i];
        const color = i<step ? green : i===step ? colors.accent : colors.hud;
        if(i===step){
          const ping = reduced ? .5 : elapsed%1170/1170;
          ctx.globalAlpha=1-ping;
          arc(x,y,radius*(1.22+ping),0,tau,color,1.3);
          ctx.globalAlpha=1;
        }
        ctx.beginPath(); ctx.arc(x,y,radius,0,tau);
        ctx.fillStyle='#061116';ctx.fill();
        arc(x,y,radius,0,tau,color,i===step?2.3:1.3);
        text('ABC'[i],x,y,color,Math.max(11,Math.floor(radius)));
        const tag = i<step ? Math.round((450+bearing*360/tau)%360)+'°' : i===step ? 'SWEEP' : 'WAIT';
        if (i===2 && height<260) text(tag,x+(step===0?1:-1)*(radius+28),y,color,11);
        else text(tag,x,y+(i===2?-1:1)*(radius+16),color,11);
      }
      if(step===3) {
        const {x,y}=target, size=Math.min(48,.17*height,.14*width);
        const f = reduced ? 1 : Math.min(1,elapsed/235);
        ctx.globalAlpha=f;
        ctx.beginPath();ctx.arc(x,y,size*.72,0,tau);
        ctx.fillStyle='#071214';ctx.fill();
        arc(x,y,size*(1.1-.38*f),0,tau,green,1.6);
        ContactArt.draw(ctx,signal,x,y,size,elapsed/1000);
        ctx.globalAlpha=1;
      }
    }

    function update() {
      const wasReady = phase?.ready;
      phase = step<3 ? sweep(elapsed,step,misses) : null;
      const label = step===3 ? 'Signal ' + targetCell : phase.ready ? 'Lock now' :
        elapsed<missUntil ? 'Try again' : 'Probe ' + 'ABC'[step];
      if (lock.textContent!==label) {
        lock.textContent=label;
        lock.classList.toggle('is-ready',!!phase?.ready);
        lock.disabled = step===3;
        status.textContent = step===3 ? 'Signal located' : phase.ready ? 'Lock now' : label;
      }
      if (!wasReady && phase?.ready) FlightAudio.play('tune',58+step*17);
    }

    function capture() {
      if (!canvas.isConnected || step===3 || !phase || document.hidden) return;
      FlightAudio.unlock();
      if (!phase.ready) {
        if (elapsed < missUntil) return;
        missUntil = elapsed+290;
        misses++;
        FlightAudio.play('tune',8);
        return;
      }
      attempt.fixes = ++step;
      elapsed = misses = missUntil = 0;
      head.textContent = step===3 ? 'Contact located' : step+' / 3 bearings';
      if(step===3) panel.querySelector('.probe-instruction').textContent='Three bearings confirmed';
      FlightAudio.play(step===3 ? 'lock' : 'contact');
      update();
      paint();
    }
    function onKey(e) {
      if(e.code!=='Space'||e.altKey||e.ctrlKey||e.metaKey||!canvas.isConnected||
         e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
      if(e.target.closest?.('button') && e.target!==lock && panel.contains(e.target))return;
      e.preventDefault();
      if(!e.repeat)capture();
    }
    lock.addEventListener('click',capture);
    canvas.addEventListener('pointerdown',e=>{
      if(e.isPrimary && e.button===0)capture();
    });
    window.addEventListener('keydown',onKey);
    async function submit() {
      lock.disabled = true;
      const accepted = await onSolve(String(task.answer));
      if (accepted === false && canvas.isConnected) {
        // Retry the same proof if the flight console was busy receiving a refresh.
        panel.querySelector('.probe-instruction').textContent = 'Bearing upload interrupted';
        lock.textContent = 'Retry';
        lock.disabled = false;
        lock.onclick = submit;
      } else onDispose?.();
    }
    function frame(stamp) {
      if(!canvas.isConnected) {
        window.removeEventListener('keydown',onKey);
        onDispose?.();
        return;
      }
      const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio || 1);
      if(w>0 && h>0 && !document.hidden) {
        if(width!==w||height!==h||density!==dpr||theme!==document.documentElement.dataset.cockpitLayout)
          setup(w,h,dpr);
        elapsed+=last===null ? 0 : Math.min(90,stamp-last);
        update();
        paint();
        if(step===3 && elapsed>=600){
          window.removeEventListener('keydown',onKey);
          submit();
          return;
        }
      }
      last=stamp;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  return {markup,mount};
})();
