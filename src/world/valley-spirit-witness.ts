import {itemLabels} from '../shared/items.js';
import type {MiracleWitnessFact,Resident,Vec,World,WorldEvent} from '../shared/types.js';
import {canObserve} from './knowledge.js';
import {distance,same} from './navigation.js';
import {clearSight,clearSightCorridor,validPoint} from './outdoor-observation.js';
import type {SpiritOrigin,ValleySpiritEffect} from './valley-spirit-intervention.js';

const LOCAL_WITNESS_RANGE=10;
const RESIDENT_WITNESS_RANGE=8;

const visibleTypes=new Set<ValleySpiritEffect['type']>([
 'weather.set',
 'resource.create',
 'resource.place',
 'soil.water',
 'building.create',
 'building.repair',
 'land.set',
 'resident.body',
]);

const bodyLabels={health:'健康',hunger:'饥饿',energy:'精力',thirst:'口渴'} as const;

function limitChars(value:string,max:number):string {
 const chars=Array.from(value);
 return chars.length>max?chars.slice(0,max-1).join('')+'…':value;
}

function isAwakeLocal(w:World,r:Resident):boolean {
 if(!canObserve(w,r)||r.regionalLocation)return false;
 const a=r.activity;
 return !(a?.action.type==='sleep'&&!a.path.length&&!a.room?.path.length);
}

function canSeeOutdoorSite(w:World,r:Resident,site:Vec,range:number):boolean {
 if(!isAwakeLocal(w,r)||r.inside!==null||r.roomAt!=null||!validPoint(w,r.at)||!validPoint(w,site))return false;
 if(distance(r.at,site)>range)return false;
 if(same(r.at,site))return true;
 const clear=(p:Vec)=>same(p,site)||(
  w.map.tiles[p.y*w.map.width+p.x]!=='cliff'
  &&!w.buildings.some(v=>p.x>=v.at.x&&p.x<v.at.x+v.width&&p.y>=v.at.y&&p.y<v.at.y+v.height)
  &&!w.construction?.projects.some(v=>v.reserved&&v.mode!=='terrain'&&p.x>=v.at.x&&p.x<v.at.x+v.width&&p.y>=v.at.y&&p.y<v.at.y+v.height)
  &&!w.resources.some(v=>(v.kind==='tree'||v.kind==='rock')&&v.amount>0&&v.at.x===p.x&&v.at.y===p.y)
 );
 return clearSightCorridor(r.at,site,clear);
}

function witnessSummary(w:World,effect:ValleySpiritEffect,origin:SpiritOrigin,miracleEvent:WorldEvent):string {
 const prefix=origin==='guardian'?'谷灵静静施以护持：':'山间忽见谷灵显化：';
 switch(effect.type){
  case 'weather.set':
   return limitChars(prefix+(effect.condition==='rain'?'云气骤聚，山谷忽然落起一场甘雨':'云开雾散，山谷转眼放晴'),120);
  case 'soil.water':{
   const plot=w.plots.find(p=>p.id===effect.targetId);
   const owner=plot?w.residents.find(r=>r.id===plot.ownerId)?.name:undefined;
   return limitChars(`${prefix}${owner?owner+'的':''}田垄上方甘露轻洒，干土顷刻润泽`,120);
  }
  case 'resource.create':{
   const res=w.residents.find(r=>r.id===effect.targetId);
   const b=w.buildings.find(v=>v.id===effect.targetId);
   if(res)return limitChars(`${prefix}${res.name}身旁灵光一闪，添了${effect.amount}份${itemLabels[effect.item]}`,120);
   if(b&&miracleEvent.frontierSpiritEffect)return limitChars(`${prefix}${b.name}实际入库${effect.amount}份${itemLabels[effect.item]}`,120);
   if(b)return limitChars(`${prefix}${b.name}门外空地平添了一处${itemLabels[effect.item]}取用点（${effect.amount}份）`,120);
   return limitChars(`${prefix}林间采集点灵息流转，生出${effect.amount}份${itemLabels[effect.item]}`,120);
  }
  case 'resource.place':
   return limitChars(`${prefix}(${effect.at.x},${effect.at.y})处平地生出${effect.amount}份${itemLabels[effect.item]}`,120);
  case 'building.create':
   return limitChars(`${prefix}平地落成一座新建筑「${effect.name}」`,120);
  case 'building.repair':{
   const b=w.buildings.find(v=>v.id===effect.targetId);
   return limitChars(`${prefix}${b?b.name:'屋舍'}在清光中修缮复新`,120);
  }
  case 'land.set':
   return limitChars(`${prefix}(${effect.at.x},${effect.at.y})一带地貌悄然变幻`,120);
  case 'resident.body':{
   const r=w.residents.find(p=>p.id===effect.targetId);
   const fact=miracleEvent.valleySpiritEffect??miracleEvent.frontierSpiritEffect,detail=fact&&'detail' in fact?fact.detail:undefined;
   const subject=`${prefix}一道灵光拂过${r?r.name:'居民'}`;
   if(typeof detail?.before!=='number'||typeof detail.after!=='number')return limitChars(subject,120);
   const change=detail.after-detail.before;
   if(!change)return limitChars(`${subject}，${bodyLabels[effect.field]}未见变化`,120);
   const signs={
    health:['气色好转','气色转差'],energy:['精神振作','显出疲态'],
    hunger:['仍显饥饿，饥意加重','饥意缓解'],thirst:['渴意加重','渴意缓解'],
   } as const;
   return limitChars(`${subject}，${signs[effect.field][change>0?0:1]}`,120);
  }
  default:
   return limitChars(`${prefix}${miracleEvent.text}`,120);
 }
}

/**
 * Evaluate real, bounded witness observations right after a visible Gu Ling
 * miracle commits. Never grants global omniscience, never mutates resident
 * plans/activities, and preserves valleySpiritEffect ledger invariants.
 */
export function recordMiracleWitnesses(w:World,miracleEvent:WorldEvent):WorldEvent|null {
 const fact=miracleEvent.valleySpiritEffect??miracleEvent.frontierSpiritEffect;
 if(!fact)return null;
 const effect=fact.effect,origin:SpiritOrigin=fact.origin??'player';
 // A deposit inside a formal public store has no observable outdoor creation.
 if(miracleEvent.frontierSpiritEffect&&effect.type==='resource.create'&&w.buildings.some(b=>b.id===effect.targetId))return null;
 if(origin!=='guardian'&&!visibleTypes.has(effect.type))return null;
 if(effect.type==='weather.set'&&effect.start!=='now')return null;

 const witnessIds:string[]=[];
 let roomId:string|null=null;
 let roomAt:Vec|null=null;

 if(effect.type==='weather.set'){
  for(const r of w.residents){
   if(isAwakeLocal(w,r)&&r.inside===null&&r.roomAt==null&&validPoint(w,r.at)){
    witnessIds.push(r.id);
   }
  }
 }else if(effect.type==='resident.body'||(effect.type==='resource.create'&&w.residents.some(r=>r.id===effect.targetId))){
  const target=w.residents.find(r=>r.id===effect.targetId);
  if(target&&target.status==='alive'&&target.residency!=='outside'&&!target.regionalLocation){
   roomId=target.inside;
   roomAt=target.roomAt?{...target.roomAt}:null;
   for(const r of w.residents){
    if(!isAwakeLocal(w,r))continue;
    if(r.id===target.id){witnessIds.push(r.id);continue;}
    if(r.inside!==target.inside)continue;
    if(target.inside===null){
     if(distance(r.at,target.at)<=RESIDENT_WITNESS_RANGE&&clearSight(w,r.at,target.at)){
      witnessIds.push(r.id);
     }
    }else{
     const a=r.roomAt??r.at,b=target.roomAt??target.at;
     if(distance(a,b)<=RESIDENT_WITNESS_RANGE)witnessIds.push(r.id);
    }
   }
  }
 }else{
  let sightSite:Vec=miracleEvent.place;
  if(effect.type==='building.repair'){
   const b=w.buildings.find(v=>v.id===effect.targetId);
   if(b)sightSite=b.door;
  }else if(effect.type==='building.create'&&'detail'in fact&&fact.detail.createdBuildingId){
   const b=w.buildings.find(v=>v.id===fact.detail.createdBuildingId);
   if(b)sightSite=b.door;
  }
  for(const r of w.residents){
   if(canSeeOutdoorSite(w,r,sightSite,LOCAL_WITNESS_RANGE)){
    witnessIds.push(r.id);
   }
  }
 }

 if(!witnessIds.length)return null;

 const summary=witnessSummary(w,effect,origin,miracleEvent);
 const witnessNames=witnessIds.map(id=>w.residents.find(r=>r.id===id)?.name??id).join('、');
 const witnessFact:MiracleWitnessFact={
  sourceEventId:miracleEvent.id,
  effectType:effect.type,
  origin,
  at:{x:miracleEvent.place.x,y:miracleEvent.place.y},
  witnessIds,
  summary,
 };
 const text=`${witnessNames}亲眼目击：${summary}。`;
 const event:WorldEvent={
  id:`${w.id}:event:${++w.revision}`,
  at:w.minute,
  kind:'action',
  actors:[],
  place:{x:miracleEvent.place.x,y:miracleEvent.place.y},
  roomId,
  roomAt,
  text,
  witnesses:[...witnessIds],
  miracleWitness:witnessFact,
 };
 w.events.push(event);

 for(const id of witnessIds){
  const r=w.residents.find(p=>p.id===id);
  if(!r)continue;
  r.memories.push({
   eventId:event.id,
   receivedAt:w.minute,
   source:'witness',
   text:`亲眼目击神迹：${summary}。`,
  });
  if(r.memories.length>80)r.memories.splice(0,r.memories.length-80);
 }
 return event;
}

export function isMiracleWitnessMemory(w:World,eventId:string):boolean {
 return w.events.some(e=>e.id===eventId&&!!e.miracleWitness);
}
