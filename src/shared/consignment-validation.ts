import type {World} from './types.js';
import type {FoodLot} from './food.js';
import {goods} from './items.js';
import type {Consignment} from './consignment.js';

const reject=():never=>{throw Error('frontier_consignment_invalid');};
const number=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const lotQuantity=(lots:FoodLot[],item:Consignment['item'],units:number)=>{
 if(!Array.isArray(lots)||lots.some(l=>!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.producedAt)||!Number.isFinite(l.expiresAt)||l.producedAt>=l.expiresAt||typeof l.definition!=='string'))reject();
 if(lots.reduce((n,l)=>n+l.quantity,0)!==(goods[item].life?units:0))reject();
};
export function validateConsignments(w:World){
 const e=w.economy,records=e?.consignments;
 if(records===undefined){if(e?.listings.some(l=>l.consignmentId))reject();return;}
 if(!Array.isArray(records)||!w.frontierSeasons||w.mode!=='formal'||!e)reject();
 const ids=new Set<string>(),listings=new Set<string>(),payments=new Set<string>();
 const time=(n:number)=>Number.isFinite(n)&&n>=0&&n<=w.minute;
 for(const c of records){
  if(!c||!c.id||ids.has(c.id)||!Object.hasOwn(goods,c.item)||c.depositor===c.merchant||![c.depositor,c.merchant].every(id=>w.residents.some(r=>r.id===id))||!number(c.promised,1,100)||!number(c.unitPrice,1,1000)||!number(c.unitCommission,0,c.unitPrice-1)||!c.site||![c.site.x,c.site.y].every(v=>Number.isSafeInteger(v)&&v>=0)||!time(c.offeredAt)||c.signBy!==c.offeredAt+1440||!['offered','accepted','listed','held','sold','ended'].includes(c.status)||!Array.isArray(c.sales)||!Array.isArray(c.eventIds))reject();
  ids.add(c.id);
  if(c.acceptedAt!==null&&(!time(c.acceptedAt)||c.acceptedAt<c.offeredAt||c.acceptedAt>=c.signBy)||c.endedAt!==null&&(!time(c.endedAt)||c.endedAt<c.offeredAt))reject();
  if(c.depositedAt===null){
   if(c.deposited!==0||c.listingId!==null||c.lots.length||c.sales.length||c.collected!==0||c.estateQuantity!==0||c.expiresAt!==null||!['offered','accepted','ended'].includes(c.status)||c.status==='accepted'&&c.acceptedAt===null)reject();continue;
  }
  if(!time(c.depositedAt)||c.acceptedAt===null||c.depositedAt<c.acceptedAt||c.depositedAt>=c.signBy||c.deposited!==c.promised||!c.listingId||listings.has(c.listingId)||c.expiresAt!==c.depositedAt+7*1440||!number(c.collected,0,c.promised)||!number(c.estateQuantity,0,c.promised)||typeof c.estateSource==='string'&&c.estateQuantity===0)reject();
  listings.add(c.listingId!);lotQuantity(c.lots,c.item,c.deposited);let sold=0;
  for(const s of c.sales){
   if(!s.reference||payments.has(s.reference)||s.at<c.depositedAt||!time(s.at)||s.at>=c.expiresAt!||!w.residents.some(p=>p.id===s.buyerId)||[c.merchant,c.depositor].includes(s.buyerId)||!number(s.quantity,1,c.promised)||s.gross!==s.quantity*c.unitPrice||s.commission!==s.quantity*c.unitCommission||s.ownerProceeds+s.commission!==s.gross||!number(s.levy,0,1_000_000))reject();
   payments.add(s.reference);sold+=s.quantity;lotQuantity(s.lots,c.item,s.quantity);
  }
  const l=e!.listings.find(l=>l.id===c.listingId);
  if(l&&(l.consignmentId!==c.id||l.businessId!==c.businessId||l.price!==c.unitPrice||l.item!==c.item||l.side!=='sale'||l.originalQuantity!==c.deposited||!number(l.quantity,0,c.deposited)))reject();
  if(c.status==='listed'&&l?.status!=='open'||c.status==='held'&&(!l||l.status==='open')||c.status==='sold'&&sold===0)reject();
  const total=sold+c.collected+c.estateQuantity+(l?.quantity??0);
  if(total>c.deposited||!goods[c.item].life&&total!==c.deposited)reject();
 }
 if(e!.listings.some(l=>l.consignmentId&&!records.some(c=>c.id===l.consignmentId&&c.listingId===l.id)))reject();
}
export function assertConsignmentAdvance(before:World,after:World){
 const prev=before.economy?.consignments;if(!prev)return;const next=after.economy?.consignments;
 if(!next||prev.length>next.length)reject();
 for(const [i,p]of prev.entries()){const n=next![i];if(n.id!==p.id||p.businessId!==n.businessId||p.buildingId!==n.buildingId||p.unitPrice!==n.unitPrice||p.unitCommission!==n.unitCommission||p.depositor!==n.depositor||p.merchant!==n.merchant||p.promised!==n.promised||p.item!==n.item||p.acceptedAt!==null&&p.acceptedAt!==n.acceptedAt||p.listingId!==null&&p.listingId!==n.listingId||p.depositedAt!==null&&JSON.stringify(p.lots)!==JSON.stringify(n.lots)||p.sales.length>n.sales.length||p.sales.some((s,j)=>JSON.stringify(s)!==JSON.stringify(n.sales[j]))||p.collected>n.collected||p.estateQuantity>n.estateQuantity)reject();}
}
