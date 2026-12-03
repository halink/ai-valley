import {annexReason,buildCabinAnnex,reachFamilyCabin,familyCabinChoices} from './basin-household.js';
import {familyIndoorPath,householdBed} from '../shared/basin-household.js';
import {finishBasinDeed,readBasinDeeds} from './basin-deeds.js';
import type {Action,Building,Inventory,Resident,World} from '../shared/types.js';
import {BASIN_HOME,CABIN_DEFINITION,cabinDoor,cabinLeg,cabinParts,cabinPosition,cabinTripPosition,cabinSite,cabinWork,type BasinHome,type BasinHomeAction,type CabinOperation,type CabinStage,type CabinTrip} from '../shared/basin-home.js';
import {canLeaveSouthGate,checkSouthGate,returnSouthGate,southGate,travelNeeds,witnessRegionalWork} from './basin-journey.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {physiology} from './physiology.js';
import {knownAgeYears} from './time.js';
import {mvpThirst} from './mvp-drinking.js';
import {distance,findPath,walkable} from './navigation.js';
import {basinWoodChoice} from './basin-wood.js';

const initial=():BasinHome=>({version:1,seen:{},ownerId:null,grantedAt:null,work:[],building:null,deliveredAt:null,declinedAt:null,move:null,trips:{}});
const stage=(op:CabinOperation):op is CabinStage=>op==='foundation'||op==='frame';
const ownsParts=(r:Resident,materials:Inventory)=>Object.entries(materials).every(([key,n])=>(r.inventory[key as keyof Inventory]??0)>=n!);
function moveSource(w:World,r:Resident):Building|undefined{
 const owned=w.buildings.find(b=>b.id===r.homeId&&b.residents.includes(r.id));
 if(!owned||w.residents.some(p=>p.status==='alive'&&p.guardianIds.includes(r.id)&&(knownAgeYears(p.bornAt,w.minute)??0)<18))return;
 return owned;
}
function restTravel(w:World,r:Resident){
 return !!w.mvpBasin&&r.residency==='resident'&&r.status==='alive'&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??0)>=(r.homeId===BASIN_HOME?6:18)&&r.hunger<80&&r.energy>12&&r.health>=35&&(mvpThirst(w,r)??0)<80;
}
function onSiteReason(w:World,r:Resident,op:CabinOperation):string|null{
 const h=w.mvpBasin?.house;
 if(op==='inspect')return null;
 if(op==='household')return '全户须按独立署名的约定从南口会合';
 if(op==='sleep')return h&&householdBed(h,r.id)!==null&&r.homeId===BASIN_HOME?null:'本人没有西坡床位';
 if(!h?.seen[r.id])return '须由本人先勘看西坡宅地';
 if(op==='claim')return h.ownerId?'现场已有登记权利人':r.skills.building<1?'申请这处自建宅地须能亲自施工':null;
 if(r.id!==h.ownerId)return '没有本处用地和住宅的权利';
 if(op==='annex')return annexReason(w,r,h);
 if(stage(op)){
  const row=h.work.find(e=>e.stage===op);
  if(h.building||row?.completedAt!=null||op==='frame'&&h.work[0]?.completedAt==null)return '所选工段尚未开放或已经交付';
  if(r.skills.building<1)return '动工须掌握一级建造技能';
  return row||ownsParts(r,cabinParts[op])?null:'本人没有这个工段所需的实物';
 }
 if(!h.building||h.building.condition<=0)return '西坡小屋尚未交付';
 if(h.households?.some(a=>a.status==='open'||a.status==='travel'))return '全户已有待办的合迁约，须由本人先处理';
 if(h.move||h.building.residents.length||!moveSource(w,r))return '新屋已有住户或原户籍与扶养关系不能独自迁出';
 return op==='decline'&&h.declinedAt!==null?'本人已保留原住址':null;
}
function knownReason(w:World,r:Resident,op:CabinOperation):string|null{
 if(op!=='claim')return onSiteReason(w,r,op);
 const sight=w.mvpBasin?.house?.seen[r.id];
 return sight?.ownerId===null&&r.skills.building>=1?null:'本人没有勘见可申请的空宅地或无法亲自施工';
}
export function basinHomeChoices(w:World,r:Resident):BasinHomeAction[]{
 if(!w.mvpBasin||!restTravel(w,r))return [];
 const qualify=canLeaveSouthGate(w,r),operations:CabinOperation[]=!qualify?['sleep']:['inspect','claim','foundation','frame','annex','move','decline','sleep'];
 return operations.filter(operation=>!knownReason(w,r,operation)).map(operation=>({type:'basinHome',operation}));
}
export function basinHomeReason(w:World,r:Resident,a:BasinHomeAction,gate=false):string|null{
 if(!Object.hasOwn(cabinWork,a.operation)||Object.keys(a).some(k=>!['type','operation'].includes(k)))return '宅地行动格式无效';
 if(a.operation==='sleep'?!restTravel(w,r):!canLeaveSouthGate(w,r))return '本人的身体或行程不允许出谷';
 return knownReason(w,r,a.operation)??checkSouthGate(w,r,gate);
}
export function startBasinHome(w:World,r:Resident,a:BasinHomeAction):string|null{
 const error=basinHomeReason(w,r,a,true);if(error)return error;
 if(r.regionalLocation)return '本人已有未完行程';
 const h=w.mvpBasin!.house??=initial(),op=a.operation;
 const work=cabinWork[op]+(op==='sleep'?2*(familyIndoorPath(householdBed(h,r.id)??0).length-3):0)-(op==='annex'?(h.annex?.worked??0):stage(op)?(h.work.find(e=>e.stage===op)?.minutes??0):0);
 h.trips[r.id]={operation:op,...(op==='sleep'?{bed:householdBed(h,r.id)??0}:{}),at:cabinPosition(0,work),elapsed:0,startedAt:w.minute,work,settled:false,paid:false};
 emitEvent(w,{kind:'action',actors:[r.id],place:{...southGate},text:r.name+'从旧谷南口步行去西坡宅地。'});
 r.residency='outside';r.regionalLocation={routeId:BASIN_HOME,origin:'南口西坡',progress:0,duration:cabinLeg*2+work};return null;
}
function record(w:World,r:Resident,t:CabinTrip,phase:'observed'|'claimed'|'supplied'|'completed'|'declined'|'moved'|'rested'|'failed',text:string,materials?:Inventory){
 const h=w.mvpBasin!.house!;
 const e=emitLedgerEvent(w,{kind:phase==='moved'?'arrival':phase==='rested'||phase==='observed'?'action':'construction',
  ...(phase==='moved'?{populationChange:'moveHome' as const}:{}),actors:[r.id],place:{...southGate},regionalLocation:{...r.regionalLocation!},
  basinHome:{buildingId:BASIN_HOME,at:{...cabinDoor},operation:t.operation,phase,...(materials?{materials:{...materials}}:{}),...(phase==='moved'?{oldHomeId:h.move!.oldHomeId}:{})},text:r.name+'在流域西坡 (362,249) '+text+'。'});
 witnessRegionalWork(w,r,e);
}
function build(w:World,r:Resident,h:BasinHome,t:CabinTrip,op:CabinStage,dt:number){
 let row=h.work.find(e=>e.stage===op);
 if(!row){
  if(onSiteReason(w,r,op))return;
  const cost=cabinParts[op];
  for(const [item,quantity] of Object.entries(cost))r.inventory[item as keyof Inventory]!-=quantity!;
  row={stage:op,actorId:r.id,at:w.minute,materials:{...cost},minutes:0,completedAt:null};h.work.push(row);
  record(w,r,t,'supplied',op==='foundation'?'在西坡地基投入2木材、2石料':'为梁架和覆盖投入4木材',cost);
 }
 t.paid=true;row.minutes=Math.min(cabinWork[op],row.minutes+dt);
 if(row.minutes!==cabinWork[op]||row.completedAt!==null)return;
 row.completedAt=w.minute;
 if(op==='foundation'){record(w,r,t,'completed','完成了25分钟的基础工段');return;}
 const {x,y,width,height}=cabinSite;
 h.building={id:BASIN_HOME,definition:CABIN_DEFINITION,kind:'home',name:'南口西坡小屋',at:{x,y},width,height,door:{...cabinDoor},ownerId:r.id,residents:[],capacity:1,condition:100};
 h.deliveredAt=w.minute;record(w,r,t,'completed','完成了45分钟的梁架、屋顶和单人床，交付西坡小屋');
}
function complete(w:World,r:Resident,h:BasinHome,t:CabinTrip){
 const op=t.operation;
 if(op==='household')return;
 if(op==='annex'){record(w,r,t,h.annex?.completed!=null?'completed':'failed',h.annex?.completed!=null?'在原址西侧完成寝间，两张新增床已可用':'未完成寝间，已投入材料工时留在原址');return;}
 if(stage(op)){if(h.work.find(e=>e.stage===op)?.completedAt==null)record(w,r,t,'failed','未能完成本工段，现场已有材料与工时保留');return;}
 const error=onSiteReason(w,r,op);
 if(error){record(w,r,t,'failed',error);h.seen[r.id]={at:w.minute,ownerId:h.ownerId};return;}
 if(op==='inspect'){
  if(r.activity?.action.type==='basinDeed')finishBasinDeed(w,r,r.activity.action);else readBasinDeeds(w,r,'cabin');
  record(w,r,t,'observed',h.ownerId?'现场已登记用地，记下当前状态':'勘查了空草地和与南口干道相通的宅门进路');
 }
 if(op==='claim'){
  h.ownerId=r.id;h.grantedAt=w.minute;
  w.definitions[CABIN_DEFINITION]??={id:'building/basin-cabin',version:1,kind:'building',dependencies:['action/routine@1'],cost:{wood:6,stone:2},minutes:70,data:{width:4,height:3,capacity:1}};
  record(w,r,t,'claimed','登记取得这块空地，建设用料和劳动由本人承担');
 }else if(op==='decline'){
  h.declinedAt=w.minute;record(w,r,t,'declined','选择保留原住址和空置新屋');
 }else if(op==='move'){
  const old=moveSource(w,r)!;
  old.residents=old.residents.filter(id=>id!==r.id);
  if(w.rooms?.beds[old.id])delete w.rooms.beds[old.id][r.id];
  h.move={residentId:r.id,oldHomeId:old.id,at:w.minute};h.building!.residents=[r.id];r.homeId=BASIN_HOME;
  if(!r.knownBuildings.includes(BASIN_HOME))r.knownBuildings.push(BASIN_HOME);
  record(w,r,t,'moved','本人选择迁出「'+old.name+'」，到新屋入住一人床。旧宅产权及各处原物照旧');
 }else if(op==='sleep')record(w,r,t,'rested','在自己新屋的床上休息了120分钟，依出发时的安排回谷');
 h.seen[r.id]={at:w.minute,ownerId:h.ownerId};
}
export function advanceBasinHome(w:World,r:Resident,minutes:number):boolean{
 const h=w.mvpBasin?.house,t=h?.trips[r.id];
 if(!h||!t||r.status!=='alive'||r.regionalLocation?.routeId!==BASIN_HOME)return false;
 const old=t.elapsed,total=2*cabinLeg+t.work;t.elapsed=Math.min(total,old+minutes);t.at=cabinTripPosition(t);
 r.regionalLocation.progress=t.elapsed;
 if(!travelNeeds(w,r,minutes))return true;
 const onsite=Math.max(0,Math.min(t.elapsed,cabinLeg+t.work)-Math.max(old,cabinLeg));
 if(onsite>0&&!t.settled){
  if(t.operation==='annex')buildCabinAnnex(w,r,h,t,onsite);
  else if(t.operation==='household')reachFamilyCabin(w,h,t);
  else if(stage(t.operation))build(w,r,h,t,t.operation,onsite);
  else if(t.operation==='sleep'&&!onSiteReason(w,r,t.operation)){
   const approach=familyIndoorPath(t.bed??0).length;
   const rest=Math.max(0,Math.min(t.elapsed,cabinLeg+t.work-approach)-Math.max(old,cabinLeg+approach)),body=physiology(w,r);
   r.energy=Math.min(100,r.energy+rest*(body.sleepEnergy+body.energyPerMinute));if(r.hunger<body.sleepFedThreshold)r.health=Math.min(100,r.health+rest*body.sleepHealth);
  }
 }
 if(!t.settled&&t.elapsed>=cabinLeg+t.work){complete(w,r,h,t);t.settled=true;}
 if(t.elapsed===total&&walkable(w,southGate)){delete h.trips[r.id];returnSouthGate(w,r,'');}
 return true;
}
export function chooseBasinHomeRule(w:World,r:Resident):{action:Action;reason:string}|null{
 if(!w.mvpBasin||!findPath(w,r.at,southGate))return null;
 const h=w.mvpBasin.house,choices=basinHomeChoices(w,r);
 const family=familyCabinChoices(w,r);
 const next=family.find(c=>c.action.operation==='depart')??family.find(c=>c.action.operation==='sign'&&(r.traits.some(t=>t.includes('共同生活'))||w.residents.some(p=>p.guardianIds.includes(r.id))||r.guardianIds.length))??family.find(c=>c.action.operation==='propose'&&c.action.sourceId===(r.homeId===BASIN_HOME?h?.move?.oldHomeId:r.homeId)&&(!h?.households?.length||w.minute-h.households[h.households.length-1].offered>1440&&!h.households.some(a=>a.status==='refused')));
 if(next)return {action:next.action,reason:'本人决定'+next.label};
 if(h?.building&&h.ownerId===r.id&&r.traits.some(t=>t.includes('共同生活'))){const extend=choices.find(c=>c.operation==='annex');if(extend)return {action:extend,reason:'同住的家人需要分床，亲自投入木石增建西寝间'};}
 const rest=r.energy<70&&choices.find(a=>a.operation==='sleep');
 if(rest)return {action:rest,reason:'回本人已经迁入的西坡小屋睡在自己的床上，再回谷办事'};
 if(!r.traits.includes('重视独立生活'))return null;
 if(h?.ownerId===r.id&&!h.building&&canLeaveSouthGate(w,r)){
  const next=h.work[0]?.completedAt!=null?'frame':'foundation';
  if(!h.work.some(e=>e.stage===next))for(const [item,n] of Object.entries(cabinParts[next])){
   const missing=n!-(r.inventory[item as keyof Inventory]??0);
   if(missing<=0)continue;
   const candidates=w.resources.filter(s=>s.kind===(item==='stone'?'rock':'tree')&&s.amount>=1&&r.knownResources.includes(s.id)).sort((a,b)=>distance(r.at,a.at)-distance(r.at,b.at));
   const source=candidates.find(s=>findPath(w,r.at,s.at,true)!==null);
   if(source)return {action:{type:'gather',resourceId:source.id,quantity:Math.min(3,missing,Math.floor(source.amount))},reason:'前往本人认识的料源，备齐西坡当前工段的实料'};
   if(item==='wood'){const action=basinWoodChoice(w,r);if(action)return {action,reason:'从南口踏查或采集西坡工段所缺的木料'};}
  }
 }
 for(const op of ['sleep','frame','foundation','claim','move','inspect'] as const){
  if(op==='sleep'&&r.energy>=70||op==='inspect'&&h?.seen[r.id]||op==='move'&&h?.declinedAt!=null)continue;
  const action=choices.find(a=>a.operation===op);if(action)return {action,reason:op==='sleep'?'回本人已迁入的西坡小屋实睡后回谷':'本人重视独立居住，决定去西坡'+{inspect:'勘看空地',claim:'登记用地',foundation:'做地基',frame:'搭梁交付',move:'迁入自己的单人屋'}[op]};
 }
 return null;
}
