import {premisesBusinessRight,premisesWorkReason} from '../shared/premises.js';
import {reserveShopContainer,type ReserveShopAction,type ReserveShopCargo} from '../shared/reserve-shop-supply.js';
import {itemLabels} from '../shared/items.js';
import {roomLayout} from '../shared/rooms.js';
import type {PublicFoodReserve} from '../shared/civic.js';
import type {Building,FormalOpportunity,Resident,World,WorldEvent} from '../shared/types.js';
import {accountBalance,businessCanSupplyReserve,moveCoins} from './economy.js';
import {estateLocation,estateStock} from './estate-custody.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {foodLotPortion,foodTransaction} from './food.js';
import {routeFood} from './food-routes.js';
import {canObserve} from './knowledge.js';
import {distance,same,walkable} from './navigation.js';
import {procurementCapable,reserveCommitted} from './public-food-procurement.js';
import {foodStockFresh,reserveContainer} from './public-food-reserves.js';
import {recordReserveShopPayment,reserveShopPaymentReason} from './public-payment-review.js';
import {DAY} from './time.js';

const unsettled=(c:ReserveShopCargo)=>c.status==='carried'||c.status==='sealed';
const shopCargo=(w:World,id:string)=>w.civic?.reserveShopCargo?.find(c=>c.id===id);
const business=(w:World,id:string)=>w.economy?.businesses.find(b=>b.id===id);
const place=(w:World,id:string)=>w.buildings.find(b=>b.id===id&&b.condition>0);
const near=(r:Resident,b:Building)=>distance(r.at,b.door)<=8&&(!r.inside||r.inside===b.id);
function buyingReserve(w:World,id:string){
 const p=w.civic?.reserves?.find(p=>p.id===id&&p.status==='active'&&p.startsAt<=w.minute&&p.expiresAt>w.minute);
 const b=p&&place(w,p.buildingId),approval=w.civic?.proposals.find(x=>x.id===p?.proposalId&&x.status==='approved'),m=approval?.measure;
 return p&&b?.kind==='lodge'&&b.ownerId==='commons'&&m?.kind==='foodReserve'&&m.buildingId===b.id&&
  m.item===p.item&&m.quantity===p.quantityLimit&&m.unitPrice===p.unitPrice&&m.suppliesBudget===p.suppliesLimit&&
  approval?.decidedAt===p.startsAt&&p.expiresAt===p.startsAt+m.durationDays*DAY?p:undefined;
}
function reserveShopCapacity(w:World,p:PublicFoodReserve){
 return Math.min(12,p.quantityLimit-reserveCommitted(w,p),Math.floor(Math.min(accountBalance(w,p.supplyAccount),p.suppliesLimit-p.spent)/p.unitPrice));
}
export function reserveShopSupplyReason(w:World,r:Resident,a:ReserveShopAction):string|null {
 if(!procurementCapable(w,r)||!w.civic)return '店铺出货须由能自主决定的原经营者办理';
 if(a.operation==='pickupReserveShopCargo'){
  const b=business(w,a.businessId),site=b&&place(w,b.buildingId),p=buyingReserve(w,a.reserveId);
  if(!b||!site||a.buildingId!==b.buildingId||!businessCanSupplyReserve(w,r,b)||!near(r,site))return '须到本人有效营业的原铺办理取货';
  const window=premisesWorkReason(w,r.id,b.buildingId,'table',w.minute,w.minute+1);if(window)return window;
  if(w.civic.reserveShopCargo?.some(c=>c.businessId===b.id&&unsettled(c)))return '须先交付、退回或取回本店未结的原货';
  if(!p||!w.civic.reserveShopNotices?.some(n=>n.ownerId===r.id&&n.businessId===b.id&&n.originBuildingId===site.id&&n.reserveId===p.id))return '须先在原共屋亲自查到有效采购公告';
  return Number.isSafeInteger(a.quantity)&&a.quantity>=1&&a.quantity<=reserveShopCapacity(w,p)&&(b.inventory[p.item]??0)>=a.quantity&&foodStockFresh(w,'business:'+b.id,p.item,a.quantity)?null:'原授权余量、专户余款或店内实际未过期口粮不足';
 }
 const c=shopCargo(w,a.cargoId),b=c&&business(w,c.businessId);
 if(!c||!b||c.ownerId!==r.id||b.ownerId!==r.id||!unsettled(c)||(c.inventory[c.item]??0)<1)return '没有本人可办理的原店货物';
 if(a.operation==='collectReserveShopCargo')return c.status==='sealed'&&c.sealedAt?null:'本批未在实际地点封存';
 if(c.status!=='carried')return '须先亲自到封存地取回原货';
 if(a.operation==='sealReserveShopCargo')return !r.inside&&walkable(w,r.at)?null:'须在本人当前可达的室外地格封存';
 if(a.operation==='returnReserveShopCargo'){
  const site=place(w,a.buildingId);
  if(!site||b.buildingId!==site.id||!premisesBusinessRight(w,r.id,site))return '原店现有场所无法安全退库，可在实际位置封存待取';
  return premisesWorkReason(w,r.id,site.id,'table',w.minute,w.minute+1);
 }
 const p=buyingReserve(w,c.reserveId);
 if(!p||p.item!==c.item||a.buildingId!==p.buildingId||!r.knownBuildings.includes(p.buildingId)||!businessCanSupplyReserve(w,r,b)||b.buildingId!==c.originBuildingId)return '原店营业权、首次取货的铺址或原采购授权已变，请退回或封存实货';
 if(!Number.isSafeInteger(b.sales+c.quantity)||!Number.isSafeInteger(b.revenue+c.quantity*p.unitPrice))return '原店累计业务账目超出可安全结算的范围';
 if(c.originalLots&&JSON.stringify(c.originalLots)!==JSON.stringify(foodLotPortion(w,reserveShopContainer(c.id),c.item,c.quantity)))return '原店柜位批次已有变化，请退回或封存剩余货物';
 return c.quantity<=reserveShopCapacity(w,p)&&(c.inventory[c.item]??0)===c.quantity&&foodStockFresh(w,reserveShopContainer(c.id),c.item,c.quantity)?null:'原批已有损耗或原专款、入库额度不足，请退回或封存剩余货物';
}

export function reserveShopSupplyTarget(w:World,r:Resident,a:ReserveShopAction){
 const error=reserveShopSupplyReason(w,r,a);if(error)return {target:{...r.at},duration:0,error};
 const target='buildingId'in a?place(w,a.buildingId)!.door:a.operation==='collectReserveShopCargo'?shopCargo(w,a.cargoId)!.sealedAt!:r.at;
 return {target:{...target},duration:5};
}

/** Caller already opened a food transaction. Transfer exactly the earmarked batches. */
export function completeReserveShopSupply(w:World,r:Resident,a:ReserveShopAction):string|null {
 const selected=reserveShopSupplyTarget(w,r,a);if(selected.error)return selected.error;
 const bld='buildingId'in a?place(w,a.buildingId):undefined;
 if(!same(r.at,selected.target)||bld&&(r.inside!==bld.id||!r.roomAt||!same(r.roomAt,roomLayout(w,bld).slots.find(s=>s.key==='table')!.at))||!bld&&r.inside)return '须实际到达原桌台或约定的室外地格';
 const notice=(text:string,pickup?:WorldEvent['reserveShopPickup'])=>emitEvent(w,{kind:'trade',actors:[r.id],place:{...r.at},roomId:r.inside,roomAt:r.roomAt?{...r.roomAt}:null,text,...(pickup?{reserveShopPickup:pickup}:{})});
 const state=w.civic!;
 if(a.operation==='pickupReserveShopCargo'){
  const b=business(w,a.businessId)!,p=buyingReserve(w,a.reserveId)!,known=state.reserveShopNotices!.find(n=>n.ownerId===r.id&&n.businessId===b.id&&n.originBuildingId===b.buildingId&&n.reserveId===p.id)!;
  const id='reserve-shop:'+w.id+':'+state.nextSerial++,c:ReserveShopCargo={...known,id,item:p.item,quantity:a.quantity,inventory:{[p.item]:a.quantity},pickedAt:w.minute,status:'carried'};
  c.originalLots=foodLotPortion(w,'business:'+b.id,p.item,a.quantity);
  b.inventory[p.item]!-=a.quantity;(state.reserveShopCargo??=[]).push(c);
  routeFood(w,'business:'+b.id,reserveShopContainer(id),c.inventory);
  const event=notice(`${r.name}在${b.name}桌台取出本店${c.quantity}份${itemLabels[c.item]}，实物仍归原店，须另到原共屋交割。`,
   {cargoId:c.id,businessId:b.id,operatorId:r.id,originBuildingId:c.originBuildingId,originOwnerId:bld!.ownerId,reserveId:p.id,quantity:c.quantity,item:p.item,lots:structuredClone(c.originalLots)});
  c.pickupEventId=event.id;c.pickupTable={...r.roomAt!};return null;
 }
 const c=shopCargo(w,a.cargoId)!,b=business(w,c.businessId)!,item=c.item,quantity=c.inventory[item]!;
 if(a.operation==='sealReserveShopCargo'){c.status='sealed';c.sealedAt={...r.at};notice(`${r.name}在实际位置封存${b.name}未交付的${quantity}份${itemLabels[item]}，保留原食品批次和店方归属。`);return null;}
 if(a.operation==='collectReserveShopCargo'){
  delete c.sealedAt;
  if(b.closedAt===null){c.status='carried';notice(`${r.name}亲自收回${b.name}在此封存的原货，实物仍归原店。`);return null;}
  r.inventory[item]=(r.inventory[item]??0)+quantity;c.inventory={};c.status='reclaimed';
  routeFood(w,reserveShopContainer(c.id),'person:'+r.id,{[item]:quantity});
  notice(`${r.name}亲自领取原停业商铺${b.name}封存于此的余货${quantity}份${itemLabels[item]}。`);return null;
 }
 if(a.operation==='returnReserveShopCargo'){
  b.inventory[item]=(b.inventory[item]??0)+quantity;c.inventory={};c.status='returned';
  routeFood(w,reserveShopContainer(c.id),'business:'+b.id,{[item]:quantity});
  notice(`${r.name}亲自在实际店铺桌台退回${b.name}的${quantity}份原货；没有产生公粮交易。`);return null;
 }
 const p=buyingReserve(w,c.reserveId)!,reference=c.id+':delivery',coins=quantity*p.unitPrice;
 if(!moveCoins(w,p.supplyAccount,'business:'+b.id,coins,reserveShopPaymentReason,reference))return '原储备专户向店账付款未完成';
 const coin=w.economy!.ledger.find(entry=>entry.reference===reference)!;
 c.inventory={};c.status='delivered';p.inventory[item]=(p.inventory[item]??0)+quantity;p.stocked+=quantity;p.purchased+=quantity;p.spent+=coins;
 state.totals.procurement+=coins;const aggregate=w.economy!.treasuryStock;aggregate[item]=(aggregate[item]??0)+quantity;
 b.sales+=quantity;b.revenue+=coins;
 routeFood(w,reserveShopContainer(c.id),reserveContainer(p.id),{[item]:quantity});
 const event=notice(`${r.name}在${bld!.name}桌台实际交入${b.name}（原铺${c.originBuildingId}）的${quantity}份${itemLabels[item]}。原议案实付${coins}钱到店账；原批次期限保留。`);
 const shopPayment={cargoId:c.id,businessId:b.id,operatorId:r.id,originBuildingId:c.originBuildingId,coin:{...coin},
  ...(c.pickupEventId&&c.pickupTable&&c.originalLots?{pickupEventId:c.pickupEventId,pickupTable:{...c.pickupTable},deliveryTable:{...r.roomAt!},lots:structuredClone(c.originalLots)}:{})};
 p.receipts.push({id:reference,personId:r.id,operation:'deliverReserveShopCargo',quantity,coins,at:w.minute,eventId:event.id,shopPayment});
 recordReserveShopPayment(w,p,r,reference,event,quantity,itemLabels[item],shopPayment);
 return null;
}

export function advanceReserveShopSupply(w:World){
 const state=w.civic;if(!state)return;
 const notices=state.reserveShopNotices??=[];
 for(const p of state.reserves??[]){
  if(!buyingReserve(w,p.id))continue;
  const hall=place(w,p.buildingId)!;
  for(const b of w.economy?.businesses??[]){
   const owner=w.residents.find(r=>r.id===b.ownerId);
   if(!procurementCapable(w,owner)||!canObserve(w,owner!)||!near(owner!,hall)||!businessCanSupplyReserve(w,owner!,b)||notices.some(n=>n.businessId===b.id&&n.originBuildingId===b.buildingId&&n.reserveId===p.id))continue;
   notices.push({ownerId:b.ownerId,businessId:b.id,originBuildingId:b.buildingId,reserveId:p.id,seenAt:w.minute});
  }
 }
 state.reserveShopNotices=notices.filter(n=>state.reserves?.some(p=>p.id===n.reserveId&&p.status==='active')&&business(w,n.businessId)?.buildingId===n.originBuildingId);
 for(const c of state.reserveShopCargo??[]){
  if(!unsettled(c))continue;
  if((c.inventory[c.item]??0)<=0){c.status='spoiled';continue;}
  const r=w.residents.find(r=>r.id===c.ownerId);
  if(r?.status!=='dead')continue;
  const source=(w.production?.inheritances[r.id]?'business-supplement:':'business:')+c.id;
  foodTransaction(w,()=>{
   const location=c.sealedAt?estateLocation(c.sealedAt,null,null,'原商铺货物实际封存处'):w.estates.find(e=>e.personId===r.id)?.location??estateLocation(r.at,r.inside,r.roomAt??null,'原店经办人实地遗留货物');
   const stock=estateStock(w,r.id,source,location);if(!stock)return;
   stock[c.item]=(stock[c.item]??0)+c.inventory[c.item]!;
   routeFood(w,reserveShopContainer(c.id),'estate-stock:'+r.id+':'+source,c.inventory);
   c.inventory={};c.status='estate';
   emitLedgerEvent(w,{kind:'trade',actors:[r.id],place:location.at,text:`${r.name}去世时未交付的原商铺公粮备货在实际位置进入企业遗产封存，未产生采购款。`});
  });
 }
}

export function reserveShopSupplyOpportunities(w:World,r:Resident):FormalOpportunity[]{
 const result:FormalOpportunity[]=[],add=(id:string,label:string,action:ReserveShopAction)=>{if(!reserveShopSupplyReason(w,r,action))result.push({id:'civic.reserveShop.'+id,label,action});};
 for(const c of w.civic?.reserveShopCargo?.filter(c=>c.ownerId===r.id&&unsettled(c))??[]){
  const b=business(w,c.businessId),p=buyingReserve(w,c.reserveId);
  if(c.status==='sealed'){add('collect.'+c.id,'亲自到实际封存处领取原商铺剩余货物',{type:'civic',operation:'collectReserveShopCargo',cargoId:c.id});continue;}
  if(p)add('deliver.'+c.id,`将本人实际携带的${c.quantity}份原店${itemLabels[c.item]}送到原共屋桌台。每份${p.unitPrice}钱实付到原店账`,{type:'civic',operation:'deliverReserveShopCargo',cargoId:c.id,buildingId:p.buildingId});
  if(b)add('return.'+c.id,`亲自把尚未成交的原货退回${b.name}实际桌台`,{type:'civic',operation:'returnReserveShopCargo',cargoId:c.id,buildingId:b.buildingId});
  add('seal.'+c.id,'在本人当前室外位置封存这批原店货物，另行取回',{type:'civic',operation:'sealReserveShopCargo',cargoId:c.id});
 }
 for(const n of w.civic?.reserveShopNotices?.filter(n=>n.ownerId===r.id)??[]){
  const b=business(w,n.businessId),site=b&&place(w,b.buildingId),p=buyingReserve(w,n.reserveId);
  if(!b||!site||!p||!businessCanSupplyReserve(w,r,b)||b.buildingId!==n.originBuildingId||w.civic?.reserveShopCargo?.some(c=>c.businessId===b.id&&unsettled(c)))continue;
  if(!near(r,site)){if(!result.some(row=>row.id==='civic.reserveShop.visit.'+b.id))result.push({id:'civic.reserveShop.visit.'+b.id,label:`到本人${b.name}原铺检查实际库存，准备按已见的公粮报价送货`,action:{type:'move',to:{...site.door}}});continue;}
  let quantity=Math.min(3,reserveShopCapacity(w,p),b.inventory[p.item]??0);
  while(quantity>=1&&!foodStockFresh(w,'business:'+b.id,p.item,quantity))quantity--;
  if(quantity>=1)add('pickup.'+p.id,`从${b.name}实际库存取${quantity}份${itemLabels[p.item]}，可填份数 quantity 1–12。带到原共屋另交，按每份${p.unitPrice}钱入店账`,{type:'civic',operation:'pickupReserveShopCargo',businessId:b.id,buildingId:site.id,reserveId:p.id,quantity});
 }
 return result;
}
