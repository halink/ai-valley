import type {CivicMeasure} from '../shared/civic.js';
import type {CultureAction,CultureEvent,FestivalSponsorship} from '../shared/culture.js';
import type {Resident,World} from '../shared/types.js';
import {accountBalance,moveCoins} from './economy.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {foodTransaction} from './food.js';
import {routeFood} from './food-routes.js';
import {foodStockFresh} from './public-food-reserves.js';
import {DAY} from './time.js';

type Measure=Extract<CivicMeasure,{kind:'festivalSponsor'}>;
const occasion=(w:World,id:string)=>w.culture?.events.find(e=>e.id===id);
export function sponsorLabel(w:World,m:Measure){
 const e=occasion(w,m.occasionId)??w.culture?.settledEvents?.find(e=>e.id===m.occasionId);
 return '为“'+(e?.name??m.occasionId)+'”在'+(w.buildings.find(b=>b.id===m.buildingId)?.name??m.buildingId)+'预存节庆餐食采购款，原主办人'+(w.residents.find(p=>p.id===m.hostId)?.name??m.hostId)+'开场后亲自交付，每份'+m.unitPrice+'钱，至多'+m.quantity+'份，共限'+(m.quantity*m.unitPrice)+'钱，授权'+m.durationDays+'日，余款退回公库。';
}
export function sponsorMeasureError(w:World,m:Measure){
 const e=occasion(w,m.occasionId),host=w.residents.find(r=>r.id===m.hostId);
 if(!w.civic||!e||e.kind!=='festival'||!['planned','held'].includes(e.status)||e.end<=w.minute||e.sponsorship||e.hostId!==m.hostId||host?.status!=='alive'||host.residency==='outside'||e.buildingId!==m.buildingId||!w.buildings.some(b=>b.id===m.buildingId&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0))return '须有真实待办或举行中的公共共屋节庆、在谷的原主办人及尚未获批的本场采购额度';
 if(!Number.isInteger(m.durationDays)||m.durationDays<1||m.durationDays>28||!Number.isInteger(m.quantity)||m.quantity<1||m.quantity>e.capacity||!Number.isInteger(m.unitPrice)||m.unitPrice<1||m.unitPrice>100||m.quantity*m.unitPrice>1000)return '餐食份数限本场核准容量，每份1–100钱，总额至多1000钱，期限1–28日';
 return null;
}
function receipt(w:World,e:CultureEvent,s:FestivalSponsorship,kind:'approved'|'paid'|'closed',amount:number,quantity:number,reference:string,text:string,r?:Resident){
 const evidence={kind:'action' as const,occasionId:e.id,actors:r?[r.id]:[],place:{...e.at},roomId:e.buildingId,text};
 const ev=r?emitEvent(w,evidence):emitLedgerEvent(w,evidence);
 s.receipts.push({at:w.minute,eventId:ev.id,coinId:w.economy?.ledger.find(c=>c.reference===reference)?.id??'',kind,amount,quantity,text});
}
export function authorizeFestival(w:World,m:Measure,id:string){
 const err=sponsorMeasureError(w,m);if(err)return err;
 const e=occasion(w,m.occasionId)!,limit=m.quantity*m.unitPrice,account='escrow:festival:'+id,ref=id+':festival-open';
 if(!moveCoins(w,'treasury',account,limit,'节庆餐食授权',ref))return '现有公共金库不足以预存本场采购限额';
 const s:FestivalSponsorship={proposalId:id,hostId:m.hostId,account,quantity:m.quantity,unitPrice:m.unitPrice,limit,approvedAt:w.minute,expiresAt:Math.min(e.end,w.minute+m.durationDays*DAY),spent:0,delivered:0,refunded:0,receipts:[]};
 e.sponsorship=s;receipt(w,e,s,'approved',limit,0,ref,'“'+e.name+'”的节庆议案通过，公库实际预存'+limit+'钱。');return null;
}
export function sponsorDeliveryError(w:World,r:Resident,a:CultureAction,e:CultureEvent){
 const s=e.sponsorship,q=a.quantity;
 if(!s||!w.civic||!w.buildings.some(b=>b.id===e.buildingId&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0)||s.closedAt!==undefined||w.minute>=s.expiresAt||e.status!=='held'||s.hostId!==r.id||a.receiptId!==s.proposalId+':'+s.delivered||!e.participants.some(p=>p.personId===r.id&&p.withdrawnAt===null))return '须有本人名下仍有效的现场节庆采购单与本批交付凭据';
 if(!q||!Number.isInteger(q)||q<1||q>20||s.delivered+q>s.quantity||accountBalance(w,s.account)<q*s.unitPrice||(r.inventory.meal??0)<q||!foodStockFresh(w,'person:'+r.id,'meal',q))return '本场报价、剩余份数、原专款或本人未变质的餐食不足';
 return null;
}
export function deliverFestival(w:World,r:Resident,a:CultureAction,e:CultureEvent){
 if(r.inside!==e.buildingId||!r.roomAt||r.at.x!==e.at.x||r.at.y!==e.at.y)return '须主办人在本场活动室内亲自交货';
 const error=sponsorDeliveryError(w,r,a,e);if(error)return error;
 const s=e.sponsorship!,q=a.quantity!,paid=q*s.unitPrice,ref=a.receiptId!;
 if(!moveCoins(w,s.account,'resident:'+r.id,paid,'节庆现场采购',ref))return '本次采购未能付款';
 const id='event-stock:'+w.culture!.nextSerial++;
 r.inventory.meal!-=q;e.contributions.push({id,donorId:r.id,at:w.minute,proposalId:s.proposalId,supplied:{meal:q},inventory:{meal:q}});
 routeFood(w,'person:'+r.id,'culture-food:'+e.id+':'+id,{meal:q});
 s.delivered+=q;s.spent+=paid;w.civic!.totals.procurement+=paid;
 receipt(w,e,s,'paid',paid,q,ref,r.name+'在“'+e.name+'”现场交付'+q+'份餐食，从已批准专款实收'+paid+'钱。',r);return null;
}
export function settleFestival(w:World,e:CultureEvent){
 const s=e.sponsorship;if(!s||s.closedAt!==undefined||!w.civic||!w.economy)return;
 const ended=['cancelled','unheld','finished'].includes(e.status),host=w.residents.find(r=>r.id===s.hostId);
 if(!ended&&w.minute<s.expiresAt&&host?.status==='alive'&&host.residency!=='outside'&&w.buildings.some(b=>b.id===e.buildingId&&b.ownerId==='commons'&&b.condition>0))return;
 const remaining=accountBalance(w,s.account),ref=s.proposalId+':festival-close';
 if(remaining&&!moveCoins(w,s.account,'treasury',remaining,'节庆余款退回',ref))return;
 foodTransaction(w,()=>{
  const store=w.civic!.stores[e.buildingId]??={};let returned=0;
  for(const c of e.contributions.filter(c=>c.proposalId===s.proposalId)){
   const n=c.inventory.meal??0;if(n<=0)continue;
   routeFood(w,'culture-food:'+e.id+':'+c.id,'public:'+e.buildingId,{meal:n});c.inventory.meal=0;returned+=n;
  }
  if(returned){store.meal=(store.meal??0)+returned;w.economy!.treasuryStock.meal=(w.economy!.treasuryStock.meal??0)+returned;}
  s.closedAt=w.minute;s.refunded=remaining;s.returnedStock=returned;receipt(w,e,s,'closed',remaining,returned,ref,'“'+e.name+'”节庆结账，退回公库'+remaining+'钱，'+returned+'份已购余粮移入原处公共库存。');
 });
}
