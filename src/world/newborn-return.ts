import type {PregnancyPreparation,PregnancyPreparationAction} from '../shared/pregnancy-preparation.js';
import {stationCarrying} from '../shared/station-house.js';
import {clinicChild,newbornInArms} from '../shared/pregnancy-preparation.js';
import type {Resident,World} from '../shared/types.js';
import {roomLayout,roomPath,residentBed} from '../shared/rooms.js';
import {leasedBed} from '../shared/commons.js';
import {familyPassenger,travellingFamily} from '../shared/family-relocation.js';
import {knownAgeYears} from './time.js';
import {coLocated} from './proximity.js';
import {same,findPath} from './navigation.js';
import {aboardFerry} from './ferry.js';
import {passenger} from './medical-transport.js';
import {prepareRoomExit,roomExitReason} from './rooms.js';
import {emitEvent} from './events.js';

type ReturnAction=Extract<PregnancyPreparationAction,{operation:'bringBabyHome'|'stopBabyReturn'}>;
type Trip=NonNullable<PregnancyPreparation['homeTrips']>[number];
const active=(p:PregnancyPreparation)=>p.homeTrips?.find(t=>t.result==='carrying');
const inTransit=(w:World,id:string)=>passenger(w,id)||aboardFerry(w,id)||travellingFamily(w,id)||familyPassenger(w,id);
export function newbornReturnReason(w:World,r:Resident,a:ReturnAction,c:PregnancyPreparation|undefined):string|null{
 if(!c||!clinicChild(c))return '没有已登记的新生儿';
 const t=active(c),child=w.residents.find(p=>p.id===clinicChild(c));
 if(a.operation==='stopBabyReturn')return t?.guardianId===r.id?null:'本人没有正在履行的抱送';
 if(!w.frontierSeasons||!child||!c.clinicBirths?.some(b=>w.buildings.some(s=>s.id===b.actualBuildingId&&s.kind==='clinic'))||w.pregnancyPreparation?.arrangements.some(p=>p.homeTrips?.some(t=>t.result==='arrived'&&t.childId===child.id)))return '须有在原诊所出生、尚未回床的真实记录';
 if(r.status!=='alive'||!r.canDecide||!r.canExpress||(knownAgeYears(r.bornAt,w.minute)??-1)<18||r.residency!=='resident'||r.health<=30||r.energy<10||inTransit(w,r.id))return '须由目前能亲自抱送的成年在谷监护人决定';
 if(!child.guardianIds.includes(r.id)||child.status!=='alive'||child.residency!=='resident'||(knownAgeYears(child.bornAt,w.minute)??Infinity)>=1||child.refusesCare||child.activity||child.plan||inTransit(w,child.id))return '孩子的年龄、当前监护职责或当下处境已不适合抱送';
 if(t&&(t.guardianId!==r.id||a.phase!=='delivery')||!t&&a.phase==='delivery')return '这位监护人尚未在实际位置接出孩子，或已有别人在抱送';
 const b=w.buildings.find(b=>b.id===child.homeId),bed=b?residentBed(w,child,b):null;
 if(!b||!b.residents.includes(child.id)||b.condition<=0||bed===null||t&&(t.homeId!==b.id||t.bed!==bed)||leasedBed(w,b.id,bed,child.id)||b.ownerId!==r.id&&!b.residents.includes(r.id))return '家里的居住权、本人进入权与原床位须继续有效';
 const layout=roomLayout(w,b),slot=layout.slots.find(s=>s.key==='bed:'+bed);
 if(!slot||!roomPath(layout,layout.entry,slot.at))return '实际床位或通路已失效';
 if(r.activity?.room){const journey=r.activity.room,building=w.buildings.find(b=>b.id===journey.buildingId);if(!building||journey.path.some(at=>roomLayout(w,building).blocked.some(block=>same(block,at))))return '室内通路有变化，须在原位置重新决定';}
 if(!t&&(newbornInArms(w,child.id)||stationCarrying(w,child.id)||stationCarrying(w,r.id)))return '孩子已由另一位具名监护人在实际接送';
 if(!t&&(!coLocated(w,r,child,2)||!r.knownBuildings.includes(b.id)))return '须先在现场找到孩子并知道原住所';
 if(!t&&child.inside===b.id&&child.roomAt&&same(child.roomAt,slot.at))return '孩子已经在自己的床位';
 if(t&&!coLocated(w,r,child,0))return '监护人与孩子已不在同一处';
 if(r.inside===b.id&&w.residents.some(p=>p.id!==child.id&&p.id!==r.id&&p.inside===b.id&&p.roomAt&&same(p.roomAt,slot.at)))return '家里原床当前被占用，须在实际位置停步';
 return null;
}
function fact(w:World,c:PregnancyPreparation,t:Trip,r:Resident,text:string){
 const e=emitEvent(w,{kind:'care',actors:[r.id,t.childId],place:{...r.at},text});
 t.events.push(e.id);c.eventIds.push(e.id);
}
export function completeNewbornReturn(w:World,r:Resident,a:ReturnAction,c:PregnancyPreparation){
 const error=newbornReturnReason(w,r,a,c);if(error)return error;
 const child=w.residents.find(p=>p.id===clinicChild(c))!,b=w.buildings.find(b=>b.id===child.homeId)!,t=active(c);
 if(a.operation==='stopBabyReturn'){t!.result='stopped';t!.endedAt=w.minute;fact(w,c,t!,r,r.name+'停止抱送，'+child.name+'留在两人实际到达的位置。');return null;}
 if(!r.activity||r.activity.action!==a||!coLocated(w,r,child,0))return '监护人须先亲自走到新生儿身边';
 if(t){
  const slot=roomLayout(w,b).slots.find(s=>s.key==='bed:'+t.bed);
  if(r.inside!==b.id||!r.roomAt||!slot||!same(r.roomAt,slot.at))return '须走到原住所内登记的床位才算到家';
  t.result='arrived';t.endedAt=w.minute;fact(w,c,t,r,r.name+'实际把'+child.name+'抱回'+b.name+'第'+(t.bed+1)+'张床。');return null;
 }
 const path=findPath(w,r.at,b.door);if(!path)return '从现在的位置找不到通向原住所的路';
 if(r.inside&&r.inside!==b.id){const error=roomExitReason(w,r);if(error)return error;}
 a.phase='delivery';r.activity.path=path;r.activity.target={...b.door};r.activity.remaining=1;r.activity.travelProgress=0;
 const exit=prepareRoomExit(w,r);if(exit)return exit;
 const trip:Trip={guardianId:r.id,childId:child.id,homeId:b.id,bed:residentBed(w,child,b)!,pickedAt:w.minute,endedAt:null,result:'carrying',events:[]};
 (c.homeTrips??=[]).push(trip);fact(w,c,trip,r,r.name+'在'+(w.buildings.find(s=>s.id===r.inside)?.name??'途中')+'亲自接到'+child.name+'，开始抱回'+b.name+'。');return null;
}
export function syncNewbornReturns(w:World){
 for(const c of w.pregnancyPreparation?.arrangements??[]){
  const t=active(c);if(!t)continue;
  const r=w.residents.find(p=>p.id===t.guardianId),child=w.residents.find(p=>p.id===t.childId),a=r?.activity?.action;
  if(!child||!r||!child.guardianIds.includes(r.id)||child.refusesCare||child.status!=='alive'||r.status!=='alive'||a?.type!=='pregnancyPreparation'||a.operation!=='bringBabyHome'||a.phase!=='delivery'||a.arrangementId!==c.id){
   t.result='stopped';t.endedAt=w.minute;if(r&&child)fact(w,c,t,r,'抱送已中断，'+child.name+'保留最后实际到达的位置。');continue;
  }
  child.at={...r.at};child.inside=r.inside;child.roomAt=r.roomAt?{...r.roomAt}:null;
 }
}
