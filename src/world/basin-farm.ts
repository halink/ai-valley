import {finishBasinDeed,readBasinDeeds} from './basin-deeds.js';
import type {Resident,World} from '../shared/types.js';
import {BASIN_FIELD,BASIN_FIELD_AT,fieldWorkMinutes,farmLegPosition,type BasinFarm,type BasinFarmAction,type FarmTrip} from '../shared/basin-farm.js';
import {canLeaveSouthGate,checkSouthGate,returnSouthGate,southGate,travelNeeds,witnessRegionalWork} from './basin-journey.js';
import {calendar,DAY} from './time.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {recordFoodFlow,finishFoodFlowAction} from './food-consumption-evidence.js';
import {walkable} from './navigation.js';

const dayOf=(minute:number)=>Math.floor(minute/DAY);
const initialField=():BasinFarm=>({version:1,ownerId:null,grantedAt:null,generation:0,crop:null,seen:{},trips:{},harvested:0});
const fieldDefinition=(w:World)=>w.definitions[w.activeDefinitions['crop/turnip']];
export function basinFieldMemory(w:World,r:Resident):string|undefined{
 const s=w.mvpBasin?.farm?.seen[r.id];if(!s)return;
 const owner=s.ownerId===r.id?'本人持有耕作权':s.ownerId?'当时已有他人持权':'当时尚无人持权';
 const crop=s.crop?'芜菁当时已长 '+s.crop.growth+' / '+w.definitions[s.crop.definition].data.growthDays+' 个有效日':'当时空畦';
 return '本人上次到南口东畦 (366,244) 是游戏第 '+s.at+' 分钟。'+owner+'，'+crop+'。回到现场可以重新核实。';
}
export function basinFarmChoices(w:World,r:Resident):BasinFarmAction[]{
 if(!canLeaveSouthGate(w,r))return [];
 const found=w.mvpBasin?.farm?.seen[r.id],day=dayOf(w.minute),def=fieldDefinition(w);
 const choices:BasinFarmAction[]=[{type:'basinFarm',operation:'inspect'}];
 if(!found)return choices;
 if(found.ownerId===null){choices.push({type:'basinFarm',operation:'claim'});return choices;}
 if(found.ownerId!==r.id)return choices;
 const generation=found.generation,crop=found.crop;
 if(!crop&&def&&(r.inventory.seed??0)>0&&(def.data.seasons as string[]).includes(calendar(w.minute).season))
  choices.push({type:'basinFarm',operation:'sow',generation});
 if(crop){
  const days=Number(w.definitions[crop.definition].data.growthDays);
  if(crop.growth>=days)choices.push({type:'basinFarm',operation:'reap',generation});
  else if(crop.wateredDay!==day&&(r.inventory.water??0)>=1)choices.push({type:'basinFarm',operation:'irrigate',generation});
 }
 return choices;
}
export function basinFarmReason(w:World,r:Resident,a:BasinFarmAction,atGate=false):string|null{
 if(Object.keys(a).some(k=>!['type','operation','generation'].includes(k))||!basinFarmChoices(w,r).some(c=>c.operation===a.operation&&c.generation===a.generation))return '本人见闻、携带物资或耕作条件不允许这次行程';
 return checkSouthGate(w,r,atGate);
}
export function startBasinFarm(w:World,r:Resident,a:BasinFarmAction):string|null{
 const error=basinFarmReason(w,r,a,true);if(error)return error;
 if(r.regionalLocation)return '本人已有在途行程';
 const b=w.mvpBasin!.farm??=initialField(),work=fieldWorkMinutes[a.operation];
 b.trips[r.id]={operation:a.operation,...(a.generation!==undefined?{generation:a.generation}:{}),
   at:farmLegPosition(0,work),elapsed:0,startedAt:w.minute,worked:false,gained:0};
 emitEvent(w,{kind:'action',actors:[r.id],place:{...southGate},text:r.name+'从南口出谷，步行前往南口东畦。'});
 r.residency='outside';r.regionalLocation={routeId:BASIN_FIELD,origin:'南口东畦',progress:0,duration:4+work};
 return null;
}
function fieldWork(w:World,r:Resident,b:BasinFarm,t:FarmTrip):{ok:boolean;text:string}{
 const op=t.operation,day=dayOf(w.minute);
 if(op==='inspect'){
  if(r.activity?.action.type==='basinDeed')finishBasinDeed(w,r,r.activity.action);else readBasinDeeds(w,r,'field');
  return {ok:true,text:'实地勘看了田界与当前种植情况'};
 }
 if(!b.seen[r.id])return {ok:false,text:'尚未亲自勘地，申请未成立'};
 if(op==='claim'){
  if(b.ownerId!==null)return {ok:false,text:'现场已有登记的耕作权，本次申请未获准'};
  b.ownerId=r.id;b.grantedAt=w.minute;return {ok:true,text:'在现场登记取得此畦的专属耕作权'};
 }
 if(b.ownerId!==r.id||b.generation!==t.generation)return {ok:false,text:'实地权利或选定的作物已变化'};
 if(op==='sow'){
  const key=r.activity!.definition,def=w.definitions[key],cost=def?.cost?.seed;
  if(b.crop||def?.id!=='crop/turnip'||cost!==1||!(def.data.seasons as string[]).includes(calendar(w.minute).season)||(r.inventory.seed??0)<1)return {ok:false,text:'现场无法按所选种植规则播种'};
  r.inventory.seed!-=1;b.generation++;b.crop={definition:key,planted:w.minute,growth:0,wateredDay:-1,lastGrowthDay:day};
  r.skills.farming+=.005;return {ok:true,text:'从本人背包取出一份种子，播下芜菁'};
 }
 const crop=b.crop;if(!crop)return {ok:false,text:'现场已经没有所选作物'};
 const def=w.definitions[crop.definition],required=Number(def.data.growthDays);
 if(op==='irrigate'){
  if(crop.growth>=required||crop.wateredDay===day||(r.inventory.water??0)<1)return {ok:false,text:'当前田况或随身清水不足以执行这次浇灌'};
  r.inventory.water!-=1;crop.wateredDay=day;return {ok:true,text:'以一份本人随身清水浇灌芜菁'};
 }
 if(crop.growth<required)return {ok:false,text:'芜菁尚未成熟，未能收获'};
 const yieldCount=Number(def.data.yield);
 if(!Number.isSafeInteger(yieldCount)||yieldCount<=0)return {ok:false,text:'作物的收成规则无效'};
 t.gained=yieldCount;r.inventory.turnip=(r.inventory.turnip??0)+yieldCount;b.harvested+=yieldCount;
 b.crop=null;r.skills.farming+=.02;return {ok:true,text:'采收 '+yieldCount+' 份芜菁并装入本人背包'};
}
export function advanceBasinFarm(w:World,r:Resident,minutes:number):boolean{
 const b=w.mvpBasin?.farm,t=b?.trips[r.id];
 if(!b||!t||r.status!=='alive'||r.regionalLocation?.routeId!==BASIN_FIELD)return false;
 const work=fieldWorkMinutes[t.operation],total=work+4;
 t.elapsed=Math.min(total,t.elapsed+minutes);t.at=farmLegPosition(t.elapsed,work);
 r.regionalLocation.progress=t.elapsed;
 if(!travelNeeds(w,r,minutes))return true;
 if(!t.worked&&t.elapsed>=2+work){
  const definition=b.crop?.definition,result=fieldWork(w,r,b,t);t.worked=true;
  const owner=w.residents.find(p=>p.id===b.ownerId);
  const details='，'+(owner?'耕作权属于'+owner.name:'此畦尚无人持权')+'，'+(b.crop?'芜菁已长 '+b.crop.growth+' / '+w.definitions[b.crop.definition].data.growthDays+' 个有效日':'当前空畦');
  const event=emitLedgerEvent(w,{kind:result.ok&&['sow','reap'].includes(t.operation)?'production':'action',actors:[r.id],place:{...southGate},regionalLocation:{...r.regionalLocation},
    basinField:{at:{...BASIN_FIELD_AT},plotId:BASIN_FIELD,operation:t.operation,ok:result.ok,holderId:b.ownerId,generation:b.generation,harvested:t.gained},
    text:r.name+'在流域南口东畦 (366,244) '+result.text+details+'。'});
  witnessRegionalWork(w,r,event);
  b.seen[r.id]={at:w.minute,ownerId:b.ownerId,generation:b.generation,crop:structuredClone(b.crop)};
  if(t.gained&&definition){try{recordFoodFlow(w,{type:'source_added',action:'harvest',at:w.minute,residentId:r.id,eventId:event.id,planId:r.activity!.planId,container:'person:'+r.id,definition,sourceId:BASIN_FIELD,output:{turnip:t.gained}});}finally{finishFoodFlowAction(w);}}
 }
 if(t.elapsed>=total&&walkable(w,southGate)){delete b.trips[r.id];returnSouthGate(w,r,t.gained?t.gained+' 份芜菁':'');}
 return true;
}
export function chooseBasinFarmRule(w:World,r:Resident):{action:BasinFarmAction;reason:string}|null{
 const options=basinFarmChoices(w,r);if(!options.length)return null;
 const known=w.mvpBasin?.farm?.seen[r.id];
 if(!known&&(r.inventory.seed??0)<1)return null;
 if(known?.ownerId&&known.ownerId!==r.id)return null;
 const action=options.find(a=>a.operation!=='inspect'&&(a.operation!=='irrigate'||(r.inventory.water??0)>=2));
 if(action)return {action,reason:'按本人亲见的南口田况与随身种水决定外出耕作'};
 if(!known||known.crop&&dayOf(known.at)<dayOf(w.minute))return {action:options[0],reason:'步行勘看南口东畦，回谷记下亲见田况'};
 return null;
}
