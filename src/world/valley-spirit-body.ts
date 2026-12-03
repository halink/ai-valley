import {itemLabels} from '../shared/items.js';
import {MVP_HALL} from '../shared/mvp-hamlet.js';
import type {Resident,ValleySpiritBody,ValleySpiritMiracle,ValleySpiritMode,ValleySpiritState,Vec,World,WorldEvent} from '../shared/types.js';
import {MVP_CLIMATE_MAX_MINUTE} from './mvp-climate.js';
import {distance,same,walkable} from './navigation.js';
import {DAY} from './time.js';
import {supportsFrontierSpirit} from '../shared/frontier-spirit.js';

const GLIDE_SPEED=1.8;
const STATES:readonly ValleySpiritState[]=['resting','observing','gliding','blessing','guarding','conversing'];
const MODES:readonly ValleySpiritMode[]=['roam','stay','follow'];

export const SPIRIT_STATE_LABELS:Record<ValleySpiritState,string>={
 resting:'静息',
 observing:'凝望山谷',
 gliding:'轻盈巡游',
 blessing:'施展神迹',
 guarding:'自主守护',
 conversing:'传音交流',
};
export const SPIRIT_MODE_LABELS:Record<ValleySpiritMode,string>={
 roam:'自由巡游',
 stay:'驻留观察',
 follow:'跟随护持',
};

const round3=(n:number)=>Math.round(n*1000)/1000;
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&!Object.is(v,-0);
const safeInt=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const liveResident=(r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency!=='outside'&&!r.regionalLocation;

function eligibleSpiritWorld(w:World):boolean {
 if(supportsFrontierSpirit(w))return !!w.map&&Array.isArray(w.events);
 return w.mode==='validation'&&typeof w.id==='string'&&w.id.startsWith('godot-mvp-')&&
  !!w.map&&Number.isSafeInteger(w.map.width)&&Number.isSafeInteger(w.map.height)&&w.map.width>=4&&w.map.height>=4&&
  Array.isArray(w.map.tiles)&&w.map.tiles.length===w.map.width*w.map.height&&
  Array.isArray(w.residents)&&Array.isArray(w.buildings)&&Array.isArray(w.resources)&&Array.isArray(w.plots)&&Array.isArray(w.events)&&
  !Object.hasOwn(w,'simulationOnly')&&!Object.hasOwn(w,'mvpSeasonalModelVersion')&&!Object.hasOwn(w,'formalRainProvenance')&&
  !Object.hasOwn(w.mvpClimate??{},'spiritEffects')&&!Object.hasOwn(w.mvpClimate??{},'spiritFruitSettlement')&&
  !Object.hasOwn(w,'formalBerryFixtureAnchor')&&!w.food;
}

function clampAt(w:World,p:Vec):Vec {
 const minX=0.5,maxX=Math.max(0.5,w.map.width-1.5),minY=0.5,maxY=Math.max(0.5,w.map.height-1.5);
 return {x:round3(Math.max(minX,Math.min(maxX,p.x))),y:round3(Math.max(minY,Math.min(maxY,p.y)))};
}

function angleTo(from:Vec,to:Vec,fallback:number):number {
 const dx=to.x-from.x,dy=to.y-from.y;
 if(dx*dx+dy*dy<1e-6)return round3(fallback);
 return round3(Math.atan2(dy,dx));
}

function moveToward(w:World,at:Vec,target:Vec,maxStep:number):{at:Vec;arrived:boolean;moved:boolean} {
 const clamped=clampAt(w,target),dx=clamped.x-at.x,dy=clamped.y-at.y,dist=Math.hypot(dx,dy);
 if(dist<=Math.max(0.05,maxStep))return {at:clamped,arrived:true,moved:dist>1e-4};
 const ratio=maxStep/dist;
 return {at:clampAt(w,{x:at.x+dx*ratio,y:at.y+dy*ratio}),arrived:false,moved:true};
}

function hashIndex(seed:number,slot:number,length:number):number {
 if(length<=1)return 0;
 let h=(Math.imul(seed|0,0x45d9f3b)^Math.imul(slot|0,0x119de1f3))>>>0;
 h=Math.imul(h^(h>>>16),0x45d9f3b)>>>0;
 h=(h^(h>>>16))>>>0;
 return h%length;
}

function isClearShrineTile(w:World,p:Vec):boolean {
 if(p.x<=0||p.y<=0||p.x>=w.map.width-1||p.y>=w.map.height-1)return false;
 if(w.map.tiles[p.y*w.map.width+p.x]!=='grass'||!walkable(w,p))return false;
 if(same(w.map.entrance,p)||w.map.settlement&&same(w.map.settlement,p))return false;
 if(w.buildings.some(b=>same(b.door,p)||p.x>=b.at.x&&p.x<b.at.x+b.width&&p.y>=b.at.y&&p.y<b.at.y+b.height))return false;
 if(w.resources.some(r=>same(r.at,p)))return false;
 if(w.graves.some(g=>same(g.at,p)))return false;
 if(w.plots.some(q=>Math.max(Math.abs(q.at.x-p.x),Math.abs(q.at.y-p.y))<=1))return false;
 if(w.map.mvpGarden?.trees.some(t=>same(t.at,p)))return false;
 if(w.map.mvpGarden?.well&&same(w.map.mvpGarden.well,p))return false;
 return true;
}

export function valleySpiritHomeName(w:World):string {
 return w.map.suzhouGarden?.temple?.name??'山灵石龛';
}

/** The temple uses its mapped forecourt landing. Older worlds retain their wayside shrine. */
export function resolveShrineAt(w:World):Vec {
 const altar=w.map.suzhouGarden?.temple?.altar;
 if(altar&&safeInt(altar.x)&&safeInt(altar.y)&&altar.x>0&&altar.y>0&&altar.x<w.map.width-1&&altar.y<w.map.height-1){
  // Temporary access restrictions leave the permanent home anchor in place.
  const tile=w.map.tiles[altar.y*w.map.width+altar.x];
  if(tile&&tile!=='water'&&tile!=='cliff')return {...altar};
 }
 const saved=(w.valleySpiritBody??w.frontierSpirit?.body)?.shrineAt;
 if(saved){
  const s=saved;
  if(safeInt(s.x)&&safeInt(s.y)&&s.x>0&&s.y>0&&s.x<w.map.width-1&&s.y<w.map.height-1)return {x:s.x,y:s.y};
 }
 if(supportsFrontierSpirit(w)){
  const lodge=w.buildings.find(b=>b.kind==='lodge'&&b.ownerId==='commons');
  const center=lodge?.door??w.map.settlement??w.map.entrance;
  // A wayside shrine near the public lodge. Search nearest rings first.
  for(let radius=1;radius<=Math.max(w.map.width,w.map.height);radius++)for(let dx=-radius;dx<=radius;dx++){
   const dy=radius-Math.abs(dx);
   for(const y of dy?[center.y-dy,center.y+dy]:[center.y]){
    const at={x:center.x+dx,y};if(isClearShrineTile(w,at))return at;
   }
  }
 }
 const preferred:Vec=w.map.width===48&&w.map.height===36?{x:28,y:9}:
  w.map.width===32&&w.map.height===24?{x:22,y:8}:
  {x:Math.max(1,Math.min(w.map.width-2,Math.floor(w.map.width/2))),y:Math.max(1,Math.min(w.map.height-2,Math.floor(w.map.height/3)))};
 if(isClearShrineTile(w,preferred))return preferred;
 const candidates:Vec[]=[];
 for(let y=1;y<w.map.height-1;y++)for(let x=1;x<w.map.width-1;x++){
  const at={x,y};
  if(isClearShrineTile(w,at))candidates.push(at);
 }
 candidates.sort((a,b)=>distance(a,preferred)-distance(b,preferred)||a.y-b.y||a.x-b.x);
 if(candidates.length)return candidates[0]!;
 for(let y=1;y<w.map.height-1;y++)for(let x=1;x<w.map.width-1;x++){
  const at={x,y};if(walkable(w,at))return at;
 }
 const fallback=w.map.settlement??w.map.entrance;
 return {x:Math.max(1,Math.min(w.map.width-2,Math.round(fallback.x))),y:Math.max(1,Math.min(w.map.height-2,Math.round(fallback.y)))};
}

export function valleySpiritHomeLocate(w:World) {
 return {at:resolveShrineAt(w),targetId:'valley-spirit-shrine',kind:'spirit' as const,label:valleySpiritHomeName(w)};
}

/** Reconcile the home anchor when a saved body predates the temple map. */
function withTempleHome(w:World,body:ValleySpiritBody):ValleySpiritBody {
 if(!w.map.suzhouGarden?.temple)return body;
 const shrineAt=resolveShrineAt(w);
 if(same(body.shrineAt,shrineAt))return body;
 if(body.mode==='roam'&&same(body.target,body.shrineAt)){
  if(body.state==='resting')return {...body,shrineAt,at:{...shrineAt},target:{...shrineAt}};
  if(body.state==='gliding'){
   const returning={...body,shrineAt,target:{...shrineAt}};
   if(body.stateUntilMinute!==undefined&&body.stateUntilMinute>w.minute){
    const remaining=Math.hypot(body.at.x-shrineAt.x,body.at.y-shrineAt.y);
    returning.stateUntilMinute=Math.min(MVP_CLIMATE_MAX_MINUTE,w.minute+Math.ceil(remaining/GLIDE_SPEED)+18);
   }
   return returning;
  }
 }
 return {...body,shrineAt};
}

export function residentOutdoorPosition(w:World,r:Resident):Vec {
 if(r.inside){
  const b=w.buildings.find(v=>v.id===r.inside);
  if(b)return {x:b.door.x,y:b.door.y};
 }
 return {x:r.at.x,y:r.at.y};
}

function escortPointFor(w:World,r:Resident):{at:Vec;lookAt:Vec} {
 const anchor=residentOutdoorPosition(w,r);
 const offset=r.inside?{x:0.9,y:0.95}:{x:0.95,y:-0.9};
 return {at:clampAt(w,{x:anchor.x+offset.x,y:anchor.y+offset.y}),lookAt:anchor};
}

export function defaultValleySpiritBody(w:World):ValleySpiritBody {
 const shrineAt=resolveShrineAt(w);
 return {
  version:1,
  at:{x:shrineAt.x,y:shrineAt.y},
  target:{x:shrineAt.x,y:shrineAt.y},
  facing:0,
  state:'resting',
  mode:'roam',
  focusTargetId:null,
  shrineAt,
 };
}

/** Read-only projection for snapshots and queries on older saves without mutating World. */
export function projectValleySpiritBody(w:World):ValleySpiritBody {
 const body=w.valleySpiritBody??w.frontierSpirit?.body;
 return body?structuredClone(withTempleHome(w,body)):defaultValleySpiritBody(w);
}

export function ensureValleySpiritBody(w:World):ValleySpiritBody|undefined {
 if(!eligibleSpiritWorld(w))return undefined;
 if(supportsFrontierSpirit(w)){
  const state=w.frontierSpirit??={};
  return state.body=state.body?withTempleHome(w,state.body):defaultValleySpiritBody(w);
 }
 return w.valleySpiritBody=w.valleySpiritBody?withTempleHome(w,w.valleySpiritBody):defaultValleySpiritBody(w);
}

export function validateValleySpiritBody(w:World):void {
 if(!Object.hasOwn(w,'valleySpiritBody'))return;
 if(!eligibleSpiritWorld(w))throw Error('valley_spirit_body_unsupported_world');
 const b=w.valleySpiritBody;
 if(!b||typeof b!=='object'||Array.isArray(b))throw Error('valley_spirit_body_invalid');
 const keys=['version','at','target','facing','state','mode','focusTargetId','shrineAt',
  ...(Object.hasOwn(b,'stateUntilMinute')?['stateUntilMinute']:[]),
  ...(Object.hasOwn(b,'lastMiracle')?['lastMiracle']:[])];
 if(!exact(b,keys)||b.version!==1)throw Error('valley_spirit_body_invalid');
 const validFrac=(p:unknown):p is Vec=>exact(p,['x','y'])&&finite(p.x)&&finite(p.y)&&
  p.x>=0.5&&p.x<=w.map.width-1.5&&p.y>=0.5&&p.y<=w.map.height-1.5;
 const validShrine=(p:unknown):p is Vec=>exact(p,['x','y'])&&safeInt(p.x)&&safeInt(p.y)&&
  p.x>=1&&p.x<=w.map.width-2&&p.y>=1&&p.y<=w.map.height-2;
 if(!validFrac(b.at)||!validFrac(b.target)||!finite(b.facing)||
  !STATES.includes(b.state)||!MODES.includes(b.mode)||!validShrine(b.shrineAt)||
  !(b.focusTargetId===null||typeof b.focusTargetId==='string'&&b.focusTargetId.length>0&&b.focusTargetId.length<=500))
  throw Error('valley_spirit_body_invalid');
 if(Object.hasOwn(b,'stateUntilMinute')&&(!finite(b.stateUntilMinute)||b.stateUntilMinute<0||b.stateUntilMinute>MVP_CLIMATE_MAX_MINUTE))
  throw Error('valley_spirit_body_invalid');
 if(Object.hasOwn(b,'lastMiracle')){
  const m=b.lastMiracle;
  if(!m||typeof m!=='object'||Array.isArray(m))throw Error('valley_spirit_body_invalid_miracle');
  const mKeys=['eventId','kind','origin','at','atMinute','label',...(Object.hasOwn(m,'targetId')?['targetId']:[])];
  if(!exact(m,mKeys)||typeof m.eventId!=='string'||m.eventId.length<1||m.eventId.length>200||
   typeof m.kind!=='string'||m.kind.length<1||m.kind.length>64||
   (m.origin!=='player'&&m.origin!=='guardian')||
   !exact(m.at,['x','y'])||!finite(m.at.x)||!finite(m.at.y)||m.at.x<0||m.at.x>w.map.width-1||m.at.y<0||m.at.y>w.map.height-1||
   !finite(m.atMinute)||m.atMinute<0||m.atMinute>w.minute||
   typeof m.label!=='string'||m.label.length<1||m.label.length>200||
   Object.hasOwn(m,'targetId')&&(typeof m.targetId!=='string'||m.targetId.length<1||m.targetId.length>500)||
   !w.events.some(e=>e.id===m.eventId&&(Object.hasOwn(e,'valleySpiritEffect')||supportsFrontierSpirit(w)&&!!e.frontierSpiritEffect)))
   throw Error('valley_spirit_body_invalid_miracle');
 }
}

function miracleLabel(w:World,event:WorldEvent):string {
 const fact=event.valleySpiritEffect??event.frontierSpiritEffect;
 if(!fact)return '谷灵显化';
 const e=fact.effect,origin=fact.origin??'player';
 if(origin==='guardian'){
  if(e.type==='resident.body')return '危急护佑';
  if(e.type==='building.repair')return '守护修缮';
  if(e.type==='resource.create')return '自主补给 · '+itemLabels[e.item];
  return '自主守护';
 }
 switch(e.type){
  case 'weather.set':return (e.start==='tomorrow'?'明日':'')+(e.condition==='rain'?'呼风唤雨':'拨云放晴');
  case 'soil.water':return '甘露润田';
  case 'resource.create':return '灵蕴赐物 · '+itemLabels[e.item];
  case 'resource.place':return '点化资源 · '+itemLabels[e.item];
  case 'resource.remove':return '收束物资 · '+itemLabels[e.item];
  case 'resource.regrowth':return '调息生机';
  case 'land.set':return '重塑地貌';
  case 'building.create':return '灵工落成 · '+e.name.slice(0,20);
  case 'building.repair':{const b=w.buildings.find(v=>v.id===e.targetId);return b?`修缮${b.name.slice(0,18)}`:'修缮复新';}
  case 'building.remove':return '归尘撤屋';
  case 'resident.body':return '灵息调养';
  case 'resident.relationship':return '牵引缘分';
  case 'message.deliver':return '传音寄语';
  case 'clock.pause':return e.paused?'静凝时序':'复启时序';
  case 'clock.speed':return '调缓光阴';
  case 'clock.advance':return '推演光阴';
  default:return '谷灵显化';
 }
}

/** React immediately when a real effect commits to the ordinary event ledger. */
export function onValleySpiritEffectApplied(w:World,event:WorldEvent):void {
 const fact=event.valleySpiritEffect??event.frontierSpiritEffect;
 if(!eligibleSpiritWorld(w)||!fact)return;
 const body=ensureValleySpiritBody(w);if(!body)return;
 const e=fact.effect,origin=fact.origin??'player';
 if(e.type==='spirit.move'){
  body.mode='stay';
  body.target=clampAt(w,e.at);
  body.focusTargetId=e.targetId??null;
  delete body.stateUntilMinute;
  const dist=Math.hypot(body.target.x-body.at.x,body.target.y-body.at.y);
  if(dist<=0.2){body.at={...body.target};body.state='observing';}
  else{body.state='gliding';body.facing=angleTo(body.at,body.target,body.facing);}
  return;
 }
 if(e.type==='spirit.follow'){
  const r=w.residents.find(p=>p.id===e.targetId);
  body.mode='follow';
  body.focusTargetId=e.targetId;
  delete body.stateUntilMinute;
  if(r){
   const escort=escortPointFor(w,r);
   body.target=escort.at;
   const dist=Math.hypot(body.target.x-body.at.x,body.target.y-body.at.y);
   body.state=dist>0.25?'gliding':'observing';
   body.facing=angleTo(body.at,dist>0.25?body.target:escort.lookAt,body.facing);
  }
  return;
 }
 if(e.type==='spirit.roam'){
  body.mode='roam';
  body.focusTargetId=null;
  if(e.returnHome){
   body.target=clampAt(w,body.shrineAt);
   const dist=Math.hypot(body.target.x-body.at.x,body.target.y-body.at.y);
   body.state=dist>0.25?'gliding':'resting';
   body.facing=angleTo(body.at,body.target,body.facing);
   const travelMinutes=supportsFrontierSpirit(w)?Math.ceil(dist/GLIDE_SPEED):0;
   body.stateUntilMinute=Math.min(MVP_CLIMATE_MAX_MINUTE,w.minute+travelMinutes+18);
  }else{
   delete body.stateUntilMinute;
   body.state='observing';
  }
  return;
 }
 if(e.type==='guardian.set'){
  if(e.enabled&&body.state==='resting'){body.state='observing';delete body.stateUntilMinute;}
  return;
 }
 if(e.type==='building.remove'&&body.focusTargetId===e.targetId)body.focusTargetId=null;

 const isGlobal=e.type==='weather.set'||e.type.startsWith('clock.');
 const targetId='targetId'in e?e.targetId:'fromId'in e?e.fromId:
  'createdResourceId'in fact&&fact.createdResourceId?fact.createdResourceId:
  'detail'in fact&&fact.detail.createdResourceId?fact.detail.createdResourceId:
  'detail'in fact&&fact.detail.createdBuildingId?fact.detail.createdBuildingId:undefined;
 const miracleAt:Vec=isGlobal?{x:round3(body.at.x),y:round3(body.at.y)}:{x:round3(event.place.x),y:round3(event.place.y)};
 const miracle:ValleySpiritMiracle={
  eventId:event.id,kind:e.type,origin,at:miracleAt,atMinute:event.at,
  label:miracleLabel(w,event),...(targetId?{targetId}:{}),
 };
 body.lastMiracle=miracle;
 if(origin==='guardian'){
  body.state='guarding';
  body.target=clampAt(w,event.place);
  body.facing=angleTo(body.at,body.target,body.facing);
  body.stateUntilMinute=Math.min(MVP_CLIMATE_MAX_MINUTE,w.minute+10);
 }else if(e.type==='message.deliver'){
  const r=w.residents.find(p=>p.id===e.targetId);
  const dest=r?escortPointFor(w,r).at:clampAt(w,event.place);
  body.state='conversing';
  body.target=dest;
  body.facing=angleTo(body.at,r?residentOutdoorPosition(w,r):event.place,body.facing);
  body.stateUntilMinute=Math.min(MVP_CLIMATE_MAX_MINUTE,w.minute+8);
 }else{
  body.state='blessing';
  body.target=isGlobal?{...body.at}:clampAt(w,event.place);
  body.facing=angleTo(body.at,isGlobal?body.shrineAt:body.target,body.facing);
  body.stateUntilMinute=Math.min(MVP_CLIMATE_MAX_MINUTE,w.minute+8);
 }
}

function patrolVantages(w:World,shrineAt:Vec):Array<{at:Vec;lookAt:Vec;focusTargetId:string|null}> {
 const spots:Array<{at:Vec;lookAt:Vec;focusTargetId:string|null}>=[];
 const hall=w.buildings.find(b=>supportsFrontierSpirit(w)?b.kind==='lodge'&&b.ownerId==='commons':b.id===MVP_HALL)??w.buildings[0];
 if(hall)spots.push({at:clampAt(w,{x:hall.door.x,y:hall.door.y+2.2}),lookAt:hall.door,focusTargetId:hall.id});
 if(w.plots.length){
  const cx=w.plots.reduce((s,p)=>s+p.at.x,0)/w.plots.length;
  const cy=w.plots.reduce((s,p)=>s+p.at.y,0)/w.plots.length;
  spots.push({at:clampAt(w,{x:cx,y:cy-1.6}),lookAt:{x:cx,y:cy},focusTargetId:w.plots[0]!.id});
 }
 if(!supportsFrontierSpirit(w)&&w.map.width>=40&&w.map.height>=28){
  spots.push({at:clampAt(w,{x:34,y:19}),lookAt:{x:34,y:19},focusTargetId:null});
 }
 const eastSpring=w.resources.find(r=>supportsFrontierSpirit(w)?r.kind==='spring':r.id==='mvp-spring-east');
 if(eastSpring)spots.push({at:clampAt(w,{x:eastSpring.at.x-1.5,y:eastSpring.at.y-1.5}),lookAt:eastSpring.at,focusTargetId:eastSpring.id});
 spots.push({at:clampAt(w,shrineAt),lookAt:shrineAt,focusTargetId:null});
 // Respectful distant observation of active outdoor residents (>= 2.2 tiles offset).
 const outdoor=w.residents.filter(r=>liveResident(r)&&!r.inside);
 for(const r of outdoor){
  spots.push({at:clampAt(w,{x:r.at.x+1.8,y:r.at.y-1.5}),lookAt:r.at,focusTargetId:r.id});
 }
 return spots;
}

/** Deterministic embodied presence step. Called on ordinary ticks only;
 * never modifies residents, plans, or map tiles. */
export function stepValleySpiritBody(w:World,minutes:number):void {
 if(!eligibleSpiritWorld(w)||w.clock.paused||!Number.isFinite(minutes)||minutes<=0)return;
 const body=ensureValleySpiritBody(w);if(!body)return;
 const step=GLIDE_SPEED*minutes;

 if(body.stateUntilMinute!==undefined){
  if(w.minute<body.stateUntilMinute){
   const moved=moveToward(w,body.at,body.target,step);
   if(moved.moved)body.facing=angleTo(body.at,moved.at,body.facing);
   body.at=moved.at;
   if(body.mode==='roam'&&body.state==='gliding'&&moved.arrived&&Math.hypot(body.target.x-body.shrineAt.x,body.target.y-body.shrineAt.y)<=0.3){
    body.state='resting';
   }
   return;
  }
  delete body.stateUntilMinute;
 }

 if(body.mode==='follow'){
  const r=body.focusTargetId?w.residents.find(p=>p.id===body.focusTargetId):undefined;
  if(liveResident(r)){
   const escort=escortPointFor(w,r);
   body.target=escort.at;
   const moved=moveToward(w,body.at,body.target,step);
   if(moved.moved)body.facing=angleTo(body.at,moved.at,body.facing);
   body.at=moved.at;
   if(moved.arrived){
    body.state='observing';
    body.facing=angleTo(body.at,escort.lookAt,body.facing);
   }else{
    body.state='gliding';
   }
   return;
  }
  body.mode='roam';
  body.focusTargetId=null;
 }

 if(body.mode==='stay'){
  const moved=moveToward(w,body.at,body.target,step);
  if(moved.moved)body.facing=angleTo(body.at,moved.at,body.facing);
  body.at=moved.at;
  body.state=moved.arrived?'observing':'gliding';
  return;
 }

 // mode === 'roam'
 const hour=Math.floor((w.minute%DAY)/60);
 const cycle=Math.floor(w.minute)%65;
 const shouldRest=hour>=22||hour<5||cycle>=47;
 if(shouldRest){
  body.target=clampAt(w,body.shrineAt);
  body.focusTargetId=null;
  const moved=moveToward(w,body.at,body.target,step);
  if(moved.moved)body.facing=angleTo(body.at,moved.at,body.facing);
  body.at=moved.at;
  body.state=moved.arrived?'resting':'gliding';
  return;
 }

 const spots=patrolVantages(w,body.shrineAt);
 const slot=Math.floor(w.minute/16);
 const pick=spots[hashIndex(w.seed,slot,spots.length)]!;
 body.target=pick.at;
 body.focusTargetId=pick.focusTargetId;
 const moved=moveToward(w,body.at,body.target,step);
 if(moved.moved)body.facing=angleTo(body.at,moved.at,body.facing);
 body.at=moved.at;
 if(moved.arrived){
  body.state='observing';
  body.facing=angleTo(body.at,pick.lookAt,body.facing);
 }else{
  body.state='gliding';
 }
}
