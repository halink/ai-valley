import {flumeMinutes,type IrrigationAction,type IrrigationUse} from '../shared/irrigation-prototype.js';
import {canSowField,noteLeasedFieldFact} from '../shared/parcel-leases.js';
import type {ResidentDesign} from '../shared/designs.js';
import type {FormalOpportunity,Plot,Resident,Vec,World} from '../shared/types.js';
import {visibleOwnPlots} from './crop-observation.js';
import {emitEvent} from './events.js';
import {addFrontierIrrigation,fieldWater} from './frontier-seasons.js';
import {distance,findPath,same,walkable} from './navigation.js';
import {DAY} from './time.js';
import {waterVessel} from './water-supply.js';
import {rawCollectionOrigin,type WaterVessel} from '../shared/water-supply.js';
import {SOIL_DENOMINATOR} from './mvp-soil-solver.js';

const validField=(w:World,r:Resident,plot:Plot)=>{
 const field=w.frontierSeasons?.fields[plot.id];
 return field&&plot.ownerId===r.id&&canSowField(w,plot.id,r.id)&&plot.crop&&!plot.crop.mvpCrop&&w.definitions[plot.crop.definition]?field:undefined;
};
const channelOpen=(w:World,plot:Plot,intake:Vec)=>!!intake&&Number.isInteger(intake.x)&&Number.isInteger(intake.y)&&distance(intake,plot.at)===1&&
 walkable(w,intake)&&walkable(w,plot.at,intake);
const carriedWater=(r:Resident,bucket:WaterVessel|undefined):bucket is WaterVessel=>!!bucket&&
 bucket.ownerId===r.id&&bucket.buildingId===null&&(bucket.quality==='safe'||bucket.quality==='raw')&&bucket.amount>=1;

export function guideWaterError(w:World,r:Resident,a:IrrigationAction,d:ResidentDesign|undefined):string|null {
 if(w.scenario!=='frontier'||w.frontierSeasons?.worldId!==w.id||r.inside!==null||r.roomAt!=null||r.regionalLocation||w.ferries?.trips.some(t=>t.aboard.includes(r.id)))return '须本人在正式开拓田边实地操作';
 if(!d||d.spec.kind!=='irrigation'||d.authorId!==r.id&&!d.learnedBy.includes(r.id))return '本人尚未掌握这张引水图';
 const p=w.designs?.prototypes?.find(p=>p.id===a.prototypeId);
 if(!p||p.rackProjectId||p.storage||p.designId!==d.id||p.ownerId!==r.id||p.status!=='ready'||p.durability<1)return '须携带本人按图做成而仍可用的原引水器';
 const bucket=waterVessel(w,a.vesselId);
 if(!carriedWater(r,bucket)||bucket.quality!==(a.waterQuality??'safe'))return '须携带本人原桶，且原选择的水质和1份实际水量仍在';
 const plot=w.plots.find(p=>p.id===a.plotId);
 const field=plot&&validField(w,r,plot);
 if(!plot||!field||field.generation!==a.fieldGeneration)return '原作物、田块代次或本人田权已变化';
 if(distance(r.at,plot.at)>8||!channelOpen(w,plot,a.intake))return '原进水处须在可接触田格的实际相邻地面';
 if(fieldWater(field)>=100)return '原田的有效水已满，暂不导水';
 return null;
}

export function guideWaterChoices(w:World,r:Resident):FormalOpportunity[] {
 if(w.scenario!=='frontier'||w.frontierSeasons?.worldId!==w.id)return [];
 const carried=w.waterSupply?.vessels.filter(v=>carriedWater(r,v))??[];
 const vessels=(['safe','raw'] as const).flatMap(quality=>carried.filter(v=>v.quality===quality).slice(0,2));
 if(!vessels.length)return [];
 const assets=(w.designs?.prototypes??[]).filter(p=>p.ownerId===r.id&&p.status==='ready'&&p.durability>=1)
  .flatMap(p=>{const d=w.designs?.records.find(d=>d.id===p.designId&&d.spec.kind==='irrigation');return d?[{p,d}]:[];}).slice(-2);
 if(!assets.length)return [];
 const sites=visibleOwnPlots(w,r).flatMap(plot=>{
  const field=validField(w,r,plot);
  if(!field||fieldWater(field)>=100)return [];
  const adjacent=[{x:plot.at.x-1,y:plot.at.y},{x:plot.at.x+1,y:plot.at.y},{x:plot.at.x,y:plot.at.y-1},{x:plot.at.x,y:plot.at.y+1}];
  const intake=adjacent.sort((a,b)=>distance(r.at,a)-distance(r.at,b))
   .find(site=>channelOpen(w,plot,site)&&findPath(w,r.at,site,false,18)!==null);
  return intake?[{plot,field,intake}]:[];
 }).slice(0,2);
 const rows:FormalOpportunity[]=[];
 for(const {p,d} of assets)for(const {plot,field,intake} of sites)for(const bucket of vessels){
  const action:IrrigationAction={type:'design',operation:'guideWater',designId:d.id,prototypeId:p.id,vesselId:bucket.id,plotId:plot.id,fieldGeneration:field.generation,intake,waterQuality:bucket.quality};
  if(!guideWaterError(w,r,action,d))rows.push({id:`design.irrigation.guideWater.${p.id}.${plot.id}.${bucket.id}`,
   label:`在（${intake.x}, ${intake.y}）摆好「${d.name}」，将自有原桶的1份${bucket.quality==='raw'?'原水（仅供灌溉）':'安全清水'}导入眼前田（${plot.at.x}, ${plot.at.y}）；扣桶水、加30田间有效水，超出土壤容量的部分排走，耗${flumeMinutes}分钟`,action});
 }
 return rows;
}

export function completeGuideWater(w:World,r:Resident,a:IrrigationAction,d:ResidentDesign,receiptId:string) {
 if(!same(r.at,a.intake))return '须站在原引水器的实际进水处';
 const field=w.frontierSeasons!.fields[a.plotId],plot=w.plots.find(p=>p.id===a.plotId)!;
 const bucket=waterVessel(w,a.vesselId)!,p=w.designs!.prototypes!.find(p=>p.id===a.prototypeId)!;
 const uses=w.designs!.irrigations??=[];
 if(uses.some(x=>x.receiptId===receiptId))return null;
 const original=bucket.springReceipt?w.waterSupply!.receipts.find(s=>s.id===bucket.springReceipt&&s.operation==='fillSpring'&&s.vesselId===bucket.id):undefined;
 const spring=original?.sourceId&&original.eventId&&original.sourceAt?{receiptId:original.id,eventId:original.eventId,sourceId:original.sourceId,at:original.at,site:{...original.sourceAt}}:undefined;
 const rawOrigin=bucket.rawReceipt?rawCollectionOrigin(w.waterSupply!.receipts.find(s=>s.id===bucket.rawReceipt&&s.vesselId===bucket.id)):undefined;
 const before=fieldWater(field),waterBefore=field.amounts.water,drainageBefore=BigInt(field.amounts.drainage);
 const bucketBefore=bucket.amount,wearBefore=p.durability;
 addFrontierIrrigation(w,plot.id);plot.crop!.wateredDay=Math.floor(w.minute/DAY);
 bucket.amount-=1;p.durability-=1;
 if(bucket.amount===0){delete bucket.springReceipt;delete bucket.rawReceipt;}
 if(p.durability===0)p.status='spent';
 const drained=String(BigInt(field.amounts.drainage)-drainageBefore);
 const drainage=(Number(BigInt(drained))/Number(SOIL_DENOMINATOR)).toFixed(2);
 const origin=spring?`原水实取自（${spring.site.x}, ${spring.site.y}）井泉，原票 ${spring.receiptId}。`:rawOrigin?`源自（${rawOrigin.site.x}, ${rawOrigin.site.y}）${rawOrigin.kind==='rain'?'檐下收雨':'淡水取水点'}，原票 ${rawOrigin.receiptId}。`:'单一水源的原票未留存。';
 const waterLabel=bucket.quality==='raw'?'原水用于灌溉':rawOrigin?'经煮沸的安全清水用于灌溉':'安全清水用于灌溉';
 const event=emitEvent(w,{kind:'production',actors:[r.id],place:{...r.at},designId:d.id,
  text:`${r.name}在田边用「${d.name}」从自有原桶引1份${waterLabel}，实际进田（${plot.at.x}, ${plot.at.y}）。桶水${bucketBefore}→${bucket.amount}份，田间有效水${before.toFixed(2)}→${fieldWater(field).toFixed(2)}，超量排走${drainage}，引水器耐用${wearBefore}→${p.durability}。${origin}`});
 noteLeasedFieldFact(w,plot.id,event);
 const use:IrrigationUse={receiptId,eventId:event.id,at:w.minute,actorId:r.id,designId:d.id,prototypeId:p.id,vesselId:bucket.id,
  plotId:plot.id,fieldGeneration:a.fieldGeneration,intake:{...a.intake},outlet:{...plot.at},bucketBefore,bucketAfter:bucket.amount,
  waterBefore,waterAfter:field.amounts.water,drained,wearBefore,wearAfter:p.durability,waterQuality:bucket.quality,...(spring?{spring}:{}),...(rawOrigin?{rawOrigin}:{})};
 uses.push(use);
 return null;
}
