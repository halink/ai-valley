import type {FerryTrip} from '../shared/ferry.js';
import type {FerryDiversion,FreightPriceChange} from '../shared/ferry-diversion.js';
import type {World} from '../shared/types.js';
import {accountBalance,moveCoins} from './economy.js';
import {firstReceipt} from './receipts.js';

export function privateFreightTerms(w:World,t:FerryTrip,rate:number|undefined):FerryDiversion['freightPrice']{
 if(w.mode!=='formal'||w.scenario!=='frontier'||w.frontierSeasons?.worldId!==w.id||!t.loadProfile||
    rate===undefined||!Number.isSafeInteger(rate)||rate<0||rate>20)return;
 const aboard=t.cargo?.filter(c=>c.status==='aboard')??[];
 const changes:FreightPriceChange[]=[];
 for(const c of aboard){
  const shipment=w.foreignTrade?.shipments.find(s=>s.id===c.shipmentId);
  if(c.publicReserveId||!shipment||shipment.publicReserveId||shipment.residentId!==c.ownerId||
     c.loadedBy!==t.operatorId||c.loadedAt===null||c.unloadedAt!==null||c.paid!==0||c.account!=='escrow:'+c.id||
     accountBalance(w,c.account)!==c.fee||!Number.isSafeInteger(c.units)||c.units<=0)return;
  const newFee=c.units*rate;
  if(newFee!==c.fee)changes.push({cargoId:c.id,shipmentId:c.shipmentId,payerId:c.ownerId,loaderId:c.loadedBy,
    loadedAt:c.loadedAt,oldFee:c.fee,newFee});
 }
 if(changes.length)return {rate,changes};
}

export function sameFreightTerms(w:World,t:FerryTrip,d:FerryDiversion){
 if(!d.freightPrice)return true;
 const current=privateFreightTerms(w,t,d.freightPrice.rate);
 return !!current&&current.changes.length===d.freightPrice.changes.length&&current.changes.every((c,index)=>{
  const old=d.freightPrice!.changes[index];
  return c.cargoId===old.cargoId&&c.shipmentId===old.shipmentId&&c.payerId===old.payerId&&c.loaderId===old.loaderId&&
   c.loadedAt===old.loadedAt&&c.oldFee===old.oldFee&&c.newFee===old.newFee&&d.signers.includes(c.payerId)&&d.signers.includes(c.loaderId);
 });
}

export function freightTermsText(w:World,price:NonNullable<FerryDiversion['freightPrice']>){
 return price.changes.map(c=>{
  const name=w.residents.find(r=>r.id===c.payerId)?.name??'原货主';
  return name+'的'+c.shipmentId+'由'+c.oldFee+'钱改为'+c.newFee+'钱';
 }).join('、');
}

function adjustment(c:FreightPriceChange){
 const extra=c.newFee-c.oldFee;
 const owner='resident:'+c.payerId,account='escrow:'+c.cargoId;
 return {from:extra>0?owner:account,to:extra>0?account:owner,n:Math.abs(extra),
  reason:extra>0?'私人改泊运费差额预存':'私人改泊运费差额退回原付款人'};
}
const reference=(d:FerryDiversion,c:FreightPriceChange)=>d.id+':freight:'+c.cargoId;

export function freightFundsError(w:World,d:FerryDiversion):string|null{
 const balances=new Map<string,number>();
 const balance=(id:string)=>balances.get(id)??accountBalance(w,id);
 for(const c of d.freightPrice?.changes??[]){
  const {from,to,n}=adjustment(c),ref=reference(d,c);
  if(n<=0||n>1_000_000||ref.length>300||firstReceipt(w,'coin:'+JSON.stringify(ref)))return '这笔改约运费已结算或金额异常';
  const left=balance(from)-n,right=balance(to)+n;
  if(left<0||!Number.isSafeInteger(left)||!Number.isSafeInteger(right))return '原付款人现款或原运费托管余额不足，改约尚未执行';
  balances.set(from,left);balances.set(to,right);
 }
 return null;
}

/** Caller has checked all signatures, positions, cargo identity, route and the complete set of balances in this action. */
export function applyFreightTerms(w:World,t:FerryTrip,d:FerryDiversion){
 for(const c of d.freightPrice?.changes??[]){
  const {from,to,n,reason}=adjustment(c);
  if(!moveCoins(w,from,to,n,reason,reference(d,c)))throw Error('ferry_price_settlement_mismatch');
  const cargo=t.cargo!.find(row=>row.id===c.cargoId)!;
  cargo.fee=c.newFee;
  if(c.newFee<c.oldFee){cargo.refunded+=n;w.ferries!.totals.refunds+=n;}
 }
}
