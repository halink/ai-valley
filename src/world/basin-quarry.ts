import type {Action,FormalOpportunity,Resident,World} from '../shared/types.js';
import {itemKeys} from '../shared/items.js';
import {MVP_HALL} from '../shared/mvp-hamlet.js';
import {QUARRY_CAPACITY,QUARRY_FOOT,QUARRY_HAMMER_KG,QUARRY_ID,QUARRY_LEG,QUARRY_STONE,STONE_KG,quarryDuration,quarryPace,quarryPosition,quarrySettlement,type BasinQuarry,type QuarryAction,type QuarryTrip} from '../shared/basin-quarry.js';
import {canLeaveSouthGate,checkSouthGate,returnSouthGate,southGate,travelNeeds,witnessRegionalWork} from './basin-journey.js';
import {mvpWoodcraftPlace} from './mvp-woodcraft.js';
import {shipmentLoad} from './ferry-load.js';
import {distance,findPath,same,walkable} from './navigation.js';
import {basinWoodChoice} from './basin-wood.js';
import {emitEvent,emitLedgerEvent} from './events.js';

const quarry=(w:World):BasinQuarry=>w.mvpBasin!.quarry??={remaining:QUARRY_STONE,seen:{},tools:[],receipts:[],trips:{}};
const hammer=(w:World,r:Resident)=>w.mvpBasin?.quarry?.tools.find(t=>t.owner===r.id&&t.uses>0);
function load(w:World,r:Resident){return Math.ceil(itemKeys.reduce((kg,item)=>kg+((r.inventory[item]??0)>0?shipmentLoad(item,r.inventory[item]!).kg:0),hammer(w,r)?QUARRY_HAMMER_KG:0));}
export function quarryChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!canLeaveSouthGate(w,r))return [];
 const tool=hammer(w,r),sight=w.mvpBasin?.quarry?.seen[r.id],kg=load(w,r),out:FormalOpportunity[]=[];
 const add=(action:QuarryAction,label:string)=>out.push({id:'basin.quarry.'+action.operation+('quantity' in action?'.'+action.quantity:''),label,action});
 if(!sight&&kg<=QUARRY_CAPACITY)add({type:'basinQuarry',operation:'survey'},'从南口实走151格到东北露岩查看现存石层，再沿原路回谷');
 if(!sight?.remaining)return out;
 if(!tool&&mvpWoodcraftPlace(w)&&r.knownBuildings.includes(MVP_HALL)&&r.skills.building>=1&&(r.inventory.wood??0)>=1&&(r.inventory.stone??0)>=1)
  add({type:'basinQuarry',operation:'makeHammer'},'在灶堂木作台花25分钟，用本人1木1石制作有4份石料使用寿命的采石锤');
 if(tool)for(const quantity of [1,2] as const){
  if(quantity>tool.uses||quantity>sight.remaining||kg+quantity*STONE_KG>QUARRY_CAPACITY)continue;
  add({type:'basinQuarry',operation:'extract',quantity,toolId:tool.id},'带本人的采石锤到已勘察的东北矿口，凿取至多'+quantity+'份石料。每份用20分钟，满载时回程需'+QUARRY_LEG*quarryPace(kg+quantity*STONE_KG)+'分钟');
 }
 return out;
}
function permitted(w:World,r:Resident,a:QuarryAction){
 const keys=Object.keys(a).sort().join(',');
 if(keys!==(a.operation==='extract'?'operation,quantity,toolId,type':'operation,type'))return false;
 return quarryChoices(w,r).some(o=>{const x=o.action;return x.type==='basinQuarry'&&x.operation===a.operation&&(x.operation!=='extract'||a.operation==='extract'&&x.quantity===a.quantity&&x.toolId===a.toolId);});
}
export function quarryTarget(w:World,r:Resident,a:QuarryAction){
 if(!permitted(w,r,a))return {target:{...r.at},duration:0,error:'须本人勘察、持有工具与实料并能背负指定数量'};
 return a.operation==='makeHammer'?{target:{...mvpWoodcraftPlace(w)!.building.door},duration:25}:{target:{...southGate},duration:1,error:checkSouthGate(w,r,false)??undefined};
}
export function makeQuarryHammer(w:World,r:Resident,a:QuarryAction){
 const place=mvpWoodcraftPlace(w);
 if(a.operation!=='makeHammer'||!permitted(w,r,a)||!place||r.inside!==place.building.id||!r.roomAt||!same(r.roomAt,place.at)||!w.rooms?.claims.some(c=>c.buildingId===place.building.id&&c.key===place.key&&c.people.includes(r.id)))return '尚未在可用木作台用自己的木石做完工具';
 const s=quarry(w);r.inventory.wood!-=1;r.inventory.stone!-=1;
 s.tools.push({id:QUARRY_ID+':hammer:'+(s.tools.length+1),owner:r.id,made:w.minute,uses:4});
 emitEvent(w,{kind:'production',actors:[r.id],place:{...r.at},roomId:r.inside,roomAt:{...r.roomAt},text:r.name+'在灶堂木作台用1木、1石和25分钟做成自用采石锤，可凿取4份石料。'});return null;
}
export function startQuarry(w:World,r:Resident,a:QuarryAction){
 if(a.operation==='makeHammer'||!permitted(w,r,a)||checkSouthGate(w,r,true)||r.regionalLocation)return '须本人实际到南口并具备这次行程条件';
 const state=quarry(w),t:QuarryTrip={operation:a.operation,quantity:a.operation==='extract'?a.quantity:0,toolId:a.operation==='extract'?a.toolId:null,started:w.minute,elapsed:0,carried:load(w,r),worked:false,gained:0,at:{x:365,y:243}};
 state.trips[r.id]=t;emitEvent(w,{kind:'action',actors:[r.id],place:{...southGate},text:r.name+'从南口出发，带'+t.carried+'公斤随身物品及工具，沿外谷山路前往东北矿口。'});
 r.residency='outside';r.regionalLocation={routeId:QUARRY_ID,origin:'东北湖区矿口',progress:0,duration:quarryDuration(t)};return null;
}
export function advanceQuarry(w:World,r:Resident,dt:number){
 const state=w.mvpBasin?.quarry,t=state?.trips[r.id],loc=r.regionalLocation;
 if(!state||!t||r.status!=='alive'||loc?.routeId!==QUARRY_ID)return false;
 t.elapsed=Math.min(quarryDuration(t),t.elapsed+dt);t.at=quarryPosition(t);loc.progress=t.elapsed;
 if(!travelNeeds(w,r,dt))return true;
 if(!t.worked&&t.elapsed>=quarrySettlement(t)){
  const tool=state.tools.find(x=>x.id===t.toolId&&x.owner===r.id);
  if(t.operation==='extract'&&tool)t.gained=Math.max(0,Math.min(t.quantity,state.remaining,tool.uses,Math.floor((QUARRY_CAPACITY-load(w,r))/STONE_KG)));
  if(t.gained&&tool){state.remaining-=t.gained;tool.uses-=t.gained;r.inventory.stone=(r.inventory.stone??0)+t.gained;
   state.receipts.push({owner:r.id,toolId:tool.id,at:w.minute,quantity:t.gained,remaining:state.remaining});}
  t.worked=true;state.seen[r.id]={at:w.minute,remaining:state.remaining};loc.duration=quarryDuration(t);
  const e=emitLedgerEvent(w,{kind:t.gained?'production':'action',actors:[r.id],place:{...southGate},regionalLocation:{...loc},basinQuarry:{at:{...QUARRY_FOOT},quantity:t.gained,remaining:state.remaining},text:r.name+'在东北矿口（412,143）'+(t.operation==='survey'?'实际勘查露岩':'使用本人采石锤实际背上'+t.gained+'份石料')+'，岩层实余'+state.remaining+'份。'});witnessRegionalWork(w,r,e);
 }
 if(t.elapsed>=quarryDuration(t)&&walkable(w,southGate)){delete state.trips[r.id];returnSouthGate(w,r,t.gained?t.gained+'份东北矿口石料':'');}
 return true;
}
export function chooseQuarryRule(w:World,r:Resident):{action:Action;reason:string}|null{
 if(!canLeaveSouthGate(w,r)||r.skills.building<1||(r.inventory.stone??0)>=3)return null;
 const options=quarryChoices(w,r);
 if(!options.length){
  if(!w.mvpBasin?.quarry?.seen[r.id]?.remaining||hammer(w,r)||!mvpWoodcraftPlace(w)||!r.knownBuildings.includes(MVP_HALL))return null;
  const needed=(r.inventory.wood??0)<1?'tree':(r.inventory.stone??0)<1?'rock':null;
  if(!needed)return null;
  const nearby=w.resources.filter(s=>s.kind===needed&&r.knownResources.includes(s.id)&&s.amount>=1).sort((a,b)=>distance(r.at,a.at)-distance(r.at,b.at));
  const source=nearby.find(s=>findPath(w,r.at,s.at,true)!==null);
  if(source)return {action:{type:'gather',resourceId:source.id,quantity:1},reason:'到本人知道的料源取得制作采石锤所缺的一份材料'};
  const wood=needed==='tree'?basinWoodChoice(w,r):null;
  return wood?{action:wood,reason:'经南口踏查林缘，取得制作采石锤所缺的木材'}:null;
 }
 const action=options.at(-1)!.action;
 return {action,reason:action.type==='basinQuarry'&&action.operation==='survey'?'本人常做木石营造，想去东北矿口亲自勘察料源':'备下今后营造所需的石料，按自己见过的矿层和背负能力办理'};
}
