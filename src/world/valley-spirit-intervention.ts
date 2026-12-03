import type {Building,Item,Resource,ValleySpiritGuardianScope,Vec,World,WorldEvent} from '../shared/types.js';
import {itemKeys,itemLabels} from '../shared/items.js';
import {isDeepStrictEqual} from 'node:util';
import {DAY} from './time.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {mvpResourceItem} from './mvp-resources.js';
import {refreshMvpClimatePoint,validateMvpClimate} from './mvp-climate-state.js';
import {resetSoilSegment} from './mvp-soil.js';
import {MVP_CLIMATE_MAX_MINUTE,minuteToClimateUs} from './mvp-climate.js';
import {naturalLegacyWeather,refreshSpiritWeatherWindows,spiritLegacyWeatherBaseline,spiritWeatherWindows} from './valley-spirit-weather.js';
import {canRestoreSolidResource,distance,reachableTiles,walkable} from './navigation.js';
import {berryApproachPath} from './berry-observation.js';
import {clearSight} from './outdoor-observation.js';
import {applyS3Effect,normalizeGuardianScope,normalizeS3Effect,validateS3Receipt,type SpiritS3Detail,type SpiritOrigin,type ValleySpiritS3Effect} from './valley-spirit-s3.js';
import {GUARDIAN_COOLDOWN,GUARDIAN_INTERVAL,guardianIncrease,guardianReliefKey,guardianScopeAllows,selectGuardianRelief} from './valley-spirit-guardian-policy.js';
import {onValleySpiritEffectApplied,resolveShrineAt,validateValleySpiritBody} from './valley-spirit-body.js';
import {recordMiracleWitnesses} from './valley-spirit-witness.js';
export type {SpiritOrigin} from './valley-spirit-s3.js';

type WeatherEffect={type:'weather.set';condition:'sun'|'rain';start:'now'|'tomorrow';durationMinutes:number};
type ResourceEffect={type:'resource.create';item:Item;amount:number;targetId:string};
export type ValleySpiritEffect=WeatherEffect|ResourceEffect|ValleySpiritS3Effect;
type FactBase={commandId:string;requestDigest:string;origin?:SpiritOrigin};
export type ValleySpiritEffectFact=
 |(FactBase&{effect:WeatherEffect;startsAt:number;endsAt:number;previousWeather:World['weather']})
 |(FactBase&{effect:ResourceEffect;amount:number;before:number;after:number;createdResourceId?:string})
 |(FactBase&{origin:SpiritOrigin;effect:ValleySpiritS3Effect;detail:SpiritS3Detail});
export interface ValleySpiritEffectResult {
 status:'applied'|'scheduled'|'duplicate'|'rejected';commandId:string;message:string;
 eventId?:string;effect?:ValleySpiritEffect;origin?:SpiritOrigin;startsAt?:number;endsAt?:number;amount?:number;targetId?:string;createdResourceId?:string;createdBuildingId?:string;detail?:SpiritS3Detail;
}
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const idValid=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9._:-]{1,100}$/.test(id);
const digestValid=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const safe=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=MVP_CLIMATE_MAX_MINUTE&&!Object.is(v,-0);
const standardItems:readonly Item[]=['berry','fruit','water','wood','stone','seed','turnip','meal'];
const seasonalItems:readonly Item[]=['springSeed','summerSeed','winterSeed','springRoot','summerRoot','winterRoot'];
const rejected=(commandId:string,message:string):ValleySpiritEffectResult=>({status:'rejected',commandId,message});
const weatherName=(v:World['weather'])=>v==='rain'?'下雨':'晴朗';
const windowStart=(at:number,effect:WeatherEffect)=>effect.start==='now'?at:(Math.floor(at/DAY)+1)*DAY;
const foodSiteId=(commandId:string)=>'valley-spirit-resource:'+commandId;

export function normalizeValleySpiritEffect(value:unknown):ValleySpiritEffect|undefined{
 if(exact(value,['type','condition','start','durationMinutes'])&&value.type==='weather.set'&&(value.condition==='sun'||value.condition==='rain')&&(value.start==='now'||value.start==='tomorrow')&&
  safe(value.durationMinutes)&&value.durationMinutes>=1&&value.durationMinutes<=DAY)
  return {type:value.type,condition:value.condition,start:value.start,durationMinutes:value.durationMinutes};
 if(exact(value,['type','item','amount','targetId'])&&value.type==='resource.create'&&typeof value.item==='string'&&itemKeys.includes(value.item as Item)&&
  safe(value.amount)&&value.amount>=1&&value.amount<=100&&typeof value.targetId==='string'&&value.targetId.length>0&&value.targetId.length<=500)
  return {type:value.type,item:value.item as Item,amount:value.amount,targetId:value.targetId};
 return normalizeS3Effect(value);
}
/** Only the ordinary MVP writer retains the complete event ledger and uses
 * the same physical rules. Sealed experiments and formal custody data are
 * not converted or silently treated as compatible. */
export function supportsValleySpiritEffects(w:World):boolean{
 return w.mode==='validation'&&typeof w.id==='string'&&w.id.startsWith('godot-mvp-')&&time(w.minute)&&safe(w.revision)&&
  (w.weather==='sun'||w.weather==='rain')&&!!w.map&&Array.isArray(w.buildings)&&Array.isArray(w.plots)&&
  !Object.hasOwn(w,'simulationOnly')&&!Object.hasOwn(w,'mvpSeasonalModelVersion')&&!Object.hasOwn(w,'formalRainProvenance')&&
  !Object.hasOwn(w.mvpClimate??{},'spiritEffects')&&!Object.hasOwn(w.mvpClimate??{},'spiritFruitSettlement')&&
  !Object.hasOwn(w,'formalBerryFixtureAnchor')&&!w.food&&Array.isArray(w.events)&&Array.isArray(w.residents)&&Array.isArray(w.resources);
}
/** Validate what a historical rescue receipt itself can prove. The live
 * writer checks the actual current need; no historical simulation/replay. */
function boundedGuardianReceipt(w:World,f:ValleySpiritEffectFact):boolean {
 const e=f.effect;
 if(e.type==='resident.body'&&'detail'in f)return e.field==='health'&&typeof f.detail.before==='number'&&f.detail.before>0&&f.detail.before<=25&&e.value===guardianIncrease(f.detail.before,15,40);
 if(e.type==='building.repair'&&'detail'in f)return typeof f.detail.before==='number'&&f.detail.before>=0&&f.detail.before<40&&e.condition===guardianIncrease(f.detail.before,10,50);
 if(e.type!=='resource.create'||!('amount'in f)||'createdResourceId'in f||e.targetId.startsWith('valley-spirit-resource:'))return false;
 if(w.residents.some(r=>r.id===e.targetId))return f.before===0&&(e.item==='water'&&e.amount===1||e.item==='berry'&&e.amount===2);
 // Historical total supply/capacity is not in the receipt. Check the
 // persisted low opening stock and bounded addition, not today's source.
 return !w.buildings.some(b=>b.id===e.targetId)&&['berry','fruit','water'].includes(e.item)&&f.before<=2&&e.amount<=3;
}
/** New facts have one and only one native event identity. The current weather
 * interval is recovered from those facts, not blindly reconstructed on load. */
export function validateValleySpiritEffects(w:World):void{
 validateValleySpiritBody(w);
 const entries=Array.isArray(w.events)?w.events.filter(e=>Object.hasOwn(e,'valleySpiritEffect')):[];
 const guard=w.valleySpiritGuard,advance=w.valleySpiritAdvance;
 if(Object.hasOwn(w,'valleySpiritGuard')&&(!guard||!exact(guard,['enabled',...(Object.hasOwn(guard,'lastCheckedAt')?['lastCheckedAt']:[]),...(Object.hasOwn(guard,'scope')?['scope']:[])])||typeof guard.enabled!=='boolean'||Object.hasOwn(guard,'lastCheckedAt')&&(!time(guard.lastCheckedAt)||guard.lastCheckedAt>w.minute)||Object.hasOwn(guard,'scope')&&!normalizeGuardianScope(guard.scope)))throw Error('valley_spirit_guard_state');
 if(Object.hasOwn(w,'valleySpiritClockPaused')&&(w.valleySpiritClockPaused!==true||!w.clock.paused))throw Error('valley_spirit_manual_pause_state');
 if(Object.hasOwn(w,'valleySpiritAdvance')&&(!advance||!exact(advance,['until','pauseAtEnd'])||!time(advance.until)||advance.until<w.minute||typeof advance.pauseAtEnd!=='boolean'||w.valleySpiritClockPaused))throw Error('valley_spirit_advance_state');
 if(!entries.length){if(guard?.enabled||guard?.lastCheckedAt!==undefined||guard?.scope!==undefined||w.valleySpiritClockPaused||advance)throw Error('valley_spirit_control_missing_authorization');
  if(w.buildings?.some(b=>b.id.startsWith('valley-spirit-building:'))||w.resources?.some(r=>r.id.startsWith('valley-spirit-resource:')))throw Error('valley_spirit_created_object_missing_receipt');
  refreshSpiritWeatherWindows(w,entries);return;}
 if(!supportsValleySpiritEffects(w))throw Error('valley_spirit_effects_unsupported_world');
 const commands=new Set<string>(),eventIds=new Set<string>(),createdResourceIds=new Set<string>();
 for(const event of entries){
  const f=event.valleySpiritEffect,eff=normalizeValleySpiritEffect(f?.effect);
  const prefix=w.id+':event:',suffix=typeof event.id==='string'&&event.id.startsWith(prefix)?event.id.slice(prefix.length):'';
  if(!f||!eff||!idValid(f.commandId)||!digestValid(f.requestDigest)||commands.has(f.commandId)||eventIds.has(event.id)||
   Object.hasOwn(f,'origin')&&f.origin!=='player'&&f.origin!=='guardian'||
   !/^[1-9][0-9]*$/.test(suffix)||Number(suffix)>w.revision||event.kind!=='system'||event.actors.length!==0||
   (eff.type==='message.deliver'?event.observerOnly===true||event.witnesses.length!==1||event.witnesses[0]!==eff.targetId:event.observerOnly!==true||event.witnesses.length!==0)||
   !time(event.at)||event.at>w.minute||typeof event.text!=='string'||!event.text)throw Error('valley_spirit_effect_invalid_fact');
  commands.add(f.commandId);eventIds.add(event.id);
  const base=['commandId','requestDigest','effect',...(Object.hasOwn(f,'origin')?['origin']:[])];
  if(eff.type==='weather.set'){
   if(!('startsAt'in f)||!exact(f,[...base,'startsAt','endsAt','previousWeather'])||!time(f.startsAt)||!time(f.endsAt)||f.startsAt!==windowStart(event.at,eff)||f.endsAt!==f.startsAt+eff.durationMinutes||
    (f.previousWeather!=='sun'&&f.previousWeather!=='rain'))throw Error('valley_spirit_effect_invalid_weather');
  }else if(eff.type==='resource.create'){
   if(!('amount'in f)||!exact(f,[...base,'amount','before','after',...('createdResourceId'in f?['createdResourceId']:[])])||
    f.amount!==eff.amount||!safe(f.before)||!safe(f.after)||f.after-f.before!==eff.amount)throw Error('valley_spirit_effect_invalid_resource');
   if('createdResourceId'in f){
    const sources=w.resources.filter(r=>r.id===f.createdResourceId),node=sources[0];
    if(f.createdResourceId!==foodSiteId(f.commandId)||f.before!==0||sources.length!==1||!node||node.kind!=='bush'||
     !['berry','fruit'].includes(eff.item)||mvpResourceItem(w,node)!==eff.item||node.max!==f.after||!safe(node.amount)||node.amount>node.max||
     node.at.x!==event.place.x||node.at.y!==event.place.y||!safe(node.at.x)||!safe(node.at.y)||node.at.x<=0||node.at.y<=0||node.at.x>=w.map.width-1||node.at.y>=w.map.height-1||node.regrowthDays!==0||Object.hasOwn(w.mvpResources?.renewal??{},node.id))
     throw Error('valley_spirit_effect_invalid_public_food_site');
    createdResourceIds.add(f.createdResourceId!);
   }
  }else{
   if(!('detail'in f)||!f.origin||!exact(f,[...base,'detail'])||!validateS3Receipt(w,event,eff,f.detail,f.commandId,f.origin))throw Error('valley_spirit_effect_invalid_s3_fact');
   if(eff.type==='resource.place'&&f.detail.createdResourceId)createdResourceIds.add(f.detail.createdResourceId);
  }
 }
 if(w.resources.some(r=>r.id.startsWith('valley-spirit-resource:')&&!createdResourceIds.has(r.id)))throw Error('valley_spirit_created_object_missing_receipt');
 const ordered=[...entries].sort((a,b)=>Number(a.id.slice((w.id+':event:').length))-Number(b.id.slice((w.id+':event:').length)));
 let authorized=false,everAuthorized=false,lastAid:number|undefined,pending:{until:number;pauseAtEnd:boolean}|undefined,manualRequested=false,previousMinute=-1;
 let activeScope:ValleySpiritGuardianScope|undefined;
 const reliefTimes=new Map<string,number>();
 const liveCreatedBuildings=new Set<string>();
 for(const event of ordered){
  const f=event.valleySpiritEffect!;
  if(event.at<previousMinute)throw Error('valley_spirit_effect_time_order');
  previousMinute=event.at;
  if(f.effect.type==='building.create'){
   if(!('detail'in f)||!f.detail.createdBuildingId||liveCreatedBuildings.has(f.detail.createdBuildingId))throw Error('valley_spirit_building_lifecycle');
   liveCreatedBuildings.add(f.detail.createdBuildingId);
  }
  if(f.effect.type==='building.remove'&&!liveCreatedBuildings.delete(f.effect.targetId))throw Error('valley_spirit_building_lifecycle');
  if(f.origin==='guardian'){
   const key=guardianReliefKey(f.effect),prior=key===undefined?undefined:reliefTimes.get(key);
   if(!authorized||!key||!guardianScopeAllows(w,activeScope,f.effect)||!boundedGuardianReceipt(w,f)||lastAid!==undefined&&event.at-lastAid<GUARDIAN_INTERVAL||prior!==undefined&&event.at-prior<GUARDIAN_COOLDOWN)
    throw Error('valley_spirit_guard_unauthorized_fact');
   lastAid=event.at;reliefTimes.set(key,event.at);
  }
  if(f.effect.type==='guardian.set'){
   if(!('detail'in f)||f.detail.before!==authorized)throw Error('valley_spirit_guard_policy_history');
   authorized=f.effect.enabled;
   if(f.effect.scope)activeScope={...f.effect.scope};
   if(authorized)everAuthorized=true;
  }
  if((f.effect.type==='clock.advance'||f.effect.type==='clock.pause')&&pending&&event.at>=pending.until){
   manualRequested=pending.pauseAtEnd;pending=undefined;
  }
  if(f.effect.type==='clock.advance'){pending={until:event.at+f.effect.minutes,pauseAtEnd:f.effect.pauseAtEnd};manualRequested=false;}
  if(f.effect.type==='clock.pause'){
   if(f.effect.paused)pending=undefined;
   manualRequested=f.effect.paused;
  }
 }
 if([...liveCreatedBuildings].some(id=>w.buildings.filter(b=>b.id===id).length!==1)||w.buildings.some(b=>b.id.startsWith('valley-spirit-building:')&&!liveCreatedBuildings.has(b.id)))throw Error('valley_spirit_building_lifecycle');
 if(authorized!==(guard?.enabled??false)||!isDeepStrictEqual(activeScope,guard?.scope))throw Error('valley_spirit_guard_policy_mismatch');
 if(guard?.lastCheckedAt!==undefined&&!everAuthorized||lastAid!==undefined&&(guard?.lastCheckedAt===undefined||guard.lastCheckedAt<lastAid))throw Error('valley_spirit_guard_check_mismatch');
 if(advance&&(!pending||advance.until!==pending.until||advance.pauseAtEnd!==pending.pauseAtEnd))throw Error('valley_spirit_advance_missing_authorization');
 if(pending&&pending.until>w.minute&&!advance)throw Error('valley_spirit_advance_missing_state');
 if(!!w.valleySpiritClockPaused!==(manualRequested||!!(!advance&&pending?.pauseAtEnd&&w.minute>=pending.until)))throw Error('valley_spirit_pause_missing_authorization');
 // The validator must examine the current receipt bytes even if a caller
 // changed an existing event in-place without growing the event array. Reuse
 // the already-selected entries instead of rescanning unrelated life events.
 const windows=refreshSpiritWeatherWindows(w,entries);
 const active=windows.find(v=>v.start<=w.minute&&w.minute<v.end);
 if(active&&w.weather!==active.condition)throw Error('valley_spirit_effect_weather_state_mismatch');
 if(!active){
  const last=windows.filter(v=>v.end<=w.minute).at(-1),day=Math.floor(w.minute/DAY);
  if(last&&w.weather!==(last.start===last.accepted&&Math.floor(last.start/DAY)===day?last.baseline:naturalLegacyWeather(w,day)))
   throw Error('valley_spirit_effect_weather_recovery_mismatch');
 }
}
/** Static mutations must agree with a newly committed effect. Do not bind
 * today's map, rate or runtime defaults to older historical receipts. */
function staticEffectKey(effect:ValleySpiritEffect):string|undefined {
 if(effect.type==='land.set')return `land:${effect.at.x}:${effect.at.y}`;
 if(effect.type==='resource.regrowth')return `regrowth:${effect.targetId}`;
 if(effect.type==='clock.speed')return 'clock.speed';
}
function assertStaticEffectState(w:World,effect:ValleySpiritEffect):void {
 if(effect.type==='land.set'&&(effect.at.x<=0||effect.at.y<=0||effect.at.x>=w.map.width-1||effect.at.y>=w.map.height-1||w.map.tiles[effect.at.y*w.map.width+effect.at.x]!==effect.tile))throw Error('valley_spirit_land_effect_not_applied');
 if(effect.type==='resource.regrowth'){
  const source=w.resources.find(r=>r.id===effect.targetId),rate=w.mvpResources?.renewal[effect.targetId];
  if(!source||!rate||rate.perDay!==effect.perDay||source.regrowthDays!==(effect.perDay?source.max/effect.perDay:0))throw Error('valley_spirit_regrowth_effect_not_applied');
 }
 if(effect.type==='clock.speed'&&w.clock.realMinutesPerDay!==effect.realMinutesPerDay)throw Error('valley_spirit_clock_speed_not_applied');
}
/** Normal commits may append effects but never erase or rewrite the receipt
 * of any accepted intervention. The ordinary event ledger is sufficient. */
export function assertValleySpiritEffectAdvance(previous:World|null,next:World):void{
 const priorCheck=previous?.valleySpiritGuard?.lastCheckedAt,nextCheck=next.valleySpiritGuard?.lastCheckedAt;
 if(priorCheck!==undefined&&(nextCheck===undefined||nextCheck!==priorCheck&&nextCheck-priorCheck<GUARDIAN_INTERVAL))throw Error('valley_spirit_guard_check_regression');
 const prior=previous?.events?.filter(e=>e.valleySpiritEffect)??[];
 const nextEvents=new Map(next.events.filter(e=>e.valleySpiritEffect).map(e=>[e.id,e]));
 if(prior.length&&(previous!.id!==next.id||prior.some(e=>!isDeepStrictEqual(nextEvents.get(e.id),e))))throw Error('valley_spirit_effect_receipt_changed');
 if(previous){const priorIds=new Set(prior.map(e=>e.id)),latest=new Map<string,ValleySpiritEffect>();
  for(const event of nextEvents.values())if(!priorIds.has(event.id)){const effect=event.valleySpiritEffect!.effect,key=staticEffectKey(effect);if(key)latest.set(key,effect);}
  for(const effect of latest.values())assertStaticEffectState(next,effect);
 }
}
export function spiritReceiptResult(event:WorldEvent,fact:ValleySpiritEffectFact,status:ValleySpiritEffectResult['status']):ValleySpiritEffectResult{
 const base={status,commandId:fact.commandId,eventId:event.id,message:event.text,effect:structuredClone(fact.effect),origin:fact.origin??'player' as SpiritOrigin};
 if('startsAt'in fact)return {...base,startsAt:fact.startsAt,endsAt:fact.endsAt};
 if('amount'in fact)return {...base,amount:fact.amount,targetId:fact.effect.targetId,...(fact.createdResourceId?{createdResourceId:fact.createdResourceId}:{})};
 return {...base,detail:structuredClone(fact.detail),...('amount'in fact.effect?{amount:fact.effect.amount}:{}),...('targetId'in fact.effect?{targetId:fact.effect.targetId}:{}),
  ...(fact.detail.createdResourceId?{createdResourceId:fact.detail.createdResourceId}:{}),...(fact.detail.createdBuildingId?{createdBuildingId:fact.detail.createdBuildingId}:{}),
  ...(fact.effect.type==='clock.advance'?{startsAt:event.at,endsAt:fact.detail.after as number}:{})};
}
function completed(draft:World,event:WorldEvent,status:'applied'|'scheduled'):ValleySpiritEffectResult{
 assertStaticEffectState(draft,event.valleySpiritEffect!.effect);
 validateValleySpiritEffects(draft);validateMvpClimate(draft);
 return spiritReceiptResult(event,event.valleySpiritEffect!,status);
}
export function readValleySpiritEffect(w:World,commandId:string,requestDigest:string):ValleySpiritEffectResult|undefined{
 if(!idValid(commandId)||!digestValid(requestDigest))return rejected(commandId,'干预请求标识无效。');
 if(!supportsValleySpiritEffects(w))return rejected(commandId,'当前世界尚不支持普通谷灵干预。');
 const events=w.events.filter(e=>e.valleySpiritEffect?.commandId===commandId);
 if(!events.length)return undefined;
 if(events.length!==1||events[0]!.valleySpiritEffect!.requestDigest!==requestDigest)return rejected(commandId,'此请求标识已被另一项干预使用，不能重复应用。');
 return spiritReceiptResult(events[0]!,events[0]!.valleySpiritEffect!,'duplicate');
}
/** Reuse ordinary finite gatherable food. The common house has no fictional
 * stock account: this is a real, visible, non-renewing outdoor source. */
function publicFoodSite(w:World,b:Building,effect:ResourceEffect,commandId:string):Resource|undefined{
 if(b.ownerId!=='commons'||b.condition<=0||!w.mvpResources||!['berry','fruit'].includes(effect.item)||w.resources.length>=256||!walkable(w,b.door))return;
 const id=foodSiteId(commandId);
 if([...w.resources,...w.buildings,...w.plots,...w.residents].some(v=>v.id===id))return;
 const reachable=reachableTiles(w),positions:Vec[]=[],shrineAt=resolveShrineAt(w);
 const protectedPoints=[w.map.entrance,shrineAt,...w.buildings.map(v=>v.door),
  ...w.residents.flatMap(r=>[r.at,...(r.activity?[r.activity.target,...r.activity.path]:[]),...(r.plan?.actions.flatMap(a=>a.type==='move'?[a.to]:[])??[])])];
 for(let y=Math.max(1,b.door.y-7);y<=Math.min(w.map.height-2,b.door.y+7);y++)
  for(let x=Math.max(1,b.door.x-7);x<=Math.min(w.map.width-2,b.door.x+7);x++){
   const at={x,y},steps=distance(at,b.door);
   if(steps<2||steps>7||w.map.tiles[y*w.map.width+x]!=='grass'||!reachable[y*w.map.width+x]||!walkable(w,at)||
    protectedPoints.some(p=>distance(p,at)<=1)||w.resources.some(r=>distance(r.at,at)<=1)||
    w.plots.some(p=>Math.max(Math.abs(p.at.x-x),Math.abs(p.at.y-y))<=1)||
    w.map.mvpGarden?.trees.some(t=>distance(t.at,at)<=1)||
    w.map.mvpGarden?.well&&distance(w.map.mvpGarden.well,at)<=1||
    w.buildings.some(v=>x>=v.at.x-1&&x<=v.at.x+v.width&&y>=v.at.y-1&&y<=v.at.y+v.height)||
    !clearSight(w,b.door,at))continue;
   positions.push(at);
  }
 positions.sort((a,bp)=>distance(a,b.door)-distance(bp,b.door)||a.y-bp.y||a.x-bp.x);
 for(const at of positions){
  const node:Resource={id,kind:'bush',at,amount:effect.amount,max:effect.amount,regrowthDays:0,lastHarvest:w.minute,...(effect.item==='fruit'?{foodItem:'fruit' as const}:{})};
  if(berryApproachPath(w,b.door,node)!==null)return node;
 }
}
/** The caller owns the cloned draft and its atomic commit. A rejected result
 * makes no write. An applied or scheduled result appends the actual receipt
 * to the existing event ledger, along with the real world change. */
export function applyValleySpiritEffect(draft:World,commandId:string,value:unknown,requestDigest:string,origin:SpiritOrigin='player'):ValleySpiritEffectResult{
 const prior=readValleySpiritEffect(draft,commandId,requestDigest);
 if(prior)return prior;
 if(!safe(draft.revision+1))return rejected(commandId,'世界版本已超出安全提交范围。');
 const effect=normalizeValleySpiritEffect(value);
 if(!effect)return rejected(commandId,'干预参数超出支持范围，世界没有改变。');
 try{validateValleySpiritEffects(draft);validateMvpClimate(draft);}
 catch{return rejected(commandId,'当前世界规则依赖不兼容，未进行干预。');}
 if(origin!=='player'&&origin!=='guardian'||origin==='guardian'&&(draft.valleySpiritGuard?.lastCheckedAt!==draft.minute||!isDeepStrictEqual(effect,selectGuardianRelief(draft))))
  return rejected(commandId,'当前自主守护策略没有根据真实需要批准此项干预。');
 if(effect.type==='weather.set'){
  const startsAt=windowStart(draft.minute,effect),endsAt=startsAt+effect.durationMinutes;
  if(!time(startsAt)||!time(endsAt)||effect.start==='tomorrow'&&minuteToClimateUs(startsAt)===minuteToClimateUs(draft.minute))
   return rejected(commandId,'这段天气时间超出世界时钟范围。');
  const overlaps=spiritWeatherWindows(draft).filter(v=>startsAt<v.end&&endsAt>v.start).length;
  const immediate=effect.start==='now',fact:ValleySpiritEffectFact={commandId,requestDigest,effect,origin,startsAt,endsAt,previousWeather:spiritLegacyWeatherBaseline(draft)};
  const replacement=overlaps?' 与其重叠的旧安排从本次起点取代，已发生的天气保留，旧安排不自动续回。':'';
  const event=emitLedgerEvent(draft,{kind:'system',actors:[],place:draft.map.entrance,valleySpiritEffect:fact,
   text:(immediate?`谷灵使山谷${weatherName(effect.condition)}，持续${effect.durationMinutes}个游戏分钟，随后由自然天气或其他未取代的安排接管。`:
    `谷灵安排明日零点开始${weatherName(effect.condition)}，持续${effect.durationMinutes}个游戏分钟；当前天气不变。`)+replacement});
  if(immediate){
   draft.weather=effect.condition;
   // Rebase the existing soil integrator at this actual boundary, keeping
   // all accumulated water/crop quantities and historical proofs intact.
   for(const plot of draft.mvpSoil?.plots??[])resetSoilSegment(draft,plot.plotId);
   refreshMvpClimatePoint(draft);
  }
  onValleySpiritEffectApplied(draft,event);
  recordMiracleWitnesses(draft,event);
  return completed(draft,event,immediate?'applied':'scheduled');
 }
 if(effect.type!=='resource.create'){
  const changed=applyS3Effect(draft,effect,commandId,origin);
  if('error'in changed)return rejected(commandId,changed.error);
  const fact:ValleySpiritEffectFact={commandId,requestDigest,effect,origin,detail:changed.detail};
  const text=(origin==='guardian'?'自主守护：':'')+changed.text;
  const event=changed.recipient?emitEvent(draft,{kind:'system',actors:[],place:changed.place,roomId:changed.recipient.inside,roomAt:changed.recipient.roomAt??null,witnesses:[changed.recipient.id],valleySpiritEffect:fact,text}):
   emitLedgerEvent(draft,{kind:'system',actors:[],place:changed.place,valleySpiritEffect:fact,text});
  if(changed.recipient){if(event.witnesses.length!==1||event.witnesses[0]!==changed.recipient.id)throw Error('valley_spirit_message_delivery_mismatch');changed.recipient.revision++;}
  changed.relationEvidence?.(event.id);
  onValleySpiritEffectApplied(draft,event);
  recordMiracleWitnesses(draft,event);
  return completed(draft,event,effect.type==='clock.advance'?'scheduled':'applied');
 }
 const residents=draft.residents.filter(r=>r.id===effect.targetId),sources=draft.resources.filter(r=>r.id===effect.targetId),buildings=draft.buildings.filter(b=>b.id===effect.targetId);
 if(residents.length+sources.length+buildings.length!==1||draft.plots.some(p=>p.id===effect.targetId))
  return rejected(commandId,'没有唯一可用的居民、自然采集点或公共建筑目标。');
 if(buildings.length===1){
  if(origin==='guardian')return rejected(commandId,'自主守护只补充既有自然采集点或居民实际库存，不创建公共节点。');
  const b=buildings[0]!,node=publicFoodSite(draft,b,effect,commandId);
  if(!node)return rejected(commandId,'共屋等公共建筑仅支持在安全可达的门外空地生成浆果或水果食物点；当前目标、物品或位置不可用。');
  draft.resources.push(node);
  const event=emitLedgerEvent(draft,{kind:'system',actors:[],place:node.at,valleySpiritEffect:{commandId,requestDigest,effect,origin,amount:effect.amount,before:0,after:effect.amount,createdResourceId:node.id},
   text:`谷灵在${b.name}门外（${node.at.x},${node.at.y}）生成${effect.amount}份${itemLabels[effect.item]}的有限公共采集点，不自然再生；居民按实际发现、自主前往采集，未增加虚构仓库库存。`});
  onValleySpiritEffectApplied(draft,event);
  recordMiracleWitnesses(draft,event);
  return completed(draft,event,'applied');
 }
 const person=residents[0],source=sources[0];
 let before:number,place:{x:number;y:number},targetName:string;
 if(person){
  if(person.status!=='alive'||person.residency==='outside'||person.regionalLocation||!(standardItems.includes(effect.item)||draft.mvpAgriculture&&seasonalItems.includes(effect.item)))
   return rejected(commandId,'当前居民或物品不支持直接生成；没有改变任何行动或库存。');
  before=person.inventory[effect.item]??0;place=person.at;targetName=person.name;
 }else{
  if(!source||mvpResourceItem(draft,source)!==effect.item||!safe(source.max)||source.amount+effect.amount>source.max||source.floodDamage&&source.floodDamage.clearedAt===null)
   return rejected(commandId,'自然采集点的物品、现状或余量不允许此次新增。');
  if(!canRestoreSolidResource(draft,source))return rejected(commandId,'该采集点正被占用或承担现有通路，不能恢复成实体障碍。');
  before=source.amount;place=source.at;targetName=itemLabels[effect.item]+'采集点';
 }
 if(!safe(before)||!safe(before+effect.amount)||person&&!safe(person.revision+1)||!safe(place.x)||!safe(place.y)||place.x>=draft.map.width||place.y>=draft.map.height)
  return rejected(commandId,'现有库存无法安全增加。');
 const after=before+effect.amount;
 if(person){person.inventory[effect.item]=after;person.revision++;}
 else source!.amount=after;
 const event=emitLedgerEvent(draft,{kind:'system',actors:[],place,valleySpiritEffect:{commandId,requestDigest,effect,origin,amount:effect.amount,before,after},
  text:(origin==='guardian'?'自主守护：':'')+`谷灵在${targetName}${person?'的随身库存':'中'}生成${effect.amount}份${itemLabels[effect.item]}（存量${before}→${after}），未替居民决定行动。`});
 onValleySpiritEffectApplied(draft,event);
 recordMiracleWitnesses(draft,event);
 return completed(draft,event,'applied');
}
