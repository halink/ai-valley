import type {FrontierDisaster} from '../shared/frontier-hazards.js';
import {disasterContains} from '../shared/frontier-hazards.js';
import {familyPassenger,travellingFamily} from '../shared/family-relocation.js';
import {newbornInArms} from '../shared/pregnancy-preparation.js';
import type {InfrastructureAsset} from '../shared/infrastructure.js';
import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import type {WaterRescue,WaterRescueAction,WaterRescueFact} from '../shared/water-rescue.js';
import {emitEvent} from './events.js';
import {aboardFerry} from './ferry.js';
import {activeCases,movementRate} from './health.js';
import {recordDeath} from './life.js';
import {passenger} from './medical-transport.js';
import {distance,same,walkable} from './navigation.js';
import {canSeeOutdoorPoint,validPoint} from './outdoor-observation.js';
import {knownAgeYears} from './time.js';
import {groundLevel} from './watershed.js';

const driftMinutes=8;
const neighbours=(at:Vec)=>[{x:at.x,y:at.y+1},{x:at.x-1,y:at.y},{x:at.x+1,y:at.y},{x:at.x,y:at.y-1}];
const incident=(w:World,id:string)=>w.frontierHazards?.waterRescues?.find(c=>c.id===id);
const person=(w:World,id:string|undefined)=>w.residents.find(r=>r.id===id);
const onWater=(w:World,p:Vec)=>validPoint(w,p)&&w.map.tiles[p.y*w.map.width+p.x]==='water';
const local=(r:Resident)=>r.status==='alive'&&r.residency!=='outside'&&!r.regionalLocation&&!r.inside&&!r.roomAt;
const independent=(w:World,r:Resident)=>local(r)&&!aboardFerry(w,r.id)&&!passenger(w,r.id)&&!familyPassenger(w,r.id)&&!travellingFamily(w,r.id)&&!newbornInArms(w,r.id);
const adult=(w:World,r:Resident)=>(knownAgeYears(r.bornAt,w.minute)??0)>=18;
const capable=(r:Resident)=>r.canDecide&&r.canExpress&&r.health>0;
export const immersed=(w:World,id:string)=>w.frontierHazards?.waterRescues?.find(c=>c.personId===id&&c.status==='immersed');
export const waterBody=(w:World,id:string)=>w.frontierHazards?.waterRescues?.some(c=>c.personId===id&&c.status==='dead')??false;
export const retainedWaterSite=(w:World,at:Vec)=>w.frontierHazards?.waterRescues?.some(c=>c.status!=='landed'&&same(c.at,at))??false;

function fact(w:World,c:WaterRescue,p:Resident,phase:WaterRescueFact['phase'],text:string,helper?:Resident,from?:Vec){
 const witnesses=w.residents.filter(r=>r.id===p.id||r.id===helper?.id||!immersed(w,r.id)&&canSeeOutdoorPoint(w,r,p.at,6)).map(r=>r.id);
 const e=emitEvent(w,{kind:phase==='pulled'?'care':'hazard',actors:[p.id,...(helper?[helper.id]:[])],place:{...p.at},roomId:null,witnesses,
  hazardFact:{disasterId:c.disasterId,phase:phase==='climbed'||phase==='pulled'?'retreat':'injury',targetId:p.id},
  waterRescue:{incidentId:c.id,phase,personId:p.id,...(from?{from:{...from}}:{})},text});
 c.eventIds.push(e.id);return e.id;
}

/** Only the wave that actually disabled this specific floor may open an immersion record. */
export function loseDockFloor(w:World,d:FrontierDisaster,dock:InfrastructureAsset,damageEventId:string,newlyCovered:(at:Vec)=>boolean,stop?:(r:Resident,reason:string)=>void){
 if(w.frontierSeasons?.worldId!==w.id||w.scenario!=='frontier'||d.kind!=='flashFlood'||d.phase!=='active'||!d.wave||dock.kind!=='dock'||dock.condition!==0)return;
 const lost=dock.tiles.filter(t=>t.before==='water'&&newlyCovered(t.at)&&w.map.tiles[t.at.y*w.map.width+t.at.x]===t.after);
 if(!lost.length)return;
 const tiles=w.map.tiles.slice();
 for(const t of lost)tiles[t.at.y*w.map.width+t.at.x]='water';
 w.map={...w.map,tiles};
 const rows=w.frontierHazards!.waterRescues??=[];
 for(const p of w.residents){
  if(!independent(w,p)||immersed(w,p.id)||!lost.some(t=>same(t.at,p.at)))continue;
  const c:WaterRescue={id:`immersion:${damageEventId}:${p.id}`,personId:p.id,disasterId:d.id,dockId:dock.id,damageEventId,enteredAt:{...p.at},at:{...p.at},
   status:'immersed',startedAt:w.minute,lastAt:w.minute,nextDriftAt:w.minute+driftMinutes,eventIds:[]};
  rows.push(c);
  stop?.(p,'原码头板在洪波中实际失效，本人已落水');
  p.plan=null;p.activity=null;p.decisionDue=w.minute;p.revision++;
  fact(w,c,p,'fell',`${p.name}脚下的${dock.name}水上木板在洪波中实际失效，本人落在原水格（${p.at.x}，${p.at.y}）。`);
 }
}

const bankOpen=(w:World,water:Vec,bank:Vec)=>distance(water,bank)===1&&walkable(w,bank)&&walkable(w,bank,water)&&w.map.tiles[bank.y*w.map.width+bank.x]!=='bridge';
const shoreHelper=(w:World,r:Resident,water:Vec,bank:Vec)=>independent(w,r)&&adult(w,r)&&capable(r)&&r.health>30&&r.energy>=10&&!immersed(w,r.id)&&same(r.at,bank)&&canSeeOutdoorPoint(w,r,water,1);
function requestMatches(c:WaterRescue,a:WaterRescueAction,r:Resident){const q=c.request;return !!q&&q.helperId===r.id&&same(q.water,a.water)&&same(q.bank,a.bank);}
function emergencyPull(w:World,p:Resident,r:Resident,water:Vec){
 const age=knownAgeYears(p.bornAt,w.minute);
 if(age!==null&&age<6&&p.guardianIds.includes(r.id))return true;
 if(capable(p)||p.health>20&&!activeCases(w,p.id).some(c=>c.stage==='critical'||c.severity>=85))return false;
 return age!==null&&(age>=18||!p.guardianIds.some(id=>{const g=person(w,id);return !!g&&shoreHelper(w,g,water,g.at)&&bankOpen(w,water,g.at);}));
}

export function waterRescueReason(w:World,r:Resident,a:WaterRescueAction){
 const c=incident(w,a.incidentId),p=c&&person(w,c.personId);
 if(!a.water||!a.bank||!validPoint(w,a.water)||!validPoint(w,a.bank)||!c||!p||c.status!=='immersed'||!independent(w,p)||!same(p.at,c.at)||!same(c.at,a.water)||!onWater(w,c.at))return '原落水事件或实际水格已经改变';
 if(a.operation==='refuse')return p.id===r.id&&p.canExpress&&!c.refused&&same(a.bank,a.water)?null:'只由本人在实际水格表示停止接出';
 if(!bankOpen(w,a.water,a.bank))return '原水格旁已没有这处可用干岸';
 if(a.operation==='climb')return p.id===r.id&&capable(p)&&(knownAgeYears(p.bornAt,w.minute)??0)>=6&&p.energy>=5&&movementRate(w,p)>0?null:'只由仍能行动的落水者选择攀岸';
 if(a.operation==='ask'){
  const helper=person(w,a.helperId);
  return p.id===r.id&&capable(p)&&(knownAgeYears(p.bornAt,w.minute)??0)>=6&&!p.refusesCare&&!c.refused&&!c.request&&helper&&shoreHelper(w,helper,a.water,a.bank)?null:'求助须本人向眼前干岸上实际在场的人提出';
 }
 if(a.operation==='pull')return !c.refused&&!p.refusesCare&&r.id!==p.id&&shoreHelper(w,r,a.water,a.bank)&&(requestMatches(c,a,r)||emergencyPull(w,p,r,a.water))?null:'接出须本人留在实际相邻岸格，且有当前同意或有限紧急权限';
 return '没有这项实际落水行动';
}

export function waterRescueChoices(w:World,r:Resident):FormalOpportunity[]{
 const rows:FormalOpportunity[]=[];
 const add=(action:WaterRescueAction,label:string)=>{if(!waterRescueReason(w,r,action))rows.push({id:`water-rescue.${action.operation}.${action.incidentId}.${action.bank.x}.${action.bank.y}`,label,action});};
 const own=immersed(w,r.id);
 if(own){
  for(const bank of neighbours(own.at)){
   const at={type:'waterRescue' as const,incidentId:own.id,water:{...own.at},bank};
   add({...at,operation:'climb'},`本人用三分钟攀上相邻干岸（${bank.x}，${bank.y}），水位或脚下接触变化即停。`);
   const helper=w.residents.find(p=>shoreHelper(w,p,own.at,bank));
   if(helper)add({...at,operation:'ask',helperId:helper.id},`请实际在干岸上的${helper.name}拉本人出水，须对方自己另选。`);
  }
  add({type:'waterRescue',operation:'refuse',incidentId:own.id,water:{...own.at},bank:{...own.at}},'本人拒绝由岸上接出，仍可自行攀岸。');
  if(capable(r)&&(knownAgeYears(r.bornAt,w.minute)??0)>=6)rows.push({id:'water-rescue.wait',label:'在当前水格短等五分钟，水势和身体消耗仍会继续。',action:{type:'wait',minutes:5}});
  return rows;
 }
 for(const c of w.frontierHazards?.waterRescues??[]){
  if(c.status!=='immersed'||distance(r.at,c.at)!==1)continue;
  add({type:'waterRescue',operation:'pull',incidentId:c.id,water:{...c.at},bank:{...r.at}},`自愿留在此处干岸，用三分钟把眼前水格的${person(w,c.personId)?.name??'落水者'}接上岸；本次只接出水面。`);
 }
 return rows;
}

export function waterRescueTarget(w:World,r:Resident,a:WaterRescueAction){
 const error=waterRescueReason(w,r,a);
 return {target:{...r.at},duration:a.operation==='climb'||a.operation==='pull'?3:1,error:error??undefined};
}

export function completeWaterRescue(w:World,r:Resident,a:WaterRescueAction){
 const error=waterRescueReason(w,r,a);if(error)return error;
 if(a.operation!=='refuse'&&(r.activity?.action!==a||r.activity.path.length||r.activity.remaining>1e-8))return '须先完成本人已选的实际接触工时';
 const c=incident(w,a.incidentId)!,p=person(w,c.personId)!;
 if(a.operation==='ask'){
  const helper=person(w,a.helperId)!;
  const eventId=fact(w,c,p,'asked',`${p.name}在实际相邻水格向岸上的${helper.name}请求接出，由对方自行决定。`,helper);
  c.request={helperId:helper.id,water:{...a.water},bank:{...a.bank},eventId};helper.revision++;helper.decisionDue=w.minute;
 }else if(a.operation==='refuse'){
  c.refused=true;delete c.request;fact(w,c,p,'refused',`${p.name}在原水格明确拒绝岸上接出。`);
 }else{
  const helper=a.operation==='pull'?r:undefined;
  c.status='landed';c.endedAt=w.minute;c.at={...a.bank};if(helper)c.helperId=helper.id;
  delete c.request;
  if(helper){p.activity=null;p.plan=null;}
  p.at={...a.bank};p.revision++;p.decisionDue=w.minute;
  fact(w,c,p,helper?'pulled':'climbed',helper?`${helper.name}在相邻岸格实际把${p.name}接出水面，双方仍在该岸格。`:`${p.name}实际跨过一格水岸边缘，攀上相邻干岸。`,helper,a.water);
 }
 return null;
}

export function advanceWaterRescue(w:World){
 for(const c of w.frontierHazards?.waterRescues??[]){
  if(c.status!=='immersed')continue;
  const p=person(w,c.personId)!;
  const elapsed=Math.max(0,w.minute-c.lastAt);c.lastAt=w.minute;
  if(p.status==='alive'&&elapsed){
   p.health=Math.max(0,p.health-elapsed*2.5);
   p.energy=Math.max(0,p.energy-elapsed*.3);
   if(p.health===0&&recordDeath(w,p,'accident','落水溺亡'))w.frontierHazards!.totals.accidentalDeaths++;
  }
  if(p.status==='dead'){
   c.status='dead';c.endedAt=w.minute;delete c.request;
   fact(w,c,p,'died',`${p.name}在实际水格离世，遗体与随身封存物仍在该水格。`);continue;
  }
  if(c.request){
   const helper=person(w,c.request.helperId);
   if(!helper||!shoreHelper(w,helper,c.at,c.request.bank)||!bankOpen(w,c.at,c.request.bank))delete c.request;
  }
  if(w.minute<c.nextDriftAt)continue;
  c.nextDriftAt=w.minute+driftMinutes;
  const wave=w.frontierHazards!.disasters.find(d=>d.id===c.disasterId&&d.phase==='active');
  const next=wave&&disasterContains(wave,c.at)&&neighbours(c.at).find(at=>at.y>c.at.y&&onWater(w,at)&&groundLevel(w,at)<=groundLevel(w,c.at)&&disasterContains(wave,at));
  if(!next)continue;
  const from=c.at;c.at={...next};p.at={...next};p.revision++;delete c.request;
  fact(w,c,p,'drifted',`${p.name}随原洪水向下游漂到紧邻水格（${next.x}，${next.y}）。`,undefined,from);
 }
}
