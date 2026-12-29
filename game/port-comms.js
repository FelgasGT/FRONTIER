'use strict';

const FrontierPortComms = (() => {
  // Row-major order in the 3 × 3 portrait sheet.
  const people=[
    ['Iona Voss','Traffic controller','I have your transponder on the board, pilot. What are you here for?'],
    ['Rafe Serrano','Settlement foreman','Just caught me between shifts. What do you need from the pit?'],
    ['Mina Sato','Commodities broker','Welcome, Captain. Buying today, or shall we take a look at your manifest?'],
    ['Niko Bell','Port liaison','You’re coming through clear. Looking for a job or a place to put down?'],
    ['Hal Mercer','Refinery chief','Give me a second to cut the compressor feed. There. What can I do for you?'],
    ['Ada Keane','Growers’ agent','You’ve reached the growers’ desk. How much room have you got in that hold?'],
    ['Marek Vale','Port commissioner','Your ship is on the register. What business brings you here?'],
    ['Dev Mehta','Supply coordinator','Good to hear another voice. Are you carrying supplies or looking for work?'],
    ['Finn Ward','Salvage broker','I’ll take a look at the cargo. You can spare me the story of where it came from.'],
  ].map(([name,role,greeting],portrait)=>({name,role,greeting,portrait}));
  const conversations=new Map();
  const rosters={
    fuel_depot:[0,3,7],trade_concourse:[2,6,3],orbital_foundry:[4,2,8],
    strip_mine:[1,4],cryo_refinery:[4,7],lunar_refinery:[4,8],
    smuggler_den:[8,3],freeport:[8,3,2],reaver_bastion:[8],deep_drydock:[8,4],
    research_dome:[7,6],agri_world:[5,5,7],core_world:[6,2,7],
    frontier_colony:[3,5,7],lunar_settlement:[3,6,7],
  };
  function representative(site) {
    if(site.id==='0:0:0/fuel_depot')return people[0];
    if(site.id==='0:0:1/strip_mine/Eos II')return people[1];
    const pool=rosters[site.subtype]??[0,3,6];
    return people[pool[Math.floor(Frontier.random(site.id+'/representative')*pool.length)]];
  }

  function say(id,text,kind='speech') {
    const thread=conversations.get(id)??[];
    if(thread.at(-1)?.text===text&&thread.at(-1)?.kind===kind)return;
    conversations.delete(id);
    conversations.set(id,[...thread.slice(-15),{text,kind}]);
    if(conversations.size>32)conversations.delete(conversations.keys().next().value);
  }

  function hello(site,standing,docked) {
    if(conversations.has(site.id))return;
    if(standing<=-25)say(site.id,'Your transponder is flagged. I can show you the port board, but the port will refuse service.');
    else if(docked)say(site.id,'You’re on the pad, pilot. What do you need?');
    else say(site.id,representative(site).greeting);
  }

  function briefing(site,tab,{docked=false,offers=0,arrivals=0}={}) {
    const lines={
      missions:arrivals?'I’ve got arrivals on your manifest. We can sign them off here.':
        offers?offers+' passenger '+(offers===1?'job is':'jobs are')+' on the board. Check the destination and cabin requirement before you commit.':
        'The passenger board is quiet right now. I can still check an active manifest.',
      bounties:'I can put a marked patrol on your chart. Bring back confirmation and I’ll release the bounty.',
      archive:docked?'I can authenticate the records aboard your ship. Review the appraisal before you sell.':'I can quote a price over comms. Bring your ship in to complete the transfer.',
      trading:'These are our current prices in Morrows. Stock is what we can spare. Demand is what we’ll take off your hands.',
      freight:'If you’re running ships out of your homebase here, I can file a freight manifest. Set your buy ceiling and sell floor before dispatch.',
      crew:'One signing fee for ship’s crew. Mercenaries bring their own ship and charge by the week.',
      service:docked?'Stay on the pad. I can put in a service request at the price on the board.':
        'Request clearance first. Fuel and maintenance crews work from the pad.',
    };
    say(site.id,lines[tab]);
  }

  const acknowledgements={
    'port-trade':{buy:'Cargo released. Here’s the receipt.',sell:'Delivery counted. Payment cleared.'},
    'port-passenger-accept':'Your passengers are on the manifest. I’ve logged the destination.',
    'port-passenger-stop':'Stop logged. Keep the passengers aboard until their destination.',
    'port-passenger-complete':'Everyone is accounted for. The payout has cleared.',
    'port-bounty':'I’ve updated the patrol board.',
    'port-freight-dispatch':'Manifest filed with dispatch.',
    'port-survey-sale':'Records verified. The Morrows are in your account.',
    'port-maintenance':'The service crew has signed off the job.',
    'port-dock':'Contact confirmed. Welcome aboard.',
    'crew-hire':'Contract stamped. They are on their way to your airlock.',
    'crew-dismiss':'Noted. They will find another berth.',
    'port-undock':'You’re released. Safe flight, pilot.',
  };

  function result(command,accepted,detail) {
    const line=acknowledgements[command.type];
    if(accepted){
      if(line)say(command.site,typeof line==='string'?line:line[command.side]);
      if(detail)say(command.site,detail,'receipt');
    }else{
      say(command.site,'I couldn’t clear that request.');
      if(detail)say(command.site,detail,'error');
    }
  }

  function render(site) {
    const person=representative(site),portrait=document.getElementById('port-portrait');
    portrait.style.backgroundPosition=(person.portrait%3)*50+'% '+Math.floor(person.portrait/3)*50+'%';
    document.getElementById('port-representative-name').textContent=person.name;
    document.getElementById('port-representative-role').textContent=person.role;
    const list=document.getElementById('port-transcript');
    if(list.dataset.site!==site.id){
      list.textContent='';
      list.dataset.site=site.id;
      delete list.dataset.thread;
    }
    const thread=conversations.get(site.id)??[],serialized=JSON.stringify(thread);
    if(list.dataset.thread===serialized)return;
    list.dataset.thread=serialized;
    const lines=thread.map(({kind,text})=>{
      const li=document.createElement('li');
      li.className='port-line port-line-'+kind;
      if(kind!=='speech'){
        const heading=document.createElement('strong');
        heading.textContent=kind==='receipt'?'Port receipt':'Request declined';
        li.append(heading);
      }
      const message=document.createElement('span');
      message.textContent=text;
      li.append(message);
      return li;
    });
    list.replaceChildren(...lines);
    list.scrollTop=list.scrollHeight;
  }
  return {representative,hello,briefing,say,result,render};
})();
