import type {ConstructionAction,ConstructionProject,WetFootingReceipt} from '../shared/construction.js';
import type {Resident,World} from '../shared/types.js';
import {rawCollectionOrigin,type WaterVessel} from '../shared/water-supply.js';
import {emitEvent} from './events.js';
import {same} from './navigation.js';

export function requiresFootingWater(p:ConstructionProject){
 return p.terrain?.wetFooting===true&&p.stage===0&&p.stages[0]?.startedAt===null;
}

export const wetFootingMinutes=(dryMinutes:number)=>Math.max(1,Math.ceil(dryMinutes*3/4));

const usable=(r:Resident,v:WaterVessel)=>v.ownerId===r.id&&v.buildingId===null&&!v.rainCollector&&
 (v.quality==='safe'||v.quality==='raw')&&Number.isSafeInteger(v.amount)&&v.amount>0&&v.amount<=v.capacity;

export function footingWaterOptions(w:World,r:Resident){
 return (w.waterSupply?.vessels??[]).filter(v=>usable(r,v));
}

export function footingWater(w:World,r:Resident,a:ConstructionAction){
 return w.waterSupply?.vessels.find(v=>a.footingBucket?.id===v.id&&a.footingBucket.quality===v.quality&&usable(r,v));
}

export function useFootingWater(w:World,r:Resident,p:ConstructionProject,v:WaterVessel){
 const raw=rawCollectionOrigin(w.waterSupply!.receipts.find(q=>q.id===v.rawReceipt&&q.vesselId===v.id));
 const source=w.waterSupply!.receipts.find(q=>q.id===v.springReceipt&&q.vesselId===v.id&&q.operation==='fillSpring');
 const origin:WetFootingReceipt['origin']=raw??(source?.sourceId&&source.eventId&&source.sourceAt?
  {kind:'spring',sourceId:source.sourceId,receiptId:source.id,eventId:source.eventId,at:source.at,site:{...source.sourceAt}}:undefined);
 const before=v.amount;v.amount--;
 if(v.amount===0){delete v.springReceipt;delete v.rawReceipt;}
 const quality=v.quality==='raw'?'原水':'安全清水';
 const evidence=origin?`水源坐标（${origin.site.x}，${origin.site.y}），原取水票 ${origin.receiptId}。`:'单一水源原票未留存。';
 const event=emitEvent(w,{kind:'construction',economicRecord:{projectId:p.id},actors:[r.id],place:{...p.door},
  text:`${r.name}在${p.name}的实际施工入口用自有桶 ${v.id} 湿压第一阶段地基，消耗1份${quality}，桶量 ${before}→${v.amount}。用途为路基施工。${evidence}`});
 p.wetFootingReceipt={eventId:event.id,actorId:r.id,vesselId:v.id,site:{...p.door},at:event.at,quality:v.quality,before,after:v.amount,...(origin?{origin}:{})};
}

export function validateWetFootings(w:World){
 for(const p of w.construction?.projects??[]){
  const receipt=p.wetFootingReceipt,stage=p.stages?.[0];
  if(!p.terrain?.wetFooting&&!receipt)continue;
  const invalid=()=>{throw Error('invalid_road_wet_footing');};
  const definition=w.definitions[p.definition];
  const dryMinutes=(definition?.minutes??0)*(definition?.data.perTile?p.terrain?.tiles.length??0:1);
  if(p.terrain?.wetFooting!==true||p.kind!=='road'||p.terrain.kind!=='road'||p.terrain.repairOf!==null||
   p.ownerId!=='commons'||p.mode!=='terrain'||p.terrain.tiles.length<1||p.terrain.tiles.length>4||!stage||dryMinutes<=0||
   stage.minutes!==wetFootingMinutes(Math.ceil(dryMinutes/4))||
   (stage.startedAt!==null)!==!!receipt)invalid();
  if(!receipt)continue;
  if(!same(p.door,receipt.site)||!receipt.eventId||!receipt.actorId||!receipt.vesselId||!['raw','safe'].includes(receipt.quality)||
   !Number.isSafeInteger(receipt.before)||receipt.before<1||receipt.before>6||receipt.after!==receipt.before-1||
   !Number.isFinite(receipt.at)||receipt.at<(stage.startedAt??0)||receipt.at>w.minute)invalid();
  if(receipt.origin){
   const origin=receipt.origin,source=w.waterSupply?.receipts.find(q=>q.id===origin.receiptId&&q.vesselId===receipt.vesselId);
   const raw=rawCollectionOrigin(source),spring=source?.operation==='fillSpring';
   const kind=spring?'spring':raw?.kind,sourceId=spring?source.sourceId:raw?.sourceId;
   if(!source?.sourceAt||kind!==origin.kind||!sourceId||sourceId!==origin.sourceId||source.eventId!==origin.eventId||source.at!==origin.at||
    source.at>receipt.at||!same(source.sourceAt,origin.site)||receipt.quality==='raw'&&spring)invalid();
  }
 }
}
