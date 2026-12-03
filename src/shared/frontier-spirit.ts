import type {ValleySpiritBody,World} from './types.js';

export function isFrontierModelWorld(w:{id?:unknown;seed?:unknown;mode?:unknown;scenario?:unknown;map?:unknown;simulationOnly?:unknown;formalRainProvenance?:unknown;formalBerryFixtureAnchor?:unknown}){
 const garden=(w.map as World['map']|undefined)?.suzhouGarden?.version===1;
 const prefix=garden?'valley-formal-garden-':'valley-formal-frontier-';
 return w.mode==='formal'&&w.scenario==='frontier'&&Number.isSafeInteger(w.seed)&&w.id===prefix+w.seed&&!w.simulationOnly&&!w.formalRainProvenance&&!w.formalBerryFixtureAnchor;
}
export const supportsFrontierSpirit=(w:World)=>w.mode==='formal'&&w.scenario==='frontier'&&typeof w.id==='string'&&(w.id.startsWith('valley-frontier-local-')||isFrontierModelWorld(w))&&!w.simulationOnly&&!w.formalRainProvenance&&!w.formalBerryFixtureAnchor;
export interface FrontierSpiritState {
 body?:ValleySpiritBody;guard?:World['valleySpiritGuard'];authorizationId?:string;scopeId?:string;
 weatherIds?:string[];guardianIds?:string[];speedId?:string;
}
export const spiritGuardState=(w:World)=>supportsFrontierSpirit(w)?w.frontierSpirit?.guard:w.valleySpiritGuard;
export const frontierSpiritFacts=(w:Pick<World,'frontierSpirit'>)=>[
 ...(w.frontierSpirit?.weatherIds??[]),...(w.frontierSpirit?.guardianIds??[]),
 ...[w.frontierSpirit?.speedId,w.frontierSpirit?.authorizationId,w.frontierSpirit?.scopeId,w.frontierSpirit?.body?.lastMiracle?.eventId].filter((x):x is string=>!!x)
];
