'use strict';
// Personal narrative unlocks derive only from saved, completed investigations.
// This layer never changes the universe, economy, or player save.
const FrontierDossiers = (() => {
  const engine=typeof module==='object'?require('./engine'):Frontier;
  const factions = [
    ['Vane-Krupp Logistics','Rust-orange freighters, refinery leases and corporate toll gates. Their public promise: fuel where you need it. Independent captains read the fine print.'],
    ['The Iron Reavers','Welded salvage hulls and brutal boarding crews. Relay cores fetch unusually high prices in their scrap markets. Nobody agrees why.'],
    ['The Fold','Crystalline silhouettes and signals that refuse to resolve into ordinary geometry. Their origin remains unconfirmed.'],
    ['The Meridian Drift','Cold-running ships, absent transponders and abandoned listening posts. Follow the evidence; do not broadcast your conclusions.']
  ];
  const chapters = [
    ['MD-01 · The Clean Erasure','Investigate a wreck signal.', 'A recovered recorder ends with a deliberate blank. No transponder, no destination. One surviving phrase: “a quiet star”.'],
    ['MD-02 · Cold Coordinates','Survey three non-depot systems and investigate a cache.', 'A cache contains radiator maintenance figures and coordinates stripped from their reference frame. Someone planned to wait a very long time in the dark.'],
    ['MD-03 · Wake in the Noise','Investigate a gravitational echo.', 'The echo shares a repeating interval with the damaged recorder. Your console marks it as a possible artificial wake. This is a lead, not proof of an intergalactic drive.']
  ];
  function progress(state, systems) {
    const surveyed=new Set(state.surveyed || state.visited || []);
    const done=new Set(state.investigated || []);
    const signals=systems.filter(s=>surveyed.has(s.id)).flatMap(s=>engine.systemSignals(state.seed,s)).filter(s=>done.has(s.id));
    const kinds=new Set(signals.map(s=>s.kind));
    const count=systems.filter(s=>surveyed.has(s.id)&&!s.depot).length;
    const conditions=[kinds.has('wreck'),count>=3&&kinds.has('cache'),kinds.has('echo')];
    let unlocked=0;
    while(unlocked<conditions.length&&conditions[unlocked])unlocked++;
    return {unlocked,count,chapters:chapters.map((c,i)=>({title:c[0],objective:c[1],text:i<unlocked?c[2]:null,available:i<=unlocked}))};
  }
  function render(state, systems) {
    const p=progress(state,systems);
    return '<section class="panel"><div class="eyebrow">Personal exploration dossier</div><h2>The quiet star</h2><p>Meridian Drift field notes · '+p.unlocked+'/3 fragments recovered. Completed investigations unlock these story fragments automatically, including earlier discoveries. No faction reputation or material reward is attached.</p><div class="mission-grid">'+p.chapters.map((c,i)=>'<article class="mission-card"><h3>'+c.title+'</h3><p class="subtle">'+(i<p.unlocked?'Recovered':c.available?'Lead available':'Encrypted · recover the preceding fragment')+'</p><p>'+ (c.text || (c.available?c.objective:'Contents withheld.'))+'</p></article>').join('')+'</div><p class="subtle">This opening thread ends at the third fragment. Further Drift missions are not available yet.</p></section>';
  }
  function library() {return '<article class="panel"><h2>Factions of the frontier</h2><p class="subtle">Public intelligence · rumors are not verified findings. Faction diplomacy and faction-specific missions are not active yet.</p><dl class="library-rows">'+factions.map(f=>'<div><dt>'+f[0]+'</dt><dd>'+f[1]+'</dd></div>').join('')+'</dl></article>';}
  const api={progress,render,library};
  if(typeof module!=='undefined')module.exports=api;
  return api;
})();
