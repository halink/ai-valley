import type {World} from '../shared/types.js';
import {applyFrontierSpirit,readFrontierSpiritReceipt} from '../world/frontier-spirit.js';
import type {ValleySpiritEffect,ValleySpiritEffectResult} from '../world/valley-spirit-intervention.js';
import type {WorldStore} from './store.js';

/** A single receipt lookup and atomic mutation path for either authorized frontier driver. */
export function frontierSpiritCommands(store:WorldStore,world:()=>World,update:(mutate:(draft:World)=>void|false)=>void) {
 store.enableFrontierSpiritReceipts();
 const readEffect=(id:string,digest:string)=>readFrontierSpiritReceipt(store.frontierSpiritReceipt(world().id,id),id,digest);
 function applyEffect(id:string,effect:ValleySpiritEffect,digest:string):ValleySpiritEffectResult {
  const existing=readEffect(id,digest);if(existing)return existing;
  const prefix='frontier-spirit-building:';
  const creation=effect.type==='building.remove'&&effect.targetId.startsWith(prefix)?store.frontierSpiritReceipt(world().id,effect.targetId.slice(prefix.length)):undefined;
  let result:ValleySpiritEffectResult={status:'rejected',commandId:id,message:'当前世界未执行此操作。'};
  update(draft=>{
   draft.map=structuredClone(draft.map);
   result=applyFrontierSpirit(draft,id,effect,digest,'player',creation);
   if(result.status!=='applied'&&result.status!=='scheduled')return false;
  });
  return result;
 }
 return {readEffect,applyEffect};
}
