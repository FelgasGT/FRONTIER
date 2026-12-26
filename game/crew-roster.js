'use strict';
// A single manifest for the ship and port. Station names come from
// the same watch as the animated decks, including manual assignments.
const CrewRoster=(()=>{
  const C=FrontierCrew;
  const esc=value=>portEscape(value);
  function identity(m){
    const job=C.ROLES[m.role]?.name||'Mercenary';
    return `<div class="roll-person">
      <img width="46" height="46" alt="" src="${C.portrait(m)}">
      <div><strong title="${esc(C.displayName(m))}">${esc(m.nick)}</strong>
      <small>${job} · Lv ${m.level}</small></div></div>`;
  }
  function bonus(m){
    if(m.kind==='merc')return 'Wing support in combat and mining';
    return C.ROLES[m.role].line(m.level);
  }
  const gunLabel=gun=>(gun.kind==='weapon'?'Turret ':'Forward ')+(gun.point+1)+' · '+gun.weapon.name;
  function berthName(slot){
    const m=slot.member;
    const job=slot.gun?gunLabel(slot.gun):slot.base?C.ROLES[slot.base.role].name:'Optional';
    return job+' · '+(m?m.nick+' L'+m.level:'Open');
  }
  function options(slots,selected){
    // Empty optional berths are interchangeable. Offer just the first one.
    const empty=slots.find(slot=>!slot.member);
    return slots.filter(slot=>slot.member||slot===empty).map(slot=>`<option value="${slot.index}"${slot.index===selected?' selected':''}>${esc(berthName(slot))}</option>`).join('');
  }
  function row(s,m,station,reserve,rooms,slot){
    const merc=m.kind==='merc',hurt=C.injured(m),repair=m.downUntil>Date.now();
    const id=esc(m.id),nick=esc(m.nick),role=C.ROLES[m.role]?.name;
    const cmd=(type,label,attr='')=>`<button data-crew-cmd="${type}" data-id="${id}" ${attr}>${label}</button>`;
    const place=merc?m.ship.name:reserve?'In reserve':station.room;
    const location=merc?C.MERC_SHIPS[m.ship.cls].name:reserve?'Off ship':rooms.get(place);
    const mount=slot?.gun;
    const warning=repair?'Repairs until '+new Date(m.downUntil).toLocaleTimeString():hurt?C.injuryText(m):'';
    const inactive=reserve||hurt?.serious||repair;
    const effect=inactive?'Bonus inactive':bonus(m);
    let actions='';
    if(!reserve&&!merc&&!station.off){
      actions+=`<label>Post <select aria-label="Post for ${nick}">
        <option value="">Automatic</option>${[...rooms].map(([title,deck])=>
          `<option value="${esc(title)}"${station.manual&&title===place?' selected':''}>${esc(deck+' · '+title)}</option>`).join('')}
        </select>${cmd('ship-watch','Assign')}</label>`;
    }
    const seats=reserve?C.assignable(s,m):[];
    if(seats.length){
      const target=C.suggested(s,m)??seats.find(b=>b.member?.included)??seats.at(-1);
      actions+=`<label>Berth <select aria-label="Berth for ${nick}">${options(seats,target.index)}</select>
        ${cmd('crew-board','Bring aboard')}</label>`;
    }
    if(slot&&!m.test){
      const possible=C.crewAshore(s).filter(a=>C.compatible(slot,a));
      if(possible.length)actions+=`<label>Relief <select aria-label="Replacement for ${nick}">${possible.map(a=>
        `<option value="${esc(a.id)}">${esc(a.nick)} · ${C.ROLES[a.role].name} L${a.level}</option>`).join('')}</select>
        ${cmd('crew-board','Swap','data-berth="'+slot.index+'"')}</label>`;
      if(!m.included)actions+=cmd('crew-reserve',slot.base?'Restore '+esc(slot.base.nick):'Move to reserve');
    }
    if(!m.test){
      if(hurt)actions+=cmd('crew-heal','Infirmary · '+formatMorrows(C.healCost(m)),s.portDock?'':'disabled title="Dock at a port first"');
      actions+=cmd('crew-rename','Rename','data-nick="'+nick+'"');
      if(!m.clan&&s.clan){
        const reason=C.clanQuote(s,m,Date.now(),Frontier.debugMode(s));
        actions+=cmd('crew-clan','Sign to clan',reason?'disabled title="'+esc(reason)+'"':'');
      }
      if(!m.included)actions+=cmd('crew-dismiss','Dismiss','class="roll-dismiss" data-name="'+esc(C.displayName(m))+'"');
    }
    const contract=m.test?'Test crew':merc?formatMorrows(C.wage(m))+' / week':m.included?'Included':'Hired';
    const detail=m.test?'Debug only':m.level>=C.MAX_LEVEL?'Max level':m.xp+' / '+C.xpFor(m.level+1)+' XP';
    return `<details class="roll-entry">
      <summary aria-label="Change ${nick}, ${role||'mercenary'}">
        ${identity(m)}
        <div class="roll-place">${esc(place)}<small>${esc(location)}</small></div>
        <div class="roll-effect">${mount?'<strong>'+esc(gunLabel(mount))+'</strong> · ':''}${esc(effect)}${warning?'<small class="roll-warning">'+esc(warning)+'</small>':''}</div>
        <span class="roll-contract">${contract}</span><span class="roll-change">Change</span>
      </summary>
      <div class="roll-edit"><div><strong>${esc(C.displayName(m))}</strong> · ${detail}${m.clan?' · '+esc(m.clanName):''}
        ${inactive?' · '+esc(bonus(m)):''}${station?' · '+esc(station.duty):''}</div>
        <div class="roll-controls">${actions}</div></div></details>`;
  }
  function list(s,port=false){
    const frame=Frontier.logistics.hulls[s.hull??0];
    const slots=C.manifest(s),aboard=C.crewAboard(s),reserve=C.crewAshore(s),merc=C.mercAny(s);
    const watch=new Map(ShipWatch.roster(s).map(w=>[w.id,w]));
    const rooms=new Map(ShipWatch.rooms(s).map(r=>[r.title,'Deck '+(r.floor+1)]));
    const essential=slots.filter(b=>b.base).map(b=>b.member);
    const optional=aboard.filter(m=>!essential.includes(m));
    const extra=slots.length-essential.length;
    const manning=C.manning(s);
    const group=(title,people,capacity=people.length,waiting=false)=>{
      if(!capacity)return '';
      return `<section class="roll-group"><h3>${title} <span>${people.length}${waiting?'':' / '+capacity}</span></h3>
        ${people.map(m=>row(s,m,watch.get(m.id),waiting,rooms,slots.find(b=>b.member===m))).join('')}
        ${capacity>people.length?'<div class="roll-free">'+(capacity-people.length)+' open · Support crew</div>':''}</section>`;
    };
    return `<section class="duty-roll">
      <header><div><h2>${esc(s.shipName||frame.name)} · Crew</h2>
      <small>${slots.length?(aboard.length+1)+' / '+(slots.length+1)+' aboard including you at the helm':'Single-seat craft · You fly solo'}</small></div>
      ${port?'':s.portDock?'<button data-crew-shop>Hire at port</button>':'<small>Dock at a port to hire crew</small>'}</header>
      ${manning.missing?'<div class="roll-warning">'+manning.missing+' essential off duty · −'+Math.round(manning.penalty*100)+'% thrust, capacitor recharge and automatic turret damage</div>':''}
      ${group('Essential',essential)}${group('Optional',optional,extra)}
      ${merc?group('Wingman',[merc]):''}
      ${group('Reserve',reserve,reserve.length,true)}</section>`;
  }
  function hiring(s,star,site,docked){
    const offers=C.offers(s,star,site);
    const rows=offers.map(m=>{
      const merc=m.kind==='merc',choices=merc?[]:C.assignable(s,m);
      const picked=merc?null:C.suggested(s,m);
      const reason=!docked?'Dock first':C.hireQuote(s,m,picked?.index??choices[0]?.index);
      const ask=choices.length&&!picked;
      return `<div class="roll-offer">
        ${identity(m)}<div class="roll-effect">${esc(bonus(m))}</div>
        <div>${choices.length?`<select aria-label="Berth for ${esc(m.nick)}" data-hire-seat>
          ${ask?'<option value="" selected disabled>Choose replacement</option>':''}
          ${options(choices,picked?.index)}</select>`:''}
        ${reason?'<small data-blocked>'+esc(reason)+'</small>':''}</div>
        <button data-port-command="crew-hire" data-offer="${esc(m.id)}"${ask||reason?' disabled':''}>
          ${merc?'Contract':'Hire'} · ${formatMorrows(C.fee(m))}${merc?' / wk':''}</button></div>`;
    });
    return `<div class="duty-roll"><div class="roll-note">${docked?'Choose an open berth or a crewmate to relieve. Replaced hires move to reserve.':'Dock to hire crew.'} Mercenaries alone charge weekly.</div>
      <section class="roll-group"><h3>Available today <span>${offers.length}</span></h3>
      ${rows.join('')||'<div class="roll-free">No more offers today.</div>'}</section></div>
      ${list(s,true)}`;
  }
  return {list,hiring};
})();
