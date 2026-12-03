import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import type {LandRightsAction} from '../shared/land-rights.js';
import {currentParcel,currentParcels,parcelDoor,pendingPartition,type RegisteredParcel} from '../shared/land-partitions.js';
import {parcelLeases,type ParcelLease} from '../shared/parcel-leases.js';
import {moveCoins} from './economy.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {walkable,same} from './navigation.js';
import {atParcel,privateParcelError} from './land-transfers.js';
import {noteFrontierLandChange} from './frontier-seasons.js';
import {cropObservation,visibleOwnPlots} from './crop-observation.js';
import {ageYears,calendar,DAY} from './time.js';
import {retainedOutdoorSites} from '../shared/land-use.js';
import {activePastureLease,pastureLeaseProposal,pastureLeaseSiteError,pastureLeaseStillOccupied,sameLeaseBoundary} from './pasture-lease-right.js';

const resident=(w:World,id:string|undefined)=>w.residents.find(r=>r.id===id);
const adult=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.residency==='resident'&&r.status==='alive'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18;
const fieldAt=(p:RegisteredParcel)=>({x:Math.max(p.x,Math.min(parcelDoor(p).x,p.x+p.width-1)),y:Math.max(p.y,Math.min(parcelDoor(p).y,p.y+p.height-1))});
const terms=(l:ParcelLease)=>'地块 #'+(l.parcel.parcelIndex+1)+(l.pasture?'，4×3格牧位 ':'，耕作格 ')+'('+l.fieldAt.x+','+l.fieldAt.y+')，'+l.days+' 日一次总租 '+l.rent+' 钱';
const statusName={offered:'待对方答复',active:'租期内',retained:'届期原茬保留',ended:'已交还',expired:'报价已到期',withdrawn:'产权人撤回',declined:'承租人谢绝',invalid:'原条件已变化'};
function fact(w:World,l:ParcelLease,text:string,actor?:Resident){
 const args={kind:'trade' as const,actors:actor?[actor.id]:[],place:{...(actor?.at??l.fieldAt)},text};
 const e=actor?emitEvent(w,args):emitLedgerEvent(w,args);
 if(actor){const known=l.knownStatus??={};for(const id of [...e.witnesses,actor.id])if(id===l.tenantId||id===l.ownerId||id===currentParcel(w,l.parcel.parcelIndex)?.ownerId)known[id]=l.status;}
 l.facts.push({id:e.id,at:w.minute,text:e.text});
}
function otherRegistration(w:World,index:number,except?:string){
 return !!pendingPartition(w,index)||!!w.landRights?.transfers?.sales.some(s=>s.parcelIndex===index&&s.status==='offered'&&s.expiresAt>w.minute)||
  parcelLeases(w).some(l=>l.id!==except&&l.parcel.parcelIndex===index&&(l.status==='offered'&&l.replyUntil>w.minute||['active','retained'].includes(l.status)))||
  !!w.landRights?.applications.some(a=>a.privateParcelIndex===index&&['surveyed','notice','voting','approved','registered','review'].includes(a.status));
}
function fieldError(w:World,l:ParcelLease,r:Resident){
 if(l.pasture||r.id!==l.tenantId||l.status!=='active'||!l.endsAt||w.minute>=l.endsAt||l.fieldId)return '本人只有在原田租期内可实际开这一个约定格';
 if((r.inventory.wood??0)<1||w.plots.filter(p=>p.ownerId===r.id).length>=6)return '须有本人一份木材及可经营的耕地名额';
 const at=l.fieldAt;if(!atParcel(w,r,l.access)&&!atParcel(w,r,at))return '须先到原租契的约定地点查看后才能开田';
 if(!walkable(w,at)||w.map.tiles[at.y*w.map.width+at.x]!=='grass'||w.plots.some(p=>same(p.at,at))||retainedOutdoorSites(w).some(v=>same(at,v))||
  w.resources.some(v=>same(v.at,at))||w.graves.some(v=>same(v.at,at))||w.residents.some(s=>s.id!==r.id&&s.status==='alive'&&s.residency!=='outside'&&!s.inside&&same(s.at,at)))return '原格已被实物、人员或其他权利用途占用';
 return null;
}
function leaseError(w:World,r:Resident,a:LandRightsAction){
 if(!w.frontierSeasons||!adult(w,r))return '须由能自主决定的成年常住居民办理';
 if(a.operation==='offerFieldLease'||a.operation==='offerPastureLease'){
  const p=currentParcel(w,a.parcelIndex!),t=resident(w,a.buyerId);
  if(!p||!a.parcel||p.ownerId!==r.id||!adult(w,t)||r.id===t.id||!atParcel(w,r,parcelDoor(p))||!atParcel(w,t,parcelDoor(p)))return '原独有产权人与具名承租人须同时实际到场';
  if(!Number.isSafeInteger(a.price)||a.price!<1||a.price!>100000||!Number.isSafeInteger(a.days)||a.days!<1||a.days!>28)return '须列明1至28日与1至100000钱的总租';
  if(otherRegistration(w,p.parcelIndex))return '原地已有待办约定或有效使用权';
  const error=privateParcelError(w,p.parcelIndex,a.parcel);
  if(error)return error;
  if(a.operation==='offerPastureLease')return pastureLeaseSiteError(w,{id:'pasture-lease-candidate',parcel:p,tenantId:t.id,pasture:a.pastureLease},t);
  return a.pastureLease?'须另选具名牧用租契':null;
 }
 const l=parcelLeases(w).find(v=>v.id===a.leaseId);
 if(!l||![l.ownerId,l.tenantId,currentParcel(w,l.parcel.parcelIndex)?.ownerId].includes(r.id))return '没有本人可办理的原租契';
 if(a.operation==='prepareLeasedField')return fieldError(w,l,r);
 if(!atParcel(w,r,l.access))return '须实际回到原地入口查阅或签署';
 if(a.operation==='inspectFieldLease')return l.knownStatus?.[r.id]===l.status?'本人已核对这份原记录':null;
 if(a.operation==='returnPastureLease'){
  const p=currentParcel(w,l.parcel.parcelIndex);
  if(!l.pasture||l.status!=='retained'||!p||!sameLeaseBoundary(p,l.parcel)||![l.tenantId,p.ownerId].includes(r.id))return '须为原租户或该地当前权利人，在牧约到期保全后办理';
  return pastureLeaseStillOccupied(w,l)?'须先实际迁出牲畜，排空水槽并撤去围栏或清理原施工，原址实物须先保全清结':null;
 }
 if(l.status!=='offered'||w.minute>=l.replyUntil)return '原出租条件已经结束';
 if(a.operation==='declineFieldLease')return r.id===l.tenantId?null:'只有具名承租人能谢绝';
 if(a.operation==='withdrawFieldLease')return r.id===l.ownerId?null:'只有原出租人能撤回';
 const o=resident(w,l.ownerId);
 if(a.operation!=='acceptFieldLease'||r.id!==l.tenantId||!adult(w,o)||!atParcel(w,o,l.access)||otherRegistration(w,l.parcel.parcelIndex,l.id))return '原双方、地点或地权当前不符合签约';
 if(r.coins<l.rent)return '本人现款不足以支付原租期总租';
 const error=privateParcelError(w,l.parcel.parcelIndex,l.parcel);
 return error??(l.pasture?pastureLeaseSiteError(w,l,r,true):null);
}
export function parcelLeaseTarget(w:World,r:Resident,a:LandRightsAction):{target:Vec;duration:number;error?:string}{
 const error=leaseError(w,r,a);if(error)return {target:r.at,duration:0,error};
 const l=parcelLeases(w).find(t=>t.id===a.leaseId);
 return {target:a.operation==='prepareLeasedField'?l!.fieldAt:l?.access??parcelDoor(a.parcel!),duration:a.operation==='prepareLeasedField'?45:5};
}
export function completeParcelLease(w:World,r:Resident,a:LandRightsAction){
 const target=parcelLeaseTarget(w,r,a);if(target.error)return target.error;
 if(r.inside||!same(r.at,target.target))return '本人尚未抵达原地实际办理';
 if(a.operation==='offerFieldLease'||a.operation==='offerPastureLease'){
  const p=currentParcel(w,a.parcelIndex!)!,list=w.landRights!.leases??=[],pasture=a.operation==='offerPastureLease'?structuredClone(a.pastureLease!):undefined;
  const l:ParcelLease={id:(pasture?'pasture-lease:':'field-lease:')+w.id+':'+(list.length+1),parcel:{...p},access:{...target.target},fieldAt:pasture?{...pasture.at}:fieldAt(p),ownerId:r.id,tenantId:a.buyerId!,days:a.days!,rent:a.price!,offeredAt:w.minute,replyUntil:w.minute+DAY,status:'offered',facts:[],...(pasture?{pasture}:{})};
  list.push(l);fact(w,l,r.name+'当面向'+resident(w,l.tenantId)!.name+'提出'+terms(l)+(pasture?'。另列原地牧门、畜舍与泉路。到期先保全现场，牲畜、设施和空地交还依实际办理。':'。租期内保留整块，限在约定一格种短期作物，地契转让也要继续原约。到期田里原作仍归原耕作人。'),r);
 }else{
  const l=parcelLeases(w).find(v=>v.id===a.leaseId)!;
  if(a.operation==='acceptFieldLease'){
   const ref=l.id+':rent';if(!moveCoins(w,'resident:'+r.id,'resident:'+l.ownerId,l.rent,l.pasture?'private-pasture-rent':'private-field-rent',ref))return '原总租未能从本人现款结清';
   l.status='active';l.acceptedAt=w.minute;l.endsAt=w.minute+l.days*DAY;l.paidReceipt=ref;
   fact(w,l,r.name+'当面接受'+terms(l)+'，已将全期总租交给'+resident(w,l.ownerId)!.name+'，至第 '+l.endsAt+' 分钟。'+(l.pasture?'承租人另行到牧门办围栏与水槽。':'承租人须另行备料到场开田。'),r);
  }else if(a.operation==='prepareLeasedField'){
   const id='lease-field:'+l.id,p={id,at:{...l.fieldAt},ownerId:r.id,crop:null};
   const previous=parcelLeases(w).filter(v=>v.fieldId&&v.id!==l.id&&same(v.fieldAt,l.fieldAt)).at(-1);
   if(previous?.fieldId&&w.frontierSeasons!.fields[previous.fieldId])w.frontierSeasons!.fields[id]=structuredClone(w.frontierSeasons!.fields[previous.fieldId]);
   r.inventory.wood!--;w.plots.push(p);noteFrontierLandChange(w,p);l.fieldId=id;
   fact(w,l,r.name+'实际花一木、45分钟在原租契的约定格开田，土地归原产权人。播种、浇水和收获由耕作人另选。',r);
  }else if(a.operation==='returnPastureLease'){
   l.status='ended';l.endedAt=w.minute;fact(w,l,r.name+'亲自回到地块入口，核实牲畜、余水、围栏及在地施工均已处理，实际交还原地。',r);
  }else if(a.operation==='inspectFieldLease')fact(w,l,r.name+'在原址查阅'+terms(l)+'，'+(l.pasture&&l.status==='retained'?'待清场交还':statusName[l.status])+'。',r);
  else{l.status=a.operation==='declineFieldLease'?'declined':'withdrawn';l.endedAt=w.minute;fact(w,l,r.name+'在原址'+statusName[l.status]+'，原报价没有产生租金或耕作权。',r);}
 }
 r.revision++;w.revision++;return null;
}
export function advanceParcelLeases(w:World){
 for(const l of parcelLeases(w)){
  if(l.status==='offered'){
   if(w.minute<l.replyUntil&&currentParcel(w,l.parcel.parcelIndex)?.ownerId===l.ownerId&&[l.ownerId,l.tenantId].every(id=>resident(w,id)?.status==='alive'&&resident(w,id)?.residency==='resident'))continue;
   l.status=w.minute>=l.replyUntil?'expired':'invalid';l.endedAt=w.minute;fact(w,l,'原出租报价'+statusName[l.status]+'，未扣款。');continue;
  }
  if(l.status!=='active'&&l.status!=='retained')continue;
  if(l.pasture){
   if(l.status==='active'&&!activePastureLease(w,l.id)){l.status='retained';fact(w,l,'本次牧用期已停止新增施工和入场。原门、实物及牲畜留在原处，须先迁栏清场，再到原地入口交还。');}
   continue;
  }
  if(l.status==='active'&&l.endsAt!>w.minute&&resident(w,l.tenantId)?.status==='alive')continue;
  const p=w.plots.find(p=>p.id===l.fieldId);
  if(p?.crop){if(l.status!=='retained'){l.status='retained';fact(w,l,'本次耕作期结束，田里的原茬留给原耕作权利人养护、收获或清理，停止新播。');}continue;}
  if(p)w.plots=w.plots.filter(v=>v.id!==p.id);
  l.status='ended';l.endedAt=w.minute;fact(w,l,'约定耕作格已经没有待收作物，临时田界注销，按当前地契交还原址。');
 }
}
export function parcelLeaseChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!w.frontierSeasons||!adult(w,r))return [];
 const out:FormalOpportunity[]=[],add=(suffix:string,label:string,a:LandRightsAction)=>{if(!leaseError(w,r,a))out.push({id:'field.lease.'+suffix,label,action:a});};
 for(const p of currentParcels(w)){
  if(p.ownerId!==r.id)continue;const door=parcelDoor(p);
  if(!atParcel(w,r,door)){out.push({id:'field.lease.visit.'+p.parcelIndex,label:'前往本人原有私地 #'+(p.parcelIndex+1)+' 的登记入口，本人到场才可办理租售。',action:{type:'move',to:{...door}}});continue;}
  for(const t of w.residents)if(t.id!==r.id&&adult(w,t)&&atParcel(w,t,door)){
   const base={type:'landRights' as const,parcel:{...p},parcelIndex:p.parcelIndex,buyerId:t.id,days:7,price:8};
   add('offer.'+p.parcelIndex+'.'+t.id,'向眼前的'+t.name+'出租私地 #'+(p.parcelIndex+1)+' 中的约定格作一期耕种。全期总租8钱、7日，可填price及days，已有作物到期保留。',{...base,operation:'offerFieldLease'});
   if(otherRegistration(w,p.parcelIndex)||privateParcelError(w,p.parcelIndex,p))continue;
   const site=pastureLeaseProposal(w,p,t);if(!site)continue;
   add('pasture.offer.'+p.parcelIndex+'.'+t.id,`向在场的${t.name}出租私地 #${p.parcelIndex+1} 内(${site.at.x},${site.at.y})的4×3格牧位及地内通道，原畜舍为${w.buildings.find(b=>b.id===site.barnId)!.name}，全期总租8钱、7日，可填price及days。期满保全原群，清场再归还`,{...base,operation:'offerPastureLease',pastureLease:site});
  }
 }
 for(const l of parcelLeases(w)){
  if(![l.tenantId,l.ownerId,currentParcel(w,l.parcel.parcelIndex)?.ownerId].includes(r.id))continue;
  if(l.tenantId===r.id&&l.acceptedAt!==undefined)add('prepare.'+l.id,'本人带一木到原租契耕作格，花45分钟实际开田。',{type:'landRights',operation:'prepareLeasedField',leaseId:l.id});
  if(!atParcel(w,r,l.access)){if((r.id===l.tenantId||r.id===l.ownerId)&&!['ended','expired','declined','withdrawn','invalid'].includes(l.knownStatus?.[r.id]??''))out.push({id:'field.lease.revisit.'+l.id,label:'回到本人记得的原租契入口核对原记录。',action:{type:'move',to:{...l.access}}});continue;}
  if(l.pasture)add('pasture.return.'+l.id,'原牧位已清场，由本人回原地界登记交还'+terms(l)+'。',{type:'landRights',operation:'returnPastureLease',leaseId:l.id});
  for(const [operation,label] of [['acceptFieldLease','本人签署、实付原总租'],['declineFieldLease','本人谢绝原租契'],['withdrawFieldLease','本人撤回未成交报价'],['inspectFieldLease','本人核对原址记录']] as const)add(operation+'.'+l.id,label+'，'+terms(l)+'。',{type:'landRights',operation,leaseId:l.id});
 }
 for(const p of visibleOwnPlots(w,r)){
  const l=parcelLeases(w).find(l=>l.fieldId===p.id&&['active','retained'].includes(l.status));if(!l)continue;
  const seen=cropObservation(w,p),generation=w.frontierSeasons.fields[p.id]?.generation;
  if(seen.stage==='mature')out.push({id:'field.lease.harvest.'+l.id,label:'本人收取在原租契地点亲眼看见的这一茬成熟作物。',action:{type:'harvest',plotId:p.id,fieldGeneration:generation}});
  else if(seen.stage==='growing'&&(r.inventory.water??0)>0&&seen.wateredToday!==true)out.push({id:'field.lease.water.'+l.id,label:'本人用一份随身清水浇眼前这块租田的原茬。',action:{type:'water',plotId:p.id,fieldGeneration:generation}});
  else if(!p.crop&&l.status==='active'&&l.tenantId===r.id&&l.endsAt!>w.minute){
   const recipe=w.definitions[w.activeDefinitions['crop/turnip']??'crop/turnip@1'];
   if(recipe&&(recipe.data.seasons as string[]).includes(calendar(w.minute).season)&&Object.entries(recipe.cost??{seed:1}).every(([k,n])=>(r.inventory[k as keyof typeof r.inventory]??0)>=n!))
    out.push({id:'field.lease.sow.'+l.id,label:'本人在有效租契的原格用自己的种子播一茬根菜。',action:{type:'plant',plotId:p.id,fieldGeneration:generation}});
  }
 }
 return out;
}
