import type {Action,Building,FormalOpportunity,ModelDecision,Resident,World,WorldEvent} from '../shared/types.js';
import type {ReceptionLetter,ReceptionMailAction} from '../shared/reception-letter.js';
import {ordinaryVisitorJourney} from '../shared/visitor-journey.js';
import {commonsLeaseCount} from '../shared/commons.js';
import {foodHandoffSite} from './personal-food-gifts.js';
import {canObserve} from './knowledge.js';
import {endDecisionProtection} from './decision-protection.js';
import {knownAgeYears} from './time.js';
import {emitEvent,emitLedgerEvent} from './events.js';

const records=(w:World)=>w.receptionLetters??[];
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const able=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.health>0&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??-1)>=18;
const town=(w:World,r:Resident,q:Resident|undefined):q is Resident=>able(w,q)&&canObserve(w,r)&&canObserve(w,q)&&foodHandoffSite(w,r,q);
const vacancies=(w:World,b:Building)=>b.condition>0?Math.max(0,b.capacity-b.residents.length-commonsLeaseCount(w,b.id)):0;

/** Only invitations actually issued to an in-town visitor have a source letter. */
export function recordVisitorInvitation(w:World,host:Resident,guest:Resident,b:Building,e:WorldEvent){
 if(!w.frontierSeasons||guest.residency!=='visitor'||!guest.homeInvitation||!e.witnesses.includes(host.id)||!e.witnesses.includes(guest.id))return;
 const m:ReceptionLetter={id:e.id,host:host.id,guest:guest.id,house:b.id,offeredAt:e.at,ends:guest.homeInvitation.expiresAt,offerVacancies:vacancies(w,b),declined:[],facts:[e.id],issuedSite:{...e.place}};
 (w.receptionLetters??=[]).push(m);guest.homeInvitation.event=e.id;
}
export function recordVisitorWithdrawal(w:World,id:string|undefined,e:WorldEvent){
 const m=id&&records(w).find(m=>m.id===id),b=m&&w.buildings.find(b=>b.id===m.house);
 if(!m||!b||m.change||m.closed||e.actors[0]!==m.host||e.actors[1]!==m.guest||e.at>=m.ends)return;
 m.change={event:e.id,at:e.at,vacancies:vacancies(w,b),witnessedByGuest:e.witnesses.includes(m.guest)};m.facts.push(e.id);
}
export function recordVisitorReply(w:World,id:string|undefined,e:WorldEvent,result:'accepted'|'declined'){
 const m=id&&records(w).find(v=>v.id===id);
 if(!m||m.change||m.closed||e.actors[0]!==m.guest)return;
 m.closed={event:e.id,at:e.at,result};m.facts.push(e.id);
}
function road(w:World,r:Resident|undefined){
 if(!able(w,r)||!r.regionalLocation)return;
 const j=ordinaryVisitorJourney(w,r),s=r.regionalLocation;
 if(!j||j.family||j.dependent||j.pause||j.status!=='waiting'||j.progress<=0||j.progress>=j.duration||s.origin!==j.origin||s.progress!==j.progress||s.duration!==j.duration||s.routeId!==(j.routeId??j.id))return;
 if(w.migration?.regionalRescues?.some(t=>['searching','carrying'].includes(t.status)&&[t.carrierId,t.patientId].includes(r.id)))return;
 return j;
}
function canDeliver(w:World,r:Resident,m:ReceptionLetter){
 const b=road(w,person(w,m.guest)),a=road(w,r);
 return m.holder===r.id&&!!a&&!!b&&b.direction==='valley'&&a.origin===b.origin&&a.duration===b.duration&&Math.abs(a.progress-b.progress)<1e-9;
}
export function receptionChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!w.frontierSeasons||!able(w,r))return [];
 const out:FormalOpportunity[]=[];
 function add(a:ReceptionMailAction,label:string){out.push({id:'reception.'+a.operation+'.'+a.letterId+(a.operation==='ask'?'.'+a.carrier:''),label,action:a});}
 for(const m of records(w)){
  if(!m.change||m.change.witnessedByGuest||m.delivery)continue;
  const active=m.ends>w.minute,host=person(w,m.host),guest=person(w,m.guest),label=(guest?.name??'原访客')+'的同住邀请撤回原信';
  if(r.residency==='outside'){
   if(active&&canDeliver(w,r,m))add({type:'receptionMail',operation:'deliver',letterId:m.id},'在当前同一路标，把'+label+'亲手交给本人');
  }else if(m.holder===r.id){
   if(town(w,r,host))add({type:'receptionMail',operation:'return',letterId:m.id},'把'+label+'实物交回原房主');
  }else if(!m.holder&&active){
   if(m.request?.carrier===r.id&&town(w,r,host)){
    add({type:'receptionMail',operation:'take',letterId:m.id},'从房主手中亲自接下'+label+'，按本人路线带信');
    add({type:'receptionMail',operation:'decline',letterId:m.id},'当面谢绝代送'+label);
   }
   if(r.id===m.host&&m.request)add({type:'receptionMail',operation:'cancel',letterId:m.id},'收回尚未交付的代送请求，原信继续留在本人手中');
   if(r.id===m.host&&!m.request)for(const c of w.residents){
    if(c.residency==='visitor'&&c.id!==m.guest&&!m.declined.includes(c.id)&&town(w,r,c))
     add({type:'receptionMail',operation:'ask',letterId:m.id,carrier:c.id},'当面请'+c.name+'代送'+label+'，原件在本人手中等答复');
   }
  }
 }
 return out;
}
export function receptionTarget(w:World,r:Resident,a:ReceptionMailAction){
 const allowed=receptionChoices(w,r).some(o=>{const opt=o.action as ReceptionMailAction;return opt.operation===a.operation&&opt.letterId===a.letterId&&(a.operation!=='ask'||opt.operation==='ask'&&opt.carrier===a.carrier);});
 return {target:{...r.at},duration:1,error:allowed?undefined:'本人、原信、交接地点或原邀请期限已变化'};
}
export function completeReceptionMail(w:World,r:Resident,a:ReceptionMailAction):string|null{
 const error=receptionTarget(w,r,a).error;if(error)return error;
 const m=records(w).find(m=>m.id===a.letterId)!,host=person(w,m.host)!,guest=person(w,m.guest)!;
 if(a.operation==='deliver'){
  const j=road(w,r)!,other=road(w,guest)!,b=w.buildings.find(b=>b.id===m.house);
  const msg=r.name+'在'+j.origin+'驿路距谷口 '+j.progress+' 分钟的同一路标，把'+host.name+'撤回'+(b?.name??'原宅')+'同住邀请的原信交给'+guest.name+'。原期限为第 '+m.ends+' 分钟，邀请未留专床。';
  const e=emitLedgerEvent(w,{kind:'relationship',actors:[r.id,guest.id],place:{x:-1,y:-1},regionalLocation:{...r.regionalLocation!},receptionLetter:m.id,text:msg});
  m.facts.push(e.id);m.delivery={event:e.id,at:w.minute,carrier:r.id,station:j.origin,progress:j.progress,duration:j.duration,guestTrip:other.id,carrierTrip:j.id};delete m.holder;
  for(const [witness,otherPerson] of [[r,guest],[guest,r]]){
   witness.memories.push({eventId:e.id,receivedAt:w.minute,source:witness===r?'self':'heard',text:msg});
   if(witness.memories.length>80)witness.memories.shift();
   if(!witness.knownPeople.includes(otherPerson.id))witness.knownPeople.push(otherPerson.id);
   witness.revision++;witness.decisionDue=Math.min(witness.decisionDue,w.minute);
  }
  return null;
 }
 const partner=person(w,a.operation==='ask'?a.carrier:m.host)!;
 const text=a.operation==='cancel'?r.name+'收回尚未交付的代送请求，原信仍在自己手中。':a.operation==='ask'?r.name+'当面请'+partner.name+'代送给'+guest.name+'的同住邀请撤回原信。':a.operation==='take'?r.name+'从'+host.name+'手中接走撤回原信，自行决定何时走哪一段驿路。':a.operation==='decline'?r.name+'当面谢绝代送，原信留在'+host.name+'手中。':r.name+'将原信交回'+host.name+'。';
 const e=emitEvent(w,{kind:'relationship',actors:[...new Set([r.id,partner.id])],roomId:r.inside,roomAt:r.roomAt??null,place:{...r.at},witnesses:[r.id,partner.id],receptionLetter:m.id,text});
 m.facts.push(e.id);
 if(a.operation==='ask')m.request={carrier:a.carrier,event:e.id};
 else{delete m.request;if(a.operation==='take')m.holder=r.id;else if(a.operation==='decline')m.declined.push(r.id);else delete m.holder;}
 for(const id of e.witnesses){const p=person(w,id)!;p.revision++;p.decisionDue=Math.min(p.decisionDue,w.minute);}
 return null;
}
export function receiveOnRoad(w:World,r:Resident,revision:number,d:ModelDecision){
 const a=d.actions[0];if(revision!==r.revision||d.actions.length!==1||a?.type!=='receptionMail'||a.operation!=='deliver'||r.residency!=='outside')return {ok:false,error:'原路标交接已失效'};
 const error=completeReceptionMail(w,r,a);if(error)return {ok:false,error};
 endDecisionProtection(w,r,'decision');r.lastDecisionAt=w.minute;r.intention=d.intention.slice(0,160);return {ok:true};
}
export function knownReception(w:World,r:Resident){
 const j=ordinaryVisitorJourney(w,r);if(!j)return '';
 const trail=[...records(w)].reverse();
 const held=trail.filter(m=>m.holder===r.id).map(m=>'你正携带'+(person(w,m.host)?.name??'原房主')+'给'+(person(w,m.guest)?.name??'原访客')+'的同住邀请撤回原信。原邀请有效至第 '+m.ends+' 分钟。');
 const receipt=trail.find(v=>v.guest===r.id&&v.delivery?.guestTrip===j.id)?.delivery;
 if(receipt)held.push('你在距谷口 '+receipt.progress+' 分钟的路标亲收房主撤回同住邀请的原信。你可继续本段、停步或原路折返。');
 else{
  const offer=trail.find(v=>v.guest===r.id&&!v.closed&&v.ends>w.minute);
  if(offer?.change?.witnessedByGuest)held.push('你在谷内亲眼见到房主撤回了同住邀请。');
  else if(offer)held.push('你亲自在谷内收过同住邀请，有效至第 '+offer.ends+' 分钟，当时未留专床。远处的接待情况仍待当面核实。');
 }
 return held.join(' ');
}
export function recordReceptionChoice(w:World,r:Resident,a:Action,e:WorldEvent){
 if(a.type!=='visitorJourney'||!['continue','turnBack','rest'].includes(a.operation))return;
 const m=[...records(w)].reverse().find(v=>v.guest===r.id&&v.delivery?.guestTrip===a.journeyId&&!v.choice);
 if(!m)return;
 if(a.operation==='rest'&&!m.wait)m.wait={event:e.id,at:e.at};
 else if(a.operation==='continue'||a.operation==='turnBack')m.choice={event:e.id,at:e.at,operation:a.operation};
 else return;
 m.facts.push(e.id);
}
