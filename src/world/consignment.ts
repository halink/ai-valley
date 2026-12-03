import type {Business,EconomyAction,MarketListing} from '../shared/economy.js';
import type {Consignment,ConsignmentSale} from '../shared/consignment.js';
import type {FoodLot} from '../shared/food.js';
import type {FormalOpportunity,Item,Resident,Vec,World} from '../shared/types.js';
import {goods,itemKeys,itemLabels} from '../shared/items.js';
import {activeBusinessRelocation} from '../shared/business-relocation.js';
import {currentPremisesLease,premisesBusinessRight,premisesWorkReason} from '../shared/premises.js';
import {foodTransaction} from './food.js';
import {routeFood} from './food-routes.js';
import {estateLocation,estateStock} from './estate-custody.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance,same} from './navigation.js';
import {ageYears,DAY} from './time.js';

const contracts=(w:World)=>w.economy?.consignments??[];
const shop=(w:World,id:string)=>w.economy?.businesses.find(b=>b.id===id);
const holder=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const capable=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18;
const validNumber=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const near=(r:Resident,site:Vec)=>!r.inside&&distance(r.at,site)<=8;
const find=(w:World,id?:string)=>contracts(w).find(c=>c.id===id);
const active=(c:Consignment)=>['offered','accepted','listed'].includes(c.status);
const listing=(w:World,c:Consignment)=>w.economy?.listings.find(l=>l.id===c.listingId&&l.consignmentId===c.id);
const description=(c:Consignment)=>itemLabels[c.item]+' '+c.promised+'份，每份'+c.unitPrice+'钱（货主得'+(c.unitPrice-c.unitCommission)+'，店铺佣金'+c.unitCommission+'）';
function fact(w:World,c:Consignment,text:string,r?:Resident){
 const args={kind:'trade' as const,actors:r?[r.id]:[],place:{...c.site},text:'寄售 '+c.id+'：'+text+'。'};
 const event=r?emitEvent(w,args):emitLedgerEvent(w,args);c.eventIds.push(event.id);
 if(r){const known=c.knowledge??={};for(const id of [r.id,...event.witnesses])if(id===c.depositor||id===c.merchant)known[id]={status:c.status,sales:c.sales.length};}
}
function usable(w:World,b:Business|undefined,buildingId:string,merchant:string):string|null{
 const place=w.buildings.find(s=>s.id===buildingId);
 if(!b||b.closedAt!==null||b.buildingId!==buildingId||b.ownerId!==merchant||!place||place.condition<=0||!premisesBusinessRight(w,merchant,place)||b.sharedPremisesId&&currentPremisesLease(w,place.id)?.id!==b.sharedPremisesId)return '原店或原经营权已变化';
 const proprietor=holder(w,merchant);if(proprietor?.status!=='alive'||proprietor.residency==='outside')return '原经营者已离世或离镇';
 if(activeBusinessRelocation(w,b.id))return '原店已经提出迁址，寄售实物须留在旧址';
 return null;
}
function tradeValidity(w:World,c:Consignment){
 return holder(w,c.depositor)?.status!=='alive'||holder(w,c.depositor)?.residency==='outside'?'原货主已离世或离镇':usable(w,shop(w,c.businessId),c.buildingId,c.merchant);
}
export function saleConsignment(w:World,l:MarketListing){return l.consignmentId?find(w,l.consignmentId):undefined;}
export function consignmentSaleError(w:World,l:MarketListing,r:Resident):string|null{
 if(!l.consignmentId)return null;
 const c=saleConsignment(w,l);
 if(!c||c.status!=='listed'||c.listingId!==l.id||c.item!==l.item||c.unitPrice!==l.price||c.businessId!==l.businessId||c.expiresAt===null||c.expiresAt<=w.minute)return '原寄售条款或期限已失效';
 if(r.id===c.depositor||r.id===c.merchant)return '货主和店主不能自买制造寄售成交';
 return tradeValidity(w,c);
}
/** Dated evidence mirrors the actual lots the normal stock transfer consumes in FEFO order. */
export function consignmentLots(w:World,container:string,item:Item,q:number):FoodLot[]{
 const out:FoodLot[]=[];let left=q;
 for(const l of [...(w.food?.lots[container]?.[item]??[])].filter(l=>l.expiresAt>w.minute).sort((a,b)=>a.expiresAt-b.expiresAt||a.producedAt-b.producedAt)){
  const n=Math.min(left,l.quantity);if(n>0)out.push({...l,quantity:n});left-=n;if(left<=0)break;
 }return out;
}
function enough(w:World,r:Resident,item:Item,n:number){return (r.inventory[item]??0)>=n&&(!w.food||!goods[item].life||consignmentLots(w,'person:'+r.id,item,n).reduce((s,l)=>s+l.quantity,0)>=n);}
export function holdConsignment(w:World,c:Consignment,reason:string){
 if(!active(c))return;const l=listing(w,c);
 if(l&&l.status==='open')l.status=c.expiresAt!==null&&c.expiresAt<=w.minute?'expired':'cancelled';
 c.status=(l?.quantity??0)>0?'held':'ended';c.endedAt=w.minute;c.reason=reason;fact(w,c,reason+'；现有余货留原址，由原货主领取');
}
export function consignmentPaid(w:World,c:Consignment,paid:ConsignmentSale,left:number){
 c.sales.push(paid);if(left===0){c.status='sold';c.endedAt=w.minute;c.reason='最后一份已实际交给买方';}
 fact(w,c,'实交'+paid.quantity+'份给'+(holder(w,paid.buyerId)?.name??paid.buyerId)+'，货主实收'+paid.ownerProceeds+'钱，店铺佣金'+paid.commission+'钱，镇库附加款'+paid.levy+'钱；同一收据 '+paid.reference,holder(w,paid.buyerId));
}
export function advanceConsignments(w:World){
 for(const c of contracts(w)){
  if(active(c)){
   const ended=tradeValidity(w,c)??(c.depositedAt===null&&c.signBy<=w.minute?'原签署交货期限已过':c.expiresAt!==null&&c.expiresAt<=w.minute?'原七日寄售期已到':null);
   if(ended)holdConsignment(w,c,ended);
   else if(c.status==='listed'&&!listing(w,c)?.quantity)holdConsignment(w,c,'现场实物已耗尽或腐坏');
  }
  if(c.status!=='held')continue;
  const l=listing(w,c);if(!l||l.quantity<=0){c.status='ended';c.reason='原址已无可领取余货';fact(w,c,c.reason);continue;}
  if(holder(w,c.depositor)?.status!=='dead')continue;
  const estate=w.estates.find(e=>e.personId===c.depositor);if(!estate)continue;
  const source=(w.production?.inheritances[c.depositor]?'business-supplement:':'business:')+'consign:'+c.id;
  foodTransaction(w,()=>{
   const bag=estateStock(w,c.depositor,source,estateLocation(c.site,null,null,'原商铺门前寄售余货'))!,n=l.quantity;
   routeFood(w,'listing:'+l.id,'estate-stock:'+c.depositor+':'+source,{[c.item]:n});bag[c.item]=(bag[c.item]??0)+n;l.quantity=0;
   c.estateQuantity=n;c.estateSource=source;c.status='ended';c.reason='原货主离世，余货在原店门前进入其遗产';estate.status='protected';fact(w,c,c.reason+'，共'+n+'份');
  });
 }
}
export function consignmentTarget(w:World,r:Resident,a:EconomyAction):{target:Vec;duration:number;error?:string}{
 const fail=(error:string)=>({target:r.at,duration:0,error});
 if(!w.frontierSeasons||!w.economy||!capable(w,r))return fail('须由能自主交易的九人镇成年居民亲自办理寄售');
 if(a.operation==='offerConsign'){
  const b=shop(w,a.businessId!),place=w.buildings.find(s=>s.id===a.buildingId);
  if(!b||!place||!near(r,place.door)||!r.knownBuildings.includes(place.id)||r.id===b.ownerId)return fail('货主须先亲临有他人营业的已知原店');
  const error=usable(w,b,place.id,b.ownerId);if(error)return fail(error);
  if(!a.item||!Object.hasOwn(goods,a.item)||!validNumber(a.quantity,1,100)||!validNumber(a.price,1,1000)||!validNumber(a.unitCommission,0,a.price-1)||!enough(w,r,a.item,a.quantity))return fail('须本人实有足量原货，价格1–1000钱、每份固定佣金0至售价减一');
  if(contracts(w).some(c=>c.businessId===b.id&&c.depositor===r.id&&active(c)))return fail('本人与此店已有进行中的寄售，须先办结');
  return {target:{...place.door},duration:5};
 }
 const c=find(w,a.consignmentId);if(!c||![c.depositor,c.merchant].includes(r.id)||a.buildingId!==c.buildingId)return fail('没有本人在此原址的寄售条款');
 if(a.operation==='inspectConsign')return near(r,c.site)?{target:{...c.site},duration:3}:fail('须亲临原店址核对寄售账和余货');
 if(a.operation==='collectConsign')return r.id===c.depositor&&c.status==='held'&&(listing(w,c)?.quantity??0)>0?{target:{...c.site},duration:5}:fail('须原货主本人回原址领回实存余货');
 if(a.operation==='withdrawConsign')return active(c)&&(r.id===c.depositor||c.status==='listed')?{target:{...c.site},duration:3}:fail('只能由原货主撤案或由实际经营者撤卖');
 if(c.status==='offered'&&r.id===c.merchant&&a.operation==='declineConsign')return {target:{...c.site},duration:3};
 const error=tradeValidity(w,c);if(error||c.signBy<=w.minute)return fail(error??'约定的签署交货期限已过');
 if(a.operation==='acceptConsign')return c.status==='offered'&&r.id===c.merchant&&near(r,c.site)?{target:{...c.site},duration:5}:fail('指定原店主须亲自查阅后独立签署');
 if(a.operation==='deliverConsign'){
  if(c.status!=='accepted'||r.id!==c.depositor||!enough(w,r,c.item,c.promised))return fail('店主尚未签署或本人当前实有原货不足');
  const b=shop(w,c.businessId)!;
  if(b.sharedPremisesId&&premisesWorkReason(w,c.merchant,c.buildingId,'table',w.minute,w.minute+1))return fail('原店台面当前不在签约经营窗口');
  if(w.economy.listings.filter(l=>l.businessId===b.id&&l.status==='open').length>=12)return fail('原店已有十二项报价');
  return {target:{...c.site},duration:5};
 }
 return fail('原寄售阶段已结束');
}
export function completeConsignment(w:World,r:Resident,a:EconomyAction):string|null{
 const t=consignmentTarget(w,r,a);if(t.error)return t.error;if(r.inside||!same(r.at,t.target))return '须本人实际在寄售原店门前交办';
 const e=w.economy!;
 if(a.operation==='offerConsign'){
  const b=shop(w,a.businessId!)!;
  const c:Consignment={id:'consign-'+e.nextSerial++,businessId:b.id,buildingId:b.buildingId,site:{...t.target},depositor:r.id,merchant:b.ownerId,item:a.item!,promised:a.quantity!,unitPrice:a.price!,unitCommission:a.unitCommission!,offeredAt:w.minute,signBy:w.minute+DAY,acceptedAt:null,depositedAt:null,expiresAt:null,listingId:null,deposited:0,lots:[],sales:[],collected:0,estateQuantity:0,endedAt:null,reason:null,status:'offered',eventIds:[]};
  (e.consignments??=[]).push(c);fact(w,c,r.name+'提出寄售 '+description(c)+'，一日内签署交货；实物仍由本人保管',r);return null;
 }
 const c=find(w,a.consignmentId)!;
 if(a.operation==='inspectConsign'){fact(w,c,r.name+'在原址核对寄售，现存'+(listing(w,c)?.quantity??0)+'份，已记'+c.sales.length+'笔实收，'+(c.reason??'按原条款办理'),r);}
 else if(a.operation==='acceptConsign'){c.acceptedAt=w.minute;c.status='accepted';fact(w,c,r.name+'当面签署原约 '+description(c)+'，待货主实交',r);}
 else if(a.operation==='declineConsign'){c.status='ended';c.reason='原店主亲自拒绝';c.endedAt=w.minute;fact(w,c,c.reason,r);}
 else if(a.operation==='withdrawConsign'){holdConsignment(w,c,r.name+'在原址撤下本次寄售');}
 else if(a.operation==='deliverConsign'){
  c.deposited=c.promised;c.depositedAt=w.minute;c.expiresAt=w.minute+7*DAY;c.listingId='listing-'+e.nextSerial++;c.lots=consignmentLots(w,'person:'+r.id,c.item,c.promised);
  r.inventory[c.item]=(r.inventory[c.item]??0)-c.promised;routeFood(w,'person:'+r.id,'listing:'+c.listingId,{[c.item]:c.promised});
  e.listings.push({id:c.listingId,consignmentId:c.id,businessId:c.businessId,item:c.item,quantity:c.promised,originalQuantity:c.promised,side:'sale',price:c.unitPrice,postedAt:w.minute,expiresAt:c.expiresAt,status:'open'});c.status='listed';fact(w,c,r.name+'实际交原货挂牌七日，'+description(c),r);
 }else if(a.operation==='collectConsign'){
  const l=listing(w,c)!,n=l.quantity;if(!Number.isSafeInteger((r.inventory[c.item]??0)+n))return '原货主收存数量已超出有效范围';routeFood(w,'listing:'+l.id,'person:'+r.id,{[c.item]:n});
  r.inventory[c.item]=(r.inventory[c.item]??0)+n;l.quantity=0;c.collected+=n;c.status='ended';c.reason=r.name+'在原址领回剩余'+n+'份';fact(w,c,c.reason,r);
 }
 return null;
}
export function consignmentChoices(w:World,r:Resident):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 if(!w.frontierSeasons||!w.economy||!capable(w,r))return out;
 const add=(a:EconomyAction,text:string)=>{if(!consignmentTarget(w,r,a).error)out.push({id:'consign.'+a.operation+'.'+(a.consignmentId??a.businessId)+'.'+(a.item??''),label:text,action:a});};
 for(const b of w.economy.businesses){const place=w.buildings.find(s=>s.id===b.buildingId);if(b.closedAt!==null||b.ownerId===r.id||!place||!near(r,place.door)||!r.knownBuildings.includes(place.id))continue;
  const items=itemKeys.filter(i=>(r.inventory[i]??0)>=1);
  for(let k=0;k<Math.min(3,items.length);k++){const item=items[(Math.floor(w.minute/15)+k)%items.length];add({type:'economy',operation:'offerConsign',businessId:b.id,buildingId:b.buildingId,item,quantity:1,price:4,unitCommission:1},'向'+b.name+'提出寄售本人'+itemLabels[item]+'：可填 quantity、price、unitCommission，店主须亲签，货主另行实交原货');}
 }
 for(const c of contracts(w).filter(c=>[c.depositor,c.merchant].includes(r.id))){
  if(!near(r,c.site)){
   const last=c.knowledge?.[r.id]?.status;
   if(last&&['offered','accepted','listed','held'].includes(last)||!last&&r.id===c.depositor)out.push({id:'consign.visit.'+c.id,label:'回到记住的原址核对本人寄售、存货与约定',action:{type:'move',to:{...c.site}}});continue;
  }
  const last=c.knowledge?.[r.id];
  if(!last||last.status!==c.status||last.sales!==c.sales.length)add({type:'economy',operation:'inspectConsign',consignmentId:c.id,buildingId:c.buildingId},'亲自查阅原寄售账、各笔实收和仍可领取的余货');
  for(const [operation,word] of [['acceptConsign','店主接受'],['declineConsign','店主拒绝'],['deliverConsign','货主亲自交原货'],['withdrawConsign','在原址撤约或撤卖'],['collectConsign','货主到原址领取全部现存余货']] as const)add({type:'economy',operation,consignmentId:c.id,buildingId:c.buildingId},word+'：'+description(c)+'，余货属原货主');
 }
 return out;
}
