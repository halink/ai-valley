import {completeTeaching,isTeachingDecision,practiceError,recordFestivalWords,recordPractice,teachingError} from './festival-customs.js';
import {deliverFestival,settleFestival,sponsorDeliveryError} from './festival-sponsor.js';
import {currentPremisesLease} from '../shared/premises.js';
import type {FestivalReplay} from '../shared/culture.js';
import {cultureDefinition} from './process-definitions.js';
import {estateStock,estateBuildingLocation} from './estate-custody.js';
import type {Building,FormalOpportunity,Inventory,Item,Resident,World} from '../shared/types.js';import type {CultureAction,CultureEvent,CultureKind} from '../shared/culture.js';import {goods,itemKeys,itemLabels} from '../shared/items.js';import {ageYears,DAY} from './time.js';
import {employmentTermsOn} from '../shared/employment.js';import {coLocated} from './proximity.js';import {distance,findPath,same} from './navigation.js';import {roomLayout,assemblySeats} from '../shared/rooms.js';import {canObserve,deathProof} from './knowledge.js';import {educationConflict} from './education.js';import {foodTransaction} from './food.js';import {emitEvent,emitLedgerEvent} from './events.js';
export const cultureNames:Record<CultureKind,string>={wedding:'婚礼',festival:'节庆',memorial:'追思'};
const person=(w:World,id?:string|null)=>w.residents.find(r=>r.id===id),event=(w:World,id?:string)=>w.culture?.events.find(e=>e.id===id),participant=(e:CultureEvent,id:string)=>e.participants.find(p=>p.personId===id&&p.withdrawnAt===null);
const capable=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=6;
const adult=(w:World,r:Resident|undefined):r is Resident=>capable(w,r)&&ageYears(r.bornAt,w.minute)>=18;
const integer=(n:unknown,a:number,b:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=a&&n<=b;
const has=(bag:Inventory,cost:Inventory)=>Object.entries(cost).every(([i,n])=>(bag[i as Item]??0)>=n!),nonempty=(bag:Inventory)=>Object.values(bag).some(n=>n!>0);
function change(bag:Inventory,cost:Inventory,sign:number){for(const [i,n]of Object.entries(cost))bag[i as Item]=(bag[i as Item]??0)+n!*sign;}
function venue(w:World,r:Resident,id?:string){return w.buildings.find(b=>b.id===id&&b.condition>0&&!currentPremisesLease(w,b.id)&&r.knownBuildings.includes(b.id)&&['home','lodge','school','store'].includes(b.kind)&&(b.ownerId==='commons'&&['lodge','school'].includes(b.kind)||b.ownerId===r.id||b.residents.includes(r.id)));}
function nearby(w:World,r:Resident,e:CultureEvent){return canObserve(w,r)&&distance(r.at,e.at)<=8&&(!r.inside||r.inside===e.buildingId);}
function knows(w:World,r:Resident,e:CultureEvent){return e.knownBy.includes(r.id)||nearby(w,r,e);}
export function festivalRepeats(w:World,r:Resident):Array<{source:CultureEvent;link:FestivalReplay}> {
 if(!adult(w,r)||!w.culture)return [];
 const state=w.culture,ended=[...(state.settledEvents??[]),...state.events],pending=new Set(state.events
  .filter(e=>e.repeat&&['planned','held'].includes(e.status)).map(e=>e.repeat!.sourceId));
 return ended.flatMap((source):Array<{source:CultureEvent;link:FestivalReplay}>=>{
  if(source.kind!=='festival'||source.status!=='finished'||source.openedAt===null||pending.has(source.id))return [];
  const b=venue(w,r,source.buildingId);if(!b||distance(r.at,b.door)>8)return [];
  const participant=source.participants.find(p=>p.personId===r.id&&p.celebratedMinutes>0);
  if(source.hostId===r.id)return [{source,link:{sourceId:source.id,basis:'hosted'}}];
  if(participant)return [{source,link:{sourceId:source.id,basis:'attended'}}];
  const teaching=state.teachings?.find(t=>t.sourceId===source.id&&t.learnerId===r.id&&t.status==='accepted'
   &&!!t.responseFact&&source.statements?.some(s=>s.id===t.statementId&&s.speakerId===t.teacherId));
  return teaching?[{source,link:{sourceId:source.id,basis:'learned',teachingId:teaching.id}}]:[];
 }).sort((a,b)=>(b.source.openedAt??0)-(a.source.openedAt??0));
}
export function atCulture(w:World,r:Resident,e:CultureEvent){return r.inside===e.buildingId&&same(r.at,e.at)&&!!r.roomAt;}
export function cultureSeats(w:World,b:Building){return assemblySeats(roomLayout(w,b));}
export function initializeCulture(w:World){if(w.mode!=='formal')return;w.culture??={events:[],nextSerial:1,totals:{prepared:0,held:0,attendedMinutes:0,celebratedMinutes:0,refreshments:0}};cultureDefinition(w);}
export function cultureConflict(w:World,id:string,start:number,end:number,buildingId?:string,except?:string):string|null {
 for(const e of w.culture?.events??[])if(e.id!==except&&['planned','held'].includes(e.status)&&(e.buildingId===buildingId||participant(e,id))&&start<e.end&&e.start<end)return e.buildingId===buildingId?'本处共用空间已有居民接受的文化活动预留':'本人已经接受同一时段的文化活动，可先自行撤回参加';return null;
}
function busy(w:World,r:Resident,id:string,b:Building,start:number,end:number){const conflict=educationConflict(w,r.id,start,end,b.id,id);if(conflict)return conflict;
 for(const s of w.duties?.shifts??[])if(['booked','on-duty'].includes(s.status)&&(s.workerId===r.id||s.buildingId===b.id)&&start<s.end&&s.start<end)return '与实际已接受的公共岗位或共用场所时段重叠';
 for(const c of w.employment?.contracts??[])if(c.status==='active'&&(c.workerId===r.id||c.buildingId===b.id))for(let day=Math.floor(start/DAY);day<=Math.floor(end/DAY);day++)if(day>=c.startDay&&day<c.endDay){const terms=employmentTermsOn(c,day);if(start<day*DAY+terms.startMinute+terms.durationMinutes&&day*DAY+terms.startMinute<end)return '与实际已接受的雇佣班次或共用工位时段重叠';}return null;
}
function closeEvent(w:World,e:CultureEvent,status:'cancelled'|'finished'|'unheld',reason:string){
 e.status=status;e.endedAt=w.minute;e.reason=reason;settleFestival(w,e);
 const attendance=e.participants.map(p=>{
  const name=person(w,p.personId)?.name??'原居民';
  const outcome=p.withdrawnAt!==null?'自行退出':p.minutes>0?'实际到场':status==='cancelled'?'活动取消前未到场':'报名后缺席';
  return name+'（'+outcome+'），在场'+p.minutes.toFixed(1)+'分钟，举行后参与'+p.celebratedMinutes.toFixed(1)+'分钟';
 });
 emitLedgerEvent(w,{occasionId:e.id,kind:'action',actors:[...new Set([e.hostId,...e.participants.map(p=>p.personId)])],place:{...e.at},roomId:e.buildingId,text:`${cultureNames[e.kind]}“${e.name}”记事：${reason}。${attendance.join('；')}。`});
}
function inventoryText(bag:Inventory){
 const parts=Object.entries(bag).filter(([,n])=>n!>0).map(([i,n])=>itemLabels[i as Item]+' × '+n);
 return parts.join('、')||'无';
}
function collectLeftovers(e:CultureEvent,owner:string,bag:Inventory){
 const returned:Inventory={};
 if(e.preparation.supplierId===owner){change(returned,e.preparation.held,1);e.preparation.held={};}
 for(const c of e.contributions.filter(c=>!c.proposalId&&c.donorId===owner)){change(returned,c.inventory,1);c.inventory={};}
 change(bag,returned,1);
 return inventoryText(returned);
}
function couple(w:World,e:CultureEvent){const a=person(w,e.hostId),b=person(w,e.cohostId);return adult(w,a)&&adult(w,b)&&a.relations.some(r=>r.targetId===b.id&&r.partner==='married')&&b.relations.some(r=>r.targetId===a.id&&r.partner==='married');}
export function cultureReason(w:World,r:Resident,a:CultureAction,at=w.minute):string|null {
 if(!w.culture||!capable(w,r))return '本人当前不能自主参加或安排文化活动';
 if(isTeachingDecision(a))return teachingError(w,r,a);
 if(a.operation==='propose'){
  const binding=cultureDefinition(w,a.definition);a.definition=binding.definition;const rules=binding.rules;
  const b=venue(w,r,a.buildingId);if(!adult(w,r)||!b||distance(r.at,b.door)>8||!a.kind||!Object.hasOwn(cultureNames,a.kind)||!a.name?.trim()||a.name.length>40||!integer(a.startsIn,rules.minimumLead,rules.maximumLead)||!integer(a.windowMinutes,rules.minimumWindow,rules.maximumWindow)||!integer(a.capacity,2,Math.min(54,cultureSeats(w,b).length)))return '需要本人已知且有使用权的实际场所、1–40字名称、提前30分钟至14日、窗口30–240分钟及实际2–54人空间';
  if(a.repeatOf!==undefined&&(a.kind!=='festival'||!festivalRepeats(w,r).some(({source})=>source.id===a.repeatOf&&source.buildingId===b.id)))return '须本人实办、参加或接受过传授的旧节庆，并在原场地另订尚无人筹备的重办场次';
  if(w.culture.events.some(e=>e.buildingId===b.id&&!['planned','held'].includes(e.status)&&e.preparation.completedAt!==null&&e.preparation.clearedAt===null))return '本处上次活动的实际布置尚未收拾，需先处理原有物品';
  if(w.culture.events.filter(e=>e.hostId===r.id&&['planned','held'].includes(e.status)).length>=3)return '本人已有三项尚未结束的主办安排';
  if(a.kind==='wedding'){const spouse=person(w,a.targetId);if(!adult(w,spouse)||!coLocated(w,r,spouse,6)||!r.relations.some(t=>t.targetId===spouse.id&&t.partner==='married')||!spouse.relations.some(t=>t.targetId===r.id&&t.partner==='married'))return '婚礼需要实际相遇的现有双方伴侣，另一位仍须独立接受共同主办';}
  if(a.kind==='memorial'&&(!a.targetId||!deathProof(w,r,a.targetId)))return '追思须依据本人已经核实或实际查阅的死亡证据';
  return busy(w,r,'new',b,w.minute+a.startsIn,w.minute+a.startsIn+a.windowMinutes);
 }
 const e=event(w,a.eventId),b=e&&w.buildings.find(b=>b.id===e.buildingId);if(!e||!b||!knows(w,r,e))return '本人尚未实际获知这项活动';
 if(a.operation==='protectEstate'){const ownerId=a.targetId;return ['cancelled','finished','unheld'].includes(e.status)&&adult(w,r)&&!!ownerId&&person(w,ownerId)?.status==='dead'&&!!deathProof(w,r,ownerId)&&(e.preparation.supplierId===ownerId&&nonempty(e.preparation.held)||e.contributions.some(c=>!c.proposalId&&c.donorId===ownerId&&nonempty(c.inventory)))?null:'须有本人核实的死亡证据和该逝者留在场所的实际未用物资';}
 if(a.operation==='reclaim')return (e.preparation.supplierId===r.id&&nonempty(e.preparation.held)||e.contributions.some(c=>!c.proposalId&&c.donorId===r.id&&nonempty(c.inventory)))&&['cancelled','finished','unheld'].includes(e.status)?null:'只有活动结束后本人原来未被取用的物资可以原处取回';
 if(a.operation==='cleanup')return e.preparation.completedAt!==null&&e.preparation.clearedAt===null&&['cancelled','finished','unheld'].includes(e.status)&&adult(w,r)&&(e.hostId===r.id||person(w,e.hostId)?.status==='dead'&&!!deathProof(w,r,e.hostId))?null:'需要结束后实际留下的布置，以及本人产权或已核实的遗产保全权限';
 if(a.operation==='cancel')return r.id===e.hostId&&e.status==='planned'?null:'本人没有尚未举行的主办安排可以撤销';
 if(a.operation==='withdraw')return participant(e,r.id)&&!['cancelled','finished','unheld'].includes(e.status)?null:'本人没有尚可退出的参加承诺';
 if(!['planned','held'].includes(e.status)||at>=e.end||b.condition<=0)return '这项活动或实际场所已经不可用';
 if(a.operation==='invite'){const to=person(w,a.targetId);return capable(w,to)&&to.id!==r.id&&r.knownPeople.includes(to.id)&&coLocated(w,r,to,2)&&!e.knownBy.includes(to.id)?null:'需要本人已知的活动，并亲自向身边尚未获知的接收者送达邀请';}
 if(a.operation==='cohost')return e.kind==='wedding'&&e.cohostId===r.id&&!e.cohostAccepted&&(!a.accept||participant(e,r.id)||e.participants.filter(p=>p.withdrawnAt===null).length<e.capacity)&&typeof a.accept==='boolean'&&person(w,e.hostId)&&coLocated(w,r,person(w,e.hostId)!,2)&&couple(w,e)?busy(w,r,e.id,b,Math.max(w.minute,e.start),e.end):'没有等待本人独立决定的婚礼共同主办安排';
 if(a.operation==='rsvp')return !participant(e,r.id)&&e.participants.filter(p=>p.withdrawnAt===null).length<e.capacity?busy(w,r,e.id,b,Math.max(w.minute,e.start),e.end):'本人已接受，或这处场所的实际容量已满';
 if(a.operation==='declineInvite')return e.repeat&&e.knownBy.includes(r.id)&&r.id!==e.hostId&&!participant(e,r.id)&&!e.declines?.some(p=>p.personId===r.id)?null:'没有本人尚未答复的重办场次可以谢绝';
 if(a.operation==='prepare'){
  if(r.id!==e.hostId||!adult(w,r)||e.status!=='planned'||e.kind==='wedding'&&(!e.cohostAccepted||!couple(w,e))||e.preparation.completedAt!==null||!integer(a.minutes,1,120)||r.energy<10||r.health<35)return '须原主办人有能力、自主选择1–120分钟且婚礼共同主办已被对方接受';
  if(!nonempty(e.preparation.held)&&!has(r.inventory,e.preparation.required))return '主办人尚未实际带齐本活动布置材料';return busy(w,r,e.id,b,w.minute,w.minute+Math.min(a.minutes,e.preparation.minutes-e.preparation.worked));
 }
 if(a.operation==='supplySponsored')return adult(w,r)?sponsorDeliveryError(w,r,a,e):'节庆采购须成年主办人亲自交付';
 if(a.operation==='supply')return adult(w,r)&&participant(e,r.id)&&!!a.item&&(goods[a.item]?.food>0||a.item==='water')&&integer(a.quantity,1,20)&&(r.inventory[a.item]??0)>=a.quantity?null:'本人须已接受参加，并实际持有自愿提供的1–20份食物或清水';
 if(a.operation==='take')return participant(e,r.id)&&nearby(w,r,e)&&e.status==='held'&&!!a.item&&(goods[a.item]?.food>0||a.item==='water')&&!e.taken.some(t=>t.personId===r.id&&t.item===a.item)&&e.contributions.some(c=>(c.inventory[a.item!]??0)>0)?null:'须本人实际参加已举行的活动，本人本项尚未领取且现场确有该食品';
 if(a.operation==='attend')return participant(e,r.id)&&at>=e.start&&integer(a.minutes,1,120)?null:'须本人已独立接受参加，在活动窗口内选择1–120分钟实际到场';
 if(a.operation==='open'){
  if(![e.hostId,e.cohostId].includes(r.id)||!participant(e,r.id)||e.status!=='planned'||e.preparation.completedAt===null||w.minute<e.start||!a.text?.trim()||a.text.length>240)return '须本人为主办人、已经实际布置并到达窗口，填写本人的现场表达';
  if(e.kind==='wedding'){const other=person(w,r.id===e.hostId?e.cohostId:e.hostId);return !e.opening.some(s=>s.personId===r.id&&w.minute-s.at<=cultureDefinition(w,e.definition).rules.openingConsentMinutes)&&e.cohostAccepted&&couple(w,e)&&other&&participant(e,other.id)&&atCulture(w,r,e)&&atCulture(w,other,e)&&coLocated(w,r,other,2)?null:'婚礼开始需要两位共同主办人仍为现有伴侣并实际在彼此身边，各自决定开始';}
  return e.kind==='memorial'||e.participants.some(p=>{const guest=person(w,p.personId),action=guest?.activity?.action;return p.personId!==r.id&&p.withdrawnAt===null&&guest&&canObserve(w,guest)&&atCulture(w,guest,e)&&action?.type==='culture'&&action.eventId===e.id&&['attend','open','speak','take','supply'].includes(action.operation);})?null:'节庆还需要另一位自愿参加者实际到场';
 }
 if(a.operation==='practiceCustom'){const error=practiceError(w,r,a,e);if(error)return error;}
 if(a.operation==='speak'||a.operation==='practiceCustom')return e.status==='held'&&participant(e,r.id)&&a.text?.trim()&&a.text.length<=240&&e.participants.some(p=>p.personId!==r.id&&p.withdrawnAt===null&&person(w,p.personId)&&canObserve(w,person(w,p.personId)!)&&atCulture(w,person(w,p.personId)!,e)&&coLocated(w,r,person(w,p.personId)!,6))?null:'需要正在举行的活动、本人参加以及实际听得到的另一位参加者';
 return '没有这项文化活动安排';
}
export function cultureTarget(w:World,r:Resident,a:CultureAction){const error=cultureReason(w,r,a);if(error)return {target:r.at,duration:0,error};const e=event(w,a.eventId),b=a.operation==='propose'?venue(w,r,a.buildingId):null;return {target:{...(a.operation==='invite'||a.operation==='declineInvite'||isTeachingDecision(a)?r.at:e?.at??b!.door)},duration:a.operation==='prepare'?Math.min(a.minutes!,e!.preparation.minutes-e!.preparation.worked):a.operation==='attend'?Math.min(a.minutes!,e!.end-w.minute):a.operation==='cleanup'?cultureDefinition(w,e!.definition).rules.cleanupMinutes:a.operation==='protectEstate'?20:5};}
function fact(w:World,r:Resident,e:CultureEvent,text:string){emitEvent(w,{occasionId:e.id,kind:'action',actors:[r.id],place:{...r.at},text});}
function completeAtomic(w:World,r:Resident,a:CultureAction):string|null {
 const error=cultureReason(w,r,a),prepared=event(w,a.eventId),endedAttendance=a.operation==='attend'&&prepared&&participant(prepared,r.id)&&w.minute>=prepared.end&&atCulture(w,r,prepared);if(error&&!endedAttendance&&!(a.operation==='prepare'&&prepared&&prepared.hostId===r.id&&prepared.preparation.completedAt!==null&&prepared.preparation.worked>=prepared.preparation.minutes&&atCulture(w,r,prepared)))return error;const state=w.culture!;
 if(isTeachingDecision(a))return completeTeaching(w,r,a);
 if(a.operation==='propose'){
  const b=venue(w,r,a.buildingId)!;if(r.inside||!same(r.at,b.door))return '须本人亲自到场所告示处提出安排';const id='occasion:'+state.nextSerial++,binding=cultureDefinition(w,a.definition),d=w.definitions[binding.definition],cost=(d.data.cost as Record<CultureKind,Inventory>)[a.kind!],e:CultureEvent={id,definition:binding.definition,kind:a.kind!,name:a.name!.trim(),hostId:r.id,subjectId:a.kind==='memorial'?a.targetId!:null,cohostId:a.kind==='wedding'?a.targetId!:null,cohostAccepted:false,buildingId:b.id,at:{...b.door},createdAt:w.minute,start:w.minute+a.startsIn!,end:w.minute+a.startsIn!+a.windowMinutes!,capacity:a.capacity!,knownBy:[r.id,...(a.kind==='wedding'?[a.targetId!]:[])],participants:[{personId:r.id,acceptedAt:w.minute,withdrawnAt:null,minutes:0,celebratedMinutes:0}],status:'planned',openedAt:null,endedAt:null,reason:null,preparation:{required:structuredClone(cost),held:{},supplierId:null,worked:0,minutes:binding.rules.preparationMinutes,completedAt:null,clearedAt:null},opening:[],contributions:[],taken:[]};if(a.repeatOf)e.repeat=festivalRepeats(w,r).find(({source})=>source.id===a.repeatOf)!.link;state.events.push(e);fact(w,r,e,`${r.name}亲自提出在${b.name}筹办${cultureNames[e.kind]}“${e.name}”，${a.startsIn}分钟后开始、窗口${a.windowMinutes}分钟，容量${a.capacity}。布置、物资、共同主办与每个人是否实际出席仍待分别完成。`+(e.repeat?`本人依据已实际举行的旧节庆 ${e.repeat.sourceId} 另行筹办此场。旧场的席位、物资和赞助不随之转移。`:""));
 }else {
  const e=event(w,a.eventId)!;if(a.operation!=='invite'&&a.operation!=='declineInvite'&&!same(r.at,e.at))return '本人尚未实际到达文化活动场所';
  if(a.operation==='invite'){const to=person(w,a.targetId)!;e.knownBy.push(to.id);if(!to.knownBuildings.includes(e.buildingId))to.knownBuildings.push(e.buildingId);const message=emitEvent(w,{occasionId:e.id,kind:'action',actors:[r.id,to.id],place:{...r.at},witnesses:[r.id,to.id],text:`${r.name}亲自向${to.name}送达“${e.name}”的具体地点与时段邀请，接收者仍可自行不参加。`});const memory=to.memories.find(m=>m.eventId===message.id);if(memory)memory.source='heard';}
  else if(a.operation==='cohost'){if(a.accept){e.cohostAccepted=true;if(!participant(e,r.id))e.participants.push({personId:r.id,acceptedAt:w.minute,withdrawnAt:null,minutes:0,celebratedMinutes:0});}else closeEvent(w,e,'cancelled','另一位伴侣独立拒绝共同主办');fact(w,r,e,`${r.name}亲自${a.accept?'接受':'拒绝'}共同主办这场婚礼；婚礼尚未因此举行。`);}
  else if(a.operation==='rsvp'){e.participants.push({personId:r.id,acceptedAt:w.minute,withdrawnAt:null,minutes:0,celebratedMinutes:0});if(!e.knownBy.includes(r.id))e.knownBy.push(r.id);fact(w,r,e,`${r.name}独立接受参加“${e.name}”的时段；实际到场、临时缺席或退出会另行记录。`);}
  else if(a.operation==='declineInvite'){(e.declines??=[]).push({personId:r.id,at:w.minute});fact(w,r,e,r.name+"自行谢绝参加新一场聚会“"+e.name+"”。旧场的来客与席位不变。");}
  else if(a.operation==='withdraw'){participant(e,r.id)!.withdrawnAt=w.minute;e.opening=e.opening.filter(s=>s.personId!==r.id);if(r.id===e.cohostId)e.cohostAccepted=false;fact(w,r,e,`${r.name}自行撤回参加“${e.name}”，已有实际出席记录保留，没有替本人安排代班。`);}
  else if(a.operation==='cancel'){closeEvent(w,e,'cancelled','主办人自主取消');const returned=inventoryText(e.preparation.held);if(nonempty(e.preparation.held)){change(r.inventory,e.preparation.held,1);e.preparation.held={};}fact(w,r,e,`${r.name}自主取消尚未举行的“${e.name}”，收回尚未用于布置的原材料：${returned}。各人提供的茶点仍在原处按所有人保管。`);}
  else if(a.operation==='prepare'||a.operation==='attend')return null;
  else if(a.operation==='open'){
   if(!atCulture(w,r,e))return '须本人实际到达活动室内';e.opening=e.opening.filter(s=>w.minute-s.at<=cultureDefinition(w,e.definition).rules.openingConsentMinutes);if(!e.opening.some(s=>s.personId===r.id))e.opening.push({personId:r.id,at:w.minute});const opened=e.kind!=='wedding'||[e.hostId,e.cohostId!].every(id=>e.opening.some(s=>s.personId===id));if(opened){e.status='held';e.openedAt=w.minute;state.totals.held++;}const words=emitEvent(w,{occasionId:e.id,speechText:a.text!.trim(),kind:'conversation',actors:[...new Set([r.id,...e.participants.filter(p=>p.withdrawnAt===null&&p.personId!==r.id).map(p=>person(w,p.personId)).filter((p):p is Resident=>!!p&&canObserve(w,p)&&atCulture(w,p,e)&&coLocated(w,r,p,6)).map(p=>p.id)])],place:{...r.at},conversationId:e.id,text:`${r.name}：${a.text!.trim()}`});recordFestivalWords(e,r,words);fact(w,r,e,opened?`${cultureNames[e.kind]}“${e.name}”由实际到场的主办人开始；出席者仅按各人实际行动记载。`:`${r.name}现场表达了现在举行婚礼的意愿，等待另一位伴侣在${cultureDefinition(w,e.definition).rules.openingConsentMinutes}分钟内亲自确认。`);
  }else if(a.operation==='speak'||a.operation==='practiceCustom'){if(!atCulture(w,r,e))return '须本人先抵达活动室内';const others=e.participants.filter(p=>p.withdrawnAt===null&&p.personId!==r.id).map(p=>person(w,p.personId)).filter((p):p is Resident=>!!p&&canObserve(w,p)&&atCulture(w,p,e)&&coLocated(w,r,p,6));const words=emitEvent(w,{occasionId:e.id,speechText:a.text!.trim(),kind:'conversation',actors:[r.id,...others.map(p=>p.id)],place:{...r.at},conversationId:e.id,text:`${r.name}：${a.text!.trim()}`});recordFestivalWords(e,r,words);const statement=e.statements?.find(s=>s.id===words.id);if(statement&&a.operation==='practiceCustom')recordPractice(w,e,r,a,statement);}
  else if(a.operation==='supplySponsored'){const error=deliverFestival(w,r,a,e);if(error)return error;}
  else if(a.operation==='supply'){change(r.inventory,{[a.item!]:a.quantity!},-1);e.contributions.push({id:'event-stock:'+state.nextSerial++,donorId:r.id,inventory:{[a.item!]:a.quantity!},supplied:{[a.item!]:a.quantity!},at:w.minute});fact(w,r,e,`${r.name}实际将自有${a.quantity}份${itemLabels[a.item!]}放在“${e.name}”现场，供自愿参加者各自领取一份；结束后的未用余量仍属原提供者。`);}
  else if(a.operation==='take'){if(!atCulture(w,r,e))return '须本人实际到达活动室内的物资处';const c=e.contributions.find(c=>(c.inventory[a.item!]??0)>0)!;c.inventory[a.item!]!--;r.inventory[a.item!]=(r.inventory[a.item!]??0)+1;e.taken.push({personId:r.id,item:a.item!,contributionId:c.id,at:w.minute});state.totals.refreshments++;fact(w,r,e,`${r.name}亲自接受并领取了一份由${person(w,c.donorId)?.name??'原提供者'}提供的${itemLabels[a.item!]}，尚未因此自动进食或喂养任何人。`);}
  else if(a.operation==='reclaim'){const returned=collectLeftovers(e,r.id,r.inventory);fact(w,r,e,`${r.name}从“${e.name}”取回自己留在现场的余物：${returned}。`);}
  else if(a.operation==='protectEstate'){const owner=a.targetId!,stock=estateStock(w,owner,'culture:'+e.id,estateBuildingLocation(w,e.buildingId,'活动现场封存物资',true))!;const returned=collectLeftovers(e,owner,stock);fact(w,r,e,`${r.name}将“${e.name}”现场属于${person(w,owner)?.name??'已故居民'}的余物保全至其遗产：${returned}。`);}
  else {e.preparation.clearedAt=w.minute;const host=person(w,e.hostId)!,bag=host.status==='dead'?estateStock(w,host.id,'culture-cleanup:'+e.id,estateBuildingLocation(w,e.buildingId,'活动现场回收木料',true))!:r.inventory;bag.wood=(bag.wood??0)+cultureDefinition(w,e.definition).rules.salvageWood;fact(w,r,e,`${r.name}实际花时间收拾结束后的活动布置，按原规范回收${cultureDefinition(w,e.definition).rules.salvageWood}份木料归原产权人，已消耗的布料与用品没有重造。`);}
 }r.revision++;return null;
}
export function completeCulture(w:World,r:Resident,a:CultureAction){return foodTransaction(w,()=>completeAtomic(w,r,a));}
export function cultureWorkError(w:World,r:Resident,a:CultureAction,dt:number){if(!['prepare','attend','open','speak','practiceCustom','supplySponsored','supply','take'].includes(a.operation))return null;const e=event(w,a.eventId);if(!e)return '活动已经不存在';if(a.operation==='prepare'&&e.preparation.completedAt!==null){if(r.activity)r.activity.remaining=0;return null;}const error=cultureReason(w,r,a,w.minute-dt);if(error)return error;if(!atCulture(w,r,e))return '须本人实际到达场所的工作或参加位置';
 if(a.operation==='prepare'){const p=e.preparation;if(!nonempty(p.held)){foodTransaction(w,()=>{change(r.inventory,p.required,-1);p.held={...p.required};p.supplierId=r.id;fact(w,r,e,`${r.name}把自有的${inventoryText(p.held)}交到“${e.name}”现场，开始布置。`);});}const amount=Math.min(dt,p.minutes-p.worked);p.worked+=amount;if(p.worked>=p.minutes){p.held={};p.completedAt=w.minute;w.culture!.totals.prepared++;fact(w,r,e,`${r.name}用真实材料与${p.minutes}分钟现场劳动完成了“${e.name}”的布置；尚未因此出现宾客或庆典进展。`);}}
 else {const p=participant(e,r.id);if(!p)return '本人尚未实际接受参加';const from=Math.max(w.minute-dt,e.start),to=Math.min(w.minute,e.end),amount=Math.max(0,to-from);if(amount>0&&p.minutes===0){p.firstAttendedAt=from;fact(w,r,e,`${r.name}已亲自抵达“${e.name}”并开始在场参与。`);}p.minutes+=amount;w.culture!.totals.attendedMinutes+=amount;if(e.status==='held'){const actual=Math.max(0,to-Math.max(from,e.openedAt??to));p.celebratedMinutes+=actual;w.culture!.totals.celebratedMinutes+=actual;}if(w.minute>=e.end&&r.activity)r.activity.remaining=0;}return null;
}
export function advanceCulture(w:World){initializeCulture(w);for(const e of w.culture?.events??[]){settleFestival(w,e);if(['planned','held'].includes(e.status)){for(const r of w.residents)if(nearby(w,r,e)&&!e.knownBy.includes(r.id))e.knownBy.push(r.id);if(w.minute>=e.end){closeEvent(w,e,e.openedAt===null?'unheld':'finished',e.openedAt===null?'窗口结束，未形成实际举行':'实际活动窗口结束');}}}
 const state=w.culture;if(state&&state.events.length>160){
  state.events=state.events.filter((e,i)=>{
   const keep=i>=state.events.length-80||['planned','held'].includes(e.status)||nonempty(e.preparation.held)||e.preparation.completedAt!==null&&e.preparation.clearedAt===null||e.contributions.some(c=>nonempty(c.inventory));
   if(!keep)(state.settledEvents??=[]).push(e);
   return keep;
  });
 }
}
export function hasCultureAssets(w:World,id:string){return !!w.culture?.events.some(e=>e.preparation.supplierId===id&&nonempty(e.preparation.held)||e.hostId===id&&e.preparation.completedAt!==null&&e.preparation.clearedAt===null||e.contributions.some(c=>!c.proposalId&&c.donorId===id&&nonempty(c.inventory)));}

export function cultureDeadline(w:World,id:string){return Math.min(Infinity,...(w.culture?.events??[]).filter(e=>['planned','held'].includes(e.status)&&participant(e,id)).map(e=>w.minute<e.start?e.start:e.end));}
