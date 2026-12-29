'use strict';

const FlightPractice = (() => {
  const byId = id => document.getElementById(id);
  // Every hull, smallest first within each maker.
  const ships = Frontier.logistics.hulls.map((hull,i) => hull ? i : -1).filter(i => i >= 0)
    .sort((a,b) => { const [x,y] = [a,b].map(i => Frontier.logistics.hulls[i]), makers = ['ironworks','halcyon','krupp','meridian']; return makers.indexOf(x.faction)-makers.indexOf(y.faction) || x.sizeClass-y.sizeClass || a-b; });
  let selected;

  function pilot() {
    if (selected) return structuredClone(selected);
    const s = Frontier.create();
    Frontier.logistics.init(s);
    Object.assign(s,Frontier.logistics.newShip('practice',Number(byId('sim-hull')?.value || 0)));
    Frontier.modules.sync(s);
    return s;
  }

  // Embedded events fly in the main simulator, with the selected loadout,
  // full-size cockpit and deck monitor. Standalone practice uses the same path.
  function fight(id, ambush) {
    if (window.frameElement?.id === 'event-practice') {
      window.frameElement.dispatchEvent(new CustomEvent('practice-contact', {detail:{lab:'combat',kind:id,ambush}}));
      return;
    }
    if (ShipCombat.active) return;
    const options = {state:pilot(), scene:{}, practice:'spar'};
    if (id === 'maw') Object.assign(options, {enemy:'Fauna', enemyClass:'maw'});
    else if (id === 'front' || id === 'relief') {
      options.operation = {side:id === 'relief' ? 'escort' : 0, sides:['vane_krupp','freehold'], scores:[0,0], winner:-1, zone:'Borderlands'};
    } else if (id === 'patrol-alien') options.enemy = 'Alien';
    else if (id === 'patrol-pirate') options.enemy = 'Pirate';
    else if (id === 'ambush' && ['wreck','relay','cache'].includes(ambush?.kind)) {
      options.enemy = 'Pirate';
      options.ambush = {kind:ambush.kind, signal:'sim/' + Math.random(), name:ambush.name, site:ambush.site};
    } else return;
    ShipCombat.open(options);
  }

  function approach(row, onArrive) {
    if (typeof onArrive !== 'function' || !EncounterFlight.supports(row)) return;
    if (window.frameElement?.id === 'event-practice') {
      window.frameElement.dispatchEvent(new CustomEvent('practice-contact', {detail:{lab:'approach',row,onArrive}}));
      return;
    }
    if (!ShipCombat.active) ShipCombat.open({state:pilot(), scene:{}, practice:'spar', approach:{row,onArrive}});
  }

  function install() {
    const F = Frontier, course = byId('sim-course'), fleet = byId('practice-fleet');
    for (const [category,title] of Object.entries({space_station:'Orbital stations',populated_world:'Colonies',planetary_outpost:'Planetary outposts',lunar_site:'Lunar sites'})) {
      const group = document.createElement('optgroup');
      group.label = title;
      for (const [id,[name,kind]] of Object.entries(F.siteDefinitions)) {
        if (kind === category) group.append(new Option(name,id));
      }
      if (category === 'populated_world') group.append(new Option('Large settlement · Metropolis','metropolis'));
      course.append(group);
    }
    // Any surface pad can be flown on any world. Stations have no ground, and the metropolis covers its own.
    const world = byId('sim-world');
    world.append(new Option('Default',''),...FrontierLanding.worlds.map(name => new Option(name)));
    const surveyOption = new Option('Surface exploration · Three sites','survey');
    course.append(surveyOption);
    const onGround = () => {
      const survey = course.value === 'survey';
      world.disabled = !survey && ['space_station',undefined].includes(F.siteDefinitions[course.value]?.[1]);
      for (const opt of world.options) opt.disabled = survey && !!opt.value && !FrontierSurface.eligible({type:opt.value});
      if (world.selectedOptions[0]?.disabled) world.value = '';
      byId('sim-land').textContent = survey ? 'Explore' : 'Land';
      byId('sim-depart').disabled = survey;
      if (byId('sim-patrol')) byId('sim-patrol').disabled = survey;
    };
    course.addEventListener('change',onGround);
    onGround();
    function launch(departing) {
      if (course.value === 'survey') {
        const ship = pilot(), planet = {name:'Meridian I',type:world.value || 'Desert'};
        const system = {id:'practice',name:'Meridian',planets:[planet]};
        FrontierLanding.open(FrontierSurface.course(ship,system,'body-0'),ship);
        return;
      }
      const largeSettlement = course.value === 'metropolis';
      const subtype = largeSettlement ? 'core_world' : course.value;
      const [name,category] = F.siteDefinitions[subtype];
      const site = {name:largeSettlement?'Metropolis':name,category,subtype,largeSettlement,id:'practice/'+course.value};
      // A patrol to practise against: the port takes that faction's colours and its ships fly outside.
      const patrol = byId('sim-patrol')?.value;
      if (patrol) site.ownerFaction = patrol;
      const where = FrontierLanding.courseAt(site,{id:'practice',planets:[]});
      where.practice = true;
      if (!world.disabled && world.value) where.world = world.value;
      FrontierLanding.open(where,pilot(),{departing});
    }
    byId('sim-land').onclick = () => launch(false);
    byId('sim-depart').onclick = () => launch(true);
    if (!fleet) {
      for (const i of ships) byId('sim-hull').append(new Option(F.logistics.hulls[i].name+' · '+F.logistics.hulls[i].className,i));
      byId('sim-hull').value = '0';
      return;
    }
    const combat = byId('combat-practice'), events = byId('event-practice');
    function syncFrame() {
      const picker = events.contentDocument?.getElementById('sim-hull');
      if (picker && selected) picker.value = selected.hull ?? 0;
    }
    events.onload = syncFrame;
    // The events frame runs in isolation. Only no-save practice actions can be launched here.
    events.addEventListener('practice-contact', e => {
      if (events.hidden || e.target !== events) return;
      const {lab,kind} = e.detail || {};
      if (lab === 'combat') fight(kind,e.detail.ambush);
      if (lab === 'approach') {
        const source = events.contentDocument;
        approach(e.detail.row, () => {
          if (!events.hidden && events.contentDocument === source) e.detail.onArrive();
        });
      }
      if (lab === 'radio' && Object.hasOwn(Radio.kinds,kind)) ReceiverUI.sample(kind);
      if (lab === 'discovery' && Object.hasOwn(Discoveries.names,kind)) DiscoveryUI.sample(kind);
    });
    for (const i of ships) {
      const h = F.logistics.hulls[i], button = document.createElement('button');
      button.value = i;
      button.innerHTML = '<img alt="" loading="lazy" src="'+hullSprite(h.id)+'"><span>'+h.name+'<small>'+h.className+' · '+h.role+'</small></span>';
      button.onclick = () => {
        const input = combat.querySelector('[data-load="hull"]');
        if (input.value === button.value) return;
        input.value = button.value;
        input.dispatchEvent(new Event('change'));
      };
      fleet.append(button);
    }
    combat.addEventListener('practice-ship', e => {
      selected = e.detail;
      for (const button of fleet.children) button.setAttribute('aria-pressed', Number(button.value) === (selected.hull ?? 0));
      syncFrame();
    });
    const tabs = document.querySelectorAll('[data-practice]');
    for (const tab of tabs) tab.onclick = () => {
      for (const item of tabs) {
        item.setAttribute('aria-pressed',item === tab);
        byId(item.dataset.practice).hidden = item !== tab;
      }
      if (!events.hidden && !events.hasAttribute('src')) events.src = 'event-simulator.html?embedded';
      if (tab.dataset.practice === 'sound-practice') ShipCombat.renderSoundLab(byId('sound-practice'));
    };
  }
  return {install,pilot,fight,approach};
})();
