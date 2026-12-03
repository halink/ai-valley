import {findResidentPath} from './bridge-knowledge.js';
import type {Resident,World} from '../shared/types.js';
import {FRONTIER_BODY,FRONTIER_BODY_HEALTH,heatPermille,type BodyReading,type FrontierBody} from '../shared/frontier-body.js';
import {laterLifePhysiologyDefaults,laterLifeSleepFactor,physiologyDefaults} from '../shared/physiology.js';
import {walkable} from './navigation.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import {residentBed} from '../shared/rooms.js';
import {foodValue} from './food.js';
import {itemKeys,goods} from '../shared/items.js';
import {DAY,knownAgeYears} from './time.js';
import {emitLedgerEvent} from './events.js';
import {waterSupportTogether} from './water-support.js';
import {aboardFerry} from './ferry.js';
import {passenger} from './medical-transport.js';
import {familyPassenger,travellingFamily} from '../shared/family-relocation.js';

const dailyMeter=1_440_000_000;
const profile=(w:World)=>{const s=w.frontierSeasons?.body;return s?.suspendedAt===null?s:undefined;};
const localRules=(w:World)=>w.mode==='formal'&&w.scenario==='frontier'&&w.id.startsWith('valley-frontier-local-')&&!!w.frontierSeasons&&!w.simulationOnly;
const age=(w:World,r:Resident)=>knownAgeYears(r.bornAt,w.minute);
const day=(t:number)=>Math.floor(t/DAY);
export function requestFrontierBody(w:World,definition:FrontierBody['definition']=FRONTIER_BODY):boolean{
 if(!localRules(w))throw Error('身体规则只接受明确选择的本机九人四季规则档');
 if(profile(w)?.definition===definition)return false;
 const stored=w.frontierSeasons!.body;
 if(stored){
  stored.suspendedAt=null;stored.enabledAt=w.minute;stored.definition=definition;
  for(const p of Object.values(stored.people)){p.mode='waiting';p.reason='等待选择此版后的实际饮水';p.alertUs=0;p.heat=0;p.sleepPermille=1000;}
 }else w.frontierSeasons!.body={version:1,worldId:w.id,definition,requestedAt:w.minute,enabledAt:w.minute,suspendedAt:null,people:{}};
 const name=definition===FRONTIER_BODY_HEALTH?'热湿、晚年睡眠与持续久渴的健康影响':'热湿与晚年睡眠观察';
 emitLedgerEvent(w,{kind:'system',actors:[],place:w.map.entrance,text:'本机规则档已选择'+name+'。各人须在选择之后实际取得安全饮水、口粮与床位，再按本人的条件启用。'});
 return true;
}
export function suspendFrontierBody(w:World):boolean{
 const s=profile(w);if(!s)return false;
 s.suspendedAt=w.minute;
 for(const p of Object.values(s.people)){p.mode='waiting';p.reason='本档已暂停身体调节';p.heat=0;p.sleepPermille=1000;p.alertUs=0;}
 emitLedgerEvent(w,{kind:'system',actors:[],place:w.map.entrance,text:'本机规则档已暂停额外热湿负担、晚年睡眠调节与高口渴疲惫，保留实际饮水与以往记录。'});
 return true;
}
const fresh=(w:World):BodyReading=>({firstQualified:null,mode:'waiting',reason:'等待新的安全饮水实绩',proof:null,proofIndex:null,sleepPermille:1000,heat:0,hotAt:null,
 extraThirstUs:0,remainder:0,heatEnergy:0,alertUs:0,fatigue:0,day:day(w.minute),dailyFatigue:0});
export function noteBodyDrink(w:World,id:string):void{
 const s=profile(w),receipts=w.waterSupply?.receipts,receipt=receipts?.at(-1);
 if(!s||!receipts||!receipt||receipt.recipientId!==id||receipt.quantity!==1||receipt.at<=s.enabledAt)return;
 const p=s.people[id]??=fresh(w);p.proof=receipt.id;p.proofIndex=receipts.length-1;p.alertUs=0;
}
function noTransport(w:World,r:Resident){return !aboardFerry(w,r.id)&&!passenger(w,r.id)&&!familyPassenger(w,r.id)&&!travellingFamily(w,r.id);}
function supply(w:World,r:Resident,rec:BodyReading):BodyReading['mode']{
 const reject=(why:string)=>{rec.reason=why;return 'waiting' as const;};
 const years=age(w,r);
 if(years===null||years<1||!r.canDecide||!r.canExpress||r.refusesCare||!noTransport(w,r))return reject('缺少可核实的自主饮水或在场照护条件');
 if(r.hunger>=55||r.health<=70||r.energy<=40||r.lastFailure||r.decisionProtection?.endedAt===null)return reject('先处理饥饿、疲惫、伤病或等待决定');
 const receipts=w.waterSupply?.receipts;
 const proof=rec.proofIndex===null?undefined:receipts?.[rec.proofIndex];
 if(!proof||proof.at<=profile(w)!.enabledAt||proof.at<=w.minute-DAY||!(years>=6?proof.actorId===r.id&&['drinkCarried','drink','drinkPublic'].includes(proof.operation):['serveChild','serveCarriedChild'].includes(proof.operation)))return reject('尚无近一日实际自主饮水或监护饮水回执');
 const home=w.buildings.find(b=>b.id===r.homeId&&b.condition>0&&b.residents.includes(r.id));
 const bed=home?residentBed(w,r,home):null;
 if(!home||bed===null||r.inside&&r.inside!==home.id||!r.inside&&(!walkable(w,home.door)||findResidentPath(w,r,r.at,home.door,false,48)===null))return reject('48步内尚无可实际回到的本人床位');
 const room=roomLayout(w,home),slot=room.slots.find(s=>s.key==='bed:'+bed),start=r.inside?r.roomAt:room.entry;
 if(!start||!slot||roomPath(room,start,slot.at)===null)return reject('当前室内不能抵达本人床位');
 const nutrition=itemKeys.reduce((sum,i)=>sum+(goods[i].food>0?foodValue(w,'person:'+r.id,i,r.inventory[i]??0):0),0);
 if(nutrition<physiologyDefaults.hungerPerMinute*DAY)return reject('本人手里不足一日可食口粮');
 if(years>=6){
  if((r.inventory.water??0)<2)return reject('须本人随身有两份安全清水');
  rec.reason='本人已实际饮用，仍携两份安全水';return 'self';
 }
 const g=w.residents.find(p=>p.id===proof.actorId&&r.guardianIds.includes(p.id)&&p.status==='alive'&&p.residency!=='outside'&&
   (age(w,p)??0)>=18&&p.canDecide&&p.canExpress&&(p.inventory.water??0)>=2&&!p.lastFailure&&
   (!p.plan&&!p.activity||p.activity?.action.type==='waterSupply'&&p.activity.action.operation==='serveCarriedChild'&&p.activity.action.targetId===r.id)&&waterSupportTogether(w,p,r));
 if(!g)return reject('原先实际供水的监护人或安全水当前不可及');
 rec.reason='原监护人在场且携水，幼儿仍可接受照护';return 'guardian';
}
export function frontierSleepFactor(w:World,r:Resident):number{
 const p=profile(w)?.people[r.id],years=age(w,r);
 if(!p||p.mode==='waiting'||r.status!=='alive'||r.residency==='outside'||years===null||r.physiologyDefinition&&r.physiologyDefinition!=='life/physiology@1')return 1;
 return laterLifeSleepFactor(years,laterLifePhysiologyDefaults);
}
export function prepareFrontierBody(w:World):void{
 const s=profile(w);if(!s)return;
 for(const r of w.residents){
  if(r.status!=='alive'||r.residency==='outside'){
   const previous=s.people[r.id];
   if(previous){previous.mode='waiting';previous.reason=r.status==='alive'?'已离开谷内':'已离世';previous.heat=0;previous.sleepPermille=1000;previous.alertUs=0;}
   continue;
  }
  const p=s.people[r.id]??=fresh(w);
  const prior=p.mode;p.mode=supply(w,r,p);p.heat=0;p.sleepPermille=Math.round(1000*frontierSleepFactor(w,r));
  if(day(w.minute)!==p.day){p.day=day(w.minute);p.dailyFatigue=0;if(p.thirstHealth)p.thirstHealth.today=0;}
  if(p.mode==='waiting'){p.alertUs=0;continue;}
  if(p.firstQualified===null){
   p.firstQualified=w.minute;
   emitLedgerEvent(w,{kind:'system',actors:[r.id],place:{...r.at},text:r.name+'已由真实饮水回执、当前水粮与床位首次满足热湿及晚年睡眠观察条件。'});
  }
  if(prior==='waiting')p.alertUs=0;
 }
}
export function thermalPortionLimit(w:World,id:string):number{
 const p=profile(w)?.people[id],thirst=w.frontierSeasons?.thirst[id]??0;
 return p&&p.mode!=='waiting'&&p.hotAt!==null&&p.hotAt>w.minute-DAY&&thirst>=dailyMeter/2?3:2;
}
/** Called on the same absolute climate cells as field growth. A carried portion has zero travel time. */
export function advanceHeat(w:World,start:bigint,stop:bigint,t:number,rh:number):void{
 const s=profile(w);if(!s)return;
 const us=Number(stop-start),load=heatPermille(t,rh);
 for(const r of w.residents){
  const p=s.people[r.id];if(!p||p.mode==='waiting'||r.status!=='alive'||r.residency==='outside')continue;
  if(!r.inside&&r.activity?.action.type!=='sleep'){
   p.heat=load;
   const milli=Math.round(load*.25),acc=us*milli+p.remainder,extra=Math.floor(acc/1000);
   p.remainder=acc%1000;
   const meter=w.frontierSeasons!.thirst;
   const added=Math.min(extra,Math.max(0,dailyMeter-meter[r.id]));meter[r.id]+=added;p.extraThirstUs+=added;
   if(added)p.hotAt=w.minute;
   const loss=Math.min(Math.max(0,r.energy-40),physiologyDefaults.energyPerMinute*(load*.15/1000)*us/1e6);
   r.energy-=loss;p.heatEnergy+=loss;
  }
  const waiting=r.activity?.action.type==='wait'&&r.activity.path.length===0&&!r.activity.room?.path.length;
  if(p.mode!=='self'||!waiting||w.frontierSeasons!.thirst[r.id]<dailyMeter*.9||
    (w.waterSupply?.receipts.filter(t=>t.recipientId===r.id&&t.at>w.minute-DAY).reduce((n,t)=>n+t.quantity,0)??0)>=thermalPortionLimit(w,r.id)){p.alertUs=0;continue;}
  const before=p.alertUs;p.alertUs+=us;
  const overdue=Math.max(0,p.alertUs-60e6)-Math.max(0,before-60e6);
  const charge=Math.max(0,Math.min(3-p.dailyFatigue,r.energy-40,overdue/1e6*.015));
  if(charge&&p.dailyFatigue===0)emitLedgerEvent(w,{kind:'system',actors:[r.id],place:{...r.at},text:r.name+'携有可饮安全水，在高口渴下自主停留满一小时，开始记录轻度疲惫。'});
  r.energy-=charge;p.fatigue+=charge;p.dailyFatigue+=charge;
  if(s.definition!==FRONTIER_BODY_HEALTH||(age(w,r)??0)<18||w.frontierSeasons!.thirst[r.id]<dailyMeter*.95||p.alertUs<=90e6)continue;
  const elapsed=p.alertUs-Math.max(before,90e6);
  const history=p.thirstHealth??={today:0,total:0};
  const loss=Math.max(0,Math.min(1-history.today,r.health-70,elapsed/1e6*.01));
  if(loss<=0)continue;
  if(history.today===0)emitLedgerEvent(w,{kind:'hazard',actors:[r.id],place:{...r.at},text:r.name+'在有安全水可饮时选择继续停留，高口渴超过90分钟。继疲惫后开始损耗健康。'});
  r.health-=loss;history.today+=loss;history.total+=loss;
 }
}
export function frontierBodyNote(w:World,r:Resident):string|undefined{
 const profileState=profile(w);if(!profileState)return;
 const p=profileState.people[r.id];if(!p)return '身体观察已登记，等待首个实际生活时段。';
 const health=profileState.definition===FRONTIER_BODY_HEALTH?'。久渴累计损耗健康 '+(p.thirstHealth?.total??0).toFixed(2):'';
 return '身体观察 · '+p.reason+'。当前热湿负荷 '+Math.round(p.heat/10)+'%，热湿累计多耗体力 '+p.heatEnergy.toFixed(2)+'，高口渴久候累计消耗 '+p.fatigue.toFixed(2)+health+'。当前睡眠恢复为基准的 '+(frontierSleepFactor(w,r)*100).toFixed(1)+'%。';
}
export function validateFrontierBody(w:World,b:FrontierBody|undefined):void{
 if(b===undefined)return;
 if(!b||!localRules(w)||b.version!==1||![FRONTIER_BODY,FRONTIER_BODY_HEALTH].includes(b.definition)||b.worldId!==w.id||!Number.isFinite(b.requestedAt)||b.requestedAt<0||b.requestedAt>w.minute||!Number.isFinite(b.enabledAt)||b.enabledAt<b.requestedAt||b.enabledAt>w.minute||b.suspendedAt!==null&&(!Number.isFinite(b.suspendedAt)||b.suspendedAt<b.enabledAt||b.suspendedAt>w.minute)||!b.people)throw Error('frontier_body_invalid_binding');
 for(const [id,p] of Object.entries(b.people)){
  const stamp=(v:number|null)=>v===null||Number.isFinite(v)&&v>=b.requestedAt&&v<=w.minute;
  if(p?.thirstHealth!==undefined&&(!p.thirstHealth||!Number.isFinite(p.thirstHealth.total)||!Number.isFinite(p.thirstHealth.today)||p.thirstHealth.today<0||p.thirstHealth.today>1||p.thirstHealth.total<p.thirstHealth.today))throw Error('frontier_body_invalid_thirst_health');
  if(!p||!w.residents.some(r=>r.id===id)||!['waiting','self','guardian'].includes(p.mode)||!stamp(p.firstQualified)||!stamp(p.hotAt)||
   typeof p.reason!=='string'||(p.proof===null?p.proofIndex!==null:!Number.isSafeInteger(p.proofIndex)||!w.waterSupply?.receipts.some((t,i)=>i===p.proofIndex&&t.id===p.proof&&t.recipientId===id&&t.at>b.requestedAt))||
   !Number.isSafeInteger(p.sleepPermille)||p.sleepPermille<750||p.sleepPermille>1000||![p.heat,p.extraThirstUs,p.remainder,p.alertUs,p.day].every(n=>Number.isSafeInteger(n)&&n>=0)||p.heat>1000||p.remainder>=1000||
   ![p.heatEnergy,p.fatigue,p.dailyFatigue].every(n=>Number.isFinite(n)&&n>=0)||p.dailyFatigue>3||p.mode!=='waiting'&&(p.proof===null||p.firstQualified===null))throw Error('frontier_body_invalid_reading');
 }
}
