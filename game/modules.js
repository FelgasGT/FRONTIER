(function (root) {
  function attach(F) {
    const categories = { cargo:'Cargo', drive:'Jump drive', power:'Power Cell', weapon:'Weaponry', scoop:'Scoop', shield:'Shield Generator', survey:'Survey Array', passenger:'Passenger Bay' };
    const cells = 12;
    const specs = {
      cargo:[{ name:'Cargo rack', size:2, draw:0, cost:[30,14,0] }],
      passenger:[{ name:'Passenger Bay',size:2,draw:1,cost:[34,18,0] }],
      drive:F.drives.map((drive,tier)=>({ ...drive,size:tier===3?2:1,draw:[2,4,6,9][tier] })),
      power:F.tanks.map((tank,tier)=>({ ...tank,size:1,output:[6,9,13][tier],cost:tier?tank.cost:[18,8,0] })),
      scoop:[
        { name:'Field Skimmer',size:1,draw:0,cost:[10,5,0],harvestRates:{gas_giant_skim:1} },
        { name:'Corona Siphon',size:1,draw:1,cost:[26,14,3],harvestRates:{gas_giant_skim:2,main_sequence_siphon:1} },
        { name:'Abyssal Tap',size:2,draw:2,cost:[48,28,8],
          harvestRates:{gas_giant_skim:3.5,main_sequence_siphon:2.5,dead_star_core_siphon:1,singularity_tap:1} },
      ],
      shield:[
        { name:'Shield Generator',size:1,draw:2,shield:12,recharge:3,cost:[24,14,2] },
        { name:'Reinforced Shield',size:1,draw:3,shield:20,recharge:5,cost:[52,30,7] },
      ],
      survey:[
        { name:'Survey Array',size:1,draw:2,cost:[24,16,1] },
        { name:'Longwave Survey Array',size:1,draw:3,cost:[44,28,5] },
      ],
      weapon:F.weapons.map((weapon,tier)=>({...weapon,cost:tier?weapon.cost:[8,4,0],draw:weapon.type==='Kinetic'?0:weapon.type==='Energy'?1:2,
        ammo:weapon.type==='Kinetic'?1:0})),
    };
    const identifiers={drive:['survey-drive','veil-drive','halo-drive','slipstream-drive'],power:['scout-cell','reserve-cell','deep-storage'],cargo:['cargo-rack'],passenger:['passenger-bay'],scoop:['field_skimmer','corona_siphon','abyssal_tap'],shield:['shield-generator','reinforced-shield'],survey:['survey-array','longwave-survey-array']};
    const categoryTags={drive:['jump_drive'],power:['power_supply','fuel_storage'],cargo:['cargo_storage'],passenger:['passenger_transport'],shield:['shield_generator'],survey:['survey_array','deep_scan']};
    for(const [category,list] of Object.entries(specs))list.forEach((definition,index)=>{
      definition.id=identifiers[category]?.[index]||'weapon-'+index;
      definition.category=category;definition.tier=index+1;
      definition.tags=category==='weapon'?['weapon_'+definition.type.toLowerCase()]:[...(categoryTags[category]||[])];
      if (category==='scoop') {
        const harvestTags={gas_giant_skim:'scoop_gas',main_sequence_siphon:'scoop_cool_star',dead_star_core_siphon:'scoop_dead_star',singularity_tap:'scoop_singularity'};
        definition.tags=Object.keys(definition.harvestRates).map(rate=>harvestTags[rate]);
        definition.powerDraw=definition.draw;
      }
      definition.footprint=category==='weapon'?null:[1,definition.size];
    });
    const blueprints=Object.fromEntries(Object.values(specs).flat().map(definition=>[
      definition.id,definition.category==='scoop'?{...definition,size:definition.footprint}:definition
    ]));
    const tagLabels={scoop_gas:'Gas skimming',scoop_cool_star:'Corona tapping',scoop_dead_star:'Core siphoning',scoop_singularity:'Singularity tapping',survey_array:'Enhanced surveys',shield_generator:'Shields',passenger_transport:'Passenger transport'};
    const spec = item => specs[item.kind][item.tier];
    function covered(item) {
      const width=item.kind==='scoop'&&item.tier===2&&item.legacyFootprint===true?1:spec(item).size;
      if (!Number.isInteger(item.at)||item.at<0||item.at>=cells||item.at%4+width>4) return [];
      return Array.from({length:width},(_,i)=>item.at+i);
    }
    function legacy(subject) {
      const drive=subject.drive??0;
      const tier=subject.cargoTier??0;
      const grid=[{kind:'drive',tier:drive,at:0},{kind:'power',tier:subject.tank??0,at:2}];
      const weapons=[subject.weapon??0,null];
      const required=spec(grid[0]).draw+specs.weapon[weapons[0]].draw;
      const extra=required>spec(grid[1]).output;
      if (extra) grid.push({kind:'power',tier:0,at:3});
      if (tier>0) grid.push({kind:'cargo',tier:0,at:4});
      if (tier>2) grid.push({kind:'cargo',tier:0,at:6});
      const used=new Set(grid.flatMap(covered));
      const open=[7,3,6,1,5,4].find(at=>!used.has(at));
      if (open!==undefined) grid.push({kind:'scoop',tier:0,at:open});
      return {grid,weapons};
    }
    function layout(subject) {
      const current = subject.layout || legacy(subject);
      const tap = current.grid.find(item => item.kind==='scoop' && item.tier===2);
      if (!tap || tap.legacyFootprint === true) return current;
      const limit = F.logistics.hulls[subject.hull??0].cells;
      const occupied = new Set(current.grid.filter(item=>item!==tap).flatMap(covered));
      const fits = at => at >= 0 && at + 1 < limit && at % 4 < 3 && !occupied.has(at) && !occupied.has(at+1);
      if (fits(tap.at)) return current;
      const open = Array.from({length:limit},(_,at)=>at).find(fits);
      const replacement = open === undefined ? {...tap,legacyFootprint:true} : {...tap,at:open};
      return {...current,grid:current.grid.map(item=>item===tap?replacement:item)};
    }
    function calculateShipStats(subject, proposed=layout(subject)) {
      const {grid,weapons}=proposed;
      const drive=grid.find(item=>item.kind==='drive')?.tier??0;
      const power=grid.filter(item=>item.kind==='power');
      const supply=power.reduce((sum,item)=>sum+spec(item).output,0);
      const hardware=weapons.filter(tier=>tier!==null).map(tier=>specs.weapon[tier]);
      const draw=grid.reduce((sum,item)=>sum+(spec(item).draw||0),0)+hardware.reduce((sum,weapon)=>sum+weapon.draw,0);
      const cargo=grid.filter(item=>item.kind==='cargo').length;
      const passengerBays=grid.filter(item=>item.kind==='passenger').length;
      const hullSpec=F.logistics.hulls[subject.hull??0];
      const hullSlots=hullSpec.slots;
      const bonus=(hullSlots-1+cargo)*.5;
      const shield=grid.find(item=>item.kind==='shield');
      const array=grid.find(item=>item.kind==='survey');
      const activeTags=[...new Set([...(hullSpec.tags||[]),...grid.flatMap(item=>spec(item).tags),...hardware.flatMap(item=>item.tags)])].sort();
      const weaponPower=hardware.reduce((sum,item)=>sum+item.power,0);
      return { activeTags,capabilities:activeTags.filter(t=>tagLabels[t]).map(t=>tagLabels[t]),weaponPower,defenseScore:(shield?spec(shield).shield+(hullSpec.shield||0):0)+weaponPower, drive, tank:Math.max(0,...power.map(item=>item.tier)), weapon:weapons.find(tier=>tier!==null)??null,
        supply,draw,range:F.drives[drive].range+Math.max(0,power.length-1)*3+(hullSpec.range||0),
        fuel:power.length?14+power.reduce((sum,item)=>sum+spec(item).capacity-14,0):0,
        slots:hullSlots+cargo*4, limits:[100,100,20].map(value=>Math.round(value*(1+bonus))),
        ammo:hardware.reduce((sum,weapon)=>sum+weapon.ammo,0), scoop:grid.find(item=>item.kind==='scoop')?.tier??null,
        shield:shield?spec(shield).shield+(hullSpec.shield||0):0,recharge:shield?spec(shield).recharge:0,
        survey:array?array.tier+1:0,
        cells:hullSpec.cells,hull:hullSpec.hull,people:6+passengerBays*50 };
    }
    const stats=calculateShipStats;
    const hasTag=(subject,tag)=>calculateShipStats(subject).activeTags.includes(tag);
    function sync(state) {
      state.layout = layout(state);
      delete state.layout.active;
      const result=stats(state);
      state.drive=result.drive;
      state.tank=result.tank;
      state.weapon=result.weapon;
      return result;
    }
    function validation(state,candidate) {
      const {grid}=candidate;
      if (grid.filter(x=>x.kind==='drive').length!==1) return 'Keep exactly one jump drive installed.';
      if (!grid.some(x=>x.kind==='power')) return 'Keep at least one power cell installed.';
      if (grid.filter(x=>x.kind==='scoop').length>1) return 'Only one scoop can be installed.';
      if (grid.filter(x=>x.kind==='shield').length>1) return 'Only one shield generator can be installed.';
      if (grid.filter(x=>x.kind==='survey').length>1) return 'Only one survey array can be installed.';
      const tiles=grid.flatMap(covered);
      if (grid.some(x=>!covered(x).length)||tiles.some(cell=>cell>=stats(state).cells)) return 'That module extends past the edge of the grid.';
      if (new Set(tiles).size!==tiles.length) return 'Those grid cells are already occupied.';
      const next=stats(state,candidate);
      if (next.draw>next.supply) return 'Needs '+next.draw+' power. Installed cells provide '+next.supply+'.';
      const current=stats(state);
      if(next.people<current.people&&F.peopleAboard(state)>next.people)return 'Drop off passengers before removing this bay.';
      if (F.logistics.used(state)+next.ammo>next.slots&&next.slots-next.ammo<current.slots-current.ammo) {
        return 'Unload items or add another cargo rack first.';
      }
      if (state.cargo?.materials.some((amount,i)=>amount>next.limits[i]&&next.limits[i]<current.limits[i])) {
        return 'Unload materials before shrinking their holds.';
      }
      return '';
    }
    function quote(state,command) {
      const unlocked=F.logistics.fittingError(state);
      if (unlocked || state.scoop) return {error:unlocked||'Finish fuel collection before refitting.'};
      const { type,target,tier }=command;
      const current=layout(state);
      const candidate={grid:current.grid.map(item=>({...item})),weapons:[...current.weapons]};
      let cost=[0,0,0], part=null, stored=null, returned=null, name;
      const key=(kind,tier)=>kind+'/'+tier;
      const stock=state.home.moduleStock||{};
      if(type==='module-mount'||type==='module-unmount'){
        const point=Number(target);
        if(![0,1].includes(point))return {error:'Choose a weapon hardpoint.'};
        if(type==='module-unmount'){
          if(candidate.weapons[point]===null)return {error:'Hardpoint is empty.'};
          returned=key('weapon',candidate.weapons[point]);
          candidate.weapons[point]=null;
          name='Cleared weapon hardpoint';
        } else {
          const weapon=specs.weapon[tier];
          if(!weapon||candidate.weapons[point]===tier)return {error:'Choose a different weapon.'};
          if(tier>0&&!state.fabricatedDrives.includes(1))return {error:'Fabricate the Veil Drive first.'};
          if(candidate.weapons[point]!==null)returned=key('weapon',candidate.weapons[point]);
          candidate.weapons[point]=tier;
          cost=weapon.cost;name='Mounted '+weapon.name;
          if(stock[key('weapon',tier)]>0)stored=key('weapon',tier);
        }
      } else if(type==='module-remove'){
        const item=candidate.grid.find(item=>item.at===Number(target));
        if(!item)return {error:'Choose an installed module.'};
        candidate.grid=candidate.grid.filter(other=>other!==item);
        returned=key(item.kind,item.tier);
        name='Removed '+spec(item).name;
      } else if(type==='module-move'){
        const [from,to]=target.split('/').map(Number);
        const item=candidate.grid.find(item=>item.at===from);
        if(!item||from===to)return {error:'Choose a new cell for this module.'};
        item.at=to;delete item.legacyFootprint;name='Moved '+spec(item).name;
      } else {
        const [kind,cell]=target.split('/');
        const item={kind,tier,at:Number(cell)};
        if(!specs[kind]?.[tier]||kind==='weapon')return {error:'Choose a grid module.'};
        const itemSpec=spec(item);
        let existing=candidate.grid.find(x=>x.at===item.at&&x.kind===kind);
        if(['drive','scoop','shield','survey'].includes(kind)) existing=candidate.grid.find(x=>x.kind===kind);
        if(existing&&existing.tier===tier){
          if(existing.at===item.at)return {error:'Already installed here.'};
          return {error:'Use Move to reposition the installed module.'};
        }
        if(existing&&existing.at!==item.at)return {error:'Select the installed module to replace it.'};
        candidate.grid=candidate.grid.filter(x=>x!==existing);
        candidate.grid.push(item);
        if(existing)returned=key(existing.kind,existing.tier);
        if(stock[key(kind,tier)]>0)stored=key(kind,tier);
        cost=itemSpec.cost;name='Installed '+itemSpec.name;
        if(kind==='cargo')part='parts';
        if(kind==='drive'&&!state.fabricatedDrives.includes(tier)){
          const error=F.buildQuote(state,tier);
          if(error)return {error};
          if(tier>1)part='modules';
        }
      }
      const error=validation(state,candidate);
      if(error)return {error};
      if(stored){cost=[0,0,0];part=null;}
      if(part&&!F.logistics.availableItem(state,part))return {error:'Requires a '+(part==='parts'?'ship component':'module chassis')+'.'};
      if(cost.some((amount,i)=>state.resources[i]<amount))return {error:'Gather the listed materials.'};
      return {candidate,cost,part,stored,returned,name};
    }
    function apply(state,command) {
      const result=quote(state,command);
      if(result.error)return result;
      const priorFuel=state.fuel;
      state.layout=result.candidate;
      state.resources=state.resources.map((amount,i)=>amount-result.cost[i]);
      if(result.part)F.logistics.spendItem(state,result.part);
      state.home.moduleStock??={};
      if(result.stored)state.home.moduleStock[result.stored]--;
      if(result.returned)state.home.moduleStock[result.returned]=(state.home.moduleStock[result.returned]||0)+1;
      const current=sync(state);
      if(!state.fabricatedDrives.includes(current.drive))state.fabricatedDrives.push(current.drive);
      if(current.weapon!==null&&!state.fabricatedWeapons.includes(current.weapon))state.fabricatedWeapons.push(current.weapon);
      state.fuel=Math.min(state.fuel,current.fuel);
      return {message:result.name+'.'+(state.fuel<priorFuel?' Fuel adjusted to the new tank capacity.':'')};
    }
    return {categories,cells,specs,blueprints,covered,layout,stats,calculateShipStats,hasTag,sync,quote,apply};
  }
  if (typeof module==='object') module.exports=attach;
  else root.Frontier.modules=attach(root.Frontier);
})(globalThis);
