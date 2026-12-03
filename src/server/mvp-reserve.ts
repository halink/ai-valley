import {ordinaryHallKnowledge} from '../world/mvp-hall-knowledge.js';
import {goods,itemKeys,itemLabels} from '../shared/items.js';
import type {PhysiologyRules} from '../shared/physiology.js';
import type {Resident,World} from '../shared/types.js';
import {visibleOwnPlots,cropObservation} from '../world/crop-observation.js';
import {foodValue} from '../world/food.js';
import {mvpThirst} from '../world/mvp-drinking.js';
import {physiology} from '../world/physiology.js';
import {calendar,DAY} from '../world/time.js';

type RecentSupplyUse={start:number;end:number;drink:number;irrigation:number;cooking:number;woodcraft:number;lastWood?:{at:number;quantity:number};lastRepair?:{at:number;quantity:number}};
export interface MvpReserveFacts{
 recentUse?:RecentSupplyUse;
 food:{nutrition:number;dailyDemand:number;hunger:number;daysAfterHunger:number|null;meals:number;turnip:number;portions:Array<{name:string;nutrition:number}>};
 body:{energy:number;health:number;rules:Pick<PhysiologyRules,'hungerPerMinute'|'energyPerMinute'|'hungerDanger'|'hungerHealthDrain'|'energyDanger'|'energyHealthDrain'|'sleepEnergy'|'sleepFedThreshold'|'sleepHealth'>};
 water:{stock:number;thirst:number|null;dailyDrinkNeed:number;drinkNeedNow:number;observedWateringNeed:number};
 seeds:{stock:number;ownedPlots:number;observedEmpty:number;observedOccupied:number;unknownPlots:number;seedPerPlot:number;fullCycleSeeds:number;fullCycles:number|null;emptyObservedDeficit:number;nextRoundShortfall:number};
 harvest:{readyPlots:number;minGrowthDays:number|null;minDaysSource:'growing'|'newSowing'|null;canSowNow:boolean|null};
}

/** The working ledger can be partial. A missing receipt never establishes zero consumption. */
function recentSupplyUse(w:World,r:Resident):RecentSupplyUse {
 const result:RecentSupplyUse={start:Math.max(0,w.minute-DAY),end:w.minute,drink:0,irrigation:0,cooking:0,woodcraft:0};
 for(let i=w.events.length-1;i>=0;i--){
  const e=w.events[i];
  if(e.at<result.start)break;
  if(e.at>w.minute||e.observerOnly||e.actors.length!==1||e.actors[0]!==r.id||!e.witnesses.includes(r.id))continue;
  if(e.kind==='production'){
   const used=e.mvpDish?.ingredients.water??(e.mvpMeal?.kind==='cooked'?e.mvpMeal.water:undefined);
   if(used!==undefined&&Number.isSafeInteger(used)&&used>0)result.cooking+=used;
   const wood=e.mvpWoodcraft?.woodUsed;
   if(wood!==undefined&&Number.isSafeInteger(wood)&&wood>0){result.woodcraft+=wood;result.lastRepair??={at:e.at,quantity:wood};}
  }else if(e.kind==='action'&&e.text.startsWith(r.name)){
   const suffix=e.text.slice(r.name.length);
   const gathered=/^采集了 ([1-9]\d*) 份木材。$/.exec(suffix);
   if(gathered&&Number.isSafeInteger(Number(gathered[1])))result.lastWood??={at:e.at,quantity:Number(gathered[1])};
   if(/^自行饮用1份随身清水，库存实际扣减1份，口渴从\d+(?:\.\d+)?降至\d+(?:\.\d+)?；MVP未启用缺水伤害。$/.test(suffix))result.drink++;
   else if(/^为田里的[^。]+浇了水。$/.test(suffix)||e.basinField?.operation==='irrigate'&&e.basinField.ok)result.irrigation++;
  }
 }
 return result;
}

export function recentSupplyNote(f:MvpReserveFacts):string {
 const use=f.recentUse;if(!use)return '';
 const amount=(n:number)=>n>0?`已留存${n}份的用量凭据`:'未见用量凭据';
 return `本人自游戏第${Math.floor(use.start)}至${Math.floor(use.end)}分钟留存的消耗记录：饮水${amount(use.drink)}，浇田用水${amount(use.irrigation)}，烹饪用水${amount(use.cooking)}，修缮用木${amount(use.woodcraft)}。其余用量未知。${use.lastWood?`本时段最近一次采木在第${use.lastWood.at}分钟取得${use.lastWood.quantity}份。`:''}${use.lastRepair?`本时段最近一次修理在第${use.lastRepair.at}分钟消耗${use.lastRepair.quantity}份木材。`:''}`;
}

/** Read-only arithmetic, not a stock target or policy. Ownership supplies the
 * field addresses/count, not live status. Harvest estimates use only fields
 * the resident can inspect now and conditional eligible growth days. */
export function mvpReserveFacts(w:World,r:Resident):MvpReserveFacts{
 const quantity=(item:keyof typeof goods)=>Math.max(0,Math.floor(r.inventory[item]??0));
 const {hungerPerMinute,energyPerMinute,hungerDanger,hungerHealthDrain,energyDanger,energyHealthDrain,sleepEnergy,sleepFedThreshold,sleepHealth}=physiology(w,r),rate=hungerPerMinute;
 if(typeof rate!=='number'||!Number.isFinite(rate)||rate<0)throw Error('mvp_buffer_invalid_demand');
 const edible=itemKeys.filter(item=>goods[item].food>0&&quantity(item)>0),container='person:'+r.id;
 const dailyDemand=rate*DAY,nutrition=edible.reduce((sum,item)=>sum+foodValue(w,container,item,quantity(item)),0);
 if(!Number.isFinite(nutrition)||!Number.isFinite(dailyDemand))throw Error('mvp_buffer_overflow');
 const ownsOuterField=w.mvpBasin?.farm?.seen[r.id]?.ownerId===r.id;
 const ownedPlots=w.plots.filter(p=>p.ownerId===r.id).length+(ownsOuterField?1:0),visible=visibleOwnPlots(w,r);
 const observedEmpty=visible.filter(p=>!p.crop).length,observedOccupied=visible.length-observedEmpty,unknownPlots=ownedPlots-visible.length;
 const definition=w.definitions[w.activeDefinitions['crop/turnip']??'crop/turnip@1'],rawSeedCost=definition?.cost?.seed;
 const seedPerPlot=typeof rawSeedCost==='number'&&Number.isSafeInteger(rawSeedCost)&&rawSeedCost>0?rawSeedCost:1;
 const stock=quantity('seed'),fullCycleSeeds=ownedPlots*seedPerPlot;
 const seasons=definition?.data.seasons,canSowNow=Array.isArray(seasons)?seasons.includes(calendar(w.minute).season):null;
 let readyPlots=0,minGrowthDays:number|null=null,minDaysSource:'growing'|'newSowing'|null=null,observedWateringNeed=0;
 for(const plot of visible){
  const observed=cropObservation(w,plot);
  if(!plot.crop)continue;
  if(observed.stage==='mature'){readyPlots++;minGrowthDays=0;minDaysSource='growing';continue;}
  if(observed.stage!=='growing'||observed.growthSystem==='climate')continue;
  // Only a legacy visible crop on the current land is a defensible estimate;
  // rain, future water availability and out-of-season calendar time remain unknown.
  if(observed.inSeason===true&&observed.wateredToday===false&&!(observed.legacyRainDay??observed.rainingNow))observedWateringNeed++;
  const remaining=Number(w.definitions[plot.crop.definition]?.data.growthDays)-plot.crop.growth;
  if(Number.isFinite(remaining)&&remaining>0&&(minGrowthDays===null||Math.ceil(remaining)<minGrowthDays)){minGrowthDays=Math.ceil(remaining);minDaysSource='growing';}
 }
 const newCropDays=Number(definition?.data.growthDays);
 if(observedEmpty&&canSowNow&&stock>=seedPerPlot&&Number.isFinite(newCropDays)&&newCropDays>0&&(minGrowthDays===null||Math.ceil(newCropDays)<minGrowthDays)){
  minGrowthDays=Math.ceil(newCropDays);minDaysSource='newSowing';
 }
 const thirst=mvpThirst(w,r)??null,dailyDrinkNeed=thirst===null?0:DAY/720;
 return {
  ...(ordinaryHallKnowledge(w)?{recentUse:recentSupplyUse(w,r)}:{}),
  food:{nutrition,dailyDemand,hunger:r.hunger,daysAfterHunger:dailyDemand>0?Math.max(0,nutrition-r.hunger)/dailyDemand:null,meals:quantity('meal'),turnip:quantity('turnip'),portions:edible.map(item=>({name:itemLabels[item],nutrition:foodValue(w,container,item)}))},
  body:{energy:r.energy,health:r.health,rules:{hungerPerMinute,energyPerMinute,hungerDanger,hungerHealthDrain,energyDanger,energyHealthDrain,sleepEnergy,sleepFedThreshold,sleepHealth}},
  water:{stock:quantity('water'),thirst,dailyDrinkNeed,drinkNeedNow:thirst===null?0:Math.floor(thirst/50),observedWateringNeed},
  seeds:{stock,ownedPlots,observedEmpty,observedOccupied,unknownPlots,seedPerPlot,fullCycleSeeds,fullCycles:fullCycleSeeds>0?Math.floor(stock/fullCycleSeeds):null,emptyObservedDeficit:Math.max(0,observedEmpty*seedPerPlot-stock),nextRoundShortfall:Math.max(0,fullCycleSeeds-Math.max(0,stock-observedEmpty*seedPerPlot))},
  harvest:{readyPlots,minGrowthDays,minDaysSource,canSowNow},
 };
}

/** Personal, conditional physical estimates. No action is selected, hidden,
 * or scored by this description; plans may change every one of these rates. */
export function mvpBodyNote(f:MvpReserveFacts):string{
 const {energy,health,rules:r}=f.body,hunger=f.food.hunger;
 const fmt=(v:number)=>Number(v.toFixed(2));
 const hungerLoss=hunger>r.hungerDanger?r.hungerHealthDrain:0,energyLoss=energy<r.energyDanger?r.energyHealthDrain:0;
 const loss=hungerLoss+energyLoss;
 const estimate=(value:number,rate:number,direction:'higher'|'lower',threshold:number)=>{
  const gap=direction==='higher'?threshold-value:value-threshold;
  return gap<=0?'已在阈值附近或以内':rate>0?`若保持这一变化约${fmt(gap/rate/60)}小时到阈值`:'按当前速率不会到达阈值';
 };
 return `本人身体知识（游戏时间，实际结算）：饥饿${fmt(hunger)}、体力${fmt(energy)}、健康${fmt(health)}。不进食时每小时饥饿增加${fmt(r.hungerPerMinute*60)}；清醒时每小时体力减少${fmt(r.energyPerMinute*60)}，采集等可能额外耗力。原地停留、桌边歇坐、等候和走路都不是睡眠，不会恢复体力；在实际床位睡着后，每小时体力增加${fmt(r.sleepEnergy*60)}，上限100。睡着时饥饿仍会增加，只有睡眠且当时饥饿低于${r.sleepFedThreshold}才每小时恢复${fmt(r.sleepHealth*60)}点健康。饥饿超过${r.hungerDanger}时每小时损失${fmt(r.hungerHealthDrain*60)}点健康（${estimate(hunger,r.hungerPerMinute,'higher',r.hungerDanger)}）；体力低于${r.energyDanger}时每小时损失${fmt(r.energyHealthDrain*60)}点健康（${estimate(energy,r.energyPerMinute,'lower',r.energyDanger)}）；两项可叠加。${loss>0?`按眼下危险状况每小时基础损失约${fmt(loss*60)}健康，若状况不改变且无恢复、临时保护或干预，约${fmt(health/loss/60)}小时会耗尽健康。`:'此刻未触发这两种健康损耗。'}吃一份自有食物耗时5分钟，实际吃下才按营养值缓解饥饿（最低为0），不会立即恢复健康；采集、领用、做饭均不等于进食。水和种子不提供营养。上述后果是判断信息，不规定你选哪项行动。`;
}

export function mvpReserveNote(f:MvpReserveFacts):string{
 const fmt=(n:number)=>Number(n.toFixed(1));
 const {food,seeds,water,harvest}=f;
 const coverage=food.daysAfterHunger===null?'日消耗未知':`解当前饥饿后约够${fmt(food.daysAfterHunger)}天（只按营养估算，实际吃整份食物及烹饪会有损耗）`;
 const crops=harvest.readyPlots>0?`本人亲见${harvest.readyPlots}块已成熟，可自行决定收获`:harvest.minGrowthDays===null?'本人未见可估算的近期收获':`亲见${harvest.minDaysSource==='newSowing'?'空田可尝试播种':'已种作物'}，若后续生长条件都满足，最少还需${harvest.minGrowthDays}个生长日才可收获`;
 const next=seeds.ownedPlots>0?`每块每轮需${seeds.seedPerPlot}种子，全田一轮${seeds.fullCycleSeeds}份；现持${seeds.stock}份，足够${seeds.fullCycles}个完整全田播种轮次。可见空田补种缺${seeds.emptyObservedDeficit}份，若先补种这些空田，下个完整播种轮次还缺${seeds.nextRoundShortfall}份`: `现持${seeds.stock}份种子，当前没有本人田地`;
 const covered=seeds.ownedPlots>0&&seeds.emptyObservedDeficit===0&&seeds.nextRoundShortfall===0?'就亲见空田与下一完整播种轮次计算，现有种子足够。':'';
 const waterDays=water.dailyDrinkNeed>0?Math.max(0,water.stock-water.drinkNeedNow)/water.dailyDrinkNeed:null;
 return `本人储备账：现有食物共${fmt(food.nutrition)}营养点（餐食${food.meals}份、可吃根菜${food.turnip}份在内），每日饥饿增长约${fmt(food.dailyDemand)}点，当前饥饿${fmt(food.hunger)}点，${coverage}。${food.portions.length?`随身食物实际吃一份减少饥饿：${food.portions.map(p=>`${p.name}${fmt(p.nutrition)}点`).join('、')}。`:'随身没有食物。'}本人田共${seeds.ownedPlots}块，只看到空田${seeds.observedEmpty}、已有作物${seeds.observedOccupied}，其余${seeds.unknownPlots}块田况未知；${next}。${covered}${crops}，${harvest.canSowNow===false?'当前季节不可新播普通芜菁；':''}未来天气、浇水、收成和未见田况均未保证。${water.thirst===null?'':`随身清水${water.stock}份，每日口渴增长量约相当于${water.dailyDrinkNeed}份清水，当前口渴已累积${water.drinkNeedNow}个可饮用的50点份额；${waterDays===null?'':`仅扣除当前可饮用份额后按本人饮水算约${fmt(waterDays)}天，未计算农事和其他用水。`}亲见${water.observedWateringNeed}块在季未成熟田尚未满足今日旧制用水条件。`}每留种1份消耗1份根菜（${goods.turnip.food}营养点）及30分钟，得到2份种子。领取、留种与经营的数量和时机仍由本人决定；储备数字不是配额或上限。`;
}
