import type {Action,Resident,World} from '../shared/types.js';
import {BASIN_STOCK,BASIN_SOURCE,BASIN_LEG,basinPosition,type BasinTrip,BasinRouteId} from '../shared/mvp-basin.js';
import {distance,findPath,walkable} from './navigation.js';
import {canLeaveSouthGate,checkSouthGate,returnSouthGate,southGate as gate,travelNeeds,witnessRegionalWork} from './basin-journey.js';
import {emitEvent,emitLedgerEvent} from './events.js';

type TripAction=Extract<Action,{type:'basinWood'}>;
const duration=(op:TripAction['operation'])=>2*BASIN_LEG+(op==='survey'?2:12);
const state=(w:World)=>w.mvpBasin?.wood;
export function basinWoodChoice(w:World,r:Resident):TripAction|null{
 if(!canLeaveSouthGate(w,r))return null;
 const sight=state(w)?.seen[r.id];
 if(sight&&sight.amount===0)return null;
 return {type:'basinWood',operation:sight?'gather':'survey'};
}
export function basinWoodReason(w:World,r:Resident,a:TripAction,atGate=false):string|null{
 if(!['survey','gather'].includes(a.operation)||Object.keys(a).some(k=>!['operation','type'].includes(k)))return '南口行动格式无效';
 if(basinWoodChoice(w,r)?.operation!==a.operation)return '本人见闻、身体或行程条件不允许';
 return checkSouthGate(w,r,atGate);
}

export function startBasinTrip(w:World,r:Resident,a:TripAction):string|null{
 const error=basinWoodReason(w,r,a,true);if(error)return error;
 const book=w.mvpBasin!.wood??={amount:BASIN_STOCK,seen:{},trips:{}};
 if(book.trips[r.id]||r.regionalLocation)return '本人已有未完行程';
 const trip:BasinTrip={operation:a.operation,at:{x:365,y:243},elapsed:0,startedAt:w.minute,worked:false,gained:0};
 book.trips[r.id]=trip;
 emitEvent(w,{kind:'action',actors:[r.id],place:{...gate},text:r.name+'从南口出谷，'+(a.operation==='survey'?'沿现场踏查方向查访林缘。':'重访自己勘察过的林木。')});
 r.residency='outside';
 r.regionalLocation={routeId:BasinRouteId,origin:'南口林缘',duration:duration(a.operation),progress:0};
 return null;
}

/** Regional movement owns no local tile. The ordinary ticking world advances body needs and settles each physical trip once. */
export function advanceBasinTrip(w:World,r:Resident,minutes:number):boolean{
 const book=state(w),trip=book?.trips[r.id];
 if(!book||!trip||r.status!=='alive'||r.regionalLocation?.routeId!==BasinRouteId)return false;
 const total=duration(trip.operation);
 trip.elapsed=Math.min(total,trip.elapsed+minutes);
 trip.at=basinPosition(trip);
 r.regionalLocation.progress=trip.elapsed;
 if(!travelNeeds(w,r,minutes))return true;
 if(!trip.worked&&trip.elapsed>=total-BASIN_LEG){
  trip.gained=trip.operation==='gather'?Math.min(2,book.amount):0;
  book.amount-=trip.gained;
  if(trip.gained)r.inventory.wood=(r.inventory.wood??0)+trip.gained;
  book.seen[r.id]={at:w.minute,amount:book.amount};
  trip.worked=true;
  const at=basinPosition(trip);
  const event=emitLedgerEvent(w,{kind:trip.operation==='gather'?'production':'action',actors:[r.id],place:{...gate},
   regionalLocation:{...r.regionalLocation},basinWork:{at,sourceId:BASIN_SOURCE,operation:trip.operation,quantity:trip.gained,remaining:book.amount},
   text:trip.operation==='gather'?`${r.name}在流域林缘 (${at.x},${at.y}) 实地采得 ${trip.gained} 份木材，树木尚余 ${book.amount} 份。`:`${r.name}走到流域林缘 (${at.x},${at.y})，见到可采木材 ${book.amount} 份。`});
  // Only the person physically at the worksite witnessed this distant event.
  witnessRegionalWork(w,r,event);
 }
 if(trip.elapsed>=total && walkable(w,gate)){
  delete book.trips[r.id];
  returnSouthGate(w,r,trip.gained?trip.gained+' 份木材':'');
 }
 return true;
}

export function chooseBasinWorkRule(w:World,r:Resident):{action:TripAction;reason:string}|null{
 const action=basinWoodChoice(w,r);
 if(!action||r.skills.building<2||(r.inventory.wood??0)>=2||!w.mvpWoodcraft?.fixtures.some(f=>f.condition<95))return null;
 // If an already-known usable source is closer, existing woodcraft preferences handle it.
 if(w.resources.some(s=>s.kind==='tree'&&s.amount>0&&r.knownResources.includes(s.id)&&distance(r.at,s.at)<=distance(r.at,gate)+BASIN_LEG&&findPath(w,r.at,s.at,true)!==null))return null;
 if(!findPath(w,r.at,gate))return null;
 return {action,reason:action.operation==='survey'?'本人缺少修缮用木，选择从南口踏查林缘':'本人缺少修缮用木，决定重访亲自勘察过的林木'};
}
