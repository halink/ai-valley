import type {ForeignAction,ForeignMerchant,ForeignShipment} from '../shared/foreign-trade.js';
import type {FerryAction,FerryTrip} from '../shared/ferry.js';
import type {WaterLetter,WaterMailOperation} from '../shared/foreign-water-mail.js';
import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import {itemLabels} from '../shared/items.js';
import {cargoUnits,completeFerryCargo,ferryCargoReason,ferryCargoTarget} from './ferry-cargo.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance,findPath,same,walkable} from './navigation.js';
import {DAY} from './time.js';

export const isWaterMail=(op:string):op is WaterMailOperation=>['askWater','requestWater','refuseWater','signWater','declineWater'].includes(op);
const closed=(letter:WaterLetter)=>['signed','declined','expired'].includes(letter.phase);
const freight=(tripId:string,shipmentId:string):FerryAction=>({type:'ferry',operation:'proposeCargo',tripId,shipmentId});
const letter=(w:World,id?:string)=>w.foreignTrade?.waterLetters?.find(l=>l.id===id);
const cargo=(w:World,id?:string)=>w.foreignTrade?.shipments.find(s=>s.id===id);
const sailing=(w:World,id?:string)=>w.ferries?.trips.find(t=>t.id===id);
const merchant=(w:World,id:string)=>w.foreignTrade?.merchants.find(m=>m.id===id);
function entry(w:World,l:WaterLetter,text:string,author:string|null,where:'dock'|'origin'|'post'){
 const actors=author?[author]:where==='origin'?[l.merchantId]:[], place=where==='post'?l.station:l.sourceAt;
 const data={kind:'trade' as const,actors,place:{...place},roomId:null,economicRecord:{offerId:l.offerId,shipmentId:l.shipmentId},text};
 const event=where==='origin'?emitLedgerEvent(w,{...data,regionalLocation:{routeId:'letter:'+l.id,origin:merchant(w,l.merchantId)!.origin,progress:l.routeMinutes,duration:l.routeMinutes}}):emitEvent(w,data);
 l.eventIds.push(event.id);
 if(where==='origin'){const m=merchant(w,l.merchantId);if(m){m.person.memories.push({eventId:event.id,receivedAt:w.minute,source:author===m.id?'self':'heard',text});if(m.person.memories.length>20)m.person.memories.shift();}}
}
function terms(w:World,l:WaterLetter,s:ForeignShipment,t:FerryTrip):boolean{
 return s.id===l.shipmentId&&s.offerId===l.offerId&&s.merchantId===l.merchantId&&s.residentId===l.payerId&&!s.publicReserveId&&s.item===l.item&&s.quantity===l.quantity&&
  t.sourceId===l.sourceId&&t.destinationId===l.destinationId&&t.fare*cargoUnits(s.quantity)<=l.fee;
}
export function waterLetterReason(w:World,r:Resident,a:ForeignAction):string|null{
 const state=w.foreignTrade,op=a.operation;
 if(!state||!isWaterMail(op))return '没有这项商路通信';
 const keys=Object.keys(a).sort().join(',');
 if(keys!==(op==='askWater'?'operation,shipmentId,tripId,type':op==='signWater'?'letterId,operation,tripId,type':'letterId,operation,type'))return '只能按原件中的船程、货单和收件人处理';
 if(op==='askWater'){
  const s=cargo(w,a.shipmentId),t=sailing(w,a.tripId);
  if(!s||!t||s.publicReserveId||!merchant(w,s.merchantId)||s.residentId!==r.id)return '须对本人的私人货单与实际船程发函';
  if(state.waterLetters?.some(l=>l.shipmentId===s.id&&!closed(l)))return '该货已有在办水运征询';
  return ferryCargoReason(w,r,freight(t.id,s.id));
 }
 const l=letter(w,a.letterId);if(!l||closed(l)||w.minute>=l.expires)return '该水运信件已结束或到期';
 if(op==='requestWater'||op==='refuseWater')return l.phase==='merchant'&&l.received!==undefined&&!l.reply&&l.merchantId===r.id&&merchant(w,r.id)?.person===r?null:'本人尚未收到这份具名征询或已回信';
 if(l.payerId!==r.id||l.phase!=='dock'||!l.reply?.apply||l.delivered===undefined||r.inside||distance(r.at,l.sourceAt)>8)return '须本人到原码头查看已经返回的具名申请';
 if(op==='declineWater')return null;
 const s=cargo(w,l.shipmentId),t=sailing(w,a.tripId);
 if(!s||!t||!terms(w,l,s,t))return '这班船、原买卖或费用不符合本人收到的条款';
 return ferryCargoReason(w,r,freight(t.id,s.id));
}
export function waterLetterTarget(w:World,r:Resident,a:ForeignAction):Vec{
 if(a.operation==='askWater')return ferryCargoTarget(w,r,freight(a.tripId!,a.shipmentId!)).target;
 return letter(w,a.letterId)?.sourceAt??r.at;
}
export function completeWaterLetter(w:World,r:Resident,a:ForeignAction):string|null{
 const error=waterLetterReason(w,r,a);if(error)return error;
 const state=w.foreignTrade!;
 if(merchant(w,r.id)===undefined&&(r.inside||!same(r.at,waterLetterTarget(w,r,a))))return '须本人实际到达原码头信箱';
 if(a.operation==='askWater'){
  const s=cargo(w,a.shipmentId)!,t=sailing(w,a.tripId)!,to=merchant(w,s.merchantId)!,docks=w.infrastructure!.assets;
  const l:WaterLetter={id:'water-letter:'+state.nextSerial++,merchantId:s.merchantId,payerId:r.id,offerId:s.offerId,shipmentId:s.id,observedTripId:t.id,
   sourceId:t.sourceId,destinationId:t.destinationId,sourceName:docks.find(d=>d.id===t.sourceId)!.name,destinationName:docks.find(d=>d.id===t.destinationId)!.name,
   sourceAt:{...r.at},station:{...state.station},quantity:s.quantity,item:s.item,fee:cargoUnits(s.quantity)*t.fare,departAt:t.departAt,originalExpires:t.expiresAt,
   posted:w.minute,expires:w.minute+3*DAY,routeMinutes:to.routeMinutes,phase:'outLand',at:{...r.at},path:[],updated:w.minute,due:null,eventIds:[]};
  (state.waterLetters??=[]).push(l);
  entry(w,l,r.name+'在'+l.sourceName+'向'+to.name+'寄出水运征询，抄录当场船程和同段稍后班次的运费上限 '+l.fee+' 钱，原货继续按买卖约定办理。',r.id,'dock');return null;
 }
 const l=letter(w,a.letterId)!;
 if(a.operation==='requestWater'||a.operation==='refuseWater'){
  l.reply={apply:a.operation==='requestWater',at:w.minute};l.phase='backRegion';l.due=w.minute+l.routeMinutes;l.updated=w.minute;
  entry(w,l,r.name+(l.reply.apply?'亲自申请按来信中的码头和费用上限运货，须原付费人另签':'婉拒本次水运征询，保留原买卖约定')+'。',r.id,'origin');return null;
 }
 if(a.operation==='declineWater'){l.phase='declined';l.closed=w.minute;entry(w,l,r.name+'收到回信后在原码头拒绝申请，本次未预存运费。',r.id,'dock');return null;}
 const t=sailing(w,a.tripId)!,action=freight(t.id,l.shipmentId);
 const problem=completeFerryCargo(w,r,action);if(problem)return problem;
 const reservation=t.cargo!.find(c=>c.shipmentId===l.shipmentId&&c.status==='offered')!;
 l.cargoId=reservation.id;l.signedTripId=t.id;l.phase='signed';l.closed=w.minute;
 entry(w,l,r.name+'在码头另签现有班次，已从本人账户预存 '+reservation.fee+' 钱，等待实际船主接受货运。',r.id,'dock');return null;
}
function land(w:World,l:WaterLetter,destination:Vec,steps:number):boolean{
 if(!l.at)return false;
 for(let n=0;n<steps&&!same(l.at,destination);n++){
  if(!l.path.length||!walkable(w,l.path[0],l.at))l.path=findPath(w,l.at,destination)??[];
  if(!l.path.length)break;
  l.at=l.path.shift()!;
 }
 return same(l.at,destination);
}
export function advanceWaterMail(w:World){
 for(const l of w.foreignTrade?.waterLetters??[]){
  if(closed(l))continue;
  if(w.minute>=l.expires){
   l.phase='expired';l.closed=w.minute;
   const event=emitLedgerEvent(w,{kind:'trade',actors:[],place:{...l.sourceAt},economicRecord:{offerId:l.offerId,shipmentId:l.shipmentId},text:'水运征询 '+l.id+' 已到约定期限，未签成货运登记。原买卖安排继续。'});
   l.eventIds.push(event.id);continue;
  }
  const steps=Math.floor(w.minute-l.updated);if(steps<=0)continue;
  l.updated+=steps;
  if(l.phase==='outLand'&&land(w,l,l.station,steps)){l.phase='outRegion';l.at=null;l.due=w.minute+l.routeMinutes;}
  if(l.phase==='outRegion'&&w.minute>=l.due!){
   l.phase='merchant';l.received=w.minute;l.due=null;
   const m=merchant(w,l.merchantId)!;entry(w,l,m.name+'在'+m.origin+'收到来自'+l.sourceName+'的具名征询，原件抄录 '+l.quantity+' 份'+itemLabels[l.item]+'、'+l.destinationName+'及费用上限 '+l.fee+' 钱。',null,'origin');
   m.person.revision++;m.person.decisionDue=Math.min(m.person.decisionDue,w.minute);
  }
  if(l.phase==='backRegion'&&w.minute>=l.due!){l.phase='backLand';l.at={...l.station};l.due=null;continue;}
  if(l.phase==='backLand'&&land(w,l,l.sourceAt,steps)){
   l.delivered=w.minute;l.phase=l.reply!.apply?'dock':'declined';if(l.phase==='declined')l.closed=w.minute;
   entry(w,l,'外商具名'+(l.reply!.apply?'申请':'婉拒')+'的回信已实际送到'+l.sourceName+'。',null,'dock');
  }
 }
}
export function waterMailChoices(w:World,r:Resident,foreign?:ForeignMerchant):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 const add=(label:string,a:ForeignAction)=>{if(!waterLetterReason(w,r,a))out.push({id:['foreign',a.operation,a.letterId??a.shipmentId,a.tripId].filter(Boolean).join('.'),label,action:a});};
 for(const l of w.foreignTrade?.waterLetters??[]){
  if(foreign&&l.merchantId===r.id&&l.phase==='merchant'){
   const spec=l.sourceName+'至'+l.destinationName+'的'+l.quantity+'份'+itemLabels[l.item]+'，最高 '+l.fee+' 钱，由原镇内当事人决定是否实付';
   add('读本人实际收到的信，具名申请'+spec,{type:'foreignTrade',operation:'requestWater',letterId:l.id});add('具名回信婉拒'+spec,{type:'foreignTrade',operation:'refuseWater',letterId:l.id});
  }else if(!foreign&&l.payerId===r.id&&l.phase==='dock'){
   add('亲自在原码头拒绝'+l.sourceName+'至'+l.destinationName+'的外商水运申请',{type:'foreignTrade',operation:'declineWater',letterId:l.id});
   for(const t of w.ferries?.trips??[])if(t.phase==='posted')add('本人另签'+l.sourceName+'至'+l.destinationName+'的现班，实付预存 '+t.fare*cargoUnits(l.quantity)+' 钱，须船主另接',{type:'foreignTrade',operation:'signWater',letterId:l.id,tripId:t.id});
  }
 }
 if(!foreign)for(const s of w.foreignTrade?.shipments??[])if(s.residentId===r.id&&!s.publicReserveId&&['ready','inTransit'].includes(s.status))for(const t of w.ferries?.trips??[])if(t.phase==='posted')
  add('从本人所在码头把这班船与原单 '+s.quantity+' 份'+itemLabels[s.item]+'寄问外商，回信后本人另签才预存',{type:'foreignTrade',operation:'askWater',tripId:t.id,shipmentId:s.id});
 return out;
}
