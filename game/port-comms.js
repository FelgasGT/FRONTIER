'use strict';

const FrontierPortComms = (() => {
  const people=[
    {name:'Iona Voss',role:'Traffic controller',portrait:0},
    {name:'Rafe Serrano',role:'Settlement foreman',portrait:1},
    {name:'Mina Sato',role:'Commodities broker',portrait:2},
    {name:'Niko Bell',role:'Port liaison',portrait:3},
  ];
  const conversations=new Map();

  function representative(site,profile) {
    if(site.subtype==='fuel_depot')return people[0];
    if(site.subtype==='strip_mine'||(site.category!=='space_station'&&profile.focus==='Mining'))return people[1];
    if(site.subtype==='trade_concourse'||site.subtype==='orbital_foundry')return people[2];
    return people[site.category==='space_station'?(Frontier.random(site.id+'/representative')<.5?0:2):3];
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
    else if(site.category==='space_station')say(site.id,'I have your transponder on the board, pilot. What are you here for?');
    else say(site.id,'You’ve reached the settlement office. Tell me what you need and I’ll see what we have.');
  }

  function briefing(site,tab,{docked=false,offers=0,arrivals=0}={}) {
    const lines={
      missions:arrivals?'I’ve got arrivals on your manifest. We can sign them off here.':
        offers?offers+' passenger '+(offers===1?'job is':'jobs are')+' on the board. Check the destination and cabin requirement before you commit.':
        'The passenger board is quiet right now. I can still check an active manifest.',
      bounties:'I can put a marked patrol on your chart. Bring back confirmation and I’ll release the bounty.',
      trading:'These are our current prices in Morrows. Stock is what we can spare. Demand is what we’ll take off your hands.',
      freight:'If you’re running ships out of your homebase here, I can file a freight manifest. Set your buy ceiling and sell floor before dispatch.',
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
    'port-survey-sale':'Survey archive received. Your account has been credited.',
    'port-maintenance':'The service crew has signed off the job.',
    'port-dock':'Contact confirmed. Welcome aboard.',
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

  function render(site,profile) {
    const person=representative(site,profile),portrait=document.getElementById('port-portrait');
    portrait.dataset.model=person.portrait;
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
  return {hello,briefing,say,result,render};
})();
