import type {FrontierDisaster,FrontierHazardAction,HazardWarning} from '../shared/frontier-hazards.js';
import {disasterNames} from '../shared/frontier-hazards.js';
import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import {coLocated} from './proximity.js';
import {emitEvent} from './events.js';
import {canObserve} from './knowledge.js';
import {distance,same} from './navigation.js';
import {aboardFerry} from './ferry.js';
import {DAY} from './time.js';

type WarningAction=Extract<FrontierHazardAction,{operation:'shareWarning'|'carryWarning'}>;
/** The local sign is the actual nearby water/wind tile, not the centre of a large remote catchment. */
export function visibleHazardSign(w:World,r:Resident,d:FrontierDisaster){
 if(!w.frontierSeasons||!canObserve(w,r)||r.inside||aboardFerry(w,r.id)||d.phase==='ended')return;
 if(distance(r.at,d.at)>d.radius+6)return;
 if(!d.footprint)return distance(r.at,d.at)<=6?d.at:undefined;
 let best:typeof d.at|undefined,range=7;
 for(const at of d.footprint){const dist=distance(r.at,at);if(dist<range){best=at;range=dist;if(dist===0)break;}}
 return best;
}
export function observeHazard(w:World,r:Resident,d:FrontierDisaster){
 if(!w.frontierSeasons||d.phase==='ended'||d.reports?.some(m=>m.recipientId===r.id&&!m.speakerId&&m.phase===d.phase))return;
 const at=visibleHazardSign(w,r,d);if(!at)return;
 const e=emitEvent(w,{kind:'hazard',actors:[r.id],witnesses:[r.id],place:{...r.at},hazardFact:{disasterId:d.id,phase:'warning',targetId:r.id},text:r.name+'本人在（'+r.at.x+'，'+r.at.y+'）亲眼见到（'+at.x+'，'+at.y+'）的'+disasterNames[d.kind]+(d.phase==='warning'?'预兆。':'灾情。')});
 (d.reports??=[]).push({id:e.id,recipientId:r.id,witnessId:r.id,observedAt:w.minute,receivedAt:w.minute,at:{...at},phase:d.phase});
}
export function knownWarning(d:FrontierDisaster,r:Resident,id?:string){
 return d.reports?.filter(v=>v.recipientId===r.id&&(!id||v.id===id)).at(-1);
}
export function warningNotes(w:World,r:Resident){
 return (w.frontierHazards?.disasters??[]).flatMap(d=>{const h=knownWarning(d,r);if(!h?.speakerId||w.minute-h.observedAt>=DAY)return [];const speaker=w.residents.find(p=>p.id===h.speakerId),first=w.residents.find(p=>p.id===h.witnessId);return [(speaker?.name??'报信人')+'当面告知：'+(first?.name??'亲见者')+'曾在第'+h.observedAt+'分钟看见（'+h.at.x+'，'+h.at.y+'）的'+disasterNames[d.kind]+'。当前远处情况待查。'];}).join(' ');
}
function recipient(w:World,r:Resident,id:string){
 const p=w.residents.find(p=>p.id===id);return p&&p.id!==r.id&&canObserve(w,p)&&coLocated(w,r,p,2)&&!aboardFerry(w,p.id)&&!aboardFerry(w,r.id)?p:undefined;
}
export function warningTarget(w:World,r:Resident,a:WarningAction):{target:Vec;duration:number;error?:string}{
 const fail=(error:string)=>({target:{...r.at},duration:0,error});const d=w.frontierHazards?.disasters.find(d=>d.id===a.dangerId),h=d&&knownWarning(d,r,a.warningId);
 if(!d||!h||w.minute-h.observedAt>=DAY||!canObserve(w,r)||!r.canExpress||!w.frontierSeasons)return fail('须有本人的亲见或实名当面转告记录');
 if(a.operation==='shareWarning'){const p=recipient(w,r,a.listenerId);if(!p||d.reports?.some(v=>v.recipientId===p.id&&v.phase===h.phase&&v.witnessId===h.witnessId))return fail('须当面找到仍可听取此条灾情的人');return {target:{...r.at},duration:1};}
 const b=w.buildings.find(b=>b.id===a.buildingId);return b&&r.knownBuildings.includes(b.id)&&!same(r.at,b.door)?{target:{...b.door},duration:1}:fail('须选本人已知的不同地址，到门口再找人');
}
export function completeWarning(w:World,r:Resident,a:WarningAction){
 const d=w.frontierHazards?.disasters.find(d=>d.id===a.dangerId),h=d&&knownWarning(d,r,a.warningId);if(!d||!h||w.minute-h.observedAt>=DAY)return '原灾号或亲历来源已经失效';
 if(a.operation==='carryWarning'){
  const b=w.buildings.find(b=>b.id===a.buildingId);if(!b||!r.knownBuildings.includes(b.id)||r.inside||!same(r.at,b.door))return '本人尚未到达原定告知地点';
  emitEvent(w,{kind:'hazard',actors:[r.id],witnesses:[r.id],place:r.at,hazardFact:{disasterId:d.id,phase:'warning',targetId:r.id},text:r.name+'携原灾情记录走到'+b.name+'门前，须再亲自找到听者转告。'});return null;
 }
 const error=warningTarget(w,r,a).error;if(error)return error;const p=recipient(w,r,a.listenerId)!;
 const e=emitEvent(w,{kind:'hazard',actors:[r.id,p.id],witnesses:[r.id,p.id],place:{...r.at},hazardFact:{disasterId:d.id,phase:'warning',targetId:p.id},text:r.name+'当面告诉'+p.name+'，'+(w.residents.find(p=>p.id===h.witnessId)?.name??'原见证人')+'在第'+h.observedAt+'分钟曾看见（'+h.at.x+'，'+h.at.y+'）的'+disasterNames[d.kind]+'。原记录 '+h.id+'。'});
 d.reports!.push({...h,id:e.id,recipientId:p.id,speakerId:r.id,sourceId:h.id,receivedAt:w.minute});p.revision++;p.decisionDue=w.minute;return null;
}
export function warningChoices(w:World,r:Resident,d:FrontierDisaster,h:HazardWarning){
 const out:FormalOpportunity[]=[];const add=(a:WarningAction,label:string,id:string)=>{if(!warningTarget(w,r,a).error)out.push({id:'frontier.warn.'+d.id+'.'+id,label,action:a});};
 for(const p of w.residents.filter(p=>recipient(w,r,p.id)))add({type:'frontierHazard',operation:'shareWarning',dangerId:d.id,warningId:h.id,listenerId:p.id},'当面向'+p.name+'转告第'+h.observedAt+'分钟的'+disasterNames[d.kind]+'，保留原见证人。',p.id);
 for(const b of w.buildings.filter(b=>r.knownBuildings.includes(b.id)&&(b.ownerId==='commons'||b.id===r.homeId||b.kind==='barn')).sort((a,b)=>distance(r.at,a.door)-distance(r.at,b.door)).slice(0,3))add({type:'frontierHazard',operation:'carryWarning',dangerId:d.id,warningId:h.id,buildingId:b.id},'亲自前往已知的'+b.name+'门口找人报信，届时再选听者。',b.id);
 const peers=out.filter(v=>v.action.type==='frontierHazard'&&v.action.operation==='shareWarning');
 const start=Math.floor(w.minute/15)%Math.max(1,peers.length);
 return [...peers.slice(start),...peers.slice(0,start)].slice(0,3).concat(out.filter(v=>v.action.type==='frontierHazard'&&v.action.operation==='carryWarning'));
}
