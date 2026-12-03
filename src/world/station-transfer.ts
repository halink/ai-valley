import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {StationPassage,StationTransferAction} from '../shared/station-transfer.js';
import type {VisitorJourney} from '../shared/visitor-journey.js';
import {visitorStageMinutes} from '../shared/visitor-journey.js';
import {emitEvent} from './events.js';
import {canDepart,knownStationDuration,passableEntry,postedStationRoutes,recordDeparture} from './migration.js';
import {same} from './navigation.js';
import {visitorJourneyCapable,visitorJourneyLocation} from './visitor-journey.js';
import {journeySupplyNote} from './visitor-guidance.js';
import {aidRelayForSecond,beginSecondAidRelay} from './outside-aid-relay.js';

const contact=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
export function stationPassage(w:World,r:Resident,id:string|undefined){
 return id?contact(w,r.id)?.passages?.find(p=>p.id===id):undefined;
}
const onRoute=(w:World)=>w.mode==='formal'&&w.scenario==='frontier'&&w.frontierSeasons?.worldId===w.id;
function westTenant(w:World,r:Resident){return w.stationHouse?.agreements.some(a=>['moving','atHome','visiting'].includes(a.status)&&a.members.some(m=>m.id===r.id));}

/** Only an actual staged arrival may supply the completed first leg. Older visits remain unmarked. */
export function recordTransferGate(w:World,r:Resident,j:VisitorJourney|undefined,eventId:string){
 const c=contact(w,r.id);
 if(!onRoute(w)||!c||!j||j.direction!=='valley'||j.progress!==0||j.family||j.dependent||westTenant(w,r))return;
 const previous=stationPassage(w,r,j.transferId);
 const started=previous?.returnStartedAt??j.firstStationDeparture;
 if(previous){previous.status='backAtGate';previous.backAt=w.minute;previous.events.push(eventId);}
 if(started===undefined||knownStationDuration(w,j.origin)!==j.duration)return;
 const id='gate:'+j.id;
 if(c.passages?.some(p=>p.id===id))return;
 (c.passages??=[]).push({id,personId:r.id,source:j.origin,sourceMinutes:j.duration,startedAt:started,gate:{...w.map.entrance},gateAt:w.minute,
  firstEvents:[...j.eventIds.slice(previous?.returnEventId?Math.max(0,j.eventIds.indexOf(previous.returnEventId)):0),eventId],events:[],status:'gate'});
}

function available(w:World,r:Resident):StationPassage|undefined{
 const c=contact(w,r.id);
 if(!onRoute(w)||!visitorJourneyCapable(w,r)||r.residency!=='visitor'||c?.phase!=='inTown'||c.journey||westTenant(w,r))return;
 const p=c.passages?.at(-1);
 return p?.status==='gate'?p:undefined;
}
export function stationTransferChoices(w:World,r:Resident):FormalOpportunity[]{
 const p=available(w,r);if(!p||r.inside||!same(r.at,p.gate))return [];
 const choice=(operation:StationTransferAction['operation'],label:string,destination?:string,aidNoticeId?:string):FormalOpportunity=>({
  id:'station-transfer.'+operation+'.'+p.id+(destination?'.'+destination:'')+(aidNoticeId?'.'+aidNoticeId:''),label,action:{type:'stationTransfer',operation,passageId:p.id,destination,...(aidNoticeId?{aidNoticeId}:{})}});
 const decline=choice('decline','本人留在谷中，不接着走另一条驿路。这次入谷行程保留。');
 if(!p.known)return [choice('read','在谷口亲读驿道方向与各站到谷口的基准路程，再决定是否转站。'),decline];
 if(r.homeId||canDepart(w,r))return [decline];
 return [...p.known.filter(s=>s.name!==p.source).flatMap(s=>{
  const ordinary=choice('depart',`本人从${p.source}实到谷口，现在改走${s.name}驿路，基准${s.minutes}分钟，每段另选，到站没有床位承诺。${journeySupplyNote(w,r,s.minutes)}`,s.name);
  const n=aidRelayForSecond(w,r,s.name);
  return n?[ordinary,choice('depart',`在谷口亲手再取${n.requesterName}已寄存的同一封原信，沿刚读的${s.name}原驿路逐段送往具名行栈。原期限第${n.expiresAt}分钟。`,s.name,n.id)]:[ordinary];
 }),decline];
}
export function transferTarget(w:World,r:Resident,a:StationTransferAction){
 const allowed=stationTransferChoices(w,r).some(o=>o.action.type==='stationTransfer'&&o.action.operation===a.operation&&o.action.passageId===a.passageId&&o.action.destination===a.destination&&o.action.aidNoticeId===a.aidNoticeId);
 return allowed?{target:{...w.map.entrance},duration:a.operation==='read'?5:1}:{target:r.at,duration:0,error:'本人、本次原站到谷口的行程或所读路牌已经变化'};
}
export function completeStationTransfer(w:World,r:Resident,a:StationTransferAction):string|null{
 const error=transferTarget(w,r,a).error;if(error)return error;
 const p=stationPassage(w,r,a.passageId)!,c=contact(w,r.id)!;
 const gateFact=(text:string)=>emitEvent(w,{kind:'action',actors:[r.id],place:{...r.at},text});
 if(a.operation==='read'){
  p.known=postedStationRoutes(w);
  p.events.push(gateFact(r.name+'在谷口读到驿程牌：'+p.known.map(s=>s.name+'距谷口'+s.minutes+'分钟').join('、')+'。').id);
  return null;
 }
 if(a.operation==='decline'){p.status='declined';p.events.push(gateFact(r.name+'在谷口自行结束本次中转打算，继续以访客身份在谷。').id);return null;}
 const next=p.known?.find(s=>s.name===a.destination&&s.name!==p.source);
 if(!next||!passableEntry(w)||knownStationDuration(w,next.name)!==next.minutes)return '原谷口受阻或路程与本人所读记录不符，不能出发';
 recordDeparture(w,r);
 const j:VisitorJourney={id:'transfer:'+r.id+':'+w.minute+':'+r.revision,transferId:p.id,origin:next.name,duration:next.minutes,progress:0,
  direction:'home',status:'travelling',stageRemaining:visitorStageMinutes(next.minutes),updatedAt:w.minute,needsAt:w.minute,reason:null,eventIds:[]};
 if(a.aidNoticeId)beginSecondAidRelay(w,aidRelayForSecond(w,r,next.name,a.aidNoticeId)!,r,j);
 p.destination=next.name;if(next.name===c.origin)p.destinationIsHome=true;p.destinationMinutes=next.minutes;p.departedAt=w.minute;p.secondId=j.id;p.status='outward';
 const e=emitEvent(w,{kind:'departure',populationChange:'endVisit',actors:[r.id],place:{...r.at},text:`${r.name}从${p.source}走到谷口后，自行接上${next.name}的${next.minutes}分钟驿路。随身原物带走，现从距离谷口0分钟处出发。`});
 p.events.push(e.id);j.eventIds.push(e.id);
 c.phase='travelling';c.lastDecisionAt=w.minute;c.journey={leftAt:w.minute,arriveAt:w.minute+next.minutes,nextCheckAt:w.minute+j.stageRemaining,blocked:false,staged:j};
 r.residency='outside';visitorJourneyLocation(r,j);r.decisionDue=w.minute+j.stageRemaining;r.revision++;
 return null;
}
