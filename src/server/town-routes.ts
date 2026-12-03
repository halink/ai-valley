import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Vec,World} from '../shared/types.js';
import {baseFormalRegions} from '../shared/formal-regions.js';
import {distance,findPath,same,walkable} from '../world/navigation.js';
import {terrainRevision} from './landscape.js';

interface Landmark {id:string;name:string;at:Vec;marker?:Vec;circuit?:true;sequence?:true;}
function regionalLanding(w:World,r:ReturnType<typeof baseFormalRegions>[number]):Landmark {
 const point:Landmark={id:'region/'+r.id,name:r.name,at:r.landmark};
 if(walkable(w,r.landmark))return point;
 // Choose the nearest standing point to the map label, keeping the recorded region and label.
 const b=r.bounds;
 for(let radius=1;radius<b.width+b.height;radius++){
  for(let dy=-radius;dy<=radius;dy++){
   const y=r.landmark.y+dy,dx=radius-Math.abs(dy);
   if(y<b.y||y>=b.y+b.height)continue;
   for(const x of dx===0?[r.landmark.x]:[r.landmark.x-dx,r.landmark.x+dx]){
    if(x>=b.x&&x<b.x+b.width&&walkable(w,{x,y}))return {...point,name:r.name+' · 地标旁落脚点',at:{x,y},marker:r.landmark};
   }
  }
 }
 return point;
}
function gardenLandings(w:World){
 const named=new Map<string,Landmark>();
 for(const {name,at} of w.map.suzhouGarden?.features??[]){
  if(name&&!named.has(name)&&walkable(w,at))named.set(name,{id:`garden/${at.x},${at.y}`,name,at});
 }
 return named.values();
}
function courtLandings(w:World,courses:Map<string,Vec[]>):Landmark[]{
 const layout=w.map.suzhouGarden;
 const districts=(layout?.districts??[]).flatMap(({id,garden}):Landmark[]=>{
  if(!garden)return [];
  const prefix='court/'+id+'/';
  const places:Landmark[]=[
   {id:prefix+'entry',name:garden.name+'入口',at:garden.entry},
   {id:prefix+'use',name:garden.name+' · '+garden.use.name,at:garden.use.at},
  ];
  if(garden.exit)places.push({id:prefix+'exit',name:garden.name+'出口',at:garden.exit});
  if(garden.shore)places.push({id:prefix+'shore',name:garden.name+'水岸',at:garden.shore});
  if(garden.pavilion&&garden.pavilionName)places.push({id:prefix+'pavilion',name:garden.pavilionName,at:garden.pavilion});
  if(garden.view)places.push({id:prefix+'view',name:garden.view.name,at:garden.view.from});
  if(garden.loop){
   const id=prefix+'circuit';courses.set(id,garden.loop);
   places.push({id,name:garden.name+' · 绕园一周',at:garden.entry,circuit:true});
  }
  const routeEnd=garden.route?.at(-1);
  if(garden.route&&routeEnd){
   const id=prefix+'sequence';courses.set(id,garden.route);
   places.push({id,name:garden.name+' · 入院动线',at:routeEnd,sequence:true});
  }
  return places;
 });
 for(const compound of layout?.compounds??[]){
  const prefix='compound/'+compound.id+'/';
  const id=prefix+'sequence';courses.set(id,compound.route);
  districts.push({id:prefix+'entry',name:compound.name+'巷门',at:compound.entry},
   {id,name:compound.name+' · 入院动线',at:compound.door,sequence:true});
 }
 return districts;
}
export function townRoute(w:World,fromId:string,toId:string) {
 const temple=w.map.suzhouGarden?.temple;
 const courses=new Map<string,Vec[]>();
 const places:Landmark[]=[
  ...w.buildings.map(b=>({id:'door/'+b.id,name:b.name+'门口',at:b.door})),
  {id:'gate',name:'对外谷口',at:w.map.entrance},
  ...(w.industry?.frontierShore?[{id:'shore',name:w.map.suzhouGarden?'柳汀钓岸':'河湾钓岸',at:w.industry.frontierShore}]:[]),
  ...(temple?[{id:'temple/gate',name:temple.name+'山门',at:temple.gate},{id:'temple/altar',name:temple.name+'正殿前',at:temple.altar}]:[]),
  ...baseFormalRegions(w.map).map(r=>regionalLanding(w,r)),
  ...courtLandings(w,courses),
  ...gardenLandings(w),
  ...(w.regions??[]).map(region=>({id:'surveyed/'+region.id,name:`${region.name}入口（${region.access.x},${region.access.y}）`,at:region.access})),
  ...w.resources.filter(s=>s.kind==='spring').map(s=>({id:'spring/'+s.id,name:`井泉（${s.at.x},${s.at.y}）`,at:s.at})),
  ...w.plots.map(p=>({id:'field/'+p.id,name:`${w.residents.find(r=>r.id===p.ownerId)?.name??'公共'}的田（${p.at.x},${p.at.y}）`,at:p.at})),
  ...(w.infrastructure?.assets??[]).filter(a=>a.retiredAt===null).map(a=>({id:'asset/'+a.id,name:a.name,at:a.access})),
 ];
 const start=places.find(p=>p.id===fromId),end=places.find(p=>p.id===toId);
 const header={worldId:w.id,revision:w.revision,minute:w.minute,mapRevision:terrainRevision(w.map),places,fromId,toId};
 if(!start||!end)return {...header,reason:'所选地点已离开当前地图。'};
 if(!walkable(w,start.at)||!walkable(w,end.at))return {...header,reason:'起点或终点当前无法站立。'};
 const course=courses.get(toId);
 if(course){
  const first=course[0],last=course.at(-1);
  if(!first||!last||course.length<(end.circuit?5:2)||!same(last,end.at)||(end.circuit&&!same(first,end.at)))
   return {...header,reason:'此处的院内动线尚未登记。'};
  if(!walkable(w,first)||course.slice(1).some((at,i)=>distance(at,course[i])!==1||!walkable(w,at,course[i])))
   return {...header,reason:'现有围栏、工地或险情阻断了院内动线。'};
 }
 const path=findPath(w,start.at,course?.[0]??end.at);
 if(!path)return {...header,reason:'当前地形、工地或险情阻断了两点之间的陆路。'};
 if(course)path.push(...course.slice(1));
 const turns:Vec[]=[start.at];
 let previous=start.at,dx=0,dy=0,road=0,bridge=0;
 const visited=new Set<number>();
 for(const at of path){
  const x=at.x-previous.x,y=at.y-previous.y;
  if((dx||dy)&&(x!==dx||y!==dy))turns.push(previous);
  const index=at.y*w.map.width+at.x;
  const tile=w.map.tiles[index];
  if(tile==='road')road++;
  if(tile==='bridge')bridge++;
  visited.add(index);
  dx=x;dy=y;previous=at;
 }
 if(path.length)turns.push(previous);
 const crossings=(w.infrastructure?.assets??[]).filter(a=>a.retiredAt===null&&a.condition>0&&a.tiles.some(t=>visited.has(t.at.y*w.map.width+t.at.x))).map(a=>a.name);
 return {...header,steps:path.length,road,bridge,crossings,turns:turns.length<=4096?turns:[],reason:''};
}

export function townRouteRequest(req:IncomingMessage,res:ServerResponse,readWorld:()=>World):boolean {
 if((req.url??'').split('?')[0]!=='/ai-town/api/town-route')return false;
 const reply=(status:number,data:unknown)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(req.method==='HEAD'?undefined:JSON.stringify(data));
 };
 if(!['GET','HEAD'].includes(req.method??'')){reply(405,{error:'read_only'});return true;}
 const w=readWorld(),params=new URL(req.url!,'http://localhost').searchParams;
 if([...params.keys()].some(k=>!['world','from','to'].includes(k)||params.getAll(k).length!==1)){reply(400,{error:'invalid_route'});return true;}
 if(params.get('world')!==w.id){reply(409,{error:'world_changed'});return true;}
 reply(200,townRoute(w,params.get('from')??'door/frontier-hall',params.get('to')??'region/east-bank'));
 return true;
}
