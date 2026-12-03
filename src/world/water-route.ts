import {disasterContains} from '../shared/frontier-hazards.js';
import type {Vec,World} from '../shared/types.js';import type {InfrastructureAsset} from '../shared/infrastructure.js';import {distance,same,walkable} from './navigation.js';
const offsets=[[1,0],[-1,0],[0,1],[0,-1]] as const;
/** Under an authored high arch the water stays present, independent of temporary closure. */
export function waterPassage(w:World,p:Vec):boolean {
 if(!Number.isInteger(p.x)||!Number.isInteger(p.y)||p.x<0||p.y<0||p.x>=w.map.width||p.y>=w.map.height)return false;
 const tile=w.map.tiles[p.y*w.map.width+p.x];
 return tile==='water'||tile==='bridge'&&!!w.map.suzhouGarden?.features.some(f=>f.kind==='garden_bridge'&&f.navigableBelow&&same(f.at,p));
}
export const waterOpen=(w:World,p:Vec)=>waterPassage(w,p)&&!w.frontierHazards?.disasters.some(d=>d.kind==='flashFlood'&&d.phase==='active'&&d.footprint&&disasterContains(d,p));
/** Moor on open water beside an actual pier. A high arch is a passage without a berth. */
export function berth(w:World,d?:InfrastructureAsset,exact?:Vec){if(!d||d.kind!=='dock'||d.condition<=0||d.retiredAt!==null||!walkable(w,d.access))return null;for(const tile of [...d.tiles].sort((a,b)=>distance(b.at,d.access)-distance(a.at,d.access)))if(walkable(w,tile.at))for(const [dx,dy]of offsets){const at={x:tile.at.x+dx,y:tile.at.y+dy};if(waterOpen(w,at)&&w.map.tiles[at.y*w.map.width+at.x]==='water'&&(!exact||same(at,exact)))return {water:at,land:{...tile.at}};}return null;}
export function waterRoute(w:World,from:Vec,to:Vec):Vec[]|null {if(!waterOpen(w,from)||!waterOpen(w,to))return null;if(same(from,to))return [];const {width,height}=w.map,n=width*height,start=from.y*width+from.x,end=to.y*width+to.x,previous=new Int32Array(n),queue=new Int32Array(n);let head=0,tail=0;previous[start]=start+1;queue[tail++]=start;while(head<tail){const i=queue[head++],x=i%width,y=Math.floor(i/width);for(const [dx,dy]of offsets){const nx=x+dx,ny=y+dy,j=ny*width+nx;if(nx<0||ny<0||nx>=width||ny>=height||previous[j]||!waterOpen(w,{x:nx,y:ny}))continue;previous[j]=i+1;if(j===end){const route:Vec[]=[];for(let p=end;p!==start;p=previous[p]-1)route.push({x:p%width,y:Math.floor(p/width)});return route.reverse();}queue[tail++]=j;}}return null;}
