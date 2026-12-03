import {validateParcelLeases,assertParcelLeaseAdvance} from '../shared/parcel-leases.js';
import {validateConsignments,assertConsignmentAdvance} from '../shared/consignment-validation.js';
import {validateFreightSplits,assertFreightSplitAdvance} from '../shared/freight-split-validation.js';
import {validateCareReliefs,assertCareReliefAdvance} from '../shared/care-relief-validation.js';
import {validateAidRelays,assertAidRelayAdvance} from '../shared/aid-relay-validation.js';
import {validateWaterRescues,assertWaterRescueAdvance} from '../shared/water-rescue-validation.js';
import {validateFlumeReceipts,assertFlumeReceiptAdvance} from './irrigation-validation.js';
import {validateStationDependents,assertStationDependentAdvance} from '../shared/station-dependent-validation.js';
import {validateClinicBirths,assertClinicBirthAdvance} from '../shared/clinic-birth-validation.js';
import {validatePartitionRegister,assertPartitionAdvance} from '../shared/land-partition-validation.js';
import {validateJointTitles} from './joint-titles.js';
import {advanceHeat,noteBodyDrink,prepareFrontierBody,validateFrontierBody} from './frontier-body.js';
import {calendar} from './time.js';
import type {Resident,World,Plot} from '../shared/types.js';
import {CULTIVARS,cultivarKeys,temperatureFactor,type Cultivar} from '../shared/mvp-agriculture.js';
import {seasonalDefinition,type FrontierField,type FrontierSeasons} from '../shared/frontier-seasons.js';
import {GROWTH_DENOMINATOR,cropTarget} from './mvp-agriculture.js';
import {agriculturePrefix} from './mvp-agriculture-solver.js';
import {SOIL_DENOMINATOR as D} from './mvp-soil-solver.js';
import {validateSoilAmounts,worldSoilRatesAt,worldSoilWeatherCell} from './mvp-soil.js';
import {minuteToClimateUs} from './mvp-climate.js';
import {worldClimateAtUs} from './valley-spirit-weather.js';
import {advanceRainwater} from './rainwater.js';
import {emitLedgerEvent} from './events.js';
import {canObserveOutdoors} from './outdoor-observation.js';
import {findPath} from './navigation.js';

const dailyThirst=1_440_000_000;
const newField=():FrontierField=>({generation:0,harvestRound:0,amounts:{water:String(50n*D),initial:String(50n*D),snow:'0',rainIn:'0',snowIn:'0',melt:'0',irrigation:'0',evaporation:'0',drainage:'0',cropUse:'0'}});
export const fieldCultivar=(id:string|undefined)=>cultivarKeys.find(c=>seasonalDefinition(c)===id);

/** Fresh, explicitly selected game profile only. Loading a historical save does not grant seeds or assign past thirst. */
export function initializeFrontierSeasons(w:World):void {
 if(w.frontierSeasons)return;
 if(w.mode!=='formal'||w.scenario!=='frontier')throw Error('frontier_seasons_world');
 const at=minuteToClimateUs(w.minute);
 const plots=w.plots.filter(p=>{const owner=w.residents.find(r=>r.id===p.ownerId&&r.status==='alive'&&r.residency!=='outside');return owner&&findPath(w,owner.at,p.at)!==null;});
 const initial=Math.min(plots.length,2*new Set(plots.map(p=>p.ownerId)).size);
 const grants={} as FrontierSeasons['grants'];
 for(const c of cultivarKeys){
  const k=CULTIVARS[c],id='crop/frontier-'+c;
  grants[c]={id:w.id+':frontier-cultivars-v1:'+c,initial,stock:initial,claims:{}};
  w.definitions[seasonalDefinition(c)]={id,version:1,kind:'recipe',cost:{[k.seed]:1},dependencies:[],minutes:k.days*1440,data:{name:k.name,growthDays:k.days,seasons:[...k.seasons],yield:3,output:k.root}};
 }
 w.frontierSeasons={version:1,worldId:w.id,adoptedUs:at,lastUs:at,fields:Object.fromEntries(w.plots.map(p=>[p.id,newField()])),grants,
  thirst:Object.fromEntries(w.residents.filter(r=>r.status==='alive'&&r.residency!=='outside').map(r=>[r.id,0]))};
 const hall=w.buildings.find(b=>b.id==='frontier-hall')!;
 emitLedgerEvent(w,{kind:'production',actors:[],place:hall.door,text:`四季田作启用，共屋有限种源按开局可达的田与田主分别登记春秋、夏、冬三种，各${initial}份。田地自此时以有效水50起记，口渴自此时记录。`});
}

export function validateFrontierSeasons(w:World):void {
 validateWaterRescues(w);
 validateFlumeReceipts(w);
 validateAidRelays(w);
 validateFreightSplits(w);validateCareReliefs(w);validateStationDependents(w);validateClinicBirths(w);validateJointTitles(w);validateParcelLeases(w);validatePartitionRegister(w);validateConsignments(w);
 if(!Object.hasOwn(w,'frontierSeasons')){
  if(cultivarKeys.some(c=>w.definitions?.[seasonalDefinition(c)])||w.plots?.some(p=>fieldCultivar(p.crop?.definition)))throw Error('frontier_seasons_missing_profile');
  return;
 }
 const s=w.frontierSeasons;
 if(!s||w.mode!=='formal'||w.scenario!=='frontier'||s.version!==1||s.worldId!==w.id||s.lastUs!==minuteToClimateUs(w.minute)||!/^(0|[1-9]\d*)$/.test(s.adoptedUs)||BigInt(s.adoptedUs)>BigInt(s.lastUs))throw Error('frontier_seasons_invalid_clock');
 for(const c of cultivarKeys){
  const g=s.grants[c],k=CULTIVARS[c],def=w.definitions[seasonalDefinition(c)];
  if(!def||def.cost?.[k.seed]!==1||def.data.output!==k.root||def.data.growthDays!==k.days||!g||g.id!==w.id+':frontier-cultivars-v1:'+c||!Number.isSafeInteger(g.initial)||!Number.isSafeInteger(g.stock)||g.stock<0||g.stock+Object.keys(g.claims).length!==g.initial)throw Error('frontier_seasons_invalid_grant');
 }
 for(const field of Object.values(s.fields)){
  if(!Number.isSafeInteger(field.generation)||field.generation<0||!Number.isSafeInteger(field.harvestRound)||field.harvestRound<0||field.harvestRound>field.generation)throw Error('frontier_seasons_invalid_field');
  validateSoilAmounts(field.amounts,true);
 }
 for(const p of w.plots){
  if(!s.fields[p.id])throw Error('frontier_seasons_missing_field');
  const c=fieldCultivar(p.crop?.definition);
  if(c&&(!p.crop?.seasonalGrowth||!/^(0|[1-9]\d*)$/.test(p.crop.seasonalGrowth)||BigInt(p.crop.seasonalGrowth)>cropTarget(c)))throw Error('frontier_seasons_invalid_crop');
 }
 validateFrontierBody(w,s.body);
 for(const n of Object.values(s.thirst))if(!Number.isSafeInteger(n)||n<0||n>dailyThirst)throw Error('frontier_seasons_invalid_thirst');
}

export function assertFrontierSeasonsAdvance(previous:World,next:World):void {
 assertWaterRescueAdvance(previous,next);
 assertFlumeReceiptAdvance(previous,next);
 assertAidRelayAdvance(previous,next);
 assertFreightSplitAdvance(previous,next);assertCareReliefAdvance(previous,next);assertStationDependentAdvance(previous,next);assertClinicBirthAdvance(previous,next);assertParcelLeaseAdvance(previous,next);assertPartitionAdvance(previous,next);assertConsignmentAdvance(previous,next);
 const before=previous.frontierSeasons,after=next.frontierSeasons;
 if(!before&&!after)return;
 if(!before||!after||before.worldId!==after.worldId||before.adoptedUs!==after.adoptedUs||BigInt(after.lastUs)<BigInt(before.lastUs))throw Error('frontier_seasons_profile_changed');
 const priorTitles=previous.production?.jointTitles,nextTitles=next.production?.jointTitles;
 if(priorTitles&&(!nextTitles||priorTitles.adoptedAt!==nextTitles.adoptedAt||priorTitles.titles.length>nextTitles.titles.length||priorTitles.titles.some((t,i)=>{const n=nextTitles.titles[i];return t.id!==n.id||t.estate!==n.estate||t.assetKind!==n.assetKind||t.assetId!==n.assetId||t.openedAt!==n.openedAt||t.purchasedBy!==null&&t.purchasedBy!==n.purchasedBy||t.partitionedBy&&t.partitionedBy!==n.partitionedBy||t.buyouts.length>n.buyouts.length;})))throw Error('frontier_joint_titles_rewound');
 if(before.body&&(!after.body||before.body.requestedAt!==after.body.requestedAt||Object.entries(before.body.people).some(([id,p])=>{const n=after.body!.people[id];return !n||n.extraThirstUs<p.extraThirstUs||n.heatEnergy<p.heatEnergy||n.fatigue<p.fatigue||p.firstQualified!==null&&n.firstQualified!==p.firstQualified;})))throw Error('frontier_body_rewound');
 for(const c of cultivarKeys){
  const old=before.grants[c],current=after.grants[c];
  if(old.id!==current.id||old.initial!==current.initial||current.stock>old.stock||Object.entries(old.claims).some(([k,event])=>current.claims[k]!==event))throw Error('frontier_seasons_grant_rewritten');
 }
 for(const [id,old] of Object.entries(before.fields)){
  const field=after.fields[id];if(!field||field.generation<old.generation||field.harvestRound<old.harvestRound)throw Error('frontier_seasons_field_rewound');
 }
}

export function frontierPersonalWeather(w:World,r:Resident):string|undefined {
 if(!w.frontierSeasons)return;
 if(!canObserveOutdoors(w,r))return '此处无法亲见户外天气';
 const now=worldClimateAtUs(w,w.frontierSeasons.lastUs);
 const label={rain:'下雨',sun:'晴天',cloud:'阴天',snow:'下雪',mixed:'雨雪混杂'}[now.condition];
 return '眼前'+label+'，室外气温约'+Math.round(now.temperatureDeciC/10)+'℃';
}

export function frontierThirst(w:World,r:Resident):number|undefined {
 const n=w.frontierSeasons?.thirst[r.id];return n===undefined?undefined:100*n/dailyThirst;
}
export function setFrontierThirst(w:World,r:Resident,value:number):number|undefined {
 const state=w.frontierSeasons;
 if(!state||state.thirst[r.id]===undefined||!Number.isFinite(value)||value<0||value>100)return;
 state.thirst[r.id]=Math.round(value*dailyThirst/100);
 return frontierThirst(w,r);
}
export function relieveFrontierThirst(w:World,id:string,quantity:number):string {
 const state=w.frontierSeasons;
 if(!state||state.thirst[id]===undefined)return '此世界沿用供水阶段规则。';
 const before=state.thirst[id],after=Math.max(0,before-quantity*dailyThirst/2);
 state.thirst[id]=after;
 noteBodyDrink(w,id);
 return `实际饮用者口渴由${(100*before/dailyThirst).toFixed(1)}降至${(100*after/dailyThirst).toFixed(1)}。`;
}

export function addFrontierIrrigation(w:World,id:string,quantity=30,source:'irrigation'|'spiritWater'='irrigation'):void {
 const a=w.frontierSeasons?.fields[id]?.amounts;if(!a)return;
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100)throw Error('frontier_water_amount');
 const extra=BigInt(quantity)*D,old=BigInt(a.water),newWater=old+extra>100n*D?100n*D:old+extra;
 a[source]=String(BigInt(a[source]??'0')+extra);a.drainage=String(BigInt(a.drainage)+old+extra-newWater);a.water=String(newWater);
}
export function noteFrontierLandChange(w:World,p:Plot,harvested=false):void {
 const s=w.frontierSeasons;if(!s)return;
 const field=s.fields[p.id]??=newField();field.generation++;if(harvested)field.harvestRound++;
}
const dayGrowth=GROWTH_DENOMINATOR*1_440_000_000n;
const growthDays=(progress:bigint)=>Number(progress*1_000_000n/dayGrowth)/1_000_000;
export function damageFrontierCrop(p:Plot,lostTenths:number):void {
 if(!p.crop)return;
 if(!fieldCultivar(p.crop.definition)){p.crop.growth=Math.max(0,p.crop.growth-lostTenths/10);return;}
 const reduced=BigInt(p.crop.seasonalGrowth!)-dayGrowth*BigInt(lostTenths)/10n;
 const progress=reduced>0n?reduced:0n;
 p.crop.seasonalGrowth=String(progress);p.crop.growth=growthDays(progress);
}
export const fieldWater=(f:FrontierField)=>Number(BigInt(f.amounts.water)*100n/D)/100;

export function advanceFrontierSeasons(w:World,from:number):void {
 const state=w.frontierSeasons;if(!state)return;
 const start=BigInt(minuteToClimateUs(from)),end=BigInt(minuteToClimateUs(w.minute));
 if(state.lastUs!==String(start)||end<start)throw Error('frontier_seasons_clock_discontinuity');
 prepareFrontierBody(w);
 for(const r of w.residents)if(r.status==='alive'&&r.residency!=='outside')state.thirst[r.id]=Math.min(dailyThirst,(state.thirst[r.id]??0)+Number(end-start));
 // Many fields have identical histories. Integrate equal inputs once, then publish independent field balances.
 const groups=new Map<string,{plots:Plot[];field:FrontierField;c?:Cultivar;progress:string}>();
 for(const p of w.plots){
  const field=state.fields[p.id]??=newField(),c=fieldCultivar(p.crop?.definition),progress=p.crop?.seasonalGrowth??'0';
  const key=JSON.stringify([field.amounts,c,progress]);
  const group=groups.get(key);if(group)group.plots.push(p);else groups.set(key,{plots:[p],field,c,progress});
 }
 let liquidRainUs=0;
 for(let at=start;at<end;){
  const cell=worldSoilWeatherCell(w,at),sample=cell.sampleUs,until=BigInt(cell.cellEndUs),stop=until<end?until:end;
  if(stop<=at)throw Error('frontier_seasons_invalid_interval');
  const rates=worldSoilRatesAt(w,sample),weather=worldClimateAtUs(w,sample),temperature=weather.temperatureDeciC;
  if(weather.condition==='rain')liquidRainUs+=Number(stop-at);
  if(state.body)advanceHeat(w,at,stop,temperature,weather.relativeHumidityPermille);
  for(const group of groups.values()){
   const c=group.c;
   const value=agriculturePrefix(group.field.amounts,rates,stop-at,c?{temperatureFactor:temperatureFactor(c,temperature),target:String(cropTarget(c)),progress:group.progress}:null);
   group.field.amounts=value.amounts;
   if(c)group.progress=value.progress!;
  }
  at=stop;
 }
 advanceRainwater(w,liquidRainUs);
 for(const group of groups.values())for(const p of group.plots){
  state.fields[p.id].amounts={...group.field.amounts};
  if(group.c&&p.crop){p.crop.seasonalGrowth=group.progress;p.crop.growth=growthDays(BigInt(group.progress));}
 }
 state.lastUs=String(end);
}

export function frontierSeasonObservation(w:World){
 const s=w.frontierSeasons;if(!s)return undefined;
 const {previewOnly:_,...observed}=worldClimateAtUs(w,s.lastUs);
 const weather={...observed,schemaVersion:3,agriculture:true};
 const soil:Record<string,Record<string,number>>={},plots:Record<string,object>={};
 for(const p of w.plots){
  const f=s.fields[p.id];if(!f)continue;
  const values=Object.fromEntries(Object.entries(f.amounts).map(([key,value])=>[key,Number(BigInt(value)*1000n/D)/1000]));
  soil[p.id]={...values,paw:values.water,snowWater:values.snow};
  const c=fieldCultivar(p.crop?.definition);
  if(!p.crop||!c)continue;
  const k=CULTIVARS[c],mature=p.crop.growth>=k.days,water=fieldWater(f),t=temperatureFactor(c,weather.temperatureDeciC);
  const limitedBy=mature?'mature':t<400&&water<30?'temperature-and-water':t<400?'temperature':water<30?'water':'none';
  plots[p.id]={plotId:p.id,kind:'climate',name:k.name,cultivar:c,mature,limitedBy,growthDays:p.crop.growth,targetDays:k.days,progressPermille:Math.min(1000,Math.floor(p.crop.growth/k.days*1000))};
 }
 return {version:1,atUs:s.lastUs,weather,soil,plots,seedStock:cultivarKeys.map(c=>({cultivar:c,name:CULTIVARS[c].name,stock:s.grants[c].stock,initial:s.grants[c].initial,canSow:(CULTIVARS[c].seasons as readonly string[]).includes(calendar(w.minute).season)}))};
}
