import {recordDish} from './dish.js';
import {goods,itemKeys,itemLabels} from '../shared/items.js';
import {hasMvpHamlet,MVP_HALL} from '../shared/mvp-hamlet.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import type {Action,Activity,Inventory,Item,Resident,World,WorldEvent} from '../shared/types.js';
import {emitEvent} from './events.js';
import {canObserve} from './knowledge.js';
import {clearRoomPoint} from './commons-observation.js';

export interface MvpPantry {version:1;initial:Inventory;stock:Inventory}
/** A resident's last real observation of the public pantry, not a live remote stock feed. */
export interface MvpPantryKnowledge {atMinute:number;stock:Inventory}
export type MvpKitchenAction = {type:'mvpTakeIngredients';ingredients:Inventory}|{type:'mvpCookIngredients';ingredients:Inventory;dishName?:string};
// Two seasons of ingredients for the four-resident settlement (15,480 food units).
// This cache has no renewal mechanism and is not granted to existing saves.
const startingStock:Inventory={grain:720,turnip:160,driedFish:140,water:360};
const startingKeys=Object.keys(startingStock) as Item[];
export const mvpCookingIngredientKeys:readonly Item[]=Object.freeze(itemKeys.filter(i=>i==='water'||goods[i].food>0&&i!=='meal'&&i!=='bread'&&i!=='preserve'));
const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const entries=(bag:Inventory)=>Object.entries(bag) as [Item,number][];
export const isMvpKitchenAction=(a:Action):a is Extract<Action,MvpKitchenAction>=>a.type==='mvpTakeIngredients'||a.type==='mvpCookIngredients';

/** Ordinary room-based hamlets, including new pantry-enabled rule worlds.
 * Old model saves gain free cooking without a grant; old climate/seasonal
 * engineering experiments and sealed evidence worlds keep their rules. */
export function hasMvpKitchen(w:World):boolean {
 if(!hasMvpHamlet(w)||w.mvpRooms?.version!==1||!w.rooms||Object.hasOwn(w,'mvpSeasonalModelVersion'))return false;
 const climate=w.mvpClimate;
 if(!climate)return w.schemaVersion===1&&!w.mvpAgriculture&&!w.mvpSoil&&!w.mvpPreservation;
 // A real pantry marks a new ordinary rule world. The historical rain-id
 // and spirit settlement protocols must never adopt this alternate cooking path.
 return !!w.mvpPantry&&(w.schemaVersion===1||w.schemaVersion===3&&climate.schemaVersion===3)&&
  !Object.hasOwn(climate,'rainProvenance')&&!Object.hasOwn(climate,'spiritEffects')&&!Object.hasOwn(climate,'spiritFruitSettlement');
}
export function validateMvpPantry(w:World):void {
 const remembered=(w.residents??[]).filter(r=>Object.hasOwn(r,'mvpPantryKnowledge'));
 if(!Object.hasOwn(w,'mvpPantry')){if(remembered.length)throw Error('godot_mvp_invalid_pantry_knowledge');return;}
 const p=w.mvpPantry;
 if(!hasMvpKitchen(w)||!plain(p)||p.version!==1||!plain(p.initial)||!plain(p.stock)||
  Object.keys(p.initial).length!==startingKeys.length||Object.keys(p.stock).length!==startingKeys.length||
  startingKeys.some(k=>!Object.hasOwn(p.initial,k)||p.initial[k]!==startingStock[k]||!Object.hasOwn(p.stock,k)||!Number.isSafeInteger(p.stock[k])||p.stock[k]!<0||p.stock[k]!>startingStock[k]!))throw Error('godot_mvp_invalid_pantry');
 for(const r of remembered){const k=r.mvpPantryKnowledge;if(!plain(k)||!Number.isFinite(k.atMinute)||k.atMinute<0||k.atMinute>w.minute||!plain(k.stock)||Object.keys(k.stock).length!==startingKeys.length||
  startingKeys.some(item=>!Object.hasOwn(k.stock,item)||!Number.isSafeInteger(k.stock[item])||k.stock[item]!<0||k.stock[item]!>startingStock[item]!))throw Error('godot_mvp_invalid_pantry_knowledge');}
}
/** The shelf is publicly visible inside the hall; its known address or being
 * at the outdoor door is not a view. No remote stock is exposed by this query. */
export function mvpPantryObservation(w:World,r:Resident):MvpPantryKnowledge|null {
 if(!w.mvpPantry||r.inside!==MVP_HALL||r.regionalLocation||!r.roomAt||!canObserve(w,r)||r.health<=0)return null;
 const place=mvpKitchenPlace(w,{type:'mvpTakeIngredients',ingredients:{}});
 if(!place||r.at.x!==place.building.door.x||r.at.y!==place.building.door.y||!clearRoomPoint(place.layout,r.roomAt))return null;
 return {atMinute:w.minute,stock:{...w.mvpPantry.stock}};
}
/** Actual movement/observation updates memory; merely requesting a model
 * context or loading an old save does not fabricate an historical sighting. */
export function captureMvpPantryKnowledge(w:World,r:Resident):void {
 const sight=mvpPantryObservation(w,r);if(sight)r.mvpPantryKnowledge=sight;
}
/** Only called while constructing a fresh ordinary MVP world. Loading a save never calls this. */
export function initializeMvpPantry(w:World):boolean {
 if(!hasMvpKitchen(w))return false;
 validateMvpPantry(w);if(w.mvpPantry)return false;
 const hall=w.buildings.find(b=>b.id===MVP_HALL&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
 if(!hall)return false;
 w.mvpPantry={version:1,initial:{...startingStock},stock:{...startingStock}};
 emitEvent(w,{kind:'action',actors:[],place:{...hall.door},text:`山居灶堂备下有限食材：${describe(startingStock)}，供居民自行领取、烹煮；不再补充。`});
 return true;
}
export function validMvpIngredients(bag:unknown):bag is Inventory {
 if(!plain(bag))return false;
 const values=Object.entries(bag);
 return values.length>0&&Reflect.ownKeys(bag).length===values.length&&values.every(([k,n])=>mvpCookingIngredientKeys.includes(k as Item)&&typeof n==='number'&&Number.isSafeInteger(n)&&n>0)&&Number.isSafeInteger(values.reduce((sum,[,n])=>sum+(n as number),0));
}
/** No fixed recipe: usable actual nutrition determines whole meal portions; water is optional. */
export function mvpCookYield(bag:unknown):number {
 if(!validMvpIngredients(bag))return 0;
 let nutrition=0;
 for(const [k,n] of entries(bag)){
  const value=goods[k].food*n;
  if(!Number.isSafeInteger(value)||!Number.isSafeInteger(nutrition+value))return 0;
  nutrition+=value;
 }
 const portions=Math.floor(nutrition/goods.meal.food);
 return portions>=1&&Number.isSafeInteger(portions*20)?portions:0;
}
export function validMvpDishName(name:unknown):name is string {
 return typeof name==='string'&&name===name.trim()&&Array.from(name).length<=24&&/^[\p{L}\p{N} ·-]+$/u.test(name)&&/[\p{L}\p{N}]/u.test(name);
}
/** Older saved plans did not have a name; their actual ingredients still identify the dish truthfully. */
export function mvpDishName(a:Extract<MvpKitchenAction,{type:'mvpCookIngredients'}>):string {
 if(validMvpDishName(a.dishName))return a.dishName;
 const labels=validMvpIngredients(a.ingredients)?itemKeys.filter(k=>k!=='water'&&(a.ingredients[k]??0)>0).map(k=>itemLabels[k]):[];
 const all=labels.join('·')+'料理';
 if(labels.length&&validMvpDishName(all))return all;
 if(labels.length){
  let joined='';
  for(const label of labels){
   const next=joined?joined+'·'+label:label;
   if(!validMvpDishName(next+'等料理'))break;
   joined=next;
  }
  if(joined)return joined+'等料理';
 }
 return '自选食材料理';
}
/** Duration is physical work, not a stock-size policy. A zero duration rejects invalid or overflowing input. */
export function mvpKitchenDuration(a:MvpKitchenAction):number {
 if(!validMvpIngredients(a.ingredients))return 0;
 if(a.type==='mvpTakeIngredients')return Math.max(5,entries(a.ingredients).reduce((sum,[,n])=>sum+n,0));
 return (a.dishName===undefined||validMvpDishName(a.dishName))?20*mvpCookYield(a.ingredients):0;
}
/** Only actual work reduces remaining time. This also identifies a live pot in old saves. */
export function hasMvpStoveWork(activity:Activity):boolean {
 return activity.action.type==='mvpCookIngredients'&&activity.remaining<mvpKitchenDuration(activity.action);
}
export function mvpStoveFact(r:Resident,phase:NonNullable<WorldEvent['mvpStove']>['phase']):WorldEvent['mvpStove'] {
 const activity=r.activity;
 if(!activity||activity.action.type!=='mvpCookIngredients')return undefined;
 return {phase,buildingId:MVP_HALL,slot:'kitchen',planId:activity.planId,activityStartedAt:activity.startedAt,
  dishName:mvpDishName(activity.action),ingredients:{...activity.action.ingredients}};
}
export function mvpKitchenActionReason(w:World,a:MvpKitchenAction):string|null {
 if(!hasMvpKitchen(w)||a.type==='mvpTakeIngredients'&&!w.mvpPantry)return '当前没有可使用的灶堂食材柜或灶台';
 if(!validMvpIngredients(a.ingredients))return '请选择实际食材，数量须为可安全计算的正整数';
 if(a.type==='mvpTakeIngredients'){
  if(entries(a.ingredients).some(([k,n])=>!Object.hasOwn(w.mvpPantry!.initial,k)||n>count(w.mvpPantry!.initial,k)))return '所选食材或数量超过灶堂最初有限食材范围';
 }else{
  if(a.dishName!==undefined&&!validMvpDishName(a.dishName))return '菜名须为1至24字、首尾无空白的普通文字，可用数字、空格、中点或连字符';
  if(!mvpCookYield(a.ingredients))return '所选食材无法安全制成至少1份餐食';
 }
 return mvpKitchenDuration(a)>0?null:'劳动量不能安全计算';
}
const describe=(bag:Inventory)=>entries(bag).map(([k,n])=>`${n}份${itemLabels[k]}`).join('、');
const count=(bag:Inventory,k:Item)=>bag[k]??0;
const quantityOK=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function mvpKitchenPlace(w:World,a:MvpKitchenAction){
 if(!hasMvpKitchen(w)||(a.type==='mvpTakeIngredients'&&!w.mvpPantry))return null;
 const building=w.buildings.find(b=>b.id===MVP_HALL&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
 if(!building)return null;
 const layout=roomLayout(w,building),key=a.type==='mvpTakeIngredients'?'mvp-pantry':'kitchen',slot=layout.slots.find(s=>s.key===key);
 return slot?{building,layout,key,at:slot.at}:null;
}
/** A remembered hall address permits an attempt, not remote access to its stock. */
export function mvpKitchenReason(w:World,r:Resident,a:MvpKitchenAction,onSite=false):string|null {
 const invalid=mvpKitchenActionReason(w,a);if(invalid)return invalid;
 const place=mvpKitchenPlace(w,a);
 if(!place||r.status!=='alive'||r.residency==='outside'||!r.canDecide||!r.canExpress||!r.knownBuildings.includes(MVP_HALL))return '当前没有可使用的灶堂食材柜或灶台';
 const from=r.inside===MVP_HALL?r.roomAt:place.layout.entry;
 if(!from||place.layout.blocked.some(p=>p.x===from.x&&p.y===from.y)||place.layout.blocked.some(p=>p.x===place.at.x&&p.y===place.at.y)||roomPath(place.layout,from,place.at)===null)return '灶堂实际室内路线不可达';
 if(onSite&&(r.inside!==MVP_HALL||r.at.x!==place.building.door.x||r.at.y!==place.building.door.y||r.roomAt?.x!==place.at.x||r.roomAt?.y!==place.at.y))return '尚未实际到达食材柜或灶台';
 if(onSite&&!w.rooms!.claims.some(c=>c.buildingId===MVP_HALL&&c.key===place.key&&c.group===r.id&&c.people.includes(r.id)))return '食材柜或灶台正在被使用';
 if(a.type==='mvpTakeIngredients'){
  if(entries(a.ingredients).some(([k,n])=>!quantityOK(count(r.inventory,k))||!quantityOK(count(r.inventory,k)+n)))return '携带数量无效';
  if((onSite||r.inside===MVP_HALL)&&entries(a.ingredients).some(([k,n])=>!quantityOK(count(w.mvpPantry!.stock,k))||count(w.mvpPantry!.stock,k)<n))return '灶堂有限食材已不足，须重新选择';
 }else{
  const portions=mvpCookYield(a.ingredients);
  if(entries(a.ingredients).some(([k,n])=>!quantityOK(count(r.inventory,k))||count(r.inventory,k)<n)||!quantityOK(count(r.inventory,'meal'))||!quantityOK(count(r.inventory,'meal')+portions))return '本人实际携带食材不足或餐食库存无效';
 }
 return null;
}
export function completeMvpKitchen(w:World,r:Resident,a:MvpKitchenAction):string|null {
 const error=mvpKitchenReason(w,r,a,true);if(error)return error;
 let description:string;
 let mvpDish:import('../shared/types.js').WorldEvent['mvpDish'];
 if(a.type==='mvpTakeIngredients'){
  for(const [k,n] of entries(a.ingredients)){w.mvpPantry!.stock[k]=count(w.mvpPantry!.stock,k)-n;r.inventory[k]=count(r.inventory,k)+n;}
  description=`${r.name}在灶堂食材柜领取了${describe(a.ingredients)}。`;
 }else{
  for(const [k,n] of entries(a.ingredients))r.inventory[k]=count(r.inventory,k)-n;
  const portions=mvpCookYield(a.ingredients);r.inventory.meal=count(r.inventory,'meal')+portions;
  const name=mvpDishName(a);
  mvpDish={name,ingredients:{...a.ingredients},servings:portions};
  description=`${r.name}在灶堂用${describe(a.ingredients)}烹制了${portions}份「${name}」。`;
 }
 const event=emitEvent(w,{kind:'production',actors:[r.id],place:{...r.at},roomId:r.inside,roomAt:{...r.roomAt!},text:description,...(mvpDish?{mvpDish,mvpStove:mvpStoveFact(r,'completed')}:{})});
 if(mvpDish)recordDish(w,r,event,mvpDish.name,mvpDish.servings);
 return null;
}
