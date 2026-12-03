import type {World,Vec} from '../shared/types.js';
import type {PartitionBlock,PartitionFixture,RegisteredParcel} from '../shared/land-partitions.js';
import {inLand,landOverlap} from '../shared/land-rights.js';

/** Existing real property keeps its owner, building entrance, beds and growing crop when only the ground is divided. */
export function partitionFixtures(w:World,parent:RegisteredParcel,blocks:PartitionBlock[]):PartitionFixture[]|string{
 const found:PartitionFixture[]=[];
 const area={at:parent,width:parent.width,height:parent.height};
 const fits=(b:PartitionBlock,at:Vec,width:number,height:number)=>inLand(b,at)&&inLand(b,{x:at.x+width-1,y:at.y+height-1});
 for(const house of w.buildings){
  const yard=w.construction?.yards[house.id];
  if(!landOverlap(area,house)&&!inLand(parent,house.door)&&!(yard&&landOverlap(area,{at:yard,...yard})))continue;
  const index=blocks.findIndex(b=>b.ownerId===house.ownerId&&fits(b,house.at,house.width,house.height)&&
   (!yard||fits(b,yard,yard.width,yard.height))&&(!inLand(parent,house.door)||inLand(b,house.door)));
  if(house.kind!=='home'||index<0)return '建筑、院落和原门口须完整留在原屋主取得的同一块地';
  found.push({kind:'home',id:house.id,ownerId:house.ownerId,block:index,at:{...house.at},width:house.width,height:house.height,
   access:{...house.door},...(yard?{yard:{...yard}}:{}),residents:[...house.residents],beds:house.capacity});
 }
 for(const field of w.plots){
  if(!inLand(parent,field.at))continue;
  const index=blocks.findIndex(b=>b.ownerId===field.ownerId&&inLand(b,field.at));
  if(index<0)return '农田须完整留在原耕作者取得的地内，保留在地作物';
  found.push({kind:'field',id:field.id,ownerId:field.ownerId,block:index,at:{...field.at},width:1,height:1,
   access:{...field.at},crop:field.crop?{definition:field.crop.definition,planted:field.crop.planted}:null});
 }
 return found.sort((a,b)=>a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
}
