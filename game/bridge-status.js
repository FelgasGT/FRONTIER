'use strict';

// The watch display shares the shipyard's hull and engine variant. Armour
// thickness is fitted plating. The chart only tracks damage to the whole hull.
const BridgeStatus=(()=>{
  const faces=['front','right','rear','left'];
  const checks=new WeakMap();

  function read(s,fit=Frontier.modules.stats(s)){
    const frame=Frontier.logistics.hulls[s.hull??0];
    const name=s.home?.ships?.find(ship=>ship.id===s.activeShip)?.name||s.shipName||frame.name;
    const hp=Math.max(0,Math.round(s.hullHP??fit.hull));
    const damage=WatchUI.hullAlert(s);
    const alert=hp<=fit.hull*.25?'Hull critical':fit.draw>fit.supply?'Overload':
      damage?damage.split(' · ')[0].replace(' needs service',' service'):hp<fit.hull?'Hull damage':'';
    const plate=faces.map(key=>fit.hullArmor[key]);
    return {name,src:shipOverheadArt(s),plate,arc:fit.shield?fit.shieldArc:0,
      hull:[hp,fit.hull],power:[fit.draw,fit.supply],crew:[1+FrontierCrew.crewAboard(s).length,FrontierCrew.staffing(s).max],
      alert,damage};
  }

  function schematic({src,plate,arc}){
    const armor=plate.map((type,i)=>faces[i]+' '+type).join(', ');
    const summary='Plating · '+armor+' · '+(arc?arc+'° shield coverage':'No shield fitted');
    const arcs=plate.map((type,i)=>
      '<path transform="rotate('+i*90+' 60 60)" stroke-width="'+({light:2,standard:3.5,heavy:5.5}[type])+
      '" d="M31.75 16.35A52 52 0 0 1 88.25 16.35"/>').join('');
    const shield=arc?'<circle class="bridge-shield" cx="60" cy="60" r="58" pathLength="360" stroke-dasharray="'+arc+
      ' '+(360-arc)+'" transform="rotate('+(-90-arc/2)+' 60 60)"/>':'';
    return '<div class="bridge-schematic" role="img" aria-label="'+summary+'" title="'+summary+'">'+
      '<img src="'+src+'" alt="" draggable="false">'+
      '<svg viewBox="0 0 120 120" fill="none" aria-hidden="true">'+
      '<path class="bridge-fiducials" d="M15 15l7 7m76 76 7 7M15 105l7-7m76-76 7-7"/>'+
      arcs+shield+'</svg></div>';
  }

  function contents(d){
    const heading=d.alert||'Ship status';
    const reading=(key,label)=>{
      const [current,max]=d[key];
      const warn=(key==='hull'&&current<max)||(key==='power'&&current>max);
      return '<div class="bridge-meter'+(warn?' is-low':'')+'"><dt>'+label+'</dt><dd>'+current+'<span> / </span>'+max+'</dd></div>';
    };
    return schematic(d)+'<div class="bridge-diagnostics">'+
      '<div class="bridge-condition'+(d.alert?' has-alert':'')+'" title="'+portEscape(d.damage||heading)+'">'+portEscape(heading)+'</div>'+
      '<strong title="'+portEscape(d.name)+'">'+portEscape(d.name)+'</strong><dl>'+
      reading('hull','Hull')+reading('power','Power')+reading('crew','Crew')+'</dl></div>';
  }

  function markup(s,fit){
    return '<div class="bridge-status" role="group" aria-label="Ship status">'+contents(read(s,fit))+'</div>';
  }

  function refresh(s,fit){
    const node=document.querySelector('.bridge-status');
    if(!node)return;
    const now=performance.now(),last=checks.get(node);
    if(last&&now-last.at<350&&s===last.subject)return;
    const data=read(s,fit),signature=JSON.stringify(data);
    if(signature!==last?.signature)node.innerHTML=contents(data);
    checks.set(node,{at:now,subject:s,signature});
  }
  return {markup,refresh};
})();
