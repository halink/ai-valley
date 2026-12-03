import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import type {Boat,FerryAction,FerryCargo,FerryTrip} from '../shared/ferry.js';
import type {FerryDiversion} from '../shared/ferry-diversion.js';
import {berth,waterRoute} from './water-route.js';
import {findPath,same} from './navigation.js';
import {knownAgeYears} from './time.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {applyFreightTerms,freightFundsError,freightTermsText,privateFreightTerms,sameFreightTerms} from './ferry-repricing.js';
import {localFreight} from './market-cargo.js';

export const isDiversion=(a:FerryAction)=>['offerDiversion','offerPricedDiversion','acceptDiversion','refuseDiversion','withdrawDiversion','sailDiversion'].includes(a.operation);
const proposing=(a:FerryAction)=>a.operation==='offerDiversion'||a.operation==='offerPricedDiversion';
const dock=(w:World,id:string)=>w.infrastructure?.assets.find(d=>d.id===id&&d.kind==='dock');
const vessel=(w:World,t:FerryTrip)=>w.ferries?.boats.find(b=>b.id===t.boatId&&b.tripId===t.id);
const open=(t:FerryTrip)=>t.diversions?.find(d=>d.status==='open'||d.status==='agreed');
const cargo=(t:FerryTrip)=>t.cargo?.filter(c=>c.status==='aboard')??[];
const sameSet=(left:string[],right:string[])=>left.length===right.length&&left.every(id=>right.includes(id));
const age=(w:World,r:Resident)=>knownAgeYears(r.bornAt,w.minute)??-1;
function parties(w:World,t:FerryTrip){
 const ids=new Set([t.operatorId,...t.aboard,...cargo(t).map(c=>c.ownerId)]);
 for(const id of [...ids]){
  const p=w.residents.find(r=>r.id===id);
  if(!p||p.status!=='alive'||p.residency==='outside'||!p.canDecide||!p.canExpress||age(w,p)<6)return null;
  if(age(w,p)<18){
   const guardian=p.guardianIds.find(g=>t.aboard.includes(g)&&w.residents.some(r=>r.id===g&&r.status==='alive'&&r.canDecide&&r.canExpress&&age(w,r)>=18));
   if(!guardian)return null;ids.add(guardian);
  }
 }
 return [...ids];
}
function inContact(w:World,t:FerryTrip,b:Boat,r:Resident){
 if(r.inside||r.roomAt)return false;
 if(t.aboard.includes(r.id))return same(b.at,r.at);
 return !w.ferries?.trips.some(other=>other.aboard.includes(r.id))&&w.infrastructure?.assets.some(d=>{
  if(d.kind!=='dock')return false;
  const site=berth(w,d,b.at);return !!site&&same(site.land,r.at);
 })===true;
}
function landing(w:World,t:FerryTrip,b:Boat,to:string){
 if(to===t.sourceId||to===t.headingId)return null;
 const site=berth(w,dock(w,to));if(!site)return null;
 const path=waterRoute(w,b.at,site.water);if(!path)return null;
 for(const c of cargo(t)){
  if(c.marketPurchaseId){
   const p=localFreight(w,c);
   if(!p||p.status!=='aboard'||!same(p.at,b.at))return null;
   continue;
  }
  const s=w.foreignTrade?.shipments.find(s=>s.id===c.shipmentId);
  if(!s||!s.route?.at||!same(s.route.at,b.at)||!w.foreignTrade||s.status!=='inTransit')return null;
  if(c.publicReserveId){
   const p=w.civic?.reserves?.find(p=>p.id===c.publicReserveId);
   if(p?.status!=='active'||p.expiresAt<=w.minute||p.foreignProcurement?.water?.alternateId!==to)return null;
  }
  const next=s.route.phase==='localOut'?w.foreignTrade.station:s.stationAt??w.foreignTrade.station;
  if(findPath(w,site.land,next)===null)return null;
 }
 return {site,path};
}
function existingUnavailable(w:World,t:FerryTrip,b:Boat){
 const old=berth(w,dock(w,t.headingId));
 return !old||waterRoute(w,b.at,old.water)===null;
}
function unchanged(w:World,t:FerryTrip,b:Boat,d:FerryDiversion){
 const required=parties(w,t);
 return t.phase==='held'&&t.headingId===d.fromDockId&&same(b.at,d.boatAt)&&!!required&&sameSet(required,d.signers)&&sameSet(cargo(t).map(c=>c.id),d.cargoIds)&&sameFreightTerms(w,t,d);
}
export function advanceDiversions(w:World,t:FerryTrip){
 const d=open(t);if(!d)return;
 const b=vessel(w,t);
 if(w.minute>=d.expiresAt||!b||!unchanged(w,t,b,d)){
  d.status=w.minute>=d.expiresAt?'expired':'cancelled';d.endedAt=w.minute;
  const event=emitLedgerEvent(w,{kind:'trade',actors:[d.proposedBy],place:{...(b?.at??d.boatAt)},text:d.status==='expired'?'改泊单期限已过，原航程和船上货物继续按原约保管。':'船位、当事人或货物已变化，尚未执行的改泊单结案。'});
  d.eventIds.push(event.id);
 }
}
export function diversionReason(w:World,r:Resident,a:FerryAction):string|null{
 const t=w.ferries?.trips.find(t=>t.id===a.tripId),b=t&&vessel(w,t);
 if(!t||!b||t.phase!=='held'||!inContact(w,t,b,r)||r.status!=='alive'||!r.canDecide||!r.canExpress||r.residency==='outside')return '须在真实受阻船只上，或在与该船相邻的可用码头当面办理';
 if(proposing(a)){
  if(a.diversionId||!a.destinationId||open(t)||r.id!==t.operatorId||t.pilotId!==r.id||!t.aboard.includes(r.id)||b.condition<=0||!r.knownDocks?.includes(a.destinationId)||!parties(w,t)||!existingUnavailable(w,t,b))return '须由原承运人在船上，为确实不可达的目的港提出已知备选码头';
  if(t.diversions?.some(d=>d.toDockId===a.destinationId&&d.endedAt!==null&&w.minute-d.endedAt<180&&same(d.boatAt,b.at)))return '同一地点刚结束过对该码头的协商，暂不再提';
  if(a.operation==='offerPricedDiversion'&&!privateFreightTerms(w,t,a.fare))return '改价只适用于这班有具名装船记录、尚未结算的私人货单，每货格新价0至20钱，须有实际差额';
  return landing(w,t,b,a.destinationId)?null:'备选水路或卸货后到原交接处的陆路不可通行';
 }
 const d=open(t);
 if(!d||d.id!==a.diversionId||w.minute>=d.expiresAt||!unchanged(w,t,b,d))return '本张改泊单已失效或保管人、货物与船位发生变化';
 if(a.operation==='withdrawDiversion')return d.proposedBy===r.id?null:'只有原经办人可撤回改泊单';
 if(a.operation==='acceptDiversion'||a.operation==='refuseDiversion')return d.status==='open'&&d.signers.includes(r.id)&&!d.answers[r.id]?null:'只有未答复的具名当事人可自行表态';
 if(a.operation==='sailDiversion'){
  if(d.status!=='agreed'||!d.signers.every(id=>d.answers[id]?.accept)||t.pilotId!==r.id||r.id!==t.operatorId||!t.aboard.includes(r.id)||b.condition<=0||r.health<30)return '须全体具名当事人同意，再由船上承运人亲自开航';
  const money=freightFundsError(w,d);if(money)return money;
  const alt=landing(w,t,b,d.toDockId);
  return alt&&same(alt.site.land,d.landing)&&same(alt.site.water,d.water)?null:'约定的备选陆水交接位置已不可达';
 }
 return '未知改泊动作';
}
export function completeDiversion(w:World,r:Resident,a:FerryAction):string|null{
 const error=diversionReason(w,r,a);if(error)return error;
 const t=w.ferries!.trips.find(t=>t.id===a.tripId)!,b=vessel(w,t)!;let d=open(t),message:string;
 if(proposing(a)){
  const to=a.destinationId!,alt=landing(w,t,b,to)!,signers=parties(w,t)!;
  d={id:'ferry-amend:'+w.ferries!.nextSerial++,fromDockId:t.headingId,toDockId:to,boatAt:{...b.at},landing:{...alt.site.land},water:{...alt.site.water},cargoIds:cargo(t).map(c=>c.id),signers,
    proposedBy:r.id,createdAt:w.minute,expiresAt:w.minute+180,answers:{[r.id]:{accept:true,at:w.minute}},eventIds:[],status:signers.length===1?'agreed':'open',endedAt:null,appliedAt:null};
  if(a.operation==='offerPricedDiversion')d.freightPrice=privateFreightTerms(w,t,a.fare)!;
  (t.diversions??=[]).push(d);message=d.freightPrice?'提出改泊并另议运费，'+freightTermsText(w,d.freightPrice)+'，签齐开航才调整预存款，客票及买卖原约照旧':'提出改泊，运价、托管和最终买卖地址沿用原约，仍需具名乘客与货主各自答复';
 }else if(a.operation==='withdrawDiversion'){d!.status='cancelled';d!.endedAt=w.minute;message='撤回尚未执行的改泊单';}
 else if(a.operation==='sailDiversion'){
  const alt=landing(w,t,b,d!.toDockId)!;applyFreightTerms(w,t,d!);
  t.path=alt.path;t.progress=0;t.headingId=d!.toDockId;t.returned=false;t.reason=null;t.phase='sailing';
  d!.status='applied';d!.appliedAt=w.minute;d!.endedAt=w.minute;message='依一致同意的改泊单从当前水格划向备选码头';
 }else{
  const accept=a.operation==='acceptDiversion';d!.answers[r.id]={accept,at:w.minute};
  if(!accept){d!.status='declined';d!.endedAt=w.minute;}else if(d!.signers.every(id=>d!.answers[id]?.accept))d!.status='agreed';
  message=accept?(d!.freightPrice?'亲自同意本次改泊及列明的货单新运价':'亲自同意本次改泊及不加价条款'):'拒绝本次改泊，船与货物留在真实位置';
 }
 const event=emitEvent(w,{kind:'trade',actors:[r.id],place:{...r.at},roomId:null,text:r.name+message+'。原靠泊点「'+(dock(w,d!.fromDockId)?.name??d!.fromDockId)+'」，备选「'+(dock(w,d!.toDockId)?.name??d!.toDockId)+'」。'});
 d!.eventIds.push(event.id);r.revision++;return null;
}
export function cargoLanding(t:FerryTrip,c:FerryCargo):{id:string;at:Vec}{
 const d=t.diversions?.filter(d=>d.status==='applied'&&d.cargoIds.includes(c.id)).at(-1);
 return d?{id:d.toDockId,at:d.landing}:{id:t.destinationId,at:c.destinationAt};
}
export function diversionOptions(w:World,r:Resident):FormalOpportunity[]{
 const rows:FormalOpportunity[]=[];
 for(const t of w.ferries?.trips??[]){
  if(t.phase!=='held')continue;
  const add=(action:FerryAction,label:string)=>{if(!diversionReason(w,r,action))rows.push({id:'ferry.'+action.operation+'.'+(action.diversionId??t.id)+'.'+(action.destinationId??''),label,action});};
  const d=open(t);
  if(!d){
   if(t.operatorId===r.id)for(const id of r.knownDocks??[]){
    const name=dock(w,id)?.name??id;
    add({type:'ferry',operation:'offerDiversion',tripId:t.id,destinationId:id},'受阻后提出改靠本人已知的「'+name+'」，原船费、运费和最终买卖地址照旧');
    const aboard=cargo(t),base=aboard[0];
    if(base){
     const rate=base.fee>=base.units*20?19:Math.floor(base.fee/base.units)+1,terms=privateFreightTerms(w,t,rate);
     if(terms)add({type:'ferry',operation:'offerPricedDiversion',tripId:t.id,destinationId:id,fare:rate},'改靠「'+name+'」并另议私人货运每格0至20钱（fare），按当前报价'+freightTermsText(w,terms)+'；客票照旧');
    }
   }
  }else{
   const name=dock(w,d.toDockId)?.name??d.toDockId;
   const terms=d.freightPrice?'，'+freightTermsText(w,d.freightPrice)+'；客票与买卖照旧':'，船费与原买卖条款照旧';
   for(const [operation,label] of [['acceptDiversion','本人同意改泊'],['refuseDiversion','本人拒绝改泊'],['withdrawDiversion','撤回本人提出的改泊单'],['sailDiversion','按完整签署的改泊单从当前水格开航']] as const)add({type:'ferry',operation,tripId:t.id,diversionId:d.id},label+'「'+name+'」'+terms);
  }
 }
 return rows;
}
