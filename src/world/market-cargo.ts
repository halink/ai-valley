import type {FerryCargo} from '../shared/ferry.js';
import type {MarketCargo} from '../shared/market-cargo.js';
import {marketCargoContainer} from '../shared/market-cargo.js';
import type {FoodLot} from '../shared/food.js';
import type {Resident,World} from '../shared/types.js';
import {itemLabels} from '../shared/items.js';
import {estateLocation,estateStock} from './estate-custody.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {foodLotPortion,foodTransaction} from './food.js';
import {routeFood} from './food-routes.js';

export const marketPacket=(w:World,id?:string)=>w.economy?.marketCargo?.find(c=>c.id===id);
export const carriesMarketPacket=(w:World,id:string)=>w.economy?.marketCargo?.some(c=>c.purchase.actorId===id&&c.status==='carried');
export function localFreight(w:World,c:FerryCargo){
 if(!c.marketPurchaseId)return;
 const packet=marketPacket(w,c.shipmentId);
 return packet&&packet.purchase.id===c.marketPurchaseId&&packet.purchase.actorId===c.ownerId?packet:undefined;
}
export function packetFact(w:World,r:Resident,packet:MarketCargo,text:string,recipient?:string){
 const actors=[...new Set([r.id,packet.purchase.actorId,...(recipient?[recipient]:[])])];
 const fact=emitEvent(w,{kind:'trade',actors,place:{...r.at},roomId:r.inside,economicRecord:{marketCargoId:packet.id},text});
 packet.eventIds.push(fact.id);
}
export function packetLedger(w:World,packet:MarketCargo,text:string){
 const fact=emitLedgerEvent(w,{kind:'trade',actors:[packet.purchase.actorId],place:{...packet.at},economicRecord:{marketCargoId:packet.id},text});
 packet.eventIds.push(fact.id);
}
export function takeMarketPacket(w:World,r:Resident,packet:MarketCargo){
 foodTransaction(w,()=>{
  const {item}=packet.purchase;
  const quantity=packet.goods;
  routeFood(w,marketCargoContainer(packet.id),'person:'+r.id,{[item]:quantity});
  if(quantity)r.inventory[item]=(r.inventory[item]??0)+quantity;
  packet.goods=0;packet.status='collected';packet.pickedUpAt=w.minute;packet.pickedUpBy=r.id;packet.at={...r.at};
  packetFact(w,r,packet,`${r.name}在实物所在位置领取${packet.shopName}已成交原批余下的${quantity}份${itemLabels[item]}，货款保持原成交结算。`);
 });
}
/** The original paid goods remain with their owner, including before the first dock booking. */
export function syncCarriedMarketPackets(w:World){
 for(const packet of w.economy?.marketCargo??[]){
  const owner=w.residents.find(p=>p.id===packet.purchase.actorId);
  if(!owner||packet.status==='collected'||packet.status==='estate')continue;
  if(packet.status==='carried'&&owner.status==='alive'){
   if(packet.at.x!==owner.at.x||packet.at.y!==owner.at.y)packet.at={...owner.at};
   continue;
  }
  if(owner.status!=='dead'||packet.status==='aboard')continue;
  const estate=w.estates.find(e=>e.personId===owner.id);
  if(!estate)continue;
  const source='market-cargo:'+packet.id;
  const location=packet.status==='carried'?(estate.location??estateLocation(owner.at,owner.inside,owner.roomAt,'购货原包随身封存')):
   estateLocation(packet.at,null,null,'购货运包原址封存');
  foodTransaction(w,()=>{
   const {item}=packet.purchase,quantity=packet.goods;
   const inventory=estateStock(w,owner.id,source,location)!;
   if(quantity){
    routeFood(w,marketCargoContainer(packet.id),'estate-stock:'+owner.id+':'+source,{[item]:quantity});
    inventory[item]=(inventory[item]??0)+quantity;
   }
   packet.at={...location.at};packet.goods=0;packet.status='estate';
   packetLedger(w,packet,`买方逝世后按原物所在位置封存购货原包，实存${quantity}份${itemLabels[item]}。`);
   for(const trip of w.ferries?.trips??[])for(const freight of trip.cargo??[])if(freight.shipmentId===packet.id&&freight.status==='unloaded'){
    freight.status='released';freight.releasedAt=w.minute;
   }
  });
 }
}
export function completeMarketPacket(w:World,packet:MarketCargo){
 if(packet.goods!==packet.purchase.quantity)return false;
 const {item}=packet.purchase;
 const live:FoodLot[]=foodLotPortion(w,marketCargoContainer(packet.id),item,packet.goods);
 return !live.some(lot=>lot.expiresAt<=w.minute);
}
