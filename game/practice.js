'use strict';

const FlightPractice = (() => {
  const byId = id => document.getElementById(id);
  // The Fleet Carrier (5) is sim and debug only for now.
  const ships = [0,3,2,4,5];
  let selected;

  function pilot() {
    if (selected) return structuredClone(selected);
    const s = Frontier.create();
    Frontier.logistics.init(s);
    s.hull = Number(byId('sim-hull').value);
    s.assembly = Frontier.modules.presetAssembly(s.hull);
    s.layout = null;
    Frontier.modules.sync(s);
    return s;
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
    function launch(departing) {
      const largeSettlement = course.value === 'metropolis';
      const subtype = largeSettlement ? 'core_world' : course.value;
      const [name,category] = F.siteDefinitions[subtype];
      const site = {name:largeSettlement?'Metropolis':name,category,subtype,largeSettlement,id:'practice/'+course.value};
      // A patrol to practise against: the port takes that faction's colours and its ships fly outside.
      const patrol = byId('sim-patrol')?.value;
      if (patrol) site.ownerFaction = patrol;
      const where = FrontierLanding.courseAt(site,{id:'practice',planets:[]});
      where.practice = true;
      FrontierLanding.open(where,pilot(),{departing});
    }
    byId('sim-land').onclick = () => launch(false);
    byId('sim-depart').onclick = () => launch(true);
    if (!fleet) {
      for (const i of ships) byId('sim-hull').append(new Option(F.logistics.hulls[i].name,i));
      return;
    }
    const combat = byId('combat-practice'), events = byId('event-practice');
    function syncFrame() {
      const picker = events.contentDocument?.getElementById('sim-hull');
      if (picker && selected) picker.value = selected.hull ?? 0;
    }
    events.onload = syncFrame;
    for (const i of ships) {
      const h = F.logistics.hulls[i], button = document.createElement('button');
      button.value = i;
      const art = h.id === 'pathfinder' ? 'pathfinder-relief' : h.fixedEngine ? h.id : h.id+'-standard';
      button.innerHTML = '<img alt="" src="fitting-'+art+'.webp"><span>'+h.name+'<small>'+h.role+'</small></span>';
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
  return {install,pilot};
})();
