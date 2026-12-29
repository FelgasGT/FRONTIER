'use strict';
const ExpeditionUI=(()=>{
  // Project the flight recorder's recent fixes, including uncharted signal sites.
  function trace(trip){
    const fixes=trip.route;
    if(fixes.length<2)return '';
    const x=fixes.map(p=>p.x),y=fixes.map(p=>p.y);
    const cx=(Math.min(...x)+Math.max(...x))/2,cy=(Math.min(...y)+Math.max(...y))/2;
    const scale=Math.min(208/(Math.max(...x)-Math.min(...x)||1),66/(Math.max(...y)-Math.min(...y)||1));
    const points=fixes.map(p=>[+(118+(p.x-cx)*scale).toFixed(1),+(42+(p.y-cy)*scale).toFixed(1)]);
    return '<svg class="exp-route" viewBox="0 0 236 84" role="img" aria-label="Recent flight path">'+
      '<polyline points="'+points.join(' ')+'" stroke="currentColor" fill="none" stroke-width="1.25"/>'+
      points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(i===points.length-1?4:2.3)+
        '" fill="'+(i===points.length-1?'#99ffdb':fixes[i].id?'currentColor':'#d391ff')+'" stroke="#110f0b"><title>'+
        (fixes[i].id?portEscape(passengerStop(state,fixes[i].id)):'Uncharted signal')+'</title></circle>').join('')+'</svg>';
  }
  function card(trip,live,expand){
    const name=id=>portEscape(passengerStop(state,id));
    const title=live?'Expedition underway':trip.lost?'Ship lost':'Expedition report';
    const stats=[['Distance',trip.ly.toLocaleString(undefined,{maximumFractionDigits:1})+' ly'],['Jumps',trip.jumps],
      ['First visits',trip.newSystems],['Rare finds',trip.rare],['New charts',trip.charts],['Reports',trip.reports]];
    return '<details class="exp-log"'+(expand?' open':'')+'><summary><span>'+title+'</span><strong>'+
      name(trip.from)+' → '+(live&&state.interstice?'Uncharted':name(trip.to||state.location))+'</strong><span>'+
      formatMorrows(trip.value)+(trip.lost?' lost':' recorded')+'</span></summary>'+
      '<div class="exp-path">'+trace(trip)+'<dl>'+stats.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl></div>'+
      (trip.highlights.length?'<ol>'+trip.highlights.map(h=>'<li><span>'+portEscape(h.title)+'</span><small>'+
        (h.id?name(h.id):'Uncharted')+(h.value?' · '+formatMorrows(h.value):'')+'</small></li>').join('')+'</ol>':'')+
      '<div class="exp-caption">'+(trip.lost?'Unsold records were destroyed. Your chart still records the places you visited.':
        'Appraisal for this expedition. Sell unsold data at a station or settlement.')+'</div></details>';
  }
  function log(){
    return (state.expedition?card(state.expedition,true,true):'')+(state.lastExpedition?card(state.lastExpedition,false,!state.expedition):'');
  }
  function arrival(){
    if(!state.lastExpedition||state.expedition||state.lastExpedition.lost||state.lastExpedition.to!==state.location)return '';
    return card(state.lastExpedition,false,true)+'<button data-port-tab="archive">Review data for sale →</button>';
  }
  function homecoming(){
    // Homebases have no representative. Present the same record as port arrivals.
    const landing=$('landing-dialog');
    const show=()=>{if((state.home?.docked||state.clanDocked)&&!state.expedition&&state.lastExpedition)ReceiverUI.open('archive');};
    if(landing?.open)landing.addEventListener('close',show,{once:true});else show();
  }
  return {log,arrival,homecoming};
})();
