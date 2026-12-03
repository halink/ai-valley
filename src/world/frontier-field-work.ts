import {canSowField} from '../shared/parcel-leases.js';
import {recordDish} from './dish.js';
import {validMvpDishName} from './mvp-pantry.js';
import {CULTIVARS,cultivarKeys} from '../shared/mvp-agriculture.js';
import {seasonalDefinition} from '../shared/frontier-seasons.js';
import type {ProductionAction} from '../shared/production.js';
import type {World,Resident,FormalOpportunity} from '../shared/types.js';
import {roomLayout} from '../shared/rooms.js';
import {fieldCultivar,fieldWater} from './frontier-seasons.js';
import {calendar} from './time.js';
import {visibleOwnPlots} from './crop-observation.js';
import {findPath,same} from './navigation.js';
import {waterBuildingReason} from './water-supply.js';
import {emitEvent} from './events.js';
import {foodFlowInputs,recordFoodFlow} from './food-consumption-evidence.js';
import {noteFieldFoodWork} from './field-food-plan.js';

const hallId='frontier-hall';
export const seasonalWork=(a:ProductionAction)=>['collectCultivar','saveCultivar','cookCultivar'].includes(a.operation);
function key(r:Resident,id:string,generation:number){return JSON.stringify([r.id,id,generation]);}
export function seasonalWorkTarget(w:World,r:Resident,a:ProductionAction){
 const fail=(error:string)=>({target:r.at,duration:0,error});
 const c=fieldCultivar(a.cropId),s=w.frontierSeasons,b=w.buildings.find(b=>b.id===a.buildingId);
 if(!c||!s||!b||!b.condition||!r.knownBuildings.includes(b.id))return fail('需要已知且可用的田作工位');
 const kitchen=a.operation==='cookCultivar',error=waterBuildingReason(w,r,b.id,kitchen);
 if(error)return fail(error);
 const k=CULTIVARS[c];
 if(a.operation==='collectCultivar'){
  if(b.id!==hallId||!(k.seasons as readonly string[]).includes(calendar(w.minute).season))return fail('该批种源当前不在允许的播种窗口');
  const targets=a.fieldPlan;
  if(!targets?.length||targets.length>6||new Set(targets.map(t=>t.id)).size!==targets.length||!targets.some(t=>t.id===a.plotId))return fail('须指定本轮本人实际田地');
  for(const t of targets){
   const p=w.plots.find(p=>p.id===t.id);
   if(!p||p.ownerId!==r.id||!canSowField(w,p.id,r.id)||s.fields[p.id]?.generation!==t.generation||!!p.crop!==t.replace||w.industry?.trees.some(tree=>tree.plotId===p.id&&tree.status!=='cut')||findPath(w,b.door,p.at)===null)return fail('本轮田地、权属或路线已变化');
  }
  const selected=targets.find(t=>t.id===a.plotId)!;
  if((r.inventory[k.seed]??0)>=targets.length||Object.hasOwn(s.grants[c].claims,key(r,selected.id,s.fields[selected.id].harvestRound)))return fail('该田本轮已领或本人同种种子已足');
  return {target:b.door,duration:10};
 }
 const need=kitchen?2:1;
 if((r.inventory[k.root]??0)<need||kitchen&&(r.inventory.water??0)<1)return fail('本人携带的同种根菜或清水不足');
 return {target:b.door,duration:kitchen?20:30};
}

export function completeSeasonalWork(w:World,r:Resident,a:ProductionAction):string|null {
 const c=fieldCultivar(a.cropId)!,k=CULTIVARS[c],b=w.buildings.find(b=>b.id===a.buildingId)!;
 const station=a.operation==='cookCultivar'?'kitchen':'table',slot=roomLayout(w,b).slots.find(s=>s.key===station);
 if(!slot||r.inside!==b.id||!r.roomAt||!same(r.roomAt,slot.at)||!w.rooms?.claims.some(v=>v.buildingId===b.id&&v.key===station&&v.people.includes(r.id)))return '须真实到场并拥有该次使用工位';
 if(a.operation==='collectCultivar'){
  const g=w.frontierSeasons!.grants[c];if(g.stock<1)return '到场核实该批有限种源已领空';
  const t=a.fieldPlan!.find(t=>t.id===a.plotId)!;
  const event=emitEvent(w,{kind:'production',actors:[r.id],place:r.at,text:`${r.name}为本轮田地${a.plotId}领取1份${k.name}种，公共种源余${g.stock-1}份。`});
  g.claims[key(r,t.id,w.frontierSeasons!.fields[t.id].harvestRound)]=event.id;g.stock--;r.inventory[k.seed]=(r.inventory[k.seed]??0)+1;
  return null;
 }
 if(a.dishName!==undefined&&(a.operation!=='cookCultivar'||!validMvpDishName(a.dishName)))return '菜名须为1至24字的普通文字';
 const cooking=a.operation==='cookCultivar',cost=cooking?{[k.root]:2,water:1}:{[k.root]:1};
 const inputs=foodFlowInputs(w,'person:'+r.id,cost,1);
 r.inventory[k.root]!-=cooking?2:1;
 if(cooking)r.inventory.water!-=1;
 const output=cooking?{meal:1}:{[k.seed]:2};
 if(cooking)r.inventory.meal=(r.inventory.meal??0)+1;else r.inventory[k.seed]=(r.inventory[k.seed]??0)+2;
 const event=emitEvent(w,{kind:'production',actors:[r.id],place:r.at,text:cooking?`${r.name}用2份自有${k.name}和1份清水做好1份餐食。`:`${r.name}用1份自有${k.name}完成留种，得到2份同种种子。`});
 if(cooking){const name=a.dishName??k.name+'汤';event.text+=`这锅取名「${name}」。`;recordDish(w,r,event,name,1);}
 if(r.activity)recordFoodFlow(w,{type:'processed',action:cooking?'cook':'saveSeed',at:w.minute,residentId:r.id,eventId:event.id,planId:r.activity.planId,container:'person:'+r.id,definition:a.cropId!,inputs,output});
 noteFieldFoodWork(w,r,a,event);
 return null;
}

export function seasonalFarmChoices(w:World,r:Resident):FormalOpportunity[]{
 const s=w.frontierSeasons;if(!s)return [];
 const visible=visibleOwnPlots(w,r),out:FormalOpportunity[]=[];
 const add=(id:string,label:string,action:ProductionAction)=>out.push({id:'frontier.season.'+id,label,action});
 const b=w.buildings.find(b=>b.id===r.homeId&&r.knownBuildings.includes(b.id))??w.buildings.find(b=>b.id===hallId&&r.knownBuildings.includes(b.id));
 if(!b)return [];
 for(const c of cultivarKeys){
  const k=CULTIVARS[c],cropId=seasonalDefinition(c),base={type:'production' as const,cropId},seed=r.inventory[k.seed]??0,root=r.inventory[k.root]??0;
  if(root>=1)add('save.'+c,`在${b.name}桌台用1份自有${k.name}留2份同种种子（30分钟）`,{...base,operation:'saveCultivar',buildingId:b.id});
  if(root>=2&&(r.inventory.water??0)>0)add('cook.'+c,`在${b.name}厨房用2份${k.name}和1水制作1份餐食（20分钟，42营养，可填菜名dishName）`,{...base,operation:'cookCultivar',buildingId:b.id});
  if(!(k.seasons as readonly string[]).includes(calendar(w.minute).season))continue;
  const eligible=visible.filter(p=>canSowField(w,p.id,r.id)&&s.fields[p.id]&&!w.industry?.trees.some(t=>t.plotId===p.id&&t.status!=='cut')).slice(0,6);
  const empty=eligible.find(p=>!p.crop);
  if(seed>0&&empty)add('plant.'+empty.id,`播种1份本人${k.name}种，眼前田地有效水${fieldWater(s.fields[empty.id])}，按温水累计${k.days}个有效日成熟，收3份`,{...base,operation:'plantCrop',plotId:empty.id,fieldPlan:[{id:empty.id,generation:s.fields[empty.id].generation,replace:false}]});
  if(r.knownBuildings.includes(hallId)){
   for(const planned of [eligible.filter(p=>!p.crop),eligible].filter((p,i)=>p.length>seed&&(i===0||p.some(v=>v.crop)))){
    const t=planned.find(p=>!Object.hasOwn(s.grants[c].claims,key(r,p.id,s.fields[p.id].harvestRound)));if(!t)continue;
    const fieldPlan=planned.map(p=>({id:p.id,generation:s.fields[p.id].generation,replace:!!p.crop}));
    add('collect.'+t.id+'.'+fieldPlan.length,`已查看${planned.length}块自有田${fieldPlan.some(v=>v.replace)?'，确认原作物田也列入本轮替换计划，须另行清田':''}，去共屋尝试为${t.id}领1份${k.name}种（种源到场核实）`,{...base,operation:'collectCultivar',plotId:t.id,fieldPlan,buildingId:hallId});
   }
  }
 }
 const planted=visible.find(p=>fieldCultivar(p.crop?.definition));
 if(planted?.crop){
  const crop=planted.crop,c=fieldCultivar(crop.definition)!,water=fieldWater(s.fields[planted.id]);
  if(crop.growth<CULTIVARS[c].days&&(r.inventory.water??0)>0)out.push({id:'frontier.season.water.'+planted.id,label:`浇灌眼前${CULTIVARS[c].name}，有效水${water}，实际扣1水并加30`,action:{type:'water',plotId:planted.id,fieldGeneration:s.fields[planted.id].generation}});
  add('clear.'+planted.id,'明确放弃当前眼前作物并清田，耗时30分钟，无收成或退种',{type:'production',operation:'clearPlot',plotId:planted.id,fieldPlan:[{id:planted.id,generation:s.fields[planted.id].generation,replace:true}]});
 }
 return out;
}
