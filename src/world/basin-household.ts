import {BASIN_HOME,cabinDoor,cabinLeg,cabinPosition,cabinWork,cabinTripPosition,type BasinHome,type CabinTrip} from '../shared/basin-home.js';
import {annexMinutes,annexParts,expandedCabin,familyBeds,type BasinFamilyAction,type CabinAgreement,type CabinMember} from '../shared/basin-household.js';
import type {Resident,World} from '../shared/types.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance,same} from './navigation.js';
import {knownAgeYears} from './time.js';
import {southGate,checkSouthGate,witnessRegionalWork} from './basin-journey.js';
import {residentBed} from '../shared/rooms.js';
import {mvpThirst} from './mvp-drinking.js';

const age=(w:World,p:Resident)=>knownAgeYears(p.bornAt,w.minute);
const person=(w:World,id:string)=>w.residents.find(p=>p.id===id);
const pending=(h:BasinHome)=>h.households?.find(a=>a.status==='open'||a.status==='travel');
const fit=(w:World,p:Resident)=>p.status==='alive'&&p.canDecide&&p.canExpress&&p.hunger<65&&p.energy>40&&p.health>=55&&(mvpThirst(w,p)??0)<65;
function candidates(w:World,h:BasinHome,sourceId?:string):{source:string;members:CabinMember[]}|null{
 const owner=h.ownerId&&person(w,h.ownerId);
 if(!owner||owner.status!=='alive'||(age(w,owner)??0)<18||!h.building||h.annex?.completed==null)return null;
 const old=w.buildings.find(b=>b.id===(sourceId??(owner.homeId===BASIN_HOME?h.move?.oldHomeId:owner.homeId)));
 if(!old||(!old.residents.includes(owner.id)&&owner.homeId!==BASIN_HOME)||h.building.residents.some(id=>id!==owner.id))return null;
 const members:CabinMember[]=[],ids=[owner.id,...old.residents.filter(id=>id!==owner.id)];
 if(ids.length<2||ids.length>h.building.capacity||new Set(ids).size!==ids.length)return null;
 for(const [bed,id] of ids.entries()){
  const r=person(w,id);if(!r||r.status!=='alive'||!r.canDecide||!r.canExpress||(age(w,r)??0)<6)return null;
  if(r.homeId!==old.id&&!(id===owner.id&&r.homeId===BASIN_HOME))return null;
  const guardians=age(w,r)!<18?r.guardianIds.filter(id=>person(w,id)?.status==='alive').sort():[];
  if(age(w,r)!<18&&(!guardians.length||guardians.some(id=>!ids.includes(id)||(age(w,person(w,id)!)??0)<18)))return null;
  if(w.residents.some(child=>child.status==='alive'&&(age(w,child)??0)<18&&child.guardianIds.includes(id)&&!ids.includes(child.id)))return null;
  const oldBed=r.homeId===BASIN_HOME?null:residentBed(w,r,old);
  if(r.homeId!==BASIN_HOME&&oldBed===null)return null;
  members.push({id,bed,oldBed,guardians,signed:null,ready:null});
 }
 return {source:old.id,members};
}
function unchanged(w:World,h:BasinHome,a:CabinAgreement):boolean{
 const now=candidates(w,h,a.source);
 return !!now&&a.owner===h.ownerId&&a.source===now.source&&a.members.length===now.members.length&&now.members.every((m,i)=>m.id===a.members[i].id&&m.oldBed===a.members[i].oldBed&&m.guardians.join('|')===a.members[i].guardians.join('|'));
}
function note(w:World,r:Resident,a:CabinAgreement,text:string,regional=false,relocated=true){
 const data={kind:'arrival' as const,actors:[r.id],place:{...r.at},basinFamily:{agreementId:a.id,buildingId:BASIN_HOME,...(regional?{at:{...cabinDoor}}:{})},text:r.name+text+'。'};
 if(regional){const e=emitLedgerEvent(w,{...data,regionalLocation:{...r.regionalLocation!},...(relocated?{populationChange:'moveHome' as const}:{})});witnessRegionalWork(w,r,e);}
 else emitEvent(w,data);
}
function close(w:World,a:CabinAgreement,reason:string,status:'failed'|'refused'='failed'){
 a.status=status;a.reason=reason;a.closed=w.minute;
}
export function familyCabinChoices(w:World,r:Resident):{action:BasinFamilyAction;label:string}[]{
 const h=w.mvpBasin?.house;if(!h||!fit(w,r)||r.residency!=='resident')return [];
 const a=pending(h),out:{action:BasinFamilyAction;label:string}[]=[];
 if(!a){
  if(h.ownerId===r.id)for(const source of w.buildings){
   const own=source.id===(r.homeId===BASIN_HOME?h.move?.oldHomeId:r.homeId);
   const visit=r.homeId===BASIN_HOME&&source.residents.length>=2&&r.knownBuildings.includes(source.id)&&distance(r.at,source.door)<=10&&source.residents.some(id=>r.knownPeople.includes(id));
   if((own||visit)&&candidates(w,h,source.id))out.push({action:{type:'basinFamily',operation:'propose',sourceId:source.id},label:'到'+source.name+'门前提出全户同迁西坡，逐人写明两宅床位；各人须另行亲签'});
  }
  return out;
 }
 if(a.status!=='open'||w.minute>=a.ends)return out;
 const m=a.members.find(m=>m.id===r.id),old=w.buildings.find(b=>b.id===a.source);
 if(!m||!old||m.signed===null&&(distance(r.at,old.door)>10||r.inside!==null&&r.inside!==old.id))return out;
 const add=(operation:BasinFamilyAction['operation'],label:string)=>out.push({action:{type:'basinFamily',operation,agreementId:a.id},label});
 if(m.signed===null)add('sign','本人到原宅门前阅读全户名单、监护及床号，亲自同意');
 add('decline','本人到原宅门前拒绝或撤回本次全户合迁');
 if(a.members.every(m=>m.signed!==null))add('depart','本人赴南口会合，等全家到齐后步行入宅，再回谷办事');
 return out;
}
export function familyCabinTarget(w:World,r:Resident,action:BasinFamilyAction){
 const h=w.mvpBasin?.house,a=h&&pending(h);
 const fail=(error:string)=>({target:{...r.at},duration:0,error});
 if(Object.keys(action).sort().join(',')!==(action.operation==='propose'?'operation,sourceId,type':'agreementId,operation,type'))return fail('合迁行动须引用原件与指定住址');
 if(!h||!familyCabinChoices(w,r).some(c=>c.action.operation===action.operation&&c.action.agreementId===action.agreementId&&c.action.sourceId===action.sourceId))return fail('本人尚无这份原宅合迁约、签署或出发条件');
 if(a&&!unchanged(w,h,a))return fail('原家庭、监护、床位或产权已变化');
 const source=w.buildings.find(b=>b.id===(a?.source??action.sourceId));
 if(!source)return fail('找不到原住址');
 return {target:{...(action.operation==='depart'?southGate:source.door)},duration:action.operation==='depart'?1:5,error:undefined};
}
export function handleFamilyCabin(w:World,r:Resident,action:BasinFamilyAction):string|null{
 const target=familyCabinTarget(w,r,action);
 if(target.error||!same(target.target,r.at)||r.inside!==null)return target.error??'须本人走到约定地址';
 const h=w.mvpBasin!.house!;
 if(action.operation==='propose'){
  const {source,members}=candidates(w,h,action.sourceId)!;const list=h.households??=[];
  const a:CabinAgreement={id:w.id+':cabin-family:'+(list.length+1),source,owner:r.id,members,offered:w.minute,ends:w.minute+1440,status:'open'};
  list.push(a);note(w,r,a,'在原宅留下逐人列床的全户合迁提案，须在一日内另行亲签');return null;
 }
 const a=pending(h)!,m=a.members.find(m=>m.id===r.id)!;
 if(action.operation==='decline'){close(w,a,r.name+'亲自拒绝或撤回','refused');note(w,r,a,'亲自拒绝或撤回全户合迁，家人均保留原址');return null;}
 if(action.operation==='sign'){m.signed=w.minute;note(w,r,a,'在原宅亲自同意本人使用西坡第'+(m.bed+1)+'床，须全员到达才变更住址');return null;}
 if(checkSouthGate(w,r,true))return '南口已无法通行';
 if(m.ready===null){m.ready=w.minute;note(w,r,a,'亲自到南口等候同户成员');}
 if(!a.members.every(m=>{const p=person(w,m.id);return m.ready!==null&&p&&fit(w,p)&&same(p.at,southGate)&&p.inside===null&&p.activity?.action.type==='basinFamily'&&p.activity.action.operation==='depart'&&p.activity.action.agreementId===a.id;})){
  r.activity!.remaining=1;return null;
 }
 a.status='travel';a.started=w.minute;
 for(const m of a.members){
  const p=person(w,m.id)!,work=cabinWork.household;
  h.trips[p.id]={operation:'household',bed:m.bed,agreementId:a.id,at:cabinPosition(0,work),elapsed:0,startedAt:w.minute,work,settled:false,paid:false};
  p.residency='outside';p.regionalLocation={routeId:BASIN_HOME,origin:'西坡全户合迁',progress:0,duration:cabinLeg*2+work};
 }
 return null;
}
export function advanceCabinAgreement(w:World){
 const h=w.mvpBasin?.house,a=h&&pending(h);if(!h||!a)return;
 if(!unchanged(w,h,a)||w.minute>=a.ends||a.members.some(m=>{const p=person(w,m.id);return !p||p.status!=='alive'||m.ready!==null&&(a.status==='open'&&!fit(w,p)||a.status==='open'&&w.minute-m.ready>120);}))
  close(w,a,'原条件变化、健康不宜或会合逾时，原床保留');
}
export function reachFamilyCabin(w:World,h:BasinHome,t:CabinTrip):void{
 const a=h.households?.find(a=>a.id===t.agreementId);
 if(a?.status!=='travel')return;
 if(!unchanged(w,h,a)){close(w,a,'家庭名单或产权在途中改变');return;}
 if(!a.members.every(m=>{const trip=h.trips[m.id];return trip&&trip.agreementId===a.id&&same(cabinTripPosition(trip),familyBeds[m.bed]);}))return;
 const old=w.buildings.find(b=>b.id===a.source)!;
 for(const m of a.members){
  const p=person(w,m.id)!;
  if(m.oldBed!==null){old.residents=old.residents.filter(id=>id!==p.id);if(w.rooms?.beds[old.id])delete w.rooms.beds[old.id][p.id];}
  p.homeId=BASIN_HOME;if(!p.knownBuildings.includes(BASIN_HOME))p.knownBuildings.push(BASIN_HOME);
  note(w,p,a,m.oldBed===null?'实际陪同家人到达，保留西坡原有第'+(m.bed+1)+'床':'实际走到西坡第'+(m.bed+1)+'床，原住 '+old.name+'，已登记全户合迁',true,m.oldBed!==null);
 }
 h.building!.residents=a.members.map(m=>m.id);
 h.move??={residentId:a.owner,oldHomeId:old.id,at:w.minute};a.status='arrived';a.closed=w.minute;
}
export function annexReason(w:World,r:Resident,h:BasinHome):string|null{
 if(!h.building||h.ownerId!==r.id||r.skills.building<1||h.annex?.completed!=null)return '须由原宅权利人在已交付的原址增设寝间';
 if(w.mvpBasin?.deeds?.offers.some(o=>o.parcel==='cabin'&&o.status==='open'&&o.ends>w.minute))return '宅地仍有权属要约';
 return h.annex||(r.inventory.wood??0)>=4&&(r.inventory.stone??0)>=2?null:'西寝间须自备四木、二石与四十五分钟劳动';
}
export function buildCabinAnnex(w:World,r:Resident,h:BasinHome,t:CabinTrip,dt:number){
 if(annexReason(w,r,h))return;
 if(!h.annex){r.inventory.wood!-=4;r.inventory.stone!-=2;h.annex={actorId:r.id,at:w.minute,materials:{...annexParts},worked:0,completed:null};}
 t.paid=true;h.annex.worked=Math.min(annexMinutes,h.annex.worked+dt);
 if(h.annex.worked!==annexMinutes)return;
 h.annex.completed=w.minute;
 const b=h.building!;b.at.x=358;b.width=6;b.capacity=3;b.definition=expandedCabin;
 w.definitions[expandedCabin]??={id:'building/basin-cabin',version:2,kind:'building',dependencies:['building/basin-cabin@1'],cost:{wood:10,stone:4},minutes:115,data:{width:6,height:3,capacity:3}};
}
