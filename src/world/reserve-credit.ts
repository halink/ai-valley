import type {Building,Resident,World} from '../shared/types.js';
import type {CivicAction,PublicFoodReserve} from '../shared/civic.js';
import type {ReserveCredit,ReserveCreditAction,ReserveCreditMeasure} from '../shared/reserve-credit.js';
import {itemLabels} from '../shared/items.js';
import {roomLayout} from '../shared/rooms.js';
import {moveCoins,accountBalance} from './economy.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {foodStockFresh,reserveContainer} from './public-food-reserves.js';
import {procurementCapable,procurementReserve,reserveCommitted} from './public-food-procurement.js';
import {routeFood} from './food-routes.js';
import {same} from './navigation.js';
import {DAY} from './time.js';
import {recordReserveCreditPayment,reserveCreditPaymentReason} from './public-payment-review.js';
import {noteEstateCashSupplement} from './estate-business-supplements.js';

export const reserveCredit=(w:World,id:string)=>w.civic?.reserveCredits?.find(c=>c.id===id);
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const amount=(c:ReserveCredit|ReserveCreditMeasure)=>c.quantity*c.unitPrice;
const number=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const reserveOpen=(w:World,p:PublicFoodReserve|undefined)=>p?.status==='active'&&p.startsAt<=w.minute&&p.expiresAt>w.minute&&
 w.buildings.some(b=>b.id===p.buildingId&&b.ownerId==='commons'&&b.kind==='lodge'&&b.condition>0);

export function isReserveCreditAction(a:CivicAction):a is ReserveCreditAction{
 return ['acceptReserveCredit','declineReserveCredit','withdrawReserveCredit','deliverReserveCredit','payReserveCredit'].includes(a.operation);
}

export function reserveCreditLabel(w:World,m:ReserveCreditMeasure):string {
 const p=procurementReserve(w,m.reserveId);
 return `${person(w,m.supplierId)?.name??'原供货人'}具名赊供${m.quantity}份${p?itemLabels[p.item]:'原口粮'}，实交后${m.durationDays}日应付${amount(m)}钱，供货人须亲自另签`;
}

export function reserveCreditMeasureError(w:World,m:ReserveCreditMeasure):string|null {
 const p=procurementReserve(w,m.reserveId);
 if(!p||!reserveOpen(w,p)||p.buildingId!==m.buildingId||!procurementCapable(w,person(w,m.supplierId)))return '须有仍生效的原储备和具名成年供货人';
 if(!number(m.durationDays,1,7)||!number(m.quantity,1,12)||m.unitPrice!==p.unitPrice||reserveCommitted(w,p)+m.quantity>p.quantityLimit)return '限按原单价购1–12份，账期1–7日，须在原剩余入库额内';
 if(accountBalance(w,p.supplyAccount)>=amount(m)&&p.spent+amount(m)<=p.suppliesLimit)return '原现金采购专户仍可足额采购这批口粮';
 if(w.civic?.reserveCredits?.some(c=>c.reserveId===m.reserveId&&['offered','accepted','owed'].includes(c.status)))return '原储备已有未结清或未答复的赊购单';
 return null;
}

export function authorizeReserveCredit(w:World,m:ReserveCreditMeasure,proposalId:string):string|null {
 const error=reserveCreditMeasureError(w,m);if(error)return error;
 const p=procurementReserve(w,m.reserveId)!;
 const id='reserve-credit:'+w.id+':'+w.civic!.nextSerial++;
 const {kind:_,...terms}=m;
 const c:ReserveCredit={...terms,id,proposalId,item:p.item,deliveryUntil:Math.min(p.expiresAt,w.minute+DAY),status:'offered',offeredAt:w.minute,acceptedAt:null,eventIds:[]};
 (w.civic!.reserveCredits??=[]).push(c);
 note(w,c,w.buildings.find(b=>b.id===m.buildingId)!,`表决允许由${person(w,c.supplierId)!.name}另答复这项赊购。实接粮、实付款尚未发生。`);
 return null;
}

export const promisedReserveCredit=(w:World,id:string)=>
 (w.civic?.reserveCredits??[]).filter(c=>c.reserveId===id&&c.status==='accepted'&&c.deliveryUntil>w.minute).reduce((n,c)=>n+c.quantity,0);

function note(w:World,c:ReserveCredit,b:Building,text:string,r?:Resident){
 const data={kind:'trade' as const,actors:r?[r.id]:[],place:{...b.door},economicRecord:{reserveCreditId:c.id},roomId:r?.inside??null,roomAt:r?.roomAt??null,text:`公粮赊购 ${c.id} · ${text}`};
 const event=r?emitEvent(w,data):emitLedgerEvent(w,data);
 c.eventIds.push(event.id);return event;
}

export function provenReserveCreditDelivery(w:World,c:ReserveCredit):boolean {
 const reserve=procurementReserve(w,c.reserveId),delivery=c.delivery;
 const proposal=w.civic?.proposals.find(p=>p.id===c.proposalId),m=proposal?.measure;
 if(!reserve||!delivery||proposal?.status!=='approved'||m?.kind!=='reserveCredit'||m.reserveId!==c.reserveId||
    m.supplierId!==c.supplierId||m.buildingId!==c.buildingId||reserve.buildingId!==c.buildingId||m.quantity!==c.quantity||
    m.unitPrice!==c.unitPrice||reserve.unitPrice!==c.unitPrice||reserve.item!==c.item||m.durationDays!==c.durationDays||
    !number(c.quantity,1,12)||!number(c.unitPrice,1,100)||!number(c.durationDays,1,7)||proposal.decidedAt!==c.offeredAt||
    c.deliveryUntil!==Math.min(reserve.expiresAt,c.offeredAt+DAY)||c.acceptedAt===null||c.acceptedAt<c.offeredAt||c.acceptedAt>delivery.at||
    delivery.at>=c.deliveryUntil||delivery.dueAt!==delivery.at+c.durationDays*DAY||delivery.receiptId!==c.id+':delivery'||!c.eventIds.includes(delivery.eventId))return false;
 const receipt=reserve.receipts.find(r=>r.id===delivery.receiptId),fact=w.events.find(e=>e.id===delivery.eventId);
 return !!receipt&&receipt.operation==='deliverReserveCredit'&&receipt.eventId===delivery.eventId&&receipt.personId===c.supplierId&&
  receipt.quantity===c.quantity&&receipt.at===delivery.at&&receipt.coins===0&&!!fact&&fact.kind==='trade'&&fact.roomId===c.buildingId&&
  !!fact.roomAt&&fact.at===delivery.at&&fact.actors.includes(c.supplierId);
}

export function reserveCreditReason(w:World,r:Resident,a:ReserveCreditAction):string|null {
 const c=reserveCredit(w,a.creditId);
 if(!c)return '未找到有效的具名公粮赊购';
 if(a.operation==='payReserveCredit'){
  const supplier=person(w,c.supplierId);
  if(c.status!=='owed'||!c.delivery||w.minute<c.delivery.dueAt||!supplier||!provenReserveCreditDelivery(w,c))return '原赊购尚无已到期且可核对的实物欠款';
  if(supplier.status==='dead'? !w.estates.some(e=>e.personId===supplier.id):supplier.id!==r.id)return '付款由原供货人亲自领取，已离世者归原遗产';
  return accountBalance(w,'treasury')>=amount(c)?null:'目前未预留公款不足，欠款与原到期日保留';
 }
 if(c.supplierId!==r.id)return '须由具名的原供货人亲自办理';
 const p=procurementReserve(w,c.reserveId);
 if(!p||!reserveOpen(w,p)||p.item!==c.item||p.unitPrice!==c.unitPrice||c.deliveryUntil<=w.minute)return '原口粮交付窗口已结束';
 if(a.operation==='declineReserveCredit')return c.status==='offered'?null:'本人已经答复';
 if(a.operation==='withdrawReserveCredit')return c.status==='accepted'?null:'本人尚未接受或已经交付';
 if(a.operation==='acceptReserveCredit'&&c.status!=='offered'||a.operation==='deliverReserveCredit'&&c.status!=='accepted')return '尚无本人可接受或履行的赊购单';
 const reserved=c.status==='accepted'?c.quantity:0;
 if(reserveCommitted(w,p)-reserved+c.quantity>p.quantityLimit)return '原累计入库额度不足';
 return (r.inventory[c.item]??0)>=c.quantity&&foodStockFresh(w,'person:'+r.id,c.item,c.quantity)?null:'本人实际没有足额未变质的原约现物';
}

/** Caller owns the civic food transaction and verifies capability at its ordinary entry point. */
export function completeReserveCredit(w:World,r:Resident,a:ReserveCreditAction,b:Building):string|null {
 const error=reserveCreditReason(w,r,a);if(error)return error;
 if(!same(r.at,b.door))return '须到原共屋办理这张赊购单';
 const c=reserveCredit(w,a.creditId)!;
 if(a.operation==='deliverReserveCredit'){
  const table=roomLayout(w,b).slots.find(s=>s.key==='table');
  if(r.inside!==b.id||!r.roomAt||!table||!same(r.roomAt,table.at))return '须到原桌台实际交粮';
  const p=procurementReserve(w,c.reserveId)!,item=c.item,quantity=c.quantity,receiptId=c.id+':delivery';
  routeFood(w,'person:'+r.id,reserveContainer(p.id),{[item]:quantity});
  r.inventory[item]!-=quantity;p.inventory[item]=(p.inventory[item]??0)+quantity;p.stocked+=quantity;p.purchased+=quantity;
  w.economy!.treasuryStock[item]=(w.economy!.treasuryStock[item]??0)+quantity;
  const event=note(w,c,b,`${r.name}实交${quantity}份${itemLabels[item]}，按原批次入库。尚未付款，${c.durationDays}日后应付${amount(c)}钱。`,r);
  c.delivery={at:w.minute,eventId:event.id,receiptId,dueAt:w.minute+c.durationDays*DAY};c.status='owed';
  p.receipts.push({id:receiptId,personId:r.id,operation:a.operation,quantity,coins:0,at:w.minute,eventId:event.id});
  return null;
 }
 if(r.inside)return '须到原共屋门外公告处办理';
 if(a.operation==='payReserveCredit'){
  const supplier=person(w,c.supplierId)!;
  const account=(supplier.status==='dead'?'estate:':'resident:')+supplier.id,reference=c.id+':payment';
  if(!moveCoins(w,'treasury',account,amount(c),reserveCreditPaymentReason,reference))return '实付款尚无法结算';
  if(supplier.status==='dead')noteEstateCashSupplement(w,supplier.id,reference,amount(c));
  const event=note(w,c,b,`实际支付${supplier.name}${supplier.status==='dead'?'遗产':''}${amount(c)}钱，原赊购债务结清。`,r);
  c.payment={at:w.minute,eventId:event.id,reference,account};c.status='paid';w.civic!.totals.procurement+=amount(c);
  if(supplier.status!=='dead')recordReserveCreditPayment(w,c,supplier,event,itemLabels[c.item]);
  return null;
 }
 if(a.operation==='acceptReserveCredit'){c.status='accepted';c.acceptedAt=w.minute;note(w,c,b,`${r.name}亲自接受。预留${c.quantity}份入库额度，实交前可撤回。`,r);}
 else {c.status=a.operation==='declineReserveCredit'?'declined':'withdrawn';note(w,c,b,`${r.name}亲自${c.status==='declined'?'谢绝':'撤回'}，没有入库或产生粮款欠债。`,r);}
 return null;
}

export function expireReserveCredits(w:World):void {
 for(const c of w.civic?.reserveCredits??[]){
  if(!['offered','accepted'].includes(c.status))continue;
  const p=procurementReserve(w,c.reserveId);
  if(w.minute<c.deliveryUntil&&reserveOpen(w,p)&&person(w,c.supplierId)?.status==='alive')continue;
  c.status='expired';
  const b=w.buildings.find(b=>b.id===c.buildingId);if(b)note(w,c,b,'交付授权失效。原额度释放，未收实物、未生债。');
 }
}
