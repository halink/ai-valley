import type {FaunaReading} from '../shared/fauna-reading.js';
import type {World,WorldEvent} from '../shared/types.js';
import {beastNames} from '../shared/frontier-hazards.js';
import {fishNames} from '../shared/fishing-rules.js';
import {emitLedgerEvent} from './events.js';
import {DAY} from './time.js';

const livestockNames={cow:'牛',sheep:'羊',duck:'鸭',chicken:'鸡',goat:'山羊'} as Record<string,string>;
export function recordFaunaDay(w:World){
 const state=w.industry;
 if(!w.frontierSeasons||!state)return;
 const day=Math.floor(w.minute/DAY);
 if(state.sources.lastFaunaDay===day)return;
 const readings:Record<string,FaunaReading>={};
 for(const animal of w.frontierHazards?.beasts??[]){
  if(animal.status!=='alive')continue;
  readings[animal.id]={at:{...animal.at},health:animal.health,hunger:animal.hunger,thirst:animal.thirst,description:beastNames[animal.species]+'，健康 '+Math.round(animal.health)+'，饥饿 '+Math.round(animal.hunger)+'。'};
 }
 for(const a of state.animals){
  if(a.status!=='alive')continue;
  readings[a.id]={...(a.at?{at:{...a.at}}:{}),ownerId:a.ownerId,roomId:a.inside??null,roomAt:a.roomAt??null,health:a.health,thirst:a.thirst,hunger:a.hunger,description:(livestockNames[a.kind]??a.kind)+'，健康 '+Math.round(a.health)+'，口渴 '+Math.round(a.thirst)+'。'+(a.inside?'在畜舍内。':'')};
 }
 for(const [key,p] of Object.entries(state.fishing)){
  if(!p.species)continue;
  const fish=Object.entries(p.species).map(([k,s])=>fishNames[k as keyof typeof fishNames]+' '+s!.amount+' 份（繁殖 '+s!.born+'，捕 '+s!.caught+'，被食 '+s!.eaten+'，迁入 '+s!.arrived+'，迁出 '+s!.departed+'）');
  readings['shoal:'+key]={...(p.shoal?{at:{...p.shoal.at}}:{}),fish:structuredClone(p.species),total:p.amount,description:'水域存量 '+p.amount+' 份。'+fish.join('、')+'。'};
 }
 const animalIds=Object.keys(readings);
 if(!animalIds.length)return;
 state.sources.lastFaunaDay=day;
 emitLedgerEvent(w,{kind:'hazard',actors:[],animalIds,place:{...w.map.settlement??w.map.entrance},faunaReadings:readings,text:'记录本日观察到的野生个体、牲畜与分种鱼群。'});
}

export function faunaReading(e:WorldEvent,id:string){
 const r=e.faunaReadings?.[id];
 return r?{...r,description:r.description+(r.at?' 位置（'+r.at.x+'，'+r.at.y+'）。':'')}:undefined;
}
