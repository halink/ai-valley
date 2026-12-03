import type {World,Vec} from '../shared/types.js';
import {rawCollectionOrigin} from '../shared/water-supply.js';
import {SOIL_DENOMINATOR as D} from './mvp-soil-solver.js';

const invalid=():never=>{throw Error('field_flume_receipt_invalid');};
const count=(n:unknown):n is number=>Number.isSafeInteger(n)&&(n as number)>=0;
const time=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const amount=(n:unknown)=>typeof n==='string'&&/^\d{1,19}$/.test(n)?BigInt(n):invalid();
// A formal preflight validates the compact state before terrain is hydrated.
const point=(w:World,p:Vec)=>!!p&&count(p.x)&&count(p.y)&&(!w.map||p.x<w.map.width&&p.y<w.map.height);
const cap=100n*D,portion=30n*D;

export function validateFlumeReceipts(w:World) {
 const receipts=new Map((w.waterSupply?.receipts??[]).filter(r=>r.eventId).map(r=>[r.id,r]));
 for(const v of w.waterSupply?.vessels??[]){
  if(v.springReceipt){
   const r=receipts.get(v.springReceipt);
   if(r?.operation!=='fillSpring'||r.vesselId!==v.id||!r.sourceId||!r.sourceAt||!point(w,r.sourceAt)||v.quality!=='safe'||!count(v.amount)||v.amount>r.quantity)invalid();
  }
  if(v.rawReceipt){
   const receipt=receipts.get(v.rawReceipt),origin=rawCollectionOrigin(receipt);
   if(!receipt||!origin||receipt.vesselId!==v.id||!point(w,origin.site)||v.springReceipt||v.rainCollector||
    !['safe','raw'].includes(v.quality)||!count(v.amount)||v.amount>receipt.quantity)invalid();
  }
 }
 const uses=w.designs?.irrigations??[];
 if(!uses.length)return;
 if(w.frontierSeasons?.worldId!==w.id||w.scenario!=='frontier')invalid();
 const ids=new Set<string>(),events=new Set<string>();
 const assets=new Map((w.designs?.prototypes??[]).map(p=>[p.id,p]));
 const drawings=new Set((w.designs?.records??[]).filter(d=>d.spec.kind==='irrigation').map(d=>d.id));
 for(const t of uses){
  const p=assets.get(t.prototypeId);
  if(!p||p.designId!==t.designId||p.madeBy!==t.actorId||!drawings.has(t.designId)||!t.plotId||!count(t.fieldGeneration)||!time(t.at)||t.at>w.minute||!t.vesselId)invalid();
  if(!t.receiptId||!t.eventId||ids.has(t.receiptId)||events.has(t.eventId)||!point(w,t.intake)||!point(w,t.outlet)||
   Math.abs(t.intake.x-t.outlet.x)+Math.abs(t.intake.y-t.outlet.y)!==1)invalid();
  ids.add(t.receiptId);events.add(t.eventId);
  const before=amount(t.waterBefore),after=amount(t.waterAfter),drained=amount(t.drained);
  if(before>=cap||after!==(before+portion<cap?before+portion:cap)||after+drained!==before+portion||
   !count(t.bucketBefore)||t.bucketBefore>6||!count(t.bucketAfter)||t.bucketBefore!==t.bucketAfter+1||
   !count(t.wearBefore)||!count(t.wearAfter)||t.wearBefore!==t.wearAfter+1)invalid();
  if(t.waterQuality!==undefined&&!['safe','raw'].includes(t.waterQuality)||t.spring&&(t.waterQuality==='raw'||t.rawOrigin))invalid();
  if(t.spring){
   const r=receipts.get(t.spring.receiptId);
   if(r?.operation!=='fillSpring'||r.eventId!==t.spring.eventId||r.sourceId!==t.spring.sourceId||r.vesselId!==t.vesselId||
    !point(w,t.spring.site)||r.sourceAt?.x!==t.spring.site.x||r.sourceAt.y!==t.spring.site.y||r.at!==t.spring.at||r.at>t.at)invalid();
  }
  if(t.rawOrigin){
   const receipt=receipts.get(t.rawOrigin.receiptId),origin=rawCollectionOrigin(receipt);
   if(!origin||receipt?.vesselId!==t.vesselId||!point(w,t.rawOrigin.site)||origin.site.x!==t.rawOrigin.site.x||origin.site.y!==t.rawOrigin.site.y||
    origin.kind!==t.rawOrigin.kind||origin.sourceId!==t.rawOrigin.sourceId||origin.eventId!==t.rawOrigin.eventId||origin.at!==t.rawOrigin.at||
    origin.at>t.at||receipt.quantity<t.bucketBefore)invalid();
  }
 }
}

export function assertFlumeReceiptAdvance(previous:World,next:World) {
 const prior=previous.designs?.irrigations??[],following=next.designs?.irrigations??[];
 if(prior.some((row,i)=>JSON.stringify(row)!==JSON.stringify(following[i])))invalid();
}
