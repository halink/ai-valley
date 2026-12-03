import {baseFormalRegions,FORMAL_WIDTH,FORMAL_HEIGHT} from '../shared/formal-regions.js';
import {beastNames,disasterContains,type WildBeast,type RegionalWildSite} from '../shared/frontier-hazards.js';
import type {World,Vec} from '../shared/types.js';
import {calendar,DAY} from './time.js';
import {distance,findPath,same,walkable} from './navigation.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {availableWildFishAt,fishingKey,waterAtShore} from './fishing.js';

type Box={x:number;y:number;width:number;height:number};
const contains=(r:Box,p:Vec)=>p.x>=r.x&&p.y>=r.y&&p.x<r.x+r.width&&p.y<r.y+r.height;
const beside=(a:Box,b:Box)=>((a.x+a.width===b.x||b.x+b.width===a.x)&&Math.max(a.y,b.y)<Math.min(a.y+a.height,b.y+b.height))||
 ((a.y+a.height===b.y||b.y+b.height===a.y)&&Math.max(a.x,b.x)<Math.min(a.x+a.width,b.x+b.width));
export function wildRegions(w:World) {
 const regions=baseFormalRegions(w.map).map(r=>({id:r.id,name:r.name,at:r.landmark,boxes:[r.bounds]}));
 const base=w.map.suzhouGarden?.baseSize;
 let width=base?.x??FORMAL_WIDTH,height=base?.y??FORMAL_HEIGHT;
 for(const ext of w.regions??[]){
  const boxes=[{x:width,y:0,width:ext.width-width,height:ext.height},{x:0,y:height,width,height:ext.height-height}].filter(r=>r.width>0&&r.height>0);
  if(boxes.length)regions.push({id:ext.id,name:ext.name,at:ext.access,boxes});
  width=ext.width;height=ext.height;
 }
 return regions;
}
const areaAt=(regions:ReturnType<typeof wildRegions>,p:Vec)=>regions.find(r=>r.boxes.some(box=>contains(box,p)));
const safe=(w:World,p:Vec)=>!w.frontierHazards?.disasters.some(d=>d.phase==='active'&&disasterContains(d,p));
const near=(at:Vec,radius:number)=>Array.from({length:radius*2+1},(_,i)=>i-radius).flatMap(dx=>Array.from({length:2*(radius-Math.abs(dx))+1},(_,j)=>({x:at.x+dx,y:at.y+j-radius+Math.abs(dx)}))).sort((a,b)=>distance(a,at)-distance(b,at));
const steps=(w:World,from:Vec,to:Vec,limit:number,regions?:ReturnType<typeof wildRegions>)=>findPath(w,from,to,false,limit,(_a,p)=>safe(w,p)&&(!regions||regions.some(r=>r.boxes.some(box=>contains(box,p)))));
function waterLeft(w:World,site:RegionalWildSite){
 if(!safe(w,site.waterAt))return false;
 if(site.springId)return w.resources.some(s=>s.id===site.springId&&s.kind==='spring'&&s.amount>=1&&s.floodDamage?.clearedAt!==null&&same(s.at,site.waterAt));
 const water=waterAtShore(w,site.waterAt);return !!water&&safe(w,water)&&walkable(w,site.waterAt);
}
export function regionalFood(w:World,site:RegionalWildSite):number{
 if(!safe(w,site.at))return 0;
 if(site.foodId.startsWith('shoal:'))return w.industry?.fishing[site.foodId.slice(6)]?.amount??0;
 return w.resources.find(p=>p.id===site.foodId&&p.kind==='bush'&&same(p.at,site.at))?.amount??0;
}
export function regionalHabitat(w:World,b:WildBeast){
 const h=b.regionalHome;if(!h)return;
 return {food:distance(b.at,h.at)<=32&&steps(w,b.at,h.at,40)?regionalFood(w,h):0,
  watered:distance(b.at,h.waterAt)<=65&&waterLeft(w,h)&&!!steps(w,b.at,h.waterAt,80)};
}
function provision(w:World,at:Vec,id:string,regionId:string):RegionalWildSite|undefined {
 if(!walkable(w,at)||!safe(w,at))return;
 // Reuse the 65-tile wildlife drinking range. Inspect terrain rings first; pathfind only to promising banks.
 for(let radius=0;radius<=65;radius++)for(let dy=-radius;dy<=radius;dy++){
  const dx=radius-Math.abs(dy);
  for(const x of dx?[at.x-dx,at.x+dx]:[at.x]){
   const water={x,y:at.y+dy};
   if(x<0||water.y<0||x>=w.map.width||water.y>=w.map.height||w.map.tiles[water.y*w.map.width+x]!=='water'||!safe(w,water))continue;
   const bank=near(water,1).find(p=>walkable(w,p)&&safe(w,p)&&distance(p,at)<=65&&!!steps(w,at,p,80));
   if(bank)return {regionId,foodId:id,at:{...at},waterAt:bank};
  }
 }
 const spring=w.resources.filter(r=>r.kind==='spring'&&r.amount>=1&&r.floodDamage?.clearedAt!==null&&distance(r.at,at)<=30&&safe(w,r.at))
  .sort((a,b)=>distance(a.at,at)-distance(b.at,at)).find(r=>!!steps(w,at,r.at,40));
 if(spring)return {regionId,foodId:id,at:{...at},waterAt:{...spring.at},springId:spring.id};
}
/** Same food, water, safe path and two-animal site limit as adjoining wild habitats. */
export function wildHareReleaseSite(w:World,id:string):RegionalWildSite|undefined {
 const bush=w.resources.find(r=>r.id===id&&r.kind==='bush'&&r.amount>=2);
 if(!bush||!safe(w,bush.at)||w.plots.some(p=>same(p.at,bush.at))||
  w.industry?.animals.some(a=>a.status==='alive'&&!a.inside&&a.at&&same(a.at,bush.at)))return;
 const animals=w.frontierHazards!.beasts.filter(b=>b.status==='alive');
 if(animals.some(b=>same(b.at,bush.at))||animals.filter(b=>b.regionalHome?.foodId===id||b.regionalJourney?.site.foodId===id).length>=2)return;
 const region=areaAt(wildRegions(w),bush.at);
 return region&&provision(w,bush.at,id,region.id);
}
function note(w:World,b:WildBeast,text:string,phase:'departed'|'arrived'|'blocked',fromRegion:string,toRegion?:string){emitEvent(w,{kind:'hazard',actors:[],place:{...b.at},animalIds:[b.id],wildlifeRoute:{phase,fromRegion,...(toRegion?{toRegion}:{})},text:beastNames[b.species]+text});}
const labels={spring:'春',summer:'夏',autumn:'秋',winter:'冬'};
function migrate(w:World,b:WildBeast,regions:ReturnType<typeof wildRegions>){
 const origin=areaAt(regions,b.at);if(!origin)return;
 const adjacent=regions.filter(r=>origin.boxes.some(a=>r.boxes.some(box=>beside(a,box))));
 const possibilities:Array<{id:string;at:Vec}>=[];
 if(b.species==='duck'){
  for(const [key,pool] of Object.entries(w.industry?.fishing??{})){
   if(pool.amount<2||!pool.shoal||distance(b.at,pool.shoal.at)>200)continue;
   const bank=near(pool.shoal.at,4).find(p=>walkable(w,p)&&!!waterAtShore(w,p)&&fishingKey(waterAtShore(w,p)!)===key&&availableWildFishAt(w,p));
   if(bank)possibilities.push({id:'shoal:'+key,at:bank});
  }
 }else for(const r of w.resources)if(r.kind==='bush'&&r.amount>=2&&distance(b.at,r.at)<=200)possibilities.push({id:r.id,at:r.at});
 const capacity=(id:string)=>w.frontierHazards!.beasts.filter(n=>n.status==='alive'&&(n.regionalHome?.foodId===id||n.regionalJourney?.site.foodId===id)).length<2;
 const nearSites=possibilities.filter(p=>areaAt(adjacent,p.at)&&capacity(p.id)).sort((a,c)=>distance(b.at,a.at)-distance(b.at,c.at)||a.id.localeCompare(c.id));
 for(const candidate of nearSites.slice(0,20)){
  const dest=areaAt(adjacent,candidate.at)!;
  const site=provision(w,candidate.at,candidate.id,dest.id);if(!site)continue;
  if(b.species==='deer'||b.species==='boar'){
   const cover=w.resources.find(r=>r.kind==='tree'&&r.amount>0&&distance(r.at,site.at)<=28&&safe(w,r.at)&&findPath(w,site.at,r.at,true,36,(_from,to)=>safe(w,to))!==null);
   if(!cover)continue;site.coverId=cover.id;
  }
  const path=steps(w,b.at,site.at,220,[origin,dest]);if(!path?.length)continue;
  const reason=labels[calendar(w.minute).season]+'季换栖，邻地有可食存量与可达水源';
  b.regionalJourney={fromId:origin.id,fromName:origin.name,toName:dest.name,site,reason,startedAt:w.minute,path};
  delete b.path;b.activity={kind:'migrate',reason,target:{...site.at},targetId:site.foodId};
  note(w,b,`从${origin.name}启程前往${dest.name}，沿途逐格行走，目标食源 ${site.foodId}。`,'departed',origin.id,dest.id);return;
 }
 note(w,b,`在${origin.name}本季未能迁出：相邻地区未找到同时有食水、空位和可走路线的栖点。`,'blocked',origin.id);
}
/** One healthy independent representative per species checks adjoining regions at the season boundary. */
export function reviewSeasonalMigration(w:World,fromMinute=w.minute){
 if(!w.frontierSeasons||!w.frontierHazards)return;
 const state=w.frontierHazards,period=Math.floor(w.minute/(28*DAY));
 const fromPeriod=Math.floor(fromMinute/(28*DAY));
 const previous=state.lastRegionalSeason??fromPeriod;
 if(period<=previous)return;
 state.lastRegionalSeason=period;
 if(fromPeriod===period)return;
 const regions=wildRegions(w);
 for(const species of ['boar','deer','hare','duck'] as const){
  const able=state.beasts.filter(b=>b.species===species&&b.status==='alive'&&!b.regionalJourney&&!b.pregnancy&&!b.alert&&!b.disease&&b.health>=65&&b.hunger<65&&w.minute-b.bornAt>=28*DAY&&
   !state.beasts.some(n=>n.status==='alive'&&n.motherId===b.id&&w.minute-n.bornAt<7*DAY)).sort((a,b)=>a.id.localeCompare(b.id));
  if(able.length)migrate(w,able[period%able.length],regions);
 }
}
export function stepRegionalMigration(w:World,b:WildBeast):boolean{
 const j=b.regionalJourney;if(!w.frontierSeasons||!j)return false;
 const stop=(reason:string)=>{delete b.regionalJourney;delete b.path;b.activity={kind:'roam',reason,target:{...b.den}};note(w,b,`前往${j.toName}途中中止：${reason}，停留在（${b.at.x},${b.at.y}）。`,'blocked',j.fromId,j.site.regionId);return true;};
 if(j.site.coverId&&!w.resources.some(r=>r.id===j.site.coverId&&r.kind==='tree'&&r.amount>0&&safe(w,r.at)))return stop('目的地的林木遮蔽已损失');
 if(!regionalFood(w,j.site)||!waterLeft(w,j.site)||!walkable(w,j.site.at))return stop('目的地的食水、通路或灾情发生变化');
 if(b.hunger>=88||b.health<25)return stop('个体急需觅食或恢复健康');
 if(b.energy!==undefined&&b.energy<20){b.activity={kind:'rest',reason:'迁移途中就地恢复体力',target:{...b.at}};return true;}
 if(!j.path.length||distance(b.at,j.path[0])!==1||!safe(w,j.path[0])||!walkable(w,j.path[0],b.at)){
  const allowed=wildRegions(w).filter(r=>r.id===j.fromId||r.id===j.site.regionId);
  j.path=steps(w,b.at,j.site.at,220,allowed)??[];
  if(!j.path.length&&!same(b.at,j.site.at))return stop('原通路失效，同一对相邻地区之间无法绕行');
 }
 const next=j.path.shift();
 if(next){
  const from={...b.at};b.at={...next};
  emitLedgerEvent(w,{kind:'hazard',actors:[],animalIds:[b.id],place:{...b.at},wildlifeStep:{from,to:{...next}},text:`${beastNames[b.species]}从（${from.x},${from.y}）走到（${next.x},${next.y}），继续前往${j.toName}。`});
 }
 b.activity={kind:'migrate',reason:j.reason,target:{...j.site.at},targetId:j.site.foodId};
 if(same(b.at,j.site.at)){b.den={...b.at};b.regionalHome=j.site;delete b.regionalJourney;delete b.path;note(w,b,`实际进入${j.toName}并在食源 ${j.site.foodId} 邻近落脚，原出发地${j.fromName}。`,'arrived',j.fromId,j.site.regionId);}
 return true;
}
export function wildRegionObservation(w:World){
 if(!w.frontierSeasons)return;
 const regions=wildRegions(w),beasts=w.frontierHazards?.beasts??[],motions=w.events.filter(e=>e.wildlifeRoute);
 return regions.map(r=>({id:r.id,name:r.name,at:r.at,boxes:r.boxes,individuals:beasts.filter(b=>b.status==='alive'&&areaAt(regions,b.at)?.id===r.id).map(b=>({id:b.id,species:b.species})),
  recent:motions.filter(e=>e.wildlifeRoute!.fromRegion===r.id||e.wildlifeRoute!.toRegion===r.id).slice(-5).map(e=>({eventId:e.id,at:e.at,text:e.text})),
  incoming:beasts.filter(b=>b.status==='alive'&&b.regionalJourney?.site.regionId===r.id).map(b=>b.id)}));
}
