import {ferryLoadProfile,ferryFits} from './ferry-load.js';
import {carriesMarketPacket} from './market-cargo.js';
import {advanceBoatAid,boatAidChoices,boatAidReason,boatAidTarget,completeBoatAid,isBoatAid,workBoatAid} from './ferry-aid.js';
import type {HeldFerryEndpoint} from '../shared/ferry-aid.js';
import {advanceDiversions,completeDiversion,diversionOptions,diversionReason,isDiversion} from './ferry-diversion.js';
import {activeCargo,isCargoAction,ferryCargoReason,ferryCargoTarget,completeFerryCargo,ferryCargoOpportunities,advanceFerryCargo,syncFerryCargo,cancelTripFreight} from './ferry-cargo.js';
import type {FormalOpportunity,Inventory,Item,Resident,World} from '../shared/types.js';import {ferryDefaults,type FerryAction,type FerryTrip,type FerrySeat,type DockedFerryContact} from '../shared/ferry.js';import {processDefinition} from './process-definitions.js';import {berth,waterRoute,waterOpen,waterPassage} from './water-route.js';import {distance,same} from './navigation.js';import {ageYears} from './time.js';import {accountBalance,moveCoins} from './economy.js';import {emitEvent,emitLedgerEvent} from './events.js';import {estateStock,estateLocation} from './estate-custody.js';import {educationConflict} from './education.js';import {employmentConflict} from './employment.js';
import type {FerryStabilizationContact,HeldFerryContact,SailingFerryContact} from '../shared/ferry.js';
export const ferryDefinition=(w:World,key?:string)=>processDefinition(w,'transport/ferry',ferryDefaults,'action',key);
const person=(w:World,id?:string|null)=>w.residents.find(r=>r.id===id);
const dock=(w:World,id?:string|null)=>w.infrastructure?.assets.find(a=>a.id===id&&a.kind==='dock');
const boat=(w:World,id?:string)=>w.ferries?.boats.find(v=>v.id===id);
const trip=(w:World,id?:string)=>w.ferries?.trips.find(t=>t.id===id);
const able=(r?:Resident):r is Resident=>!!r&&r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress;
const adult=(w:World,r?:Resident):r is Resident=>able(r)&&ageYears(r.bornAt,w.minute)>=18;
const whole=(n:unknown,lo:number,hi:number)=>Number.isSafeInteger(n)&&Number(n)>=lo&&Number(n)<=hi;
const has=(b:Inventory,c:Inventory)=>Object.entries(c).every(([i,n])=>(b[i as Item]??0)>=n!);
const nonempty=(b:Inventory)=>Object.values(b).some(n=>n!>0);
const add=(b:Inventory,c:Inventory,sign=1)=>{for(const [i,n]of Object.entries(c))b[i as Item]=(b[i as Item]??0)+sign*n!;};
const account=(w:World,id:string)=>(person(w,id)?.status==='dead'?'estate:':'resident:')+id;
const pay=(w:World,from:string,to:string,n:number,why:string,ref:string)=>{if(n>0&&!moveCoins(w,from,to,n,why,ref))throw new Error('ferry_escrow_mismatch');};
export function initializeFerries(w:World){if(w.mode==='formal'){w.ferries??={boats:[],trips:[],builds:[],nextSerial:1,totals:{built:0,voyages:0,fares:0,refunds:0}};ferryDefinition(w,'transport/ferry@1');}}
export const aboardFerry=(w:World,id:string)=>w.ferries?.trips.find(t=>t.aboard.includes(id));
export function learnDocks(w:World,r:Resident){if(r.inside||!w.ferries)return;for(const d of w.infrastructure?.assets??[])if(d.kind==='dock'&&d.retiredAt===null&&distance(r.at,d.access)<=10){r.knownDocks??=[];if(!r.knownDocks.includes(d.id))r.knownDocks.push(d.id);}}
const live=(t:FerryTrip)=>!['completed','cancelled'].includes(t.phase);
export function hasFerryAssets(w:World,id:string){return !!w.ferries&&(w.ferries.builds.some(b=>b.ownerId===id&&nonempty(b.stock))||w.ferries.trips.some(t=>t.aboard.includes(id)||live(t)&&t.operatorId===id||t.seats.some(s=>s.personId===id&&accountBalance(w,s.account)>0)||(t.cargo??[]).some(c=>c.ownerId===id&&activeCargo(c))));}
const local=(r:Resident,p:{x:number;y:number})=>!r.inside&&distance(r.at,p)<=8;
const occupy=(r:Resident,at:{x:number;y:number})=>{r.at={...at};r.inside=null;r.roomAt=null;};
function fact(w:World,r:Resident,text:string){emitEvent(w,{kind:'trade',actors:[r.id],place:r.at,roomId:null,text});}
function refund(w:World,t:FerryTrip,s:FerrySeat){const n=accountBalance(w,s.account);pay(w,s.account,account(w,s.personId),n,'未完成船程的费用归还原付款人',s.account+':refund');s.refunded+=n;w.ferries!.totals.refunds+=n;}
function finishIfEmpty(w:World,t:FerryTrip){if(t.aboard.length||(t.cargo??[]).some(c=>c.status==='aboard')||t.phase!=='docked')return;t.phase=t.returned?'cancelled':'completed';const b=boat(w,t.boatId)!;b.tripId=null;}
function actualFerryOccupant(w:World,p:Resident){
 const matches=w.ferries?.trips.filter(t=>t.aboard.includes(p.id))??[],t=matches[0],b=t&&boat(w,t.boatId);
 if(matches.length!==1||!t||!b||w.ferries!.boats.filter(v=>v.id===b.id).length!==1||w.ferries!.trips.filter(v=>v.id===t.id).length!==1||b.tripId!==t.id||p.inside||p.roomAt||!same(p.at,b.at)||t.aboard.filter(id=>id===p.id).length!==1)return null;
 if(w.ferries!.trips.some(other=>other.id!==t.id&&other.boatId===b.id&&(live(other)||other.aboard.length)))return null;
 const seats=t.seats.filter(s=>s.personId===p.id);
 const embarkedOperator=t.phase!=='posted'&&t.operatorId===p.id;
 if(seats.length>1||seats.length===1&&seats[0].status!=='aboard'||!seats.length&&t.pilotId!==p.id&&!embarkedOperator)return null;
 return {t,b};
}
/** Only an actual occupant of one identified stationary hull can be reached from its adjacent pier. */
export function dockedFerryContact(w:World,p:Resident):DockedFerryContact|null {
 const aboard=actualFerryOccupant(w,p);if(!aboard)return null;
 const {t,b}=aboard;if((t.phase!=='posted'&&t.phase!=='docked')||!b.dockId)return null;
 if(t.phase==='posted'&&b.dockId!==t.sourceId||t.phase==='docked'&&b.dockId!==t.headingId)return null;
 const site=berth(w,dock(w,b.dockId),b.at);if(!site)return null;
 return {patientId:p.id,tripId:t.id,boatId:b.id,dockId:b.dockId,phase:t.phase,water:{...site.water},land:{...site.land}};
}
/** An unmoored hull is a physical place separate from any shore or other vessel. */
function sameUnmooredFerry(w:World,r:Resident,p:Resident){
 const helper=actualFerryOccupant(w,r),patient=actualFerryOccupant(w,p);
 if(!helper||!patient||helper.t!==patient.t||helper.b.dockId!==null||r.id===p.id)return null;
 if(!waterPassage(w,helper.b.at))return null;
 return helper;
}
export function heldFerryContact(w:World,r:Resident,p:Resident):HeldFerryContact|null{
 const aboard=sameUnmooredFerry(w,r,p);if(!aboard||aboard.t.phase!=='held')return null;
 const {t,b}=aboard;
 return {patientId:p.id,tripId:t.id,boatId:b.id,holdSerial:t.holdSerial??0,water:{...b.at}};
}
export function sailingFerryContact(w:World,r:Resident,p:Resident):SailingFerryContact|null{
 const aboard=sameUnmooredFerry(w,r,p);if(!aboard||aboard.t.phase!=='sailing'||!aboard.t.pilotId)return null;
 const {t,b}=aboard;
 return {mode:'sailing',patientId:p.id,tripId:t.id,boatId:b.id,holdSerial:t.holdSerial??0,pilotId:t.pilotId!};
}
export function sameFerryStabilizationContact(a:FerryStabilizationContact,b:FerryStabilizationContact){
 if(a.patientId!==b.patientId||a.tripId!==b.tripId||a.boatId!==b.boatId||a.holdSerial!==b.holdSerial)return false;
 if(a.mode==='sailing')return b.mode==='sailing'&&a.pilotId===b.pilotId;
 return b.mode===undefined&&!!b.water&&same(a.water,b.water);
}
export const sameHeldFerryContact=sameFerryStabilizationContact;
export function sameFerryContact(a:DockedFerryContact,b:DockedFerryContact){return a.patientId===b.patientId&&a.tripId===b.tripId&&a.boatId===b.boatId&&a.dockId===b.dockId&&a.phase===b.phase&&same(a.water,b.water)&&same(a.land,b.land);}
/** A shared water coordinate never substitutes for actual boarding or safe ship-to-ship contact. */
export function heldFerryEndpoint(w:World,p:Resident):HeldFerryEndpoint|null {
 const aboard=actualFerryOccupant(w,p);
 if(!aboard||p.residency==='outside')return null;
 const {t,b}=aboard;
 if(t.phase!=='held'||t.progress!==0||b.dockId!==null||b.condition<=0||!waterOpen(w,b.at))return null;
 return {tripId:t.id,boatId:b.id,holdSerial:t.holdSerial??0,water:{...b.at}};
}
/** Medical authority and timed work are checked by medical-transport before this physical/ledger handoff. */
export function releaseRescuedFerryPassenger(w:World,p:Resident,contact:DockedFerryContact):string|null {
 const current=dockedFerryContact(w,p);if(!current||!sameFerryContact(current,contact))return '患者所在船只或实际靠泊交接位置已经变化';
 const t=trip(w,contact.tripId)!,seat=t.seats.find(s=>s.personId===p.id);if(seat&&t.phase==='posted')refund(w,t,seat);if(seat)seat.status=t.phase==='posted'?'withdrawn':'landed';
 t.aboard=t.aboard.filter(id=>id!==p.id);if(t.pilotId===p.id)t.pilotId=null;occupy(p,contact.land);p.revision++;finishIfEmpty(w,t);return null;
}
function stopPosted(w:World,t:FerryTrip){cancelTripFreight(w,t,'原船程未出发即结束');for(const s of t.seats){refund(w,t,s);if(s.status==='reserved')s.status='withdrawn';}t.returned=true;t.phase='docked';t.arrivedAt=w.minute;finishIfEmpty(w,t);}
export function ferryReason(w:World,r:Resident,a:FerryAction):string|null {if(isBoatAid(a))return boatAidReason(w,r,a);if(isDiversion(a))return diversionReason(w,r,a);if(isCargoAction(a))return ferryCargoReason(w,r,a);if(!w.ferries||!able(r)||ageYears(r.bornAt,w.minute)<6)return '本人当前不能安排船程';const t=trip(w,a.tripId),b=boat(w,t?.boatId??a.boatId),on=aboardFerry(w,r.id),s=t?.seats.find(s=>s.personId===r.id),source=dock(w,t?.sourceId),start=berth(w,source,b?.dockId===source?.id?b?.at:undefined);
 if(on&&on.id!==t?.id&&a.operation!=='repair')return '须先从本人的实际船程上岸';
 if(a.operation==='build'){const d=dock(w,a.dockId),site=berth(w,d),old=w.ferries.builds.find(x=>x.ownerId===r.id&&x.status==='building');if(!adult(w,r)||!d||!site||!r.knownDocks?.includes(d.id)||!whole(a.minutes,1,120)||on||old&&old.dockId!==d.id||!old&&!has(r.inventory,ferryDefinition(w,a.definition).rules.buildMaterials))return '须已知可用码头、本人真实材料与实际造船工时，未完船体必须回原处续造';return educationConflict(w,r.id,w.minute,w.minute+a.minutes!)??null;}
 if(a.operation==='repair'){if(!b||!adult(w,r)||b.ownerId!==r.id&&on?.boatId!==b.id||on&&on.boatId!==b.id||b.condition>=100||!has(r.inventory,ferryDefinition(w,b.definition).rules.repairMaterials))return '维修需要实际船体、本人修护物资与在场权限';if(!on&&(!b.dockId||!berth(w,dock(w,b.dockId),b.at)))return '没有可从陆地抵达的实际船体';if(on?.phase==='sailing')return '须先停船才可在船上维修';return null;}
 if(a.operation==='post'){if(!adult(w,r)||!b||b.ownerId!==r.id||b.tripId||!b.dockId||!berth(w,dock(w,b.dockId),b.at)||!a.destinationId||a.destinationId===b.dockId||!r.knownDocks?.includes(a.destinationId)||!whole(a.fare,0,20)||!whole(a.departIn,30,720))return '须本人可用空船、实际已知另一处码头和明确价格、时间';return null;}
 if(!t||!b||!live(t))return '没有该项真实船程';
 if(a.operation==='reserve')return t.phase==='posted'&&!!start&&local(r,start.land)&&!on&&r.id!==t.operatorId&&!s&&ferryFits(t,1,t.loadProfile?.perPassenger)&&r.coins>=t.fare&&w.minute<t.expiresAt?null:'须在码头本人另行预订、有空位和实际费用';
 if((a.operation==='board'||a.operation==='depart')&&carriesMarketPacket(w,r.id))return '封存的购货原包须另交实际货运核载，或本人在岸上拆包，再以乘员身份登船';
 if(a.operation==='board')return t.phase==='posted'&&!!start&&s?.status==='reserved'&&!on&&w.minute<t.expiresAt?null:'须先自行预订并在开航前实际登船';
 if(a.operation==='depart'){if(t.phase!=='posted'||r.id!==t.operatorId||!adult(w,r)||!start||b.condition<=0||w.minute<t.departAt||w.minute>=t.expiresAt)return '须船主实际到码头，在约定时间亲自开航；船只须可用';const conflict=educationConflict(w,r.id,w.minute,w.minute+10)??employmentConflict(w,r,w.minute,w.minute+10,source!.id);return conflict??null;}
 if(a.operation==='cancel')return t.phase==='posted'&&r.id===t.operatorId?null:'只可撤回自己尚未开航的服务';
 if(a.operation==='disembark')return on?.id===t.id&&['posted','docked'].includes(t.phase)&&!!berth(w,dock(w,b.dockId),b.at)?null:'尚未在实际可用码头靠泊，不能在水上离船';
 if(a.operation==='hold')return on?.id===t.id&&t.pilotId===r.id&&t.phase==='sailing'?null:'只有当前实际划船者能暂停航行';
 if(a.operation==='resume'||a.operation==='return')return on?.id===t.id&&adult(w,r)&&t.phase==='held'&&r.health>=30&&b.condition>0&&(!adult(w,person(w,t.pilotId))||t.pilotId===r.id)?null:'须当前能操作的船上成年人自行决定续航或按原约定返航';
 if(a.operation==='unloadBody')return ['posted','docked'].includes(t.phase)&&adult(w,r)&&t.aboard.includes(a.personId??'')&&person(w,a.personId)?.status==='dead'&&!!berth(w,dock(w,b.dockId),b.at)?null:'须已实际靠泊，方可亲自接出船上遗体及随身封存物';
 return '没有该项水路安排';
}
export function ferryTarget(w:World,r:Resident,a:FerryAction){if(isBoatAid(a))return boatAidTarget(w,r,a);const error=ferryReason(w,r,a);if(error)return {target:r.at,duration:0,error};if(isDiversion(a))return {target:{...r.at},duration:5};if(isCargoAction(a))return ferryCargoTarget(w,r,a);const t=trip(w,a.tripId),b=boat(w,t?.boatId??a.boatId),on=aboardFerry(w,r.id),site=berth(w,dock(w,a.operation==='build'?a.dockId:b?.dockId??t?.sourceId),b?.dockId?b.at:undefined);if(a.operation==='build'){const batch=w.ferries!.builds.find(x=>x.ownerId===r.id&&x.status==='building'),selected=ferryDefinition(w,batch?.definition??a.definition),rules=selected.rules;a.definition=selected.definition;return {target:site!.land,duration:Math.min(a.minutes!,(batch?.minutes??rules.buildMinutes)-(batch?.worked??0))};}return {target:on?{...r.at}:site?.land??r.at,duration:a.operation==='repair'?ferryDefinition(w,b!.definition).rules.repairMinutes:a.operation==='unloadBody'?15:5};}
export function workFerry(w:World,r:Resident,a:FerryAction,dt:number){if(isBoatAid(a))return workBoatAid(w,r,a);if(a.operation!=='build')return null;const err=ferryReason(w,r,a);if(err)return err;const d=dock(w,a.dockId)!,site=berth(w,d)!;if(r.inside||!same(r.at,site.land)||r.activity?.action!==a)return '造船需要亲自在码头的实际作业位置';const state=w.ferries!;let c=state.builds.find(c=>c.ownerId===r.id&&c.status==='building');if(!c){const selected=ferryDefinition(w,a.definition);add(r.inventory,selected.rules.buildMaterials,-1);c={id:'hull-work:'+state.nextSerial++,ownerId:r.id,dockId:d.id,at:{...site.land},definition:selected.definition,stock:{...selected.rules.buildMaterials},minutes:selected.rules.buildMinutes,worked:0,lastAt:-1,status:'building'};state.builds.push(c);fact(w,r,`${r.name}投入自有木板、木料、布和铁锭，在${d.name}实际开始造船。`);}if(c.lastAt>=w.minute)return null;c.lastAt=w.minute;c.worked+=Math.min(dt,c.minutes-c.worked,r.activity.remaining);if(c.worked+1e-8>=c.minutes){c.worked=c.minutes;c.status='completed';c.stock={};state.boats.push({id:'boat:'+state.nextSerial++,ownerId:r.id,definition:c.definition,at:site.water,dockId:d.id,condition:100,tripId:null});state.totals.built++;r.activity.remaining=0;fact(w,r,`${r.name}在${d.name}实际完成船只，现已在水边靠泊；是否开航仍由本人决定。`);}return null;}
function route(w:World,t:FerryTrip,id:string){const b=boat(w,t.boatId)!,target=berth(w,dock(w,id));return target?waterRoute(w,b.at,target.water):null;}
export function completeFerry(w:World,r:Resident,a:FerryAction):string|null {if(isBoatAid(a))return completeBoatAid(w,r,a);if(isDiversion(a))return completeDiversion(w,r,a);if(isCargoAction(a)){const error=completeFerryCargo(w,r,a);const t=trip(w,a.tripId);if(!error&&t)finishIfEmpty(w,t);return error;}if(a.operation==='build')return null;const err=ferryReason(w,r,a);if(err)return err;const state=w.ferries!,t=trip(w,a.tripId),b=boat(w,t?.boatId??a.boatId),on=aboardFerry(w,r.id),site=berth(w,dock(w,b?.dockId??t?.sourceId),b?.dockId?b.at:undefined);if(!on&&(!site||r.inside||!same(r.at,site.land)))return '须实际到达相应码头的登船位置';
 if(a.operation==='repair'){const rules=ferryDefinition(w,b!.definition).rules;add(r.inventory,rules.repairMaterials,-1);b!.condition=Math.min(100,b!.condition+rules.repairAmount);fact(w,r,`${r.name}使用本人实际物资维修船体。`);}
 else if(a.operation==='post'){const id='voyage:'+state.nextSerial++,departAt=w.minute+a.departIn!;state.trips.push({id,boatId:b!.id,operatorId:r.id,sourceId:b!.dockId!,destinationId:a.destinationId!,headingId:a.destinationId!,fare:a.fare!,departAt,expiresAt:departAt+120,capacity:ferryDefinition(w,b!.definition).rules.seats,...(w.frontierSeasons?{loadProfile:ferryLoadProfile(ferryDefinition(w,b!.definition).rules.seats)}:{}),phase:'posted',seats:[],aboard:[],pilotId:null,path:[],progress:0,returned:false,arrivedAt:null,reason:null});b!.tripId=id;fact(w,r,`${r.name}在实际码头张贴至${dock(w,a.destinationId)?.name??'已知码头'}的船程，每位${a.fare}钱，须各自预订、登船与船主实际操作。`);}
 else if(a.operation==='reserve'){const escrow='escrow:'+t!.id+':'+r.id;pay(w,account(w,r.id),escrow,t!.fare,'本人预存船程费用',escrow+':reserve');t!.seats.push({personId:r.id,account:escrow,status:'reserved',paid:0,refunded:0});fact(w,r,`${r.name}自主预订船位，实际到达约定目的地才结算。`);}
 else if(a.operation==='board'){t!.seats.find(s=>s.personId===r.id)!.status='aboard';t!.aboard.push(r.id);occupy(r,b!.at);fact(w,r,`${r.name}亲自登上实际靠泊的船，尚未启航。`);}
 else if(a.operation==='depart'){const path=route(w,t!,t!.destinationId);if(path===null)return '实际水路或靠泊端点不可通行，船没有启航';for(const s of t!.seats)if(s.status==='reserved'){refund(w,t!,s);s.status='withdrawn';}cancelTripFreight(w,t!,'实际开航前尚未装船，未完成部分退费');t!.aboard.push(r.id);t!.pilotId=r.id;t!.path=path;t!.phase='sailing';t!.progress=0;b!.dockId=null;occupy(r,b!.at);fact(w,r,`${r.name}实际登船并开航，只按已同意的航线运送已经登船的乘员。`);}
 else if(a.operation==='cancel')stopPosted(w,t!);
 else if(a.operation==='hold')hold(t!,'本人实际暂停划船');
 else if(a.operation==='resume'||a.operation==='return'){const id=a.operation==='return'?t!.sourceId:t!.headingId,path=route(w,t!,id);if(path===null)return '没有实际可通往所选原航线端点的水路';t!.headingId=id;t!.returned=id===t!.sourceId;t!.pilotId=r.id;t!.path=path;t!.progress=0;t!.phase='sailing';t!.reason=null;fact(w,r,`${r.name}实际承担划船，沿原已同意的线路${t!.returned?'返航':'继续航行'}。`);}
 else if(a.operation==='disembark'||a.operation==='unloadBody'){const subject=a.operation==='unloadBody'?person(w,a.personId)!:r,seat=t!.seats.find(s=>s.personId===subject.id);if(seat&&t!.phase==='posted')refund(w,t!,seat);if(seat)seat.status=t!.phase==='posted'?'withdrawn':'landed';t!.aboard=t!.aboard.filter(id=>id!==subject.id);occupy(subject,site!.land);subject.revision++;if(subject.status==='dead'){const e=w.estates.find(e=>e.personId===subject.id);if(e)e.location=estateLocation(subject.at,null,null,'遗体及随身物品已实际卸至码头');emitEvent(w,{kind:'burial',actors:[r.id,subject.id],place:subject.at,bodyLocation:{personId:subject.id,at:subject.at,roomId:null,roomAt:null},text:`${r.name}在靠泊后亲自将${subject.name}的遗体及随身封存物安置到实际码头。`});}else fact(w,r,`${r.name}亲自从实际靠泊的船走到码头。`);finishIfEmpty(w,t!);}
 r.revision++;return null;
}
function hold(t:FerryTrip,reason:string){t.phase='held';t.holdSerial=(t.holdSerial??0)+1;t.reason=reason;t.progress=0;}
export function advanceFerries(w:World,dt:number){const state=w.ferries;if(!state)return;advanceFerryCargo(w);for(const c of state.builds)if(c.status==='building'&&person(w,c.ownerId)?.status==='dead'){const stock=estateStock(w,c.ownerId,'hull:'+c.id,estateLocation(c.at,null,null,'原造船工位保全材料'));if(stock){add(stock,c.stock);c.stock={};c.status='cancelled';}}
 for(const t of state.trips){advanceDiversions(w,t);if(t.phase==='posted'){if(w.minute>=t.expiresAt||!adult(w,person(w,t.operatorId)))stopPosted(w,t);else for(const s of t.seats)if(s.status==='reserved'&&person(w,s.personId)?.status==='dead'){refund(w,t,s);s.status='withdrawn';}continue;}if(t.phase!=='sailing')continue;const b=boat(w,t.boatId)!,pilot=person(w,t.pilotId),destination=berth(w,dock(w,t.headingId)),rules=ferryDefinition(w,b.definition).rules;if(!adult(w,pilot)||pilot.health<30){hold(t,'船上操作者已无法继续；须另一位船上成年人实际决定');continue;}if(b.condition<=0||!destination){hold(t,'船体或实际靠泊点不可用');continue;}if(!waterOpen(w,b.at)){hold(t,'当前位置水道已阻断');continue;}
  t.progress+=dt;const per=w.weather==='rain'?rules.rainStepMinutes:rules.dryStepMinutes;while(t.path.length&&t.progress>=per){const next=t.path[0];if(!waterOpen(w,next)||distance(b.at,next)!==1||b.condition<=0){hold(t,'实际水路受阻或船体需修护');break;}b.at={...next};t.path.shift();t.progress-=per;b.condition=Math.max(0,b.condition-rules.wearPerTile);for(const id of t.aboard){const p=person(w,id);if(p)occupy(p,b.at);}syncFerryCargo(w,t);}
  if(t.phase!=='sailing'||t.path.length)continue;if(!same(b.at,destination.water)){hold(t,'靠泊位置已改变，须本人重选原线路');continue;}b.dockId=t.headingId;t.phase='docked';t.arrivedAt=w.minute;t.reason=null;for(const s of t.seats)if(s.status==='aboard'){if(t.returned||person(w,s.personId)?.status!=='alive')refund(w,t,s);else{const amount=accountBalance(w,s.account);pay(w,s.account,account(w,t.operatorId),amount,'真实船程到达后结算',s.account+':delivery');s.paid+=amount;state.totals.fares+=amount;}}if(!t.returned)state.totals.voyages++;emitEvent(w,{kind:'trade',actors:t.aboard,place:b.at,roomId:null,text:`船只已实际${t.returned?'返抵原码头，未完成的费用退回':'到达约定码头，按已交付船程结算'}；乘员可各自上岸。`});finishIfEmpty(w,t);
 }advanceBoatAid(w);if(state.trips.length>160)state.trips=state.trips.filter((t,i)=>t.diversions?.length||live(t)||t.aboard.length>0||(t.cargo??[]).some(activeCargo)||i>=state.trips.length-80);if(state.builds.length>100)state.builds=state.builds.filter((c,i)=>c.status==='building'||nonempty(c.stock)||i>=state.builds.length-50);
}
export function ferryOpportunities(w:World,r:Resident):FormalOpportunity[]{if(!w.ferries)return [];const choices:FormalOpportunity[]=[...diversionOptions(w,r),...ferryCargoOpportunities(w,r),...boatAidChoices(w,r)],on=aboardFerry(w,r.id),addChoice=(label:string,action:FerryAction)=>{if(!ferryReason(w,r,action))choices.push({id:'ferry.'+action.operation+'.'+(action.tripId??action.boatId??action.dockId??'')+'.'+(action.destinationId??action.personId??''),label,action});};
 if(on){const b=boat(w,on.boatId)!;for(const [operation,label]of [['disembark','亲自从已靠泊的船走上码头'],['hold','暂停本人正在操作的船，留在实际位置'],['resume','自己继续操作船只，按原目的地航行'],['return','自己操作船只返回原码头，未完成的船费退回']] as const)addChoice(label,{type:'ferry',operation,tripId:on.id});addChoice('在实际停泊位置用本人木板布料修护船体',{type:'ferry',operation:'repair',boatId:b.id,tripId:on.id});for(const id of on.aboard.filter(id=>person(w,id)?.status==='dead'))addChoice('亲自在实际靠泊码头卸下遗体并原址保全随身物品',{type:'ferry',operation:'unloadBody',tripId:on.id,personId:id});return choices;}
 for(const d of w.infrastructure?.assets??[]){const site=berth(w,d);if(!site||!local(r,site.land))continue;addChoice(`在${d.name}用本人木料、木板、布和铁锭造船，实际累计劳动，选择本次60分钟（minutes 1–120）`,{type:'ferry',operation:'build',dockId:d.id,definition:ferryDefinition(w).definition,minutes:60});for(const b of w.ferries.boats.filter(b=>b.dockId===d.id&&b.ownerId===r.id)){addChoice('用本人材料实际维修自己的船',{type:'ferry',operation:'repair',boatId:b.id});for(const dest of (r.knownDocks??[]).filter(id=>id!==d.id).slice(0,4))addChoice(`张贴至已知${dock(w,dest)?.name??'码头'}的船程，可填fare 0–20钱、departIn 30–720分钟；乘员另行预订、真实登船，你亲自开航`,{type:'ferry',operation:'post',boatId:b.id,destinationId:dest,fare:2,departIn:60});}
  for(const t of w.ferries.trips.filter(t=>t.sourceId===d.id&&t.phase==='posted')){addChoice(`独立预订到${dock(w,t.destinationId)?.name??'约定码头'}的船位，实存${t.fare}钱，原定${Math.max(0,Math.ceil(t.departAt-w.minute))}分钟后启航，实际抵达才付费`,{type:'ferry',operation:'reserve',tripId:t.id});addChoice('亲自登上已预订、仍实际靠在这里的船',{type:'ferry',operation:'board',tripId:t.id});addChoice('本人到码头实际启航，只搭载自主登船的人',{type:'ferry',operation:'depart',tripId:t.id});addChoice('撤回自己尚未出发的船程，原路退回实存船费',{type:'ferry',operation:'cancel',tripId:t.id});}
  for(const t of w.ferries.trips.filter(t=>t.phase==='docked'&&boat(w,t.boatId)?.dockId===d.id))for(const id of t.aboard.filter(id=>person(w,id)?.status==='dead'))addChoice('亲自在实际靠泊码头卸下可见遗体，保全随身物品',{type:'ferry',operation:'unloadBody',tripId:t.id,personId:id});
 }return choices;}
