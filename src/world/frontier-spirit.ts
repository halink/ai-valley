import {supportsFrontierSpirit} from '../shared/frontier-spirit.js';
export {supportsFrontierSpirit};
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {Building,Inventory,Item,World,WorldEvent,Resource} from '../shared/types.js';
import {itemLabels} from '../shared/items.js';
import {retainedOutdoorSites} from '../shared/land-use.js';
import {foodTransaction} from './food.js';
import {initializeCivic} from './civic.js';
import {initializeConstruction} from './construction.js';
import {constructionFootprint,constructionSiteError,constructionLand} from './construction-sites.js';
import {pastureContains} from './pasture.js';
import {same,reachableTiles,walkable} from './navigation.js';
import {mvpResourceItem} from './mvp-resources.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {applyS3Effect,removeUnusedSpiritBuilding,type SpiritS3Detail} from './valley-spirit-s3.js';
import {addFrontierIrrigation,fieldWater,frontierThirst,setFrontierThirst} from './frontier-seasons.js';
import {DAY} from './time.js';
import {ensureValleySpiritBody,onValleySpiritEffectApplied,resolveShrineAt,stepValleySpiritBody,validateValleySpiritBody,valleySpiritHomeName} from './valley-spirit-body.js';
import {recordMiracleWitnesses} from './valley-spirit-witness.js';
import {refreshSpiritWeatherWindows,spiritLegacyWeatherBaseline} from './valley-spirit-weather.js';
import {GUARDIAN_INTERVAL,selectGuardianRelief} from './valley-spirit-guardian-policy.js';
import {normalizeValleySpiritEffect,spiritReceiptResult,type ValleySpiritEffect,type ValleySpiritEffectFact,type ValleySpiritEffectResult} from './valley-spirit-intervention.js';

export const FRONTIER_SPIRIT_PAUSE='谷灵暂停开拓世界';
export const frontierSpiritTools:readonly ValleySpiritEffect['type'][]=['weather.set','guardian.set','clock.pause','clock.speed','clock.advance','resource.create','resource.remove','resource.place','resource.regrowth','land.set','building.create','building.repair','building.remove','resident.body','resident.relationship','message.deliver','soil.water','spirit.move','spirit.follow','spirit.roam'];
const reject=(commandId:string,message:string):ValleySpiritEffectResult=>({status:'rejected',commandId,message});
export function readFrontierSpiritReceipt(event:WorldEvent|undefined,commandId:string,digest:string):ValleySpiritEffectResult|undefined{
 if(!event)return;
 const fact=event.frontierSpiritEffect;
 if(!fact||fact.commandId!==commandId||fact.requestDigest!==digest)return reject(commandId,'此请求标识已用于另一项干预。');
 return spiritReceiptResult(event,fact,'duplicate');
}
type Change=ReturnType<typeof applyS3Effect>;
type Stocks=Extract<ValleySpiritEffect,{type:'resource.create'|'resource.remove'}>;
function changeStock(w:World,e:Stocks):Change{
 const targets=[...w.residents,...w.resources,...w.buildings].filter(t=>t.id===e.targetId);
 if(targets.length!==1)return {error:'没有找到唯一的现存目标。'};
 const target=targets[0],delta=e.type==='resource.create'?e.amount:-e.amount;
 let before:number,apply:(after:number)=>void,subject:string;
 if('inventory' in target){
  if(target.status!=='alive'||target.residency==='outside'||target.regionalLocation)return {error:'只能改变在谷且存活居民的个人库存。'};
  before=target.inventory[e.item]??0;subject=target.name+'的随身库存';
  apply=after=>foodTransaction(w,()=>{target.inventory[e.item]=after;target.revision++;});
 }else if('door' in target){
  if(target.ownerId!=='commons'||target.condition<=0)return {error:'此处没有可用的公共仓储。'};
  initializeCivic(w);
  const stock:Inventory=w.civic!.stores[target.id]??{};
  before=stock[e.item]??0;subject=target.name+'的公共库存';
  // Existing service budgets rely on public stores. They can only be taken through their agreements.
  if(delta<0)return {error:'公共库存可能已承诺给既有服务，可从自有随身库存或自然采集点减少。'};
  const total=w.economy!.treasuryStock[e.item]??0;
  if(!Number.isSafeInteger(total+delta))return {error:'公共库存数超出范围。'};
  apply=after=>foodTransaction(w,()=>{w.civic!.stores[target.id]=stock;stock[e.item]=after;w.economy!.treasuryStock[e.item]=total+delta;});
 }else{
  if(mvpResourceItem(w,target)!==e.item)return {error:'物资与这个采集点的实际种类不同。'};
  before=target.amount;subject=itemLabels[e.item]+'采集点';
  if(before+delta>target.max)return {error:'现有采集点余量加补入数量超过其容量，可选择另一处或设置新采集点。'};
  apply=after=>{target.amount=after;};
 }
 const after=before+delta;
 if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(after)||after<0)return {error:'当前的实际库存不足或无效。'};
 apply(after);
 return {text:`谷灵将${subject}的${itemLabels[e.item]}由 ${before} 份调整为 ${after} 份。`,detail:{before,after},place:'door'in target?target.door:target.at};
}
function placeResource(w:World,e:Extract<ValleySpiritEffect,{type:'resource.place'}>,commandId:string):Change{
 initializeConstruction(w);
 const at=e.at,idx=at.y*w.map.width+at.x,id='frontier-spirit-source:'+commandId;
 if(e.item==='fruit')return {error:'正式山谷的水果来自果树。此处可设浆果采集点。'};
 if(at.x<1||at.y<1||at.x>=w.map.width-1||at.y>=w.map.height-1||w.map.tiles[idx]!=='grass'||!walkable(w,at)||
  constructionLand(w,at)||pastureContains(w,at)||retainedOutdoorSites(w).some(p=>same(p,at))||
  w.plots.some(p=>same(p.at,at))||w.resources.some(p=>same(p.at,at))||w.graves.some(p=>same(p.at,at))||
  w.buildings.some(b=>same(b.door,at))||w.residents.some(r=>r.residency!=='outside'&&same(r.at,at))||same(w.map.entrance,at)||same(resolveShrineAt(w),at)||
  w.infrastructure?.assets.some(a=>a.retiredAt===null&&(a.tiles.some(t=>same(t.at,at))||a.anchors?.some(t=>same(t,at)))))
  return {error:'请选择未占用、没有既有用地或通行权益的可达草地。'};
 const kind=e.item==='water'?'spring':e.item==='wood'?'tree':e.item==='stone'?'rock':'bush';
 const resource:Resource={id,kind,at:{...at},amount:e.amount,max:e.amount,lastHarvest:w.minute,regrowthDays:0};
 const before=reachableTiles(w);
 if(!before[idx])return {error:'该地点当前不可达。'};
 const next={...w,resources:[...w.resources,resource]},after=reachableTiles(next);
 if(before.some((seen,i)=>seen&&i!==idx&&!after[i]))return {error:'此处设置采集点会切断既有通路。'};
 w.resources.push(resource);
 return {text:`谷灵在（${at.x},${at.y}）设下可实际采集的${e.amount}份${itemLabels[e.item]}。`,detail:{before:0,after:e.amount,createdResourceId:id},place:at};
}
function build(w:World,e:Extract<ValleySpiritEffect,{type:'building.create'}>,id:string):Change{
 initializeConstruction(w);
 const spec=constructionFootprint(w,{type:'construction',operation:'propose',scope:'public',kind:e.kind,at:e.at});
 if(!spec)return {error:'没有可使用的正式建筑模板。'};
 const rule=w.activeDefinitions['construction/rules'];
 const building:Building={id:'frontier-spirit-building:'+id,name:e.name,kind:e.kind,at:spec.at,door:spec.door,width:spec.width,height:spec.height,definition:spec.definition,capacity:spec.capacity,condition:100,ownerId:'commons',residents:[]};
 const shrine=resolveShrineAt(w);
 if(same(shrine,building.door)||shrine.x>=building.at.x&&shrine.x<building.at.x+building.width&&shrine.y>=building.at.y&&shrine.y<building.at.y+building.height)return {error:`请选择${valleySpiritHomeName(w)}以外的建址。`};
 const error=constructionSiteError(w,{...building,mode:'new',base:null,ruleVersion:w.definitions[rule].version},true);
 if(error)return {error};
 w.buildings.push(building);
 return {text:`谷灵在（${building.at.x},${building.at.y}）建成公共空屋「${building.name}」，有${building.capacity}个登记床位。`,detail:{before:null,after:building.id,createdBuildingId:building.id},place:building.door};
}
function change(w:World,e:ValleySpiritEffect,id:string,origin:'player'|'guardian',creation?:WorldEvent):Change{
 switch(e.type){
 case 'resource.create':case 'resource.remove':return changeStock(w,e);
 case 'resource.place':return placeResource(w,e,id);
 case 'resource.regrowth':{
  const r=w.resources.find(node=>node.id===e.targetId);
  if(!r||r.kind==='rock'||r.id.startsWith('frontier-spirit-source:')||!(r.max>0))return {error:'请选择可自然恢复的树、灌木或泉。'};
  const before=r.regrowthDays>0?r.max/r.regrowthDays:0;
  r.regrowthDays=e.perDay>0?r.max/e.perDay:0;
  return {text:`谷灵将此处的自然恢复调至每日 ${e.perDay} 份，当前仍有 ${r.amount} 份。`,detail:{before,after:e.perDay},place:r.at};
 }
 case 'land.set':{
  const at=e.at,previous=w.map.tiles[at.y*w.map.width+at.x];
  if(!previous||['water','bridge','road'].includes(previous)||['water','bridge','road'].includes(e.tile))return {error:'已有水系与交通设施须按实际水域、桥路与码头规则修改。'};
  if(constructionLand(w,at)||pastureContains(w,at)||retainedOutdoorSites(w).some(p=>same(p,at))||
    w.infrastructure?.assets.some(a=>a.retiredAt===null&&[...a.tiles.map(tile=>tile.at),...(a.anchors??[a.access])].some(p=>same(p,at)))||
    w.frontierHazards?.beasts.some(animal=>animal.status==='alive'&&(same(animal.at,at)||same(animal.den,at)))||
    w.industry?.animals.some(animal=>animal.at&&!animal.inside&&same(animal.at,at)))return {error:'此处有登记的用地、动物、设施或原址实物。'};
  return applyS3Effect(w,e,id,origin);
 }
 case 'building.remove':{
  const b=w.buildings.find(building=>building.id===e.targetId);
  const f=creation?.frontierSpiritEffect;
  if(!b||!f||f.effect.type!=='building.create'||!('detail'in f)||f.detail.createdBuildingId!==b.id||b.ownerId!=='commons'||b.residents.length)return {error:'只能拆除有建造原始回执的空置谷灵公共建筑。'};
  if(w.culture?.events.some(v=>v.buildingId===b.id)||w.waterSupply?.vessels.some(v=>v.buildingId===b.id)||
    w.residents.some(r=>r.homeInvitation?.buildingId===b.id)||w.civic?.stores[b.id]||w.duties?.shifts.some(v=>v.buildingId===b.id))return {error:'此建筑仍有活动、家户安排、供水、储备或公共岗位。'};
  return removeUnusedSpiritBuilding(w,b);
 }
 case 'building.create':return build(w,e,id);
 case 'soil.water':{
  if(!w.frontierSeasons)return applyS3Effect(w,e,id,origin);
  const plot=w.plots.find(p=>p.id===e.targetId),field=w.frontierSeasons.fields[e.targetId];
  if(!plot||!field)return {error:'未找到有水账的目标田块。'};
  const before=fieldWater(field);addFrontierIrrigation(w,plot.id,e.amount,'spiritWater');
  if(plot.crop)plot.crop.wateredDay=Math.floor(w.minute/DAY);
  const after=fieldWater(field);
  return {text:`谷灵降甘露润泽（${plot.at.x},${plot.at.y}）的田地，土壤水分 ${before} → ${after}，神力来水 ${e.amount} 单列入账。`,detail:{before,after},place:plot.at};
 }
 case 'resident.body':{
  if(e.field!=='thirst'||!w.frontierSeasons)return applyS3Effect(w,e,id,origin);
  const r=w.residents.find(p=>p.id===e.targetId);
  if(!r||r.residency==='outside'||r.regionalLocation||r.status!=='alive'||!Number.isSafeInteger(r.revision+1))return {error:'仅可改变在谷存活居民的口渴。'};
  const before=frontierThirst(w,r),after=setFrontierThirst(w,r,e.value);
  if(before===undefined||after===undefined)return {error:'此人没有已启用的口渴记录。'};
  r.revision++;
  return {text:`谷灵改变${r.name}的口渴（${before.toFixed(2)} → ${after.toFixed(2)}）。`,detail:{before,after},place:r.at};
 }
 case 'spirit.move':case 'spirit.follow':case 'spirit.roam':
 case 'resident.relationship':case 'building.repair':case 'message.deliver':case 'clock.speed':return applyS3Effect(w,e,id,origin);
 case 'guardian.set':{
  const state=w.frontierSpirit??={},view={...w,valleySpiritGuard:state.guard};
  const result=applyS3Effect(view,e,id,origin);
  if(!('error'in result))state.guard=view.valleySpiritGuard;
  return result;
 }
 case 'clock.pause':case 'clock.advance':{
  if(w.clock.paused&&w.clock.reason!==FRONTIER_SPIRIT_PAUSE)return {error:'世界因其他原因停表，当前不能由谷灵解除。'};
  if(e.type==='clock.advance'){
   const until=w.minute+e.minutes;
   if(!Number.isSafeInteger(Math.ceil(until)))return {error:'目标时间超出范围。'};
   const before=w.frontierSpiritAdvance?.until??null;
   w.clock.paused=false;w.clock.reason=null;w.frontierSpiritAdvance={until,pauseAtEnd:e.pauseAtEnd};
   return {text:`谷灵安排继续运行 ${e.minutes} 游戏分钟${e.pauseAtEnd?'后暂停':''}。`,detail:{before,after:until},place:w.map.entrance};
  }
  const before=w.clock.paused;w.clock.paused=e.paused;w.clock.reason=e.paused?FRONTIER_SPIRIT_PAUSE:null;
  delete w.frontierSpiritAdvance;
  return {text:e.paused?'谷灵已暂停世界时间。':'谷灵已恢复世界时间。',detail:{before,after:e.paused},place:w.map.entrance};
 }
 default:return {error:'此工具在当前正式开拓世界还没有可执行的效果。'};
 }
}
export function applyFrontierSpirit(w:World,id:string,value:unknown,digest:string,origin:'player'|'guardian'='player',creation?:WorldEvent):ValleySpiritEffectResult{
 if(!supportsFrontierSpirit(w)||!/^[A-Za-z0-9._:-]{16,80}$/.test(id)||!/^[a-f0-9]{64}$/.test(digest))return reject(id,'当前世界或请求标识无效。');
 const e=normalizeValleySpiritEffect(value);
 if(!e||!frontierSpiritTools.includes(e.type))return reject(id,'当前正式工具无法执行这个效果。');
 if(origin==='guardian'&&(w.frontierSpirit?.guard?.lastCheckedAt!==w.minute||!isDeepStrictEqual(e,selectGuardianRelief(w))))return reject(id,'当前授权或在场情况已改变。');
 const base={commandId:id,requestDigest:digest,origin};
 const state=w.frontierSpirit??={};
 if(e.type==='weather.set'){
  const startsAt=e.start==='now'?w.minute:(Math.floor(w.minute/DAY)+1)*DAY,endsAt=startsAt+e.durationMinutes;
  const fact:ValleySpiritEffectFact={...base,effect:e,startsAt,endsAt,previousWeather:spiritLegacyWeatherBaseline(w)};
  const event=emitLedgerEvent(w,{kind:'system',actors:[],place:resolveShrineAt(w),frontierSpiritEffect:fact,text:`谷灵${e.start==='now'?'使山谷':'安排明日起山谷'}${e.condition==='rain'?'降雨':'放晴'}，持续 ${e.durationMinutes} 游戏分钟。`});
  (state.weatherIds??=[]).push(event.id);refreshSpiritWeatherWindows(w);
  if(e.start==='now')w.weather=e.condition;
  onValleySpiritEffectApplied(w,event);recordMiracleWitnesses(w,event);
  return spiritReceiptResult(event,fact,e.start==='now'?'applied':'scheduled');
 }
 const result=change(w,e,id,origin,creation);if('error'in result)return reject(id,result.error);
 const detail:SpiritS3Detail=result.detail;
 const fact:ValleySpiritEffectFact=e.type==='resource.create'?{...base,effect:e,amount:e.amount,before:Number(detail.before),after:Number(detail.after)}:{...base,effect:e,detail};
 const entry={kind:'system' as const,actors:[],place:{...result.place},frontierSpiritEffect:fact,text:(origin==='guardian'?'自主守护：':'')+result.text};
 const event=result.recipient?emitEvent(w,{...entry,roomId:result.recipient.inside,roomAt:result.recipient.roomAt,witnesses:[result.recipient.id]}):emitLedgerEvent(w,entry);
 if(result.recipient){if(!event.witnesses.includes(result.recipient.id))throw Error('正式谷灵消息未送达');result.recipient.revision++;}
 result.relationEvidence?.(event.id);
 if(e.type==='clock.speed')state.speedId=event.id;
 if(e.type==='guardian.set'){state.authorizationId=event.id;if(e.scope)state.scopeId=event.id;}
 if(origin==='guardian')state.guardianIds=[...(state.guardianIds??[]),event.id].slice(-8);
 onValleySpiritEffectApplied(w,event);recordMiracleWitnesses(w,event);
 return spiritReceiptResult(event,fact,e.type==='clock.advance'?'scheduled':'applied');
}

export function validateFrontierSpirit(w:World):void{
 const state=w.frontierSpirit;if(!state)return;
 if(!supportsFrontierSpirit(w))throw Error('无效的开拓谷灵存档');
 if(state.speedId){
  const speed=w.events.find(e=>e.id===state.speedId)?.frontierSpiritEffect?.effect;
  if(speed?.type!=='clock.speed'||speed.realMinutesPerDay!==w.clock.realMinutesPerDay)throw Error('开拓谷灵调速回执与实时时钟不一致');
 }
 if(state.body)validateValleySpiritBody({...w,valleySpiritBody:state.body});
 if(state.guard){
  const source=w.events.find(e=>e.id===state.authorizationId)?.frontierSpiritEffect;
  const scoped=w.events.find(e=>e.id===state.scopeId)?.frontierSpiritEffect?.effect;
  if(!source||source.origin!=='player'||source.effect.type!=='guardian.set'||state.guard.enabled!==source.effect.enabled||
   (state.scopeId!==undefined&&scoped?.type!=='guardian.set')||!isDeepStrictEqual(state.guard.scope,scoped?.type==='guardian.set'?scoped.scope:undefined)||
   state.guard.lastCheckedAt!==undefined&&(!Number.isFinite(state.guard.lastCheckedAt)||state.guard.lastCheckedAt>w.minute))throw Error('找不到开拓谷灵守护的有效授权');
 }
 if(state.weatherIds?.some(id=>!w.events.some(e=>e.id===id&&e.frontierSpiritEffect?.effect.type==='weather.set'))||
  state.guardianIds?.some(id=>!w.events.some(e=>e.id===id&&e.frontierSpiritEffect?.origin==='guardian')))throw Error('开拓谷灵时段或守护回执缺失');
}

/** Called after a real rules step. There is no wall-clock catch-up or queued relief. */
export function advanceFrontierSpirit(w:World,elapsed:number):void{
 ensureValleySpiritBody(w);stepValleySpiritBody(w,elapsed);
 const state=w.frontierSpirit!;
 if(state.weatherIds?.length&&Math.floor(w.minute/DAY)!==Math.floor((w.minute-elapsed)/DAY)){
  const keep=new Set(w.events.filter(e=>e.at>=w.minute-4*DAY&&e.frontierSpiritEffect?.effect.type==='weather.set').map(e=>e.id));
  state.weatherIds=state.weatherIds.filter(id=>keep.has(id));
 }
 const guard=state.guard;
 if(!guard?.enabled||w.clock.paused||guard.lastCheckedAt!==undefined&&w.minute-guard.lastCheckedAt<GUARDIAN_INTERVAL)return;
 guard.lastCheckedAt=w.minute;
 const effect=selectGuardianRelief(w);if(!effect)return;
 const digest=createHash('sha256').update(JSON.stringify(['frontier-guardian/1',w.id,w.minute,effect])).digest('hex');
 applyFrontierSpirit(w,'fg:'+digest,effect,digest,'guardian');
}
