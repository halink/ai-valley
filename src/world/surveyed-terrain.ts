import type {Resource,Tile,Vec} from '../shared/types.js';
import type {RegionEdge} from '../shared/region-survey.js';
import type {RegionPlan} from './region-extension.js';

export type SurveyTerrain='woodland'|'rockledge'|'backwater';
export const terrainDescription:Record<SurveyTerrain,string>={
 woodland:'林坡，见两处林木和一丛浆果；北侧坡缘有裸岩',
 rockledge:'岩台，见一处露岩与一丛浆果；岩壁阻隔侧坡',
 backwater:'回水湾，见浅水、沙岸、一眼泉和一丛浆果',
};
export function surveyTerrain(seed:number,at:Vec,edge:RegionEdge):SurveyTerrain{
 const variant=Math.abs((Math.imul(seed,31)^Math.imul(at.x,73856093)^Math.imul(at.y,19349663)^(edge==='east'?7:11))|0)%3;
 return (['woodland','rockledge','backwater'] as const)[variant];
}

/** The center trail stays walkable. Each observed natural source has its own address and finite stock. */
export function surveyedTerrain(id:string,at:Vec,edge:RegionEdge,kind:SurveyTerrain,minute:number){
 const cells:Array<{at:Vec;tile:Tile}>=[],sources:RegionPlan['sources']=[];
 const pos=(depth:number,across:number)=>edge==='east'?{x:at.x+depth,y:at.y+across}:{x:at.x+across,y:at.y+depth};
 function source(type:Resource['kind'],depth:number,across:number,amount:number,days:number,deepLayers?:[number,number]){
  const location=pos(depth,across);
  sources.push({resource:{id:`region:${id}:${type}-${depth}-${across}`,kind:type,at:location,amount,max:amount,regrowthDays:days,lastHarvest:minute},...(deepLayers?{deepLayers}:{})});
 }
 if(kind==='woodland'){
  cells.push({at:pos(6,-3),tile:'cliff'},{at:pos(7,-3),tile:'cliff'});
  source('tree',2,-1,6,28);source('tree',5,2,9,28);
 }else if(kind==='rockledge'){
  for(let d=2;d<=7;d++)cells.push({at:pos(d,-3),tile:'cliff'});
  source('rock',3,-2,6,0,[4,2]);
 }else{
  for(let d=2;d<=7;d++)for(const offset of [1,2,3])cells.push({at:pos(d,offset),tile:offset===1?'sand':'water'});
  source('spring',3,-1,18,1);
 }
 source('bush',4,0,5,4);
 return {cells,sources};
}
