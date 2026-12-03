import type {World} from './types.js';
import type {ForeignShipment} from './foreign-trade.js';

const invalid=():never=>{throw Error('invalid_foreign_freight_split');};
const point=(s:ForeignShipment)=>s.stationAt?.x+':'+s.stationAt?.y;

export function validateFreightSplits(w:World){
 const records=w.foreignTrade?.shipments??[],byId=new Map(records.map(s=>[s.id,s]));
 for(const s of records){
  const split=s.split;
  if(!split)continue;
  const other=byId.get(split.otherId);
  if(!w.frontierSeasons||!s.splitAllowed||s.publicReserveId||s.side!=='export'||!other||s.id===other.id||other.split?.otherId!==s.id)invalid();
  const child=other!,lineage=child.split!;
  if(lineage.rootId!==split.rootId||![s.id,child.id].includes(split.rootId)||lineage.at!==split.at||lineage.eventId!==split.eventId||lineage.total!==split.total)invalid();
  if(!split.eventId||!Number.isFinite(split.at)||split.at<s.createdAt||split.at>w.minute||!Number.isSafeInteger(split.total)||s.quantity+child.quantity!==split.total)invalid();
  if(s.quantity<1||!Number.isSafeInteger(s.quantity)||s.gross!==s.price*s.quantity||s.goods<0||s.goods>s.quantity)invalid();
  if(s.merchantId!==child.merchantId||s.residentId!==child.residentId||s.offerId!==child.offerId||s.item!==child.item||s.price!==child.price||
   s.escrowAccount===child.escrowAccount||s.taxPolicyId!==child.taxPolicyId||s.taxRate!==child.taxRate||s.deliveryId!==child.deliveryId||point(s)!==point(child))invalid();
 }
}

export function assertFreightSplitAdvance(before:World,after:World){
 const afterById=new Map((after.foreignTrade?.shipments??[]).map(s=>[s.id,s]));
 for(const s of before.foreignTrade?.shipments??[]){
  if(!s.split)continue;
  const next=afterById.get(s.id);
  if(!next&&['completed','cancelled'].includes(s.status))continue;
  if(!next||JSON.stringify(next.split)!==JSON.stringify(s.split)||s.quantity!==next.quantity||s.gross!==next.gross)invalid();
 }
}
