import {MVP_HALL} from '../shared/mvp-hamlet.js';
import type {HallKnowledge,HallReading,HallWoodReading} from '../shared/mvp-hall-knowledge.js';
import {MVP_WOODCRAFT_FIXTURE_DEFAULTS} from '../shared/mvp-woodcraft.js';
import {roomLayout} from '../shared/rooms.js';
import type {Resident,World,WorldEvent} from '../shared/types.js';
import {canObserve} from './knowledge.js';
import {hasMvpKitchen} from './mvp-pantry.js';
import {same} from './navigation.js';

export function ordinaryHallKnowledge(w:World):boolean {
 return !w.mvpClimate&&hasMvpKitchen(w);
}
export function atHallStation(w:World,r:Resident,station:'seed'|'woodcraft'):boolean {
 if(!ordinaryHallKnowledge(w)||r.inside!==MVP_HALL||!r.roomAt||r.regionalLocation||r.health<=0||!canObserve(w,r))return false;
 const b=w.buildings.find(b=>b.id===MVP_HALL&&b.condition>0);
 if(!b||!same(b.door,r.at))return false;
 const slot=roomLayout(w,b).slots.find(s=>s.key==='mvp-'+station);
 return !!slot&&same(slot.at,r.roomAt);
}
function knowledge(w:World,r:Resident):HallKnowledge {
 return r.mvpHallKnowledge??={worldId:w.id,observerId:r.id,buildingId:MVP_HALL};
}
function seedReading(w:World,r:Resident,value:number,at:number,source:HallReading['source']):boolean {
 const k=knowledge(w,r);
 if(k.seed&&(k.seed.at>at||k.seed.at===at&&k.seed.value===value&&(k.seed.source==='receipt'||k.seed.source===source)))return false;
 k.seed={at,value,source};return true;
}
export function captureHallKnowledge(w:World,r:Resident):void {
 if(r.inside!==MVP_HALL||!ordinaryHallKnowledge(w))return;
 if(w.mvpSeeds&&atHallStation(w,r,'seed'))seedReading(w,r,w.mvpSeeds.stock,w.minute,'sight');
 if(!w.mvpWoodcraft||!atHallStation(w,r,'woodcraft'))return;
 const wood=knowledge(w,r).wood??={};
 for(const f of w.mvpWoodcraft.fixtures){
  const old=wood[f.id];
  if(old?.at===w.minute&&old.value===f.condition)continue;
  wood[f.id]={at:w.minute,value:f.condition,source:'sight',name:f.name,woodCost:f.woodCost,workMinutes:f.workMinutes};
 }
}
export function rememberSeedReceipt(w:World,r:Resident,stock:number):void {
 if(ordinaryHallKnowledge(w))seedReading(w,r,stock,w.minute,'receipt');
}

function receiptFor(w:World,r:Resident,e:WorldEvent):boolean {
 if(!e.id.startsWith(w.id+':event:')||e.roomId!==MVP_HALL||!e.roomAt||e.observerOnly||!e.witnesses.includes(r.id)||
  !Number.isFinite(e.at)||e.at<0||e.at>w.minute)return false;
 if(e.kind==='action'&&w.mvpSeeds&&e.at>=w.mvpSeeds.adoptedAt&&
  (e.text===r.name+'的取种未完成：灶堂有限种源已不足，须重新选择，未扣减或增加物资。'||e.text===r.name+'的取种未完成：灶堂有限种源已领完，未扣减或增加物资。')){
  const k=knowledge(w,r);if((k.seedShortageAt??-1)>=e.at)return false;
  k.seedShortageAt=e.at;return true;
 }
 if(e.kind!=='production')return false;
 if(w.mvpSeeds&&e.at>=w.mvpSeeds.adoptedAt&&e.text.startsWith(r.name+'在灶堂种台领取')){
  const m=/^([1-8])份芜菁种子，有限种源余([0-8])份。$/u.exec(e.text.slice((r.name+'在灶堂种台领取').length));
  if(m&&Number(m[1])+Number(m[2])<=w.mvpSeeds.initial&&(r.mvpHallKnowledge?.seed?.at??-1)<e.at)return seedReading(w,r,Number(m[2]),e.at,'receipt');
 }
 const fact=e.mvpWoodcraft,definition=fact&&MVP_WOODCRAFT_FIXTURE_DEFAULTS.find(f=>f.id===fact.fixtureId);
 if(!w.mvpWoodcraft||e.at<w.mvpWoodcraft.adoptedAt||!fact||!definition||fact.fixtureName!==definition.name||fact.woodUsed!==definition.woodCost||
  !Number.isFinite(fact.before)||!Number.isFinite(fact.after)||fact.before<0||fact.before>=fact.after||fact.after>100)return false;
 const wood=knowledge(w,r).wood??={};
 if((wood[definition.id]?.at??-1)>=e.at)return false;
 wood[definition.id]={at:e.at,value:fact.after,source:'receipt',name:fact.fixtureName,woodCost:fact.woodUsed,workMinutes:definition.workMinutes};
 return true;
}

/** Called on the full ordinary save ledger before the runtime selects its shorter working history. */
export function restoreHallReceipts(w:World):boolean {
 if(!ordinaryHallKnowledge(w))return false;
 const residents=new Map(w.residents.map(r=>[r.id,r]));
 let changed=false;
 for(const e of w.events){
  if(e.actors.length!==1||e.roomId!==MVP_HALL)continue;
  const r=residents.get(e.actors[0]);
  if(r&&receiptFor(w,r,e))changed=true;
 }
 return changed;
}
export function validateHallKnowledge(w:World):void {
 const minute=(at:number)=>Number.isFinite(at)&&at>=0&&at<=w.minute;
 const valid=(v:HallReading|undefined,max:number)=>!!v&&minute(v.at)&&Number.isFinite(v.value)&&v.value>=0&&v.value<=max&&['sight','receipt'].includes(v.source);
 for(const r of w.residents){
  if(!Object.hasOwn(r,'mvpHallKnowledge'))continue;
  const k=r.mvpHallKnowledge;
  if(!ordinaryHallKnowledge(w)||!k||k.worldId!==w.id||k.observerId!==r.id||k.buildingId!==MVP_HALL||
   k.seed!==undefined&&(!w.mvpSeeds||!valid(k.seed,w.mvpSeeds.initial)||!Number.isSafeInteger(k.seed.value))||
   k.seedShortageAt!==undefined&&(!w.mvpSeeds||!minute(k.seedShortageAt))||
   k.wood!==undefined&&(!w.mvpWoodcraft||!k.wood||typeof k.wood!=='object'||Array.isArray(k.wood)||Object.entries(k.wood).some(([id,v]:[string,HallWoodReading])=>
    !MVP_WOODCRAFT_FIXTURE_DEFAULTS.some(d=>d.id===id)||!valid(v,100)||typeof v.name!=='string'||!v.name.trim()||!Number.isSafeInteger(v.woodCost)||v.woodCost<1||!Number.isSafeInteger(v.workMinutes)||v.workMinutes<1)))
   throw Error('godot_mvp_invalid_hall_knowledge');
 }
}

export function personalWoodView(w:World,r:Resident){
 const onSite=atHallStation(w,r,'woodcraft');
 const fixtures=onSite?(w.mvpWoodcraft?.fixtures??[]).map(f=>({id:f.id,name:f.name,condition:f.condition,woodCost:f.woodCost,workMinutes:f.workMinutes,lastSeenAt:w.minute})):
  MVP_WOODCRAFT_FIXTURE_DEFAULTS.flatMap(f=>{
   const last=r.mvpHallKnowledge?.wood?.[f.id];
   return last?[{id:f.id,name:last.name,condition:last.value,woodCost:last.woodCost,workMinutes:last.workMinutes,lastSeenAt:last.at}]:[];
  });
 return {buildingId:MVP_HALL,personal:true as const,onSite,fixtures};
}
