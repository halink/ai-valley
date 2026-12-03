import {livingStationChild,underSix,needsStationCare,stationSignatures,stationGuardian,childAddress,canTakeStationChild,colocatedStationChild,readyStationRations,stationRationLots} from './station-dependent.js';
import {relieveFrontierThirst} from './frontier-seasons.js';
import type {FormalOpportunity,ModelDecision,Resident,World} from '../shared/types.js';
import type {StationHomeAction,StationHomeOperation,StationMember,StationTenancy} from '../shared/station-house.js';
import {residentBed} from '../shared/rooms.js';
import {knownAgeYears} from './time.js';
import {distance,same} from './navigation.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {movementRate} from './health.js';
import {canDepart,passableEntry,recordDeparture,stationDuration} from './migration.js';
import {visitorJourneyFood,visitorJourneyLocation} from './visitor-journey.js';
import type {VisitorJourney} from '../shared/visitor-journey.js';
import {physiology} from './physiology.js';
import {foodTransaction,foodValue} from './food.js';

const person=(w:World,id:string)=>w.residents.find(p=>p.id===id);
const contact=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const age=(w:World,p:Resident)=>knownAgeYears(p.bornAt,w.minute);
const capable=(p:Resident)=>p.status==='alive'&&p.health>0&&p.canDecide&&p.canExpress;
const ownAssent=(w:World,p:Resident)=>capable(p)&&(age(w,p)??-1)>=6;
const live=(w:World)=>w.stationHouse?.agreements.find(a=>!['declined','expired'].includes(a.status));
const member=(a:StationTenancy,p:Resident)=>a.members.find(m=>m.id===p.id);
const ordinary=(p:Resident)=>p.regionalLocation===undefined&&!p.inside;
const floor=(w:World,p:Resident)=>w.stationHouse?.beds.find(b=>b.resident===p.id);
function family(w:World,p:Resident){
 const h=w.stationHouse,b=w.buildings.find(b=>b.id===p.homeId);
 if(!h||!b||b.kind!=='home'||!b.residents.includes(p.id)||b.residents.length<2||b.residents.length>h.beds.length)return;
 const ids=new Set(b.residents),members:StationMember[]=[];
 for(const [bed,id] of b.residents.entries()){
  const r=person(w,id),years=r&&age(w,r);if(!r||years==null||r.status!=='alive'||r.health<=0||r.residency!=='resident'||r.homeId!==b.id)return;
  const small=underSix(w,r);
  if(small?members.some(m=>m.dependent):!capable(r)||years<6||movementRate(w,r)<=0)return;
  const oldBed=residentBed(w,r,b),guardians=years<18?r.guardianIds.filter(id=>person(w,id)?.status==='alive').sort():[];
  if(oldBed===null||years<18&&(r.refusesCare||!guardians.length||guardians.some(id=>!ids.has(id)||(age(w,person(w,id)!)??0)<18)))return;
  if(w.residents.some(c=>c.status==='alive'&&(age(w,c)??0)<18&&c.guardianIds.includes(id)&&!ids.has(c.id))||canDepart(w,r,undefined,ids))return;
  members.push({id,bed,oldBed,guardians,signed:null,ready:null,...(small?{dependent:{carrier:null,held:false}}:{})});
 }
 return {source:b,members};
}
function unchanged(w:World,a:StationTenancy){
 const p=person(w,a.members[0].id),f=p&&family(w,p);
 return !!f&&f.source.id===a.source&&f.members.length===a.members.length&&f.members.every((m,i)=>{
  const original=a.members[i];
  return m.id===original.id&&m.oldBed===original.oldBed&&!(m.dependent&&(!original.dependent||original.signed!==null))&&m.guardians.join(',')===original.guardians.join(',');
 });
}
function note(w:World,a:StationTenancy|undefined,people:Resident[],text:string,change?:'visit'|'depart'|'endVisit'|'settle'|'moveHome'){
 const r=people[0],h=w.stationHouse!,data={kind:change==='depart'||change==='endVisit'?'departure' as const:change?'arrival' as const:'action' as const,
  actors:people.map(p=>p.id),place:{...r.at},text,stationHome:{houseId:h.id,agreementId:a?.id,bed:floor(w,r)?.number},populationChange:change};
 const e=r.regionalLocation?emitLedgerEvent(w,{...data,regionalLocation:{...r.regionalLocation}}):emitEvent(w,data);
 if(r.regionalLocation)for(const p of people){if(!capable(p))continue;e.witnesses.push(p.id);p.memories.push({eventId:e.id,receivedAt:w.minute,source:'self',text});if(p.memories.length>80)p.memories.shift();}
 a?.facts.push({id:e.id,at:w.minute,text});return e;
}
function row(w:World,a:StationTenancy|undefined,op:StationHomeOperation,label:string):FormalOpportunity {
 const action:StationHomeAction={type:'stationHome',operation:op,houseId:w.stationHouse!.id,...(a?{agreementId:a.id}:{})};
 return {id:'station-home.'+op+'.'+(a?.id??action.houseId),action,label};
}
function atStation(w:World,a:StationTenancy,p:Resident){
 const h=w.stationHouse!,loc=p.regionalLocation,c=contact(w,p.id);
 return a.status==='atHome'&&p.residency==='outside'&&floor(w,p)&&c&&!c.journey&&c.origin===h.origin&&loc?.routeId===h.id&&loc.progress===loc.duration;
}
function livingMembers(w:World,a:StationTenancy){return a.members.filter(m=>person(w,m.id)?.status==='alive');}
function signedFamily(w:World,a:StationTenancy){
 const active=livingMembers(w,a);if(!active.length)return false;
 const ids=new Set(active.map(m=>m.id));
 if(w.residents.some(c=>c.status==='alive'&&(age(w,c)??0)<18&&c.guardianIds.some(id=>ids.has(id))&&!ids.has(c.id)))return false;
 return active.every(m=>{
  const p=person(w,m.id)!;
  if(!needsStationCare(w,m)&&(!ownAssent(w,p)||m.signed===null))return false;
  if((age(w,p)??0)>=18)return true;
  const guardians=m.guardians.filter(id=>person(w,id)?.status==='alive');
  return !p.refusesCare&&guardians.length>0&&guardians.join(',')===p.guardianIds.filter(id=>person(w,id)?.status==='alive').sort().join(',')&&guardians.every(id=>ids.has(id));
 });
}
export function stationOutsideControlled(w:World,p:Resident):boolean {
 const a=live(w);return !!a&&p.status==='alive'&&!!member(a,p)&&p.residency==='outside'&&(!!a.trip||!!atStation(w,a,p));
}
export function stationHomeChoices(w:World,p:Resident):FormalOpportunity[]{
 const h=w.stationHouse;if(!h||!capable(p))return [];
 const a=live(w),m=a&&member(a,p),child=a&&livingStationChild(w,a),holder=child?.dependent,out:FormalOpportunity[]=[];
 if(p.residency==='outside'){
  if(!a||!m||!stationOutsideControlled(w,p))return out;
  if(m.dependent&&!ownAssent(w,p))return out;
  if(holder?.feeding?.guardian===p.id){out.push(row(w,a,'stop','我停止这次尚未吃完的分餐，保留原行囊。'));return out;}
  if(m.mealDue!==undefined){out.push(row(w,a,'stop','本人中止尚未吃完的这份饭，食品仍在自己的背包。'));return out;}
  const childHere=child&&holder&&stationGuardian(w,a,child,p)&&colocatedStationChild(w,child,p);
  if(childHere&&(a.trip?.paused||atStation(w,a,p))&&(!holder.carrier||holder.carrier===p.id||!holder.held||!person(w,holder.carrier)||!stationGuardian(w,a,child!,person(w,holder.carrier)!))&&holder.carrier!==p.id)
   out.push(row(w,a,'takeChild','在原驿路停点或西厢，亲自接手按原约抱送在场幼儿。'));
  if(childHere&&holder?.carrier===p.id&&(a.trip?.paused&&a.trip.fedAt===undefined||atStation(w,a,p)&&(holder.fedAt===undefined||holder.fedAt+360<=w.minute))&&!holder.feeding&&!floor(w,p)?.rest&&!floor(w,person(w,child!.id)!)?.rest&&readyStationRations(w,p,5))out.push(row(w,a,'shareRations','我愿当面用本人两份原餐、两份清水，花五分钟和随行幼儿各实吃饮一份。'));
  if(childHere&&holder?.carrier===p.id&&atStation(w,a,p)&&!floor(w,person(w,child!.id)!)?.rest)out.push(row(w,a,'settleChild','把同行幼儿安顿在西厢原登记床位，实际睡60分钟。'));
  if(a.trip){
   if(!a.trip.paused)out.push(row(w,a,'keep','本人继续已经同意的原方向行程。'),row(w,a,'stop','本人要求全户在当前驿路位置停下。'));
   else{
    if((!a.trip.returnOnly||a.trip.returnOnly===a.trip.direction)&&m.vote!=='continue'&&!(a.trip.rationStop===a.trip.progress&&a.trip.fedAt===undefined&&a.trip.direction!==a.trip.from))out.push(row(w,a,'resume','本人同意从实际停点继续原方向，所有人须分别同意。'));
    if((!a.trip.returnOnly||a.trip.returnOnly!==a.trip.direction)&&m.vote!=='reverse'&&!(a.trip.rationStop===a.trip.progress&&a.trip.fedAt===undefined&&a.trip.direction===a.trip.from))out.push(row(w,a,'turnBack','本人要求从实际停点折返，所有人另行同意后出发。'));
   }
  }else{
   if(!floor(w,p)!.rest){
    out.push(row(w,a,'sleep','到本人登记的 '+(m.bed+1)+' 号床留宿60分钟，按本人体力与床上实睡时间恢复。'));
    if(m.ready===null)out.push(row(w,a,'visit','本人愿沿原路举家回访山谷，保留西厢本人床权。'));
    else out.push(row(w,a,'refuse','本人撤回尚未出发的本次回访，留在西厢。'));
   }else out.push(row(w,a,'stop','本人起床，结束余下的住宿时间。'));
  }
  if((a.trip?.paused||atStation(w,a,p)&&!floor(w,p)?.rest)&&visitorJourneyFood(w,p,'meal'))out.push(row(w,a,'eat','本人从随身原批次吃一份饭。'));
  return out;
 }
 if(!h.known.includes(p.id)&&(p.residency==='resident'||p.residency==='visitor'))out.push(row(w,undefined,'read','到谷口亲读西岭驿西厢三床招住牌，查明地点、容量与全户同行条件。'));
 if(!a){
  if(h.known.includes(p.id)&&(age(w,p)??0)>=18&&family(w,p)&&h.beds.every(b=>b.resident===null))out.push(row(w,undefined,'offer','回原宅向同住人提出西岭驿西厢三床共住约，逐人另签并在谷口会合。'));
 }else if(m&&a.status==='offered'&&w.minute<a.ends&&unchanged(w,a)){
  const b=w.buildings.find(b=>b.id===a.source)!;
  if(m.signed!==null||h.known.includes(p.id)||p.inside===b.id||distance(p.at,b.door)<=8){
   if(m.signed===null)out.push(row(w,a,'sign','本人到原宅阅全户名单、原床与西厢床号、同行监护人，亲自同意迁居。'));
   out.push(row(w,a,'refuse','本人回原宅拒绝或撤回这份全户申请，保留原住址。'));
   if(stationSignatures(w,a)&&(!child||!needsStationCare(w,child)||!child.guardians.includes(p.id)||holder?.held&&holder.carrier===p.id||child.guardians.some(id=>id!==p.id)))out.push(row(w,a,'meet','本人赴谷口会合，全员同时在场才走原驿路。'));
  }
 }else if(m&&a.status==='visiting'&&p.residency==='visitor'&&!canDepart(w,p,undefined,new Set(a.members.map(m=>m.id)))){
  out.push(row(w,a,'meet','本人到谷口与原同住人会合，沿实际驿路返回已有西厢床位。'));
 }
 if(a&&child&&m&&['offered','visiting'].includes(a.status)){
  if(canTakeStationChild(w,a,p,child)){
   const item=row(w,a,'takeChild','我亲自到原床或眼前位置抱起这名幼儿，再决定是否带往谷口。');
   (item.action as StationHomeAction).pickup=childAddress(w,a,p,child);out.push(item);
  }
  if(holder?.held&&holder.carrier===p.id){for(const o of out)if(o.action.type==='stationHome'&&o.action.operation==='meet')o.action.carriedChildId=child.id;}
  if(holder?.held&&holder.carrier===p.id)out.push(row(w,a,'putChildDown','我现在停止抱送，让幼儿留在我实际走到的位置。'));
 }

 return out;
}
function match(w:World,p:Resident,a:StationHomeAction){
 return stationHomeChoices(w,p).some(o=>{const x=o.action as StationHomeAction;return x.operation===a.operation&&x.houseId===a.houseId&&x.agreementId===a.agreementId&&x.carriedChildId===a.carriedChildId&&JSON.stringify(x.pickup)===JSON.stringify(a.pickup);});
}
export function stationTarget(w:World,p:Resident,a:StationHomeAction){
 if(p.residency==='outside'||!match(w,p,a))return {target:{...p.at},duration:1,error:'当前住址、本人床权或原件已变化'};
 if(a.operation==='takeChild')return a.pickup?{target:{...a.pickup.at},duration:1}:{target:{...p.at},duration:1,error:'没有可依据的原床地址或当面位置'};
 if(a.operation==='putChildDown')return {target:{...p.at},duration:0};
 const dest=['read','meet'].includes(a.operation)?w.map.entrance:w.buildings.find(b=>b.id===(live(w)?.source??p.homeId))?.door;
 return dest?{target:{...dest},duration:1}:{target:{...p.at},duration:1,error:'原宅已不存在'};
}
function clearReady(a:StationTenancy){for(const m of a.members){m.ready=null;delete m.vote;}}
function startTrip(w:World,a:StationTenancy,direction:'home'|'valley'){
 const h=w.stationHouse!,duration=stationDuration(w,h.origin),progress=direction==='home'?0:duration;
 a.trip={direction,from:direction==='home'?'valley':'home',lost:a.members.filter(m=>person(w,m.id)?.status==='dead').map(m=>m.id),duration,progress,paused:false,updated:w.minute};a.status='moving';clearReady(a);
 const child=livingStationChild(w,a);if(child&&needsStationCare(w,child)){a.trip.rationStop=duration/2;child.dependent!.held=true;}
 for(const m of livingMembers(w,a)){
  const p=person(w,m.id)!,was=p.residency;
  if(was!=='outside'){
   note(w,a,[p],p.name+'在谷口与已分别签署的同住人会合，向西岭驿启程。',was==='resident'?'depart':'endVisit');
   recordDeparture(w,p,!a.registered);p.residency='outside';
  }
  const c=contact(w,p.id)!;c.origin=h.origin;c.phase='travelling';
  const j:VisitorJourney={id:a.id+':'+p.id+':'+w.minute,routeId:a.id,origin:h.origin,duration,progress,direction,status:'travelling',stageRemaining:duration,updatedAt:w.minute,needsAt:w.minute,reason:null,eventIds:[]};
  c.journey={leftAt:w.minute,arriveAt:w.minute+duration,nextCheckAt:w.minute+duration,blocked:false,staged:j};p.activity=null;p.plan=null;p.decisionDue=w.minute+30;p.revision++;visitorJourneyLocation(p,j);
 }
 note(w,a,livingMembers(w,a).map(m=>person(w,m.id)!),direction==='home'?'全户实际进入西岭驿路。':'全户分别决定沿原驿路回访，西厢床权保留。');
}
export function stationCarryProblem(w:World,p:Resident,a:StationHomeAction){
 if(a.operation!=='meet'||!a.carriedChildId)return null;
 const ag=live(w),m=ag&&livingStationChild(w,ag);
 return ag&&m&&ag.id===a.agreementId&&m.id===a.carriedChildId&&m.dependent?.held&&m.dependent.carrier===p.id&&stationGuardian(w,ag,m,p)&&colocatedStationChild(w,m,p)?null:'原抱送已停止，幼儿留在最后实际位置';
}
export function completeStationHome(w:World,p:Resident,a:StationHomeAction):string|null {
 const t=stationTarget(w,p,a);if(t.error||!same(p.at,t.target)||!['putChildDown','takeChild'].includes(a.operation)&&!ordinary(p))return t.error??'须实际到约定地点';
 const h=w.stationHouse!,ag=live(w);
 if(a.operation==='read'){h.known.push(p.id);note(w,undefined,[p],p.name+'亲读谷口西岭驿三床招住牌，产权属西岭驿公舍。');}
 else if(a.operation==='offer'){
  const f=family(w,p)!;const agreement:StationTenancy={id:h.id+':'+(h.agreements.length+1),source:f.source.id,opened:w.minute,ends:w.minute+1440,status:'offered',members:f.members,facts:[]};
  h.agreements.push(agreement);note(w,agreement,[p],p.name+'在'+f.source.name+'提出全户搬到'+h.name+'。每位成人和可表达孩子须亲自阅约。');
 }else if(ag){
  const m=member(ag,p)!,young=livingStationChild(w,ag),d=young?.dependent;
  if(a.operation==='takeChild'&&young&&d){
   if(!canTakeStationChild(w,ag,p,young)||!colocatedStationChild(w,young,p))return '监护人尚未在已签原约下实际走到同一孩子身边';
   d.held=true;d.carrier=p.id;d.last={at:{...p.at},inside:p.inside,roomAt:p.roomAt?{...p.roomAt}:null};m.ready=null;young.ready=null;
   note(w,ag,[p,person(w,young.id)!],p.name+'实际抱起'+person(w,young.id)!.name+'，幼儿由原监护人照护，保留自己的床号。');return null;
  }
  if(a.operation==='putChildDown'&&young&&d){d.held=false;young.ready=null;m.ready=null;note(w,ag,[p,person(w,young.id)!],p.name+'停止本段抱送，幼儿留在眼下实际位置。');return null;}

  if(a.operation==='sign'){
   m.signed=w.minute;
   const e=note(w,ag,[p],p.name+'本人签署第'+(m.bed+1)+'床'+(ag.members.some(child=>child.guardians.includes(p.id))?'，本人同意实际同行照护'+ag.members.filter(child=>child.guardians.includes(p.id)).map(child=>person(w,child.id)!.name).join('、'):'')+(m.guardians.length?'，同意由'+m.guardians.map(id=>person(w,id)!.name).join('、')+'实际同行照护':'')+'。');
   if(m.dependent)m.dependent.assentEvent=e.id;
  }
  if(a.operation==='refuse'){ag.status='declined';if(d)d.held=false;note(w,ag,[p],p.name+'拒绝或撤回这份约定，各人原床均保留。');}
  if(a.operation==='meet'){
   if(young&&d?.carrier===p.id&&d.held&&colocatedStationChild(w,young,p))young.ready=w.minute;
   m.ready=w.minute;note(w,ag,[p],p.name+'实际到谷口等候，等候签名有效120分钟。');
   if(livingMembers(w,ag).every(m=>{const r=person(w,m.id),d=m.dependent;return m.ready!==null&&m.ready+120>w.minute&&r&&(d&&needsStationCare(w,m)?d.held&&d.carrier&&stationGuardian(w,ag,m,person(w,d.carrier)!)&&colocatedStationChild(w,m,person(w,d.carrier)!)&&readyStationRations(w,person(w,d.carrier)!,stationDuration(w,h.origin)):capable(r))&&ordinary(r)&&(!r.activity||r.activity.action.type==='stationHome'&&r.activity.action.operation==='meet')&&(!r.plan||r.plan.actions.every(x=>x.type==='stationHome'&&x.operation==='meet'))&&same(r.at,w.map.entrance);})&&signedFamily(w,ag)&&livingMembers(w,ag).every(m=>!canDepart(w,person(w,m.id)!,undefined,new Set(ag.members.map(x=>x.id))))&&passableEntry(w))startTrip(w,ag,'home');
  }
 }
 return null;
}
export function applyStationOutside(w:World,p:Resident,revision:number,d:ModelDecision){
 const a=d.actions[0],ag=live(w);
 if(!ag||p.residency!=='outside'||p.revision!==revision||d.actions.length!==1||a?.type!=='stationHome'||!match(w,p,a))return {ok:false,error:'本人不在这份驿舍原约的位置或当前状态已变'};
 const m=member(ag,p)!,b=floor(w,p),trip=ag.trip,child=livingStationChild(w,ag),dChild=child?.dependent;
 if(m.dependent&&m.signed===null&&ownAssent(w,p)&&['resume','turnBack','visit'].includes(a.operation)){
  m.signed=w.minute;
  m.dependent.assentEvent=note(w,ag,[p],p.name+'已满六岁并能独立表达，本人现在亲签并自行选择驿路方向。').id;
 }
 if(a.operation==='takeChild'&&child&&dChild){dChild.carrier=p.id;dChild.held=true;note(w,ag,[p,person(w,child.id)!],p.name+'在原停点亲自接手抱送'+person(w,child.id)!.name+'。');}
 if(a.operation==='shareRations'&&child&&dChild){const loc=p.regionalLocation!;dChild.feeding={guardian:p.id,began:w.minute,route:loc.routeId,progress:loc.progress};m.ready=null;delete m.vote;note(w,ag,[p,person(w,child.id)!],p.name+'在当下停点准备与随行幼儿各吃一份原餐、各喝一份水。');}
 if(a.operation==='settleChild'&&child){const q=person(w,child.id)!,bed=floor(w,q)!;bed.rest={began:w.minute,updated:w.minute,remaining:60};note(w,ag,[p,q],p.name+'将'+q.name+'安顿在西厢实际登记的第'+(bed.number+1)+'床。');}

 if(a.operation==='visit'){m.ready=w.minute;if(child&&dChild?.carrier===p.id&&stationGuardian(w,ag,child,p)&&colocatedStationChild(w,child,p)&&readyStationRations(w,p,stationDuration(w,w.stationHouse!.origin)))child.ready=w.minute;note(w,ag,[p],p.name+'在西厢本人同意举家回访。');
  if(livingMembers(w,ag).every(m=>m.ready!==null&&m.ready+120>w.minute&&atStation(w,ag,person(w,m.id)!)&&m.mealDue===undefined&&!floor(w,person(w,m.id)!)?.rest)&&!dChild?.feeding&&signedFamily(w,ag))startTrip(w,ag,'valley');}
 if(a.operation==='refuse'){clearReady(ag);note(w,ag,[p],p.name+'撤回未启程的本次回访。');}
 if(a.operation==='sleep'){m.ready=null;b!.rest={began:w.minute,updated:w.minute,remaining:60};note(w,ag,[p],p.name+'在西厢本人第'+(m.bed+1)+'床躺下。');}
 if(a.operation==='stop'){if(dChild?.feeding?.guardian===p.id){delete dChild.feeding;note(w,ag,[p],p.name+'停止这次尚未吃完的分餐，保留原行囊。');}else if(m.mealDue!==undefined){delete m.mealDue;note(w,ag,[p],p.name+'本人停止这一次进食，原份饭尚未扣用。');}else if(trip){trip.paused=true;clearReady(ag);note(w,ag,[p],p.name+'要求全户在驿路实地停下。');}else{delete b!.rest;note(w,ag,[p],p.name+'本人提前起床。');}}
 if(a.operation==='resume'||a.operation==='turnBack'){
  m.vote=a.operation==='resume'?'continue':'reverse';note(w,ag,[p],p.name+(m.vote==='continue'?'确认沿原方向续行。':'确认实地折返。'));
  if(livingMembers(w,ag).every(v=>{
   const carrier=v.dependent?.carrier;
   return v.mealDue===undefined&&(needsStationCare(w,v)?!!carrier&&stationGuardian(w,ag,v,person(w,carrier)!)&&colocatedStationChild(w,v,person(w,carrier)!):v.vote===m.vote);
  })&&!dChild?.feeding&&signedFamily(w,ag)){
   if(m.vote==='reverse')trip!.direction=trip!.direction==='home'?'valley':'home';
   trip!.paused=false;clearReady(ag);
  }
 }
 if(a.operation==='eat'){m.ready=null;delete m.vote;m.mealDue=w.minute+5;note(w,ag,[p],p.name+'在实际停点开始吃自己的随身饭，五分钟后核实食品。');}
 p.intention=d.intention.slice(0,160);p.lastDecisionAt=w.minute;p.decisionDue=w.minute+30;p.revision++;w.revision++;return {ok:true};
}
export function advanceStationHome(w:World,enter:(id:string)=>void,rescues:ReadonlySet<string>):Set<string>{
 const h=w.stationHouse,a=live(w),handled=new Set<string>();if(!h||!a)return handled;
 const active=livingMembers(w,a),people=active.map(m=>person(w,m.id)!);
 const dead=a.members.map(m=>person(w,m.id)).filter((p):p is Resident=>p?.status==='dead');
 for(const p of dead){
  const bed=floor(w,p);if(bed){bed.resident=null;delete bed.rest;note(w,a,[p],p.name+'去世，其西厢原床登记终止。');}
  const dependent=member(a,p)?.dependent;
  if(dependent){
   dependent.held=false;delete dependent.feeding;
   if(a.trip)delete a.trip.rationStop;
  }
 }
 if(!people.length){a.status='expired';delete a.trip;return handled;}
 const originalChild=livingStationChild(w,a),childPerson=originalChild&&person(w,originalChild.id);
 const walking=!!(childPerson&&ownAssent(w,childPerson)),infant=walking?undefined:originalChild;
 const childCare=infant?.dependent,feeding=childCare?.feeding;
 if(originalChild&&walking){
  originalChild.dependent!.held=false;delete originalChild.dependent!.feeding;
  if(a.trip)delete a.trip.rationStop;
 }
 if(a.status==='offered'&&(w.minute>=a.ends||!unchanged(w,a))){a.status='expired';if(childCare)childCare.held=false;note(w,a,[people[0]],'原申请到期或原住户、床位、监护条件已变化，本次申请关闭。');return handled;}
 if(infant&&childCare&&feeding){
  const guard=person(w,feeding.guardian),q=person(w,infant.id),loc=guard?.regionalLocation;
  if(!guard||!q||!stationGuardian(w,a,infant,guard)||childCare.carrier!==guard.id||!colocatedStationChild(w,infant,guard)||!loc||loc.routeId!==feeding.route||loc.progress!==feeding.progress||a.trip&&!a.trip.paused){
   delete childCare.feeding;if(guard)note(w,a,[guard],guard.name+'的分餐因当事人、许可或位置变化而停止，保留未用餐水。');
  }else if(w.minute>=feeding.began+5){
   delete childCare.feeding;
   if(readyStationRations(w,guard)){
    const lots=stationRationLots(w,guard),first=foodValue(w,'person:'+guard.id,'meal'),second=foodValue(w,'person:'+guard.id,'meal',2)-first;
    foodTransaction(w,()=>{guard.inventory.meal!-=2;guard.inventory.water!-=2;});guard.hunger=Math.max(0,guard.hunger-first);q.hunger=Math.max(0,q.hunger-second);
    relieveFrontierThirst(w,guard.id,1);relieveFrontierThirst(w,q.id,1);guard.revision++;q.revision++;childCare.fedAt=w.minute;
    if(a.trip)a.trip.fedAt=w.minute;const e=note(w,a,[guard,q],guard.name+'取自本人随身两份原餐和两份清水，与'+q.name+'当场各实吃喝一份。');
    (childCare.rations??=[]).push({id:e.id,at:w.minute,guardian:guard.id,route:loc.routeId,progress:loc.progress,lots,water:2});
   }else note(w,a,[guard],guard.name+'的原餐水已经不足，未扣行囊，仍在原地另议。');
  }
 }
 for(const m of a.members){
  if(m.ready!==null&&m.ready+120<=w.minute)m.ready=null;
  if(m.mealDue===undefined||m.mealDue>w.minute)continue;
  delete m.mealDue;const p=person(w,m.id)!;
  if(!capable(p)||!visitorJourneyFood(w,p,'meal')||!(atStation(w,a,p)||a.trip?.paused&&p.regionalLocation?.routeId===a.id))continue;
  const val=foodValue(w,'person:'+p.id,'meal');foodTransaction(w,()=>{p.inventory.meal!-=1;});
  p.hunger=Math.max(0,p.hunger-val);p.revision++;note(w,a,[p],p.name+'在实地吃完本人随身原批次的一份饭。');
 }
 if(a.status==='atHome'){
  for(const p of people){const b=floor(w,p);if(!b?.rest)continue;const rest=b.rest;
   if((!capable(p)&&p.id!==infant?.id)||p.status!=='alive'||!atStation(w,a,p)){delete b.rest;continue;}
   const slept=Math.max(0,Math.min(rest.remaining,w.minute-rest.updated));rest.updated=w.minute;rest.remaining-=slept;
   const rules=physiology(w,p);p.hunger=Math.min(100,p.hunger+slept*rules.hungerPerMinute);
   p.energy=Math.min(100,p.energy+slept*rules.sleepEnergy);
   if(p.hunger<rules.sleepFedThreshold)p.health=Math.min(100,p.health+slept*rules.sleepHealth);
   if(rest.remaining<=0){delete b.rest;note(w,a,[p],p.name+'在西厢本人第'+(b.number+1)+'床实际留宿60分钟。');p.decisionDue=w.minute;p.revision++;}
  }
 }
 const trip=a.trip;if(!trip)return handled;
 // The original signatures remain on the lease. A death stops the group and
 // only the surviving, co-located signers may elect to return to their departure point.
 for(const p of dead){
  handled.add(p.id);const c=contact(w,p.id),j=c?.journey?.staged;
  if(!c||j?.routeId!==a.id)continue;
  if(!trip.lost?.includes(p.id)){
   (trip.lost??=[]).push(p.id);trip.paused=true;trip.returnOnly=trip.from??(a.registered===undefined?'valley':trip.direction==='home'?'valley':'home');clearReady(a);
   j.status='interrupted';j.reason='本人在实际驿路原址离世';c.phase='home';c.futureAt=Number.MAX_SAFE_INTEGER;
   note(w,a,people,'同地同行的'+p.name+'去世，原行程停止。仍能同行的本人及现任监护人须各自确认，才能从实地返回出发处。');
  }
 }
 const stages=people.map(p=>contact(w,p.id)?.journey?.staged);
 for(const p of people)handled.add(p.id);
 const elapsed=Math.max(0,w.minute-trip.updated);trip.updated=w.minute;
 const child=infant,g=childCare?.carrier?person(w,childCare.carrier):undefined;
 const holding=!!(child&&g&&child.dependent!.held&&stationGuardian(w,a,child,g)&&colocatedStationChild(w,child,g));
 if(!signedFamily(w,a)||people.some(p=>p.regionalLocation?.routeId!==a.id||p.regionalLocation.origin!==h.origin||Math.abs(p.regionalLocation.progress-trip.progress)>1e-8)||stages.some(j=>!j||j.routeId!==a.id||Math.abs(j.progress-trip.progress)>1e-8)||(child&&!holding)||people.some(p=>rescues.has(p.id)||p.id!==child?.id&&movementRate(w,p)<=0)){
  if(!trip.paused){trip.paused=true;clearReady(a);note(w,a,[people.find(capable)??people[0]],'同行者状态、照护或身体条件改变，全户停在原驿路位置。');}
  return handled;
 }
 if(trip.paused)return handled;
 const before=trip.progress,distance=Math.min(...people.filter(p=>p.id!==child?.id).map(p=>movementRate(w,p)))*(child?.dependent?.held?0.75:1)*elapsed;
 trip.progress=Math.max(0,Math.min(trip.duration,trip.progress+(trip.direction==='home'?distance:-distance)));
 if(trip.rationStop!==undefined&&trip.fedAt===undefined&&before!==trip.rationStop&&(before-trip.rationStop)*(trip.progress-trip.rationStop)<=0){
  trip.progress=trip.rationStop;trip.paused=true;clearReady(a);
 }
 for(const [i,p]of people.entries()){const j=stages[i]!;j.progress=trip.progress;j.direction=trip.direction;j.updatedAt=w.minute;j.stageRemaining=trip.direction==='home'?trip.duration-trip.progress:trip.progress;visitorJourneyLocation(p,j);}
 if(trip.paused&&child&&g)note(w,a,[g,person(w,child.id)!],g.name+'抱送幼儿走到实际中途补给点，全户在此暂停。原监护人可取本人餐水供食，或在场各自决定折返。');
 if(trip.direction==='home'&&trip.progress===trip.duration){
  if(active.some(m=>!h.beds[m.bed]||h.beds[m.bed].resident!==null&&h.beds[m.bed].resident!==m.id)){trip.paused=true;clearReady(a);note(w,a,people,'到站查到原约床位已被他人占用，全户暂停办理并保留原床。');return handled;}
  if(child)child.dependent!.held=false;
  for(const [i,p]of people.entries()){
   const m=active[i],c=contact(w,p.id)!;const old=w.buildings.find(b=>b.id===a.source);
   if(a.registered===undefined&&old)old.residents=old.residents.filter(id=>id!==p.id);
   c.journey=null;c.phase='home';c.futureAt=w.minute+1440;p.homeId=null;p.regionalLocation={routeId:h.id,origin:h.origin,progress:trip.duration,duration:trip.duration};p.decisionDue=w.minute;p.revision++;
   h.beds[m.bed].resident=p.id;note(w,a,[p],p.name+'实际抵达'+h.origin+'，'+(a.registered===undefined?'登记':'返回')+h.name+'第'+(m.bed+1)+'床。',a.registered===undefined?'moveHome':undefined);
  }
  a.registered??=w.minute;a.status='atHome';delete a.trip;clearReady(a);
 }else if(trip.direction==='valley'&&trip.progress===0){
  if(!passableEntry(w)){trip.paused=true;clearReady(a);note(w,a,people,'全户已走到谷口，实际入口受阻，在原地等待另议。');return handled;}
  const returningBeforeTenancy=a.registered===undefined;if(child)child.dependent!.held=false;
  for(const p of people){
   enter(p.id);if(returningBeforeTenancy){p.residency='resident';p.homeId=a.source;note(w,a,[p],p.name+'实际折返，恢复原宅保留的床位。','settle');}
   else note(w,a,[p],p.name+'实到谷口回访，西厢原床权继续登记。');
  }
  a.status=returningBeforeTenancy?'declined':'visiting';delete a.trip;clearReady(a);
 }
 return handled;
}
