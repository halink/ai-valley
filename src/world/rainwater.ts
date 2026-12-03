import type {Resident,World} from '../shared/types.js';
import type {RainBucketAction,WaterSupplyAction,WaterVessel} from '../shared/water-supply.js';
import {same,walkable} from './navigation.js';

const portionWetUs=30_000_000; // Thirty actual game minutes of liquid rain per portion.

export function isRainBucketAction(a:WaterSupplyAction):a is RainBucketAction {
 return a.operation==='setRainBucket'||a.operation==='takeRainBucket';
}

const publicRoof=(w:World,id:string)=>w.buildings.find(b=>b.id===id&&b.ownerId==='commons'&&b.kind==='lodge'&&b.condition>0);

export function rainBucketTarget(w:World,a:RainBucketAction,v:WaterVessel|undefined){
 return a.operation==='setRainBucket'?publicRoof(w,a.roofId)?.door:v?.rainCollector?.at;
}

export function rainBucketReason(w:World,r:Resident,a:RainBucketAction,v:WaterVessel|undefined):string|null {
 if(!w.frontierSeasons)return '这里尚未启用按实际天气收集雨水';
 if(!v||v.ownerId!==r.id)return '只能安放和取回本人具名的水桶';
 const target=rainBucketTarget(w,a,v);
 if(!target||!walkable(w,target))return '原屋檐落水处目前不可安全到达';
 if(a.operation==='takeRainBucket')return v.buildingId===a.roofId&&v.rainCollector?null:'须取回本人原先留在这处屋檐下的水桶';
 if(!r.knownBuildings.includes(a.roofId))return '须使用本人已知的完好公共共屋屋檐';
 if(v.buildingId!==null||v.rainCollector||v.amount!==0)return '须带本人实际携带的空桶，避免混装';
 return w.waterSupply!.vessels.some(bucket=>bucket.ownerId===r.id&&bucket.rainCollector)?'本人已有一只留在屋檐下的水桶，须先取回':null;
}

export function finishRainBucket(w:World,r:Resident,a:RainBucketAction,v:WaterVessel,target:Resident['at']):{quantity:number;text:string}|string {
 if(r.inside!==null||!same(r.at,target))return '须到室外原屋檐落水处亲手安放或取回本人实物水桶';
 if(a.operation==='setRainBucket'){
  const roof=publicRoof(w,a.roofId)!;
  v.buildingId=roof.id;
  v.rainCollector={at:{...target},installedAt:w.minute,receiptId:a.receiptId,wetUs:0};
  v.quality='raw';
  delete v.springReceipt;
  delete v.rawReceipt;
  return {quantity:0,text:`把本人空桶留在${roof.name}室外檐口接雨。容量${v.capacity}份，每30分钟实际液态雨积1份原水`};
 }
 v.buildingId=null;
 delete v.rainCollector;
 if(v.amount>0)v.rawReceipt=a.receiptId;
 return {quantity:v.amount,text:`在原檐口取回本人同一只水桶及${v.amount}份积存雨水。所收雨水须经灶台煮沸才可饮用`};
}

/** The input is elapsed liquid rain from the world clock, independent of soil balances. */
export function advanceRainwater(w:World,wetUs:number){
 if(!wetUs||!w.waterSupply)return;
 for(const v of w.waterSupply.vessels){
  const collector=v.rainCollector;
  if(!collector||!v.buildingId||v.amount>=v.capacity)continue;
  const roof=publicRoof(w,v.buildingId);
  if(!roof||!same(roof.door,collector.at)||!walkable(w,roof.door))continue;
  const collectedUs=collector.wetUs+wetUs;
  v.amount=Math.min(v.capacity,v.amount+Math.floor(collectedUs/portionWetUs));
  collector.wetUs=v.amount===v.capacity?0:collectedUs%portionWetUs;
 }
}

export function validateRainwater(w:World){
 const state=w.waterSupply;
 if(!Array.isArray(state?.vessels))return;
 const owners=new Set<string>();
 for(const v of state.vessels){
  if(!v||!Object.hasOwn(v,'rainCollector'))continue;
  const c=v.rainCollector;
  const invalid=()=>{throw Error('invalid_rain_collector');};
  if(!c||!w.frontierSeasons||typeof v.buildingId!=='string'||!v.buildingId||typeof v.ownerId!=='string'||v.ownerId==='commons'||owners.has(v.ownerId)||
   v.capacity!==6||v.quality!=='raw'||!Number.isInteger(v.amount)||v.amount<0||v.amount>v.capacity||v.springReceipt||v.donatedBy||
   !Number.isSafeInteger(c.wetUs)||c.wetUs<0||c.wetUs>=portionWetUs||v.amount===v.capacity&&c.wetUs!==0||
   !Number.isFinite(c.installedAt)||c.installedAt<v.createdAt||c.installedAt>w.minute||
   !Number.isSafeInteger(c.at?.x)||!Number.isSafeInteger(c.at?.y)||c.at.x<0||c.at.y<0||w.map&&(c.at.x>=w.map.width||c.at.y>=w.map.height))invalid();
  const placement=state.receipts?.find(row=>row.id===c?.receiptId);
  if(!c||placement?.action?.type!=='waterSupply'||placement.action.operation!=='setRainBucket'||placement.action.receiptId!==c.receiptId||
   placement.action.vesselId!==v.id||placement.action.roofId!==v.buildingId||placement.actorId!==v.ownerId||placement.at!==c.installedAt||
   !placement.sourceAt||!same(placement.sourceAt,c.at))invalid();
  owners.add(v.ownerId);
 }
}
