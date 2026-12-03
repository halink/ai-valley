import {disasterContains,disasterNames,type FrontierDisaster,type HazardWarning} from '../shared/frontier-hazards.js';
import type {IndustryAction,Livestock} from '../shared/industry.js';
import type {Building,FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import {animalNames,barnCapacity,barnOccupancy} from './livestock-life.js';
import {knownWarning} from './hazard-warnings.js';
import {canObserve} from './knowledge.js';
import {distance,same,walkable} from './navigation.js';
import {knownAgeYears} from './time.js';
import {pastureTileFree} from './pasture.js';
import {pastureAdmissionError} from './pasture-projects.js';
import {buildingSheltersFrom} from './building-safety.js';
import {emitEvent,emitLedgerEvent} from './events.js';

function actual(w:World,n:Livestock){return n.at??w.buildings.find(b=>b.id===n.barnId)?.door;}
function visible(w:World,r:Resident,n:Livestock){
 const at=actual(w,n);if(!at||!canObserve(w,r))return false;
 const inside=n.at?n.inside??null:n.barnId;
 return (!inside&&!r.inside&&distance(r.at,at)<=8)||(!!inside&&r.inside===inside);
}
function relevant(w:World,r:Resident,n:Livestock,h:HazardWarning,d:FrontierDisaster){
 const at=actual(w,n);return !!at&&visible(w,r,n)&&(distance(at,h.at)<=8||!h.speakerId&&disasterContains(d,at));
}
function usable(w:World,at:Vec,b:Building,yard:boolean){
 return (w.frontierHazards?.disasters??[]).every(d=>d.phase==='ended'||(yard?!disasterContains(d,at):buildingSheltersFrom(b,d)));
}
export function evacuationReason(w:World,r:Resident,a:IndustryAction){
 if(!a.evacuation)return null;
 const e=a.evacuation,d=w.frontierHazards?.disasters.find(d=>d.id===e.disasterId&&d.phase!=='ended'),h=d&&knownWarning(d,r,e.warningId),n=w.industry?.animals.find(n=>n.id===a.animalId),b=w.buildings.find(b=>b.id===a.buildingId);
 if(a.operation!=='moveAnimal'||!w.frontierSeasons||!d||!h||!n||n.ownerId!==r.id||n.status!=='alive'||r.status!=='alive'||r.residency==='outside'||!r.canDecide||!r.canExpress||r.health<=30||r.energy<10||(knownAgeYears(r.bornAt,w.minute)??0)<18)return '缺少原灾号的本人见闻、活畜所有权或实际护送能力';
 if(!b||b.kind!=='barn'||b.condition<35||!r.knownBuildings.includes(b.id)||!(b.ownerId===r.id||b.ownerId==='commons'||b.residents.includes(r.id)))return '原定畜舍或通行权已经失效';
 const dest=a.pastureId?a.at:b.door;if(!dest||!usable(w,dest,b,!!a.pastureId))return '原定落脚处仍受灾或已被新一段洪水淹及';
 if(a.phase==='delivery'&&n.carrierId!==r.id)return '必须由原主人实际牵引这只牲畜';
 if(a.phase!=='delivery'){
  const at=actual(w,n);if(!at||!same(at,e.source)||!relevant(w,r,n,h,d))return '须在原见闻附近亲自见到牲畜，并在原位置接出';
  if(!a.pastureId&&!n.at&&b.id===n.barnId||a.pastureId&&a.pastureId===n.pastureId)return '牲畜已经在这个目的地';
 }
 if(a.pastureId){
  const yard=w.industry?.pastures?.find(p=>p.id===a.pastureId&&p.barnId===b.id);
  if(!yard||pastureAdmissionError(w,yard)||yard.ownerId&&yard.ownerId!==r.id||!yard.tiles.some(t=>same(t,dest))||!pastureTileFree(w,dest,n.id))return '原定安全牧位、围栏或使用权已失效';
 }
 if(barnOccupancy(w,b.id,n.id)+1+(n.pregnancy?1:0)>barnCapacity(b))return '原定畜舍没有该个体与已孕幼畜所需空位';
 return null;
}
export function evacuationEdge(w:World,dangerId:string){
 const d=w.frontierHazards?.disasters.find(d=>d.id===dangerId&&d.phase!=='ended');
 return (from:Vec,to:Vec)=>!!d&&distance(from,to)===1&&walkable(w,to,from)&&(!disasterContains(d,to)||disasterContains(d,from));
}
export function livestockEscapeChoices(w:World,r:Resident,d:FrontierDisaster,h:HazardWarning):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 for(const n of w.industry?.animals??[]){
  if(n.ownerId!==r.id||n.status!=='alive'||n.carrierId||!relevant(w,r,n,h,d))continue;
  const source=actual(w,n)!;
  for(const b of w.buildings.filter(b=>b.kind==='barn'&&r.knownBuildings.includes(b.id))){
   const evacuation={disasterId:d.id,warningId:h.id,source:{...source}};
   const add=(a:IndustryAction,label:string)=>{if(!evacuationReason(w,r,a))out.push({id:'frontier.livestock.evac.'+d.id+'.'+n.id+'.'+(a.pastureId??b.id),label:'据本人实际收到的'+disasterNames[d.kind]+'记录，亲自带自有'+animalNames[n.kind]+'前往'+label+'，途中逐格核对。',action:a});};
   add({type:'industry',operation:'moveAnimal',animalId:n.id,buildingId:b.id,evacuation},b.name);
   for(const yard of w.industry?.pastures?.filter(p=>p.barnId===b.id&&p.id!==n.pastureId)??[]){
    const at=yard.tiles.find(t=>usable(w,t,b,true)&&pastureTileFree(w,t,n.id));
    if(at)add({type:'industry',operation:'moveAnimal',animalId:n.id,buildingId:b.id,pastureId:yard.id,at:{...at},evacuation},b.name+'旁的安全牧位');
   }
  }
 }
 return out.slice(0,4);
}
export function recordAnimalEscape(w:World,r:Resident,a:IndustryAction,phase:'pickup'|'delivered'|'interrupted',text:string){
 if(!a.evacuation||!a.animalId)return;
 const n=w.industry?.animals.find(n=>n.id===a.animalId);
 if(n){if(phase==='pickup')n.evacuation={disasterId:a.evacuation.disasterId,warningId:a.evacuation.warningId,carrierId:r.id};else delete n.evacuation;}
 emitEvent(w,{kind:'hazard',actors:[r.id],animalIds:[a.animalId],place:{...r.at},roomId:r.inside,roomAt:r.roomAt?{...r.roomAt}:null,
  hazardFact:{disasterId:a.evacuation.disasterId,phase:'retreat',targetId:a.animalId},text:r.name+'的牲畜避灾'+({pickup:'开始实际护送',delivered:'实际送到',interrupted:'在原位中止'}[phase])+'。'+text+' 原灾情见闻 '+a.evacuation.warningId+'。'});
}

export function finishAbandonedEscape(w:World,n:Livestock){
 const e=n.evacuation;if(!e)return;delete n.evacuation;
 const at=actual(w,n);if(!at)return;
 emitLedgerEvent(w,{kind:'hazard',actors:[e.carrierId],animalIds:[n.id],place:{...at},roomId:n.inside??null,roomAt:n.roomAt??null,hazardFact:{disasterId:e.disasterId,phase:'retreat',targetId:n.id},text:'原护送人或活畜已无法继续，牲畜避灾在已抵达处中止。原灾情见闻 '+e.warningId+'。'});
}
