'use strict';
// Recovery is the fraction of mineral content converted into collectible ore.
// The scanner, weapon impacts and the simulator use this same model.
(function(factory){
  if(typeof module==='object')module.exports=factory();
  else globalThis.FrontierExtraction=factory();
})(function(){
  const tonnesPerArea=.001, geodeMultiplier=3, runCap=6000;
  function profile(rock,tool,prospector=false,miningFactor=1){
    const precision=rock.scanned?(prospector?2:1):0;
    const hard=rock.hardness>=1.8;
    const resistance=Math.max(.55,rock.hardness);
    let recovery,cut;
    switch(tool){
      case 'laser':
        // Gentle pulses spare friable grains. Dense material wastes energy as heat.
        recovery=(hard?[.41,.57,.72]:[.73,.85,.95])[precision];
        cut=1.55/resistance**1.25;
        break;
      case 'drill':
        recovery=(hard?[.74,.90,1]:[.62,.75,.86])[precision];
        cut=1.1/resistance**.55;
        break;
      case 'charge':
        recovery=(hard?[.65,.81,.94]:[.32,.46,.58])[precision];
        cut=0;
        break;
      case 'blast': recovery=.24; cut=.6/resistance; break;
      default: recovery=.23; cut=.19/resistance**1.4;
    }
    if(['laser','drill','charge'].includes(tool)){
      cut*=miningFactor;
      // Better separation rescues a fraction of the material normally lost to dust.
      recovery+=(1-recovery)*(miningFactor-1);
    }
    return {recovery,cut};
  }
  function fracture(rock){
    if(rock.fractured||rock.hardness<1.8)return false;
    rock.fractured=true;
    rock.hardness*=.53;
    return true;
  }
  function recoverable(rock,area,recovery){
    return area*tonnesPerArea*rock.density*rock.richness*recovery*(rock.geode?geodeMultiplier:1);
  }
  // Tiny fragments keep their value. Fractions stay with their own mineral for this flight.
  function separate(residue,rock,area,recovery,spawn){
    const amount=recoverable(rock,area,recovery);
    for(const {mineral,share} of rock.minerals){
      const raw=(residue[mineral]||0)+amount*share;
      const units=Math.floor(raw+1e-10);
      residue[mineral]=Math.max(0,raw-units);
      for(let i=0;i<units;i++)spawn(mineral);
    }
  }
  function space(hold,id,stackSize){
    if(hold.used>hold.room)return 0;
    const n=hold.bag[id]||0;
    const partial=Math.ceil(n/stackSize)*stackSize-n;
    return Math.max(0,Math.min(runCap-hold.units,(hold.room-hold.used)*stackSize+partial));
  }
  function pickupBonus(hold,id){
    let bonus=0;
    if(hold.cleanCuts&&!hold.cleanCuts.has(id)){hold.cleanCuts.add(id);bonus++;}
    if(hold.richVeins){
      // 15 extra tonnes per 100 collected, with no rounding advantage for small loads.
      hold.veinCredit=(hold.veinCredit||0)+15;
      if(hold.veinCredit>=100){hold.veinCredit-=100;bonus++;}
    }
    return bonus;
  }
  return {profile,fracture,recoverable,separate,space,pickupBonus,runCap};
});
