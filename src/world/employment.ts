import {activeBusinessRelocation} from '../shared/business-relocation.js';
import {premisesBusinessRight,premisesWorkReason} from '../shared/premises.js';
import {hasReceipt} from './receipts.js';
import {occupiesKitchen} from '../shared/rooms.js';
import {markPromiseEnd} from './known-promises.js';
import {industryRecipe,bindRecipeSnapshot} from './industry-definitions.js';
import {promisedEmploymentRecipe,isolateEmploymentBatch,employmentBatchIntact} from './employment-recipes.js';
import {estateStock,estateBuildingLocation} from './estate-custody.js';
import {foodTransaction} from './food.js';
import {craftFoodFlowInputs,recordFoodFlow,finishFoodFlowAction} from './food-consumption-evidence.js';
import {educationConflict} from './education.js';
import type {Building,Inventory,Resident,Vec,World} from '../shared/types.js';
import type {CraftRecipe} from '../shared/industry.js';
import type {Business} from '../shared/economy.js';
import type {EmploymentAction,EmploymentContract,EmploymentPost,EmploymentShiftChange,EmploymentShiftHours,EmploymentTerms} from '../shared/employment.js';
import {dailyEmploymentCap,employmentTermsOn} from '../shared/employment.js';
import {accountBalance,initializeEconomy,moveCoins} from './economy.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance,findPath,same} from './navigation.js';
import {ageYears,DAY} from './time.js';

export const employmentRoles={cook:'餐食制作',seedkeeper:'留种加工',carpenter:'木工加工',smith:'铁锭冶炼',miller:'谷物制面包',dairyworker:'乳品加工',weaver:'纺织加工',preserver:'罐藏加工',herbalist:'照护用品配制'};
const roleRecipes={carpenter:'plank',smith:'bar',miller:'bread',dairyworker:'cheese',weaver:'cloth',preserver:'preserve',herbalist:'medicine'};
function jobRecipe(w:World,role:EmploymentTerms['role'],legacy=false):CraftRecipe|undefined {if(role==='seedkeeper')return {id:'employment-seed',name:'留种加工',input:{turnip:1},output:{seed:2},minutes:15,station:null,skill:'farming',minimum:0};if(role==='cook'){const key=legacy?'recipe/meal@1':w.activeDefinitions['recipe/meal']??'recipe/meal@1',d=w.definitions[key];return d?{id:'employment-cook',name:'餐食制作',input:structuredClone(d.cost??{}),output:{meal:Number(d.data.yield)},minutes:d.minutes??20,station:null,skill:'farming',minimum:0}:undefined;}const id=roleRecipes[role as keyof typeof roleRecipes];return id?industryRecipe(w,id,legacy?'recipe/industry/'+id+'@1':undefined)?.recipe:undefined;}
function qualified(w:World,r:Resident,t:EmploymentTerms,buildingId:string,recipe=jobRecipe(w,t.role)){return !recipe||(r.skills[recipe.skill]>=recipe.minimum&&(!recipe.station||w.industry?.stations.some(s=>s.buildingId===buildingId&&s.kind===recipe.station&&!(s.removalWorked!>0))));}

const whole=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const capable=(w:World,r:Resident)=>r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18;
const local=(r:Resident,b:Building)=>distance(r.at,b.door)<=8&&(r.inside===null||r.inside===b.id);
const has=(bag:Inventory,cost:Inventory)=>Object.entries(cost).every(([key,n])=>(bag[key as keyof Inventory]??0)>=n!);
function add(bag:Inventory,cost:Inventory,sign=1){for(const [key,n]of Object.entries(cost))bag[key as keyof Inventory]=(bag[key as keyof Inventory]??0)+sign*n!;}
function business(w:World,id:string):Business|undefined{return w.economy?.businesses.find(b=>b.id===id);}
function site(w:World,id:string):Building|undefined{return w.buildings.find(b=>b.id===id);}
function operating(w:World,b:Business|undefined,at=w.minute):b is Business {
 if(!b||b.closedAt!==null)return false;
 const owner=w.residents.find(p=>p.id===b.ownerId),place=site(w,b.buildingId);
 return !!owner&&capable(w,owner)&&!!place&&premisesBusinessRight(w,owner.id,place,at)&&place.condition>0;
}
function termsError(t:EmploymentTerms|undefined):string|null {
 if(!t||!Object.hasOwn(employmentRoles,t.role)||!whole(t.wage,1,100)||!whole(t.days,2,28)
   ||!whole(t.startMinute,360,1200)||!whole(t.durationMinutes,30,240)||t.startMinute+t.durationMinutes>1380)return '岗位、工资、开班时间、工时或期限无效';
 if(t.pieceLimit!==undefined&&!whole(t.pieceLimit,1,8))return '计件岗位每天限结算1至8批';
 return null;
}
function pieceShiftError(t:EmploymentTerms,recipe:CraftRecipe|undefined):string|null {
 return t.pieceLimit!==undefined&&(!recipe||!(recipe.minutes>0)||recipe.minutes*t.pieceLimit>t.durationMinutes)?'实际工序和每日计件上限须能在所约班次内完成':null;
}
export function employmentTermsLabel(t:EmploymentTerms):string {
 const time=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 const pay=t.pieceLimit!==undefined?`每批实际完成并入店付${t.wage}钱，每日最多${t.pieceLimit}批，最多${dailyEmploymentCap(t)}钱`:`足班日薪${t.wage}钱，不足班按实际工作分钟比例结算取整`;
 return `${employmentRoles[t.role]}，每天${time(t.startMinute)}—${time(t.startMinute+t.durationMinutes)}，连续${t.days}日；${pay}`;
}
export function employmentShiftLabel(t:EmploymentShiftHours):string {
 const time=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 return `${time(t.startMinute)}—${time(t.startMinute+t.durationMinutes)}（${t.durationMinutes}分钟）`;
}
export function initializeEmployment(w:World):void {
 if(w.mode!=='formal')return;initializeEconomy(w);
 w.employment??={posts:[],contracts:[],nextSerial:1,totals:{paid:0,worked:0,produced:0,hired:0}};
 for(const c of w.employment.posts)restoreRecipe(w,c);
 for(const c of w.employment.contracts){
  isolateEmploymentBatch(c);
  // The recruiting snapshot is independent evidence only for this exact promise.
  const p=w.employment.posts.find(p=>p.id===c.postId&&p.businessId===c.businessId&&p.employerId===c.employerId&&JSON.stringify(p.terms)===JSON.stringify(c.terms));
  restoreRecipe(w,c,p);
 }
}
function restoreRecipe(w:World,c:EmploymentPost|EmploymentContract,post?:EmploymentPost):void {
 if(!c.recipeDefinition&&post){const recipe=promisedEmploymentRecipe(w,post);if(recipe){c.recipe=structuredClone(recipe);c.recipeDefinition=post.recipeDefinition??bindRecipeSnapshot(w,recipe);}}
 // Saves predating recipe snapshots used the original version, not today's active content.
 if(!c.recipe&&!c.recipeDefinition)c.recipe=jobRecipe(w,c.terms.role,true);
 const recipe=promisedEmploymentRecipe(w,c);if(!recipe)return;
 if(JSON.stringify(c.recipe)!==JSON.stringify(recipe))c.recipe=structuredClone(recipe);
 c.recipeDefinition??=bindRecipeSnapshot(w,recipe);
}
function announce(w:World,buildingId:string,text:string,actors:string[]=[]){
 const place=site(w,buildingId);if(place)return emitEvent(w,{kind:'trade',actors,place:{...place.door},text});
}
function shiftEvent(w:World,c:EmploymentContract,change:EmploymentShiftChange,actor:Resident,text:string){
 const event=announce(w,c.buildingId,text,[actor.id,actor.id===c.employerId?c.workerId:c.employerId]);if(event)change.eventIds.push(event.id);
}
function expireShiftOffer(w:World,c:EmploymentContract){
 const change=c.shiftChanges?.at(-1);if(change?.status!=='offered')return;
 change.status='expired';change.resolvedAt=w.minute;
 const place=site(w,c.buildingId);if(place)change.eventIds.push(emitLedgerEvent(w,{kind:'trade',actors:[c.employerId,c.workerId],place:{...place.door},text:`原店第${change.version}版改班提议已失效，后续仍按原约。`}).id);
}
function refundAccount(w:World,businessId:string,employerId:string):string|undefined {
 const b=business(w,businessId);if(b?.closedAt===null)return `business:${b.id}`;
 const owner=w.residents.find(p=>p.id===employerId);
 return owner?.status==='dead'?w.estates.some(e=>e.personId===employerId)?`estate:${employerId}`:undefined:owner?`resident:${employerId}`:undefined;
}
function refundStockAtomic(w:World,c:EmploymentContract){
 if(!c.batch)return;
 const b=business(w,c.businessId),owner=w.residents.find(r=>r.id===c.employerId);
 const stock=b&&owner?.status!=='dead'?b.inventory:owner?.status==='dead'?estateStock(w,owner.id,'employment:'+c.id,estateBuildingLocation(w,c.buildingId,'原雇佣加工工位',true,c.recipe?.station??undefined)):owner?.inventory;
 if(stock){add(stock,c.batch.inventory);c.batch=null;}
}
function closeOffer(w:World,p:EmploymentPost,outcome:'declined'|'expired'='expired'){
 if(!p.offer)return;
 const target=refundAccount(w,p.businessId,p.employerId),balance=accountBalance(w,p.offer.account);
 if(balance&&(!target||!moveCoins(w,p.offer.account,target,balance,'未接受聘约余款退回',`${p.id}:offer:${p.offer.serial}:refund`)))return;
 const application=p.applications.find(a=>a.residentId===p.offer!.workerId&&a.status==='selected');
 if(application)application.status=outcome;
 p.offer=null;p.status=operating(w,business(w,p.businessId))&&p.expiresAt>w.minute?'open':'closed';
}
function endContract(w:World,c:EmploymentContract,status:EmploymentContract['status'],reason:string,actor?:Resident){
 if(c.status!=='active')return;
 refundStock(w,c);
 const target=refundAccount(w,c.businessId,c.employerId),amount=accountBalance(w,c.account);
 if(amount&&(!target||!moveCoins(w,c.account,target,amount,'长期聘约未履约工资退回',`${c.id}:end`)))return;
 expireShiftOffer(w,c);
 c.refunded+=amount;c.status=status;c.reason=reason;c.endedAt=w.minute;
 if(actor)markPromiseEnd(w,c,actor);
 const text=`长期聘约结束：${reason}。已挣得 ${c.paid} 钱，未履约 ${amount} 钱归还原出资方。`;if(actor)emitEvent(w,{kind:'trade',actors:[actor.id,c.employerId,c.workerId].filter((id,i,ids)=>ids.indexOf(id)===i),place:{...actor.at},text});else emitLedgerEvent(w,{kind:'trade',actors:[c.employerId,c.workerId],place:{...site(w,c.buildingId)!.door},text});
}
export function hasEmploymentAssets(w:World,personId:string):boolean {
 return !!w.employment&&(w.employment.posts.some(p=>p.employerId===personId&&p.offer!==null)
   ||w.employment.contracts.some(c=>c.employerId===personId&&c.status==='active'));
}
/** Accounted time and contracts can expire, but no work intention is created here. */
export function advanceEmployment(w:World):void {
 initializeEmployment(w);const e=w.employment;if(!e)return;
 for(const p of e.posts){
  const hired=p.offer&&w.residents.find(r=>r.id===p.offer!.workerId);
  if(p.offer&&(p.offer.expiresAt<=w.minute||!operating(w,business(w,p.businessId))||!hired||!capable(w,hired)))closeOffer(w,p);
  if(p.offer&&hired&&local(hired,site(w,p.buildingId)!))p.offer.notifiedAt??=w.minute;
  if(p.status==='open'&&(p.expiresAt<=w.minute||!operating(w,business(w,p.businessId))))p.status='closed';
 }
 for(const c of e.contracts){
  if(c.status!=='active')continue;
  const change=c.shiftChanges?.at(-1);
  if(change?.status==='offered'&&(w.minute>=change.expiresAt||activeBusinessRelocation(w,c.businessId)))expireShiftOffer(w,c);
  const worker=w.residents.find(p=>p.id===c.workerId);
  if(!operating(w,business(w,c.businessId)))endContract(w,c,'ended','雇主、店面或经营权已不再适用');
  else if(!worker||!capable(w,worker))endContract(w,c,'ended','受雇者死亡、迁出或失去当前工作能力');
  else if(w.minute>=c.endDay*DAY)endContract(w,c,'completed','约定期限届满');
 }
 const activePostIds=new Set(e.contracts.filter(c=>c.status==='active').map(c=>c.postId));
 e.posts=e.posts.filter((p,i,a)=>p.status==='open'||p.status==='offered'||activePostIds.has(p.id)||i>=a.length-120);
 e.contracts=e.contracts.filter((c,i,a)=>c.status==='active'||w.minute<c.endDay*DAY||c.batch!==null||accountBalance(w,c.account)>0||i>=a.length-120);
}
function compatible(w:World,start:number,end:number,buildingId:string,otherStart:number,otherEnd:number,otherBuildingId:string):boolean {
 if(start<otherEnd&&otherStart<end)return false;
 const a=site(w,buildingId),b=site(w,otherBuildingId);if(!a||!b)return false;
 const path=findPath(w,a.door,b.door);if(path===null)return false;
 const gap=end<=otherStart?otherStart-end:start-otherEnd;
 return gap>=path.length;
}
/** Shared by private recruitment and public shift acceptance. */
export function employmentConflict(w:World,r:Resident,start:number,end:number,buildingId:string,excludeContract?:string):string|null {
 const classroom=educationConflict(w,r.id,start,end,buildingId);if(classroom)return classroom;
 for(const c of w.employment?.contracts??[]){
  if(c.status!=='active'||c.workerId!==r.id||c.id===excludeContract)continue;
  const today=Math.floor(start/DAY);
  for(let day=today-1;day<=today+1;day++){
   if(day<c.startDay||day>=c.endDay)continue;
   const terms=employmentTermsOn(c,day),from=day*DAY+terms.startMinute,to=from+terms.durationMinutes;
   if(!compatible(w,start,end,buildingId,from,to,c.buildingId))return '与本人已接受的私人班次重叠，或两处之间没有足够通勤时间';
  }
 }
 return null;
}
function scheduleConflict(w:World,r:Resident,t:EmploymentTerms,buildingId:string,startDay:number,excludeContract?:string):string|null {
 for(let day=startDay;day<startDay+t.days;day++){
  const start=day*DAY+t.startMinute,end=start+t.durationMinutes;
  const conflict=employmentConflict(w,r,start,end,buildingId,excludeContract);if(conflict)return conflict;
  for(const shift of w.duties?.shifts??[]){
   if(shift.workerId!==r.id||!['booked','on-duty'].includes(shift.status)||Math.abs(Math.floor(shift.start/DAY)-day)>1)continue;
   if(!compatible(w,start,end,buildingId,shift.start,shift.end,shift.buildingId))return '与本人已认领的公共班次重叠，或没有足够通勤时间';
  }
 }
 return null;
}
function postFor(w:World,a:EmploymentAction){return w.employment?.posts.find(p=>p.id===a.postId);}
function contractFor(w:World,a:EmploymentAction){return w.employment?.contracts.find(c=>c.id===a.contractId);}
function renewedStartDay(w:World,p:EmploymentPost):number {
 const old=p.renewalOf?w.employment?.contracts.find(c=>c.id===p.renewalOf):undefined;
 return Math.max(Math.floor(w.minute/DAY)+1,old?.endDay??0);
}
function workplaceKey(t:EmploymentTerms,recipe?:CraftRecipe){return recipe?.station?'station:'+recipe.station:t.role==='cook'?'kitchen':'table';}
function workplaceReservationKey(t:EmploymentTerms,recipe?:CraftRecipe){const key=workplaceKey(t,recipe);return key==='station:bench'?'table':key;}
function leasedScheduleError(w:World,ownerId:string,buildingId:string,t:EmploymentTerms,startDay:number,recipe=jobRecipe(w,t.role)){
 const key=workplaceKey(t,recipe);
 for(let day=startDay;day<startDay+t.days;day++){
  const start=day*DAY+t.startMinute,problem=premisesWorkReason(w,ownerId,buildingId,key,start,start+t.durationMinutes);if(problem)return problem;
 }
 return null;
}
export const employmentShiftDay=(w:World,c:EmploymentContract)=>Math.max(c.startDay,Math.floor(w.minute/DAY)+1);
export function employmentShiftOfferReason(w:World,r:Resident,c:EmploymentContract):string|null {
 const shop=business(w,c.businessId),place=site(w,c.buildingId);
 if(!capable(w,r)||r.id!==c.employerId||c.status!=='active'||!operating(w,shop)||shop.ownerId!==r.id||shop.buildingId!==c.buildingId||!place||!local(r,place))return '雇主须在仍有经营权的原店为本人聘约提议';
 if(activeBusinessRelocation(w,c.businessId))return '这家店已有迁址安排，须先处理原址承诺';
 if(employmentShiftDay(w,c)>=c.endDay)return '聘约内已无可以从整日重排的班次';
 const change=c.shiftChanges?.at(-1);
 if(change?.status==='offered')return '这份聘约已有一份待答复的改班提议';
 if(change?.status==='accepted'&&w.minute<change.firstDay*DAY)return '这份聘约已签的改班须先到生效日';
 return null;
}
function newShiftReason(w:World,c:EmploymentContract,hours:EmploymentShiftHours,firstDay:number):string|null {
 const worker=w.residents.find(p=>p.id===c.workerId),recipe=promisedEmploymentRecipe(w,c);
 if(!worker||!capable(w,worker)||!recipe||!qualified(w,worker,c.terms,c.buildingId,recipe))return '原员工、实际加工配方或工位不再适用';
 const terms={...c.terms,...hours,days:c.endDay-firstDay};
 const cap=dailyEmploymentCap(terms),today=Math.floor(w.minute/DAY),prior=employmentTermsOn(c,today);
 const todayRemaining=today>=c.startDay&&today<firstDay&&w.minute<today*DAY+prior.startMinute+prior.durationMinutes
  ?Math.max(0,cap-(c.attendance.find(entry=>entry.day===today)?.paid??0)):0;
 if(accountBalance(w,c.account)<cap*terms.days+todayRemaining)return '原工资专户的余额未覆盖原班及后续各班任满的报酬';
 const conflict=pieceShiftError(terms,recipe)??leasedScheduleError(w,c.employerId,c.buildingId,terms,firstDay,recipe)??scheduleConflict(w,worker,terms,c.buildingId,firstDay,c.id);
 if(conflict)return conflict;
 const key=workplaceReservationKey(terms,recipe);
 for(const other of w.employment?.contracts??[]){
  if(other.id===c.id||other.status!=='active'||other.buildingId!==c.buildingId||workplaceReservationKey(other.terms,other.recipe)!==key)continue;
  for(let day=Math.max(firstDay,other.startDay);day<Math.min(c.endDay,other.endDay);day++){
   const shift=employmentTermsOn(other,day);
   if(hours.startMinute<shift.startMinute+shift.durationMinutes&&shift.startMinute<hours.startMinute+hours.durationMinutes)return '原工位在拟改时段已由另一份有效聘约排班';
  }
 }
 return null;
}
const shiftOperations=new Set<EmploymentAction['operation']>(['offerShift','reviewShift','acceptShift','declineShift','withdrawShift']);
function shiftReason(w:World,r:Resident,a:EmploymentAction,c:EmploymentContract|undefined):string|null {
 if(!c||c.status!=='active'||a.postId||a.terms||a.minutes!==undefined||a.applicantId)return '改班须引用同一份有效原聘约与其固定当事人';
 const change=c.shiftChanges?.at(-1),shop=business(w,c.businessId),place=site(w,c.buildingId);
 if(!operating(w,shop)||shop.ownerId!==c.employerId||shop.buildingId!==c.buildingId||!place||!local(r,place))return '须亲自回到仍有经营权的原店办理改班';
 if(a.operation==='offerShift'){
  const reason=employmentShiftOfferReason(w,r,c);if(reason)return reason;
  const day=employmentShiftDay(w,c),hours=a.shiftHours;
  if(a.shiftVersion!==(change?.version??0)+1||a.shiftDay!==day)return '改班版本或可变更的首日已改变';
  if(!hours||Object.keys(hours).length!==2||!Object.hasOwn(hours,'startMinute')||!Object.hasOwn(hours,'durationMinutes')||!whole(hours.startMinute,360,1200)||!whole(hours.durationMinutes,30,240)||hours.startMinute+hours.durationMinutes>1380)return '开班时刻或班次时长无效';
  if(hours.startMinute===c.terms.startMinute&&hours.durationMinutes===c.terms.durationMinutes)return '提议须确实改变原开班时刻或班长';
  return newShiftReason(w,c,hours,day);
 }
 if(!change||change.status!=='offered'||change.version!==a.shiftVersion||a.shiftHours!==undefined||a.shiftDay!==undefined||w.minute>=change.expiresAt)return '须按仍有效的具名改班版本办理';
 if(a.operation==='withdrawShift')return r.id===c.employerId?null:'只有原雇主可撤回这份提议';
 if(r.id!==c.workerId)return '只有原员工本人可读约和答复';
 if(a.operation==='reviewShift')return change.reviewedAt===undefined?null:'本人已经读过这版提议';
 if(change.reviewedAt===undefined)return '原员工须到店亲自重读这一版后再答复';
 if(a.operation==='declineShift')return null;
 if(activeBusinessRelocation(w,c.businessId)||c.terms.startMinute!==change.previous.startMinute||c.terms.durationMinutes!==change.previous.durationMinutes)return '原址或原班次已经改变，须另行商议';
 return newShiftReason(w,c,change.hours,change.firstDay);
}
/** Recheck the remaining original promise at a separately accepted destination. */
export function relocatedEmploymentReason(w:World,c:EmploymentContract,buildingId:string):string|null {
 const worker=w.residents.find(r=>r.id===c.workerId),b=site(w,buildingId);
 if(!worker||!capable(w,worker)||!b||!premisesBusinessRight(w,c.employerId,b)||!qualified(w,worker,c.terms,buildingId,c.recipe))return '新址经营权、员工能力或真实工位不适用';
 const startDay=Math.max(c.startDay,Math.floor(w.minute/DAY));
 if(startDay>=c.endDay)return '原聘约已经届满，不能藉迁址延长';
 const terms={...c.terms,days:c.endDay-startDay};
 return pieceShiftError(terms,c.recipe)??leasedScheduleError(w,c.employerId,buildingId,terms,startDay,c.recipe)??scheduleConflict(w,worker,terms,buildingId,startDay,c.id);
}
export function employmentReason(w:World,r:Resident,a:EmploymentAction,workStart=w.minute):string|null {
 if(!w.employment||!capable(w,r))return '当前不能签订或履行私人聘约';
 const boundContract=contractFor(w,a),boundPost=postFor(w,a);
 if(a.contractId&&a.postId||a.operation==='post'&&(a.contractId||a.postId)||a.businessId&&(boundContract??boundPost)&&a.businessId!==(boundContract??boundPost)!.businessId)return '聘约、招聘与商铺身份不相符';
 const promised=boundContract??boundPost,shop=business(w,promised?.businessId??a.businessId??'');
 if(a.buildingId!==undefined&&a.buildingId!==(promised?.buildingId??shop?.buildingId))return '工作地点已改变，须重新决定';
 const move=shop&&activeBusinessRelocation(w,shop.id);
 if(shiftOperations.has(a.operation))return shiftReason(w,r,a,boundContract);
 if(move&&['post','renew','apply','select','accept'].includes(a.operation))return '迁址准备期间不新增旧址招聘承诺';
 if(move?.status==='moving'&&a.operation==='work')return '各方同意搬迁期间暂停工作，原工资与期限不变';
 if(a.operation==='post'||a.operation==='renew'){
  const old=a.operation==='renew'?contractFor(w,a):undefined;
  const b=business(w,a.operation==='renew'?old?.businessId??'':a.businessId??'');
  if(!operating(w,b)||b.ownerId!==r.id)return '只能为自己正在经营的商铺招聘';
  if(!local(r,site(w,b.buildingId)!))return '须回到自己的商铺查看账目并张贴招聘';
  if(a.operation==='renew'&&(!old||old.employerId!==r.id||old.status!=='active'||old.endDay*DAY-w.minute>3*DAY))return '只能在本人有效聘约的最后三日提出续约';
  const invalid=termsError(a.terms);if(invalid)return invalid;
  const recipe=jobRecipe(w,a.terms!.role),pieceError=pieceShiftError(a.terms!,recipe);if(pieceError)return pieceError;
  const leaseError=leasedScheduleError(w,r.id,b.buildingId,a.terms!,Math.max(Math.floor(w.minute/DAY)+1,old?.endDay??0));if(leaseError)return leaseError;
  if(recipe?.station&&!w.industry?.stations.some(s=>s.buildingId===b.buildingId&&s.kind===recipe.station&&!(s.removalWorked!>0)))return '需要先实际安装该行业的加工工位';
  if(w.employment.posts.some(p=>p.businessId===b.id&&['open','offered'].includes(p.status)&&p.terms.role===a.terms!.role))return '本店同类岗位已有未完结招聘';
  if(w.employment.contracts.some(c=>c.businessId===b.id&&c.status==='active'&&c.terms.role===a.terms!.role&&c.id!==old?.id))return '本店这一工作位置已有有效聘约';
  return null;
 }
 if(['work','quit','dismiss'].includes(a.operation)){
  const c=contractFor(w,a);if(!c||c.status!=='active')return '聘约已经结束';
  if(a.operation==='dismiss')return c.employerId===r.id?null:'只能结束自己作为雇主的聘约';
  if(c.workerId!==r.id)return '只能履行或辞去本人的聘约';
  if(a.operation==='quit')return null;
  if(!promisedEmploymentRecipe(w,c))return '原聘约的加工配方缺少可信历史记录，当前不能加工；仍可结束聘约退回剩余实物';
  if(!qualified(w,r,c.terms,c.buildingId,c.recipe))return '本人实际技能或现场加工设备不再适用';
  if(!operating(w,business(w,c.businessId),workStart)||r.health<45||r.energy<10)return '场所、身体或经营条件暂不适合开工';
  if(!whole(a.minutes,1,120))return '本次自愿工作的时长须为 1 至 120 分钟';
  const day=Math.floor(w.minute/DAY),terms=employmentTermsOn(c,day),start=day*DAY+terms.startMinute,end=start+terms.durationMinutes;
  if(day<c.startDay||day>=c.endDay||w.minute<start||w.minute>end)return '当前不在本人约定的班次时段';
  const attendance=c.attendance.find(d=>d.day===day);
  if((attendance?.worked??0)>=terms.durationMinutes)return '本人已经完成今日约定工时';
  if(c.terms.pieceLimit!==undefined&&(attendance?.produced??0)>=c.terms.pieceLimit)return '本人今日已完成约定的计件批数';
  if(accountBalance(w,c.account)<(c.terms.pieceLimit!==undefined?c.terms.wage:c.paid<c.reserved?1:0))return '预存工资当前不可用';
  return null;
 }
 const p=postFor(w,a);if(!p)return '没有这份招聘启事';
 const b=business(w,p.businessId);if(!operating(w,b))return '该店当前不再招聘';
 const app=p.applications.find(application=>application.residentId===r.id);
 if(a.operation==='cancelPost')return p.employerId===r.id&&['open','offered'].includes(p.status)?null:'只能撤回本人尚未成立的招聘';
 if(a.operation==='apply'){
  if(!qualified(w,r,p.terms,p.buildingId,p.recipe))return '本人尚未取得该岗位需要的实际技能或加工工位';
  if(p.status!=='open'||p.expiresAt<=w.minute||p.employerId===r.id||app)return '当前不能向这份招聘再次申请';
  if(p.renewalOf&&w.employment.contracts.find(c=>c.id===p.renewalOf)?.workerId!==r.id)return '此续约提议只发给原受雇者';
  if(!local(r,site(w,p.buildingId)!))return '须实际到店看到招聘条件再决定申请';
  return scheduleConflict(w,r,p.terms,p.buildingId,renewedStartDay(w,p),p.renewalOf);
 }
 if(a.operation==='withdrawApplication')return app?.status==='pending'&&p.status==='open'?null:'本人没有待处理申请';
 if(a.operation==='select'||a.operation==='reject'){
  if(p.employerId!==r.id||p.status!=='open')return '只能处理本人仍开放的招聘';
  if(!local(r,site(w,p.buildingId)!))return '须回店查阅本人收到的申请';
  const applicant=p.applications.find(app=>app.residentId===a.applicantId&&app.status==='pending');
  const person=w.residents.find(person=>person.id===a.applicantId);
  if(!applicant||!person||!capable(w,person))return '没有这位仍有效的申请人';
  if(a.operation==='reject')return null;
  const leaseError=leasedScheduleError(w,p.employerId,p.buildingId,p.terms,renewedStartDay(w,p),p.recipe);if(leaseError)return leaseError;
  if(b.coins<dailyEmploymentCap(p.terms)*p.terms.days)return '本店资金不足以预留整段聘期的工资';
  return null;
 }
 if(a.operation==='accept'||a.operation==='decline'){
  if(p.status!=='offered'||p.offer?.workerId!==r.id||p.offer.expiresAt<=w.minute)return '本人没有这份仍有效的录用邀请';
  if(p.offer.notifiedAt===undefined&&!local(r,site(w,p.buildingId)!))return '须先到本人应聘的店前读取录用回复';
  if(a.operation==='decline')return null;
  const leaseError=leasedScheduleError(w,p.employerId,p.buildingId,p.terms,renewedStartDay(w,p),p.recipe);if(leaseError)return leaseError;
  if(!qualified(w,r,p.terms,p.buildingId,p.recipe))return '本人当前不具备该岗位需要的实际技能或工位';
  if(accountBalance(w,p.offer.account)<dailyEmploymentCap(p.terms)*p.terms.days)return '承诺的整段工资未足额预存';
  return scheduleConflict(w,r,p.terms,p.buildingId,renewedStartDay(w,p),p.renewalOf);
 }
 return '没有这项聘用安排';
}
export function employmentTarget(w:World,r:Resident,a:EmploymentAction):{target:Vec;duration:number;error?:string} {
 const error=employmentReason(w,r,a);if(error)return {target:r.at,duration:0,error};
 const p=postFor(w,a),c=contractFor(w,a);
 const b=business(w,c?.businessId??p?.businessId??a.businessId??'');
 const place=site(w,b!.buildingId)!;
 if(a.operation==='quit'||a.operation==='dismiss'||a.operation==='withdrawApplication'||a.operation==='decline')return {target:{...r.at},duration:1};
 if(a.operation==='work'){
  // The engine has already advanced the current tick when it asks for the route.
  // The work hook knows its fractional dt and trims at the exact closing boundary.
  return {target:{...place.door},duration:a.minutes!};
 }
 return {target:{...place.door},duration:a.operation==='post'||a.operation==='renew'?10:3};
}
export function employmentKitchenReason(w:World,r:Resident,buildingId:string):string|null {
 const active=w.residents.some(other=>other.id!==r.id&&other.status==='alive'&&other.residency!=='outside'&&other.activity?.action.type==='employment'
  &&other.activity.action.operation==='work'&&other.activity.path.length===0&&same(other.at,site(w,buildingId)?.door??{x:-1,y:-1})
  &&other.activity.room?.mode!=='exit'&&(other.inside===null||other.inside===buildingId)
  &&w.employment?.contracts.some(c=>c.id===(other.activity!.action as EmploymentAction).contractId&&c.status==='active'&&c.terms.role==='cook'&&c.buildingId===buildingId));
 return active?'厨房工位正由实际到岗的受雇者使用':null;
}
function payEmployment(w:World,r:Resident,c:EmploymentContract,day:EmploymentContract['attendance'][number],amount:number,reference:string,reason:string){
 if(amount<=0)return;
 if(!moveCoins(w,c.account,`resident:${r.id}`,amount,reason,reference))throw new Error('private_payroll_unfunded');
 day.paid+=amount;c.paid+=amount;w.employment!.totals.paid+=amount;
}
/** This hook receives only time actually spent after the worker has reached the contracted station. */
export function employmentWorkError(w:World,r:Resident,a:EmploymentAction,minutes=1):string|null {
 if(a.operation!=='work')return null;
 initializeEmployment(w);
 const problem=employmentReason(w,r,a,w.minute-minutes);if(problem)return problem;
 const c=contractFor(w,a)!,b=business(w,c.businessId)!,place=site(w,c.buildingId)!;
 const key=workplaceKey(c.terms,c.recipe);
 const leaseError=premisesWorkReason(w,c.employerId,c.buildingId,key,w.minute-minutes,w.minute);if(leaseError)return leaseError;
 if(!same(r.at,place.door))return '须亲自抵达聘约指定的工作地点';
 if(!r.activity||r.activity.action.type!=='employment'||r.activity.action.operation!=='work'||r.activity.action.contractId!==c.id)return '没有本人已提交并开始执行的工作安排';
 if(c.terms.role==='cook'&&w.residents.some(other=>other.id!==r.id&&occupiesKitchen(w,other,place.id)))return '厨房工位已有居民在烹饪，请待其交还工位';
 const day=Math.floor(w.minute/DAY),terms=employmentTermsOn(c,day),start=day*DAY+terms.startMinute,end=start+terms.durationMinutes;
 const entry=c.attendance.find(d=>d.day===day)??{day,worked:0,paid:0,produced:0,firstArrival:null,lastWork:null};
 const dt=Math.min(Math.max(0,minutes),Math.max(0,w.minute-start),terms.durationMinutes-entry.worked,Math.max(0,end-(w.minute-minutes)),r.activity.remaining);
 if(dt<=0)return '今天的可计薪工作时段已经结束';
 // The checkpoint's bounded attendance record deduplicates physical ticks; only actual coin
 // transfers need permanent journal receipts. A fractional runtime tick must not grow that journal.
 if(entry.lastWork!==null&&entry.lastWork>=w.minute-1e-9)return null;
 if(c.batch&&!employmentBatchIntact(w,c)){refundStock(w,c);return '未完成批次的实际材料或加工记录已不完整，当前不能继续计工时';}
 if(!c.batch){
  const recipe=promisedEmploymentRecipe(w,c)!;const cost=recipe.input;
  if(!has(b.inventory,cost))return '店内尚未备齐实际加工材料，当前不能计工时';
  foodTransaction(w,()=>{add(b.inventory,cost,-1);c.batch={inventory:structuredClone(cost),progress:0,minutes:recipe.minutes,output:structuredClone(recipe.output)};});
 }
 if(!c.batch)return '实际批次未建立';
 if(!c.attendance.includes(entry))c.attendance.push(entry);
 entry.firstArrival??=w.minute-dt;entry.lastWork=w.minute;entry.worked+=dt;
 c.batch.progress+=dt;r.inside=place.id;
 if(c.terms.pieceLimit===undefined){
  const earned=Math.min(terms.wage,Math.floor((entry.worked*terms.wage+1e-8)/terms.durationMinutes));
  payEmployment(w,r,c,entry,earned-entry.paid,`${c.id}:${day}:earned:${earned}`,'私人长期雇佣工资');
 }
 w.employment!.totals.worked+=dt;
 if(c.batch.progress+1e-8>=c.batch.minutes){
  const recipe=c.recipe!,inputs=craftFoodFlowInputs(w,'employment:'+c.id,c.batch.inventory,recipe);
  try{foodTransaction(w,()=>{
   const batch=entry.produced+1,piecePay=c.terms.pieceLimit!==undefined?c.terms.wage:0;
   const coinRef=`${c.id}:${day}:piece:${batch}`;
   if(piecePay)payEmployment(w,r,c,entry,piecePay,coinRef,'实际完成一批加工的计件工资');
   add(b.inventory,c.batch!.output);entry.produced++;w.employment!.totals.produced++;
   const event=announce(w,c.buildingId,`${r.name}在${b.name}完成一批${employmentRoles[c.terms.role]}加工，使用店内原料，成品归该店，${piecePay?`本批实付${piecePay}钱，原票${coinRef}，`:''}今日已挣得 ${entry.paid} 钱。`,[r.id,c.employerId]);
   if(piecePay&&event)(entry.pieceReceipts??=[]).push({batch,paid:piecePay,eventId:event.id,coinRef,at:w.minute});
   if(inputs&&event){
    const snapshot={id:recipe.id,input:recipe.input,output:recipe.output,minutes:recipe.minutes,
     station:recipe.station,skill:recipe.skill,minimum:recipe.minimum};
    recordFoodFlow(w,{type:'processed',action:'employment_processing',at:w.minute,residentId:r.id,eventId:event.id,
     planId:r.activity!.planId,container:'business:'+b.id,inputContainer:'employment:'+c.id,
     contractId:c.id,businessId:b.id,employerId:c.employerId,buildingId:c.buildingId,
     day,batchNumber:entry.produced,definition:c.recipeDefinition!,recipe:structuredClone(snapshot),
     inputs,output:c.batch!.output});
   }
   c.batch=null;
  });}finally{finishFoodFlowAction(w);}
 }
 r.activity.remaining=Math.min(r.activity.remaining,end-w.minute+dt,entry.produced===c.terms.pieceLimit?dt:Infinity);
 return null;
}
function completeEmploymentAtomic(w:World,r:Resident,a:EmploymentAction):string|null {
 if(a.operation==='work')return null; // Every physical minute and product was already committed by the work hook.
 const mark=r.activity?`employment-action:${r.activity.planId}:${r.activity.startedAt}:${a.operation}`:null;
 if(mark&&hasReceipt(w,mark))return null;
 const error=employmentReason(w,r,a);if(error)return error;
 const state=w.employment!,p=postFor(w,a),c=contractFor(w,a);
 const b=business(w,c?.businessId??p?.businessId??a.businessId??'')!;
 const remote=['quit','dismiss','withdrawApplication','decline'].includes(a.operation);
 if(!remote&&!same(r.at,site(w,b.buildingId)!.door))return '须本人实际到店办理聘用约定';
 if(a.operation==='offerShift'){
  const previous={startMinute:c!.terms.startMinute,durationMinutes:c!.terms.durationMinutes},hours={...a.shiftHours!};
  const change:EmploymentShiftChange={version:a.shiftVersion!,buildingId:c!.buildingId,firstDay:a.shiftDay!,previous,hours,offeredAt:w.minute,
   expiresAt:a.shiftDay!*DAY+Math.min(previous.startMinute,hours.startMinute),status:'offered',eventIds:[]};
  (c!.shiftChanges??=[]).push(change);
  shiftEvent(w,c!,change,r,`${r.name}在原店提出第${change.version}版改班：第${change.firstDay+1}日起 ${employmentShiftLabel(previous)} 改为 ${employmentShiftLabel(hours)}，工资、上限及期限沿用原约，等原员工亲读答复。`);
 }else if(shiftOperations.has(a.operation)){
  const change=c!.shiftChanges!.at(-1)!;
  if(a.operation==='reviewShift'){
   change.reviewedAt=w.minute;
   shiftEvent(w,c!,change,r,`${r.name}在原店读到给本人的第${change.version}版改班，尚未决定。`);
  }else{
   change.resolvedAt=w.minute;
   change.status=a.operation==='acceptShift'?'accepted':a.operation==='declineShift'?'declined':'withdrawn';
   if(change.status==='accepted'){
    c!.terms={...c!.terms,...change.hours};
    shiftEvent(w,c!,change,r,`${r.name}在原店独立签署第${change.version}版改班：第${change.firstDay+1}日起按 ${employmentShiftLabel(change.hours)}，第${c!.endDay}日届满，原工时和已挣报酬继续归原员工。`);
   }else shiftEvent(w,c!,change,r,`${r.name}${change.status==='declined'?'谢绝':'撤回'}第${change.version}版改班，聘约继续按原排班履行。`);
  }
 }else if(a.operation==='post'||a.operation==='renew'){
  const id=`employment-post:${state.nextSerial++}`;
  const post:EmploymentPost={id,businessId:b.id,employerId:r.id,buildingId:b.buildingId,terms:structuredClone(a.terms!),...(jobRecipe(w,a.terms!.role)?{recipe:structuredClone(jobRecipe(w,a.terms!.role))}:{}),postedAt:w.minute,expiresAt:w.minute+7*DAY,status:'open',applications:[],offer:null,offerSerial:0,...(a.operation==='renew'?{renewalOf:c!.id}:{})};
  if(post.recipe)post.recipeDefinition=bindRecipeSnapshot(w,post.recipe);
  state.posts.push(post);announce(w,b.buildingId,`${r.name}为${b.name}${a.operation==='renew'?'提出一份需要本人另行接受的续约条件':'张贴长期招聘'}：${employmentTermsLabel(post.terms)}。`,[r.id,...(c?[c.workerId]:[])]);
 }else if(a.operation==='apply'){
  p!.applications.push({residentId:r.id,appliedAt:w.minute,status:'pending'});
  announce(w,p!.buildingId,`${r.name}申请${employmentRoles[p!.terms.role]}岗位，等${w.residents.find(p=>p.id===b.ownerId)?.name??'店主'}选择是否录用。`,[r.id,b.ownerId]);
 }else if(a.operation==='withdrawApplication'){
  p!.applications.find(app=>app.residentId===r.id)!.status='withdrawn';announce(w,p!.buildingId,`${r.name}撤回自己的应聘申请。`,[r.id]);
 }else if(a.operation==='select'){
  const serial=++p!.offerSerial,account=`escrow:${p!.id}:offer:${serial}`,amount=dailyEmploymentCap(p!.terms)*p!.terms.days;
  if(!moveCoins(w,`business:${b.id}`,account,amount,'长期聘约全期工资预留',`${p!.id}:offer:${serial}:reserve`))return '工资预留未完成';
  p!.offer={workerId:a.applicantId!,offeredAt:w.minute,expiresAt:Math.min(p!.expiresAt,w.minute+2*DAY),account,serial};p!.status='offered';
  const recipient=w.residents.find(person=>person.id===a.applicantId)!;
  if(local(recipient,site(w,p!.buildingId)!))p!.offer.notifiedAt=w.minute;
  p!.applications.find(app=>app.residentId===a.applicantId)!.status='selected';
  announce(w,p!.buildingId,`${r.name}选择录用${w.residents.find(p=>p.id===a.applicantId)?.name??'这位应聘者'}，预留全期 ${amount} 钱工资，等待对方最后确认。`,[r.id,a.applicantId!]);
 }else if(a.operation==='reject'){
  p!.applications.find(app=>app.residentId===a.applicantId)!.status='rejected';announce(w,p!.buildingId,`${r.name}未接受这次应聘。`,[r.id,a.applicantId!]);
 }else if(a.operation==='accept'){
  const startDay=renewedStartDay(w,p!),id=`employment-contract:${state.nextSerial++}`;
  const contract:EmploymentContract={id,postId:p!.id,businessId:b.id,employerId:b.ownerId,workerId:r.id,buildingId:b.buildingId,terms:structuredClone(p!.terms),...(p!.recipe?{recipe:structuredClone(p!.recipe),recipeDefinition:p!.recipeDefinition??bindRecipeSnapshot(w,p!.recipe)}:{}),acceptedAt:w.minute,startDay,endDay:startDay+p!.terms.days,account:p!.offer!.account,reserved:dailyEmploymentCap(p!.terms)*p!.terms.days,paid:0,refunded:0,status:'active',endedAt:null,reason:null,attendance:[],batch:null};
  state.contracts.push(contract);state.totals.hired++;p!.status='filled';p!.offer=null;p!.applications.find(app=>app.residentId===r.id)!.status='hired';
  if(!r.knownBuildings.includes(b.buildingId))r.knownBuildings.push(b.buildingId);
  announce(w,b.buildingId,`${r.name}独立接受${b.name}的聘约：${employmentTermsLabel(contract.terms)}，从第 ${startDay+1} 日起生效，每次仍由本人决定是否到岗。`,[r.id,b.ownerId]);
 }else if(a.operation==='decline'){
  closeOffer(w,p!,'declined');announce(w,p!.buildingId,`${r.name}婉拒录用邀请，预留工资归还出资商铺。`,[r.id,b.ownerId]);
 }else if(a.operation==='cancelPost'){
  closeOffer(w,p!);p!.status='closed';announce(w,p!.buildingId,`${r.name}撤回尚未成立的招聘启事。`,[r.id]);
 }else if(a.operation==='quit')endContract(w,c!,'quit',`${r.name}自行辞职`,r);
 else if(a.operation==='dismiss')endContract(w,c!,'dismissed',`${r.name}决定结束聘用`,r);
 if(mark)w.processed.push(mark);return null;
}
export function employmentDeadline(w:World,actorId:string,includeOffers=true):number {
 const deadlines:number[]=[];
 if(includeOffers)for(const p of w.employment?.posts??[])if(p.status==='offered'&&p.offer?.workerId===actorId&&p.offer.notifiedAt!==undefined)deadlines.push(p.offer.expiresAt);
 for(const c of w.employment?.contracts??[]){
  if(c.status!=='active'||c.workerId!==actorId)continue;
  const change=c.shiftChanges?.at(-1);
  if(includeOffers&&change?.status==='offered'&&change.reviewedAt!==undefined)deadlines.push(change.expiresAt);
  const today=Math.floor(w.minute/DAY),day=Math.max(today,c.startDay);if(day>=c.endDay)continue;
  const terms=employmentTermsOn(c,day),start=day*DAY+terms.startMinute,end=start+terms.durationMinutes;
  if(w.minute>end){
   if(change?.status==='accepted'&&change.firstDay===day+1)deadlines.push(change.firstDay*DAY+change.hours.startMinute);
   continue;
  }
  const attendance=c.attendance.find(d=>d.day===day);
  if(!attendance?.worked)deadlines.push(start>=w.minute?start:end);
 }
 return Math.min(Infinity,...deadlines);
}

export function completeEmployment(w:World,r:Resident,a:EmploymentAction):string|null{return foodTransaction(w,()=>completeEmploymentAtomic(w,r,a));}

function refundStock(w:World,c:EmploymentContract):void{return foodTransaction(w,()=>refundStockAtomic(w,c));}
