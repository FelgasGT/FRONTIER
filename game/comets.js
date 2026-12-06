'use strict';

(function(root){
  function cometAt(F,seed,system){
    const roll=tag=>F.random(seed+'/'+system.id+'/comet-v1/'+tag);
    const showcase=system.id==='0:0:29988002:6';
    if((!showcase&&roll('presence')>=.075)||/hole|Quasar/.test(system.type))return null;
    const active=showcase||roll('perihelion')<.14;
    const bands=[
      {mineral:'Water ice',center:19,concentration:.25+roll('water')*.65,reward:[0,2,0]},
      {mineral:'Ammonia ice',center:51,concentration:roll('ammonia')*.8,reward:[0,1,0]},
      {mineral:'Carbon-rich dust',center:81,concentration:roll('carbon')*.95,reward:[1,0,0]},
    ];
    if(roll('exotic')<.07)bands.push({mineral:'Unusual volatiles',center:92,concentration:.48,reward:[0,0,2]});
    return {key:'comet',name:'Comet '+system.name,type:active?'Active comet':'Cold comet',active,bands,
      phase:roll('phase')*Math.PI*2,diameterKm:Math.round(1+roll('size')*27)};
  }
  if(typeof module!=='undefined')module.exports=cometAt;
  else root.FrontierComet=cometAt;
})(globalThis);
