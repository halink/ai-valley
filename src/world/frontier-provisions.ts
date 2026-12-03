import type {Resident,World} from '../shared/types.js';
import type {FrontierSupply} from '../shared/frontier-seasons.js';
import {foodDailyNeed,foodLots,usableFoodNutrition} from './food-coverage.js';
import {frontierThirst} from './frontier-seasons.js';
import {calendar,DAY} from './time.js';

/** Own supplies only. The seasonal comparison deliberately assumes no unsecured future pickup or harvest. */
export function frontierProvisions(w:World,r:Resident):FrontierSupply|undefined {
 if(!w.frontierSeasons||r.status!=='alive'||r.residency==='outside')return;
 const date=calendar(w.minute),seasonal=date.season==='winter'||date.season==='autumn';
 // Through the end of winter, four ideal spring growth days plus two days for a late crop.
 const endWinter=(Math.floor(w.minute/(DAY*112))+1)*112*DAY;
 const windowDays=seasonal?(endWinter-w.minute)/DAY+6:2;
 const daily=foodDailyNeed(w,r),targetNutrition=1.2*daily*windowDays+(seasonal?2*daily:0);
 const end=w.minute+windowDays*DAY;
 const lots=foodLots(w,{containerId:'person:'+r.id,inventory:r.inventory},w.minute+5);
 // Map the two reserve days onto their lower daily rate. The same lot can meet demand only once, before its actual expiry.
 const budgetTime=(minute:number)=>minute<=end?minute:end+(seasonal?Math.min(minute-end,2*DAY)/1.2:0);
 const dated=lots.lots.map(l=>({...l,availableAt:budgetTime(l.availableAt),expiresAt:budgetTime(l.expiresAt)}));
 const availableNutrition=usableFoodNutrition(dated,1.2*daily/DAY,w.minute);
 const shortage=Math.max(0,targetNutrition-availableNutrition);
 const carriedSafe=r.inventory.water??0,bucketSafe=w.waterSupply?.vessels.filter(v=>v.ownerId===r.id&&!v.buildingId&&v.quality==='safe').reduce((n,v)=>n+v.amount,0)??0;
 const thirst=frontierThirst(w,r),minutesToDrink=thirst===undefined?null:Math.max(0,Math.ceil((50-thirst)*14.4));
 const note=`本人随身清水${carriedSafe}份、自有桶中安全水${bucketSafe}份。${minutesToDrink===null?'':minutesToDrink===0?'已达到可自行饮水的口渴程度。':`按常温还有约${minutesToDrink}分钟达到50点口渴。`}`
  +`${seasonal?'按今日至越冬后春播收成参考日':'按未来2日'}估算，${windowDays.toFixed(1)}天${seasonal?'另留2日口粮':''}，若没有新增供给，按1.2倍日需应备${targetNutrition.toFixed(1)}营养；已在本人手中、按保质期可计${availableNutrition.toFixed(1)}，缺${shortage.toFixed(1)}。${lots.unknown?'保质期不明的存货尚未计入。':''}井水余量须到场核实，田中作物、尚待领取和他人的物资另计。`;
 return {carriedSafe,bucketSafe,minutesToDrink,lowestWaterReserve:carriedSafe+bucketSafe<2,windowDays,targetNutrition,availableNutrition,shortage,seasonal,note};
}
