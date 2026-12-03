import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import {currentParcel,currentParcels,parcelDoor,pendingPartition,type RegisteredParcel,type ParcelPartition,type PartitionBlock} from '../shared/land-partitions.js';
import {inLand,reservedLandRights,type LandRightsAction} from '../shared/land-rights.js';
import {partitionFixtures} from './partition-fixtures.js';
import type {ConstructionProject} from '../shared/construction.js';
import {privateParcelError} from './land-transfers.js';
import {distance,findPath,reachableTiles,same,walkable} from './navigation.js';
import {findResidentPath} from './bridge-knowledge.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {ageYears,DAY} from './time.js';

const locally=(r:Resident,p:Vec,radius=8)=>!r.inside&&r.residency==='resident'&&distance(r.at,p)<=radius;
const adult=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency==='resident'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18;
const farCorner=(p:RegisteredParcel)=>({x:p.x+p.width-1,y:p.y+p.height-1});
const lookup=(w:World,a:LandRightsAction)=>w.landRights?.partitions?.find(p=>p.id===a.partitionId);
const title=(w:World,p:RegisteredParcel)=>w.production?.jointTitles?.titles.find(t=>t.assetKind==='parcel'&&t.assetId===String(p.parcelIndex)&&!t.purchasedBy&&!t.partitionedBy&&p.ownerId==='co-owned:'+t.id);
type BoundaryTarget={target:Vec;duration:number;travelPath?:Vec[];error?:string};
function surveyGround(w:World,parent:RegisteredParcel){
 const privateParcels=currentParcels(w).filter(q=>q.parcelIndex!==parent.parcelIndex);
 const finite=reservedLandRights(w).map(q=>({...q.at,width:q.width,height:q.height}));
 const yards=Object.values(w.construction?.yards??{});
 const others=[...privateParcels,...finite,...yards];
 const fields=new Set(w.plots.filter(f=>!inLand(parent,f.at)).map(f=>f.at.y*w.map.width+f.at.x));
 return (at:Vec)=>inLand(parent,at)||!others.some(q=>inLand(q,at))&&!fields.has(at.y*w.map.width+at.x);
}
/** Walking an existing plan still observes a later grant or newly registered adjacent parcel. */
export function partitionSurveyGround(w:World,a:LandRightsAction){
 if(a.operation!=='measurePartition'&&a.operation!=='finishMeasure')return;
 const parent=a.operation==='measurePartition'?currentParcel(w,a.parcelIndex!):lookup(w,a)?.parent;
 return parent?surveyGround(w,parent):()=>false;
}
function cornerCandidates(corner:Vec,sign:number):Vec[]{
 return [{...corner},{x:corner.x,y:corner.y+sign},{x:corner.x+sign,y:corner.y},
  {x:corner.x,y:corner.y-sign},{x:corner.x-sign,y:corner.y}];
}
function surveyTarget(w:World,r:Resident,p:RegisteredParcel,finish:boolean,firstMark?:Vec):BoundaryTarget{
 const nw={x:p.x,y:p.y},se=farCorner(p),ground=surveyGround(w,p);
 const allowed=(from:Vec,to:Vec)=>ground(to);
 const route=(from:Vec,to:Vec)=>walkable(w,to)&&ground(to)?findResidentPath(w,r,from,to,false,Infinity,allowed):null;
 const far=cornerCandidates(se,1);
 if(finish){
  for(const m of far){
   if(same(m,firstMark??nw))continue;
   const path=route(r.at,m);if(path!==null)return {target:m,duration:15,travelPath:path};
  }
 }else{
  for(const m of cornerCandidates(nw,-1)){
   const path=route(r.at,m);if(path===null)continue;
   if(far.some(other=>!same(m,other)&&route(m,other)!==null))return {target:m,duration:15,travelPath:path};
  }
 }
 return {target:{...r.at},duration:0,error:'两处地角须各有可实走的原格或四邻界址点，不能占用邻地、田畦、有限权地或建筑实体'};
}
function terms(w:World,p:RegisteredParcel){
 const t=title(w,p);
 if(!t){return adult(w,w.residents.find(r=>r.id===p.ownerId))?{holders:[{personId:p.ownerId,units:'1'}],denominator:'1',titleId:undefined}:null;}
 if(t.interests.some(i=>i.registeredAt===null||!adult(w,w.residents.find(r=>r.id===i.personId))))return null;
 const units=new Map<string,bigint>();for(const i of t.interests)units.set(i.personId,(units.get(i.personId)??0n)+BigInt(i.units));
 return {holders:[...units].sort(([a],[b])=>a.localeCompare(b)).map(([personId,n])=>({personId,units:String(n)})),denominator:t.denominator,titleId:t.id};
}
function conflicts(w:World,plan:ParcelPartition){
 const p=plan.parent;
 if(w.landRights?.transfers?.sales.some(s=>s.parcelIndex===p.parcelIndex&&s.status==='offered'&&s.expiresAt>w.minute)||title(w,p)?.buyouts.some(o=>o.status==='open'&&o.until>w.minute))return '原地有待结清的出售或共有收购合同';
 if(w.production?.jointTitles?.designations.some(d=>d.outcome==='pending'&&d.assetKind==='parcel'&&d.assetId===String(p.parcelIndex))||w.lastWishes?.records.some(v=>['active','draft'].includes(v.status)&&v.bequests?.some(b=>b.status==='pending'&&b.assetKind==='parcel'&&b.assetId===String(p.parcelIndex))))return '原登记已具名指定作身后财产，须先由原权利人处理';
 const fixtures=partitionFixtures(w,p,plan.blocks);
 if(typeof fixtures==='string')return fixtures;
 if(JSON.stringify(fixtures)!==JSON.stringify(plan.fixtures??[]))return '勘界后建筑、床位住户或农田原茬有变化，须实地重新丈量';
 return privateParcelError(w,p.parcelIndex,p,undefined,fixtures);
}
function layout(p:RegisteredParcel,holders:ParcelPartition['holders'],denominator:string,axis:'x'|'y',reverse:boolean):PartitionBlock[]|null {
 const scalar=axis==='x'?'width':'height',length=p[scalar],sole=holders.length===1,div=sole?2n:BigInt(denominator);
 const order=sole?[...holders,...holders]:[...holders];if(reverse)order.reverse();
 if(length<order.length)return null;
 const strips=order.map((h,i)=>{const n=BigInt(length)*BigInt(h.units);return {h,i,cells:Number(n/div),rest:n%div};});
 const left=length-strips.reduce((sum,q)=>sum+q.cells,0);
 // Largest fractional remainders receive the unassignable full-cell strips. Exact areas remain explicit for consent.
 for(const q of [...strips].sort((a,b)=>a.rest===b.rest?a.i-b.i:a.rest>b.rest?-1:1).slice(0,left))q.cells++;
 if(strips.some(q=>q.cells<1))return null;
 let offset=0;return strips.map(q=>{const block={x:p.x,y:p.y,width:p.width,height:p.height,ownerId:q.h.personId,units:q.h.units};block[axis]+=offset;block[scalar]=q.cells;offset+=q.cells;return block;});
}
function edges(b:PartitionBlock):Vec[]{
 const out:Vec[]=[];for(let x=b.x;x<b.x+b.width;x++)out.push({x,y:b.y+b.height},{x,y:b.y-1});
 for(let y=b.y;y<b.y+b.height;y++)out.push({x:b.x-1,y},{x:b.x+b.width,y});
 const middle={x:b.x+Math.floor(b.width/2),y:b.y+Math.floor(b.height/2)};
 return out.sort((a,c)=>distance(a,middle)-distance(c,middle));
}
function routes(w:World,p:ParcelPartition,record:boolean):string|null{
 // Test roads with every private footprint unavailable. A sibling, a neighbour or a future house need grant no passage.
 const blocked=currentParcels(w).map(b=>({mode:'new',at:{x:b.x,y:b.y},width:b.width,height:b.height,reserved:true} as ConstructionProject));
 for(const right of reservedLandRights(w))blocked.push({mode:'new',at:right.at,width:right.width,height:right.height,reserved:true} as ConstructionProject);
 const seen=reachableTiles({...w,construction:{...w.construction!,projects:[...(w.construction?.projects??[]),...blocked]}});
 const reachable=(v:Vec)=>v.x>=0&&v.y>=0&&v.x<w.map.width&&v.y<w.map.height&&seen[v.y*w.map.width+v.x]===1;
 if(!w.buildings.some(b=>b.ownerId==='commons'&&b.condition>0&&reachable(b.door)))return '原界址通路须连通可用公共建筑与谷口';
 const gates=p.blocks.map((b,i)=>{
  const assets=(p.fixtures??[]).filter(f=>f.block===i);
  const usable=(gate:Vec)=>reachable(gate)&&assets.every(f=>walkable(w,f.access)&&findPath(w,gate,f.access,false,Infinity,(_,to)=>inLand(b,to)||reachable(to))!==null);
  return record?edges(b).find(usable):b.access&&usable(b.access)?b.access:undefined;
 });
 if(gates.some(v=>!v||!reachable(v)))return '各子地必须各自有通向公共入口的外侧通路，不能穿过邻地或兄弟地块';
 if(record)for(const [i,g] of gates.entries())p.blocks[i].access={...g!};
 return null;
}
const allocations=(w:World,p:ParcelPartition)=>p.blocks.map((b,i)=>{
 const kept=(p.fixtures??[]).filter(f=>f.block===i).map(f=>f.kind==='home'?'原住宅（'+f.beds+'床）':'原农田'+(f.crop?'及在地作物':''));
 return (w.residents.find(r=>r.id===b.ownerId)?.name??b.ownerId)+'得 ('+b.x+','+b.y+') '+b.width+'×'+b.height+' 共'+b.width*b.height+'格'+(kept.length?'，原址保留'+kept.join('、'):'');
}).join('，');
function fact(w:World,p:ParcelPartition,text:string,r?:Resident){
 const args={kind:'construction' as const,actors:r?[r.id]:[],place:{...(r?.at??parcelDoor(p.parent))},text:'私地 #'+(p.parent.parcelIndex+1)+' 实体分界：'+text+'。'};
 const e=r?emitEvent(w,args):emitLedgerEvent(w,args);p.eventIds.push(e.id);
}
function currentTerms(w:World,p:ParcelPartition):string|null{
 const now=currentParcel(w,p.parent.parcelIndex);
 if(!now||now.ownerId!==p.parent.ownerId||!same(now,p.parent)||now.width!==p.parent.width||now.height!==p.parent.height||!same(parcelDoor(now),parcelDoor(p.parent)))return '原地界或原权利人已经变化';
 const current=terms(w,now);
 if(!current||current.titleId!==p.titleId||current.denominator!==p.denominator||JSON.stringify(current.holders)!==JSON.stringify(p.holders))return '原持有人、份额、成年资格或继承登记已经变化';
 return conflicts(w,p);
}
export function advancePartitions(w:World){
 for(const p of w.landRights?.partitions??[])if(['measuring','offered'].includes(p.status)&&p.until<=w.minute){p.status='expired';p.endedAt=w.minute;p.reason='三日实地办理期已过';fact(w,p,p.reason);}
}
function first(w:World,r:Resident,a:LandRightsAction){
 const s=currentParcel(w,a.parcelIndex!),v=s&&terms(w,s);
 if(!w.production?.jointTitles||!s||!v||!v.holders.some(h=>h.personId===r.id)||!locally(r,s,18)||!['x','y'].includes(a.axis??'')||typeof a.reverse!=='boolean')return null;
 const axis=a.axis!,size=axis==='x'?'width':'height';
 let blocks=layout(s,v.holders,v.denominator,axis,a.reverse);if(!blocks)return null;
 let fixtures=partitionFixtures(w,s,blocks);
 // When the fractional division would cut a house in two, measure the nearest whole-property alternative.
 if(typeof fixtures==='string'&&blocks.length===2){
  const original=blocks,planned=original[0][size];
  const cuts=Array.from({length:s[size]-1},(_,i)=>i+1).sort((a,b)=>Math.abs(a-planned)-Math.abs(b-planned)||a-b);
  for(const cut of cuts){
   const pair=[{...original[0],[size]:cut},{...original[1],[axis]:s[axis]+cut,[size]:s[size]-cut}];
   const kept=partitionFixtures(w,s,pair);if(typeof kept!=='string'){blocks=pair;fixtures=kept;break;}
  }
 }
 if(typeof fixtures==='string')return null;
 return {id:'candidate',parent:{...s},...v,proposer:r.id,axis:a.axis!,reverse:a.reverse,openedAt:w.minute,until:w.minute+3*DAY,measuredAt:null,endedAt:null,status:'measuring',reason:null,blocks,...(fixtures.length?{fixtures}:{}),readers:{},signatures:{},eventIds:[]} satisfies ParcelPartition;
}
export function partitionTarget(w:World,r:Resident,a:LandRightsAction):BoundaryTarget{
 const fail=(error:string)=>({target:r.at,duration:0,error});
 if(!w.production?.jointTitles||!adult(w,r))return fail('须由能自主决定的成年常住权利人本人办理分界');
 if(a.operation==='measurePartition'){
  const p=first(w,r,a);if(!p)return fail('须本人临近原地，份额已完整登记且能分出每人至少一格');
  const error=pendingPartition(w,p.parent.parcelIndex)?'原地已有待办分界':conflicts(w,p);
  return error?fail(error):surveyTarget(w,r,p.parent,false);
 }
 const p=lookup(w,a);if(!p||!p.holders.some(h=>h.personId===r.id)||!['measuring','offered'].includes(p.status)||p.until<=w.minute)return fail('无本人仍有效的原地分界案');
 if(a.operation==='finishMeasure')return p.proposer===r.id&&p.status==='measuring'?surveyTarget(w,r,p.parent,true,p.marks?.northwest):fail('须由原勘界人量到原地对角');
 const target=parcelDoor(p.parent);
 if(a.operation==='refusePartition')return r.id===p.proposer||Object.hasOwn(p.readers,r.id)?{target,duration:5}:fail('须本人先查阅实测方案');
 if(p.status!=='offered')return fail('原地两角尚未实测完毕');
 if(a.operation==='readPartition')return locally(r,target)||Object.hasOwn(p.readers,r.id)?{target,duration:5}:fail('须接近原址才能初次查见实测分配');
 if(!Object.hasOwn(p.readers,r.id))return fail('须本人先到界址查实际各块的面积、方位和具名归属');
 if(a.operation==='agreePartition')return Object.hasOwn(p.signatures,r.id)?fail('本人已经签过同一实测方案'):{target,duration:5};
 if(a.operation==='registerPartition'&&p.proposer===r.id&&p.holders.every(h=>Object.hasOwn(p.signatures,h.personId)))return {target,duration:10};
 return fail('须各具名权利人分别签完同一地界，再由原勘界人办理登记');
}
export function completePartition(w:World,r:Resident,a:LandRightsAction):string|null{
 const target=partitionTarget(w,r,a);if(target.error)return target.error;if(r.inside||!same(r.at,target.target))return '须本人实际到达所量原角或登记入口';
 const list=w.landRights!.partitions??=[];
 if(a.operation==='measurePartition'){
  const p:ParcelPartition=first(w,r,a)!;p.id='partition-'+(list.length+1);p.marks={northwest:{...r.at}};list.push(p);fact(w,p,r.name+'在西北角界址点（'+r.at.x+','+r.at.y+'）开始丈量，须走到对角核对边界',r);return null;
 }
 const p=lookup(w,a)!;
 if(a.operation==='refusePartition'){p.status='refused';p.reason=r.name+'拒绝或撤回这份分界';p.endedAt=w.minute;fact(w,p,p.reason,r);return null;}
 const checking=a.operation==='registerPartition'||a.operation==='finishMeasure',error=currentTerms(w,p)??(checking?routes(w,p,a.operation==='finishMeasure'):null);
 if(error){p.status='invalid';p.endedAt=w.minute;p.reason=error;fact(w,p,'原约停止，'+error,r);return error;}
 if(a.operation==='finishMeasure'){(p.marks??={}).southeast={...r.at};p.status='offered';p.measuredAt=w.minute;fact(w,p,r.name+'实达东南角界址点（'+r.at.x+','+r.at.y+'），共同边、外部入口及各人实得面积均已量明。'+allocations(w,p),r);}
 else if(a.operation==='readPartition'){p.readers[r.id]??=w.minute;fact(w,p,r.name+'实地读过 '+allocations(w,p),r);}
 else if(a.operation==='agreePartition'){p.signatures[r.id]=w.minute;fact(w,p,r.name+'同意本人权份与实得面积、方向及通路，无另计价款。'+allocations(w,p),r);}
 else{
  const n=(w.definitions['land/start@1'].data.parcels as unknown[]).length,used=list.flatMap(v=>v.status==='registered'?v.blocks.map(b=>b.parcelIndex!):[]);
  let index=Math.max(n-1,...used)+1;for(const b of p.blocks)b.parcelIndex=index++;
  const t=title(w,p.parent);if(t)t.partitionedBy=p.id;
  p.status='registered';p.endedAt=w.minute;fact(w,p,r.name+'据全体签名登记子地籍 '+p.blocks.map(b=>'#'+(b.parcelIndex!+1)).join('、')+'；原号留档。'+allocations(w,p),r);
 }
 return null;
}
export function partitionChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!w.production?.jointTitles||!adult(w,r))return [];
 const out:FormalOpportunity[]=[],add=(a:LandRightsAction,label:string)=>{if(!partitionTarget(w,r,a).error)out.push({id:'land.partition.'+a.operation+'.'+(a.partitionId??a.parcelIndex)+'.'+(a.axis??'')+String(a.reverse??''),label,action:a});};
 for(const parcel of currentParcels(w)){
  const v=terms(w,parcel);if(!v?.holders.some(h=>h.personId===r.id))continue;
  const door=parcelDoor(parcel);
  if(!locally(r,parcel,18)){out.push({id:'land.partition.visit.'+parcel.parcelIndex,label:'到本人登记的私地 #'+(parcel.parcelIndex+1)+' 入口核实界址和可能的分界安排',action:{type:'move',to:{...door}}});continue;}
  for(const axis of ['x','y'] as const)for(const reverse of v.holders.length===1?[false]:[false,true])add({type:'landRights',operation:'measurePartition',parcelIndex:parcel.parcelIndex,axis,reverse},'从原地西北角的可达界址点亲自丈量，拟'+(axis==='x'?'东西':'南北')+'分界'+(reverse?'（互换排列）':'')+'，实测全体签署后才登记');
 }
 for(const p of w.landRights?.partitions??[])if(p.holders.some(h=>h.personId===r.id)){
  for(const [operation,word] of [['finishMeasure','走到原址东南角的另一处界址点完成实测'],['readPartition','亲自看界'],['agreePartition','同意实测分配'],['refusePartition','拒绝或撤回分界'],['registerPartition','按全体实签登记新地籍']] as const){
   if(operation==='readPartition'&&Object.hasOwn(p.readers,r.id))continue;
   if(r.id!==p.proposer&&!Object.hasOwn(p.readers,r.id)&&!locally(r,parcelDoor(p.parent)))continue;
   add({type:'landRights',operation,partitionId:p.id},word+(operation==='readPartition'||operation==='finishMeasure'?'私地 #'+(p.parent.parcelIndex+1):'：'+allocations(w,p)));
  }
 }
 return out;
}
