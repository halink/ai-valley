import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {WildIntake,WildIntakeAction} from '../shared/wild-intake.js';
import type {WildBeast} from '../shared/frontier-hazards.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {foodTransaction} from './food.js';
import {distance,findPath,same} from './navigation.js';
import {knownStationDuration} from './migration.js';
import {visitorJourneyCapable,visitorJourneyFood} from './visitor-journey.js';
import {wildHareReleaseSite} from './regional-wildlife.js';
import {YEAR} from './time.js';

const held=(w:World)=>w.frontierHazards?.wildIntake;
const contact=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const carrier=(w:World,id:string|undefined)=>w.residents.find(r=>r.id===id)??(id?contact(w,id)?.person:undefined);
function note(w:World,h:WildIntake,text:string,r?:Resident){
 const body=h.animal??w.frontierHazards?.beasts.find(b=>b.id===h.id);
 const reading=body?{status:h.status,health:body.health,hunger:body.hunger,thirst:body.thirst,energy:body.energy,walked:h.walked}:undefined;
 const input={wildIntake:reading,kind:'hazard' as const,actors:r?[r.id]:[],animalIds:[h.id],text:h.name+'（野兔）'+text};
 const e=h.at?emitEvent(w,{...input,place:{...h.at},roomId:h.roomId??null}):emitLedgerEvent(w,{...input,place:{x:-1,y:-1},regionalLocation:{routeId:h.journeyId??h.id,origin:h.origin,progress:h.progress,duration:h.duration}});
 h.eventIds.push(e.id);
}
/** Only the new nine-resident constructor calls this. Regional visitors and save loaders never create replacements. */
export function seedWildIntake(w:World){
 const state=w.frontierHazards;if(!state||state.wildIntake||!w.frontierSeasons)return;
 const origin='西岭驿',duration=knownStationDuration(w,origin);if(duration===null)return;
 const gate=w.map.entrance;
 const candidates=w.resources.filter(r=>r.kind==='bush'&&distance(r.at,gate)<=160).sort((a,b)=>distance(a.at,gate)-distance(b.at,gate)||a.id.localeCompare(b.id));
 const bush=candidates.find(r=>!!wildHareReleaseSite(w,r.id)&&findPath(w,gate,r.at,false,180)!==null);
 if(!bush)return;
 const id='beast:hare:west-bank-1',h:WildIntake={id,name:'柳耳',origin,duration,site:{resourceId:bush.id,at:{...bush.at}},status:'source',
  animal:{id,species:'hare',sex:'female',bornAt:w.minute-YEAR,health:95,hunger:32,thirst:20,energy:85},sourceFood:36,sourceWater:36,
  declined:[],eventIds:[],updatedAt:w.minute,progress:duration,walked:0,landWalked:0};
 state.wildIntake=h;
 note(w,h,'在西岭驿溪岸登记。原地食源36份、水源36份，离谷口基准'+duration+'分钟。');
}
const supplies=(w:World,r:Resident)=>visitorJourneyFood(w,r,'berry')&&(r.inventory.water??0)>=1;
function offer(h:WildIntake,operation:WildIntakeAction['operation'],label:string):FormalOpportunity{
 return {id:'wild-intake.'+operation+'.'+h.id,label,action:{type:'wildIntake',operation,animalId:h.id}};
}
export function wildSourceChoices(w:World,r:Resident,singleVisit:boolean):FormalOpportunity[]{
 const h=held(w),c=contact(w,r.id);
 if(!h||!h.animal||h.status!=='source'||h.declined.includes(r.id)||!singleVisit||!c||c.journey||c.phase!=='offered'||c.origin!==h.origin||r.residency!=='outside'||!visitorJourneyCapable(w,r))return [];
 const loc=r.regionalLocation;if(loc&&(loc.origin!==h.origin||loc.progress!==h.duration||loc.duration!==h.duration))return [];
 const rows=[offer(h,'decline','谢绝护送西岭驿的野兔'+h.name+'，本人可另行出发。')];
 if(supplies(w,r))rows.unshift(offer(h,'escort','自愿带西岭驿的野兔'+h.name+'随本人访谷，现场给一份随身浆果和清水。沿原驿路逐段走，到谷后实地查栖地再放归。'));
 return rows;
}
function feed(w:World,h:WildIntake,r:Resident){
 foodTransaction(w,()=>{r.inventory.berry=(r.inventory.berry??0)-1;r.inventory.water=(r.inventory.water??0)-1;});
 h.animal!.hunger=Math.max(0,h.animal!.hunger-24);h.animal!.thirst=Math.max(0,(h.animal!.thirst??0)-35);
}
export function decideWildSource(w:World,r:Resident,a:WildIntakeAction,singleVisit:boolean,depart:()=>{ok:boolean;error?:string}){
 const h=held(w);
 if(!h||!wildSourceChoices(w,r,singleVisit).some(o=>o.action.type==='wildIntake'&&o.action.operation===a.operation&&o.action.animalId===a.animalId))return {ok:false,error:'原驿站本人、野兔或随身食水已变化'};
 if(a.operation==='decline'){h.declined.push(r.id);note(w,h,'由'+r.name+'当面谢绝护送，仍在原驿站。',r);r.lastDecisionAt=w.minute;r.decisionDue=w.minute+1;r.revision++;return {ok:true};}
 const result=depart();if(!result.ok)return result;
 const j=contact(w,r.id)!.journey!.staged!;h.journeyId=j.id;h.carrierId=r.id;h.status='road';h.progress=j.progress;h.stageRecorded=j.progress;
 feed(w,h,r);note(w,h,'由'+r.name+'自愿随身照料，实用本人浆果1份和清水1份，正从'+h.origin+'沿原路出发。',r);return {ok:true};
}
export function wildRoadTending(w:World,r:Resident,journeyId:string){
 const h=held(w);return h?.status==='road'&&h.carrierId===r.id&&h.journeyId===journeyId&&!!h.animal&&supplies(w,r);
}
export function completeWildRoadTending(w:World,r:Resident,journeyId:string){
 if(!wildRoadTending(w,r,journeyId))return '原野兔或随身食水已经变化，本次没有喂饮';
 const h=held(w)!;feed(w,h,r);note(w,h,'随'+r.name+'在驿路原地停了5分钟，实用本人浆果1份、清水1份。',r);
 return '完成野兔喂饮，等待本人另选';
}
export function holdingWildIntake(w:World,r:Resident){const h=held(w);return h?.status==='valley'&&h.carrierId===r.id;}
export function wildIntakeChoices(w:World,r:Resident):FormalOpportunity[]{
 const h=held(w);if(!h||!h.animal||!holdingWildIntake(w,r)||!visitorJourneyCapable(w,r))return [];
 const rows:FormalOpportunity[]=[];
 if(!r.inside&&same(w.map.entrance,r.at)&&h.signReadAt===undefined)rows.push(offer(h,'read','亲读谷口放归点登记。牌上只有地标地址，食水与空位要到现场查。'));
 if(h.signReadAt!==undefined)rows.push(offer(h,'release',`带${h.name}到已读草地（${h.site.at.x},${h.site.at.y}），花10分钟核验现有浆果、水源、通路与种群空位后放归。`));
 if(supplies(w,r))rows.push(offer(h,'tend','停留5分钟，用本人浆果1份、清水1份实际照料'+h.name+'。'));
 return rows;
}
export function wildIntakeTarget(w:World,r:Resident,a:WildIntakeAction){
 const h=held(w),rows=wildIntakeChoices(w,r);
 if(!h||!rows.some(o=>o.action.type==='wildIntake'&&o.action.operation===a.operation&&o.action.animalId===a.animalId))return {target:r.at,duration:0,error:'本人没有这次现场护送或放归记录'};
 return {target:a.operation==='release'?h.site.at:r.at,duration:a.operation==='release'?10:5};
}
export function completeWildIntake(w:World,r:Resident,a:WildIntakeAction){
 const err=wildIntakeTarget(w,r,a).error;if(err)return err;
 const h=held(w)!;if(!h.at||distance(h.at,r.at)>1)return '野兔未沿原护送步程到达本人现在的位置';
 h.at={...r.at};h.roomId=r.inside;
 if(a.operation==='read'){h.signReadAt=w.minute;note(w,h,`的护送人${r.name}在谷口看见放归点登记（${h.site.at.x},${h.site.at.y}）。`,r);return null;}
 if(a.operation==='tend'){feed(w,h,r);note(w,h,'在实际停留处吃了'+r.name+'随身浆果1份、清水1份。',r);return null;}
 const state=w.frontierHazards!,stock=state.wildlifePopulation?.species.hare;
 const occupied=state.beasts.filter(b=>b.status==='alive'&&b.species==='hare').reduce((n,b)=>n+1+(b.pregnancy?1:0),0);
 const site=!r.inside&&same(r.at,h.site.at)?wildHareReleaseSite(w,h.site.resourceId):undefined;
 if(!site||!stock||occupied>=stock.capacity||h.animal!.health<40||h.animal!.hunger>=85||(h.animal!.thirst??0)>=85||state.beasts.some(b=>b.id===h.id)){
  note(w,h,'在登记地现场复查未通过，食水、空位、身体或通路条件不足，仍由原护送人照料。',r);return '现场放归条件不足，野兔与护送人仍在原处';
 }
 const b:WildBeast={...h.animal!,givenName:h.name,sourceStation:h.origin,at:{...r.at},den:{...r.at},regionalHome:site,nextMoveAt:w.minute+6,cooldownUntil:w.minute+25,status:'alive',activity:{kind:'roam',reason:'实际放归后探索栖地',target:{...r.at}}};
 state.beasts.push(b);stock.introduced=(stock.introduced??0)+1;delete h.animal;h.status='released';h.releasedAt=w.minute;
 note(w,h,`在${r.name}亲到的草地（${r.at.x},${r.at.y}）放归，沿用原身份、体况和出生时间。食源${site.foodId}，饮水点（${site.waterAt.x},${site.waterAt.y}）。`,r);return null;
}
function advanceBody(w:World,h:WildIntake,elapsed:number){
 const b=h.animal;if(!b)return;
 b.hunger=Math.min(100,b.hunger+elapsed/56);b.thirst=Math.min(100,(b.thirst??0)+elapsed/64);
 if(h.status==='source'){
  if(b.hunger>=50&&h.sourceFood>=1){h.sourceFood--;b.hunger-=24;note(w,h,'在西岭溪岸取食原地食源1份，余'+h.sourceFood+'份。');}
  if(b.thirst>=50&&h.sourceWater>=1){h.sourceWater--;b.thirst-=35;note(w,h,'在西岭溪岸饮用原地水源1份，余'+h.sourceWater+'份。');}
 }
 if(b.hunger>=99||b.thirst>=99)b.health=Math.max(0,b.health-elapsed/90);
 if(b.health<=0||w.minute-b.bornAt>=5*YEAR){b.health=0;h.status='dead';note(w,h,'在最后记录的实际地点离世，本次登记结束。');}
}
export function advanceWildIntake(w:World){
 const h=held(w);if(!h?.animal||h.status==='released'||h.status==='dead')return;
 const elapsed=w.minute-h.updatedAt;if(elapsed<=0)return;h.updatedAt=w.minute;
 const r=carrier(w,h.carrierId);
 if(h.status==='road'){
  const j=r&&contact(w,r.id)?.journey?.staged,loc=r?.regionalLocation;
  if(r?.status==='alive'&&r.residency!=='outside'&&same(r.at,w.map.entrance)){
   h.walked+=Math.abs(h.progress);h.progress=0;h.status='valley';h.at={...r.at};h.roomId=null;
   note(w,h,`随${r.name}实际进入谷口，驿路累计行走${h.walked}分钟基准里程。尚未放归。`,r);
  }else if(loc&&r&&loc.routeId===h.journeyId&&loc.origin===h.origin&&loc.duration===h.duration){
   h.walked+=Math.abs(loc.progress-h.progress);h.progress=loc.progress;
   if(r.status!=='alive'){h.status='stranded';note(w,h,'与原护送人在实际驿路停留，护送人离世，未入谷。');}
   else if(!j&&loc.progress===h.duration&&contact(w,r.id)?.phase==='home'){
    h.status='source';delete h.carrierId;delete h.journeyId;note(w,h,'随本人实际折返西岭驿，回到原食水地点。',r);
   }else if(j?.status==='waiting'&&h.stageRecorded!==h.progress){
    h.stageRecorded=h.progress;note(w,h,'随'+r.name+'走完所选驿段，现离谷口'+h.progress+'/'+h.duration+'分钟。',r);
   }
  }else{h.status='stranded';note(w,h,'的原护送路径中断，留在最后确知的驿路位置。');}
 }else if(h.status==='valley'){
  if(!r||r.residency==='outside'){h.status='stranded';note(w,h,'在最后的谷内实地失去原护送。');}
  else{
   const moved=h.at?distance(h.at,r.at):0;
   if(moved>1){h.status='stranded';note(w,h,'与原护送人的连续谷内步程中断，仍留在最后确知的位置。');}
   else{h.landWalked+=moved;h.at={...r.at};h.roomId=r.inside;if(r.status!=='alive'){h.status='stranded';note(w,h,'随原护送人在实地停下，护送人已离世。');}}
  }
 }
 advanceBody(w,h,elapsed);
}
