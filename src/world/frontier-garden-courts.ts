import type {GardenBounds,GardenCourt,GardenCourtPaving,GardenPlantKind,GardenRange} from '../shared/suzhou-garden.js';
import type {Resource} from '../shared/types.js';

type Point=readonly [number,number];
type Stock={kind:Resource['kind'];at:Point;max:number};
export interface GardenPlan {
 district:string;name:string;bounds:GardenBounds;style:NonNullable<GardenCourt['style']>;
 /** Entry from the public lane, a walk in spatial order, and optional side access. */
 approach:Point[];course:Point[];departure?:Point[];
 /** A sheltered route can end at a hall or open into a court. */
 galleries:Point[][];walls:Point[][];ranges:GardenRange[];paving:GardenCourtPaving[];
 rock?:Point;plant:Point;plantKind:GardenPlantKind;plantName:string;
 water?:{at:Point;shore:Point};
 view:{from:Point;at:Point;name:string};
 use:{name:string;point:Point;stock?:Stock};
 stocks?:Stock[];
}
const bounds=(x:number,y:number,width:number,height:number):GardenBounds=>({x,y,width,height});
const position=([x,y]:Point)=>({x,y});
function range(name:string,footprint:GardenBounds,facing:GardenRange['facing'],form:GardenRange['form'],door:Point,passage:Point[]=[]):GardenRange{
 return {name,bounds:footprint,facing,form,door:position(door),...(passage.length?{passage:passage.map(position)}:{})};
}
const paving=(footprint:GardenBounds,pattern:GardenCourtPaving['pattern']):GardenCourtPaving=>({bounds:footprint,pattern});

/** Each courtyard has one primary room, edge or activity. Existing streams supply the waterside views. */
export const gardenPlans:GardenPlan[]=[
 {
  district:'bamboo-court',name:'听竹书圃',bounds:bounds(16,39,14,9),style:'garden-court',
  approach:[[25,38],[25,41]],
  course:[[25,41],[23,41],[23,44],[20,44]],
  galleries:[[[23,41],[21,41],[21,44],[20,44]]],
  walls:[[[16,46],[16,39],[23,39]],[[27,39],[29,39],[29,47],[17,47]],[[24,42],[26,42]]],
  ranges:[
   range('竹影门屋',bounds(24,39,3,2),'north','gatehouse',[25,38],[[25,39],[25,40]]),
   range('洗耳书斋',bounds(17,42,3,5),'east','studio',[20,44]),
  ],
  paving:[paving(bounds(20,43,5,4),'slabs')],
  rock:[27,44],plant:[26,44],plantKind:'bamboo',plantName:'箨竹',
  view:{from:[20,44],at:[26,44],name:'由书斋看竹石'},
  use:{name:'后巷竹下汲泉',point:[23,40],stock:{kind:'spring',at:[22,40],max:28}},
 },
 {
  district:'upper-pond',name:'叠石洗砚园',bounds:bounds(72,21,12,11),style:'garden-court',
  approach:[[82,33],[82,29]],
  course:[[82,29],[79,29],[79,27],[78,27],[78,24]],
  galleries:[[[74,24],[74,27],[78,27]]],
  walls:[[[73,22],[72,22],[72,30],[77,30]],[[82,22],[83,22],[83,29]],[[80,28],[83,28]]],
  ranges:[
   range('洗砚门屋',bounds(81,30,3,2),'south','gatehouse',[82,32],[[82,30],[82,31]]),
   range('观砚斋',bounds(74,22,8,2),'south','studio',[78,24]),
  ],
  paving:[paving(bounds(74,24,7,3),'pebbles')],
  rock:[78,28],plant:[76,28],plantKind:'pine',plantName:'卧松',
  view:{from:[78,24],at:[78,28],name:'由砚斋看卧松石台'},
  use:{name:'取石样房原石',point:[81,25],stock:{kind:'rock',at:[82,25],max:6}},
 },
 {
  district:'quarry',name:'云根石庭',bounds:bounds(132,34,13,9),style:'work-yard',
  approach:[[134,32],[134,36]],
  course:[[134,36],[134,38],[137,38],[137,40],[139,40],[139,37]],
  departure:[[141,39],[143,39],[145,39],[146,39]],
  galleries:[[[135,40],[135,41],[139,41],[139,40]]],
  walls:[[[132,38],[132,35],[133,35]],[[135,35],[135,37]],[[136,35],[136,34],[143,34],[143,38]],[[132,41],[132,42],[142,42],[142,40]]],
  ranges:[range('石样房',bounds(137,35,6,2),'south','wing',[139,37])],
  paving:[paving(bounds(136,38,5,3),'slabs')],
  rock:[141,40],plant:[135,39],plantKind:'pine',plantName:'石隙黑松',
  view:{from:[139,37],at:[141,40],name:'面石台观云根'},
  use:{name:'就实石窝采石',point:[138,38],stock:{kind:'rock',at:[138,37],max:7}},
 },
 {
  district:'orchard',name:'紫藤蔬圃',bounds:bounds(29,60,15,11),style:'work-yard',
  approach:[[45,67],[43,67]],
  course:[[43,67],[40,67],[40,65],[39,65],[39,66],[33,66]],
  departure:[[40,62],[43,62],[44,62]],
  galleries:[[[33,66],[33,68],[36,68]]],
  walls:[[[29,69],[29,61],[37,61],[37,60],[43,60],[43,61]],[[43,63],[43,65]],[[43,68],[43,70]],[[41,66],[41,64]]],
  ranges:[range('藤荫瓜棚',bounds(30,65,3,4),'east','wing',[33,66])],
  paving:[paving(bounds(33,66,7,3),'brick')],
  rock:[32,63],plant:[36,63],plantKind:'wisteria',plantName:'紫藤',
  view:{from:[33,66],at:[36,63],name:'棚下看藤与果垄'},
  stocks:[{kind:'bush',at:[35,64],max:4},{kind:'bush',at:[38,64],max:4},{kind:'bush',at:[37,65],max:4}],
  use:{name:'摘藤架旁实果',point:[39,65],stock:{kind:'bush',at:[39,64],max:5}},
 },
 {
  district:'hall',name:'涵水小筑',bounds:bounds(84,63,13,17),style:'water-court',
  approach:[[82,73],[84,73]],
  course:[[84,73],[85,73],[85,71],[92,71],[92,64]],
  galleries:[[[88,73],[88,76],[88,77],[94,77]]],
  walls:[[[84,72]],[[85,74],[85,77],[87,77]],[[86,73],[86,74]],[[96,72],[96,77],[95,77]]],
  ranges:[range('听雨水轩',bounds(89,74,6,3),'north','waterside',[92,73])],
  paving:[paving(bounds(87,70,8,2),'slabs')],
  rock:[94,73],plant:[92,63],plantKind:'lotus',plantName:'青荷',
  water:{at:[92,63],shore:[92,64]},
  view:{from:[92,73],at:[91,55],name:'水轩对主池、远望上池山影'},
  use:{name:'取共屋东井清水',point:[91,73],stock:{kind:'spring',at:[90,73],max:32}},
 },
 {
  district:'east-bank',name:'柳汀鱼隐',bounds:bounds(124,79,16,9),style:'water-court',
  approach:[[136,87],[136,86]],
  course:[[136,86],[136,85],[133,85],[133,81],[134,81],[134,79]],
  departure:[[133,81],[130,81],[130,80],[132,80],[132,79]],
  galleries:[[[128,80],[131,80],[131,82],[133,82]]],
  walls:[[[125,80],[124,80],[124,84],[132,84]],[[134,84],[137,84],[137,82]],[[137,85],[137,86]]],
  ranges:[range('观鱼轩',bounds(125,81,5,3),'north','waterside',[128,80])],
  paving:[paving(bounds(133,80,2,3),'slabs')],
  rock:[129,85],plant:[135,80],plantKind:'willow',plantName:'垂柳',
  water:{at:[134,78],shore:[134,79]},
  view:{from:[134,79],at:[132,74],name:'汀口看东汊与拱桥'},
  use:{name:'柳堤持竿垂钓',point:[134,79]},
 },
 {
  district:'west-grove',name:'梅坞小园',bounds:bounds(37,106,15,11),style:'garden-court',
  approach:[[39,105],[39,108]],
  course:[[39,108],[41,108],[41,109],[43,109],[43,112]],
  galleries:[[[41,109],[41,112],[43,112]]],
  walls:[[[38,106],[37,106],[37,115],[39,115]],[[40,106],[51,106],[51,116],[40,116]],[[38,109],[40,109]],[[43,108],[47,108],[47,107]]],
  ranges:[range('寻梅斋',bounds(40,113,8,3),'north','studio',[43,112])],
  paving:[paving(bounds(41,109,5,2),'pebbles')],
  rock:[47,111],plant:[44,111],plantKind:'plum',plantName:'疏影梅',
  view:{from:[43,112],at:[44,111],name:'书斋隔花街看梅'},
  use:{name:'采梅院旁果丛',point:[42,110],stock:{kind:'bush',at:[42,111],max:6}},
 },
 {
  district:'gate',name:'折桂门园',bounds:bounds(79,105,14,10),style:'garden-court',
  approach:[[83,104],[83,107]],
  course:[[83,107],[85,107],[85,110],[87,110]],
  galleries:[[[85,107],[87,107],[87,110]]],
  walls:[[[81,105],[79,105],[79,114],[92,114],[92,108]],[[85,105],[92,105],[92,107]],[[81,108],[84,108]]],
  ranges:[
   range('桂香门屋',bounds(82,105,3,2),'north','gatehouse',[83,104],[[83,105],[83,106]]),
   range('留香轩',bounds(88,108,4,5),'west','studio',[87,110]),
  ],
  paving:[paving(bounds(81,109,7,2),'brick')],
  rock:[82,111],plant:[83,112],plantKind:'osmanthus',plantName:'金桂',
  view:{from:[87,110],at:[83,112],name:'轩中回望桂与粉墙'},
  use:{name:'拾桂巷边薪木',point:[86,113],stock:{kind:'tree',at:[86,112],max:7}},
 },
 {
  district:'lower-reach',name:'横塘荷院',bounds:bounds(115,92,18,8),style:'water-court',
  approach:[[134,94],[132,94]],
  course:[[132,94],[132,96],[130,96],[130,98],[122,98],[122,99]],
  departure:[[130,98],[132,98],[132,97],[136,97]],
  galleries:[[[125,97],[128,97],[128,98],[130,98]]],
  walls:[[[132,93],[132,92],[115,92],[115,96]],[[130,95],[131,95]],[[133,95],[133,96]]],
  ranges:[range('横塘荷风厅',bounds(118,94,8,3),'south','waterside',[122,97])],
  paving:[paving(bounds(117,97,9,2),'slabs')],
  rock:[129,97],plant:[123,100],plantKind:'reed',plantName:'原塘芦苇',
  water:{at:[122,100],shore:[122,99]},
  view:{from:[122,97],at:[122,102],name:'厅前涵望下塘'},
  use:{name:'摘芦岸旁实果',point:[127,96],stock:{kind:'bush',at:[128,96],max:5}},
 },
];
