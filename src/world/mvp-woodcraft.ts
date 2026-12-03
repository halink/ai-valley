import {ordinaryHallKnowledge,atHallStation} from './mvp-hall-knowledge.js';
import {hasMvpHamlet,MVP_HALL} from '../shared/mvp-hamlet.js';
import {
 MVP_WOODCRAFT_FIXTURE_DEFAULTS,
 MVP_WOODCRAFT_FIXTURE_IDS,
 type MvpWoodcraftAction,
 type MvpWoodcraftFixture,
 type MvpWoodcraftFixtureId,
 type MvpWoodcraftState,
} from '../shared/mvp-woodcraft.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import type {Action,Resident,Resource,Vec,World} from '../shared/types.js';
import {emitEvent} from './events.js';
import {hasMvpKitchen} from './mvp-pantry.js';
import {distance,findPath,reachableTiles,same,walkable} from './navigation.js';
import {resolveShrineAt} from './valley-spirit-body.js';

const WOOD_NODE_IDS=['mvp-wood-0','mvp-wood-1','mvp-wood-2'] as const;
const WOOD_NODE_AMOUNT=12;
const WOOD_NODE_REGROWTH_DAYS=6;
const WOOD_NODE_PREFERRED:readonly Vec[]=Object.freeze([
 {x:11,y:12},
 {x:34,y:14},
 {x:10,y:24},
]);

const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const safeInt=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;

export const isMvpWoodcraftFixtureId=(value:unknown):value is MvpWoodcraftFixtureId=>
 typeof value==='string'&&MVP_WOODCRAFT_FIXTURE_IDS.includes(value as MvpWoodcraftFixtureId);

export function hasMvpWoodcraft(w:World):boolean {
 return hasMvpKitchen(w)&&w.mvpWoodcraft?.version===1;
}

export function validateMvpWoodcraft(w:World):void {
 if(!Object.hasOwn(w,'mvpWoodcraft'))return;
 const s=w.mvpWoodcraft;
 if(!hasMvpKitchen(w)||!plain(s)||s.version!==1||s.buildingId!==MVP_HALL||
  typeof s.adoptedAt!=='number'||!Number.isFinite(s.adoptedAt)||s.adoptedAt<0||s.adoptedAt>w.minute||
  !Array.isArray(s.fixtures)||s.fixtures.length!==MVP_WOODCRAFT_FIXTURE_IDS.length||!safeInt(s.completedTotal))
  throw Error('godot_mvp_invalid_woodcraft');
 const seen=new Set<string>();
 let totalRepairs=0;
 for(const f of s.fixtures){
  if(!plain(f)||!isMvpWoodcraftFixtureId(f.id)||seen.has(f.id)||
   typeof f.name!=='string'||!f.name.trim()||f.name.length>24||
   typeof f.condition!=='number'||!Number.isFinite(f.condition)||f.condition<0||f.condition>100||
   !safeInt(f.woodCost)||f.woodCost<1||f.woodCost>20||
   !safeInt(f.workMinutes)||f.workMinutes<1||f.workMinutes>240||
   !safeInt(f.repairedCount)||
   !(f.lastRepairedAt===null||typeof f.lastRepairedAt==='number'&&Number.isFinite(f.lastRepairedAt)&&f.lastRepairedAt>=0&&f.lastRepairedAt<=w.minute)||
   !(f.lastRepairedBy===null||typeof f.lastRepairedBy==='string'&&f.lastRepairedBy.length>0&&f.lastRepairedBy.length<=120))
   throw Error('godot_mvp_invalid_woodcraft');
  seen.add(f.id);
  totalRepairs+=f.repairedCount;
 }
 if(totalRepairs!==s.completedTotal)throw Error('godot_mvp_invalid_woodcraft');
}

function findSafeWoodSite(w:World,preferred:Vec,hallDoor:Vec):Vec|null {
 const before=reachableTiles(w),width=w.map.width,height=w.map.height;
 const shrineAt=resolveShrineAt(w);
 const protectedPoints:Vec[]=[
  w.map.entrance,
  ...(w.map.settlement?[w.map.settlement]:[]),
  ...w.buildings.map(b=>b.door),
  ...w.residents.flatMap(r=>[
   r.at,
   ...(r.activity?[r.activity.target,...r.activity.path]:[]),
   ...(r.plan?.actions.flatMap(a=>a.type==='move'?[a.to]:[])??[]),
  ]),
 ];
 const candidates:Vec[]=[];
 for(let y=2;y<height-2;y++)for(let x=2;x<width-2;x++){
  const at={x,y};
  if(w.map.tiles[y*width+x]!=='grass'||!before[y*width+x]||!walkable(w,at))continue;
  if(distance(shrineAt,at)<2)continue;
  if(protectedPoints.some(p=>distance(p,at)<=1))continue;
  if(w.resources.some(r=>distance(r.at,at)<2))continue;
  if(w.plots.some(p=>Math.max(Math.abs(p.at.x-x),Math.abs(p.at.y-y))<2))continue;
  if(w.graves.some(g=>distance(g.at,at)<=1))continue;
  if(w.map.mvpGarden?.trees.some(t=>distance(t.at,at)<2))continue;
  if(w.map.mvpGarden?.well&&distance(w.map.mvpGarden.well,at)<2)continue;
  if(w.buildings.some(b=>x>=b.at.x-1&&x<=b.at.x+b.width&&y>=b.at.y-1&&y<=b.at.y+b.height))continue;
  candidates.push(at);
 }
 candidates.sort((a,b)=>distance(a,preferred)-distance(b,preferred)||a.y-b.y||a.x-b.x);
 for(const at of candidates){
  const probe:Resource={id:'woodcraft-tree-probe',kind:'tree',at,amount:WOOD_NODE_AMOUNT,max:WOOD_NODE_AMOUNT,regrowthDays:WOOD_NODE_REGROWTH_DAYS,lastHarvest:w.minute};
  const trial={...w,resources:[...w.resources,probe]};
  const after=reachableTiles(trial);
  if(!before.every((v,i)=>!v||i===at.y*width+at.x||!!after[i]))continue;
  if(findPath(trial,hallDoor,at,true)===null)continue;
  return at;
 }
 return null;
}

/**
 * Safely opt an ordinary kitchen-enabled MVP world into hall woodcraft repair
 * and place 2-3 finite harvestable wood trees on verified clear grass tiles.
 * Never mutates sealed fixtures or worlds without an ordinary hall kitchen.
 */
export function adoptMvpWoodcraft(w:World):boolean {
 if(!hasMvpKitchen(w)||Object.hasOwn(w,'simulationOnly'))return false;
 validateMvpWoodcraft(w);
 if(w.mvpWoodcraft)return false;
 const hall=w.buildings.find(b=>b.id===MVP_HALL&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
 if(!hall)return false;

 const addedWoodIds:string[]=[];
 for(let i=0;i<WOOD_NODE_IDS.length;i++){
  const id=WOOD_NODE_IDS[i]!;
  if(w.resources.some(r=>r.id===id))continue;
  const preferred=WOOD_NODE_PREFERRED[i]??{x:10+i*6,y:12};
  const at=findSafeWoodSite(w,preferred,hall.door);
  if(!at)continue;
  const node:Resource={
   id,
   kind:'tree',
   at,
   amount:WOOD_NODE_AMOUNT,
   max:WOOD_NODE_AMOUNT,
   regrowthDays:WOOD_NODE_REGROWTH_DAYS,
   lastHarvest:w.minute,
  };
  w.resources.push(node);
  addedWoodIds.push(id);
  if(w.mvpResources){
   w.mvpResources.renewal[id]={perDay:WOOD_NODE_AMOUNT/WOOD_NODE_REGROWTH_DAYS,progress:0};
  }
 }
 for(const r of w.residents){
  for(const id of addedWoodIds){
   if(!r.knownResources.includes(id))r.knownResources.push(id);
  }
 }

 const fixtures:MvpWoodcraftFixture[]=MVP_WOODCRAFT_FIXTURE_DEFAULTS.map(d=>({
  id:d.id,
  name:d.name,
  condition:d.condition,
  woodCost:d.woodCost,
  workMinutes:d.workMinutes,
  repairedCount:0,
  lastRepairedAt:null,
  lastRepairedBy:null,
 }));
 const state:MvpWoodcraftState={
  version:1,
  buildingId:MVP_HALL,
  adoptedAt:w.minute,
  fixtures,
  completedTotal:0,
 };
 w.mvpWoodcraft=state;
 validateMvpWoodcraft(w);
 return true;
}

export function mvpWoodcraftPlace(w:World){
 if(!hasMvpWoodcraft(w))return null;
 const building=w.buildings.find(b=>b.id===MVP_HALL&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
 if(!building)return null;
 const layout=roomLayout(w,building);
 const slot=layout.slots.find(s=>s.key==='mvp-woodcraft');
 return slot?{building,layout,key:slot.key,at:slot.at}:null;
}

export function mvpWoodcraftFixture(w:World,fixtureId:MvpWoodcraftFixtureId):MvpWoodcraftFixture|undefined {
 return w.mvpWoodcraft?.fixtures.find(f=>f.id===fixtureId);
}

export function mvpWoodcraftDuration(w:World,a:MvpWoodcraftAction):number {
 const f=mvpWoodcraftFixture(w,a.fixtureId);
 return f&&Number.isSafeInteger(f.workMinutes)&&f.workMinutes>0?f.workMinutes:0;
}

export function mvpWoodcraftActionReason(w:World,a:MvpWoodcraftAction):string|null {
 if(!hasMvpWoodcraft(w))return '当前世界尚未启用灶堂木作台';
 if(!isMvpWoodcraftFixtureId(a.fixtureId))return '未知的灶堂木作物件';
 const f=mvpWoodcraftFixture(w,a.fixtureId);
 if(!f)return '未找到该灶堂木作物件';
 return mvpWoodcraftDuration(w,a)>0?null:'木作工时无效';
}

export function mvpWoodcraftReason(w:World,r:Resident,a:MvpWoodcraftAction,onSite=false):string|null {
 const invalid=mvpWoodcraftActionReason(w,a);
 if(invalid)return invalid;
 const place=mvpWoodcraftPlace(w);
 if(!place||r.status!=='alive'||r.residency==='outside'||!r.canDecide||!r.canExpress||!r.knownBuildings.includes(MVP_HALL))
  return '当前没有可使用的灶堂木作台';
 const from=r.inside===MVP_HALL?r.roomAt:place.layout.entry;
 if(!from||place.layout.blocked.some(p=>same(p,from))||place.layout.blocked.some(p=>same(p,place.at))||roomPath(place.layout,from,place.at)===null)
  return '灶堂木作台室内路线不可达';
 if(onSite&&(r.inside!==MVP_HALL||!same(r.at,place.building.door)||!r.roomAt||!same(r.roomAt,place.at)))
  return '尚未实际到达灶堂木作台';
 if(onSite&&!w.rooms!.claims.some(c=>c.buildingId===MVP_HALL&&c.key===place.key&&c.group===r.id&&c.people.includes(r.id)))
  return '灶堂木作台正在被使用';
 const fixture=mvpWoodcraftFixture(w,a.fixtureId)!;
 if((onSite||!ordinaryHallKnowledge(w)||atHallStation(w,r,'woodcraft'))&&fixture.condition>=100)return `「${fixture.name}」已经完好，无需再修缮`;
 const wood=r.inventory.wood??0;
 if(!Number.isSafeInteger(wood)||wood<fixture.woodCost)return `随身木材不足（修缮「${fixture.name}」需 ${fixture.woodCost} 份木材）`;
 return null;
}

export function completeMvpWoodcraft(w:World,r:Resident,a:MvpWoodcraftAction):string|null {
 const error=mvpWoodcraftReason(w,r,a,true);
 if(error)return error;
 const fixture=mvpWoodcraftFixture(w,a.fixtureId)!;
 const before=fixture.condition;
 const gain=r.skills.building>=2?30:25;
 const after=Math.min(100,before+gain);
 r.inventory.wood=(r.inventory.wood??0)-fixture.woodCost;
 fixture.condition=after;
 fixture.repairedCount+=1;
 fixture.lastRepairedAt=w.minute;
 fixture.lastRepairedBy=r.id;
 w.mvpWoodcraft!.completedTotal+=1;
 r.skills.building=Math.round((r.skills.building+0.02)*1000)/1000;
 emitEvent(w,{
  kind:'production',
  actors:[r.id],
  place:{...r.at},
  roomId:r.inside,
  roomAt:r.roomAt?{...r.roomAt}:null,
  text:`${r.name}在山居灶堂木作台用 ${fixture.woodCost} 份木材修缮了「${fixture.name}」（完好度 ${before} → ${after}）。`,
  mvpWoodcraft:{
   fixtureId:fixture.id,
   fixtureName:fixture.name,
   woodUsed:fixture.woodCost,
   before,
   after,
  },
 });
 return null;
}

/**
 * Low-priority autonomous woodcraft choice for local rules mode.
 * Never runs ahead of survival, meals, or urgent farm care; yan (building >= 2)
 * is naturally inclined to maintain worn fixtures first while other residents
 * can also step in when fixtures wear down.
 */
export function chooseWoodcraftRule(
 w:World,
 r:Resident,
 canStart:(action:Action)=>boolean,
):{action:Action;reason:string}|null {
 if(!hasMvpWoodcraft(w)||!r.knownBuildings.includes(MVP_HALL))return null;
 const threshold=r.skills.building>=2?95:70;
 const candidates=[...w.mvpWoodcraft!.fixtures]
  .filter(f=>f.condition<threshold)
  .sort((a,b)=>a.condition-b.condition||a.id.localeCompare(b.id));
 if(!candidates.length)return null;
 const busy=w.residents.some(p=>p.id!==r.id&&(p.activity?.action.type==='mvpWoodcraft'||p.plan?.actions.some(a=>a.type==='mvpWoodcraft')));
 const target=candidates[0]!;
 const carriedWood=r.inventory.wood??0;
 if(carriedWood>=target.woodCost){
  if(busy)return null;
  const action:Action={type:'mvpWoodcraft',fixtureId:target.id};
  if(canStart(action))return {action,reason:`携带木材前往灶堂木作台修缮「${target.name}」`};
  return null;
 }
 // Gather real finite wood first only if inclined or fixture noticeably worn
 if(r.skills.building<2&&target.condition>=65)return null;
 const needed=Math.min(target.woodCost-carriedWood,3);
 const tree=w.resources
  .filter(s=>s.kind==='tree'&&s.amount>=1&&r.knownResources.includes(s.id))
  .sort((a,b)=>distance(r.at,a.at)-distance(r.at,b.at)||a.id.localeCompare(b.id))
  .find(s=>findPath(w,r.at,s.at,true)!==null);
 if(!tree)return null;
 const action:Action={type:'gather',resourceId:tree.id,quantity:Math.min(needed,Math.floor(tree.amount))};
 if(canStart(action))return {action,reason:`前往林间采集木材，准备回灶堂修缮「${target.name}」`};
 return null;
}
