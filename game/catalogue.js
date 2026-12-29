'use strict';

const catalogueStarReference={
  'Yellow dwarf':[[800000,2100000],[.7,1.6],[5300,7400],'A hydrogen-burning star in the Sun’s general temperature range.'],
  'Red dwarf':[[140000,900000],[.08,.65],[2450,5100],'A cool, low-mass hydrogen-burning star.'],
  'Blue giant':[[3500000,28000000],[2,50],[7500,50000],'A hot, luminous blue or blue-white star.'],
  'Orange giant':[[5500000,70000000],[.8,8],[3900,5000],'An evolved star with an expanded, cooler outer envelope.'],
  'Brown dwarf':[[90000,230000],[.012,.08],[250,2300],'A substellar object with too little mass for sustained hydrogen fusion.'],
  'White dwarf':[[5000,20000],[.17,1.4],[3000,35000],'A dense, cooling stellar remnant roughly the size of Earth.'],
  Protostar:[[1200000,8500000],[.08,8],[2900,5300],'A young star still assembling from surrounding material.'],
  'Red supergiant':[[300000000,3500000000],[8,60],[3350,4150],'An evolved massive star with a vast cool envelope.'],
  'Blue supergiant':[[12000000,250000000],[10,100],[11500,42000],'A massive, luminous star with a hot extended photosphere.'],
  'Wolf–Rayet':[[1000000,20000000],[8,70],[55000,200000],'A hot evolved star exposed by powerful stellar winds.'],
  'Neutron star':[[20,30],[1.1,2.4],[170000,1100000],'The compact remnant of a massive star’s collapsed core.'],
  Pulsar:[[20,30],[1.1,2.4],[250000,1600000],'A rotating neutron star whose beam can sweep past an observer.'],
  Magnetar:[[20,30],[1.1,2.4],[2000000,6500000],'A neutron star with an exceptionally strong magnetic field.'],
  'Black hole':[[18,600],[3,100],null,'A collapsed object bounded by an event horizon, with no visible accretion disk.'],
  'Accreting black hole':[[18,600],[3,100],null,'A stellar black hole surrounded by infalling material.'],
  'Supermassive black hole':[[590000,240000000000],[100000,40000000000],null,'A black hole with enough mass to dominate a galactic nucleus.'],
  Quasar:[[5900000,240000000000],[1000000,40000000000],null,'A bright active galactic nucleus powered by an accreting black hole.'],
  'Binary black hole':[null,[6,200],null,'Two black holes orbiting a common center of mass.'],
  'Thorne–Żytkow object':[[300000000,1200000000],[8,35],[3150,4200],'A hypothetical giant star containing a neutron star.'],
  'Rogue system':[null,null,null,'A starless system centered on a free-floating body.'],
  'Red giant':[[140000000,250000000],[1.5,3.8],[2200,3900],'A star near the end of its life, swollen and cool, shedding soot. Carbon stars are the deepest red of all.'],
  'White star':[[1800000,3100000],[1.5,2.7],[7500,10000],'An A-type main-sequence star with a broad equator and bright poles.'],
  'Nova star':[[7500,12000],[.9,1.4],[18000,70000],'A white dwarf and a close donor. Follow the gas stream to the disk and watch for an expanding shell.'],
};
// The library, survey cards and debug generator share these names and readings.
const catalogueStageNotes={
  'Luminous blue variable':'An unstable blue star throws out two lobes of gas. A flash can illuminate old dust far beyond the lobes.',
  'R Coronae Borealis':'Carbon dust collects in front of this luminous star, hiding it at irregular intervals. Watch for the glow through the edges of the cloud.',
  'Orange dwarf':'K V. A cool amber star with long-lived dark spots and fine golden granulation.',
  'Yellow-white dwarf':'F V. A hotter, brighter relative of the Sun with a pale, finely mottled surface.',
  'Blue-white dwarf':'B V. A hot hydrogen-burning star with an intense blue-white glow. Look for its reflection in nearby dust.',
  'Blue main-sequence star':'O V. Intense ultraviolet light from this massive star can light up an entire emission nebula.',
  'White giant':'A III. Its temperature resembles a white main-sequence star, but its bright envelope has expanded.',
  'White supergiant':'A Ia. A vast luminous star with a restless envelope and strong stellar winds.',
  'Be star':'B Ve. Rapid rotation feeds a thin disk of hot gas around the equator. The gas produces emission lines.',
  'Symbiotic binary':'A white dwarf captures part of a red giant’s wind. Look for the glowing stream flowing back towards the dwarf.',
  Subgiant:'Hydrogen fusion has moved from the core to a shell. The star is starting to swell and cool.',
  'Red clump':'Helium now burns in the core. The star has settled into a smaller, steadier golden disk.',
  'Asymptotic giant':'A cool giant on the asymptotic giant branch (AGB). Huge convection cells drive material into a dusty wind.',
  'Mira variable':'This AGB star brightens and fades as it pulses. Fuel flows faster during a surge, but your ship also heats up more.',
  'Post-AGB star':'The exposed core heats up inside a veil of dust. Its light can escape in two broad beams before the gas lights up as a planetary nebula.',
  'Born-again giant':'A late helium flash swelled a dying star back to giant size. Look for fresh dust inside an older planetary nebula.',
  'Blue straggler':'An unusually hot, blue star among older neighbours. It may have gained mass from a companion or merged with one.',
  'Helium star':'Stripped of its hydrogen envelope, this hot star can light up the gas of an emission nebula.',
  'Cepheid variable':`The star changes size and brightness on a ${StellarPlasma.cepheidPeriod}-second cycle. Its survey signal follows the same rhythm.`,
  Hypergiant:'A huge, unstable yellow star. Bursts of mass loss leave shells of cooling gas. Some also have rings of dusty ejecta that you can prospect.',
};
for(const [type,stage] of Object.entries(Frontier.stellarStages)){
  const {radius,mass,temperature,planetary}=stage;
  const diameter=[planetary?.radius[0]??radius[0],radius[1]].map(r=>Math.round(r*1391410));
  catalogueStarReference[type]=[diameter,mass,[temperature[0],planetary?.temperature[1]??temperature[1]],catalogueStageNotes[type]];
}
const catalogueBodyReference={
  Rocky:[5500,15500,1,'A solid world dominated by rock.'],
  'Gas giant':[46000,155000,.24,'A large world with a deep gaseous envelope.'],
  'Barren / Airless':[750,8800,.69,'A cratered world with little or no atmosphere.'],
  'Ice world':[1300,9500,.55,'A cold body with a frozen surface.'],
  Desert:[4200,14000,.86,'A solid world with a dry, dust-dominated surface.'],
  'Ocean world':[8000,18000,.85,'A world dominated by a global ocean.'],
  'Toxic / Greenhouse':[5000,16800,.94,'A world with dense clouds or a chemically hostile atmosphere.'],
  'Volcanic / Magma':[2700,14500,1.04,'A world with active melting or large-scale volcanic resurfacing.'],
  'Anomalous / Ruin':[3600,14600,.81,'An in-game world with unusual geometric structures or a missing section.'],
  'Ice giant':[36000,58000,.26,'A giant with more heavy volatiles than a typical gas giant.'],
  'Iron world':[3300,12900,1.42,'A rocky planet with a high fraction of metallic material.'],
  'Ammonia ocean world':[7200,17200,.76,'A speculative cold world with ammonia-rich oceans.'],
  'Ammonia terrestrial world':[2600,12300,.69,'A speculative world with exposed continents and ammonia-rich seas.'],
  'Earthlike world':[8700,15600,.96,'A rocky world with oceans, exposed continents, and weather.'],
  'Asteroid / Proto-belt':[null,null,null,'An extended arc of natural rocky fragments.'],
  'Debris field':[null,null,null,'An extended group of fragments that can include artificial wreckage.'],
  'Rocky moon':[8,5900,.64,'A small natural satellite composed mainly of rock.'],
  'Ice moon':[8,5900,.37,'A natural satellite rich in frozen material.'],
  'Sub-Neptune':[18000,36000,.36,'A world between Earth and Neptune in size, wrapped in deep haze.'],
  'Eyeball world':[6400,16000,1,'A world with one side always lit: desert, a green ring of twilight, then ice.'],
  'Carbon world':[1700,17000,.88,'A world with more carbon than oxygen: graphite plains, tar seas and diamond ridges.'],
  'Asteroid moon':[8,300,.56,'A captured asteroid, too small to pull itself round.'],
  'Volcanic moon':[1200,5900,.77,'A moon kneaded by tides, with sulfur plains and constant eruptions.'],
  'Ocean moon':[420,5900,.43,'A moon with a sea under its cracked shell of ice.'],
  'Haze moon':[2200,5900,.44,'A cold moon with thick orange air and lakes of methane.'],
  'Two-faced moon':[700,5900,.41,'A moon with one half dark and the other bright.'],
  'Living moon':[2500,5900,.72,'A moon with open seas, clouds and life, warmed by its giant.'],
};

function catalogueReadings(star,body,kind){
  if(kind==='star'){
    const id=body.key?orbitalObjectId(star,body):star.id;
    return [body.diameterKm,body.mass,F.stellarTemperatureValue({...body,id})];
  }
  return [body.diameterKm,body.massEarth,null];
}

function catalogueEntries(){
  const collections=new Map();
  const add=(kind,type,star,object,readings=[])=>{
    const key=kind+'/'+type;
    const first=catalogueFirstDiscoveries.has(star.id);
    let entry=collections.get(key);
    const example={star,object,first};
    if(!entry)collections.set(key,entry={kind,type,count:0,example,first:new Map(),ranges:[]});
    entry.count++;
    if(first){
      entry.first.set(star.id,star);
      if(!entry.example.first)entry.example=example;
    }
    readings.forEach((value,i)=>{
      if(!Number.isFinite(value)||value<=0)return;
      const range=entry.ranges[i]??[value,value];
      entry.ranges[i]=[Math.min(value,range[0]),Math.max(value,range[1])];
    });
  };
  const surveyed=F.surveys(state);
  const known=new Set(surveyed);
  const investigated=new Set(state.investigated??[]);
  for(const id of surveyed){
    const record=F.recordAt(state.seed,id);
    if(!record)continue;
    const star=worldStore.surveyed(state.seed,record);
    if(['Binary black hole','Rogue system'].includes(star.type))add('star',star.type,star,star,[null,star.mass]);
    else for(const body of orbitalObjects(star).stars)add('star',body.type,star,body,catalogueReadings(star,body,'star'));
    const comet=FrontierComet(F,state.seed,star);
    if(comet)add('body',comet.type,star,comet,[comet.diameterKm]);
    for(const body of star.planets){
      add('body',body.type,star,body,catalogueReadings(star,body,'body'));
      if(body.life)add('life',body.life,star,body);
      for(const moon of body.moons??[]){
        add('moon',moon.type,star,moon,catalogueReadings(star,moon,'body'));
        if(moon.life)add('life',moon.life,star,moon);
      }
    }
    for(const signal of F.systemSignals(state.seed,star))if(investigated.has(signal.id))add('signal',signal.name,star,signal);
  }
  for(const [id,type] of Object.entries(state.deepScans??{})){
    const star=F.recordAt(state.seed,id);
    if(star&&!known.has(id))add('star',type,star,{type,name:systemName(star)+' A',remote:true});
  }
  for(const id of new Set([...state.visited,...surveyed])){
    const star=F.recordAt(state.seed,id);
    if(!star)continue;
    const {galaxy,sector}=F.address(id);
    const nebula=F.localNebula(state.seed,galaxy,sector,star);
    if(nebula)add('nebula',nebula.type,star,nebula);
  }
  return [...collections.values()].sort((a,b)=>a.type.localeCompare(b.type));
}

function catalogueReference(entry){
  if(entry.kind==='star'){
    const [diameter,mass,temperature,description]=catalogueStarReference[entry.type]??[];
    return {ranges:[diameter,mass,temperature],description,
      ingame:F.fuelCollectionMethod(entry.type)??'Identified through stellar surveys.'};
  }
  if(entry.type.endsWith(' comet'))return {ranges:[[1,28]],
    description:entry.type==='Active comet'?'A small icy body releasing gas and dust near its star.':'An icy nucleus in the outer system.',
    ingame:'Tune the prospecting scanner to identify volatiles and collect a sample locally.'};
  if(['body','moon'].includes(entry.kind)){
    const [min,max,density,description]=catalogueBodyReference[entry.type]??[];
    const deposits=F.planetTypes[entry.type]?.map((weight,i)=>weight?F.resources[i]:null).filter(Boolean);
    return {ranges:min?[[min,max],[(min/12742)**3*density*.74,(max/12742)**3*density*1.26]]:[],description,
      ingame:F.fuelCollectionMethod(entry.type)??(deposits?.length?'Survey deposits may include '+deposits.join(', ')+'.':'Recorded during an orbital survey.')};
  }
  if(entry.kind==='nebula')return {ranges:[],description:entry.example.object.detail,ingame:entry.example.object.effectsSummary};
  if(entry.kind==='life')return {ranges:[],description:'A category of biological activity.',ingame:F.lifeTypes[entry.type].description+'.'};
  return {ranges:[],description:'An expedition contact or anomaly.',ingame:entry.example.object.action+'.'};
}

function catalogueValue(value){
  return value<.001?value.toExponential(2):Number(value.toPrecision(4)).toLocaleString('en-US');
}
function catalogueRange(values,unit){
  if(!values)return '—';
  return catalogueValue(values[0])+(values[0]===values[1]?'':'–'+catalogueValue(values[1]))+' '+unit;
}

// Photographic stills cut from the event art, one for every signal and family of life.
const catalogueSignalPhotos=new Set(['wreck','cache','beacon','dust','echo','rescue','ruins','fossil','relay',
  'wr_collector','hh_probe','plerion_relay','life-microbial','life-complex','life-territorial']);
function catalogueSignalPhoto(signal){
  const name=signal.kind==='bio'?'life-'+String(signal.life).toLowerCase():signal.kind;
  return catalogueSignalPhotos.has(name)?'events/signal-'+name+'.jpg?v=1':signalPhotoSrc(signal);
}

const cataloguePreviews=new WeakMap();
const cataloguePreviewSizes=new WeakMap();
// A catalogue can contain dozens of unique shaders. Only compile a card
// when it approaches the viewport, including after a model finishes loading.
const visiblePreviews=new WeakSet();
const catalogueVisibility=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!isIntersecting){visiblePreviews.delete(target);continue;}
    visiblePreviews.add(target);
    const entry=cataloguePreviews.get(target);
    if(entry&&target.isConnected)cataloguePreview(target,entry);
  }
},{rootMargin:'96px 0px'});
const catalogueImageObserver=new ResizeObserver(entries=>{
  for(const {target} of entries){
    const entry=cataloguePreviews.get(target);
    if(entry&&target.isConnected)cataloguePreview(target,entry);
  }
});

// Model shaders and wreck art load on demand. Redraw the cards that first showed a stand-in.
addEventListener('space-models-ready',()=>{
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    document.querySelector('.debug-catalogue[open] canvas')?.dispatchEvent(new Event('debug-preview-resize'));
  for(const element of document.querySelectorAll('.catalogue-card canvas')){
    const entry=cataloguePreviews.get(element);
    if(!entry)continue;
    if(!F.stellarStages[entry.type]&&!/debris|belt|comet|black hole|quasar|nova star|red giant/i.test(entry.type)&&!SpaceWorlds.has(entry.example.object?.type))continue;
    cataloguePreviewSizes.delete(element);
    cataloguePreview(element,entry);
  }
});

addEventListener('nebula-art-ready',()=>{
  document.querySelector('.debug-catalogue[open] canvas')?.dispatchEvent(new Event('debug-preview-resize'));
  for(const element of document.querySelectorAll('.catalogue-card canvas')){
    const entry=cataloguePreviews.get(element);
    if(entry?.kind!=='nebula')continue;
    cataloguePreviewSizes.delete(element);
    cataloguePreview(element,entry);
  }
});

function cataloguePreview(element,entry){
  if(!visiblePreviews.has(element)||!element.clientWidth||!element.clientHeight)return;
  const size=element.clientWidth+'/'+element.clientHeight+'/'+devicePixelRatio;
  if(cataloguePreviewSizes.get(element)===size)return;
  cataloguePreviewSizes.set(element,size);
  const art=canvas(element);
  if(!art)return;
  const {ctx,width,height}=art,{star,object}=entry.example;
  const framing=entry.kind==='star'?SpaceWorlds.starFraming(object.type,1,object.lightEcho):1;
  const x=width/2,y=height/2,r=Math.min(width,height)*(object.type==='Wolf–Rayet'?.20:['Debris field','Asteroid / Proto-belt'].includes(object.type)&&object.key!=='disk'?.44:.29*framing);
  backdrop(ctx,width,height,40,star.id+'/'+entry.type);
  if(entry.kind==='star'&&F.binaryKinds[star.systemKind]&&object.key==='primary'){
    const layout=BinaryOrbits.layout(star,.2,true);
    const scale=Math.min(x*.94/layout.halfWidth,y*.94/layout.halfHeight);
    const draw=StellarGroups.drawBinary(star,layout.radii.map(radius=>radius*scale));
    draw(ctx,0,layout.screen(layout.at(0),x,y,scale));
    return;
  }
  if(object.key==='comet'){
    paintComet(ctx,x*.78,y,r*.54,object,star.id,-.28,0);
  }else if(entry.kind==='nebula'){
    paintNebulaCloud(ctx,object,x,y,r*1.55);
  }else{
    const type=object.type==='Ice moon'?'Ice world':object.type==='Rocky moon'?'Rocky':object.type;
    const compact=compactMotionType(type);
    const ejecta=entry.kind==='star'&&FrontierRings.hypergiantRing(object);
    const key=object.key?orbitalObjectId(star,object):entry.kind==='star'?star.id:object.name;
    if(compact)paintCompactMotion(ctx,x,y,type,compact==='nova'?star:key,0,r*1.7,blackHoleActive(star));
    else if(type==='Rogue system'){
      ctx.font='20px system-ui';ctx.textAlign='center';ctx.fillStyle='#b9c9de';ctx.fillText('◇',x,y);
    }else{
      if(entry.kind==='star'){
        StellarWeather.behind(ctx,x,y,r,object,0);
        const plasma=StellarPlasma.prepare(r,type,key,sheddingGiant(type,key));
        if(plasma){
          if(type==='Wolf–Rayet')paintWolfRayetLayers(ctx,x,y,r,stellarSurface(key,type),0);
          SpaceWorlds.shells(ctx,x,y,r,key,0,type);
          plasma(ctx,x,y,0);
          StellarWeather.front(ctx,x,y,r,object,0);
          if(ejecta)paintRings(ctx,x,y,r,'debris',true,key,type);
          return;
        }
        paintStellarCorona(ctx,x,y,r,type);
      }
      const surface=entry.kind==='star'?stellarSurface(key,type):null;
      if(surface&&surface.wolfRayet)paintStellarStreamers(ctx,x,y,r,F.classes[type],surface);
      paintBody(ctx,x,y,r,type,key,ejecta?'debris':object.rings);
      if(surface)paintStellarSurface(ctx,x,y,r,surface);
      if(F.stellarStages[type])paintStellarDetail(ctx,x,y,r,type,key);
      if(entry.kind==='star')StellarWeather.front(ctx,x,y,r,object,0);
      if(surface&&surface.wolfRayet)paintWolfRayetFlames(ctx,x,y,r,F.classes[type],surface,0);
    }
  }
}

function renderCatalogue(){
  catalogueImageObserver.disconnect();
  catalogueVisibility.disconnect();
  // Polls and focus changes refresh the records. Keep the generator mounted
  // so its preview, in-progress edits and keyboard focus survive those redraws.
  const catalogue=$('catalogue');
  let root=catalogue.querySelector('.catalogue-records');
  if(!root){
    catalogue.innerHTML='<header class="catalogue-heading"><h2>Expedition Catalogue</h2><p class="subtle">Surveyed objects, classified primaries, and first arrivals. Reference ranges are approximate; observed ranges come from your surveys.</p>'+
    '<p class="subtle"><a href="https://science.nasa.gov/universe/stars/types/" target="_blank" rel="noopener">NASA stellar types</a> · '+
    '<a href="https://science.nasa.gov/exoplanets/planet-types/" target="_blank" rel="noopener">NASA planet types</a></p></header><div class="catalogue-records"></div>';
    root=catalogue.lastElementChild;
  }
  const header=catalogue.querySelector('header');
  const panel=catalogue.querySelector('.debug-catalogue');
  if(F.debugMode(state)){
    if(!panel)debugCatalogue(catalogue,root);
  }else if(panel){
    catalogueDebugResize.disconnect();
    panel.remove();
  }
  header.querySelector('.catalogue-summary')?.remove();
  root.replaceChildren();
  const family=state.discoveries?.garden;
  if(family?.family){
    const row=document.createElement('p');
    row.className='catalogue-summary';
    row.textContent='First Garden · '+family.family+' · '+family.body+' · First recorded by you';
    root.append(row);
  }
  const entries=catalogueEntries();
  if(catalogueExploration){
    const summary=document.createElement('p');
    summary.className='catalogue-summary';
    summary.textContent=catalogueExploration.foundCount+' types recorded · '+catalogueExploration.totalPoints+
      ' exploration points · '+catalogueFirstDiscoveries.size+' first arrivals';
    header.append(summary);
  }
  if(!entries.length){
    const empty=document.createElement('p');empty.className='subtle';empty.textContent='Survey a system to start your catalogue.';root.append(empty);return;
  }
  for(const [kind,title] of [['star','Stars and compact objects'],['body','Planets and orbital bodies'],['moon','Moons'],['nebula','Nebulae'],['life','Life'],['signal','Investigated signals']]){
    const sectionEntries=entries.filter(entry=>entry.kind===kind);
    if(!sectionEntries.length)continue;
    const section=document.createElement('section');
    section.className='catalogue-group'+(kind==='signal'?' catalogue-signals':'');
    section.innerHTML='<h3>'+title+'</h3><div class="catalogue-grid"></div>';
    const grid=section.lastElementChild;
    root.append(section);
    for(const entry of sectionEntries){
      const reference=catalogueReference(entry),card=document.createElement('article');
      card.className='panel catalogue-card';
      card.innerHTML=(kind==='signal'?'<img alt="" width="640" height="360" loading="lazy" decoding="async">':'<canvas aria-hidden="true"></canvas>')+
        '<div class="catalogue-card-copy"><h4></h4><p class="catalogue-example"></p><p class="catalogue-credit"></p>'+
        '<p class="catalogue-description"></p><p class="catalogue-ingame"></p><dl></dl></div>';
      card.querySelector('h4').textContent=stellarDisplayType(entry.type);
      const {example}=entry;
      card.querySelector('.catalogue-example').textContent=(orbitalName(example.star,example.object.name)??entry.type)+' · '+systemName(example.star)+(example.object.remote?' · Deep Scan':'');
      if(kind==='star'&&entry.type!=='Rogue system'){
        const {star,object}=example;
        const code=object.key?.startsWith('companion-')
          ?F.stellarClassification({...object,id:orbitalObjectId(star,object)}):F.systemClassification(star);
        card.querySelector('.catalogue-example').textContent+=' · '+code;
      }
      const credit=card.querySelector('.catalogue-credit');
      if(entry.first.size){
        const names=[...entry.first.values()].map(systemName);
        if(names.length===1)credit.textContent='First arrival · '+names[0];
        else{
          const details=document.createElement('details'), summary=document.createElement('summary');
          summary.textContent='First arrival in '+names.length+' systems';
          details.append(summary);
          const list=document.createElement('ul');
          for(const name of names){
            const item=document.createElement('li');
            item.textContent=name;
            list.append(item);
          }
          details.append(list);
          credit.replaceWith(details);
          details.className='catalogue-credit';
        }
      }else credit.hidden=true;
      card.querySelector('.catalogue-description').textContent=reference.description??'';
      card.querySelector('.catalogue-ingame').textContent='FRONTIER · '+reference.ingame;
      const readings=[['Diameter','km'],['Mass',kind==='star'?'M☉':'M⊕'],['Temperature','K']];
      readings.forEach(([label,unit],i)=>{
        if(!reference.ranges[i]&&!entry.ranges[i])return;
        const row=document.createElement('div'),labelNode=document.createElement('dt'),data=document.createElement('dd');
        labelNode.textContent=label;
        data.textContent='Reference '+catalogueRange(reference.ranges[i],unit)+' · Found '+catalogueRange(entry.ranges[i],unit);
        row.append(labelNode,data);
        card.querySelector('dl').append(row);
      });
      grid.append(card);
      if(kind==='signal')card.querySelector('img').src=catalogueSignalPhoto(example.object);
      else{
        const preview=card.querySelector('canvas');
        cataloguePreviews.set(preview,entry);
        catalogueVisibility.observe(preview);
        catalogueImageObserver.observe(preview);
      }
    }
  }
}

function debugCatalogue(catalogue,records){
  const panel=document.createElement('details');
  panel.className='panel debug-catalogue';
  panel.innerHTML='<summary>Debug Catalogue</summary><div class="debug-catalogue-layout"><form>'+
    '<label>Object group<select name="group"><option value="star">Star or compact object</option><option value="body">Planet or orbital body</option><option value="moon">Moon</option></select></label>'+
    '<label>Object type<select name="type"></select></label><div class="debug-catalogue-properties"></div>'+
    '<label>Generation seed<input name="seed" type="number" min="0" max="999999999" value="1" required></label>'+
    '<button type="submit">Generate</button> <button type="button" class="debug-reroll">Random seed</button>'+
    '</form><div class="debug-catalogue-viewport"><canvas aria-label="Generated object preview" role="img"></canvas><span class="preview-fps" title="Preview redraws per second, up to 30. Individual effects can update less often." hidden></span><p role="status"></p></div></div>';
  records.before(panel);
  const form=panel.querySelector('form'), field=name=>form.elements.namedItem(name);
  const surface=panel.querySelector('canvas'),status=panel.querySelector('[role=status]');
  const choices=panel.querySelector('.debug-catalogue-properties');
  const meter=panel.querySelector('.preview-fps');
  const eclipseTypes=['Yellow dwarf','Orange dwarf','Red dwarf','Yellow-white dwarf','White star'];
  const starTypes=[...Object.keys(catalogueStarReference).filter(type=>type!=='Rogue system'),'Close binary','Eclipsing binary','Stellar nursery','Light echo','Jetting protostar','Binary neutron stars',...Object.values(F.binaryKinds),'Light-Eater','Mirror-Flare Pulsar'];
  // Show only clouds the selected object can host. A nursery and a
  // born-again giant are already embedded in their respective clouds.
  const stageHosts={
    'Blue main-sequence star':['Emission'],'Helium star':['Emission'],'Luminous blue variable':['Emission'],
    'Blue giant':['Emission','Reflection'],'Wolf–Rayet':['Wolf–Rayet wind bubble','Emission'],
    'Blue-white dwarf':['Reflection'],'Be star':['Reflection'],
    'Red dwarf':['Dark'],Protostar:['Molecular cloud','Dark','Reflection'],
    'Jetting protostar':['Herbig–Haro jet nursery','Molecular cloud'],
    'White dwarf':['Planetary'],'Post-AGB star':['Planetary'],
    'Neutron star':['Supernova remnant'],'Black hole':['Supernova remnant'],
    Pulsar:['Pulsar wind plerion','Supernova remnant'],Magnetar:['Supernova remnant','Pulsar wind plerion'],
  };
  const hostLabel=cloud=>['Emission','Reflection','Dark','Planetary'].includes(cloud)?cloud+' nebula':cloud;
  const bodyTypes=Object.keys(catalogueBodyReference);
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let sample,frame;
  const options=(select,values)=>select.replaceChildren(...values.map(value=>
    new Option(value==='Black hole'?'Inactive black hole':value,value)));
  const property=(name,label,values,random=true)=>{
    const row=document.createElement('label'),select=document.createElement('select');
    select.name=name;
    options(select,random?['Random',...values]:values);
    row.append(label,select);
    choices.append(row);
  };
  function configureTypes(){
    options(field('type'),field('group').value==='star'?starTypes:bodyTypes.filter(type=>type.endsWith(' moon')===(field('group').value==='moon')));
    configureProperties();
  }
  function configureProperties(){
    const type=field('type').value;
    choices.replaceChildren();
    if(Object.values(F.binaryKinds).includes(type)){
      property('playback','Orbit',['Live','Fast orbit','Closest approach','Farthest apart'],false);
      field('playback').onchange=generate;
      generate();
      return;
    }
    if(field('group').value==='body'&&!['Debris field','Asteroid / Proto-belt'].includes(type)){
      property('rings','Ring width',['No rings','Narrow','Broad']);
      property('material','Innermost ring material',Object.keys(ringMaterials));
    }
    if(['Gas giant','Brown dwarf'].includes(type))property('eye','Storm eye',['Present','Absent']);
    if(type==='Gas giant')property('gas','Palette',['Warm tan','Reddish brown','Blue grey','Pale yellow','Pink','Purple','Green','Pink and blue','Green and purple','Light blue','Red and green','Deep blue','Bright green','Deep purple']);
    if(type==='Ice giant')property('ice','Palette',['Pale cyan','Deep blue','Turquoise']);
    if(type==='Ocean world')property('ocean','Ocean color',oceanPalettes.map(palette=>palette.name));
    if(isOceanArt(type))property('clouds','Cloud cover',['Clear','Scattered','Nearly overcast']);
    if(type.startsWith('Ammonia'))property('ammonia','Surface tone',['Standard','Brown']);
    if(type==='Anomalous / Ruin')property('ruin','Landform',['hexagon','circle','missing chunk']);
    if(compactMotionType(type)==='disk'&&type!=='Black hole')property('diskColor','Accretion disk color',Object.keys(accretionDiskPalettes));
    if(type==='Close binary'||type==='Eclipsing binary'){
      const componentTypes=type==='Eclipsing binary'?eclipseTypes:starTypes.filter(type=>Object.hasOwn(flareActivity,type));
      property('primaryType','Primary star',componentTypes);
      property('secondaryType','Companion star',componentTypes);
      field('primaryType').value=type==='Eclipsing binary'?'Yellow dwarf':'Blue supergiant';
      field('secondaryType').value=type==='Eclipsing binary'?'Orange dwarf':'Blue supergiant';
      field('primaryType').onchange=generate;
      field('secondaryType').onchange=generate;
    }
    if(type==='Stellar nursery'){
      property('clusterSize','Protostars',['3','4']);
      field('clusterSize').onchange=generate;
    }
    if(type==='Light echo'){
      property('echoHost','Illuminating star',['Luminous blue variable','Hypergiant'],false);
      field('echoHost').onchange=generate;
      property('reflector','Hidden wreck',['Present','Absent']);
      field('reflector').onchange=generate;
    }
    if(type==='Hypergiant'||type==='Luminous blue variable'){
      property('echo','Light echo',['Present','Absent']);
      field('echo').onchange=generate;
    }
    if(type==='Nova star'||type==='Symbiotic binary'){
      property('donorType','Gas donor',type==='Symbiotic binary'?F.symbioticDonorTypes:['Red dwarf','Orange dwarf','Subgiant','Red giant','Brown dwarf']);
      field('donorType').onchange=generate;
    }
    if(compactMotionType(type)==='polar')property('polarVariant','Jet color',polarPaletteNames);
    if(type==='Magnetar')property('polarVariant','Ring color',magnetarPaletteNames);
    if(type==='Binary neutron stars'){
      property('primaryColor','Primary jet color',polarPaletteNames);
      property('secondaryColor','Companion jet color',polarPaletteNames);
      for(const [key,label,value] of [['primaryType','Primary star','Neutron star'],['secondaryType','Companion star','Pulsar']]){
        property(key,label,['Neutron star','Pulsar']);
        field(key).value=value;
        field(key).onchange=generate;
      }
    }
    if(stageHosts[type]){
      property('environment','Setting',['Clear space',...stageHosts[type].map(hostLabel)],false);
      field('environment').onchange=generate;
    }
    if(type==='Hypergiant'){
      property('disk','Ejecta rings',['Present','Absent']);
      field('disk').onchange=generate;
    }
    if(field('group').value==='star'&&!F.stellarStages[type]&&!compactMotionType(type)&&
        !['Close binary','Eclipsing binary','Stellar nursery','Light echo','Thorne–Żytkow object','Brown dwarf','Jetting protostar','Binary neutron stars','Light-Eater','Mirror-Flare Pulsar'].includes(type)){
      property('disk','Stellar disk',['No disk','Dusty debris disk','Asteroid belt']);
    }
    if(sheddingOdds[type]&&!F.stellarStages[type])property('shedding','Outer layers',['Shedding','Stable']);
    const rings=field('rings'),material=field('material');
    if(rings)rings.onchange=()=>{material.disabled=rings.value==='No rings';};
    generate();
  }
  function generate(){
    if(!form.reportValidity())return;
    const type=field('type').value,group=field('group').value,seed=Number(field('seed').value);
    const binaryKind=Object.keys(F.binaryKinds).find(k=>F.binaryKinds[k]===type);
    const selected=name=>field(name)?.disabled||field(name)?.value==='Random'?null:field(name)?.value;
    const choice=Object.fromEntries(['rings','material','eye','gas','ice','ocean','clouds','ammonia','ruin','diskColor','disk'].map(name=>[name,selected(name)]));
    const gasIndex=choice.gas?[...field('gas').options].findIndex(option=>option.value===choice.gas)-1:null;
    for(let i=0;i<4096;i++){
      const id='debug-catalogue/'+(gasIndex===null?'':'gas-'+gasIndex+'/')+seed+'/'+i;
      const name=id+'/body';
      const ringRoll=F.random(name+'/ring');
      const rings=choice.rings==='No rings'?null:choice.rings==='Broad'?'broad':choice.rings==='Narrow'?'faint':
        choice.material?'broad':ringRoll<(F.ringOdds[type]??0)?(ringRoll<.18?'broad':'faint'):null;
      if(choice.rings==='No rings'&&visiblePlanetRings(null,name,type))continue;
      if(choice.material&&ringComposition(rings,name,type)[0]!==choice.material)continue;
      if(choice.eye&&(F.random((group==='star'?id:name)+'/cloud/eye')<(type==='Brown dwarf'?.29:.38))!==(choice.eye==='Present'))continue;
      if(choice.ice&&Math.floor(F.random(name+'/cloud/palette')*3)!==['Pale cyan','Deep blue','Turquoise'].indexOf(choice.ice))continue;
      if(choice.ocean&&oceanPalette(name).name!==choice.ocean)continue;
      const coverage=choice.clouds?oceanCloudCoverage(name):0;
      if(choice.clouds&&(coverage===0?'Clear':coverage>=.9?'Nearly overcast':'Scattered')!==choice.clouds)continue;
      if(choice.ammonia&&rollAmmoniaTone(name)!==(choice.ammonia==='Brown'))continue;
      if(choice.ruin&&anomalyLandform(name)!==choice.ruin)continue;
      const ringed=type==='Hypergiant'
        ?choice.disk?choice.disk==='Present':FrontierRings.hypergiantRing({id,type})
        :choice.disk==='Dusty debris disk'||(!choice.disk&&field('disk')&&F.random(id+'/disk')<.12);
      const disk=ringed?'debris':null;
      const star=binaryKind?F.binaryExample(binaryKind,id):{id,type:type==='Close binary'?'Blue supergiant':type,planets:[],companions:[],disk};
      if(type==='Nova star'&&selected('donorType'))star.donorType=selected('donorType');
      if(type==='Symbiotic binary'){
        const donors=F.symbioticDonorTypes;
        star.donorType=selected('donorType')??donors[Math.floor(F.random(id+'/wind-donor')*donors.length)];
      }
      if(type==='Stellar nursery'){
        const count=Number(selected('clusterSize'))||(F.random(id+'/count')<.5?3:4);
        Object.assign(star,{type:'Protostar',nebulaHost:'Molecular cloud',systemKind:'stellar_nursery',
          companions:Array.from({length:count-1},()=>({type:'Protostar'}))});
      }
      if(type==='Light echo')Object.assign(star,{type:selected('echoHost'),lightEcho:true,
        previewWreck:selected('reflector')?selected('reflector')==='Present':F.random(id+'/echo-wreck-v1')<.25});
      if(type==='Luminous blue variable'||type==='Hypergiant'){
        star.lightEcho=selected('echo')?selected('echo')==='Present':F.random(id+'/echo')<.3;
      }
      const host=type==='Born-again giant'?'Planetary':stageHosts[type]?.find(cloud=>hostLabel(cloud)===selected('environment'));
      if(host)star.nebulaHost=host;
      if(choice.disk==='Asteroid belt')Object.assign(star,{disk:'asteroid-belt',diskRadiusAu:30});
      const envelope=selected('shedding');
      if(envelope)star.shedding=envelope==='Shedding';
      if(type==='Close binary'||type==='Eclipsing binary'){
        const componentTypes=type==='Eclipsing binary'?eclipseTypes:starTypes.filter(type=>Object.hasOwn(flareActivity,type));
        const componentType=slot=>selected(slot)??componentTypes[
          Math.floor(F.random(id+'/binary-type/'+slot)*componentTypes.length)];
        const primaryType=componentType('primaryType');
        const secondaryType=componentType('secondaryType');
        const diameterFor=(type,slot)=>{
          const [min,max]=catalogueStarReference[type][0];
          return min+(max-min)*(.25+.35*F.random(id+'/binary/'+slot));
        };
        const diameterKm=diameterFor(primaryType,'primary');
        const companionDiameter=diameterFor(secondaryType,'companion');
        const eclipse=type==='Eclipsing binary';
        Object.assign(star,{type:primaryType,systemKind:eclipse?'eclipsing_binary':'close_binary',diameterKm,
          binarySeparationAu:(diameterKm+companionDiameter)*(eclipse?1.55:.5)/149597870.7,
          companions:[{type:secondaryType,diameterKm:companionDiameter}]});
      }
      if(type==='Supermassive black hole')star.companions.push({type:'Blue giant'});
      if(type==='Jetting protostar')Object.assign(star,{type:'Protostar',jetProtostar:true,disk:'protoplanetary',diskRadiusAu:250});
      if(compactMotionType(type)==='polar'||type==='Magnetar')star.polarVariant=selected('polarVariant');
      if(type==='Binary neutron stars'){
        const component=slot=>selected(slot)??(F.random(id+'/neutron-pair/'+slot)<.5?'Neutron star':'Pulsar');
        Object.assign(star,{type:component('primaryType'),systemKind:'double_neutron_star',polarVariant:selected('primaryColor'),
          companions:[{type:component('secondaryType'),polarVariant:selected('secondaryColor')}]});
      }
      const object=group==='star'?{...star,key:'primary'}:{name,type,rings};
      sample={star,object,palette:accretionDiskPalettes[choice.diskColor]};
      if(binaryKind)sample.object.previewOrbit=selected('playback');
      const materials=group==='body'?ringComposition(visiblePlanetRings(rings,name,type),name,type):[];
      const readings=[];
      if(group==='star'){
        const donor=F.novaDonor(star),temperature=F.stellarTemperatureValue(star);
        readings.push(F.systemClassification(star));
        if(binaryKind)readings.push(BinaryOrbits.elements(star));
        if(star.outerPeriodDays)readings.push('Outer '+BinaryOrbits.elements(star,true));
        if(type==='Hypergiant'&&star.disk)readings.push('Dusty ejecta rings');
        if(star.lightEcho)readings.push(type==='Light echo'?star.type:'Light echo');
        if(star.previewWreck)readings.push('Hidden wreck');
        if(type==='Eclipsing binary')readings.push(F.eclipsePeriod(star)+' s orbit');
        if(type==='Stellar nursery')readings.push((1+star.companions.length)+' protostars');
        if(type==='Cepheid variable')readings.push(StellarPlasma.cepheidPeriod+' s cycle');
        if(donor)readings.push('Donor '+donor.type+' ('+donor.mass+' M☉)');
        if(temperature)readings.push(temperature.toLocaleString('en-US')+' K');
      }
      if(star.nebulaHost)readings.push(star.nebulaHost+' nebula');
      status.textContent=[stellarDisplayType(type),...(['Close binary','Eclipsing binary','Binary neutron stars'].includes(type)?[star.type+' + '+star.companions[0].type]:[]),...readings,'Seed '+seed,...materials].join(' · ');
      render();
      return;
    }
    sample=null;
    status.textContent='That combination is rare. Try another seed or loosen one property.';
    render();
  }
  function render(){
    cancelAnimationFrame(frame);
    meter.hidden=true;
    if(!panel.open||catalogue.hidden||!panel.isConnected)return;
    const art=canvas(surface);
    if(!art||!sample)return;
    const animate=({ctx,width,height},draw)=>{
      const background=document.createElement('canvas');
      background.width=surface.width;
      background.height=surface.height;
      background.getContext('2d').drawImage(surface,0,0);
      const due=stellarCadence();
      let since=0,count=0;
      const tick=time=>{
        if(!panel.open||catalogue.hidden||!panel.isConnected)return;
        if(due(time)){
          ctx.drawImage(background,0,0,width,height);
          draw(time/1000);
          // Count completed redraws, not browser callbacks or the time spent
          // waiting for an inactive tab. Never force a GPU sync for the meter.
          const now=performance.now();
          if(!since||now-since>2500){since=now;count=0;}
          else{
            ++count;
            if(now-since>=1200){
              meter.textContent=Math.round(1000*count/(now-since))+' FPS';
              meter.hidden=false;
              since=now;count=0;
            }
          }
        }
        if(!motion.matches)frame=requestAnimationFrame(tick);
      };
      tick(performance.now());
    };
    backdrop(art.ctx,art.width,art.height,125,sample.star.id);
    if(sample.star.nebulaHost){
      const {id,nebulaHost:type}=sample.star;
      const cloud={...F.nebulaTypes.find(t=>t.name===type),name:id+'/'+type,type,aspect:.82,rotation:F.random(id+'/tilt')*Math.PI};
      paintNebulaCloud(art.ctx,cloud,art.width/2,art.height/2,Math.max(art.width,art.height)*.48,.46);
    }
    if(sample.object.type==='Mirror-Flare Pulsar'){
      const draw=time=>FrontierOddities.mirror(art.ctx,art.width,art.height,time);
      if(motion.matches)draw(0);
      else animate(art,draw);
    }else paintFocusedOrbitalObject(art,sample.star,sample.object,animate,sample.palette);
  }
  form.onsubmit=event=>{event.preventDefault();generate();};
  field('group').onchange=configureTypes;
  field('type').onchange=configureProperties;
  panel.querySelector('.debug-reroll').onclick=()=>{
    field('seed').value=Math.floor(Math.random()*1e9);
    generate();
  };
  panel.ontoggle=()=>{
    if(panel.open){if(field('type').options.length)render();else configureTypes();}
    else cancelAnimationFrame(frame);
  };
  catalogueDebugResize.observe(surface);
  surface.addEventListener('debug-preview-resize',render);
}

const catalogueDebugResize=new ResizeObserver(entries=>{
  for(const {target} of entries)target.dispatchEvent(new Event('debug-preview-resize'));
});
