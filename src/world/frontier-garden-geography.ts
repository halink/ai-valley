import {gardenPlans} from './frontier-garden-courts.js';
import {homeCourtPlans} from './frontier-garden-homes.js';
import {insideGardenBounds,type GardenCourt,type GardenBounds,type GardenCourtPaving,type GardenDistrict,type GardenFeature,type GardenFeatureKind,type GardenRange,type SuzhouGardenLayout} from '../shared/suzhou-garden.js';
import type {Resource, Tile, Vec} from '../shared/types.js';
import type {createFrontierGeography} from './formal-geography.js';

const width=168,height=120;
type Pair=readonly [number,number];
const at=(x:number,y:number):Vec=>({x,y});
const box=(x:number,y:number,width:number,height:number):GardenBounds=>({x,y,width,height});
const index=(x:number,y:number)=>y*width+x;
const inside=(x:number,y:number)=>x>=0&&y>=0&&x<width&&y<height;
const rectangle=(x:number,y:number,w:number,h:number)=>Array.from({length:w*h},(_,i)=>at(x+i%w,y+Math.floor(i/w)));
const districts:GardenDistrict[]=[
 {id:'bamboo-court',name:'听竹北院',at:at(48,41),bounds:box(0,0,62,53),description:'山雀居南便门通向田埂，东巷门厅经照壁转入天井。出院沿涧可到西面的短桥。'},
 {id:'upper-pond',name:'叠石上池',at:at(81,33),bounds:box(62,0,52,53),description:'上池在叠石南面展宽。湖水沿东侧河汊流向园外。'},
 {id:'quarry',name:'云根石坞',at:at(145,33),bounds:box(114,0,54,53),description:'石坞的可采露头散在岩脊前。山脚曲径从东宅通往北面。'},
 {id:'orchard',name:'藤院果塍',at:at(36,87),bounds:box(0,53,62,39),description:'紫藤小院以西为畜舍和草场，院门外种着果丛，沿水田埂可转入西涧。'},
 {id:'hall',name:'涵水中庭',at:at(77,77),bounds:box(62,53,52,39),description:'池南共屋与水榭相望。石铺巷穿过花墙，折廊沿池通往两岸。'},
 {id:'east-bank',name:'柳汀渔里',at:at(130,69),bounds:box(114,53,54,39),description:'河柳堂临东汊，鱼竿的主人住在短堤旁。水道经柳林通向东界。'},
 {id:'west-grove',name:'西圃梅林',at:at(30,100),bounds:box(0,92,62,28),description:'果塍南边留有建地、疏林和旧田埂，西侧林道可走到边界。'},
 {id:'gate',name:'南园曲巷',at:at(68,112),bounds:box(62,92,52,28),description:'南门有人可用的泉、果丛和薪木。进门先遇照壁，绕行才望见池庭。'},
 {id:'lower-reach',name:'横塘下湾',at:at(136,99),bounds:box(114,92,54,28),description:'下塘的回水连到东渠，沿外堤可走到东、南两处未建的边界。'},
];

function ellipse(x:number,y:number,cx:number,cy:number,rx:number,ry:number){
 return ((x-cx)/rx)**2+((y-cy)/ry)**2;
}
/** Coordinates describe gently bending banks, not survey regions or navigable shipping routes. */
const channels:{points:Pair[];radius:number}[]=[
 {points:[[92,-3],[89,9],[92,19],[88,32],[93,45]],radius:2.9},
 {points:[[24,54],[33,54],[44,51],[53,52],[62,55],[73,55]],radius:2.1},
 {points:[[95,54],[104,59],[111,67],[122,71],[132,75],[142,76],[155,71],[170,73]],radius:3.2},
 {points:[[104,57],[111,54],[115,56],[117,60],[115,65],[116,68]],radius:1.9},
 // This northern arm curls outside the east court: boats bypass the island's pair of low pedestrian bridges.
 {points:[[98,43],[105,41],[113,42],[121,41],[128,43],[136,46],[141,49],[143,52],[143,60],[143,67],[142,71],[140,75]],radius:1.5},
 {points:[[117,69],[115,76],[116,81],[111,86],[103,90],[93,93]],radius:2.4},
 {points:[[97,93],[108,99],[119,102],[129,102],[139,105],[149,104],[162,100],[171,100]],radius:2.2},
];
function distanceToLine(x:number,y:number,a:Pair,b:Pair){
 const dx=b[0]-a[0],dy=b[1]-a[1];
 const along=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));
 return Math.hypot(x-a[0]-along*dx,y-a[1]-along*dy);
}
function terrain():Tile[]{
 const tiles:Tile[]=Array(width*height).fill('grass');
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const wobble=.055*Math.sin(x*.44+y*.18)+.04*Math.cos(y*.73-x*.13);
  const water=Math.min(ellipse(x,y,86,51,24,13),ellipse(x,y,92,44,14,9),ellipse(x,y,80,58,15,9),ellipse(x,y,26,54,10,6),ellipse(x,y,93,93,12,6))+wobble;
  const ridge=Math.min(ellipse(x,y,21,15,22,8),ellipse(x,y,52,7,14,7),ellipse(x,y,129,14,16,6),ellipse(x,y,149,23,17,7),ellipse(x,y,5,99,7,16),ellipse(x,y,153,115,14,4));
  const northPass=x>=34&&x<=37&&y<25;
  let tile:Tile=ridge+wobble<1&&!northPass?'cliff':'grass';
  let channel=Infinity;
  for(const c of channels)for(let i=1;i<c.points.length;i++)channel=Math.min(channel,distanceToLine(x,y,c.points[i-1],c.points[i])-c.radius);
  if(water<=1||channel<=0)tile='water';
  else if(water<1.22||channel<1.45)tile='sand';
  tiles[index(x,y)]=tile;
 }
 return tiles;
}
function hash(x:number,y:number,seed:number){
 let n=Math.imul(x+79,374761393)^Math.imul(y+41,668265263)^seed;
 n=Math.imul(n^(n>>>13),1274126177);
 return ((n^(n>>>16))>>>0)/4294967296;
}
type GardenGeography=ReturnType<typeof createFrontierGeography>&{homeWells:string[];map:ReturnType<typeof createFrontierGeography>['map']&{suzhouGarden:SuzhouGardenLayout}};

/** A new-world founding template. No migrated world's terrain or coordinate is rebased here. */
export function createGardenGeography(seed=5401):GardenGeography{
 const tiles=terrain(),reserved=new Uint8Array(width*height),features=new Map<number,GardenFeature>();
 const resources:Resource[]=[];
 const ranges:GardenRange[]=[],paving:GardenCourtPaving[]=[];
 const tile=(x:number,y:number)=>tiles[index(x,y)];
 function reserve(p:Vec){reserved[index(p.x,p.y)]=1;}
 function feature(kind:GardenFeatureKind,x:number,y:number,axis:GardenFeature['axis'],name?:string){
  features.set(index(x,y),{kind,at:at(x,y),axis,...(name?{name}:{})});reserve(at(x,y));
 }
 function clearRect(points:Vec[],material?:Tile){
  for(const p of points){
   if(!inside(p.x,p.y)||['water','cliff'].includes(tile(p.x,p.y)))throw Error('园林用地与山水相叠 '+p.x+','+p.y);
   if(material)tiles[index(p.x,p.y)]=material;
   reserve(p);
  }
 }
 function stampRange(range:GardenRange){
  const {bounds,door,passage=[]}=range;
  if(passage.some(p=>!insideGardenBounds(bounds,p))||!inside(door.x,door.y))
   throw Error(range.name+'门道超出位置');
  const through=new Set(passage.map(p=>index(p.x,p.y)));
  const points=rectangle(bounds.x,bounds.y,bounds.width,bounds.height);
  for(const p of points){
   const i=index(p.x,p.y),walks=through.has(i);
   if(!inside(p.x,p.y)||!['grass','sand','path','road'].includes(tiles[i])||
    features.has(i)||resources.some(r=>r.at.x===p.x&&r.at.y===p.y))
    throw Error(range.name+'占地与已有山水、地物或营造相叠 '+p.x+','+p.y);
   if(!walks&&reserved[i])
    throw Error(range.name+'封住已留院地或通路 '+p.x+','+p.y);
   tiles[i]=walks?'path':'cliff';reserve(p);
  }
  ranges.push(range);
 }
 function paveCourt(slab:GardenCourtPaving){
  const b=slab.bounds;
  for(const p of rectangle(b.x,b.y,b.width,b.height)){
   if(!inside(p.x,p.y)||!['grass','sand','path','road'].includes(tile(p.x,p.y))||
     (reserved[index(p.x,p.y)]&&!['path','road'].includes(tile(p.x,p.y)))||
     resources.some(r=>r.at.x===p.x&&r.at.y===p.y))
    throw Error('天井铺地与占地、山水或地物冲突 '+p.x+','+p.y);
   tiles[index(p.x,p.y)]='path';reserve(p);
  }
  paving.push(slab);
 }
 // A digital polyline visits every four-way step. Bridges keep their original water footprint;
 // passing underneath a founded low bridge is unavailable to boats just as it is player-built ones.
 function line(points:Pair[],stamp:(x:number,y:number,axis:'x'|'y')=>void){
  let [x,y]=points[0];stamp(x,y,points.length>1&&points[1][0]===x?'y':'x');
  for(const target of points.slice(1)){
   const dx=Math.abs(target[0]-x),dy=Math.abs(target[1]-y),sx=Math.sign(target[0]-x),sy=Math.sign(target[1]-y);
   let error=dx-dy;
   while(x!==target[0]||y!==target[1]){
    const twice=2*error;
    if(twice>-dy&&x!==target[0]){error-=dy;x+=sx;stamp(x,y,'x');}
    if(twice<dx&&y!==target[1]){error+=dx;y+=sy;stamp(x,y,'y');}
   }
  }
 }
 function lane(points:Pair[],material:'path'|'road'='path',bridgeName?:string){
  line(points,(x,y,axis)=>{
   const i=index(x,y),t=tile(x,y);
   if(t==='bridge')return;
   if(t==='water'){
    if(!bridgeName)throw Error('步道须另择岸线或登记桥段 '+x+','+y);
    tiles[i]='bridge';feature('garden_bridge',x,y,axis,bridgeName);return;
   }
   if(t==='cliff')throw Error('步道撞上山壁 '+x+','+y);
   if(t!=='road')tiles[i]=material;
   reserve(at(x,y));
  });
 }
 function stock(kind:Resource['kind'],x:number,y:number,max:number,required=false){
  if(!inside(x,y)||reserved[index(x,y)]||tile(x,y)!=='grass'){
   if(required)throw Error('原定地物与用地冲突 '+kind+' '+x+','+y);
   return;
  }
  const resource={id:'garden-'+kind+'-'+x+'-'+y,kind,at:at(x,y),amount:max,max,regrowthDays:{spring:1,bush:4,rock:0,tree:28}[kind],lastHarvest:0};
  resources.push(resource);reserve(resource.at);return resource.id;
 }
 const homeSites=[at(33,75),at(45,29),at(127,57)],buildSites=[at(21,94),at(61,22),at(145,51)];
 const civicSites:GardenGeography['civicSites']=[
  {kind:'lodge',id:'frontier-hall',at:at(73,71),name:'涵水共屋'},
  {kind:'barn',id:'frontier-barn',at:at(16,80),ownerId:'founder-1-1',name:'藤圃畜舍'},
 ];
 const plots=[rectangle(29,82,3,2),rectangle(42,37,3,2),rectangle(134,65,3,2)];
 const publicAreas=[box(53,91,11,8),box(149,81,11,9)];
 const temple={name:'镇岚庙',hall:box(99,5,19,10),court:box(97,15,23,14),gate:at(108,28),altar:at(108,16)};
 const pasture=rectangle(17,87,6,3),graveSites=[16,19,22].flatMap(x=>[32,35].map(y=>at(x,y)));
 for(const p of homeSites)clearRect(rectangle(p.x,p.y,6,5));
 for(const p of buildSites)clearRect(rectangle(p.x,p.y,9,7),'grass');
 for(const b of publicAreas)clearRect(rectangle(b.x,b.y,b.width,b.height),'grass');
 clearRect(rectangle(73,71,8,6));clearRect(rectangle(16,80,7,5));clearRect(pasture);clearRect(graveSites);
 for(const field of plots)clearRect(field,'soil');

 // Primary public spine. The offset gate and screen make the entrance turn twice before the hall.
 const hallWalk:Pair[]=[[77,86],[77,83],[75,83],[75,81],[77,81],[77,77]];
 lane([[68,119],[68,112],[68,106],[72,106],[72,101],[67,101],[65,96],[65,89],[70,86],...hallWalk],'road');
 lane([[77,80],[78,80],[78,78],[84,78],[84,81],[85,82],[86,81],[95,80],[100,76],[104,73],[108,71],[108,61],[111,59]],'path','分汊石桥');
 lane([[111,59],[112,59],[112,55],[115,53],[119,53],[119,56],[120,58],[120,62],[121,62]],'path','映月小桥');
 lane([[145,33],[146,39],[149,42],[155,44]]);
 lane([[77,80],[69,80],[62,77],[56,77],[53,81],[46,82],[46,80],[45,80]],'road');
 lane([[36,87],[36,88],[33,90],[26,90],[24,86],[19,86],[19,85]]);
 lane([[33,90],[33,98],[30,100],[30,104],[19,106],[15,104],[14,99],[13,92],[12,86],[8,81],[1,80]]);
 lane([[30,104],[39,105],[47,102],[58,104],[65,104],[68,106]]);
 lane([[36,87],[36,88],[43,90],[49,90],[55,87],[62,88],[65,89]]);
 // West-bank path crosses the narrow feeder, away from the main navigation channel.
 lane([[45,80],[48,77],[48,70],[45,67],[44,59],[43,56],[43,48],[45,45],[48,44],[48,41]],'path','听泉小石桥');
 lane([[48,41],[48,42],[41,43],[35,42],[31,38],[26,38],[23,35],[23,32],[17,30],[13,32],[12,39],[3,42]]);
 lane([[35,42],[35,34],[36,28],[36,22],[35,17],[35,9],[35,5],[37,4],[38,1]]);
 lane([[58,34],[60,33],[64,33],[68,34],[70,36],[76,36],[81,33],[85,31],[90,29],[93,27],[98,26],[105,30],[114,29],[120,33],[129,34],[135,31],[141,31],[145,33]],'path','汲月桥');
 lane([[145,33],[151,34],[156,38],[160,39],[167,39]]);
 lane([[126,47],[130,47],[130,50]]);
 lane([[130,69],[130,70],[136,70],[140,70]]);
 lane([[132,70],[132,79]],'path','柳汀石拱桥');
 // Reserve only the free span beneath the high arch. The abutments remain solid.
 for(let y=73;y<=77;y++){
  const span=features.get(index(132,y));
  if(span?.kind!=='garden_bridge')throw Error('柳汀石拱桥的通航孔与实水不符');
  span.navigableBelow=true;
 }
 lane([[145,66],[146,65],[153,65],[159,62],[167,62]]);
 lane([[146,64],[146,72],[147,77],[146,82],[141,86],[136,87],[134,93],[136,99]],'path','横塘柳桥');
 lane([[136,99],[146,97],[155,97],[159,93],[167,92]]);
 lane([[136,99],[132,103],[132,109],[126,114],[126,119]],'path','下汀平桥');
 lane([[105,69],[102,66],[99,68],[90,68],[85,70],[82,73],[82,78],[77,78]]);
 lane([[77,70],[72,69],[67,70],[62,68],[60,64],[57,64],[54,67],[52,72],[48,74]]);
 lane([[77,70],[82,70],[84,71],[82,73]]);
 lane([[72,101],[79,102],[83,104],[91,104],[99,107],[110,108],[120,111],[126,114]]);
 lane([[23,35],[22,36],[16,36]]);

 // Actual public plot entrances remain on open lanes after the maximum founding footprint is built.
 lane([[55,87],[53,89],[51,90],[51,99],[52,100],[58,100],[62,100]]);
 lane([[141,86],[144,88],[146,91],[153,91],[155,90]]);
 // The raised hall occupies the north bank. The courtyard and forecourt landing stay walkable.
 for(const p of rectangle(temple.hall.x,temple.hall.y,temple.hall.width,temple.hall.height)){
  tiles[index(p.x,p.y)]='cliff';reserve(p);
 }
 for(const p of rectangle(temple.court.x,temple.court.y,temple.court.width,temple.court.height)){
  tiles[index(p.x,p.y)]='path';reserve(p);
 }
 lane([[96,27],[96,29],[108,29],[108,28]]);
 lane([[108,16],[108,34],[103,34],[101,32],[105,30]],'road');
 function wall(points:Pair[],name?:string){line(points,(x,y,axis)=>{tiles[index(x,y)]='cliff';feature('screen_wall',x,y,axis,name);});}
 const court=temple.court,farX=court.x+court.width-1,frontY=temple.gate.y;
 wall([[court.x,court.y],[court.x,frontY]]);
 wall([[farX,court.y],[farX,frontY]]);
 wall([[court.x,frontY],[104,frontY]]);wall([[112,frontY],[farX,frontY]]);
 for(const x of [105,111])tiles[index(x,frontY)]='cliff'; // Gateposts of the purpose-built temple model.
 for(const p of [at(100,18),at(116,18),at(99,24),at(117,24)]){
  tiles[index(p.x,p.y)]='cliff';feature('bamboo',p.x,p.y,'y');
 }
 wall([[61,109],[67,109]]);wall([[69,109],[76,109]]);
 feature('moon_gate',68,109,'x','折桂门');
 wall([[64,104],[69,104]],'入园照壁');
 stampRange({name:'涵水巷门',bounds:box(74,84,7,2),form:'gatehouse',facing:'south',door:at(77,86),passage:[at(77,84),at(77,85)]});
 stampRange({name:'涵水西厢',bounds:box(70,75,2,4),form:'wing',facing:'east',door:at(72,77)});
 stampRange({name:'涵水东厢',bounds:box(82,81,2,3),form:'wing',facing:'west',door:at(81,82)});
 wall([[70,79],[70,79]]);wall([[70,81],[70,84],[73,84]]);wall([[81,84],[83,84]]);
 tiles[index(70,80)]='road';feature('moon_gate',70,80,'y','涵水西门');
 wall([[76,82],[78,82]],'涵水照壁');
 lane([[80,80],[80,82],[81,82]]);
 const gallery=(points:Pair[],name:string)=>line(points,(x,y,axis)=>{
  const t=tile(x,y);if(t==='water'||t==='cliff')throw Error('游廊支点与岸线相冲 '+x+','+y);
  tiles[index(x,y)]='path';feature('covered_walk',x,y,axis,name);
 });
 for(const [i,plan] of homeCourtPlans.entries()){
  const site=homeSites[i];
  if(plan.door.x!==site.x+3||plan.door.y!==site.y+5)throw Error(plan.name+'天井与正屋门错位');
  for(const range of plan.ranges)stampRange(range);
  for(const [paths,name] of [[plan.walls,plan.name+'院墙'],[plan.screens,plan.name+'照壁']] as const){
   for(const points of paths)line(points,(x,y,axis)=>{
    const existing=features.get(index(x,y));
    if(existing?.kind==='screen_wall'&&existing.name===name)return;
    if(reserved[index(x,y)]||!['grass','sand'].includes(tile(x,y)))throw Error(name+'与院地、山水或道路相冲 '+x+','+y);
    tiles[index(x,y)]='cliff';feature('screen_wall',x,y,axis,name);
   });
  }
  for(const points of plan.lanes)lane(points);
  for(const slab of plan.paving)paveCourt(slab);
  for(const points of plan.corridors)gallery(points,plan.name+'檐廊');
 }
 gallery([[67,64],[66,64],[66,71],[72,71]],'听雨廊');
 gallery([[84,70],[87,70],[87,68],[96,68],[96,65]],'临波游廊');
 lane([[67,64],[67,63]]);feature('waterside_pavilion',67,63,'x','滴翠亭');
 lane([[96,65],[96,64]]);feature('waterside_pavilion',96,64,'x','照影水榭');
 feature('waterside_pavilion',111,59,'y','分水亭');
 // Local food, water and fuel are real, finite stocks. Each household can see its own sources at arrival.
 const homeWells=[stock('spring',33,83,64,true)!,stock('spring',51,36,56,true)!,stock('spring',133,64,64,true)!];
 stock('spring',70,114,64,true);const wellId=stock('spring',74,78,76,true)!;
 const localFood:Pair[]=[[38,83],[34,85],[47,38],[52,38],[126,64],[132,65],[66,114],[72,113],[79,79],[61,75]];
 const localWood:Pair[]=[[31,79],[41,82],[43,35],[52,32],[135,61],[126,66],[64,112],[72,116],[83,80]];
 for(const [x,y] of localFood)stock('bush',x,y,6,true);
 for(const [x,y] of localWood)stock('tree',x,y,8,true);
 for(const [x,y] of [[38,85],[53,37],[136,64],[65,115],[81,81]] as Pair[])stock('rock',x,y,6,true);
 for(const slab of [box(75,77,4,5),box(79,77,3,2),box(80,79,2,2),box(72,79,3,2)])paveCourt({bounds:slab,pattern:'slabs'});
 paveCourt({bounds:box(72,77,3,1),pattern:'pebbles'});
 paveCourt({bounds:box(74,83,4,1),pattern:'brick'});
 gallery([[72,77],[72,82]],'涵水抄廊');

 // Keep the reed landing on walkable ground beside existing water and within sight of the fishing court.
 const fishingX=129;let fishingY=69;
 while(fishingY<79&&tile(fishingX,fishingY+1)!=='water')fishingY++;
 const fishingShore=at(fishingX,fishingY);lane([[130,69],[130,70],[129,70],[129,fishingY]]);
 tiles[index(fishingX,fishingY)]='sand';reserve(fishingShore);

 // The room, enclosing wall and daily use define a courtyard. Some borrow the valley's open water.
 const gardenDistricts=structuredClone(districts);
 for(const plan of gardenPlans){
  const point=([x,y]:Pair)=>at(x,y);
  const region=gardenDistricts.find(d=>d.id===plan.district)!;
  const patch=(p:Vec)=>tiles[index(p.x,p.y)];
  const setScenery=(p:Vec,material:Tile)=>{
   const i=index(p.x,p.y);
   if(!inside(p.x,p.y)||reserved[i]||!['grass','sand'].includes(tiles[i]))
    throw Error(plan.name+'景物侵占已用格 '+p.x+','+p.y);
   tiles[i]=material;reserve(p);
  };
  for(const room of plan.ranges)stampRange(room);
  for(const wing of plan.walls)line(wing,(x,y,axis)=>{
   if(features.get(index(x,y))?.kind==='screen_wall')return;
   setScenery(at(x,y),'cliff');feature('screen_wall',x,y,axis);
  });
  const plant=point(plan.plant);
  if(plan.plantKind==='lotus'||plan.plantKind==='reed'){
   if(patch(plant)!=='water')throw Error(plan.name+'水生植物须有真水');
   reserve(plant);
  }else{
   setScenery(plant,'cliff');
   if(plan.plantKind==='bamboo')feature('bamboo',plant.x,plant.y,'y',plan.plantName);
  }
  const rock=plan.rock&&point(plan.rock);
  if(rock){setScenery(rock,'cliff');feature('rockery',rock.x,rock.y,'x',plan.name+'主石');}
  for(const supply of plan.stocks??[])stock(supply.kind,...supply.at,supply.max,true);
  const supply=plan.use.stock,resourceId=supply&&stock(supply.kind,...supply.at,supply.max,true);
  for(const floor of plan.paving)paveCourt(floor);
  const approaches:Vec[]=[];
  line(plan.approach,(x,y)=>approaches.push(at(x,y)));
  const first=approaches.findIndex(p=>insideGardenBounds(plan.bounds,p));
  if(first<0)throw Error(plan.name+'的园门未接外巷');
  const route=approaches.slice(first);
  lane(plan.approach);lane(plan.course);
  line(plan.course,(x,y)=>{
   const last=route[route.length-1];
   if(!last||last.x!==x||last.y!==y)route.push(at(x,y));
  });
  if(plan.departure)lane(plan.departure);
  for(const covered of plan.galleries)gallery(covered,plan.name+'游廊');
  const entry=route[0],exit=plan.departure&&point(plan.departure[0]),use=point(plan.use.point);
  const view={name:plan.view.name,from:point(plan.view.from),at:point(plan.view.at)};
  lane([plan.use.point]);lane([plan.view.from]);
  let waterside:Pick<GardenCourt,'water'|'shore'>={};
  if(plan.water){
   const water=point(plan.water.at),shore=point(plan.water.shore);
   if(patch(water)!=='water'||Math.abs(water.x-shore.x)+Math.abs(water.y-shore.y)!==1)
    throw Error(plan.name+'的临水借景缺少真水岸');
   if(!features.has(index(shore.x,shore.y)))lane([plan.water.shore]);
   waterside={water,shore};
  }
  // Keep natural scatter away from public walks, courtyard views, and building thresholds.
  for(const p of rectangle(plan.bounds.x,plan.bounds.y,plan.bounds.width,plan.bounds.height))reserve(p);
  region.garden={
   name:plan.name,bounds:{...plan.bounds},style:plan.style,entry,route,view,plant,plantKind:plan.plantKind,plantName:plan.plantName,
   ...(exit?{exit}:{}),...waterside,...(rock?{rock}:{}),
   use:{name:plan.use.name,at:use,...(resourceId?{resourceId}:{})},
  };
 }

 // Clumps of bamboo and weathered rocks form real visual and walking screens;
 // separate harvestable trees and mineral outcrops above are the only collectable stocks.
 const bamboo:Pair[]=[[18,22],[25,25],[34,28],[62,17],[55,19],[33,39],[52,46],[14,61],[48,61],[57,72],[95,74],[109,35],[144,45],[117,43],[150,63],[156,88],[115,108],[51,103],[12,77]];
 const stones:Pair[]=[[21,19],[34,15],[62,12],[73,18],[78,25],[95,29],[102,34],[115,20],[133,19],[145,27],[153,31],[19,62],[56,59],[59,71],[69,67],[90,75],[101,70],[141,91],[106,105]];
 function clump(kind:'rockery'|'bamboo',cx:number,cy:number,n:number){
  for(let k=0;k<n;k++){const x=cx+Math.round((hash(cx,k,25)-.5)*7),y=cy+Math.round((hash(k,cy,36)-.5)*5);
   if(!inside(x,y)||reserved[index(x,y)]||tile(x,y)!=='grass')continue;
   tiles[index(x,y)]='cliff';feature(kind,x,y,k%2?'x':'y');
  }
 }
 for(const [x,y] of bamboo)clump('bamboo',x,y,8);
 for(const [x,y] of stones)clump('rockery',x,y,5);
 // Sparse individual resources join denser orchards, groves and stone yards without covering paths or future plots.
 for(let y=3;y<height-2;y+=4)for(let x=3;x<width-2;x+=4){
  const xx=x+Math.floor(hash(x,y,seed+1)*3),yy=y+Math.floor(hash(x,y,seed+2)*3);
  const orchard=ellipse(xx,yy,42,99,25,14)<1||ellipse(xx,yy,28,67,18,10)<1;
  const quarry=ellipse(xx,yy,146,34,16,11)<1,grove=ellipse(xx,yy,27,29,24,18)<1||ellipse(xx,yy,152,87,18,12)<1;
  if(hash(x,y,seed+3)>(orchard?.74:quarry?.7:grove?.7:.16))continue;
  const chance=hash(x,y,seed+4),kind=quarry&&chance<.8?'rock':orchard&&chance<.56?'bush':chance<.19?'bush':'tree';
  stock(kind,xx,yy,kind==='tree'?8:kind==='rock'?7:5);
 }
 // A bank is an actual water cell bordering dry land. Select by map geometry, even near the curved inlet.
 const floodBanks:Vec[]=[];
 for(const [cx,cy] of [[24,49],[74,62],[98,37],[121,70],[96,98]] as Pair[]){
  let best:Vec|undefined,nearest=Infinity;
  for(let y=cy-6;y<=cy+6;y++)for(let x=cx-6;x<=cx+6;x++){
   if(tile(x,y)!=='water'||![[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>['grass','sand','path','road'].includes(tile(x+dx,y+dy))))continue;
   const delta=(x-cx)**2+(y-cy)**2;if(delta<nearest){best=at(x,y);nearest=delta;}
  }
  if(!best)throw Error('预定水岸没有实际干湿交界');floodBanks.push(best);
 }
 const compounds=homeCourtPlans.map(({id,name,bounds,entry,door,route})=>({id,name,bounds,entry,door,route}));
 const hallRoute:Vec[]=[];
 line(hallWalk,(x,y)=>hallRoute.push(at(x,y)));
 compounds.push({id:'frontier-hall',name:'涵水共屋',bounds:box(69,71,16,16),entry:at(77,86),door:at(77,77),route:hallRoute});
 const garden:SuzhouGardenLayout={version:1,baseSize:at(width,height),features:[...features.values()],districts:gardenDistricts,compounds,ranges,courtyardPaving:paving,
  floodBanks,temple,publicAreas,lakeAreas:[box(62,35,43,33),box(15,48,23,13),box(80,86,26,13)]};
 return {map:{width,height,tiles,name:'溪岚谷·环溪园',entrance:at(68,112),settlement:at(77,77),suzhouGarden:garden},
  homeSites,buildSites,civicSites,plots,graveSites,resources,pasture,fishingShore,wellId,homeWells};
}
