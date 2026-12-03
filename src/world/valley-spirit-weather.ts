import type {World,WorldEvent} from '../shared/types.js';
import type {MvpClimateSnapshot} from '../shared/mvp-climate.js';
import {climateAtUs,climateDaylightAtUs,minuteToClimateUs,parseClimateUs} from './mvp-climate.js';
import {DAY} from './time.js';
import {supportsFrontierSpirit} from '../shared/frontier-spirit.js';

type Window={commandId:string;condition:World['weather'];start:number;end:number;accepted:number;revision:number;baseline:World['weather'];startUs:bigint;endUs:bigint;acceptedUs:bigint};
const cache=new WeakMap<WorldEvent[],{length:number;commands:Window[];windows:Window[]}>();
/** A later command supersedes any earlier overlapping window from its own
 * start. Retain the elapsed/preceding part; never revive a superseded tail.
 * Earlier future commands that do not overlap are untouched. */
function effectiveWindows(commands:Window[]):Window[]{
 let windows:Window[]=[];
 for(const next of commands){
  windows=windows.flatMap(old=>old.end<=next.start||old.start>=next.end?[old]:
   old.start<next.start?[{...old,end:next.start,endUs:next.startUs}]:[]);
  windows.push(next);
 }
 return windows.sort((a,b)=>a.start-b.start);
}
/** The ordinary event ledger already persists the schedule. Do not maintain a
 * second store or mutable timer; derive only from append-only native facts. */
export function refreshSpiritWeatherWindows(w:World,events:readonly WorldEvent[]=w.events):Window[]{
 const frontier=supportsFrontierSpirit(w);
 if(w.mode!=='validation'&&!frontier||!Array.isArray(w.events))return [];
 const commands:Window[]=[];
 for(const e of frontier?w.events:events){
  const fact=frontier?e.frontierSpiritEffect:e.valleySpiritEffect;
  if(fact?.effect.type!=='weather.set'||!('startsAt'in fact))continue;
  commands.push({commandId:fact.commandId,condition:fact.effect.condition,start:fact.startsAt,end:fact.endsAt,accepted:e.at,
   revision:Number(e.id.slice((w.id+':event:').length)),baseline:fact.previousWeather,
   startUs:parseClimateUs(minuteToClimateUs(fact.startsAt)),endUs:parseClimateUs(minuteToClimateUs(fact.endsAt)),acceptedUs:parseClimateUs(minuteToClimateUs(e.at))});
 }
 commands.sort((a,b)=>a.revision-b.revision);
 const windows=effectiveWindows(commands);
 cache.set(w.events,{length:w.events.length,commands,windows});
 return windows;
}
export function spiritWeatherWindows(w:World,proofThrough?:bigint):Window[]{
 if(w.mode!=='validation'&&!supportsFrontierSpirit(w)||!Array.isArray(w.events))return [];
 let cached=cache.get(w.events);
 if(cached?.length!==w.events.length){
  refreshSpiritWeatherWindows(w);
  cached=cache.get(w.events)!;
 }
 // Reconstruct what an older proof actually knew before applying the
 // precedence rule: filtering a present-day effective schedule would lose
 // old windows that were valid when the proof was committed.
 return proofThrough===undefined?cached.windows:effectiveWindows(cached.commands.filter(v=>v.acceptedUs<proofThrough));
}
/** A maturity proof completed before a later command must still validate against
 * the schedule that was actually known when that proof was produced. */
export function activeSpiritWeather(w:World,atUs:bigint,proofThrough?:bigint):Window|undefined{
 return spiritWeatherWindows(w,proofThrough).find(v=>v.startUs<=atUs&&atUs<v.endUs);
}
export function spiritWeatherCuts(w:World,from:bigint,through:bigint,proofThrough?:bigint):bigint[]{
 return spiritWeatherWindows(w,proofThrough)
  .flatMap(v=>[v.startUs,v.endUs]).filter(t=>t>=from&&t<=through);
}
export function worldClimateAtUs(w:World,atUs:string,proofThrough?:bigint):MvpClimateSnapshot{
 const natural=climateAtUs(w.seed,atUs),window=activeSpiritWeather(w,BigInt(atUs),proofThrough);
 if(!window)return natural;
 const rain=window.condition==='rain',cloudPermille=rain?950:200;
 // These are two explicit, bounded weather presets. Liquid rain is ensured
 // even where the natural sample would otherwise be snow/mixed.
 return {...natural,condition:window.condition,cloudPermille,precipitationPermille:rain?600:0,
  relativeHumidityPermille:rain?1000:Math.min(650,natural.relativeHumidityPermille),
  temperatureDeciC:rain?Math.max(20,natural.temperatureDeciC):natural.temperatureDeciC,
  daylightPermille:climateDaylightAtUs(atUs,cloudPermille)};
}
export const naturalLegacyWeather=(w:World,day:number):World['weather']=>((day*17+w.seed)%11)<3?'rain':'sun';
/** Replacing an active overlay must not save its weather as the natural
 * background to restore at the end of the new command. */
export function spiritLegacyWeatherBaseline(w:World):World['weather']{
 const day=Math.floor(w.minute/DAY),active=spiritWeatherWindows(w).find(v=>v.start<=w.minute&&w.minute<v.end);
 return !active?w.weather:Math.floor(active.start/DAY)===day&&active.start===active.accepted?active.baseline:naturalLegacyWeather(w,day);
}
/** Split the engine at real start/end boundaries, even for fractional clock
 * values. Nothing happens while its existing clock is paused. */
export function nextSpiritWeatherBoundary(w:World,from:number,through:number):number{
 let next=through;
 for(const v of spiritWeatherWindows(w))for(const at of [v.start,v.end])if(at>from&&at<next)next=at;
 return next;
}
/** Legacy daily weather and every existing consumer see the actual override. */
export function advanceSpiritLegacyWeather(w:World,from:number):boolean{
 const windows=spiritWeatherWindows(w),active=windows.find(v=>v.start<=w.minute&&w.minute<v.end);
 if(active){w.weather=active.condition;return true;}
 const ended=windows.find(v=>v.start<=from&&from<v.end&&v.end<=w.minute);
 if(!ended)return false;
 const day=Math.floor(w.minute/DAY);
 w.weather=Math.floor(ended.start/DAY)===day&&ended.start===ended.accepted?ended.baseline:naturalLegacyWeather(w,day);
 return true;
}
/** A short genuine rain interval can water legacy crops even if it has ended
 * before midnight. The new soil integrator measures its exact precipitation. */
export function spiritLegacyRainDuringDay(w:World,day:number,previousWeather:World['weather']):boolean{
 const start=day*DAY,end=start+DAY,windows=spiritWeatherWindows(w).filter(v=>v.start<end&&v.end>start);
 if(!windows.length)return previousWeather==='rain';
 if(windows.some(v=>v.condition==='rain'))return true;
 const first=windows[0],baseline=first.start===first.accepted&&Math.floor(first.start/DAY)===day?first.baseline:naturalLegacyWeather(w,day);
 if(baseline!=='rain')return false;
 // Effective windows cannot overlap. Partial sunshine does not un-water rain
 // that already occurred earlier or later in the same natural rainy day.
 return windows.reduce((n,v)=>n+Math.min(end,v.end)-Math.max(start,v.start),0)<DAY;
}
