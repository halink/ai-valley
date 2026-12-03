import type {Building,Item,Resident,World,WorldEvent} from '../shared/types.js';
import type {CivicBudget,PublicFoodReserve} from '../shared/civic.js';
import type {ReserveCredit} from '../shared/reserve-credit.js';
import type {ReserveShopPayment} from '../shared/reserve-shop-supply.js';
import type {PaymentReviewAction,PaymentReviewStep,PublicPaymentBasis,PublicPaymentTicket} from '../shared/public-payment-review.js';
import {accountBalance,businessCanSupplyReserve,moveCoins} from './economy.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {connectedForReview} from './emergency-care.js';
import {hasReceipt} from './receipts.js';
import {knownAgeYears,DAY} from './time.js';
import {noteEstateCashSupplement} from './estate-business-supplements.js';
import {same} from './navigation.js';
import {provenReserveCreditDelivery} from './reserve-credit.js';

type BudgetKind=Exclude<PublicPaymentTicket['kind'],'reserveDelivery'|'reserveCredit'|'reserveShopDelivery'>;
export const reservePaymentReason='公共储备实物采购';
export const reserveCreditPaymentReason='公共赊购到期实付';
export const reserveShopPaymentReason='公共储备向商铺实物采购';
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const receipt=(w:World,reference:string)=>w.economy?.ledger.find(c=>c.reference===reference);
export const paymentTicket=(w:World,id:string)=>w.civic?.paymentTickets?.find(t=>t.id===id);
const paidAccount=(basis:PublicPaymentBasis)=>basis.kind==='reserveShopDelivery'?'business:'+basis.businessId:'resident:'+basis.payeeId;
function recordPayment(w:World,buildingId:string,payee:Resident,reference:string,event:WorldEvent,subject:string,basis:PublicPaymentBasis,otherParties:string[]=[]){
 const coin=receipt(w,reference),proposal=w.civic?.proposals.find(p=>p.id===basis.proposalId);
 if(!w.civic||!coin||coin.to!==paidAccount(basis)||!proposal||!event.actors.includes(payee.id)||coin.amount!==basis.quantity*basis.unitPrice)return;
 const tickets=w.civic.paymentTickets??=[],prior=tickets.find(t=>t.id===coin.id);if(prior)return prior;
 const t:PublicPaymentTicket={...basis,id:coin.id,proposerId:proposal.proposerId,buildingId,at:w.minute,subject,
  sourceFact:event.id,sourceSummary:basis.kind==='service'?payee.name+'已在原岗位实际完成一次'+subject+'。':event.text,knownBy:[...new Set([payee.id,...event.witnesses])],parties:[...new Set([...event.actors,...otherParties])],coin:{...coin}};
 event.publicPaymentId=t.id;event.publicPayment=basis;tickets.push(t);return t;
}
export function recordPublicPayment(w:World,b:CivicBudget,payee:Resident,kind:BudgetKind,reference:string,event:WorldEvent,quantity:number,unitPrice:number,subject:string,item?:Item){
 return recordPayment(w,b.buildingId,payee,reference,event,subject,{kind,budgetId:b.id,proposalId:b.proposalId,payeeId:payee.id,quantity,unitPrice,...(item?{item}:{})});
}
export function recordReservePayment(w:World,r:PublicFoodReserve,payee:Resident,receiptId:string,event:WorldEvent,quantity:number,itemName:string){
 return recordPayment(w,r.buildingId,payee,receiptId,event,'本地公粮收购 · '+itemName,{kind:'reserveDelivery',reserveId:r.id,receiptId,proposalId:r.proposalId,payeeId:payee.id,quantity,unitPrice:r.unitPrice,item:r.item});
}
export function recordReserveShopPayment(w:World,r:PublicFoodReserve,operator:Resident,receiptId:string,event:WorldEvent,quantity:number,itemName:string,shop:ReserveShopPayment){
 const pickup=w.events.find(e=>e.id===shop.pickupEventId)?.reserveShopPickup;
 if(!shop.pickupEventId||!pickup)return;
 return recordPayment(w,r.buildingId,operator,receiptId,event,'商铺公粮收购 · '+itemName,{kind:'reserveShopDelivery',reserveId:r.id,receiptId,proposalId:r.proposalId,payeeId:operator.id,quantity,unitPrice:r.unitPrice,item:r.item,
  businessId:shop.businessId,originBuildingId:shop.originBuildingId,cargoId:shop.cargoId,pickupEventId:shop.pickupEventId},[pickup.originOwnerId]);
}
export function recordReserveCreditPayment(w:World,c:ReserveCredit,payee:Resident,event:WorldEvent,itemName:string){
 if(!c.delivery||!c.payment)return;
 return recordPayment(w,c.buildingId,payee,c.payment.reference,event,'本地公粮赊购到期付款 · '+itemName,{kind:'reserveCredit',reserveId:c.reserveId,creditId:c.id,receiptId:c.delivery.receiptId,proposalId:c.proposalId,payeeId:payee.id,quantity:c.quantity,unitPrice:c.unitPrice,item:c.item});
}
function independent(w:World,r:Resident,t:PublicPaymentTicket){
 if(r.status!=='alive'||r.residency!=='resident'||!r.canDecide||!r.canExpress||(knownAgeYears(r.bornAt,w.minute)??-1)<18||!t.review)return false;
 if(t.kind==='reserveShopDelivery'){
  const shop=w.economy?.businesses.find(b=>b.id===t.businessId),siteOwner=w.buildings.find(b=>b.id===shop?.buildingId)?.ownerId;
  if(r.id===siteOwner)return false;
 }
 for(const id of [...new Set([t.proposerId,t.payeeId,t.review.applicantId,...t.parties])]){
  const p=person(w,id);
  if(connectedForReview(w,r.id,id)||r.guardianIds.includes(id)||p?.guardianIds.includes(r.id)||r.homeId&&r.homeId===p?.homeId)return false;
 }
 return !t.review.declinedBy.includes(r.id);
}
function verifies(w:World,t:PublicPaymentTicket){
 const c=t.coin,source=w.events.find(e=>e.id===t.sourceFact&&e.publicPaymentId===t.id),basis=source?.publicPayment;
 const p=w.civic?.proposals.find(p=>p.id===t.proposalId);
 if(!source||!basis||!source.actors.includes(t.payeeId)||source.at!==t.at||basis.payeeId!==t.payeeId||basis.kind!==t.kind||basis.quantity!==t.quantity||
    basis.unitPrice!==t.unitPrice||basis.item!==t.item||basis.proposalId!==t.proposalId||p?.status!=='approved'||p.proposerId!==t.proposerId)return false;
 if(t.kind==='reserveDelivery'||t.kind==='reserveShopDelivery'){
  const reserve=w.civic?.reserves?.find(r=>r.id===t.reserveId),m=p.measure;
  if((basis.kind!=='reserveDelivery'&&basis.kind!=='reserveShopDelivery')||basis.reserveId!==t.reserveId||basis.receiptId!==t.receiptId||
     !reserve||reserve.proposalId!==p.id||m.kind!=='foodReserve'||m.buildingId!==t.buildingId||reserve.buildingId!==t.buildingId||source.roomId!==t.buildingId||!source.roomAt||
     m.item!==t.item||reserve.item!==t.item||m.unitPrice!==t.unitPrice||reserve.unitPrice!==t.unitPrice||
     m.quantity!==reserve.quantityLimit||m.suppliesBudget!==reserve.suppliesLimit||p.decidedAt!==reserve.startsAt||reserve.expiresAt!==reserve.startsAt+m.durationDays*DAY||
     !Number.isSafeInteger(t.quantity)||t.quantity<1||t.quantity>Math.min(12,m.quantity)||c.amount>m.suppliesBudget||
     t.at<reserve.startsAt||t.at>=reserve.expiresAt||c.at!==t.at||c.from!==reserve.supplyAccount||c.reference!==t.receiptId||
     c.reason!==(t.kind==='reserveShopDelivery'?reserveShopPaymentReason:reservePaymentReason))return false;
  const delivery=reserve.receipts.find(r=>r.id===t.receiptId);
  if(!delivery||delivery.operation!==(t.kind==='reserveShopDelivery'?'deliverReserveShopCargo':'supplyReserve')||delivery.eventId!==source.id||delivery.at!==t.at||delivery.personId!==t.payeeId||
     delivery.quantity!==t.quantity||delivery.coins!==c.amount)return false;
  if(t.kind==='reserveShopDelivery'){
   const shop=delivery.shopPayment,pickup=w.events.find(e=>e.id===t.pickupEventId),original=pickup?.reserveShopPickup;
   if(basis.kind!=='reserveShopDelivery'||basis.businessId!==t.businessId||basis.originBuildingId!==t.originBuildingId||basis.cargoId!==t.cargoId||basis.pickupEventId!==t.pickupEventId||
      !shop||shop.businessId!==t.businessId||shop.originBuildingId!==t.originBuildingId||shop.cargoId!==t.cargoId||shop.operatorId!==t.payeeId||shop.pickupEventId!==t.pickupEventId||
      JSON.stringify(shop.coin)!==JSON.stringify(c)||!pickup||!original||pickup.at>=t.at||pickup.roomId!==t.originBuildingId||!pickup.roomAt||!pickup.actors.includes(t.payeeId)||
      !shop.pickupTable||!shop.deliveryTable||!same(pickup.roomAt,shop.pickupTable)||!same(source.roomAt,shop.deliveryTable)||
      original.businessId!==t.businessId||original.cargoId!==t.cargoId||original.reserveId!==t.reserveId||original.originBuildingId!==t.originBuildingId||
      original.operatorId!==t.payeeId||original.quantity!==t.quantity||original.item!==t.item||!t.parties.includes(original.originOwnerId)||
      !Array.isArray(original.lots)||!original.lots.length||Math.abs(original.lots.reduce((n,lot)=>n+lot.quantity,0)-t.quantity)>1e-9||
      original.lots.some(lot=>!Number.isFinite(lot.quantity)||lot.quantity<=0||!Number.isFinite(lot.producedAt)||lot.producedAt>pickup.at||!Number.isFinite(lot.expiresAt)||lot.expiresAt<=t.at||!lot.definition)||
      JSON.stringify(original.lots)!==JSON.stringify(shop.lots))return false;
  }
 }else if(t.kind==='reserveCredit'){
  const credit=w.civic?.reserveCredits?.find(c=>c.id===t.creditId);
  if(basis.kind!=='reserveCredit'||basis.creditId!==t.creditId||basis.reserveId!==t.reserveId||basis.receiptId!==t.receiptId||
     !credit||credit.status!=='paid'||!credit.delivery||!credit.payment||!provenReserveCreditDelivery(w,credit)||credit.reserveId!==t.reserveId||credit.delivery.receiptId!==t.receiptId||
     credit.proposalId!==p.id||credit.buildingId!==t.buildingId||credit.supplierId!==t.payeeId||credit.quantity!==t.quantity||credit.unitPrice!==t.unitPrice||credit.item!==t.item||
     t.at<credit.delivery.dueAt||t.at!==credit.payment.at||
     credit.payment.eventId!==source.id||credit.payment.account!==c.to||source.roomId!==null||c.reference!==credit.payment.reference||c.reason!==reserveCreditPaymentReason||c.from!=='treasury'||c.at!==t.at)return false;
 }else{
  const b=w.civic?.budgets.find(b=>b.id===t.budgetId);
  if(basis.budgetId!==t.budgetId||b?.proposalId!==t.proposalId||p.budgetId!==t.budgetId||b.buildingId!==t.buildingId||
     t.unitPrice!==(t.kind==='delivery'&&t.item?b.prices[t.item]:b.wage))return false;
 }
 const signature='coin:'+JSON.stringify(c.reference)+':'+JSON.stringify([c.from,c.to,c.amount,c.reason]);
 return c.id===t.id&&c.to===paidAccount(t)&&c.amount===t.unitPrice*t.quantity&&Number.isSafeInteger(c.amount)&&c.amount>0&&!!t.sourceFact&&
  (w.economy?.ledger.some(l=>l.id===c.id&&l.reference===c.reference&&l.amount===c.amount&&l.to===c.to&&l.from===c.from&&l.reason===c.reason)||hasReceipt(w,signature));
}
function canDisposeShopPayment(w:World,t:PublicPaymentTicket){
 if(t.kind!=='reserveShopDelivery')return true;
 const operator=person(w,t.payeeId),shop=w.economy?.businesses.find(b=>b.id===t.businessId);
 return !!operator&&operator.canDecide&&operator.canExpress&&!!shop&&businessCanSupplyReserve(w,operator,shop);
}
export function reviewReason(w:World,r:Resident,a:PaymentReviewAction):string|null{
 const t=paymentTicket(w,a.ticketId),v=t?.review;
 if(!t||!verifies(w,t))return '缺少本单真实履约事实与原钱款回执';
 if(!['file','deposit','refuseDeposit','authorizeReturn','revokeReturn','withdraw','uphold','returnFunds','decline'].includes(a.step))return '没有这样的复核手续';
 if(a.step==='file'){
  if(v||a.version!==0||w.minute>=t.at+4*DAY||!t.knownBy.includes(r.id))return '本人须持有四日内该笔履约票或当场见闻，且尚未申请过';
  if(!a.amount||!Number.isSafeInteger(a.amount)||a.amount>t.coin.amount||a.amount<1)return '限所指原款内的具体整数金额';
  return null;
 }
 if(!v||v.status!=='open'||w.minute>=v.expiresAt||v.version!==a.version)return '复核已经结案、到期或办理条件已更新';
 if(a.step==='withdraw')return r.id===v.applicantId?null:'只有申请人可以撤回本案';
 if(a.step==='refuseDeposit')return r.id===t.payeeId&&v.held===0&&!v.refusedDeposit?null:'本人没有等待答复的交存请求';
 if(a.step==='deposit')return r.id===t.payeeId&&canDisposeShopPayment(w,t)&&!v.refusedDeposit&&v.held===0&&a.amount&&Number.isSafeInteger(a.amount)&&a.amount>0&&a.amount<=v.amount&&accountBalance(w,paidAccount(t))>=a.amount?null:'须由原收款人按当前账户权限亲自交存原争议金额内的款项';
 if(a.step==='revokeReturn')return r.id===t.payeeId&&v.returnAuthorized?null:'本人没有仍待复核的返库同意';
 if(a.step==='authorizeReturn')return r.id===t.payeeId&&canDisposeShopPayment(w,t)&&v.held>0&&!v.returnAuthorized?null:'原收款人须有当前账户权限并另外同意将原已交存的数额退回公库';
 if(!independent(w,r,t))return '复核人须为独立成年常住居民，且与申请、经办、履约和收款各方没有家庭、监护或经济利益关系';
 if(a.step==='returnFunds'&&(!v.returnAuthorized||v.held<=0||!canDisposeShopPayment(w,t)))return '须有原收款人在当前账户权限下对封存款的明确返库同意';
 return null;
}
function note(w:World,t:PublicPaymentTicket,text:string,actor?:Resident,refs:string[]=[]){
 const v=t.review!,b=w.buildings.find(b=>b.id===t.buildingId),place=b?.door??w.map.entrance;
 const fact={kind:'trade' as const,publicPaymentId:t.id,actors:actor?[actor.id]:[],place:{...place},roomId:null,text:'公共票 '+t.id+' · '+text};
 const e=actor?emitEvent(w,fact):emitLedgerEvent(w,fact);
 v.history.push({at:w.minute,actorId:actor?.id,eventId:e.id,text:e.text,coinIds:refs.map(ref=>receipt(w,ref)?.id).filter((id):id is string=>!!id)});v.version++;
}
function ownerAccount(w:World,t:PublicPaymentTicket){
 if(t.kind==='reserveShopDelivery')return w.economy?.businesses.some(b=>b.id===t.businessId&&b.ownerId===t.payeeId)?paidAccount(t):undefined;
 const p=person(w,t.payeeId);
 if(p?.status==='dead')return w.estates.some(e=>e.personId===p.id)?'estate:'+p.id:undefined;
 return p?'resident:'+p.id:undefined;
}
function finish(w:World,t:PublicPaymentTicket,status:'confirmed'|'returned'|'expired'|'withdrawn',r?:Resident){
 const v=t.review!,held=accountBalance(w,v.account),dest=status==='returned'?'treasury':ownerAccount(w,t),ref='civic-review:'+t.id+':close';
 if(held!==v.held||held>0&&(!dest||!moveCoins(w,v.account,dest,held,status==='returned'?'复核本人同意返库':'复核放还原权利人',ref)))return '所封款或原权利账户尚无法核实';
 if(held>0&&dest==='estate:'+t.payeeId)noteEstateCashSupplement(w,t.payeeId,ref,held);
 v.status=status;v.closedAt=w.minute;v.repaid=status==='returned'?held:0;v.released=status==='returned'?0:held;
 if(r&&['confirmed','returned'].includes(status))v.reviewerId=r.id;
 const ending={confirmed:'独立复核核对了原单价、交付和实付款，确认原给付',returned:'独立复核核对了原履约及收款人另签的返库同意',expired:'期限届满，无独立结论，按原权利释放',withdrawn:'申请人到场撤回，按原权利释放'}[status];
 note(w,t,ending+'。实际返还'+(t.kind==='reserveShopDelivery'?'原店账 ':'原收款人或其遗产 ')+v.released+' 钱，退库 '+v.repaid+' 钱。',r,held?[ref]:[]);return null;
}
export function completeReview(w:World,r:Resident,a:PaymentReviewAction,b:Building){
 const err=reviewReason(w,r,a);if(err)return err;
 if(r.inside||r.at.x!==b.door.x||r.at.y!==b.door.y||b.id!==paymentTicket(w,a.ticketId)?.buildingId)return '须本人到原公共用房门外公告处办理';
 const t=paymentTicket(w,a.ticketId)!;
 if(a.step==='file'){
  t.review={applicantId:r.id,amount:a.amount!,account:'escrow:civic-review:'+t.id,held:0,returnAuthorized:false,createdAt:w.minute,expiresAt:w.minute+4*DAY,version:0,status:'open',declinedBy:[],repaid:0,released:0,history:[]};
  note(w,t,r.name+'出示本单，请核对其中 '+a.amount+' 钱的原给付。',r);return null;
 }
 const v=t.review!;
 if(a.step==='refuseDeposit'){v.refusedDeposit=true;note(w,t,r.name+'亲自谢绝交存已挣款。原款仍归本人，复核人可核对原票。',r);return null;}
 if(a.step==='deposit'){const ref='civic-review:'+t.id+':hold';if(!moveCoins(w,paidAccount(t),v.account,a.amount!,t.kind==='reserveShopDelivery'?'经营者从原店交存复核争议款':'本人交存复核争议款',ref))return '本人这笔交存未能付款';
  v.held=a.amount!;note(w,t,r.name+'交存本单争议款 '+v.held+' 钱。',r,[ref]);return null;}
 if(a.step==='revokeReturn'){v.returnAuthorized=false;note(w,t,r.name+'撤回本单返库同意，未结款项仍按原权利保管。',r);return null;}
 if(a.step==='authorizeReturn'){v.returnAuthorized=true;note(w,t,r.name+'另行同意将这笔封存的 '+v.held+' 钱返库，等待独立复核。',r);return null;}
 if(a.step==='decline'){v.declinedBy.push(r.id);note(w,t,r.name+'谢绝担任本案复核人，其他合格者仍可查办。',r);return null;}
 return finish(w,t,a.step==='returnFunds'?'returned':a.step==='withdraw'?'withdrawn':'confirmed',r);
}
export function advanceReviews(w:World){
 const c=w.civic;if(!c?.paymentTickets)return;
 for(const t of c.paymentTickets)if(t.review?.status==='open'&&w.minute>=t.review.expiresAt)finish(w,t,'expired');
 c.paymentTickets=c.paymentTickets.filter(t=>t.review||w.minute<t.at+4*DAY);
}
export function paymentReviewChoices(w:World,r:Resident,place:Building,add:(id:string,label:string,action:PaymentReviewAction)=>void){
 for(const t of w.civic?.paymentTickets??[]){
  if(t.buildingId!==place.id)continue;
  const v=t.review,version=v?.version??0,offer=(step:PaymentReviewStep,label:string,amount?:number)=>{const a:PaymentReviewAction={type:'civic',operation:'reviewTicket',ticketId:t.id,step,version,...(amount!==undefined?{amount}:{})};
   if(!reviewReason(w,r,a))add('civic.review.'+t.id+'.'+step,'票 '+t.id+'（'+t.subject+'，'+t.quantity+' × '+t.unitPrice+' 钱）：'+label,a);};
  if(!v){offer('file','出示本人票或亲见履约，在原公告处提出具体金额复核，可填amount。',1);continue;}
  if(v.status!=='open')continue;
  offer('withdraw','本人撤回复核，封存款归原权利人。');
  offer('deposit',t.kind==='reserveShopDelivery'?'本人是原经营者，按营业权限从原店账交存原争议金额中的一部分，可填amount。':'本人是原收款人，自愿交存原争议金额中的一部分，可填amount。',Math.min(v.amount,accountBalance(w,paidAccount(t))));
  offer('refuseDeposit','本人谢绝交存本单已经领取的款项。');
  offer('authorizeReturn','另行同意就本人封存款返库，须独立复核。');
  offer('revokeReturn','本人撤销未结款的返库同意。');
  offer('uphold','本人独立对照原授权、履约票和钱账，确认原给付，解除封存。');
  offer('returnFunds','本人核对原履约、每笔钱账和收款人返库同意，结算该笔封存款。');
  offer('decline','本人谢绝本次复核。');
 }
}
