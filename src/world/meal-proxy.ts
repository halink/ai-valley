import type {Action,FormalOpportunity,Resident,World} from '../shared/types.js';
import type {MealMandate,MealProxyAction} from '../shared/meal-proxy.js';
import type {FoodLot} from '../shared/food.js';
import {knownAgeYears,DAY} from './time.js';
import {canObserve} from './knowledge.js';
import {foodHandoffSite} from './personal-food-gifts.js';
import {foodTransaction} from './food.js';
import {routeFood} from './food-routes.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {hasReceipt} from './receipts.js';

const scope='receive-one-prepared-meal';
const records=(w:World)=>w.mealMandates??[];
const person=(w:World,id:string)=>w.residents.find(p=>p.id===id);
const open=(m:MealMandate)=>m.status==='offered'||m.status==='active';
const adult=(w:World,p:Resident|undefined):p is Resident=>!!p&&p.residency==='resident'&&p.status==='alive'&&Number.isFinite(p.health)&&p.health>0&&(knownAgeYears(p.bornAt,w.minute)??-1)>=18;
const capable=(w:World,p:Resident|undefined):p is Resident=>adult(w,p)&&p.canExpress&&p.canDecide&&canObserve(w,p);
const nextId=(w:World,r:Resident)=>'meal-proxy:'+r.id+':'+(records(w).filter(m=>m.principalId===r.id).length+1);
const delivered=(id:string)=>'meal-proxy:received:'+id;
const binding=(m:MealMandate)=>JSON.stringify([m.id,m.principalId,m.agentId,m.principalBorn,m.agentBorn,m.offeredAt,m.expiresAt,m.days,scope]);
const cases=(w:World,p:Resident)=>w.health?.cases.filter(c=>c.personId===p.id&&c.stage!=='resolved'&&c.capacity?.decide===true&&c.resolvedAt===null)??[];

function validShape(a:MealProxyAction){
 const keys=a.operation==='designate'?['type','operation','mandateId','agentId','days']:a.operation==='receive'?['type','operation','mandateId','caseId']:['type','operation','mandateId'];
 return ['designate','accept','withdraw','receive'].includes(a.operation)&&Object.keys(a).length===keys.length&&keys.every(k=>Object.hasOwn(a,k))&&typeof a.mandateId==='string';
}
function hasSignature(w:World,m:MealMandate,stage:'designate'|'accept'){
 const at=stage==='designate'?m.offeredAt:m.acceptedAt,first=stage==='designate'?m.principalId:m.agentId,second=first===m.principalId?m.agentId:m.principalId;
 const e=w.events.find(f=>f.id===(stage==='designate'?m.offerEvent:m.acceptEvent));
 return at!==null&&e?.at===at&&at>=m.offeredAt&&at<m.expiresAt&&at<=w.minute&&e.kind==='care'&&e.actors.length===2&&e.actors[0]===first&&e.actors[1]===second&&e.witnesses.includes(first)&&e.witnesses.includes(second)&&e.mealProxySignature?.version===1&&e.mealProxySignature.stage===stage&&e.mealProxySignature.mandateId===m.id&&e.mealProxySignature.terms===binding(m);
}
function prepared(w:World,r:Resident):FoodLot[]|null {
 const stock=r.inventory.meal??0,lots=w.food?.lots['person:'+r.id]?.meal;
 if(stock<1||!Number.isFinite(stock)||!lots?.length||lots.some(l=>!(l.quantity>0)||!Number.isFinite(l.quantity)||!Number.isFinite(l.producedAt)||l.producedAt>w.minute||!Number.isFinite(l.expiresAt)||l.expiresAt<=w.minute||!w.definitions[l.definition])||Math.abs(lots.reduce((n,l)=>n+l.quantity,0)-stock)>1e-9)return null;
 let left=1;const out:FoodLot[]=[];
 for(const lot of [...lots].sort((a,b)=>a.expiresAt-b.expiresAt||a.producedAt-b.producedAt)){
  const quantity=Math.min(left,lot.quantity);out.push({...structuredClone(lot),quantity});left-=quantity;if(left<=1e-9)break;
 }
 return out;
}
export function mealProxyReason(w:World,r:Resident,a:MealProxyAction):string|null{
 if(w.mode!=='formal'||!validShape(a))return '仅能办理具名的一次熟餐照护委托';
 if(a.operation==='designate'){
  const t=person(w,a.agentId);
  if(!capable(w,r)||!capable(w,t)||r.refusesCare||r.id===t.id||!r.knownPeople.includes(t.id)||!t.knownPeople.includes(r.id)||!(t.skills.care>=1)||!foodHandoffSite(w,r,t))return '须由清醒的成年本人当面指定认识且具基础照护能力的成年人';
  if(a.mandateId!==nextId(w,r)||![1,7].includes(a.days)||records(w).some(m=>m.principalId===r.id&&open(m)&&m.expiresAt>w.minute))return '本人只能保留一份在期委托，可先撤回或另选期限';
  return null;
 }
 const m=records(w).find(v=>v.id===a.mandateId);
 if(!m||!open(m)||w.minute>=m.expiresAt||![m.principalId,m.agentId].includes(r.id))return '这份本人参与的委托已经停止或不在期限内';
 if(a.operation==='withdraw')return adult(w,r)&&r.canExpress?null:'须由本人表达停止';
 const p=person(w,m.principalId);
 if(!capable(w,r)||!adult(w,p)||r.id!==m.agentId||r.bornAt!==m.agentBorn||p.bornAt!==m.principalBorn||p.refusesCare||!(r.skills.care>=1)||!foodHandoffSite(w,r,p))return '须原具名照护者亲自在未拒绝的本人旁核实现场、身份和能力';
 if(![1,7].includes(m.days)||m.expiresAt!==m.offeredAt+m.days*DAY||!hasSignature(w,m,'designate'))return '找不到原指定人及原期限、范围的现场签名';
 if(a.operation==='accept')return m.status==='offered'&&capable(w,p)?null:'须委托人仍能决定和表达时当面另行接受';
 if(m.status!=='active'||!hasSignature(w,m,'accept')||m.receipt||hasReceipt(w,delivered(m.id)))return '原双方实签的本次备餐额度已失效';
 if(p.canDecide!==false||!Number.isFinite(p.hunger)||p.hunger<35||!cases(w,p).some(c=>c.id===a.caseId))return '须本人目前实际丧失决定能力、存在相应失能记录且有备餐需要';
 const carried=p.inventory.meal??0;
 if(!Number.isFinite(carried)||carried<0||carried+1<=carried)return '本人现有熟餐库存无法核对';
 return prepared(w,r)?null:'受托人缺少自己随身、原批次仍可食用的一份熟餐';
}
export function mealProxyStop(w:World,r:Resident,a:Action){
 return a.type==='mealProxy'&&a.operation==='withdraw'&&mealProxyReason(w,r,a)===null?a:null;
}
function fact(w:World,m:MealMandate,r:Resident,op:MealProxyAction['operation'],text:string){
 const other=r.id===m.agentId?m.principalId:m.agentId,t=person(w,other);
 const parties=op==='withdraw'&&(!t||!foodHandoffSite(w,r,t))?[r.id]:[r.id,other];
 const e=emitEvent(w,{kind:'care',actors:parties,place:{...r.at},roomId:r.inside,roomAt:r.roomAt??null,witnesses:parties,text,
  ...((op==='designate'||op==='accept')?{mealProxySignature:{version:1 as const,stage:op,mandateId:m.id,terms:binding(m)}}:{})});
 m.eventIds.push(e.id);for(const id of e.witnesses){const p=person(w,id)!;p.revision++;p.decisionDue=Math.min(p.decisionDue,w.minute);}
 return e;
}
export function completeMealProxy(w:World,r:Resident,a:MealProxyAction):string|null{
 const error=mealProxyReason(w,r,a);if(error)return error;
 if(a.operation==='designate'){
  const t=person(w,a.agentId)!;
  const m:MealMandate={id:a.mandateId,principalId:r.id,agentId:t.id,principalBorn:r.bornAt,agentBorn:t.bornAt,days:a.days,offeredAt:w.minute,expiresAt:w.minute+a.days*DAY,acceptedAt:null,endedAt:null,status:'offered',offerEvent:'',acceptEvent:null,eventIds:[],reason:null};
  (w.mealMandates??=[]).push(m);
  m.offerEvent=fact(w,m,r,'designate',r.name+'当面指定'+t.name+'，限'+a.days+'日内自己失能并需要备食时，在本人旁从对方随身熟餐中代收一份。').id;
  return null;
 }
 const m=records(w).find(v=>v.id===a.mandateId)!,p=person(w,m.principalId)!;
 if(a.operation==='withdraw'){
  m.status='withdrawn';m.endedAt=w.minute;m.reason=r.name+'亲自拒绝或撤回';fact(w,m,r,a.operation,m.reason+'这份备餐委托，额度终止。');return null;
 }
 if(a.operation==='accept'){
  m.acceptedAt=w.minute;m.status='active';m.acceptEvent=fact(w,m,r,a.operation,r.name+'当着'+p.name+'的面独立接受原期限和一次熟餐范围。').id;return null;
 }
 const lots=prepared(w,r)!;
 return foodTransaction(w,()=>{
  r.inventory.meal!--;p.inventory.meal=(p.inventory.meal??0)+1;
  routeFood(w,'person:'+r.id,'person:'+p.id,{meal:1});p.revision++;
  m.status='completed';m.endedAt=w.minute;w.processed.push(delivered(m.id));
  const e=fact(w,m,r,a.operation,r.name+'在'+p.name+'身旁按双签代收一份自备熟餐，已从自己随身库存交入'+p.name+'的背包备食。此次额度用尽。');
  m.receipt={eventId:e.id,at:w.minute,site:{...r.at},roomId:r.inside,caseId:a.caseId,lots};return null;
 });
}
export function advanceMealProxies(w:World){
 for(const m of records(w)){
  if(!open(m))continue;
  const p=person(w,m.principalId),t=person(w,m.agentId);
  const expired=w.minute>=m.expiresAt,reason=expired?'原签署期限已满':!p||!t?'无法核对原具名当事人':p.status==='dead'||t.status==='dead'?'具名当事人已不在世':p.refusesCare?'本人已拒绝照护':null;
  if(!reason)continue;
  m.status=expired?'expired':'ended';m.endedAt=w.minute;m.reason=reason;
  const first=w.events.find(e=>e.id===m.offerEvent);
  if(first)m.eventIds.push(emitLedgerEvent(w,{kind:'care',actors:[m.principalId,m.agentId],place:first.place,text:'一次熟餐委托终止，'+reason+'。'}).id);
 }
}
export function mealProxyChoices(w:World,r:Resident,stopsOnly=false):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 function add(a:MealProxyAction,label:string){if(mealProxyReason(w,r,a)===null)out.push({id:(a.operation==='withdraw'?'care.stop.':'')+'mealProxy.'+a.operation+'.'+a.mandateId+(a.operation==='designate'?'.'+a.agentId+'.'+a.days:''),label,action:a});}
 for(const m of records(w).filter(m=>open(m)&&[m.principalId,m.agentId].includes(r.id))){
  const p=person(w,m.principalId),t=person(w,m.agentId);if(!p||!t)continue;
  const pair=p.name+'委托'+t.name+'的一次熟餐';
  if(stopsOnly)add({type:'mealProxy',operation:'withdraw',mandateId:m.id},'本人拒绝或撤回'+pair);
  if(stopsOnly||r.id!==t.id)continue;
  add({type:'mealProxy',operation:'accept',mandateId:m.id},'当面接受'+pair+'，沿用原'+m.days+'日期限');
  if(m.status==='active'&&foodHandoffSite(w,r,p))for(const c of cases(w,p))add({type:'mealProxy',operation:'receive',mandateId:m.id,caseId:c.id},'在'+p.name+'身旁用原双签代收自己的一份熟餐，交入本人背包备食');
 }
 if(stopsOnly||!capable(w,r))return out;
 for(const id of r.knownPeople){const t=person(w,id);if(!t)continue;
  for(const days of [1,7] as const)add({type:'mealProxy',operation:'designate',mandateId:nextId(w,r),agentId:t.id,days},'当面指定'+t.name+'，限'+days+'日内自己失能需备食时，代收对方自备熟餐一次');
 }
 return out;
}
