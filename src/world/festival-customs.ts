import type {CultureAction,CultureEvent,FestivalStatement} from '../shared/culture.js';
import type {Resident,World,WorldEvent} from '../shared/types.js';
import {emitEvent} from './events.js';
import {canObserve} from './knowledge.js';
import {coLocated} from './proximity.js';
import {DAY,calendar,ageYears} from './time.js';

export function festivalHistory(w:World){return [...(w.culture?.settledEvents??[]),...(w.culture?.events??[])];}
export function recordFestivalWords(e:CultureEvent,r:Resident,event:WorldEvent){
 if(e.kind!=='festival'||e.openedAt===null||!event.speechText)return;
 const listeners=event.actors.filter(id=>id!==r.id&&event.witnesses.includes(id));
 if(listeners.length)(e.statements??=[]).push({id:event.id,speakerId:r.id,text:event.speechText,at:event.at,listeners});
}
export function isTeachingDecision(a:CultureAction){return ['teachCustom','acceptCustom','declineCustom'].includes(a.operation);}
function teaching(w:World,a:CultureAction){return w.culture?.teachings?.find(t=>t.id===a.teachingId);}
function source(w:World,id?:string){return id?festivalHistory(w).find(e=>e.id===id&&e.kind==='festival'&&e.openedAt!==null):undefined;}
function statement(e:CultureEvent|undefined,id?:string){return e?.statements?.find(s=>s.id===id);}
function withinHearing(w:World,r:Resident,other?:Resident){return !!other&&other.id!==r.id&&other.canExpress&&other.canDecide&&ageYears(other.bornAt,w.minute)>=6&&canObserve(w,other)&&canObserve(w,r)&&coLocated(w,r,other,2);}
export function teachingError(w:World,r:Resident,a:CultureAction):string|null {
 if(a.operation==='teachCustom'){
  const s=statement(source(w,a.eventId),a.statementId),other=w.residents.find(p=>p.id===a.targetId);
  if(!s||s.speakerId!==r.id||!other||!r.knownPeople.includes(other.id)||!withinHearing(w,r,other))return '须以本人在真实节庆中有人听见的原话，亲自传给身边相识的人';
  if(w.culture?.teachings?.some(t=>t.statementId===s.id&&t.learnerId===other.id&&(t.status!=='offered'||w.minute<t.expiresAt)))return '这位居民已收到或答复同一传授';
  return null;
 }
 const t=teaching(w,a);
 if(!t||t.learnerId!==r.id||t.status!=='offered'||t.expiresAt<=w.minute)return '本人没有仍待答复的这次传授';
 if(a.operation==='acceptCustom'&&!withinHearing(w,r,w.residents.find(p=>p.id===t.teacherId)))return '学做须授受双方仍在彼此身边';
 return null;
}
export function completeTeaching(w:World,r:Resident,a:CultureAction){
 const error=teachingError(w,r,a);if(error)return error;
 const state=w.culture!;
 if(a.operation==='teachCustom'){
  const e=source(w,a.eventId)!,s=statement(e,a.statementId)!,other=w.residents.find(p=>p.id===a.targetId)!;
  const receipt=emitEvent(w,{kind:'conversation',occasionId:e.id,actors:[r.id,other.id],place:{...r.at},speechText:s.text,text:r.name+'亲自向'+other.name+'讲起“'+e.name+'”的做法，复述自己当场的话：“'+s.text+'”。'});
  (state.teachings??=[]).push({id:'festival-teaching:'+state.nextSerial++,sourceId:e.id,statementId:s.id,teacherId:r.id,learnerId:other.id,offeredAt:w.minute,expiresAt:w.minute+DAY,status:'offered',offerFact:receipt.id});
 }else{
  const t=teaching(w,a)!,accept=a.operation==='acceptCustom';
  const receipt=emitEvent(w,{kind:'action',occasionId:t.sourceId,actors:[r.id],place:{...r.at},text:r.name+(accept?'在传授人面前亲自接受学习':'自行谢绝学习')+'这次节庆做法。'});
  t.status=accept?'accepted':'declined';t.responseAt=w.minute;t.responseFact=receipt.id;
 }
 r.revision++;return null;
}
export function practiceError(w:World,r:Resident,a:CultureAction,e:CultureEvent):string|null {
 const t=teaching(w,a),first=t&&source(w,t.sourceId);
 if(!t||t.status!=='accepted'||t.learnerId!==r.id||!first||first.status!=='finished'||first.id===e.id||e.kind!=='festival'||e.status!=='held'||e.openedAt===null||first.buildingId!==e.buildingId||!statement(first,t.statementId))return '须本人接受过具体传授，随后在同一场地另一场实际举行的节庆中自愿采用';
 const from=calendar(first.openedAt!),to=calendar(e.openedAt);
 if(from.year===to.year&&from.season===to.season)return '两场实际举行的节庆须分属不同季期';
 if(w.culture?.customs?.some(c=>c.teachingId===t.id&&c.occasionId===e.id))return '本场已记下本人对该次传授的采用';
 return null;
}
export function recordPractice(w:World,e:CultureEvent,r:Resident,a:CultureAction,words:FestivalStatement){
 const t=teaching(w,a)!;
 (w.culture!.customs??=[]).push({sourceId:t.sourceId,statementId:t.statementId,teachingId:t.id,occasionId:e.id,practiceId:words.id,practitionerId:r.id,at:w.minute});
}
export function festivalCustomChoices(w:World,r:Resident,add:(key:string,label:string,a:CultureAction)=>void){
 const state=w.culture;if(!state)return;
 for(const t of state.teachings??[])if(t.learnerId===r.id){
  const e=source(w,t.sourceId),s=statement(e,t.statementId);if(!e||!s)continue;
  if(t.status==='offered'&&t.expiresAt>w.minute){
   for(const operation of ['acceptCustom','declineCustom'] as const)add(operation+'.'+t.id,(operation==='acceptCustom'?'亲自接受学习':'谢绝学习')+'“'+e.name+'”的做法：“'+s.text+'”。答复期限为一个游戏日。',{type:'culture',operation,teachingId:t.id});
  }else if(t.status==='accepted')for(const next of state.events.filter(n=>n.status==='held'&&n.buildingId===e.buildingId)){
   add('practice.'+t.id+'.'+next.id,'在“'+next.name+'”独立采用曾学的做法：“'+s.text+'”。用 text 写下此刻本人怎样做。',{type:'culture',operation:'practiceCustom',teachingId:t.id,eventId:next.id,text:'我记得当初传给我的话：“'+s.text.slice(0,190)+'”。今天我也照着做。'});
  }
 }
 const neighbours=w.residents.filter(p=>r.knownPeople.includes(p.id)&&withinHearing(w,r,p));if(!neighbours.length)return;
 for(const e of festivalHistory(w))for(const s of e.statements??[])if(s.speakerId===r.id)for(const to of neighbours){
  add('teach.'+s.id+'.'+to.id,'亲自把“'+e.name+'”中自己说过的做法传给'+to.name+'：“'+s.text+'”。',{type:'culture',operation:'teachCustom',eventId:e.id,statementId:s.id,targetId:to.id});
 }
}
