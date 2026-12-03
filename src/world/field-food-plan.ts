import {fieldFoodTermKeys,validFieldFoodTerm,type FieldFoodPlan} from '../shared/field-food-plan.js';
import {seasonalDefinition} from '../shared/frontier-seasons.js';
import {CULTIVARS,cultivarKeys} from '../shared/mvp-agriculture.js';
import {canSowField,leasedField} from '../shared/parcel-leases.js';
import type {ProductionAction} from '../shared/production.js';
import type {Action,FormalOpportunity,Plot,Resident,World,WorldEvent} from '../shared/types.js';
import {cropObservation,visibleOwnPlots} from './crop-observation.js';
import {emitEvent} from './events.js';
import {fieldCultivar} from './frontier-seasons.js';
import {same} from './navigation.js';
import {DAY,calendar,knownAgeYears} from './time.js';

const day=(w:World)=>Math.floor(w.minute/DAY);
const capable=(w:World,r:Resident)=>r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??0)>=18;
const activePlan=(w:World,id:string)=>{const p=w.production?.fieldFoodPlans?.[id];return p?.status==='active'?p:undefined;};
function field(w:World,id:string,plot:Plot){
 return plot.ownerId===id&&!!w.frontierSeasons?.fields[plot.id]&&canSowField(w,plot.id,id)&&
  !w.industry?.trees.some(t=>t.plotId===plot.id&&t.status!=='cut');
}
function originalField(w:World,p:FieldFoodPlan){
 return w.plots.find(plot=>plot.id===p.plotId&&same(plot.at,p.at)&&field(w,p.ownerId,plot)&&(leasedField(w,plot.id)?.id??null)===p.leaseId);
}
const harvestedSincePlanning=(w:World,p:FieldFoodPlan)=>(w.frontierSeasons?.fields[p.plotId]?.harvestRound??0)>p.initialHarvestRound;
function note(w:World,r:Resident,p:FieldFoodPlan,text:string){
 return emitEvent(w,{kind:'production',actors:[r.id],witnesses:[r.id],place:{...r.at},text:`田作安排 ${p.id} · ${text}`});
}
export const isFieldFoodCancellation=(a:Action):a is ProductionAction&{operation:'cancelFieldFood'}=>a.type==='production'&&a.operation==='cancelFieldFood';

export function fieldFoodPlanTarget(w:World,r:Resident,a:ProductionAction):{target:Plot['at'];duration:number;error?:string}{
 const fail=(error:string)=>({target:{...r.at},duration:0,error});
 const terms=a.fieldFoodTerms,plan=activePlan(w,r.id);
 if(!w.production||!w.frontierSeasons||!capable(w,r))return fail('须由本谷本人具有决定能力时亲自登记');
 if(plan||a.fieldFoodPlanId!==undefined||!terms||!fieldFoodTermKeys.every(k=>validFieldFoodTerm(k,terms[k]))||!fieldCultivar(a.cropId))return fail('请先结束本人原安排并明确种数、料理批数与起止日');
 const plot=visibleOwnPlots(w,r).find(p=>p.id===a.plotId&&field(w,r.id,p));
 const bound=a.fieldPlan?.[0];
 if(!plot||a.fieldPlan?.length!==1||bound?.id!==plot.id||bound.generation!==w.frontierSeasons.fields[plot.id].generation||bound.replace!==!!plot.crop)return fail('须亲见仍有本人播种权的原田，田况变更后请重新看田');
 return {target:{...plot.at},duration:2};
}
export function completeFieldFoodPlan(w:World,r:Resident,a:ProductionAction){
 const actual=fieldFoodPlanTarget(w,r,a);
 if(actual.error)return actual.error;
 if(r.inside||!same(r.at,actual.target)||r.activity?.action!==a||r.activity.remaining>1e-8)return '须本人实际走到原田完成登记';
 const plot=w.plots.find(p=>p.id===a.plotId)!;
 const terms=a.fieldFoodTerms!,seed=fieldCultivar(a.cropId)!,meal=fieldCultivar(plot.crop?.definition)??seed;
 const plans=w.production!.fieldFoodPlans??={},startsDay=day(w)+terms.startInDays;
 const p:FieldFoodPlan={id:`field-food:${w.revision+1}`,ownerId:r.id,plotId:plot.id,at:{...plot.at},leaseId:leasedField(w,plot.id)?.id??null,
  seed,meal,seedCount:terms.seedCount,mealBatches:terms.mealBatches,createdAt:w.minute,startsDay,endsDay:startsDay+terms.days,
  initialHarvestRound:w.frontierSeasons!.fields[plot.id].harvestRound,status:'active',mealsMade:0};
 plans[r.id]=p;
 note(w,r,p,`${r.name}在原田(${plot.at.x},${plot.at.y})写下第${p.startsDay+1}日至第${p.endsDay}日的安排，目标是播种前备${p.seedCount}份${CULTIVARS[p.seed].name}种，并用本人${CULTIVARS[p.meal].name}分${p.mealBatches}次做料理。每次仍由本人另行选择。`);
 return null;
}
export function cancelFieldFoodPlan(w:World,r:Resident,a:ProductionAction):string|null {
 const p=activePlan(w,r.id);
 if(!p||p.id!==a.fieldFoodPlanId||!capable(w,r))return '须由原本人撤销当前这份田作安排';
 p.status='cancelled';p.endedAt=w.minute;
 note(w,r,p,`${r.name}自行取消往后的田作安排。`);
 return null;
}
export function advanceFieldFoodPlans(w:World){
 for(const p of Object.values(w.production?.fieldFoodPlans??{})){
  if(p.status!=='active')continue;
  if(!originalField(w,p))p.status='lostField';
  else if(day(w)>=p.endsDay)p.status='expired';
  else continue;
  p.endedAt=w.minute;
  const r=w.residents.find(v=>v.id===p.ownerId);
  if(r?.status==='alive'&&r.residency!=='outside'){
   note(w,r,p,`${r.name}的原安排${p.status==='lostField'?'已失去原田的播种权或原地已不可作为作物田':'到了登记的最后一日之后'}，后续按本人现有选择办理。`);
   r.revision++;
  }
 }
}

type Route=(w:World,r:Resident,a:ProductionAction)=>{error?:string};
export function fieldFoodPlanChoices(w:World,r:Resident,route:Route):FormalOpportunity[]{
 const s=w.frontierSeasons;if(!s||!w.production||!capable(w,r))return [];
 const visible=visibleOwnPlots(w,r),choices:FormalOpportunity[]=[];
 const add=(operation:string,label:string,action:Action)=>choices.push({id:'field.food.'+operation,label,action});
 const current=activePlan(w,r.id);
 if(!current){
  const fields=visible.filter(p=>field(w,r.id,p));
  if(!fields.length)return [];
  const plot=fields[Math.floor(w.minute/15)%fields.length];
  const observedMeal=fieldCultivar(plot.crop?.definition);
  for(const seed of cultivarKeys){
   const cropId=seasonalDefinition(seed);
   const action:ProductionAction={type:'production',operation:'planFieldFood',plotId:plot.id,cropId,
    fieldPlan:[{id:plot.id,generation:s.fields[plot.id].generation,replace:!!plot.crop}],fieldFoodTerms:{startInDays:1,days:4,seedCount:2,mealBatches:1}};
   add('plan.'+seed,`到眼前田(${plot.at.x},${plot.at.y})写本人安排，备种品种${CULTIVARS[seed].name}，料理用${CULTIVARS[observedMeal??seed].name}。可填startInDays、days（各1–7）、seedCount（1–6，播种前总数）、mealBatches（1–3）。默认明日起四日，备种2、料理1批，劳动逐次另选`,action);
  }
  return choices;
 }
 const p=current,plot=originalField(w,p),begin=day(w);
 add('cancel',`撤销本人第${p.startsDay+1}日至第${p.endsDay}日的${CULTIVARS[p.seed].name}备种、料理安排`,{type:'production',operation:'cancelFieldFood',fieldFoodPlanId:p.id});
 if(!plot||begin>=p.endsDay)return choices;
 const base={type:'production' as const,fieldFoodPlanId:p.id},seed=CULTIVARS[p.seed];
 const stock=r.inventory[seed.seed]??0;
 const building=w.buildings.find(b=>b.id===r.homeId&&r.knownBuildings.includes(b.id))??w.buildings.find(b=>b.id==='frontier-hall'&&r.knownBuildings.includes(b.id));
 const suggest=(op:string,label:string,a:ProductionAction)=>{if(!route(w,r,a).error)add(op,label,a);};
 if(p.plantedAt===undefined&&visible.includes(plot)&&cropObservation(w,plot).stage==='mature'){
  add('harvest','眼前原田的上一茬已熟，可先亲手收下，再分别安排备种、下一茬和料理',{type:'harvest',plotId:plot.id,fieldGeneration:s.fields[plot.id].generation});
 }
 if(p.plantedAt===undefined&&stock<p.seedCount&&building&&(begin>=p.startsDay||harvestedSincePlanning(w,p))){
  suggest('save',`按本人的安排去${building.name}桌台用1份本人${seed.name}实际留种，现有${stock}份同种种，目标${p.seedCount}份`,
   {...base,operation:'saveCultivar',cropId:seasonalDefinition(p.seed),buildingId:building.id});
 }
 if(begin<p.startsDay)return choices;
 if(p.plantedAt===undefined&&stock>=p.seedCount&&!plot.crop&&visible.includes(plot)&&(seed.seasons as readonly string[]).includes(calendar(w.minute).season)){
  suggest('sow',`按本人的安排在已亲见的原田(${plot.at.x},${plot.at.y})实际播种1份${seed.name}种`,
   {...base,operation:'plantCrop',cropId:seasonalDefinition(p.seed),plotId:plot.id,fieldPlan:[{id:plot.id,generation:s.fields[plot.id].generation,replace:false}]});
 }
 if(p.mealsMade<p.mealBatches&&building){
  suggest('cook',`按本人的安排在${building.name}厨房用本人2份${CULTIVARS[p.meal].name}和1水做1批料理，已做${p.mealsMade}/${p.mealBatches}批`,
   {...base,operation:'cookCultivar',cropId:seasonalDefinition(p.meal),buildingId:building.id});
 }
 return choices;
}
/** Award progress only after the original action actually settled. The plan never authorizes or cancels work. */
export function noteFieldFoodWork(w:World,r:Resident,a:ProductionAction,event:WorldEvent){
 if(!a.fieldFoodPlanId||r.activity?.action!==a||r.activity.remaining>1e-8)return;
 const p=activePlan(w,r.id),today=day(w);
 if(!p||p.id!==a.fieldFoodPlanId||!originalField(w,p)||today>=p.endsDay||
    today<p.startsDay&&!(a.operation==='saveCultivar'&&harvestedSincePlanning(w,p)))return;
 if(a.operation==='plantCrop'&&p.plantedAt===undefined&&a.plotId===p.plotId&&fieldCultivar(a.cropId)===p.seed)p.plantedAt=w.minute;
 else if(a.operation==='cookCultivar'&&p.mealsMade<p.mealBatches&&fieldCultivar(a.cropId)===p.meal)p.mealsMade++;
 else if(a.operation!=='saveCultivar'||fieldCultivar(a.cropId)!==p.seed)return;
 p.lastWorkEventId=event.id;
 if(p.plantedAt!==undefined&&p.mealsMade===p.mealBatches){
  p.status='completed';p.endedAt=w.minute;
  note(w,r,p,`${r.name}已亲手在原田播种，并完成${p.mealsMade}次登记的料理。`);
 }
}
