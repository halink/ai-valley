import type {Resident,World,FormalOpportunity,Vec} from '../shared/types.js';
import type {ProductionAction} from '../shared/production.js';
import type {Buyout,JointInterest,JointTitle,JointTitles} from '../shared/joint-titles.js';
import {bequestConflict,ownWishAssets} from './last-wish-property.js';
import type {LastWish,LastWishBequest} from '../shared/last-wishes.js';
import {currentParcel,pendingPartition} from '../shared/land-partitions.js';
import {partitionFixtures} from './partition-fixtures.js';
import {privateParcelError} from './land-transfers.js';
import {estateHeirs} from './production.js';
import {accountBalance,moveCoins} from './economy.js';
import {knownAgeYears,DAY} from './time.js';
import {same} from './navigation.js';
import {emitEvent,emitLedgerEvent} from './events.js';

const state=(w:World)=>w.production?.jointTitles;
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const isAdult=(w:World,r:Resident|undefined)=>!!r&&r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??0)>=18;
const groupOwner=(t:JointTitle)=>'co-owned:'+t.id;
const lookup=(w:World,id?:string)=>state(w)?.titles.find(t=>t.id===id);
const registry=(w:World,t:JointTitle)=>w.buildings.find(b=>b.id===t.registryId&&b.ownerId==='commons'&&b.kind==='lodge'&&b.condition>0);
const holders=(t:JointTitle)=>[...new Set(t.interests.map(i=>i.personId))];
const units=(t:JointTitle,id:string)=>t.interests.filter(i=>i.personId===id).reduce((n,i)=>n+BigInt(i.units),0n);
export function enableJointTitles(w:World):void{
 if(w.production&&w.scenario==='frontier'&&w.mode==='formal')w.production.jointTitles??={version:1,worldId:w.id,adoptedAt:w.minute,designations:[],titles:[]};
}
function titleOwner(w:World,t:JointTitle):string|undefined{
 if(t.assetKind==='home')return w.buildings.find(b=>b.id===t.assetId)?.ownerId??undefined;
 if(t.assetKind==='plot')return w.plots.find(p=>p.id===t.assetId)?.ownerId;
 return currentParcel(w,Number(t.assetId))?.ownerId;
}
function setTitle(w:World,t:JointTitle,id:string){
 if(t.assetKind==='plot')w.plots.find(p=>p.id===t.assetId)!.ownerId=id;
 else if(t.assetKind==='home')w.buildings.find(b=>b.id===t.assetId)!.ownerId=id;
 else w.production!.parcelOwners[Number(t.assetId)]=id;
}
function clearTitle(w:World,t:JointTitle,owner:string){
 // Same exact property, pending work, occupancy, custody, site and legal checks as an individual conveyance.
 return bequestConflict(w,{personId:owner} as LastWish,{...t,beneficiaryId:'',status:'pending',settledAt:null,reason:null} as LastWishBequest);
}
const atRegistry=(w:World,r:Resident,t:JointTitle)=>!r.inside&&!!registry(w,t)&&same(r.at,registry(w,t)!.door);
function information(w:World,t:JointTitle,text:string,r?:Resident){
 const args={kind:'action' as const,actors:r?[r.id]:[],place:{...(registry(w,t)?.door??t.site)},text:'「'+t.label+'」'+text+'。'};
 if(r)emitEvent(w,{...args,witnesses:[r.id]});else emitLedgerEvent(w,args);
}
function cancelPending(t:JointTitle,w:World,reason:string){
 for(const o of t.buyouts)if(o.status==='open'){o.status='cancelled';o.endedAt=w.minute;o.reason=reason;}
}
export function prepareJointTitles(w:World,id:string,heirs:string[]):void{
 const st=state(w),dead=person(w,id);if(!st||!dead||dead.deathAt===null||dead.deathAt<st.adoptedAt||!heirs.length)return;
 const reg=w.buildings.find(b=>b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);if(!reg)return;
 for(const t of st.titles){
  if(t.purchasedBy||t.partitionedBy)continue;
  const gone=t.interests.filter(i=>i.personId===id);if(!gone.length)continue;
  const amount=units(t,id),div=BigInt(heirs.length),original=t.denominator;
  t.interests=t.interests.filter(i=>i.personId!==id).map(i=>({...i,units:String(BigInt(i.units)*div)}));
  t.denominator=String(BigInt(t.denominator)*div);
  for(const heir of heirs)t.interests.push({personId:heir,sourceEstate:id,registeredAt:null,units:String(amount)});
  t.succession.push({estate:id,at:w.minute,heirs:[...heirs],units:String(amount),denominator:original});
  cancelPending(t,w,'原共有人离世，份额依其法定继承重新登记');information(w,t,'原持有人去世，其份额按同一分母登记给具名继承人');
 }
 const assets=ownWishAssets(w,dead);
 for(const designation of st.designations.filter(d=>d.ownerId===id&&d.outcome==='pending')){
  designation.endedAt=w.minute;designation.outcome='unavailable';
  const asset=assets.find(a=>a.assetKind===designation.assetKind&&a.assetId===designation.assetId&&same(a.site,designation.site)&&a.site.width===designation.site.width&&a.site.height===designation.site.height);
  if(heirs.length<2||!asset||asset.assetKind==='tool')continue;
  const t:JointTitle={...asset,assetKind:asset.assetKind,id:'title-'+(st.titles.length+1),estate:id,openedAt:w.minute,registryId:reg.id,denominator:String(heirs.length),
   interests:heirs.map(personId=>({personId,units:'1',sourceEstate:id,registeredAt:null})),readers:{},buyouts:[],purchasedBy:null,succession:[]};
  if(t.assetKind==='parcel'&&w.frontierSeasons){
   const p=currentParcel(w,Number(t.assetId));
   if(!p||p.ownerId!==id||pendingPartition(w,p.parcelIndex)||w.landRights?.transfers?.sales.some(s=>s.parcelIndex===p.parcelIndex&&s.status==='offered'&&s.expiresAt>w.minute))continue;
   // Only the ground enters joint title. The house and fields stay in their own estate shares.
   const kept=partitionFixtures(w,p,[{...p,units:'1'}]);
   if(typeof kept==='string'||privateParcelError(w,p.parcelIndex,p,undefined,kept))continue;
  }else if(clearTitle(w,t,id))continue;
  designation.outcome='registered';setTitle(w,t,groupOwner(t));st.titles.push(t);information(w,t,'按法定继承登记 '+heirs.length+' 份具名共有份额，原址与物品照旧');
 }
}
export function resolveJointBirth(w:World,pending:string,child:string|null):void{
 for(const t of state(w)?.titles??[]){
  const pendingParts=t.interests.filter(i=>i.personId===pending);
  if(!pendingParts.length||t.purchasedBy||t.partitionedBy)continue;
  if(child){for(const p of pendingParts)p.personId=child;continue;}
  for(const p of pendingParts){
   const heirs=estateHeirs(w,p.sourceEstate).filter(id=>id!==pending);
   if(!heirs.length){p.personId='unclaimed:'+pending;continue;}
   const amount=p.units,div=BigInt(heirs.length);
   t.interests=t.interests.filter(i=>i!==p);
   for(const i of t.interests)i.units=String(BigInt(i.units)*div);
   t.denominator=String(BigInt(t.denominator)*div);
   t.interests.push(...heirs.map(personId=>({personId,units:amount,sourceEstate:p.sourceEstate,registeredAt:null})));
  }
 }
}
export function recordJointInheritance(w:World,id:string,r:Resident):void{
 for(const t of state(w)?.titles??[]){
  if(t.purchasedBy||t.partitionedBy)continue;
  for(const part of t.interests)if(part.personId===r.id&&part.sourceEstate===id&&part.registeredAt===null){
   part.registeredAt=w.minute;information(w,t,r.name+'本人登记取得 '+part.units+'/'+t.denominator+' 权份',r);
  }
  if(holders(t).length===1&&t.interests.every(i=>i.personId===r.id&&i.registeredAt!==null)&&titleOwner(w,t)===groupOwner(t)){
   setTitle(w,t,r.id);t.purchasedBy=r.id;information(w,t,r.name+'依法取得全部剩余份额，合并整项权属',r);
  }
 }
}
function eligibleDeal(w:World,t:JointTitle):string|null{
 if(t.partitionedBy||t.assetKind==='parcel'&&pendingPartition(w,Number(t.assetId)))return '原地正在办理或已经完成实体分界';
 if(t.purchasedBy||titleOwner(w,t)!==groupOwner(t))return '整项产权已处置或实际登记发生变化';
 if(t.interests.some(i=>!isAdult(w,person(w,i.personId))||i.registeredAt===null))return '须先保护幼年、未出生、未办理或不能自行决定的份额';
 if(holders(t).length<2)return '当前不足两名独立共有人';
 return clearTitle(w,t,groupOwner(t));
}
function priceOK(t:JointTitle,buyer:string,price:number){
 const total=(BigInt(t.denominator)-units(t,buyer))*BigInt(price);
 return total>0n&&total<=BigInt(Number.MAX_SAFE_INTEGER)?Number(total):null;
}
function openOffer(t:JointTitle,w:World){return t.buyouts.find(o=>o.status==='open'&&o.until>w.minute);}
function currentOffer(t:JointTitle,a:ProductionAction,w:World){const o=openOffer(t,w);return o?.id===a.buyoutId?o:undefined;}
function reason(w:World,r:Resident,a:ProductionAction):string|null{
 const t=lookup(w,a.titleId);if(!t||!isAdult(w,r)||!registry(w,t)||!r.knownBuildings.includes(t.registryId)||!t.interests.some(i=>i.personId===r.id&&i.registeredAt!==null))return '本人没有已登记的共有份额或可到访的登记处';
 if(a.operation==='readTitle')return null;
 const offer=currentOffer(t,a,w);
 if(a.operation==='refuseBuyout')return offer&&Object.hasOwn(offer.known,r.id)?null:'未查过这份尚有效的合同';
 const issue=eligibleDeal(w,t);if(issue)return issue;
 if(a.operation==='offerBuyout'){
  if(openOffer(t,w)||!Number.isSafeInteger(a.unitPrice)||![1,3,6].includes(a.unitPrice!))return '已有有效的整体收购合同，或每单位价无效';
  const total=priceOK(t,r.id,a.unitPrice!);return total!==null&&accountBalance(w,'resident:'+r.id)>=total?null:'本人不足以付清全部其他持有人所需的钱款';
 }
 if(!offer||!Object.hasOwn(offer.known,r.id))return '须本人先到登记处查阅这份仍有效的具名合同';
 if(a.operation==='consentBuyout')return offer.buyer===r.id||Object.hasOwn(offer.signatures,r.id)?'本人已签署原合同':null;
 if(a.operation!=='closeBuyout'||offer.buyer!==r.id||holders(t).some(id=>!Object.hasOwn(offer.signatures,id)))return '须所有具名成年人分别签署同一价格，并由原买方到场办理';
 const cost=priceOK(t,r.id,offer.price);
 if(cost===null||accountBalance(w,'resident:'+r.id)<cost)return '买方当前资金不足';
 for(const id of holders(t).filter(id=>id!==r.id)){
  const pay=Number(units(t,id)*BigInt(offer.price));if(!Number.isSafeInteger(accountBalance(w,'resident:'+id)+pay))return '收款账户余额超出可结算范围';
 }
 return null;
}
const choiceRegistry=(w:World,r:Resident)=>w.buildings.find(b=>b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0&&r.knownBuildings.includes(b.id));
function designatedAsset(w:World,r:Resident,a:ProductionAction){
 return ownWishAssets(w,r).find(k=>k.assetKind!=='tool'&&k.assetKind===a.jointKind&&k.assetId===a.jointAsset);
}
function designateReason(w:World,r:Resident,a:ProductionAction):string|null{
 const s=state(w),reg=choiceRegistry(w,r);if(!s||!reg||!isAdult(w,r))return '须本人有权且知道完好的登记处';
 const prior=s.designations.find(d=>d.ownerId===r.id&&d.outcome==='pending');
 if(a.operation==='withdrawJoint')return prior&&prior.id===a.designationId?null:'原共有意愿已失效或非本人登记';
 const asset=designatedAsset(w,r,a);
 if(prior||!asset||asset.assetKind==='tool')return '每人可指定一项自有不动产，原有指定可先撤回';
 return null;
}
function completeDesignation(w:World,r:Resident,a:ProductionAction):string|null{
 const error=designateReason(w,r,a);if(error)return error;
 const reg=choiceRegistry(w,r)!;if(r.inside||!same(r.at,reg.door))return '须本人实际到登记处';
 const s=state(w)!;
 if(a.operation==='withdrawJoint'){
  const d=s.designations.find(d=>d.id===a.designationId)!;d.endedAt=w.minute;d.outcome='withdrawn';
  emitEvent(w,{kind:'action',actors:[r.id],place:{...reg.door},text:r.name+'在登记处撤回了「'+d.label+'」的身后共有指定。'});return null;
 }
 const asset=designatedAsset(w,r,a)!;if(asset.assetKind==='tool')return '工具不可登记为不动产';
 s.designations.push({...asset,assetKind:asset.assetKind,id:'joint-choice-'+(s.designations.length+1),ownerId:r.id,registryId:reg.id,at:w.minute,outcome:'pending',endedAt:null});
 emitEvent(w,{kind:'action',actors:[r.id],place:{...reg.door},text:r.name+'亲自指定「'+asset.label+'」在原权属有效且有多位法定继承人时按人登记共有。此刻物权未移交。'});return null;
}
export function jointTarget(w:World,r:Resident,a:ProductionAction):{target:Vec;duration:number;error?:string}{
 if(a.operation==='designateJoint'||a.operation==='withdrawJoint'){
  const error=designateReason(w,r,a);return error?{target:r.at,duration:0,error}:{target:{...choiceRegistry(w,r)!.door},duration:8};
 }
 const error=reason(w,r,a),t=lookup(w,a.titleId);
 return error||!t?{target:r.at,duration:0,error:error??'无此共有权利'}:{target:{...registry(w,t)!.door},duration:8};
}
export function completeJoint(w:World,r:Resident,a:ProductionAction):string|null{
 if(a.operation==='designateJoint'||a.operation==='withdrawJoint')return completeDesignation(w,r,a);
 const t=lookup(w,a.titleId);if(!t||!atRegistry(w,r,t))return '须本人到原登记处';
 const error=reason(w,r,a);if(error)return error;
 if(a.operation==='readTitle'){
  t.readers[r.id]=w.minute;const o=openOffer(t,w);if(o)o.known[r.id]=w.minute;
  information(w,t,r.name+'实地查见本人 '+units(t,r.id)+'/'+t.denominator+' 权份'+(o?'，当前有每单位 '+o.price+' 钱的整体收购提议':''),r);return null;
 }
 if(a.operation==='offerBuyout'){
  const old=t.buyouts.find(o=>o.status==='open');if(old){old.status='expired';old.endedAt=w.minute;old.reason='原合同过期';}
  t.buyouts.push({id:t.id+'-buy-'+(t.buyouts.length+1),buyer:r.id,price:a.unitPrice!,at:w.minute,until:w.minute+DAY,known:{[r.id]:w.minute},signatures:{[r.id]:w.minute},status:'open',endedAt:null,reason:null});
  information(w,t,r.name+'提出按每单位 '+a.unitPrice+' 钱购买其他人的全部份额，须各人查阅与签署',r);return null;
 }
 const o=currentOffer(t,a,w)!;
 if(a.operation==='refuseBuyout'){o.status='refused';o.endedAt=w.minute;o.reason=r.name+'拒绝或撤回同意';information(w,t,o.reason,r);return null;}
 if(a.operation==='consentBuyout'){o.signatures[r.id]=w.minute;information(w,t,r.name+'本人签署同一份整体收购条款',r);return null;}
 // Every beneficiary and the full aggregate balance were rechecked together above, before the first payment.
 for(const id of holders(t).filter(id=>id!==r.id)){
  const pay=Number(units(t,id)*BigInt(o.price));if(!moveCoins(w,'resident:'+r.id,'resident:'+id,pay,'按具名共有份额收购整项产权',o.id+':'+id))throw Error('joint_title_payment_inconsistent');
 }
 setTitle(w,t,r.id);if(t.assetKind==='home'&&!r.knownBuildings.includes(t.assetId))r.knownBuildings.push(t.assetId);
 t.purchasedBy=r.id;o.status='purchased';o.endedAt=w.minute;
 information(w,t,r.name+'依全体同意逐人实付并登记整项产权，各人户籍与床位照旧',r);return null;
}
export function jointOpportunities(w:World,r:Resident):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 const st=state(w);if(!st)return out;
 if(isAdult(w,r)&&choiceRegistry(w,r)){
  const existing=st.designations.find(d=>d.ownerId===r.id&&d.outcome==='pending');
  if(existing)out.push({id:'joint.withdrawJoint.'+existing.id,label:'到登记处撤回本人对「'+existing.label+'」的身后共有指定',action:{type:'production',operation:'withdrawJoint',designationId:existing.id}});
  else{
   const assets=ownWishAssets(w,r).filter(a=>a.assetKind!=='tool');
   for(const k of ['home','plot','parcel'] as const){
    const options=assets.filter(a=>a.assetKind===k);if(!options.length)continue;
    const asset=options[Math.floor(w.minute/15)%options.length];
    out.push({id:'joint.designateJoint.'+k+'.'+asset.assetId,label:'亲自到登记处指定「'+asset.label+'」将来由多名法定继承人等份共有；当前仍归本人，可撤回',action:{type:'production',operation:'designateJoint',jointKind:k,jointAsset:asset.assetId}});
   }
  }
 }
 const owned=(st.titles).filter(t=>!t.partitionedBy&&!t.purchasedBy&&t.interests.some(i=>i.personId===r.id&&i.registeredAt!==null));
 const focus=[...owned].sort((a,b)=>(b.readers[r.id]??-1)-(a.readers[r.id]??-1))[0];
 for(const t of owned){
  const add=(a:ProductionAction,label:string)=>{if(!reason(w,r,a))out.push({id:'joint.'+a.operation+'.'+t.id+'.'+(a.unitPrice??a.buyoutId??''),label:t.label+'：'+label,action:a});};
  const base={type:'production' as const,titleId:t.id};add({...base,operation:'readTitle'},'到登记处查自己的 '+units(t,r.id)+'/'+t.denominator+' 份额与原合同');
  const o=openOffer(t,w);
  if(t!==focus&&(!o||o.known[r.id]===undefined))continue;
  if(!o){for(const unitPrice of [1,3,6])add({...base,operation:'offerBuyout',unitPrice},'提出每单位 '+unitPrice+' 钱收购其余全部份额，共需 '+priceOK(t,r.id,unitPrice)+' 钱');continue;}
  if(!Object.hasOwn(o.known,r.id))continue;
  for(const [operation,label] of [['consentBuyout','签署已查阅的全部份额与价格'],['refuseBuyout','拒绝或撤回同意'],['closeBuyout','依全体签署到场实付、办理整项产权']] as const)
   add({...base,operation,buyoutId:o.id},label+'，每单位 '+o.price+' 钱');
 }
 return out;
}
export function validateJointTitles(w:World):void{
 const st=state(w);if(st===undefined)return;
 const fail=():never=>{throw Error('frontier_joint_titles_invalid');};
 if(!st||st.version!==1||st.worldId!==w.id||w.mode!=='formal'||w.scenario!=='frontier'||!w.frontierSeasons||
  !Number.isFinite(st.adoptedAt)||st.adoptedAt<0||st.adoptedAt>w.minute||!Array.isArray(st.titles)||!Array.isArray(st.designations))fail();
 const time=(n:number)=>Number.isFinite(n)&&n>=st.adoptedAt&&n<=w.minute;
 const whole=(n:unknown):n is string=>typeof n==='string'&&/^[1-9][0-9]*$/.test(n);
 const actualOrPending=(id:string)=>!!person(w,id)||id.startsWith('unborn:')||id.startsWith('unclaimed:unborn:');
 const designated=new Set<string>();
 for(const [index,d] of st.designations.entries()){
  if(!d||d.id!=='joint-choice-'+(index+1)||!person(w,d.ownerId)||!['home','plot','parcel'].includes(d.assetKind)||!time(d.at)||
   !d.site||!Number.isInteger(d.site.x)||!Number.isInteger(d.site.y)||!['pending','withdrawn','registered','unavailable'].includes(d.outcome)||
   (d.outcome==='pending'?d.endedAt!==null:d.endedAt===null||!time(d.endedAt)||d.endedAt<d.at))fail();
  if(d.outcome==='pending'){if(designated.has(d.ownerId))fail();designated.add(d.ownerId);}
 }
 const active=new Set<string>();
 for(const [index,t] of st.titles.entries()){
  if(!t||!st.designations.some(d=>d.outcome==='registered'&&d.ownerId===t.estate&&d.assetKind===t.assetKind&&d.assetId===t.assetId&&d.endedAt===t.openedAt)||t.id!=='title-'+(index+1)||!['home','plot','parcel'].includes(t.assetKind)||!whole(t.denominator)||!time(t.openedAt)||
   !person(w,t.estate)||!w.estates.some(e=>e.personId===t.estate)||!t.site||!Number.isInteger(t.site.x)||!Number.isInteger(t.site.y)||
   !Array.isArray(t.interests)||!t.interests.length||!Array.isArray(t.buyouts)||!Array.isArray(t.succession)||!t.readers)fail();
  const key=t.assetKind+':'+t.assetId;
  if(t.partitionedBy){if(t.purchasedBy||t.assetKind!=='parcel'||!w.landRights?.partitions?.some(p=>p.id===t.partitionedBy&&p.status==='registered'&&p.titleId===t.id))fail();}
  else if(!t.purchasedBy){if(active.has(key)||titleOwner(w,t)!==groupOwner(t))fail();active.add(key);}
  else if(!person(w,t.purchasedBy))fail();
  let total=0n;
  for(const i of t.interests){
   if(!i||!actualOrPending(i.personId)||!whole(i.units)||!w.estates.some(e=>e.personId===i.sourceEstate)||i.registeredAt!==null&&(!time(i.registeredAt)||i.registeredAt<t.openedAt))fail();
   total+=BigInt(i.units);
  }
  if(total!==BigInt(t.denominator))fail();
  if(Object.entries(t.readers).some(([id,at])=>!person(w,id)||!time(at)))fail();
  for(const [j,o] of t.buyouts.entries()){
   if(!o||o.id!==t.id+'-buy-'+(j+1)||!person(w,o.buyer)||![1,3,6].includes(o.price)||!time(o.at)||o.until!==o.at+DAY||
    !['open','refused','purchased','expired','cancelled'].includes(o.status)||(o.status==='open'?o.endedAt!==null:o.endedAt===null||!time(o.endedAt)||o.endedAt<o.at)||
    !o.known||!o.signatures||!Object.hasOwn(o.signatures,o.buyer)||Object.entries(o.signatures).some(([id,at])=>!person(w,id)||!time(at)||!Object.hasOwn(o.known,id)||at<o.at)||
    o.status==='purchased'&&(t.purchasedBy!==o.buyer||holders(t).some(id=>!Object.hasOwn(o.signatures,id))))fail();
  }
  if(t.buyouts.filter(o=>o.status==='open').length>1||t.buyouts.filter(o=>o.status==='purchased').length>1)fail();
 }
}
