import type {PublicFreightTerms,PublicFoodReserve} from '../shared/civic.js';
import type {FerryTrip} from '../shared/ferry.js';
import type {ForeignShipment} from '../shared/foreign-trade.js';
import type {Resident,World} from '../shared/types.js';
import {accountBalance} from './economy.js';
import {authorizedBuyer,procurementLive,procurementReserve,publicShipmentValid} from './public-food-procurement.js';
import {berth} from './water-route.js';

const dock=(w:World,id:string)=>w.infrastructure?.assets.find(d=>d.id===id&&d.kind==='dock');
export function publicFreightTermsValid(w:World,r:Resident,terms:PublicFreightTerms,total:number){
 if(!w.frontierSeasons||!terms||typeof terms!=='object'||Object.keys(terms).some(k=>!['sourceId','destinationId','alternateId','limit'].includes(k))||
   !Number.isSafeInteger(terms.limit)||terms.limit<1||terms.limit>total)return false;
 const ports=[terms.sourceId,terms.destinationId,...(terms.alternateId!==undefined?[terms.alternateId]:[])];
 return new Set(ports).size===ports.length&&ports.every(id=>typeof id==='string'&&r.knownDocks?.includes(id)&&!!berth(w,dock(w,id)));
}
export function publicFreightLabel(w:World,terms:PublicFreightTerms){
 const name=(id:string)=>dock(w,id)?.name??id;
 return `可另请渡运，${name(terms.sourceId)}至${name(terms.destinationId)}，累计运费至多${terms.limit}钱，计入本议案总预算。${terms.alternateId?'遇阻仅可另签改泊'+name(terms.alternateId)+'。':'遇阻可停等或返航。'}未挣运费退回原专户，到期后返还金库`;
}
export function publicFreightError(w:World,r:Resident,t:FerryTrip,s:ForeignShipment,fee:number,booking:boolean){
 const p=procurementReserve(w,s.publicReserveId),terms=p?.foreignProcurement?.water;
 if(!procurementLive(w,p)||!terms||!publicShipmentValid(w,s)||!authorizedBuyer(p,r.id)||r.id!==s.residentId||s.deliveryId!==terms.destinationId)return '原公共采购没有交给本人的有效水运授权';
 if(!t.loadProfile||t.sourceId!==terms.sourceId||t.destinationId!==terms.destinationId||t.operatorId===r.id)return '公粮须按原议案的两港，由另一名船主另签接单';
 if(booking){
  const committed=(w.ferries?.trips??[]).flatMap(trip=>trip.cargo??[]).filter(c=>c.publicReserveId===p.id&&['offered','accepted','aboard'].includes(c.status)).reduce((n,c)=>n+c.fee,0);
  if(fee+committed+(p.foreignProcurement?.freightSpent??0)>terms.limit||accountBalance(w,p.supplyAccount)<fee)return '本次水运超过原议案累计运费上限或公共专户余额';
 }
 return null;
}
export function publicFreightPaid(p:PublicFoodReserve,amount:number){
 p.spent+=amount;const f=p.foreignProcurement!;f.freightSpent=(f.freightSpent??0)+amount;
}
