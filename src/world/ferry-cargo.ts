import {publicFreightError,publicFreightPaid} from './public-freight.js';
import {procurementRefundAccount,procurementReserve} from './public-food-procurement.js';
import {ferryFits,shipmentLoad} from './ferry-load.js';
import {cargoLanding} from './ferry-diversion.js';
import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {FerryAction,FerryCargo,FerryTrip} from '../shared/ferry.js';
import type {ForeignShipment} from '../shared/foreign-trade.js';
import {itemLabels} from '../shared/items.js';
import {accountBalance,moveCoins} from './economy.js';
import {emitEvent} from './events.js';
import {distance,same} from './navigation.js';
import {berth} from './water-route.js';
import {ageYears} from './time.js';
import {completeMarketPacket,localFreight,marketPacket,packetFact,packetLedger,syncCarriedMarketPackets,takeMarketPacket} from './market-cargo.js';
import type {MarketCargo} from '../shared/market-cargo.js';

export const cargoUnits=(quantity:number)=>Math.ceil(quantity/10);
export const activeCargo=(c:FerryCargo)=>!['released','cancelled'].includes(c.status);
export const occupiedFerryCapacity=(t:FerryTrip)=>t.seats.filter(s=>!['withdrawn','landed'].includes(s.status)).length+(t.cargo??[]).filter(c=>['accepted','aboard'].includes(c.status)).reduce((n,c)=>n+c.units,0);
export function shipmentFerry(w:World,id:string){for(const trip of w.ferries?.trips??[]){const cargo=trip.cargo?.find(c=>c.shipmentId===id&&activeCargo(c));if(cargo)return {trip,cargo};}return undefined;}
export const isCargoAction=(a:FerryAction)=>['proposeCargo','acceptCargo','rejectCargo','cancelCargo','loadCargo','unloadCargo','releaseCargo','collectMarketCargo'].includes(a.operation);
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const adult=(w:World,r:Resident)=>r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18;
const account=(w:World,id:string)=>(person(w,id)?.status==='dead'?'estate:':'resident:')+id;
const ship=(w:World,id?:string)=>w.foreignTrade?.shipments.find(s=>s.id===id);
const vessel=(w:World,t:FerryTrip)=>w.ferries!.boats.find(b=>b.id===t.boatId);
const pier=(w:World,id:string)=>berth(w,w.infrastructure?.assets.find(d=>d.id===id));
const local=(r:Resident,at:{x:number;y:number})=>!r.inside&&distance(r.at,at)<=8;
function pay(w:World,from:string,to:string,amount:number,why:string,ref:string){if(amount>0&&!moveCoins(w,from,to,amount,why,ref))throw new Error('ferry_cargo_escrow_mismatch');}
function fact(w:World,r:Resident,c:FerryCargo,text:string){const p=localFreight(w,c);if(p){packetFact(w,r,p,text,c.recipientId);return;}const s=ship(w,c.shipmentId);emitEvent(w,{kind:'trade',actors:[...new Set([r.id,c.ownerId])],place:{...r.at},roomId:null,...(s?{economicRecord:{offerId:s.offerId,shipmentId:s.id}}:{}),text});}
function refund(w:World,c:FerryCargo){const n=accountBalance(w,c.account);pay(w,c.account,c.publicReserveId?procurementRefundAccount(w,c.publicReserveId,n):account(w,c.ownerId),n,'未完成水运的预付运费退回原货主',c.id+':refund');c.refunded+=n;w.ferries!.totals.refunds+=n;}
function settleBond(w:World,t:FerryTrip,c:FerryCargo,lost:number){
 const bond=c.bond;
 if(!bond)return;
 const held=accountBalance(w,bond.account);
 const compensation=Math.min(held,bond.perUnit*Math.max(0,lost));
 const beneficiary=bond.merchantId?'foreign:'+bond.merchantId:account(w,bond.residentId!);
 pay(w,bond.account,beneficiary,compensation,'按水运原约赔付装船后实际损失',c.id+':loss');
 pay(w,bond.account,account(w,t.operatorId),held-compensation,'未动用的水运保证金返还原承运人',c.id+':bond-return');
 bond.paid+=compensation;bond.returned+=held-compensation;
}
function cancel(w:World,t:FerryTrip,c:FerryCargo,reason:string){refund(w,c);settleBond(w,t,c,0);c.status='cancelled';c.reason=reason;}
const eligible=(s:ForeignShipment)=>s.goods===s.quantity&&(s.status==='ready'&&s.side==='export'||s.status==='inTransit'&&(!s.route||['localIn','localOut','regionalIn'].includes(s.route.phase)));

/** Before loading, a cancellation only releases the booking, never changes physical cargo position. */
export function cancelUnloadedFreight(w:World,s:ForeignShipment,reason:string){const found=shipmentFerry(w,s.id);if(found&&['offered','accepted'].includes(found.cargo.status))cancel(w,found.trip,found.cargo,reason);}
export function cancelTripFreight(w:World,t:FerryTrip,reason:string){for(const c of t.cargo??[])if(['offered','accepted'].includes(c.status)){cancel(w,t,c,reason);const p=localFreight(w,c);if(p)packetLedger(w,p,'原包尚未装船，实存运费退回，原批留在起运港。');}}
export function syncFerryCargo(w:World,t:FerryTrip){const b=vessel(w,t);if(!b)return;for(const c of t.cargo??[])if(c.status==='aboard'){const p=localFreight(w,c);if(p){p.at={...b.at};continue;}const s=ship(w,c.shipmentId);if(s?.route){s.route.at={...b.at};s.route.updatedAt=w.minute;s.route.progress=0;s.arrivesAt=null;}}}
const dockPacketReady=(w:World,p:MarketCargo,c:FerryCargo)=>p.status==='atDock'&&same(p.at,c.sourceAt)&&completeMarketPacket(w,p);
export function advanceFerryCargo(w:World){
 for(const t of w.ferries?.trips??[])for(const c of t.cargo??[]){
  if(!['offered','accepted'].includes(c.status))continue;
  const r=person(w,c.ownerId),p=localFreight(w,c),s=ship(w,c.shipmentId);
  const ready=c.marketPurchaseId?p&&dockPacketReady(w,p,c):s&&eligible(s)&&(!c.publicReserveId||r&&!publicFreightError(w,r,t,s,c.fee,false));
  if(t.phase!=='posted'||w.minute>=t.expiresAt||r?.status!=='alive'||!ready){
   cancel(w,t,c,'装船前服务到期、撤回或原货物已不具备交付条件');
   if(p)packetLedger(w,p,'原店购货在装船前结束水运约定，实存运费原路退回，余货留在原实际位置。');
  }
 }
 syncCarriedMarketPackets(w);
}

function namedRecipient(w:World,r:Resident,t:FerryTrip,id:string|undefined,at:{x:number;y:number}){
 if(id===undefined)return true;
 const recipient=person(w,id);
 return recipient&&id!==r.id&&id!==t.operatorId&&r.knownPeople.includes(id)&&adult(w,recipient)&&!recipient.inside&&same(recipient.at,at)&&
  !!recipient.knownDocks?.includes(t.sourceId)&&!!recipient.knownDocks?.includes(t.destinationId)&&!w.ferries?.trips.some(t=>t.aboard.includes(id));
}

export function ferryCargoReason(w:World,r:Resident,a:FerryAction):string|null {
 if(!w.ferries||!adult(w,r))return '货运交接须由能自主决定的在谷成年人办理';
 const t=w.ferries.trips.find(t=>t.id===a.tripId),c=t?.cargo?.find(c=>c.id===a.cargoId),b=t&&vessel(w,t),on=w.ferries.trips.find(t=>t.aboard.includes(r.id));
 if(a.operation==='collectMarketCargo'){
  const p=marketPacket(w,a.shipmentId);
  return !on&&!a.tripId&&!a.cargoId&&p?.purchase.actorId===r.id&&!r.inside&&!shipmentFerry(w,p.id)&&(p.status==='carried'||p.status==='atDock'&&local(r,p.at))?null:'本人只可在岸上拆开自有随身包，或到实际留货处取回未装船的原包';
 }
 if(!t||!b||on&&on.id!==t.id)return '没有本人可在场办理的实际船程';
 const source=berth(w,w.infrastructure?.assets.find(d=>d.id===t.sourceId),b.dockId===t.sourceId?b.at:undefined),destination=pier(w,t.destinationId);
 if(a.operation==='proposeCargo'){
  const p=marketPacket(w,a.shipmentId);
  if(p){
   const {item,quantity,actorId}=p.purchase,units=cargoUnits(quantity);
   return !on&&r.id===actorId&&r.id!==t.operatorId&&t.phase==='posted'&&w.minute<t.expiresAt&&p.status!=='collected'&&
    source&&destination&&local(r,source.land)&&b.tripId===t.id&&b.dockId===t.sourceId&&r.knownDocks?.includes(t.destinationId)&&
    (p.status==='carried'||p.status==='atDock'&&same(p.at,source.land))&&!shipmentFerry(w,p.id)&&completeMarketPacket(w,p)&&t.loadProfile&&
    ferryFits(t,units,shipmentLoad(item,quantity))&&r.coins>=units*t.fare&&(a.bondPerUnit??0)===0&&namedRecipient(w,r,t,a.recipientId,source.land)?
    null:'须买方将足量原批亲自送到实际起运港，核对独立张贴船程的载重、舱容、运费和已知目的港；具名代领人须在原港当面';
  }
  if(a.recipientId!==undefined||!w.foreignTrade)return '该项必须使用原外贸或公共货物的交付权限';
  const s=ship(w,a.shipmentId),units=s?cargoUnits(s.quantity):0;
  const rate=a.bondPerUnit??0;
  if(!Number.isSafeInteger(rate)||rate<0||rate>5||rate>0&&!t.loadProfile)return '这份船程必须支持货损保证，每份可另约0至5钱';
  if(s&&t.loadProfile&&!ferryFits(t,units,shipmentLoad(s.item,s.quantity)))return '该船的剩余客货格位、核定载重或舱容不足';
  if(s?.publicReserveId){
   const limit=publicFreightError(w,r,t,s,units*t.fare,true);if(limit)return limit;
   if(rate)return '本公粮议案仅授权水运费，不能另订货损赔偿';
  }
  if(on||t.phase!=='posted'||w.minute>=t.expiresAt||!source||!destination||!local(r,source.land)||!r.knownDocks?.includes(t.destinationId)||!s||s.residentId!==r.id||s.readyAt>w.minute||!eligible(s)||shipmentFerry(w,s.id)||units>t.capacity||!s.publicReserveId&&r.coins<t.fare*units)return '须本人在起运码头为已确认的完整货物提议已知水运段，并预留运费；原买卖目的地不变';
  return null;
 }
 if(!c||!activeCargo(c))return '没有这项尚待处理的货运交接';
 const p=localFreight(w,c),s=ship(w,c.shipmentId);
 if(c.marketPurchaseId?!p:!s)return '原货物记录缺失，不能代造实物或结算';
 if(c.publicReserveId&&['acceptCargo','loadCargo'].includes(a.operation)){
  const handler=person(w,c.ownerId);if(!s||!handler||publicFreightError(w,handler,t,s,c.fee,false))return '原公共水运授权已失效，不能新接单或装船';
 }
 const ready=p?dockPacketReady(w,p,c):eligible(s!);
 if(a.operation==='acceptCargo'||a.operation==='rejectCargo')return !on&&r.id===t.operatorId&&t.phase==='posted'&&w.minute<t.expiresAt&&c.status==='offered'&&!!source&&local(r,source.land)&&(a.operation==='rejectCargo'||person(w,c.ownerId)?.status==='alive'&&ready&&ferryFits(t,c.units,c.load)&&(!c.bond||r.coins>=c.bond.perUnit*c.quantity))?null:'须船主在原码头独立答复，接单时核对完整货物和客货共用余量';
 if(a.operation==='cancelCargo')return c.ownerId===r.id&&!on&&['offered','accepted'].includes(c.status)&&!!source&&local(r,source.land)?null:'货主只可在原码头撤回尚未实际装船的安排';
 if(a.operation==='loadCargo')return r.id===t.operatorId&&!on&&t.phase==='posted'&&w.minute<t.expiresAt&&c.status==='accepted'&&person(w,c.ownerId)?.status==='alive'&&ready&&!!source&&local(r,source.land)&&b.dockId===t.sourceId&&same(source.land,c.sourceAt)&&ferryFits(t)&&(p||s?.status==='inTransit'&&!!s.route?.at&&same(s.route.at,c.sourceAt))?null:'须船主实际接收已陆运到原码头的完整货物，且船仍在原处、容量未超限';
 const site=b.dockId?berth(w,w.infrastructure?.assets.find(d=>d.id===b.dockId),b.at):null;
 if(a.operation==='unloadCargo')return c.status==='aboard'&&(!p||p.status==='aboard'&&same(p.at,b.at))&&['posted','docked'].includes(t.phase)&&!!site&&(!!on?(!p||same(r.at,b.at)):local(r,site.land))&&(r.id===t.operatorId||r.id===t.pilotId||r.id===c.ownerId)&&[t.sourceId,cargoLanding(t,c).id].includes(b.dockId!)?null:'只可由货主、原承运人或接替操船者在原约定的实际码头卸货';
 if(a.operation==='releaseCargo'){
  if(p)return !on&&c.status==='unloaded'&&p.status==='unloaded'&&local(r,p.at)&&
   (r.id===c.ownerId||c.agreedLanding&&same(p.at,c.destinationAt)&&r.id===c.recipientId&&person(w,c.ownerId)?.status==='alive')?
   null:'须原买方或该到岸点的原具名代领人在实际卸货位置亲自领取';
  return !on&&c.status==='unloaded'&&!!s?.route?.at&&local(r,s.route.at)&&(r.id===c.ownerId||r.id===t.operatorId||r.id===t.pilotId)?null:'须原货主或受托承运人在真实卸货处向原陆路承运人交接';
 }
 return '未知货运交接';
}
export function ferryCargoTarget(w:World,r:Resident,a:FerryAction){
 if(a.operation==='collectMarketCargo'){
  const p=marketPacket(w,a.shipmentId);return {target:p?.status==='atDock'?p.at:r.at,duration:5};
 }
 const t=w.ferries?.trips.find(t=>t.id===a.tripId),c=t?.cargo?.find(c=>c.id===a.cargoId),s=c&&ship(w,c.shipmentId),p=c&&localFreight(w,c),b=t&&vessel(w,t),on=t?.aboard.includes(r.id);
 return {target:on?{...r.at}:a.operation==='releaseCargo'?p?.at??s?.route?.at??r.at:a.operation==='unloadCargo'&&b?.dockId?berth(w,w.infrastructure?.assets.find(d=>d.id===b.dockId),b.at)?.land??r.at:t?(c?.sourceAt??berth(w,w.infrastructure?.assets.find(d=>d.id===t.sourceId),b?.dockId===t.sourceId?b.at:undefined)?.land??r.at):r.at,duration:['loadCargo','unloadCargo','releaseCargo'].includes(a.operation)?10:5};
}
export function completeFerryCargo(w:World,r:Resident,a:FerryAction):string|null {
 const error=ferryCargoReason(w,r,a);if(error)return error;
 const target=ferryCargoTarget(w,r,a).target;if(r.inside||!same(r.at,target))return '必须亲自抵达实际货运交接位置';
 if(a.operation==='collectMarketCargo'){takeMarketPacket(w,r,marketPacket(w,a.shipmentId)!);r.revision++;return null;}
 const t=w.ferries!.trips.find(t=>t.id===a.tripId)!,b=vessel(w,t)!,c=t.cargo?.find(c=>c.id===a.cargoId);
 if(a.operation==='proposeCargo'){
  const p=marketPacket(w,a.shipmentId);
  if(p){
   const {item,quantity}=p.purchase,units=cargoUnits(quantity),id='freight:'+w.ferries!.nextSerial++,fee=units*t.fare,escrow='escrow:'+id;
   const sourceAt={...target};
   const next:FerryCargo={id,marketPurchaseId:p.purchase.id,recipientId:a.recipientId,load:shipmentLoad(item,quantity),shipmentId:p.id,
    ownerId:r.id,sourceAt,destinationAt:{...pier(w,t.destinationId)!.land},quantity,units,fee,account:escrow,
    status:'offered',createdAt:w.minute,acceptedAt:null,loadedAt:null,unloadedAt:null,releasedAt:null,paid:0,refunded:0,reason:null};
   pay(w,account(w,r.id),escrow,fee,'货主独立预存有限水运段运费',id+':reserve');
   p.at={...sourceAt};p.status='atDock';(t.cargo??=[]).push(next);
   fact(w,r,next,`${r.name}将${p.shopName}已实付原批${quantity}份${itemLabels[item]}留在实际起运码头，预存${fee}钱另订水运。须船主独立答复，完整实卸才付运费。${a.recipientId?`抵达约定港后只可由本人或具名代领人${person(w,a.recipientId)?.name}亲取。`:'到岸后由买方亲取。'}`);
   r.revision++;return null;
  }
  const s=ship(w,a.shipmentId)!,units=cargoUnits(s.quantity),id='freight:'+w.ferries!.nextSerial++,fee=units*t.fare,escrow='escrow:'+id;
  pay(w,s.publicReserveId?procurementReserve(w,s.publicReserveId)!.supplyAccount:account(w,r.id),escrow,fee,s.publicReserveId?'票决公共专户预存本段运费':'货主独立预存有限水运段运费',id+':reserve');
  const perUnit=a.bondPerUnit??0;
  const next:FerryCargo={id,...(s.publicReserveId?{publicReserveId:s.publicReserveId}:{}),...(t.loadProfile?{load:shipmentLoad(s.item,s.quantity)}:{}),...(perUnit?{bond:{perUnit,account:escrow+':loss',...(s.side==='import'?{merchantId:s.merchantId}:{residentId:s.residentId}),deposited:0,paid:0,returned:0}}:{}),shipmentId:s.id,ownerId:r.id,sourceAt:{...berth(w,w.infrastructure?.assets.find(d=>d.id===t.sourceId),b.at)!.land},destinationAt:{...pier(w,t.destinationId)!.land},quantity:s.quantity,units,fee,account:escrow,status:'offered',createdAt:w.minute,acceptedAt:null,loadedAt:null,unloadedAt:null,releasedAt:null,paid:0,refunded:0,reason:null};
  (t.cargo??=[]).push(next);fact(w,r,next,`${r.name}为本人${s.quantity}份${itemLabels[s.item]}提议水运段，${s.publicReserveId?'由表决公共专户':'本人'}预存${fee}钱，占${units}格共用容量${next.load?`、${next.load.kg}公斤、${next.load.litres}升`:''}。${next.bond?`另约每份货损赔${perUnit}钱，承运人签收时实存。`:''}原船主须另行同意；到约定码头卸下完整货物才付运费，返航或货损退费，货物仍按原买卖合同归属；授权承运人在卸货后实际交回原陆路承运人。`);
 }else if(a.operation==='acceptCargo'){
  if(c!.bond){const bond=c!.bond!,amount=bond.perUnit*c!.quantity;pay(w,account(w,r.id),bond.account,amount,'船主本人签约后交存水运货损保证金',c!.id+':bond');bond.deposited=amount;}
  c!.status='accepted';c!.acceptedAt=w.minute;fact(w,r,c!,`${r.name}独立接受货运交接，占用${c!.units}格客货共用容量；${c!.marketPurchaseId?'本人尚须到原码头实际装船':'等待实物陆运到码头后亲自装船'}。`);}
 else if(a.operation==='rejectCargo'||a.operation==='cancelCargo'){cancel(w,t,c!,'装船前本人明确撤回或拒绝');fact(w,r,c!,c!.marketPurchaseId?'尚未装船的水运预订已结束，预付运费原路退回，已买下的原批实物留在原码头，买方可到原处取回。':'尚未装船的水运预订已结束，预付运费原路退回，货物留在实际位置并按原陆路合同继续。');}
 else {
  const packet=localFreight(w,c!);
  if(packet){
   if(a.operation==='loadCargo'){
    c!.status='aboard';c!.loadedAt=w.minute;c!.loadedBy=r.id;packet.status='aboard';packet.at={...b.at};
    fact(w,r,c!,`${r.name}把${packet.shopName}已成交的原包从实有码头装船，共${packet.goods}份${itemLabels[packet.purchase.item]}，运费仍预存。`);
   }
   if(a.operation==='unloadCargo'){
    const site=berth(w,w.infrastructure?.assets.find(d=>d.id===b.dockId),b.at)!;
    const agreed=cargoLanding(t,c!);
    c!.agreedLanding=b.dockId===agreed.id&&!t.returned&&same(site.land,agreed.at);
    c!.status='unloaded';c!.unloadedAt=w.minute;packet.status='unloaded';packet.at={...site.land};
    const delivered=c!.agreedLanding&&completeMarketPacket(w,packet);
    if(delivered){
     const n=accountBalance(w,c!.account);
     pay(w,c!.account,account(w,t.operatorId),n,'完整货物实际卸至约定码头后结算运费',c!.id+':delivery');
     c!.paid+=n;w.ferries!.totals.fares+=n;
    }else refund(w,c!);
    c!.reason=delivered?'本地成交原批已完整卸至约定码头':'未完整履行原水运约定，运费退回原买方';
    fact(w,r,c!,`${r.name}实际卸下原包余下的${packet.goods}份${itemLabels[packet.purchase.item]}，${c!.reason}。货物留在实际卸货位置，原店货款不变。`);
   }
   if(a.operation==='releaseCargo'){
    takeMarketPacket(w,r,packet);c!.status='released';c!.releasedAt=w.minute;
   }
   r.revision++;return null;
  }
  const s=ship(w,c!.shipmentId)!;
  if(a.operation==='loadCargo'){c!.status='aboard';c!.loadedAt=w.minute;if(w.frontierSeasons?.worldId===w.id)c!.loadedBy=r.id;s.route!.at={...b.at};s.route!.updatedAt=w.minute;s.route!.progress=0;s.arrivesAt=null;fact(w,r,c!,`${r.name}亲自将${s.goods}份${itemLabels[s.item]}从实际码头装船，保管责任交给船上承运人；原货款仍在买卖托管账户。`);}
  if(a.operation==='unloadCargo'){
   const site=berth(w,w.infrastructure?.assets.find(d=>d.id===b.dockId),b.at)!;c!.status='unloaded';c!.unloadedAt=w.minute;s.route!.at={...site.land};s.route!.updatedAt=w.minute;s.route!.progress=0;
   const agreed=cargoLanding(t,c!);const delivered=b.dockId===agreed.id&&!t.returned&&same(site.land,agreed.at)&&s.goods===c!.quantity&&s.status==='inTransit'&&(!c!.publicReserveId||!!person(w,c!.ownerId)&&!publicFreightError(w,person(w,c!.ownerId)!,t,s,c!.fee,false));
   if(delivered){const n=accountBalance(w,c!.account);pay(w,c!.account,account(w,t.operatorId),n,'完整货物实际卸至约定码头后结算运费',c!.id+':delivery');c!.paid+=n;w.ferries!.totals.fares+=n;if(c!.publicReserveId)publicFreightPaid(procurementReserve(w,c!.publicReserveId)!,n);}else refund(w,c!);
   settleBond(w,t,c!,c!.quantity-s.goods);
   c!.reason=delivered?'完整货物已卸至约定码头':'返抵原码头、撤单或货损，未挣得运费退回';fact(w,r,c!,`${r.name}亲自在码头卸下剩余${s.goods}份${itemLabels[s.item]}；${c!.reason}。${c!.bond?`货损实赔${c!.bond.paid}钱，保证金退还${c!.bond.returned}钱。`:''}原买卖尚未据此交付，须再实际交给陆路承运人。`);
  }
  if(a.operation==='releaseCargo'){c!.status='released';c!.releasedAt=w.minute;s.route!.updatedAt=w.minute;s.route!.progress=0;fact(w,r,c!,`${r.name}在真实卸货位置把这批剩余实物交回原已授权的陆路承运人，继续原买卖交付或退运路线；没有改变货价、税率和最终交接地点。`);}
 }
 r.revision++;return null;
}
export function ferryCargoOpportunities(w:World,r:Resident):FormalOpportunity[]{
 const choices:FormalOpportunity[]=[];const add=(label:string,a:FerryAction)=>{
  if(ferryCargoReason(w,r,a))return;
  const trip=w.ferries?.trips.find(t=>t.id===a.tripId);
  const id=a.shipmentId??trip?.cargo?.find(c=>c.id===a.cargoId)?.shipmentId;
  if(marketPacket(w,id)){
   choices.push({id:`ferry.market.${a.operation}.${a.tripId??'shore'}.${a.cargoId??id}${a.recipientId?'.recipient.'+a.recipientId:''}`,label,action:a});return;
  }
  const shipment=ship(w,id);
  choices.push({id:`ferry.${shipment?.split?'split.':''}${a.operation}.${a.tripId}.${a.cargoId??a.shipmentId}${a.bondPerUnit?'.bond':''}`,label,action:a});
 };
 const canVisit=(w.ferries?.trips??[]).every(t=>!t.aboard.includes(r.id));
 const own=(w.economy?.marketCargo??[]).filter(p=>p.purchase.actorId===r.id&&(p.status==='carried'||p.status==='atDock'));
 const visit=(id:string,at:{x:number;y:number},label:string)=>{
  if(canVisit&&(r.inside||distance(r.at,at)>8)&&!choices.some(c=>c.id===id))choices.push({id,label,action:{type:'move',to:{...at}}});
 };
 for(const p of own){
  if(p.status==='atDock')visit('ferry.market.visitSource.'+p.id,p.at,'亲自回原起运港查看自己留在实处的购货原包');
  add(`把自己从${p.shopName}实买的原包拆入随身库存（${p.goods}份${itemLabels[p.purchase.item]}，保留实际余批）`,{type:'ferry',operation:'collectMarketCargo',shipmentId:p.id});
 }
 if(own.some(p=>p.status==='carried')){
  for(const id of (r.knownDocks??[]).slice(0,4)){
   const site=pier(w,id);if(site)visit('ferry.market.visitDock.'+id,site.land,'带购货原包去已知码头，亲眼查看可另订的水运');
  }
 }
 for(const t of w.ferries?.trips??[]){
  if(t.phase==='posted')for(const s of w.foreignTrade?.shipments.filter(s=>s.residentId===r.id)??[])add(`为${s.publicReserveId?'本人受托的公粮':'本人货物'}${s.quantity}份${itemLabels[s.item]}提议此船水运段，占${cargoUnits(s.quantity)}格（每格最多10份），预存${cargoUnits(s.quantity)*t.fare}钱；船主另行同意，完整卸货才付费，返航或货损退费，保留原买卖条款并委托承运人再交陆运`,{type:'ferry',operation:'proposeCargo',tripId:t.id,shipmentId:s.id});
  if(t.phase==='posted'&&t.loadProfile)for(const s of w.foreignTrade?.shipments.filter(s=>s.residentId===r.id)??[]){
   const load=shipmentLoad(s.item,s.quantity);
   add(`为本人${s.quantity}份${itemLabels[s.item]}约定货损保证。货物${load.kg}公斤、${load.litres}升，运费${cargoUnits(s.quantity)*t.fare}钱；装船后每失一份向原卖方赔款（bondPerUnit 0–5钱），船主须另行交存。`,{type:'ferry',operation:'proposeCargo',tripId:t.id,shipmentId:s.id,bondPerUnit:1});
  }
  if(t.phase==='posted')for(const p of own){
   const {quantity,item}=p.purchase,units=cargoUnits(quantity);
   const a:FerryAction={type:'ferry',operation:'proposeCargo',tripId:t.id,shipmentId:p.id};
   const label=`为从${p.shopName}已买下的${quantity}份${itemLabels[item]}另订至${w.infrastructure?.assets.find(d=>d.id===t.destinationId)?.name??'已知目的港'}的船，占${units}格，预存${units*t.fare}钱，完整实卸才结算`;
   add(label+'；买方亲取。',a);
   const site=pier(w,t.sourceId);
   if(site&&local(r,site.land))for(const other of w.residents.filter(p=>namedRecipient(w,r,t,p.id,site.land)).slice(0,3))add(label+`；也可由在场的${other.name}亲到约定港自主领取。`,{...a,recipientId:other.id});
  }
  for(const c of t.cargo??[]){
   const packet=localFreight(w,c);
   if(packet){
    const description=`（${packet.shopName}成交原包，${c.quantity}份${itemLabels[packet.purchase.item]}，${c.units}格，预付${c.fee}钱）`;
    for(const [operation,label]of [['acceptCargo','独立接受该买方原包并保留实际载重'],['rejectCargo','拒绝装运并退回原运费'],['cancelCargo','撤回尚未装船的水运，原包可在该港取回'],['loadCargo','在起运港将原包实际装船'],['unloadCargo','在实际码头卸下原包并核对独立运费'],['releaseCargo','亲自在已卸货位置领取原包']] as const)
     add(label+description,{type:'ferry',operation,tripId:t.id,cargoId:c.id});
    if(activeCargo(c)&&(r.id===c.ownerId||r.id===c.recipientId)){
     visit('ferry.market.visitDestination.'+c.id,c.destinationAt,'去原约定的目的港当面查看这笔具名水运');
     if(r.id===c.ownerId)visit('ferry.market.visitReturn.'+c.id,c.sourceAt,'回原起运港当面查看这笔购货水运');
     const diversion=t.diversions?.find(d=>d.status==='applied'&&d.signers.includes(r.id)&&d.cargoIds.includes(c.id));
     if(diversion)visit('ferry.market.visitAlternate.'+c.id,diversion.landing,'去自己签过的改泊处查看该实物');
    }
    continue;
   }
   for(const [operation,label]of [['acceptCargo','独立接受此项货运，按原报价保留客货共用容量'],['rejectCargo','拒绝此项尚未装船的货运并退回预存运费'],['cancelCargo','本人撤回尚未装船的水运段，货物仍按原陆路合同继续'],['loadCargo','亲自把已到码头的货物装入实际停泊船只并承担保管'],['unloadCargo','亲自在原约定的实际码头卸货，核对实物后结算或退回运费'],['releaseCargo','在实际卸货处把货物交回原陆路承运人，继续原买卖交付或退运']] as const)add(`${label}：${person(w,c.ownerId)?.name??'原货主'}的${c.quantity}份${itemLabels[ship(w,c.shipmentId)?.item??'stone']}，${c.units}格、${c.fee}钱${c.load?`、${c.load.kg}公斤、${c.load.litres}升`:''}${c.bond?`、须保证每份${c.bond.perUnit}钱`:''}；原码头往返，完整卸货付费，货损或返航退费`,{type:'ferry',operation,tripId:t.id,cargoId:c.id});
  }
 }
 return choices;
}
