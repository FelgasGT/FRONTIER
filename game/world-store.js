'use strict';
// Server records are authoritative. Memory is only a rendering cache.
const worldStore=(()=>{const memory=new Map();const key=(seed,id)=>seed+'/'+id;return {put(seed,system){memory.set(key(seed,system.id),system);return system;},hydrate(seed,systems){for(const system of systems||[])memory.set(key(seed,system.id),system);},surveyed(seed,record){return memory.get(key(seed,record.id))||Frontier.generateSystem(seed,record);}};})();
