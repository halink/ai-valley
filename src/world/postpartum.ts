import {conditionsAtBirth} from './birth-care.js';
import type {Action,FormalOpportunity,Resident,World,WorldEvent} from '../shared/types.js';
import type {PostpartumBirth,PostpartumRecovery as Recovery,RecoveryBed} from '../shared/postpartum.js';
import type {PregnancyPreparationAction} from '../shared/pregnancy-preparation.js';
import {sleepBuilding,roomLayout,residentBed} from '../shared/rooms.js';
import {commonsStay,leasedBed} from '../shared/commons.js';
import {residentialStay,leaseBed} from '../shared/premises.js';
import {knownAgeYears,DAY} from './time.js';
import {same} from './navigation.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {waterSupplyReason,waterReceiptId} from './water-supply.js';
import {waterOperationNames} from '../shared/water-history.js';

type Decision=Extract<PregnancyPreparationAction,{operation:'planRecovery'|'declineRecovery'|'endRecovery'}>;
export const isRecovery=(a:PregnancyPreparationAction):a is Decision=>a.operation==='planRecovery'||a.operation==='declineRecovery'||a.operation==='endRecovery';
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const latest=(w:World,id:string)=>w.pregnancyPreparation?.recoveries?.find(c=>c.birth.id===id);
const current=(w:World,id:string)=>w.pregnancyPreparation?.recoveries?.find(c=>c.parentId===id&&c.status==='active'&&w.minute<c.expiresAt);
const eligible=(w:World,r:Resident)=>!!w.frontierSeasons&&r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??-1)>=18;
function birthRecord(w:World,r:Resident,e:WorldEvent):PostpartumBirth|undefined{
 const child=e.actors[1]&&person(w,e.actors[1]);
 if(e.kind==='birth'&&e.actors[0]===r.id&&child&&child.bornAt===e.at&&child.parents.includes(r.id))return {id:e.id,at:e.at,parentId:r.id,childId:child.id};
}
export function keepRecoveryBirth(w:World,r:Resident,e:WorldEvent,personalMeals?:import('../shared/nutrition-at-birth.js').NutritionAtBirth){
 if(!w.frontierSeasons)return;
 const s=w.pregnancyPreparation??={arrangements:[],receipts:[]};
 const b=birthRecord(w,r,e);if(b&&!(s.birthRecords??=[]).some(x=>x.id===b.id))s.birthRecords.push({...b,...(e.at===w.minute?{conditions:{...conditionsAtBirth(w,r),...(personalMeals?{personalMeals}:{})}}:{})});
}
function births(w:World,r:Resident){
 const known=new Map<string,PostpartumBirth>();
 for(const b of w.pregnancyPreparation?.birthRecords??[])if(b.parentId===r.id&&b.at+7*DAY>w.minute)known.set(b.id,b);
 // Earlier saves may retain a witnessed original birth without a pregnancy preparation.
 for(const e of w.events)if(e.kind==='birth'&&e.at+7*DAY>w.minute&&e.actors[0]===r.id&&!known.has(e.id)){const b=birthRecord(w,r,e);if(b)known.set(b.id,b);}
 return [...known.values()];
}
function right(w:World,r:Resident,id:string,kind:RecoveryBed['right']):RecoveryBed|undefined{
 const b=sleepBuilding(w,r,kind==='home'?{}:{buildingId:id});if(!b||b.id!==id||!b.condition||!r.knownBuildings.includes(id))return;
 const stay=kind==='commons'?commonsStay(w,r,id):undefined,lease=kind==='lease'?residentialStay(w,r.id,id):undefined;
 const bed=kind==='home'?residentBed(w,r,b):kind==='commons'?stay?.bed??null:leaseBed(lease,r.id);
 if(bed===null||bed<0||bed>=b.capacity||leasedBed(w,id,bed,r.id)||!roomLayout(w,b).slots.some(s=>s.key==='bed:'+bed))return;
 return {buildingId:id,bed,right:kind,contract:stay?.id??lease?.id??null};
}
const intact=(w:World,r:Resident,c:Recovery)=>{const p=c.place;if(!p)return false;const q=right(w,r,p.buildingId,p.right);return !!q&&q.bed===p.bed&&q.contract===p.contract;};
const onSite=(w:World,r:Resident,c:Recovery)=>{const b=w.buildings.find(b=>b.id===c.place?.buildingId);return !!b&&r.inside===b.id&&same(r.at,b.door)&&!!r.roomAt&&intact(w,r,c);};
function note(w:World,c:Recovery,text:string,r?:Resident){
 const d={kind:'care' as const,actors:r?[r.id]:[],place:{...(r?.at??w.buildings.find(b=>b.id===c.place?.buildingId)?.door??w.map.entrance)},roomId:r?.inside??null,roomAt:r?.roomAt??null,text};
 const e=r?emitEvent(w,d):emitLedgerEvent(w,d);c.events.push({id:e.id,at:e.at,text:e.text,atMap:{...e.place},inside:e.roomId??null});return e;
}
export function advanceRecoveries(w:World){
 const s=w.pregnancyPreparation;if(!s)return;
 for(const c of s.recoveries??[])if(c.status==='active'&&(w.minute>=c.expiresAt||person(w,c.parentId)?.status==='dead')){
  c.status='expired';c.endAt=w.minute;note(w,c,'本人当次产后休养记录结束，已发生的休息和餐水仍按原文保存。');
 }
 // Eligibility ends after seven days. The recorded circumstances are part of the family's permanent history.
 if(s.birthRecords?.some(b=>!b.conditions&&b.at+7*DAY<=w.minute))s.birthRecords=s.birthRecords.filter(b=>b.conditions||b.at+7*DAY>w.minute);
}
export function recoveryReason(w:World,r:Resident,a:Decision):string|null{
 if(!eligible(w,r))return '须由出生记录中的成年孕育者本人选择';
 const prior=latest(w,a.arrangementId);
 if(a.operation==='endRecovery')return prior?.parentId===r.id&&prior.status==='active'&&prior.expiresAt>w.minute?null:'没有本人可撤回的当次休养';
 if(prior||!births(w,r).some(b=>b.id===a.arrangementId)||current(w,r.id))return '须有本人过去七日内尚未答复的真实出生记录';
 if(a.operation==='declineRecovery')return null;
 if(!['home','commons','lease'].includes(a.right))return '床位来源无效';
 const bed=right(w,r,a.buildingId,a.right);
 return bed&&bed.bed===a.bed&&bed.contract===a.contract?null:'本人所选的原床或借住使用权已经变化';
}
export function completeRecovery(w:World,r:Resident,a:Decision){
 const error=recoveryReason(w,r,a);if(error)return error;
 if(a.operation==='endRecovery'){const c=latest(w,a.arrangementId)!;c.status='withdrawn';c.endAt=w.minute;note(w,c,r.name+'自主撤回这次产后休养目标。已经发生的身体变化保留。',r);return null;}
 const birth=births(w,r).find(b=>b.id===a.arrangementId)!,decline=a.operation==='declineRecovery';
 const place=a.operation==='planRecovery'?right(w,r,a.buildingId,a.right)!:null;
 const c:Recovery={birth,parentId:r.id,chosenAt:w.minute,expiresAt:w.minute+DAY,place,status:decline?'declined':'active',...(decline?{endAt:w.minute}:{}),events:[]};
 (w.pregnancyPreparation!.recoveries??=[]).push(c);
 note(w,c,decline?r.name+'谢绝这次产后休养安排。':r.name+'为自己选了未来一日的休养目标：亲自在'+w.buildings.find(b=>b.id===place!.buildingId)!.name+'第'+(place!.bed+1)+'张床连续睡60分钟，在该处吃一份本人餐食、饮一份实际清水。',r);
 return null;
}
function finish(w:World,r:Resident,c:Recovery){
 if(!c.meal||!c.water||!c.rest?.eventId)return;c.status='completed';c.endAt=w.minute;
 note(w,c,r.name+'完成自己选择的休养目标，记录来自本人实际的床位、餐食和饮水。',r);
}
export function recoverySleepReason(w:World,r:Resident,a:Extract<Action,{type:'sleep'}>){
 if(!a.postpartumBirthId)return null;
 const p=current(w,r.id);return p?.birth.id===a.postpartumBirthId&&p.place&&intact(w,r,p)&&a.buildingId===(p.place.right==='home'?undefined:p.place.buildingId)?null:'本人当次休养或原床使用权已结束';
}
export function recoverySleep(w:World,r:Resident,elapsed:number,oldEnergy:number,oldHealth:number){
 const c=current(w,r.id),activity=r.activity;if(!c||c.rest?.eventId||!activity||activity.action.type!=='sleep'||!onSite(w,r,c)||!r.roomAt)return;
 const site=w.buildings.find(b=>b.id===r.inside)!,slot=roomLayout(w,site).slots.find(s=>s.key==='bed:'+c.place!.bed);
 if(!slot||!same(slot.at,r.roomAt))return;
 const worked=Math.min(elapsed,activity.remaining,w.minute-c.chosenAt);if(worked<=0)return;
 if(!c.rest||c.rest.planId!==activity.planId||c.rest.startedAt!==activity.startedAt||c.rest.until<w.minute-worked-1e-8)
  c.rest={planId:activity.planId,startedAt:activity.startedAt,from:w.minute-worked,until:w.minute-worked,minutes:0,energyGain:0,healthGain:0};
 const q=c.rest,add=Math.min(worked,w.minute-q.until);if(add<=0)return;q.minutes+=add;q.until=w.minute;
 q.energyGain+=r.energy-oldEnergy;q.healthGain+=r.health-oldHealth;
 if(q.minutes>=60-1e-8){const e=note(w,c,r.name+'在'+site.name+'原选床位实际连续睡满60分钟；这段普通睡眠实际恢复体力 '+q.energyGain.toFixed(2)+'、健康 '+q.healthGain.toFixed(2)+'。',r);q.eventId=e.id;finish(w,r,c);}
}
export function recoveryMeal(w:World,r:Resident,e:WorldEvent,hungerBefore:number){
 const c=current(w,r.id);if(!c||c.meal||!onSite(w,r,c))return;
 const dish=e.dishUses?.find(d=>d.operation==='ate'&&d.toId===r.id)?.origin;
 const original=[...(w.food?.lots['person:'+r.id]?.meal??[])].sort((a,b)=>a.expiresAt-b.expiresAt||a.producedAt-b.producedAt);
 let left=1;const lots=[];
 for(const l of original){if(left<=0)break;const quantity=Math.min(left,l.quantity);if(quantity>0){lots.push({quantity,producedAt:l.producedAt,expiresAt:l.expiresAt});left-=quantity;}}
 const stock=lots.map(l=>'第'+l.producedAt+'分钟的'+l.quantity+'份原批次（至'+l.expiresAt+'分）').join('、');
 c.meal={id:e.id,at:e.at,item:'meal',lots,from:'person:'+r.id,relief:hungerBefore-r.hunger,source:dish?dish.name+'（烹制原件 '+dish.eventId+'）':'本人随身餐食'+(stock?'，'+stock:'，原批次未登记'),...(dish?{dishId:dish.eventId}:{})};
 finish(w,r,c);
}
export function recoveryWater(w:World,e:WorldEvent,body:string){
 const f=e.waterSupply;if(!f?.recipientId||f.quantity<1||!['drinkCarried','drink','drinkPublic','assistDrink'].includes(f.operation))return;
 const r=person(w,f.recipientId),c=r&&current(w,r.id);if(!r||!c||c.water||!onSite(w,r,c))return;
 c.water={id:e.id,at:e.at,receiptId:f.receiptId,source:waterOperationNames[f.operation]+' · '+(f.vessels[0]?.id??(person(w,f.actorId)?.name??f.actorId)+'随身清水'),body,amount:f.quantity,actorId:f.actorId};
 finish(w,r,c);
}
export function recoveryOptions(w:World,r:Resident,receiptId:string):FormalOpportunity[]{
 if(!eligible(w,r))return [];const out:FormalOpportunity[]=[];
 const add=(id:string,label:string,action:Action)=>out.push({id:'postpartum.'+id,label,action});
 for(const birth of births(w,r)){
  if(latest(w,birth.id)||current(w,r.id))continue;
  const base={type:'pregnancyPreparation' as const,arrangementId:birth.id,receiptId};
  add('decline.'+birth.id,'我暂不安排本次产后休养', {...base,operation:'declineRecovery'});
  for(const b of w.buildings)for(const kind of ['home','commons','lease'] as const){
   const site=right(w,r,b.id,kind);if(site)add('plan.'+birth.id+'.'+b.id+'.'+kind,'我选择在'+b.name+'自己有权使用的第'+(site.bed+1)+'张床休养一日，个人目标为连续睡60分钟、吃本人一份餐、饮一份水', {...base,operation:'planRecovery',...site});
  }
 }
 const c=current(w,r.id);if(!c||!c.place)return out;
 add('stop.'+c.birth.id,'撤回我这次产后休养目标',{type:'pregnancyPreparation',operation:'endRecovery',arrangementId:c.birth.id,receiptId});
 if(!intact(w,r,c))return out;
 if(!c.rest?.eventId)add('sleep.'+c.birth.id,'到我选择的床位实际睡60分钟',{type:'sleep',minutes:60,postpartumBirthId:c.birth.id,...(c.place.right==='home'?{}:{buildingId:c.place.buildingId})});
 if(!onSite(w,r,c))return out;
 if(!c.meal&&(r.inventory.meal??0)>0)add('meal.'+c.birth.id,'亲自吃下一份现有餐食',{type:'eat',item:'meal'});
 if(!c.water){
  const base={type:'waterSupply' as const,receiptId:waterReceiptId(w,r)};
  const water:import('../shared/water-supply.js').WaterSupplyAction[]=[{...base,operation:'drinkCarried'}];
  for(const v of w.waterSupply?.vessels??[])if(v.ownerId===r.id)water.push({...base,operation:'drink',vesselId:v.id});else if(v.buildingId===c.place.buildingId)water.push({...base,operation:'drinkPublic',vesselId:v.id,buildingId:v.buildingId});
  for(const a of water)if(!waterSupplyReason(w,r,a))add('water.'+('vesselId'in a?a.vesselId:'carried'),'在我选择的休养处实际饮一份清水 · '+waterOperationNames[a.operation],a);
 }
 return out;
}
