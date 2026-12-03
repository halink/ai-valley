import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import {ageAllowsAction} from '../world/family.js';
import {residentFoodCoverage} from '../world/food-coverage.js';
import {frontierProvisions} from '../world/frontier-provisions.js';
import {springApproachPath} from '../world/spring-observation.js';
import {berryApproachPath} from '../world/berry-observation.js';
import {findPath} from '../world/navigation.js';
import {foodSourceClueOpportunities} from './food-source-clues.js';
import {foodSourceOpportunities} from './food-source-opportunities.js';
import {waterSourceOpportunities} from './water-source-opportunities.js';
import {publicJournalText} from './journal-chronicle.js';

export function townSupplies(w:World,r:Resident) {
 if(!w.frontierSeasons||r.residency==='outside'||r.status!=='alive')return null;
 const food=residentFoodCoverage(w,r),supply=frontierProvisions(w,r)!;
 const routes:Array<{label:string;at:Vec;detail:string}>=[];
 for(const stock of food.alternatives??[]){
  routes.push({label:publicJournalText(stock.label),at:stock.at,detail:`单独去取约 ${Math.ceil(stock.minutes)} 游戏分钟。到达时尚存的原批次共 ${stock.nutrition.toFixed(1)} 营养。`});
 }
 function direction(option:FormalOpportunity) {
  const a=option.action;
  if(!ageAllowsAction(w,r,a))return;
  const source=a.type==='gather'?w.resources.find(s=>s.id===a.resourceId):null;
  const at=a.type==='move'?a.to:source?.at;
  if(!at)return;
  const path=source?.kind==='spring'?springApproachPath(w,r.at,source):source?.kind==='bush'?berryApproachPath(w,r.at,source):findPath(w,r.at,at);
  const name=source?.kind==='spring'?'亲见清水':source?.kind==='bush'?'亲见浆果':option.id.includes('water')||option.id==='move.known-spring'?'取水旧址':'浆果线索';
  const route=path===null?'当前陆路不通':`从当前户外坐标步行 ${path.length} 格，室内出门和现场工时另计`;
  routes.push({label:`${name}（${at.x},${at.y}）`,at:{...at},detail:publicJournalText(option.label)+'。'+route+'。'});
 }
 for(const option of [...foodSourceOpportunities(w,r),...foodSourceClueOpportunities(w,r),...waterSourceOpportunities(w,r)])direction(option);
 return {at:w.minute,days:food.days,needsCare:food.needsCare||!!food.accessBlocked,carried:food.carriedNutrition,
  stops:food.stops?.map(s=>({...s,label:publicJournalText(s.label)}))??[],carriedWater:supply.carriedSafe,bucketWater:supply.bucketSafe,
  seasonNote:supply.note,routes};
}
