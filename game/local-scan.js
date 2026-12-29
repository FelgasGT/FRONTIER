'use strict';

function contactYield(row){
  const {reward,value}=FrontierPorts.contactProfile(row);
  return reward+(value?' · '+formatMorrows(value)+' at port':'');
}

// Port and receiver consult the same appraisal. The server prices and clears
// this list atomically on sale. Exploration progress is a separate record.
function dataArchive(atPort=false,docked=false){
  const {offers,reports,charts,total}=FrontierPorts.surveySale(state);
  const log=ExpeditionUI.log();
  if(!total)return log+'<section class="data-archive"><h3>No unsold data</h3><p>Survey a system, decode a transmission or investigate a research contact to collect data.</p></section>';
  const list=[...reports].reverse().map(report=>{
    const location=F.recordAt(state.seed,report.source);
    return '<li><span>'+portEscape(report.title)+'</span><span>'+portEscape(systemName(location))+'</span><b>'+formatMorrows(report.value)+'</b></li>';
  }).join('');
  const sell=atPort?'<button class="primary" data-port-command="port-survey-sale"'+(docked?'':' disabled')+'>'+(docked?'Sell all data':'Dock to sell')+'</button>':
    state.portDock?'<button class="rx-main" data-rx="data-port">Open port services →</button>':'';
  return log+'<section class="data-archive"><header><div><small>Unsold data</small><h3>'+formatMorrows(total)+'</h3></div>'+sell+'</header>'+
    '<p>'+(atPort?(docked?'Transfer the records below to receive payment.':'Dock here to sell these records.'):
      'Sell at a station or settlement under Data.')+' Unsold records are lost if your ship is destroyed.</p>'+
    '<ul>'+(offers.length?'<li><span>System charts</span><span>'+offers.length+' surveyed</span><b>'+formatMorrows(charts)+'</b></li>':'')+list+'</ul></section>';
}

function contactLocation(row){
  const site=row.displaySite??row.site;
  if(row.area==='field')return site+' · '+(row.bodyType==='Debris field'?'Debris field':'Asteroid belt');
  if(row.area==='moon')return site+' · '+row.bodyType;
  if(row.area==='planet')return site+' · '+(Frontier.giantBody(row.bodyType)?'Upper atmosphere':row.bodyType);
  return site;
}

function contactAction(row){
  if(row.id==='patrol'&&!row.tracked&&!state.battle)return 'Track patrol';
  if(EncounterFlight.supports(row))return {rescue:'Approach capsule',wreck:'Approach wreck',derelict:'Approach derelict'}[row.kind];
  return row.action;
}
function contactDescription(row){
  if(row.pending)return 'The capsule is open. Decide where to bring the survivors.';
  if(row.detail)return row.detail;
  if(EncounterFlight.supports(row))return row.kind==='rescue'?
    'An emergency beacon is still transmitting. Fly up to the capsule and secure it to check for survivors.':
    'The hull is drifting. Bring your bow alongside and match speed to attach the salvage winch.';
  if(row.life==='Territorial')return 'Defensive behavior detected. Send a remote probe with 1 optical glass.';
  if(row.life==='Microbial')return Frontier.giantBody(row.bodyType)?
    'Trace organics in the cloud deck. Track the echo to isolate a sample.':
    'A patch of microscopic life is returning the probe pulse. Track the echo to isolate a sample.';
  if(row.life)return 'Several distinct life signs move together. Follow the returning pulse.';
  if(row.area==='field'){
    const description={
      cache:'A metal case is lodged in a tumbling rock. Triangulate its position before extracting the cargo.',
      relay:'A relay has lost its antenna array. Triangulate the central chassis to recover working parts.',
      beacon:'A beacon transmits only when its host rock turns toward you. Reconstruct the missing sequence.',
      fossil:'The scanner detects stellar material trapped inside an ancient fragment. Reconstruct its spectrum.',
      dust:'A filament of dust winds between the fragments against their motion. Reconstruct the pattern.'
    }[row.kind];
    if(description)return description;
  }
  if(row.area==='planet'&&Frontier.giantBody(row.bodyType)){
    if(row.kind==='cache')return 'A cargo container is drifting between cloud bands. Use probes to pinpoint its position.';
    if(row.kind==='wreck')return 'A broken hull is descending into the clouds. Triangulate the return to recover salvage.';
  }
  if(row.kind==='wreck')return row.bodyKey?
    'A debris trail ends at a broken hull. Triangulate the strongest return to recover salvage.':
    'Hull fragments are drifting together. Triangulate the source and check for salvage.';
  return ({
    cache:'A dense pocket of manufactured material lies under the surface. Locate the buried cargo with probes.',
    beacon:'A transmitter is cycling through a damaged message. Reconstruct the missing sequence.',
    rescue:'An emergency capsule is broadcasting a weak reply. Locate it and check for survivors.',
    ruins:'The remains of an observatory are still transmitting. Reconstruct the signal to recover its data.',
    dust:'The dust scatters a repeating pattern. Reconstruct the sequence to identify its source.',
    echo:'A delayed copy of your scan is arriving from empty space. Reconstruct the distorted return.',
    fossil:'A fragment of ancient stellar material retains a coherent signal. Recover its pattern.',
    relay:'A relay is drifting without power. Use probes to locate its intact components.',
    wr_collector:'The remains of a wind collector are still hot. Use probes to find its core.',
    hh_probe:'A probe is still gathering data in the jet. Reconstruct its last transmission.',
    plerion_relay:'A dead relay is repeating the pulsar’s signal. Recover the carrier pattern.',
    patrol:'A hostile formation is moving through the system. Check its defenses before engaging.',
    maw:'The scanner keeps finding a heartbeat at the empty center of the system.',
    front:'Open the operations briefing to see who controls this sector and how to get involved.',
    cartographer:'An unlit vessel has followed your route home. Check the latest entry in the signal log.',
    faint:'A weak carrier is buried in the background noise. Tune both peaks to identify the source, then investigate the contacts that appear here.'
  })[row.kind]||'Follow this return to investigate its source.';
}

const LocalScan=(()=>{
  let selectedId=null,resolved=[];
  const profile=FrontierPorts.contactProfile;
  const esc=v=>portEscape(String(v));
  function reset(ids=[]){
    resolved=ids;
    if(ids.length){selectedId=ids[0];return;}
    const focus=orbitalFocus?.id===state.location?orbitalFocus.key:null;
    selectedId=orbitalSignal?.id||systemScan().find(row=>focus&&row.bodyKey===focus)?.id;
  }
  function preview(row){
    const location=contactLocation(row);
    const image=row.bodyKey&&row.area!=='field'&&row.source==='local';
    const action=row.id==='faint'||row.id.startsWith('clue-')&&row.area!=='space'
      ?row.action:row.pending?'Answer rescue call':row.area==='field'?'Inspect in field':row.area==='moon'?'Inspect on moon':row.bodyKey?'Inspect on planet':'Inspect contact';
    const analyze=(row.source==='local'&&!row.pending)||EncounterFlight.supports(row)||
      row.id==='patrol'&&!row.tracked&&!state.battle||['front','derelict','observer'].includes(row.id)||
      row.id.startsWith('clue-')&&row.area==='space';
    const block=analyze&&signalActionError(row);
    const buttons='<button data-rx="inspect" data-key="'+esc(row.id)+'"'+(analyze?'':' class="rx-main"')+'>'+esc(action)+
      ' <span aria-hidden="true">→</span></button>'+(analyze?'<button class="rx-main" data-rx="analyze" data-key="'+esc(row.id)+'"'+
        (block?' disabled title="'+esc(block)+'"':'')+'>'+esc(contactAction(row))+'</button>':'');
    const frame=image?'<img src="'+catalogueSignalPhoto(row)+'" alt="">':
      '<canvas width="640" height="340" data-contact-art="'+esc(row.id)+'" aria-hidden="true"></canvas>';
    return '<div class="scan-plate'+(image?' surface':'')+'">'+frame+'<span aria-hidden="true"></span></div>'+
      '<div class="scan-target-copy"><small>'+esc(profile(row).group)+' · '+esc(location)+'</small><h3>'+esc(row.name)+'</h3>'+
      '<p>'+esc(contactDescription(row))+'</p>'+
      (row.id==='faint'?'':'<div class="scan-reward">'+esc(contactYield(row))+'</div>')+
      (block?'<p role="status">'+esc(block)+'</p>':'')+'</div>'+
      '<div class="scan-target-actions">'+buttons+'</div>';
  }
  function show(dialog,id){
    const rows=systemScan(),row=rows.find(item=>item.id===id);
    if(!row)return;
    selectedId=id;
    for(const button of dialog.querySelectorAll('[data-rx="contact"]'))
      button.setAttribute('aria-pressed',String(button.dataset.key===id));
    const panel=dialog.querySelector('.scan-target');
    panel.innerHTML=preview(row);
    paintContactArt(panel,rows);
  }
  function screen(){
    const local=F.originFor(state),name=esc(systemName(local));
    const scanned=surveyedAt(local.id),rows=systemScan();
    const remote=selected!==local.id&&spectrumControl.find();
    const remoteLink=remote?'<div class="rx-remote">Nav target · '+esc(systemName(F.recordAt(state.seed,selected)))+
      '<button data-rx="survey">Spectral survey ↗</button></div>':'';
    const start='<section class="rx-local">'+remoteLink;
    if(!scanned||!rows.length)return start+'<div class="rx-clear"><div class="rx-scope-icon" aria-hidden="true"></div>'+
      '<small>'+name+'</small><h3>'+(scanned?'No unresolved contacts':'System scan required')+'</h3>'+
      '<p>'+(scanned?'Listen for transmissions beyond this system.':'Tune the local spectrum to reveal planets, moons and nearby objects.')+'</p>'+
      (scanned?'<button class="rx-main" data-rx="tab" data-key="scope">Listen at long range →</button>':
        '<button class="rx-main" data-rx="tune-local">Tune system spectrum →</button>')+'</div></section>';
    const groups=['Unresolved','Rescue','Salvage','Signals','Research','Security','Investigations'].map(group=>
      [group,rows.filter(r=>profile(r).group===group)]);
    const found=rows.filter(r=>resolved.includes(r.id));
    const result=found.length?'<div role="status" class="scan-resolved"><strong>Signal resolved</strong> '+found.length+
      (found.length===1?' source identified':' sources identified')+' · Select a contact to investigate.</div>':'';
    const selectedRow=rows.find(row=>row.id===selectedId)||rows.find(r=>r.pending)||groups.find(([,items])=>items.length)[1][0];
    const list=groups.map(([group,items])=>items.length?
      '<h4>'+group+'<span>'+items.length+'</span></h4>'+items.map(row=>{
        const art=row.bodyKey&&row.area!=='field'&&row.source==='local'?'<img alt="" src="'+catalogueSignalPhoto(row)+'">':contactThumb(row);
        return '<button data-rx="contact" data-key="'+esc(row.id)+'" aria-pressed="'+(selectedRow===row)+'">'+art+
          '<span><strong>'+esc(row.name)+'</strong><span>'+esc(contactLocation(row))+'</span></span>'+
          (resolved.includes(row.id)?'<b class="scan-new">NEW</b>':'<i aria-hidden="true">›</i>')+'</button>';
      }).join(''):'').join('');
    return start+result+'<div class="scan-split"><div class="scan-sources">'+list+'</div><div class="scan-target" aria-live="polite">'+
      preview(selectedRow)+'</div></div></section>';
  }
  function paint(dialog){
    paintContactArt(dialog,systemScan());
    dialog.querySelector('[data-rx="contact"][aria-pressed="true"]')?.scrollIntoView({block:'nearest'});
  }
  function survey(local){
    if(local&&(selected!==state.location||orbitalPhoto||!spectrumControl.find())){
      selected=state.location;
      orbitalMenu=orbitalSignal=orbitalFocus=orbitalPhoto=puzzle=null;
      renderChart();
    }
    const control=spectrumControl.find();
    if(control)spectrumControl.go(control);
  }
  return {screen,paint,show,survey,reset};
})();
