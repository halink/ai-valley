import type {GardenCompound,GardenCourtPaving,GardenRange} from '../shared/suzhou-garden.js';
import type {Vec} from '../shared/types.js';

type Point=readonly [number,number];

interface HomeCourtPlan extends GardenCompound {
 paving:GardenCourtPaving[];
 ranges:GardenRange[];
 walls:Point[][];
 corridors:Point[][];
 lanes:Point[][];
 screens:Point[][];
}

const at=([x,y]:Point):Vec=>({x,y});
const box=(x:number,y:number,width:number,height:number)=>({x,y,width,height});
const paved=(pattern:GardenCourtPaving['pattern'],x:number,y:number,width:number,height:number):GardenCourtPaving=>
 ({pattern,bounds:box(x,y,width,height)});

function walk(points:Point[]):Vec[]{
 const route=[at(points[0])];
 for(const [x,y] of points.slice(1)){
  let {x:currentX,y:currentY}=route[route.length-1];
  if(currentX!==x&&currentY!==y)throw Error('院内路线必须沿地格相接');
  while(currentX!==x||currentY!==y){
   currentX+=Math.sign(x-currentX);
   currentY+=Math.sign(y-currentY);
   route.push({x:currentX,y:currentY});
  }
 }
 return route;
}

function home(plan:Omit<HomeCourtPlan,'entry'|'door'|'route'>):HomeCourtPlan{
 const route=walk(plan.lanes[0]);
 return {...plan,entry:route[0],door:route[route.length-1],route};
}

export const homeCourtPlans:HomeCourtPlan[]=[
 home({
  id:'hearth-1',name:'紫藤小院',bounds:box(27,74,19,14),
  // 巷门入院先绕照壁。天井北侧是正屋与厢房，西侧经短檐廊到井田。
  lanes:[[[36,87],[36,85],[37,85],[37,82],[36,82],[36,80]],
   [[36,80],[45,80]],[[36,82],[32,82],[32,84],[31,84]]],
  walls:[[[33,87],[27,87],[27,74],[45,74],[45,78]],[[45,82],[45,87],[39,87]]],
  screens:[[[34,84],[36,84]]],
  corridors:[[[32,79],[32,82]],[[40,79],[40,83]]],
  ranges:[
   {name:'南门屋',form:'gatehouse',bounds:box(34,86,5,2),facing:'north',door:at([36,85]),passage:walk([[36,87],[36,86]])},
   {name:'东便门',form:'gatehouse',bounds:box(45,79,1,3),facing:'west',door:at([44,80]),passage:[at([45,80])]},
   {name:'西厢房',form:'wing',bounds:box(30,75,3,4),facing:'south',door:at([32,79])},
   {name:'东厢房',form:'wing',bounds:box(39,75,3,4),facing:'south',door:at([40,79])},
  ],
  paving:[paved('slabs',34,80,4,4),paved('brick',35,85,3,1),paved('brick',39,80,3,2)],
 }),
 home({
  id:'hearth-2',name:'山雀居',bounds:box(39,28,20,14),
  // 东巷转入天井，南便门沿照壁外侧通井田。两条动线在天井南缘汇合。
  lanes:[[[58,34],[55,34],[55,36],[52,36],[52,35],[48,35],[48,34]],
   [[48,41],[48,40],[46,40],[46,36],[48,36]],[[46,36],[45,36],[45,38]],
   [[43,33],[43,34],[42,34],[42,36],[45,36]]],
  walls:[[[46,41],[39,41],[39,28],[58,28],[58,31]],[[58,37],[58,41],[50,41]]],
  screens:[[[54,33],[54,35]],[[47,39],[49,39]]],
  corridors:[[[51,32],[51,35]],[[51,35],[49,35]]],
  ranges:[
   {name:'东巷门厅',form:'gatehouse',bounds:box(56,32,3,5),facing:'west',door:at([55,34]),passage:walk([[58,34],[56,34]])},
   {name:'南便门',form:'gatehouse',bounds:box(47,41,3,1),facing:'north',door:at([48,40]),passage:[at([48,41])]},
   {name:'西厢房',form:'wing',bounds:box(42,29,3,4),facing:'south',door:at([43,33])},
   {name:'东书斋',form:'studio',bounds:box(51,29,3,3),facing:'south',door:at([51,32])},
  ],
  paving:[paved('slabs',45,34,6,4),paved('pebbles',52,36,4,1),paved('brick',45,39,2,2)],
 }),
 home({
  id:'hearth-3',name:'河柳堂',bounds:box(121,50,20,20),
  // 西巷入门后循檐廊绕照壁入厅前天井，南便门接码头，东侧作井田服务院。
  lanes:[[[121,62],[124,62],[124,60],[126,60],[126,62],[130,62]],
   [[130,50],[130,54],[124,54],[124,60]],[[130,62],[130,69]],
   [[130,63],[137,63],[137,66]]],
  walls:[[[121,59],[121,50],[128,50]],
   [[132,50],[139,50],[139,52],[140,52],[140,69],[132,69]],
   [[121,65],[123,65],[123,67],[128,67],[128,69]],[[126,56],[136,56]]],
  screens:[[[125,61],[125,63]]],
  corridors:[[[126,59],[126,62]],[[137,59],[137,63]]],
  ranges:[
   {name:'西巷门屋',form:'gatehouse',bounds:box(121,60,3,5),facing:'east',door:at([124,62]),passage:walk([[121,62],[123,62]])},
   {name:'北便门',form:'gatehouse',bounds:box(129,50,3,1),facing:'south',door:at([130,51]),passage:[at([130,50])]},
   {name:'南埠门',form:'gatehouse',bounds:box(129,69,3,1),facing:'north',door:at([130,68]),passage:[at([130,69])]},
   {name:'临水东厢',form:'waterside',bounds:box(133,57,4,4),facing:'east',door:at([137,59])},
  ],
  paving:[paved('slabs',127,62,6,3),paved('brick',129,66,3,3),paved('brick',137,62,1,2)],
 }),
];
