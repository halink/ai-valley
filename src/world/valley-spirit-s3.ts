import type {Building,Item,Plot,Resident,Resource,Tile,ValleySpiritGuardianScope,Vec,World,WorldEvent} from '../shared/types.js';
import {itemKeys,itemLabels} from '../shared/items.js';
import {hasMvpHamlet} from '../shared/mvp-hamlet.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import {distance,reachableTiles,walkable} from './navigation.js';
import {mvpResourceItem} from './mvp-resources.js';
import {mvpThirst} from './mvp-drinking.js';
import {canObserve} from './knowledge.js';
import {MVP_CLIMATE_MAX_MINUTE} from './mvp-climate.js';
import {applySpiritSoilWater} from './mvp-soil.js';
import {DAY} from './time.js';
import {ensureValleySpiritBody,residentOutdoorPosition,resolveShrineAt,valleySpiritHomeName} from './valley-spirit-body.js';
import {storageSiteInUse} from './storage-box.js';
import {barnFeedStock} from './barn-feed.js';

export type SpiritOrigin='player'|'guardian';
export const GUARDIAN_SCOPE_KEYS=['health','thirst','hunger','building','ecology'] as const;
export const GUARDIAN_SCOPE_LABELS:Record<keyof ValleySpiritGuardianScope,string>={
 health:'健康',thirst:'口渴',hunger:'饥饿',building:'设施',ecology:'生态',
};
export const DEFAULT_GUARDIAN_SCOPE:Readonly<ValleySpiritGuardianScope>=Object.freeze({
 health:true,thirst:true,hunger:true,building:true,ecology:true,
});
export function effectiveGuardianScope(scope?:ValleySpiritGuardianScope):ValleySpiritGuardianScope {
 return scope?{...scope}:{...DEFAULT_GUARDIAN_SCOPE};
}
export function guardianScopeSummary(scope?:ValleySpiritGuardianScope):string {
 const active=effectiveGuardianScope(scope);
 const names=GUARDIAN_SCOPE_KEYS.filter(k=>active[k]).map(k=>GUARDIAN_SCOPE_LABELS[k]);
 return names.length?names.join('、'):'无';
}
export type ValleySpiritS3Effect=
 |{type:'guardian.set';enabled:boolean;scope?:ValleySpiritGuardianScope}
 |{type:'clock.pause';paused:boolean}
 |{type:'clock.speed';realMinutesPerDay:number}
 |{type:'clock.advance';minutes:number;pauseAtEnd:boolean}
 |{type:'resource.remove';item:Item;amount:number;targetId:string}
 |{type:'resource.place';item:'berry'|'fruit'|'water'|'wood'|'stone';amount:number;at:Vec}
 |{type:'resource.regrowth';targetId:string;perDay:number}
 |{type:'land.set';at:Vec;tile:Tile}
 |{type:'building.create';kind:'home'|'lodge';name:string;at:Vec}
 |{type:'building.repair';targetId:string;condition:number}
 |{type:'building.remove';targetId:string}
 |{type:'resident.body';targetId:string;field:'health'|'hunger'|'energy'|'thirst';value:number}
 |{type:'resident.relationship';fromId:string;toId:string;field:'affection'|'trust'|'conflict';value:number}
 |{type:'message.deliver';targetId:string;text:string}
 |{type:'soil.water';targetId:string;amount:number}
 |{type:'spirit.move';at:Vec;targetId?:string}
 |{type:'spirit.follow';targetId:string}
 |{type:'spirit.roam';returnHome:boolean};
type Value=number|string|boolean|null;
export interface SpiritS3Detail {before:Value;after:Value;createdResourceId?:string;createdBuildingId?:string}
interface Changed {detail:SpiritS3Detail;text:string;place:Vec;recipient?:Resident;relationEvidence?:(eventId:string)=>void}
type Outcome=Changed|{error:string};

const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=500;
const numeric=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const integer=(v:unknown,lo:number,hi:number):v is number=>numeric(v,lo,hi)&&Number.isSafeInteger(v);
const point=(v:unknown):v is Vec=>exact(v,['x','y'])&&integer(v.x,0,4096)&&integer(v.y,0,4096);
const cleanText=(v:unknown,max:number):v is string=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);
const naturalItems=['berry','fruit','water','wood','stone'] as const;
const directItems:Item[]=['berry','fruit','water','wood','stone','seed','turnip','meal'];
const seasonalItems:Item[]=['springSeed','springRoot','summerSeed','summerRoot','winterSeed','winterRoot'];
const tiles:Tile[]=['grass','path','water','sand','cliff','soil','bridge','road'];
const bodyFields=['health','hunger','energy','thirst'] as const,relationFields=['affection','trust','conflict'] as const;
export const SPIRIT_MANUAL_PAUSE='谷灵暂停世界';
export const spiritBuildingId=(commandId:string)=>'valley-spirit-building:'+commandId;
export const spiritResourceId=(commandId:string)=>'valley-spirit-resource:'+commandId;

export function normalizeGuardianScope(v:unknown):ValleySpiritGuardianScope|undefined{
 if(!exact(v,[...GUARDIAN_SCOPE_KEYS]))return undefined;
 if(GUARDIAN_SCOPE_KEYS.some(k=>typeof v[k]!=='boolean'))return undefined;
 return {health:v.health as boolean,thirst:v.thirst as boolean,hunger:v.hunger as boolean,building:v.building as boolean,ecology:v.ecology as boolean};
}
export function normalizeS3Effect(v:unknown):ValleySpiritS3Effect|undefined{
 if(exact(v,['type','enabled'])&&v.type==='guardian.set'&&typeof v.enabled==='boolean')return {type:v.type,enabled:v.enabled};
 if(exact(v,['type','enabled','scope'])&&v.type==='guardian.set'&&typeof v.enabled==='boolean'){
  const scope=normalizeGuardianScope(v.scope);
  if(scope)return {type:v.type,enabled:v.enabled,scope};
 }
 if(exact(v,['type','paused'])&&v.type==='clock.pause'&&typeof v.paused==='boolean')return {type:v.type,paused:v.paused};
 if(exact(v,['type','realMinutesPerDay'])&&v.type==='clock.speed'&&integer(v.realMinutesPerDay,1,1440))return {type:v.type,realMinutesPerDay:v.realMinutesPerDay};
 if(exact(v,['type','minutes','pauseAtEnd'])&&v.type==='clock.advance'&&integer(v.minutes,1,60)&&typeof v.pauseAtEnd==='boolean')return {type:v.type,minutes:v.minutes,pauseAtEnd:v.pauseAtEnd};
 if(exact(v,['type','item','amount','targetId'])&&v.type==='resource.remove'&&itemKeys.includes(v.item as Item)&&integer(v.amount,1,100)&&id(v.targetId))return {type:v.type,item:v.item as Item,amount:v.amount,targetId:v.targetId};
 if(exact(v,['type','item','amount','at'])&&v.type==='resource.place'&&naturalItems.includes(v.item as typeof naturalItems[number])&&integer(v.amount,1,100)&&point(v.at))return {type:v.type,item:v.item as typeof naturalItems[number],amount:v.amount,at:{...v.at}};
 if(exact(v,['type','targetId','perDay'])&&v.type==='resource.regrowth'&&id(v.targetId)&&numeric(v.perDay,0,100)&&(v.perDay===0||v.perDay>=0.0001))return {type:v.type,targetId:v.targetId,perDay:v.perDay};
 if(exact(v,['type','at','tile'])&&v.type==='land.set'&&point(v.at)&&tiles.includes(v.tile as Tile))return {type:v.type,at:{...v.at},tile:v.tile as Tile};
 if(exact(v,['type','kind','name','at'])&&v.type==='building.create'&&(v.kind==='home'||v.kind==='lodge')&&cleanText(v.name,30)&&point(v.at))return {type:v.type,kind:v.kind,name:v.name.trim(),at:{...v.at}};
 if(exact(v,['type','targetId','condition'])&&v.type==='building.repair'&&id(v.targetId)&&numeric(v.condition,1,100))return {type:v.type,targetId:v.targetId,condition:v.condition};
 if(exact(v,['type','targetId'])&&v.type==='building.remove'&&id(v.targetId))return {type:v.type,targetId:v.targetId};
 if(exact(v,['type','targetId','field','value'])&&v.type==='resident.body'&&id(v.targetId)&&bodyFields.includes(v.field as typeof bodyFields[number])&&numeric(v.value,v.field==='health'?1:0,100))
  return {type:v.type,targetId:v.targetId,field:v.field as typeof bodyFields[number],value:v.value};
 if(exact(v,['type','fromId','toId','field','value'])&&v.type==='resident.relationship'&&id(v.fromId)&&id(v.toId)&&v.fromId!==v.toId&&relationFields.includes(v.field as typeof relationFields[number])&&integer(v.value,v.field==='conflict'?0:-100,100))
  return {type:v.type,fromId:v.fromId,toId:v.toId,field:v.field as typeof relationFields[number],value:v.value};
 if(exact(v,['type','targetId','text'])&&v.type==='message.deliver'&&id(v.targetId)&&cleanText(v.text,240))return {type:v.type,targetId:v.targetId,text:v.text.trim()};
 if(exact(v,['type','targetId','amount'])&&v.type==='soil.water'&&id(v.targetId)&&integer(v.amount,1,100))return {type:v.type,targetId:v.targetId,amount:v.amount};
 if(exact(v,['type','at'])&&v.type==='spirit.move'&&point(v.at))return {type:v.type,at:{...v.at}};
 if(exact(v,['type','at','targetId'])&&v.type==='spirit.move'&&point(v.at)&&id(v.targetId))return {type:v.type,at:{...v.at},targetId:v.targetId};
 if(exact(v,['type','targetId'])&&v.type==='spirit.follow'&&id(v.targetId))return {type:v.type,targetId:v.targetId};
 if(exact(v,['type','returnHome'])&&v.type==='spirit.roam'&&typeof v.returnHome==='boolean')return {type:v.type,returnHome:v.returnHome};
}
export const guardianS3Tools=['resident.body','building.repair'] as const;
function fail(error:string):Outcome{return {error};}
function success(w:World,text:string,before:Value,after:Value,place=w.map.entrance):Changed{return {text,place,detail:{before,after}};}
const live=(r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency!=='outside'&&!r.regionalLocation;
const uniqueResident=(w:World,id:string)=>w.residents.filter(r=>r.id===id).length===1?w.residents.find(r=>r.id===id):undefined;
const uniqueResource=(w:World,id:string)=>w.resources.filter(r=>r.id===id).length===1?w.resources.find(r=>r.id===id):undefined;
const uniqueBuilding=(w:World,id:string)=>w.buildings.filter(r=>r.id===id).length===1?w.buildings.find(r=>r.id===id):undefined;
const uniquePlot=(w:World,id:string)=>w.plots.filter(p=>p.id===id).length===1?w.plots.find(p=>p.id===id):undefined;
const same=(a:Vec,b:Vec)=>a.x===b.x&&a.y===b.y;
const interior=(w:World,p:Vec)=>p.x>0&&p.y>0&&p.x<w.map.width-1&&p.y<w.map.height-1;
const footprint=(b:Building,p:Vec)=>p.x>=b.at.x&&p.x<b.at.x+b.width&&p.y>=b.at.y&&p.y<b.at.y+b.height;
const gardenDecoration=(w:World,p:Vec)=>w.map.mvpGarden?.trees.some(t=>same(t.at,p))||!!w.map.mvpGarden?.well&&same(w.map.mvpGarden.well,p);
const activePoints=(w:World)=>[w.map.entrance,...(w.map.settlement?[w.map.settlement]:[]),...w.buildings.map(b=>b.door),...w.residents.flatMap(r=>[r.at,...(r.activity?[r.activity.target,...r.activity.path]:[]),...(r.plan?.actions.flatMap(a=>a.type==='move'?[a.to]:[])??[])])];
const safeEmpty=(w:World,p:Vec)=>interior(w,p)&&!same(resolveShrineAt(w),p)&&!activePoints(w).some(a=>same(a,p))&&!w.buildings.some(b=>footprint(b,p))&&!w.plots.some(q=>Math.max(Math.abs(q.at.x-p.x),Math.abs(q.at.y-p.y))<=1)&&
 !w.resources.some(r=>same(r.at,p))&&!w.graves.some(g=>same(g.at,p))&&!gardenDecoration(w,p);
function preservesAccess(w:World,next:World,removed:Vec[]):boolean{
 const before=reachableTiles(w),after=reachableTiles(next),removedKeys=new Set(removed.map(p=>p.y*w.map.width+p.x));
 return before.every((v,i)=>!v||removedKeys.has(i)||!!after[i])&&
  next.buildings.every(b=>!before[b.door.y*w.map.width+b.door.x]||!!after[b.door.y*w.map.width+b.door.x]);
}
function clearManualPause(w:World){
 delete w.valleySpiritClockPaused;
 if(w.clock.reason===SPIRIT_MANUAL_PAUSE){w.clock.paused=false;w.clock.reason=null;}
}
function manualPause(w:World){
 w.valleySpiritClockPaused=true;
 if(!w.clock.paused){w.clock.paused=true;w.clock.reason=SPIRIT_MANUAL_PAUSE;}
}
function refers(value:unknown,id:string):boolean{
 return value===id||Array.isArray(value)&&value.some(v=>refers(v,id))||!!value&&typeof value==='object'&&Object.values(value).some(v=>refers(v,id));
}
const s2GiftSource=(w:World,id:string)=>w.events.some(e=>e.valleySpiritEffect?.effect.type==='resource.create'&&'createdResourceId'in e.valleySpiritEffect&&e.valleySpiritEffect.createdResourceId===id);

/** Creation provenance and ownership must be checked by the caller for its own world. */
export function removeUnusedSpiritBuilding(w:World,b:Building):Outcome{
  if(barnFeedStock(w,b.id)>0)return fail('此畜舍食槽仍有送达的实际饲料，不能拆除。');
  if(storageSiteInUse(w,b.id)||w.residents.some(r=>r.inside===b.id||r.homeId===b.id||r.body?.storedAt===b.id||r.activity?.room?.buildingId===b.id||r.activity?.mvpBed?.buildingId===b.id||refers(r.activity?.action,b.id)||refers(r.plan?.actions,b.id)||same(r.at,b.door)||r.activity&&[r.activity.target,...r.activity.path].some(p=>same(p,b.door)))||
   w.rooms?.claims.some(c=>c.buildingId===b.id)||Object.keys(w.rooms?.beds[b.id]??{}).length||w.estates.some(x=>refers(x,b.id))||
   [w.civic,w.commons,w.economy,w.industry,w.production,w.employment,w.health,w.education,w.landRights,w.construction].some(v=>refers(v,b.id)))
   return fail('此建筑仍被居民、真实安排或其他世界状态使用，不能拆除。');
  w.buildings=w.buildings.filter(v=>v.id!==b.id);
  return success(w,`谷灵拆除空置的${b.name}，未移动居民或重写他们的历史知识。`,b.id,null,b.at);
}

/** Apply bounded, canonical S3 changes on an authorized cloned draft. No
 * resident plan, activity, knowledge (except genuinely perceived message),
 * relationship category, or underlying decision is selected by this tool. */
export function applyS3Effect(w:World,e:ValleySpiritS3Effect,commandId:string,origin:SpiritOrigin):Outcome{
 if(origin==='guardian'&&!guardianS3Tools.includes(e.type as typeof guardianS3Tools[number]))return fail('自主守护未获准执行此类效果。');
 if(e.type==='guardian.set'){
  if(e.scope&&!GUARDIAN_SCOPE_KEYS.some(k=>e.scope![k]))return fail('自主守护范围至少须保留一项；若无需守护，请关闭自主守护。');
  const before=w.valleySpiritGuard?.enabled??false;
  const nextScope=e.scope?{...e.scope}:w.valleySpiritGuard?.scope;
  if(e.enabled&&nextScope&&!GUARDIAN_SCOPE_KEYS.some(k=>nextScope[k]))return fail('开启自主守护时至少须保留一项守护范围。');
  w.valleySpiritGuard={...(w.valleySpiritGuard?.lastCheckedAt!==undefined?{lastCheckedAt:w.valleySpiritGuard.lastCheckedAt}:{}),enabled:e.enabled,...(nextScope?{scope:{...nextScope}}:{})};
  const scopeText=e.scope?`（范围：${guardianScopeSummary(nextScope)}）`:'';
  return success(w,e.enabled?`玩家授权谷灵进行低频自主守护${scopeText}。`:e.scope?`已更新自主守护范围${scopeText}；当前自主守护仍为关闭状态。`:'玩家已关闭自主守护，历史干预继续保留。',before,e.enabled);
 }
 if(e.type==='clock.pause'){
  const before=!!w.valleySpiritClockPaused;
  if(e.paused){manualPause(w);delete w.valleySpiritAdvance;}
  else clearManualPause(w);
  return success(w,e.paused?'谷灵暂停世界，取消尚未完成的有限推进。':w.clock.paused?'已解除谷灵手动暂停；系统现有停表原因仍保留。':'谷灵恢复世界按真实规则运行。',before,e.paused);
 }
 if(e.type==='clock.speed'){
  const before=w.clock.realMinutesPerDay;w.clock.realMinutesPerDay=e.realMinutesPerDay;
  return success(w,`谷灵将时间速度设为现实 ${e.realMinutesPerDay} 分钟对应世界一日；不跳过居民决定。`,before,e.realMinutesPerDay);
 }
 if(e.type==='clock.advance'){
  const until=w.minute+e.minutes;if(!Number.isFinite(until)||until>MVP_CLIMATE_MAX_MINUTE)return fail('推进目标超出世界时钟范围。');
  const before=w.valleySpiritAdvance?.until??null;clearManualPause(w);
  w.valleySpiritAdvance={until,pauseAtEnd:e.pauseAtEnd};
  return success(w,`谷灵安排推进 ${e.minutes} 个游戏分钟至 ${until}；由真实时钟、规则和居民决定逐步完成${e.pauseAtEnd?'，到达后暂停':''}。`,before,until);
 }
 if(e.type==='resident.body'){
  const r=uniqueResident(w,e.targetId);
  if(!live(r)||!Number.isSafeInteger(r.revision+1))return fail('仅可改变谷内存活居民的身体状态。');
  const before=e.field==='thirst'?mvpThirst(w,r):r[e.field];
  if(!numeric(before,0,100))return fail('该身体量没有可用的权威规则状态。');
  if(origin==='guardian'&&(((e.field==='hunger'||e.field==='thirst')?e.value>before:e.value<before)||Math.abs(e.value-before)>15+1e-9))return fail('自主守护仅可小幅缓解需求或恢复身体状态。');
  if(e.field==='thirst')w.mvpDrinking!.thirst[r.id]=e.value;else r[e.field]=e.value;
  r.revision++;
  const label={health:'健康',hunger:'饥饿',energy:'精力',thirst:'口渴'}[e.field];
  return success(w,`谷灵改变${r.name}的${label}（${before.toFixed(2)} → ${e.value}）；未替居民选择行动。`,before,e.value,r.at);
 }
 if(e.type==='resident.relationship'){
  const r=uniqueResident(w,e.fromId),target=uniqueResident(w,e.toId);
  if(!live(r)||!live(target)||!Number.isSafeInteger(r.revision+1)||!r.knownPeople.includes(target.id))return fail('双方须为谷内存活居民，且关系发起方已经实际认识对方。');
  let relation=r.relations.find(v=>v.targetId===target.id);
  if(r.relations.filter(v=>v.targetId===target.id).length>1)return fail('当前有向关系状态不唯一。');
  const before=relation?.[e.field]??0;
  if(!integer(before,e.field==='conflict'?0:-100,100))return fail('现有关系量不可用。');
  if(!relation){relation={targetId:target.id,affection:0,trust:0,conflict:0,evidence:[]};r.relations.push(relation);}
  relation[e.field]=e.value;r.revision++;
  const label={affection:'好感',trust:'信任',conflict:'矛盾'}[e.field];
  return {...success(w,`谷灵改变${r.name}对${target.name}的${label}（${before} → ${e.value}）；未改变婚姻承诺、相互认识或居民行动。`,before,e.value,r.at),relationEvidence:id=>{relation!.evidence.push(id);if(relation!.evidence.length>80)relation!.evidence=relation!.evidence.slice(-80);}};
 }
 if(e.type==='message.deliver'){
  const r=uniqueResident(w,e.targetId);
  if(!live(r)||!canObserve(w,r)||!Number.isSafeInteger(r.revision+1)||r.inside!==null&&!r.roomAt)return fail('当前居民不在可真实感知的状态，未送达消息。');
  return {...success(w,`谷灵向${r.name}传达：「${e.text}」`,null,e.text,r.at),recipient:r};
 }
 if(e.type==='resource.remove'){
  const r=uniqueResident(w,e.targetId),s=uniqueResource(w,e.targetId);
  if(Number(!!r)+Number(!!s)!==1)return fail('请选择实际持有物品的居民或现有采集点。');
  if(r&&(!live(r)||!Number.isSafeInteger(r.revision+1)||!directItems.includes(e.item)&&!(w.mvpAgriculture&&seasonalItems.includes(e.item))))return fail('当前居民或物品不支持直接减少。');
  if(s&&mvpResourceItem(w,s)!==e.item)return fail('指定采集点的实际物品不同。');
  const before=r?r.inventory[e.item]??0:s!.amount;
  if(!integer(before,e.amount,Number.MAX_SAFE_INTEGER))return fail('实际库存不足，未减少任何物品。');
  if(r){r.inventory[e.item]=before-e.amount;r.revision++;}else s!.amount=before-e.amount;
  return success(w,`谷灵从${r?r.name+'的库存':itemLabels[e.item]+'采集点'}减少 ${e.amount} 份${itemLabels[e.item]}（${before} → ${before-e.amount}）。`,before,before-e.amount,(r??s!).at);
 }
 if(e.type==='resource.place'){
  if(!w.mvpResources||w.resources.length>=256||!safeEmpty(w,e.at)||w.map.tiles[e.at.y*w.map.width+e.at.x]!=='grass'||!walkable(w,e.at))return fail('请选择实际安全可达且未占用的草地。');
  const kind=e.item==='water'?'spring':e.item==='wood'?'tree':e.item==='stone'?'rock':'bush';
  const id=spiritResourceId(commandId);
  if([...w.resources,...w.buildings,...w.residents,...w.plots].some(v=>v.id===id)||!reachableTiles(w)[e.at.y*w.map.width+e.at.x])return fail('资源位置或标识不可用。');
  const node:Resource={id,kind,at:{...e.at},amount:e.amount,max:e.amount,regrowthDays:0,lastHarvest:w.minute,...(e.item==='fruit'?{foodItem:'fruit' as const}:{})};
  const next={...w,resources:[...w.resources,node]};
  if(!preservesAccess(w,next,[e.at]))return fail('该采集点会切断现有通行。');
  w.resources.push(node);
  return {text:`谷灵在（${e.at.x},${e.at.y}）生成实际可采集的${itemLabels[e.item]}${e.amount}份，初始不自然再生。`,place:e.at,detail:{before:0,after:e.amount,createdResourceId:id}};
 }
 if(e.type==='resource.regrowth'){
  const s=uniqueResource(w,e.targetId);
  if(!s||!w.mvpResources||s2GiftSource(w,s.id)||!numeric(s.max,1,Number.MAX_SAFE_INTEGER))return fail('仅普通自然采集点支持真实再生；原有限公共食物不能自动再生。');
  const old=w.mvpResources.renewal[s.id],before=old?.perDay??0;
  w.mvpResources.renewal[s.id]={perDay:e.perDay,progress:old?.progress??0};
  s.regrowthDays=e.perDay>0?s.max/e.perDay:0;
  return success(w,`谷灵将此${itemLabels[mvpResourceItem(w,s)]}采集点的自然恢复速率设为每日 ${e.perDay} 份；现有库存与容量不变。`,before,e.perDay,s.at);
 }
 if(e.type==='land.set'){
  if(!safeEmpty(w,e.at))return fail('该地形位置与现有结构、居民、田地、资源或道路入口有冲突。');
  const index=e.at.y*w.map.width+e.at.x,before=w.map.tiles[index],map={...w.map,tiles:w.map.tiles.slice()};
  if(!before)return fail('未找到实际地图格。');
  map.tiles[index]=e.tile;
  if(!preservesAccess(w,{...w,map},[e.at]))return fail('修改会切断既有通行。');
  // Other runtime transactions may share the immutable map; COW only.
  w.map=map;
  return success(w,`谷灵改变（${e.at.x},${e.at.y}）地形（${before} → ${e.tile}）。`,before,e.tile,e.at);
 }
 if(e.type==='building.create'){
  if(!hasMvpHamlet(w)||!w.mvpRooms||w.buildings.length>=64)return fail('当前世界没有完整可用的普通室内与建筑支持。');
  const definition=w.activeDefinitions['building/'+e.kind]??'building/'+e.kind+'@1',def=w.definitions[definition];
  const width=def?.data.width,height=def?.data.height,capacity=def?.data.capacity;
  if(def?.kind!=='building'||!integer(width,2,24)||!integer(height,2,24)||!integer(capacity,0,10))return fail('没有受支持的原生建筑模板。');
  const id=spiritBuildingId(commandId),door={x:e.at.x+Math.floor(width/2),y:e.at.y+height};
  if([...w.buildings,...w.residents,...w.resources,...w.plots].some(v=>v.id===id)||!safeEmpty(w,door)||!walkable(w,door))return fail('建筑门址或标识不可用。');
  const ground=Array.from({length:width*height},(_,i)=>({x:e.at.x+i%width,y:e.at.y+Math.floor(i/width)}));
  if(ground.some(p=>!safeEmpty(w,p)||w.map.tiles[p.y*w.map.width+p.x]!=='grass'||!walkable(w,p)))return fail('占地须为安全、未占用的现有草地。');
  const building:Building={id,kind:e.kind,name:e.name,at:{...e.at},width,height,capacity,definition,ownerId:'commons',condition:100,residents:[],door};
  const next={...w,buildings:[...w.buildings,building]},layout=roomLayout(next,building),reach=reachableTiles(next);
  if(!preservesAccess(w,next,ground)||!reach[door.y*w.map.width+door.x]||!layout.slots.some(s=>roomPath(layout,layout.entry,s.at)!==null))return fail('无法满足既有导航或真实室内入口。');
  w.buildings.push(building);
  return {text:`谷灵在（${e.at.x},${e.at.y}）建造公共空置${e.name}，保有真实入口与室内布局，未改变任何人的住所。`,place:e.at,detail:{before:null,after:id,createdBuildingId:id}};
 }
 if(e.type==='building.repair'){
  const b=uniqueBuilding(w,e.targetId);
  if(!b||!numeric(b.condition,0,100)||e.condition<b.condition||origin==='guardian'&&e.condition-b.condition>10+1e-9)return fail('仅可提高现有建筑的实际完好状况；自主守护每次仅小幅修补。');
  const before=b.condition;b.condition=e.condition;
  return success(w,`谷灵修复${b.name}（完好度 ${before} → ${e.condition}）。`,before,e.condition,b.at);
 }
 if(e.type==='building.remove'){
  const b=uniqueBuilding(w,e.targetId);
  if(!b||!b.id.startsWith('valley-spirit-building:')||b.ownerId!=='commons'||b.residents.length||
   !w.events.some(v=>v.valleySpiritEffect?.effect.type==='building.create'&&'detail'in v.valleySpiritEffect&&v.valleySpiritEffect.detail.createdBuildingId===b.id))
   return fail('仅可安全拆除谷灵新增的空置公共建筑。');
  return removeUnusedSpiritBuilding(w,b);
 }
 if(e.type==='soil.water'){
  const plot=uniquePlot(w,e.targetId);
  if(!plot)return fail('未找到指定的农田。');
  if(w.mvpSoil){
   const {before,after}=applySpiritSoilWater(w,plot.id,e.amount);
   if(plot.crop&&!plot.crop.mvpCrop)plot.crop.wateredDay=Math.floor(w.minute/DAY);
   return success(w,`谷灵降下甘露润泽田地(${plot.at.x},${plot.at.y})，土壤水分 ${before.toFixed(1)} → ${after.toFixed(1)}（神力来源，未计作居民浇水）。`,before,after,plot.at);
  }
  if(!plot.crop||plot.crop.mvpCrop)return fail('当前世界未启用土壤水分账，仅可润泽已播种的旧制作物田地。');
  const today=Math.floor(w.minute/DAY),before=plot.crop.wateredDay;
  plot.crop.wateredDay=today;
  return success(w,`谷灵降下甘露润泽田地(${plot.at.x},${plot.at.y})，记为神力润田，未计作居民浇水。`,before,today,plot.at);
 }
 if(e.type==='spirit.move'){
  if(!interior(w,e.at))return fail('目标坐标超出山谷范围。');
  let targetLabel='';
  if(e.targetId){
   const r=uniqueResident(w,e.targetId),b=uniqueBuilding(w,e.targetId),s=uniqueResource(w,e.targetId),p=uniquePlot(w,e.targetId);
   if(!r&&!b&&!s&&!p)return fail('未找到指定的目标对象。');
   if(r&&!live(r))return fail('该居民当前不在谷内存活状态。');
   targetLabel=r?r.name+'附近':b?b.name+'门前':p?`田地(${p.at.x},${p.at.y})`:`(${e.at.x},${e.at.y})`;
  }
  const body=ensureValleySpiritBody(w);
  if(!body)return fail('当前世界不支持谷灵化身移动。');
  const before=`${body.at.x.toFixed(1)},${body.at.y.toFixed(1)}`,after=`${e.at.x},${e.at.y}`;
  return success(w,`谷灵轻盈飞往${targetLabel||`(${e.at.x},${e.at.y})`}并驻留观察。`,before,after,e.at);
 }
 if(e.type==='spirit.follow'){
  const r=uniqueResident(w,e.targetId);
  if(!live(r))return fail('仅可跟随谷内存活的居民。');
  const body=ensureValleySpiritBody(w);
  if(!body)return fail('当前世界不支持谷灵化身跟随。');
  const place=residentOutdoorPosition(w,r);
  return success(w,`谷灵开始轻轻跟随${r.name}，静观其日常而不干涉决定。`,body.focusTargetId,r.id,place);
 }
 if(e.type==='spirit.roam'){
  const body=ensureValleySpiritBody(w);
  if(!body)return fail('当前世界不支持谷灵化身巡游。');
  const place=e.returnHome?{...body.shrineAt}:{x:Math.max(1,Math.min(w.map.width-2,Math.round(body.at.x))),y:Math.max(1,Math.min(w.map.height-2,Math.round(body.at.y)))};
  return success(w,e.returnHome?`谷灵返回${valleySpiritHomeName(w)}静息。`:'谷灵恢复在山谷中自由巡游。',body.mode,e.returnHome?'resting':'roam',place);
 }
 return fail('当前世界不支持该效果。');
}

/** Historical receipt checks validate the actual bounded before/after values,
 * not a hypothetical present-day inventory or resident choice. New physical
 * objects remain anchored to their creation unless an actual removal exists. */
export function validateS3Receipt(w:World,event:WorldEvent,e:ValleySpiritS3Effect,d:SpiritS3Detail,commandId:string,origin:SpiritOrigin):boolean{
 const extras=e.type==='resource.place'?['createdResourceId']:e.type==='building.create'?['createdBuildingId']:[];
 if(!exact(d,['before','after',...extras]))return false;
 const {before,after}=d;
 if(e.type==='guardian.set')return typeof before==='boolean'&&after===e.enabled&&origin==='player'&&!(e.scope&&!GUARDIAN_SCOPE_KEYS.some(k=>e.scope![k]));
 if(e.type==='clock.pause')return typeof before==='boolean'&&after===e.paused;
 if(e.type==='clock.speed')return numeric(before,0.0001,Number.MAX_SAFE_INTEGER)&&after===e.realMinutesPerDay;
 if(e.type==='clock.advance')return (before===null||numeric(before,0,MVP_CLIMATE_MAX_MINUTE))&&after===event.at+e.minutes&&numeric(after,0,MVP_CLIMATE_MAX_MINUTE);
 if(e.type==='resident.body'){
  if(after!==e.value||!numeric(before,0,100))return false;
  return origin!=='guardian'||Math.abs(e.value-before)<=15+1e-9&&((e.field==='hunger'||e.field==='thirst')?e.value<=before:e.value>=before);
 }
 if(e.type==='resident.relationship')return integer(before,e.field==='conflict'?0:-100,100)&&after===e.value;
 if(e.type==='message.deliver')return before===null&&after===e.text&&event.witnesses.length===1&&event.witnesses[0]===e.targetId;
 if(e.type==='resource.remove')return integer(before,e.amount,Number.MAX_SAFE_INTEGER)&&after===before-e.amount;
 if(e.type==='resource.regrowth')return numeric(before,0,Number.MAX_SAFE_INTEGER)&&after===e.perDay;
 if(e.type==='land.set')return tiles.includes(before as Tile)&&after===e.tile&&same(event.place,e.at);
 if(e.type==='resource.place'){
  const node=uniqueResource(w,spiritResourceId(commandId));
  return before===0&&after===e.amount&&d.createdResourceId===node?.id&&!!node&&interior(w,node.at)&&same(node.at,e.at)&&same(event.place,e.at)&&mvpResourceItem(w,node)===e.item&&node.max===e.amount&&integer(node.amount,0,e.amount);
 }
 if(e.type==='building.repair')return numeric(before,0,100)&&after===e.condition&&e.condition>=before&&(origin!=='guardian'||e.condition-before<=10+1e-9);
 if(e.type==='building.create'){
  const id=spiritBuildingId(commandId),b=uniqueBuilding(w,id);
  if(before!==null||after!==id||d.createdBuildingId!==id||!same(event.place,e.at))return false;
  if(!b)return true; // The ordered lifecycle pass requires a later real removal.
  const def=w.definitions?.[b.definition];
  return b.kind===e.kind&&b.name===e.name&&b.ownerId==='commons'&&same(b.at,e.at)&&numeric(b.condition,0,100)&&
   def?.kind==='building'&&b.definition.startsWith(`building/${e.kind}@`)&&integer(b.width,2,24)&&integer(b.height,2,24)&&integer(b.capacity,0,10)&&
   b.width===def.data.width&&b.height===def.data.height&&b.capacity===def.data.capacity&&interior(w,b.at)&&
   interior(w,{x:b.at.x+b.width-1,y:b.at.y+b.height-1})&&interior(w,b.door)&&b.door.x===b.at.x+Math.floor(b.width/2)&&b.door.y===b.at.y+b.height;
 }
 if(e.type==='building.remove'){
  return before===e.targetId&&after===null&&!w.buildings.some(b=>b.id===e.targetId);
 }
 if(e.type==='soil.water'){
  if(origin!=='player')return false;
  const plot=uniquePlot(w,e.targetId);
  if(!plot||!same(plot.at,event.place))return false;
  if(w.mvpSoil)return numeric(before,0,100)&&numeric(after,0,100)&&after>=before&&after<=Math.min(100,before+e.amount)+0.002;
  return integer(before,-1,1e9)&&integer(after,0,1e9)&&after===Math.floor(event.at/DAY);
 }
 if(e.type==='spirit.move')return origin==='player'&&typeof before==='string'&&after===`${e.at.x},${e.at.y}`&&interior(w,e.at)&&same(event.place,e.at);
 if(e.type==='spirit.follow')return origin==='player'&&(before===null||typeof before==='string')&&after===e.targetId;
 if(e.type==='spirit.roam')return origin==='player'&&(before==='roam'||before==='stay'||before==='follow')&&after===(e.returnHome?'resting':'roam');
 return false;
}
