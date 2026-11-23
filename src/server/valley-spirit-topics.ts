import type {ValleySpiritAlmanacPacket} from './valley-spirit-almanac.js';

type Point=ValleySpiritAlmanacPacket['points'][number];
const COVERAGE='actual-selected-weather-points' as const;
const topicSpecs=[['weather-point',['latest']],['temperature-point',['latest']],['humidity-point',['latest']],['temperature-two-points',['oldest','latest']],['humidity-two-points',['oldest','latest']]] as const;
type TopicKind=typeof topicSpecs[number][0];
function fieldForKind(kind:TopicKind){
 return kind.startsWith('temperature-')?'temperatureDeciC':kind.startsWith('humidity-')?'relativeHumidityPermille':'condition';
}
/** Pure presentation for the private owner after separate exact grants are
 * validated. No public archive authority and no persistent identifiers. */
export function nativeSeasonalWeatherPairMenu(early:Omit<Point,'sourceRef'>,late:Omit<Point,'sourceRef'>){
 if(!Number.isSafeInteger(early.minute)||!Number.isSafeInteger(late.minute)||early.minute%60!==0||late.minute!==early.minute+60)return null;
 const sites={oldest:{point:early,ref:'point-1'},latest:{point:late,ref:'point-2'}} as const;
 return Object.freeze({menuVersion:1 as const,coverage:COVERAGE,options:Object.freeze(topicSpecs.map(([kind,targets],index)=>{
  const field=fieldForKind(kind);
  return Object.freeze({number:index+1,kind,evidence:Object.freeze(targets.map(k=>{
   const {ref,point}=sites[k];
   return Object.freeze({ref,observedMinute:point.minute,field,value:point[field]});
  }))});
 }))});
}
