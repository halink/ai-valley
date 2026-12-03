import {activityDescription,type ActivityTrace} from '../shared/activity-trace.js';
import {disasterContains} from '../shared/frontier-hazards.js';
import {walkable} from './navigation.js';
import type {Action,Activity,Resident,Vec,World} from '../shared/types.js';
import {emitLedgerEvent} from './events.js';

export function recordActionPhase(w:World,r:Resident,a:Action,planId:string,step:number,phase:ActivityTrace['phase'],reason?:string,blockedAt?:Vec) {
 let disasterId=a.type==='frontierHazard'?('dangerId'in a?a.dangerId:'damageId'in a?a.damageId:undefined):a.type==='health'?a.evacuationDangerId:undefined;
 if(disasterId&&!w.frontierHazards?.disasters.some(d=>d.id===disasterId))disasterId=undefined;
 if(blockedAt&&w.frontierHazards){
  const hazards=w.frontierHazards;
  const floods=hazards.disasters.filter(d=>d.kind==='flashFlood'&&d.phase==='active'&&d.footprint&&disasterContains(d,blockedAt)&&!disasterContains(d,r.at));
  const flood=floods[0];
  // Attribute a block only when this one flood makes the difference for this exact edge.
  if(floods.length===1&&walkable({...w,frontierHazards:{...hazards,disasters:hazards.disasters.filter(d=>d!==flood)}},blockedAt,r.at))disasterId=flood.id;
 }
 if(phase==='interrupted'&&reason?.startsWith('泉水已淤塞')){
  const id=a.type==='gather'?a.resourceId:a.type==='waterSupply'&&a.operation==='fillSpring'?a.sourceId:undefined;
  const damage=w.resources.find(s=>s.id===id)?.floodDamage;
  if(damage?.clearedAt===null)disasterId=damage.disasterId;
 }
 const task=activityDescription(a);
 const description={
  selected:`选定了「${task}」`,
  travel:`为「${task}」实际迈出了第一步`,
  working:`已在现场开始「${task}」`,
  ended:`的「${task}」已结束执行`,
  completed:`办完了「${task}」`,
  interrupted:`的「${task}」中断${reason?'，'+reason:''}`,
  scheduled:`选定本次停留，下次可决定的时刻是第 ${r.decisionDue} 分钟`
 }[phase];
 emitLedgerEvent(w,{kind:'action',actors:[r.id],place:{...r.at},roomId:r.inside,roomAt:r.roomAt?{...r.roomAt}:null,
  ...(r.residency==='outside'&&r.regionalLocation?{regionalLocation:{...r.regionalLocation}}:{}),
  text:`${r.name}${description}。`,activityTrace:{planId,step,phase,actionType:a.type,...(disasterId?{disasterId}:{}),...(blockedAt?{blockedAt:{...blockedAt}}:{}),...('operation'in a?{operation:a.operation}:{})}});
}

export function noteActivityProgress(w:World,r:Resident,a:Activity,stage:'travelled'|'worked') {
 if(!a.trace||a.trace[stage])return;
 a.trace[stage]=true;
 recordActionPhase(w,r,a.action,a.planId,a.trace.step,stage==='travelled'?'travel':'working');
}

// Some contracts release both parties in one settlement, outside the resident's own turn.
export function closeReleasedActivities(w:World,tracked:Map<Resident,Activity>,eventStart:number) {
 for(const [r,a] of tracked){
  if(!a.trace||r.activity===a)continue;
  const alreadyRecorded=w.events.slice(eventStart).some(e=>e.activityTrace?.planId===a.planId&&e.activityTrace.step===a.trace!.step&&
   e.actors.includes(r.id)&&['completed','interrupted','ended'].includes(e.activityTrace.phase));
  if(alreadyRecorded)continue;
  if(r.status==='dead')recordActionPhase(w,r,a.action,a.planId,a.trace.step,'interrupted','本人离世');
  else recordActionPhase(w,r,a.action,a.planId,a.trace.step,'ended');
 }
}
