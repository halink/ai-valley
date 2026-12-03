import type {DecisionContext,FormalOpportunity,ModelDecision,Resident,World} from '../shared/types.js';
import type {RegionalRescue,RegionalRescueAction,RoadHandoff} from '../shared/regional-rescue.js';
import type {VisitorJourney} from '../shared/visitor-journey.js';
import {activeCases,movementRate} from './health.js';
import {emitLedgerEvent} from './events.js';
import {DAY,knownAgeYears,calendar} from './time.js';
import {startVisitorJourney,visitorJourneyLocation} from './visitor-journey.js';
import {knownStationDuration,canDepart} from './migration.js';
import {dependentContacts} from './dependent-visit.js';
import {childCoveredAtOrigin,noteGuardianLeft} from './regional-guardians.js';

type Road=NonNullable<World['migration']>['contacts'][number];
const road=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const member=(w:World,id:string)=>road(w,id)?.person??w.residents.find(p=>p.id===id);
const trip=(w:World,id:string)=>road(w,id)?.journey?.staged;
const records=(w:World)=>w.migration?.regionalRescues??[];
const open=(h:RegionalRescue)=>['offered','agreed','searching','carrying'].includes(h.status);
const age=(w:World,p:Resident)=>knownAgeYears(p.bornAt,w.minute)??-1;
const alive=(p:Resident|undefined):p is Resident=>!!p&&p.residency==='outside'&&p.status==='alive'&&p.health>0;
const adult=(w:World,p:Resident|undefined):p is Resident=>alive(p)&&age(w,p)>=18&&p.canDecide&&p.canExpress;
const fit=(w:World,p:Resident)=>adult(w,p)&&p.health>30&&p.energy>=10&&movementRate(w,p)>0&&!p.pregnancy;
const kit=(p:Resident)=>(p.inventory.cloth??0)>=1&&(p.inventory.water??0)>=1;
function location(w:World,p:Resident){
 const c=road(w,p.id),j=c?.journey?.staged;if(!alive(p)||!c)return;
 const duration=knownStationDuration(w,c.origin);if(duration===null)return;
 if(j){const at=p.regionalLocation;if(!at||!['travelling','waiting'].includes(j.status)||!Number.isFinite(j.progress)||j.progress<0||j.progress>duration||at.routeId!==(j.routeId??j.id)||at.origin!==j.origin||at.duration!==j.duration||at.progress!==j.progress||j.origin!==c.origin||j.duration!==duration)return;return {origin:j.origin,duration:j.duration,progress:j.progress,j};}
 if(c.phase!=='offered'&&c.phase!=='home'||p.regionalLocation&&(p.regionalLocation.origin!==c.origin||p.regionalLocation.progress!==duration))return;
 return {origin:c.origin,duration,progress:duration,j:undefined};
}
const sameSite=(w:World,r:Resident,p:Resident)=>{const a=location(w,r),b=location(w,p);return !!a&&!!b&&a.origin===b.origin&&a.duration===b.duration&&a.progress===b.progress;};
function related(w:World,r:Resident,p:Resident){
 if(age(w,p)<0)return false;if(age(w,p)<18)return p.guardianIds.length===1&&p.guardianIds[0]===r.id;
 return r.knownPeople.includes(p.id)&&p.knownPeople.includes(r.id)&&(r.parents.includes(p.id)||p.parents.includes(r.id)||r.relations.some(v=>v.targetId===p.id&&(!!v.kin||!!v.adoptive||v.partner==='married')));
}
function companionsAllowed(j:VisitorJourney|undefined,other:string){
 return !j||(!j.dependent||[j.dependent.guardianId,j.dependent.childId].includes(other))&&(!j.family||j.family.companionId===other);
}
const blocked=(w:World,p:Resident)=>!p.canDecide||movementRate(w,p)===0;
const critical=(w:World,p:Resident)=>!p.canDecide&&(p.health<=20||activeCases(w,p.id).some(k=>k.stage==='critical'||k.severity>=85));
const activeHandoff=(h:RegionalRescue)=>h.handoffs?.at(-1)?.status==='offered'?h.handoffs.at(-1):undefined;
const currentHandoff=(h:RegionalRescue)=>h.handoffs?.filter(v=>v.status==='received').at(-1);
function carrierAuthority(w:World,h:RegionalRescue,g:Resident,p:Resident){
 const received=currentHandoff(h);
 if(received&&received.toId!==g.id)return false;
 if(!received)return related(w,g,p)&&(age(w,p)>=18?!h.guardianId:h.guardianId===g.id);
 if(age(w,p)<18&&(!h.guardianId||!p.guardianIds.includes(h.guardianId)||!p.guardianIds.includes(g.id)))return false;
 if(received.basis==='patientConsent')return received.patientSignedAt!==undefined&&p.canDecide&&p.canExpress;
 return !p.canExpress&&critical(w,p)&&related(w,g,p);
}
function allowed(w:World,h:RegionalRescue,g:Resident,p:Resident){
 const site=location(w,p);return !!site&&site.origin===h.origin&&site.duration===h.duration&&fit(w,g)&&alive(p)&&!p.refusesCare&&carrierAuthority(w,h,g,p)&&sameSite(w,g,p)&&
   !(h.patientCouldDecideAtPickup===false&&p.canDecide)&&
   (!h.patientJourney||h.patientJourney===trip(w,p.id)?.id)&&(!h.carrierJourney||h.carrierJourney===trip(w,g.id)?.id)&&
   (h.basis==='appointment'?h.acceptedAt!==undefined&&blocked(w,p):critical(w,p));
}
function record(w:World,h:RegionalRescue,who:Resident,message:string,others:Resident[]=[]){
 const at=location(w,who);const event=emitLedgerEvent(w,{kind:'care',actors:[who.id,...others.map(p=>p.id)],place:{x:-1,y:-1},...(at?{regionalLocation:{origin:at.origin,duration:at.duration,progress:at.progress,routeId:'regional-road:'+at.origin}}:{}),text:message});
 h.facts.push({id:event.id,at:w.minute,text:message});h.version++;
 for(const p of [who,...others]){if(p.canExpress)p.memories=[...p.memories,{eventId:event.id,receivedAt:w.minute,source:'self' as const,text:message}].slice(-80);p.revision++;p.decisionDue=w.minute;}
 return event.id;
}
function lock(w:World,h:RegionalRescue,p:Resident,otherId:string){
 const j=trip(w,p.id);if(!j||!companionsAllowed(j,otherId))return;
 j.status='waiting';j.stageRemaining=0;j.updatedAt=w.minute;delete j.pause;if(j.family)delete j.family.ready;if(j.dependent){delete j.dependent.ready;delete j.dependent.checkAt;}
 p.decisionDue=w.minute;
}
function close(w:World,h:RegionalRescue,who:Resident,status:RegionalRescue['status'],msg:string){
 const pending=activeHandoff(h);if(pending)pending.status='interrupted';
 const ids=[who.id===h.patientId?h.carrierId:h.patientId,...(pending?[pending.toId]:[])];
 const witnesses=ids.map(id=>member(w,id)).filter((v):v is Resident=>!!v&&sameSite(w,who,v));
 h.status=status;delete h.stage;const fact=record(w,h,who,msg,witnesses);pending?.eventIds.push(fact);
}
function canSearch(w:World,g:Resident,h:RegionalRescue){
 const at=location(w,g);return fit(w,g)&&kit(g)&&!!at&&!at.j&&at.origin===h.origin&&at.duration===h.duration&&!canDepart(w,g)&&dependentContacts(w,g).every(c=>childCoveredAtOrigin(w,g.id,c.id));
}
function newRecord(w:World,g:Resident,p:Resident,destination:RegionalRescue['destination'],basis:RegionalRescue['basis']):RegionalRescue{
 const t=location(w,p)!;return {id:'road-rescue:'+p.id+':'+w.minute+':'+p.revision,patientId:p.id,carrierId:g.id,origin:t.origin,duration:t.duration,marker:t.j?t.progress:t.duration-30,destination,basis,...(age(w,p)<18?{guardianId:g.id}:{}),status:basis==='emergency'?'agreed':'offered',version:0,createdAt:w.minute,expiresAt:w.minute+DAY,...(t.j?{patientJourney:t.j.id}:{}),facts:[]};
}
function available(w:World,g:Resident,p:Resident){
 if(!fit(w,g)||!alive(p)||p.id===g.id||p.refusesCare||!related(w,g,p)||!sameSite(w,g,p)||!kit(g))return false;
 return companionsAllowed(trip(w,p.id),g.id)&&companionsAllowed(trip(w,g.id),p.id)&&
   !records(w).some(v=>(open(v)&&[v.carrierId,v.patientId].some(id=>id===g.id||id===p.id))||
   (v.patientId===p.id&&v.carrierId===g.id&&['declined','cancelled'].includes(v.status)&&v.expiresAt>w.minute));
}
// Only the holder can propose a handoff. A passerby has no knowledge of any rescue until personally addressed.
function transferBasis(w:World,h:RegionalRescue,g:Resident,p:Resident,next:Resident):RoadHandoff['basis']|undefined{
 const site=location(w,next),j=site?.j,pj=trip(w,p.id),gj=trip(w,g.id);
 if(!site||!j||!pj||!gj||h.stage||h.status!=='carrying'||w.minute>=h.expiresAt||!allowed(w,h,g,p)||[g.id,p.id].includes(next.id)||
   site.progress<=0||site.progress>=h.duration||!sameSite(w,next,p)||j.status!=='waiting'||j.pause||j.family||j.dependent||
   !fit(w,next)||!kit(next)||records(w).some(v=>v!==h&&open(v)&&[v.patientId,v.carrierId].includes(next.id)))return;
 // A dependent trip remains coupled to its legal escort. It cannot be reassigned to a passerby.
 if(pj.dependent||gj.dependent)return;
 if((pj.family||gj.family)&&(pj.family?.companionId!==g.id||gj.family?.companionId!==p.id))return;
 if(age(w,p)<18&&(!h.guardianId||!p.guardianIds.includes(next.id)||!p.guardianIds.includes(g.id)))return;
 if(p.canExpress&&p.canDecide)return 'patientConsent';
 if(!p.canExpress&&h.basis==='emergency'&&critical(w,p)&&related(w,next,p))return 'onsiteEmergency';
}
function meeting(w:World,h:RegionalRescue,q:RoadHandoff){
 const g=member(w,q.fromId),p=member(w,h.patientId),next=member(w,q.toId);
 if(!g||!p||!next||h.carrierId!==g.id||q.expiresAt<=w.minute||trip(w,g.id)?.id!==q.fromJourney||
    trip(w,p.id)?.id!==q.patientJourney||trip(w,next.id)?.id!==q.toJourney||trip(w,p.id)?.progress!==q.progress)return false;
 return transferBasis(w,h,g,p,next)===q.basis;
}
function relayChoices(w:World,r:Resident,h:RegionalRescue,peers:Resident[],rows:FormalOpportunity[]){
 if(h.status!=='carrying'||h.stage||w.minute>=h.expiresAt)return;
 const g=member(w,h.carrierId),p=member(w,h.patientId);if(!g||!p)return;
 const q=activeHandoff(h);
 const add=(operation:RegionalRescueAction['operation'],next:Resident,label:string)=>{
  const a:RegionalRescueAction={type:'regionalRescue',operation,patientId:p.id,carrierId:g.id,destination:h.destination,recordId:h.id,version:h.version,successorId:next.id,...(q?{handoffId:q.id}:{})};
  rows.push({id:'road-rescue.'+operation+'.'+h.id+'.'+next.id,label,action:a});};
 if(!q){
  if(r.id!==g.id)return;
  for(const next of peers)if(transferBasis(w,h,g,p,next)&&!h.handoffs?.some(v=>v.toId===next.id&&v.progress===trip(w,p.id)?.progress&&v.status==='declined'))
   add('offerHandoff',next,'本人在当前路标向眼前的'+next.name+'提议接替，把'+p.name+'沿原驿路送往原定地点。未实际交接前仍由我护送。');
  return;
 }
 const next=member(w,q.toId);if(q.expiresAt<=w.minute||!next||![g.id,p.id,next.id].includes(r.id)||!sameSite(w,r,p)||!sameSite(w,next,g))return;
 add('refuseHandoff',next,'本人谢绝或撤回这次换人，保留当前所在地和原护送安排。');
 if(!meeting(w,h,q))return;
 if(r.id===p.id&&q.basis==='patientConsent'&&q.patientSignedAt===undefined)
  add('signHandoff',next,'我本人同意在这个路标，由'+next.name+'接替'+g.name+'，只把我送往原定地点。');
 if(r.id===next.id&&(q.basis==='onsiteEmergency'||q.patientSignedAt!==undefined))
  add('receiveHandoff',next,'本人当面接受这一次接替，以本人一份布和一份水接起'+p.name+'，下一段另选。');
}
function applyHandoff(w:World,h:RegionalRescue,a:RegionalRescueAction,r:Resident,g:Resident,p:Resident){
 const next=member(w,a.successorId!)!,q=activeHandoff(h),company=[g,p,next].filter(v=>v.id!==r.id);
 if(a.operation==='offerHandoff'){
  const position=trip(w,p.id)!.progress,basis=transferBasis(w,h,g,p,next)!;
  const signed:RoadHandoff={id:h.id+':handoff:'+h.version,fromId:g.id,toId:next.id,fromJourney:trip(w,g.id)!.id,toJourney:trip(w,next.id)!.id,patientJourney:trip(w,p.id)!.id,progress:position,offeredAt:w.minute,expiresAt:Math.min(h.expiresAt,w.minute+30),basis,status:'offered',eventIds:[]};
  (h.handoffs??=[]).push(signed);signed.eventIds.push(record(w,h,r,g.name+'在距谷口 '+position+' 的路标，当面提出把'+p.name+'交给'+next.name+'。沿原驿路前往'+(h.destination==='home'?h.origin:'谷口')+'，原单及期限继续有效。',company));return;
 }
 if(!q)return;
 if(a.operation==='refuseHandoff'){q.status='declined';q.eventIds.push(record(w,h,r,r.name+'当面谢绝或撤回这份具名交接。原护送人仍为'+g.name+'，患者留在实际路标。',company));return;}
 if(a.operation==='signHandoff'){q.patientSignedAt=w.minute;q.eventIds.push(record(w,h,r,p.name+'本人当面独立署名，同意由'+next.name+'接替，仅至原定落点。此时仍由'+g.name+'护送。',company));return;}
 q.status='received';q.receivedAt=w.minute;h.firstCarrierId??=g.id;h.carrierId=next.id;h.carrierJourney=q.toJourney;
 next.inventory.cloth!--;next.inventory.water!--;
 // An old two-adult itinerary cannot later move either party under the earlier pair's consent.
 const oldJourney=trip(w,g.id)!,patientTrip=trip(w,p.id)!;
 if(oldJourney.family?.companionId===p.id&&patientTrip.family?.companionId===g.id){delete oldJourney.family;delete patientTrip.family;}
 for(const v of [oldJourney,patientTrip,trip(w,next.id)!]){v.status='waiting';v.stageRemaining=0;v.updatedAt=w.minute;}
 q.eventIds.push(record(w,h,r,next.name+'在距谷口 '+q.progress+' 的原路标，使用本人一份布与一份水，从'+g.name+'手中实际接起'+p.name+'。'+(q.basis==='onsiteEmergency'?'依据为现场危重和原有亲属救护资格。':'依据为患者本人当面署名。')+'原护送人留在原地，下一段另行决定。',company));
}
export function regionalRescueChoices(w:World,r:Resident){
 const out:FormalOpportunity[]=[];if(!w.frontierSeasons||!w.migration||!alive(r)||!r.canExpress)return out;
 const add=(op:RegionalRescueAction['operation'],h:RegionalRescue,label:string,newOffer=false)=>{
  const a:RegionalRescueAction={type:'regionalRescue',operation:op,patientId:h.patientId,carrierId:h.carrierId,destination:h.destination,...(newOffer?{}:{recordId:h.id,version:h.version})};
  out.push({id:'road-rescue.'+op+'.'+h.patientId+'.'+h.carrierId+'.'+h.destination,label,action:a});};
 const peers=w.migration.contacts.map(c=>member(w,c.id)).filter((p):p is Resident=>!!p);
 if(r.canDecide&&age(w,r)>=6)for(const g of peers){
  if(!available(w,g,r))continue;
  if(!trip(w,r.id)&&![road(w,r.id)?.phase,road(w,g.id)?.phase].includes('offered'))continue;
  for(const dest of ['home','valley'] as const){const h=newRecord(w,g,r,dest,'appointment');add('appoint',h,'本人向'+g.name+'提出驿路接应，约在距谷口'+h.marker+'的路标。只有在我届时不能自行行动、实际相遇时，才可送到'+(dest==='home'?h.origin:'谷口')+'。',true);}
 }
 if(fit(w,r))for(const p of peers){
  const j=trip(w,p.id);if(!j||j.progress<=0||j.progress>=j.duration||!trip(w,r.id)||!critical(w,p)||!available(w,r,p))continue;
  const h=newRecord(w,r,p,j.progress<=j.duration/2?'valley':'home','emergency');
  add('emergency',h,'本人在眼前见到'+p.name+'已危重且不能决定，使用自己的布水将其有限搬往较近的'+(h.destination==='valley'?'谷口':'原驿站')+'。每段须重验。',true);
 }
 for(const h of records(w)){
  relayChoices(w,r,h,peers,out);
  if(!open(h)||![h.patientId,h.carrierId].includes(r.id)||w.minute>=h.expiresAt)continue;
  const p=member(w,h.patientId),g=member(w,h.carrierId);if(!p||!g)continue;
  // A separated party cannot know a new remote answer or condition. A previous signed appointment remains known.
  if(h.status==='offered'&&!sameSite(w,g,p)&&r.id!==p.id)continue;
  add('cancel',h,'本人停止使用这份接应安排。保留所在地点与原有身份。');
  if(h.status==='carrying'&&r.id===p.id)add('wait',h,'本人暂不表示停止，稍后仍可要求就地停下。');
  if(!r.canDecide)continue;
  if(h.status==='offered'&&r.id===g.id&&fit(w,g)&&sameSite(w,g,p)&&p.canDecide&&p.canExpress){
   add('accept',h,'我本人当面同意这次路标与落点。另行决定何时前往，只帮这一次。');add('decline',h,'本人谢绝这次路标接应。');}
  if(r.id!==g.id)continue;
  if(h.status==='agreed'&&canSearch(w,g,h))add('goToMarker',h,'本人从原驿站步行至约定的旧路标，途中不获知家人的新位置。');
  if(h.status==='searching'&&!h.stage&&fit(w,g)&&trip(w,g.id)?.progress!==h.marker)add('approach',h,'本人再走至多30分钟，按已知的原路标接应。');
  if(['agreed','searching'].includes(h.status)&&kit(g)&&trip(w,p.id)&&trip(w,g.id)&&allowed(w,h,g,p)&&companionsAllowed(trip(w,g.id),p.id)&&companionsAllowed(trip(w,p.id),g.id))add('pickUp',h,'本人现场核实原同意及失能，付自己的布水，接起眼前的'+p.name+'。');
  if(h.status==='carrying'&&!h.stage&&!activeHandoff(h)&&allowed(w,h,g,p))add('carry',h,'本人再搬运至多30分钟，沿这条驿路向原约定落点前进。');
  if(h.status==='searching'&&!h.stage&&trip(w,g.id)?.progress===h.marker)add('wait',h,'本人在原路标等30分钟，仍须现场见到家人。');
 }
 return out;
}
export function rescueControls(w:World,r:Resident){return records(w).some(h=>h.status==='carrying'&&[h.carrierId,h.patientId].includes(r.id)||h.status==='searching'&&h.carrierId===r.id);}
export function rescueCandidate(w:World,r:Resident){
 if(!alive(r)||!r.canExpress||r.decisionDue>w.minute||!w.frontierSeasons)return false;
 if(!trip(w,r.id)&&!records(w).some(h=>open(h)&&(r.id===h.patientId||r.id===h.carrierId)))return false;
 return regionalRescueChoices(w,r).some(c=>c.action.type==='regionalRescue'&&!['appoint','cancel'].includes(c.action.operation))||
   rescueControls(w,r)&&r.canExpress;
}
export function rescueContext(w:World,r:Resident,base?:DecisionContext){
 const choices=regionalRescueChoices(w,r);
 if(base&&!rescueControls(w,r)){base.outside!.choices.push(...choices);return base;}
 return {outside:{origin:road(w,r.id)!.origin,notice:'你只知道自己的路程、亲自见过的约定及眼前的实际情况。搬运到谷口或驿站后，接诊、居住与财物均须另办。',choices},actor:{id:r.id,name:r.name,at:{...r.at},homeId:r.homeId,traits:r.traits,inventory:{...r.inventory},skills:r.skills,energy:r.energy,hunger:r.hunger,health:r.health,intention:r.intention,lastFailure:r.lastFailure},minute:w.minute,season:calendar(w.minute).season,weather:w.weather,bounds:{width:w.map.width,height:w.map.height},people:[],buildings:[],resources:[],plots:[],offers:[],proposals:[],knownLand:[],memories:r.memories.slice(-6)} satisfies DecisionContext;
}
export function applyRegionalRescue(w:World,r:Resident,revision:number,d:ModelDecision){
 const a=d.actions[0];if(revision!==r.revision||d.actions.length!==1||a?.type!=='regionalRescue'||!regionalRescueChoices(w,r).some(c=>{const v=c.action;return v.type==='regionalRescue'&&v.operation===a.operation&&v.patientId===a.patientId&&v.carrierId===a.carrierId&&v.recordId===a.recordId&&v.version===a.version&&v.destination===a.destination&&v.successorId===a.successorId&&v.handoffId===a.handoffId;}))return {ok:false,error:'本人位置、原约定、现场权限或救护条件已经改变'};
 const g=member(w,a.carrierId)!,p=member(w,a.patientId)!;
 const h=a.recordId?records(w).find(v=>v.id===a.recordId)!:newRecord(w,g,p,a.destination,a.operation==='emergency'?'emergency':'appointment');
 if(!a.recordId)(w.migration!.regionalRescues??=[]).push(h);
 if(a.successorId)applyHandoff(w,h,a,r,g,p);
 if(a.operation==='appoint')record(w,h,p,p.name+'当面向'+g.name+'提出只在失能时接应，旧路标距谷口'+h.marker+'，终点为'+(h.destination==='valley'?'谷口':h.origin)+'。',[g]);
 if(a.operation==='accept'){h.status='agreed';h.acceptedAt=w.minute;record(w,h,g,g.name+'当面同意原路标与单次终点，仍需亲自上路。',[p]);}
 if(a.operation==='decline'||a.operation==='cancel')close(w,h,r,a.operation==='decline'?'declined':'cancelled',r.name+'本人谢绝或撤回本次接应，其他人的地点、财物和权利保留。');
 if(a.operation==='goToMarker'){
  const c=road(w,g.id)!,j=startVisitorJourney(w,g,h.origin,h.duration,undefined,undefined,true);h.carrierJourney=j.id;h.status='searching';c.phase='travelling';c.lastChoice='travel';c.lastDecisionAt=w.minute;c.journey={leftAt:w.minute,arriveAt:w.minute+h.duration,nextCheckAt:w.minute+30,blocked:false,staged:j};noteGuardianLeft(w,g.id);lock(w,h,g,p.id);
  record(w,h,g,g.name+'实际从原驿站出发前往此前约定的路标，路标不能证明家人现在仍在该处。');
 }
 if(a.operation==='pickUp'||a.operation==='emergency'){
  h.patientJourney=trip(w,p.id)!.id;h.carrierJourney=trip(w,g.id)!.id;lock(w,h,g,p.id);lock(w,h,p,g.id);
  g.inventory.cloth!--;g.inventory.water!--;h.status='carrying';h.pickedAt=w.minute;h.patientCouldDecideAtPickup=p.canDecide;
  record(w,h,g,g.name+'在同一驿路位置亲自见到并接起'+p.name+'，用本人1份布与1份清水。依据为'+(h.basis==='emergency'?'现场危重且已不能自主决定，当事人健康 '+Math.round(p.health)+'/100':'本人事先同意的单次约定')+'。',[p]);
 }
 if(['carry','emergency','pickUp','goToMarker','approach'].includes(a.operation)){h.stage={remaining:30,updatedAt:w.minute};g.decisionDue=w.minute+30;}
 if(a.operation==='wait'){g.decisionDue=w.minute+30;g.revision++;}
 if(r.decisionDue<=w.minute)r.decisionDue=w.minute+15;
 r.intention=d.intention.slice(0,160);r.lastDecisionAt=w.minute;r.revision++;w.revision++;return {ok:true};
}
export function advanceRegionalRescues(w:World,enter:(c:Road)=>void,gate:()=>boolean){
 const handled=new Set<string>();
 for(const h of records(w)){
  if(!open(h))continue;
  const g=member(w,h.carrierId),p=member(w,h.patientId);if(!g||!p)continue;
  const q=activeHandoff(h);
  if(q&&!meeting(w,h,q)){
   q.status=q.expiresAt<=w.minute?'expired':'interrupted';
   const witnesses=[p,member(w,q.toId)].filter((v):v is Resident=>!!v&&sameSite(w,g,v));
   q.eventIds.push(record(w,h,g,'具名交接未完成。原路标、本人能力、权限、材料或面签期限发生变化。患者没有被转交。',witnesses));
  }
  if(w.minute>=h.expiresAt){close(w,h,g,'expired','原接应期限已过，仍留在各自实际位置。');continue;}
  if(h.basis==='appointment'&&!h.patientJourney&&trip(w,p.id)?.origin===h.origin)h.patientJourney=trip(w,p.id)!.id;
  if(h.status!=='searching'&&h.status!=='carrying')continue;
  const j=trip(w,g.id),pj=trip(w,p.id),carrying=h.status==='carrying';
  if(!fit(w,g)||!j||!location(w,g)||h.carrierJourney!==j.id||carrying&&(!pj||!allowed(w,h,g,p))){close(w,h,g,'interrupted','护送人能力、现场意愿、身份、危急状态或真实路线改变，在实际位置停止。');continue;}
  handled.add(g.id);if(carrying)handled.add(p.id);
  j.updatedAt=w.minute;if(carrying)pj!.updatedAt=w.minute;
  if(!h.stage)continue;
  const goal=carrying?(h.destination==='valley'?0:h.duration):h.marker,elapsed=Math.min(h.stage.remaining,Math.max(0,w.minute-h.stage.updatedAt)),rate=movementRate(w,g)*(carrying?0.5:1);
  const delta=Math.min(Math.abs(goal-j.progress),elapsed*rate);j.progress+=Math.sign(goal-j.progress)*delta;h.stage.remaining-=elapsed;h.stage.updatedAt=w.minute;
  if(Math.abs(goal-j.progress)<1e-9)j.progress=goal;visitorJourneyLocation(g,j);if(carrying){pj!.progress=j.progress;visitorJourneyLocation(p,pj!);}
  if(j.progress!==goal&&h.stage.remaining>1e-9)continue;
  delete h.stage;g.decisionDue=w.minute;
  if(!carrying||j.progress!==goal){record(w,h,g,carrying?'搬运本段已结束，须本人另行决定。':j.progress===goal?'本人实际抵达原约路标，只能确认眼前的人。':'走完这段接应路程，须另行决定。',carrying?[p]:[]);continue;}
  if(goal===0&&!gate()){record(w,h,g,'实际到了谷口外，但通路受阻，保持门外原地。',[p]);continue;}
  close(w,h,g,'delivered',goal===0?'两人沿原路实际到达可通的谷口，只办理访客入谷。':'两人沿原路实际到达原驿站，本次搬运结束。');
  for(const r of [g,p]){const c=road(w,r.id)!;if(goal===0){enter(c);continue;}
   c.journey!.staged!.status='returned';c.journey=null;c.phase='home';c.futureAt=w.minute+14*DAY;r.decisionDue=c.futureAt;r.revision++;}
 }
 return handled;
}
