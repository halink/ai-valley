import type {Resident,World,WorldEvent} from '../shared/types.js';
import {ageYears} from './time.js';
import {advanceMvpThirst,mvpThirst} from './mvp-drinking.js';
import {physiology} from './physiology.js';
import {needHealthDrain} from './decision-protection.js';
import {recordDeath} from './life.js';
import {emitEvent} from './events.js';
import {same,walkable} from './navigation.js';

export const southGate={x:21,y:35};
export function canLeaveSouthGate(w:World,r:Resident){
 return !!w.mvpBasin&&r.residency==='resident'&&r.status==='alive'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18&&
  r.hunger<35&&r.energy>=70&&r.health>=60&&(mvpThirst(w,r)??0)<50;
}
export function checkSouthGate(w:World,r:Resident,atGate:boolean){
 return !walkable(w,southGate)||atGate&&(r.inside!==null||!same(r.at,southGate))?'本人须先沿可走的路抵达实际南口':null;
}
export function travelNeeds(w:World,r:Resident,minutes:number):boolean{
 const body=physiology(w,r);
 advanceMvpThirst(w,r,minutes);
 r.hunger=Math.min(100,r.hunger+body.hungerPerMinute*minutes);
 r.energy=Math.max(0,r.energy-body.energyPerMinute*minutes);
 const loss=needHealthDrain(w,r);
 r.health=Math.max(0,r.health-(loss.hunger+loss.exhaustion)*minutes);
 if(r.health<=0){recordDeath(w,r);return false;}
 return true;
}
export function witnessRegionalWork(w:World,r:Resident,event:WorldEvent):void{
 delete event.observerOnly;event.witnesses=[r.id];
 r.memories.push({eventId:event.id,receivedAt:w.minute,source:'self',text:event.text});
 if(r.memories.length>80)r.memories.shift();
}
export function returnSouthGate(w:World,r:Resident,cargo:string):void{
 r.residency='resident';delete r.regionalLocation;
 r.at={...southGate};r.roomAt=null;r.inside=null;
 r.plan=null;r.activity=null;r.revision++;r.decisionDue=w.minute;
 emitEvent(w,{kind:'arrival',actors:[r.id],place:{...southGate},text:r.name+'沿原路返回南口'+(cargo?'，随身带回 '+cargo+'。':'。')});
}
