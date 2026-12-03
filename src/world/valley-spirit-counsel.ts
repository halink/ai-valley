import {MVP_HALL} from '../shared/mvp-hamlet.js';
import type {ValleySpiritCounselItem,ValleySpiritCounselState,Vec,World} from '../shared/types.js';
import {mvpResourceItem} from './mvp-resources.js';
import {fieldWater} from './frontier-seasons.js';
import {worldClimateAtUs} from './valley-spirit-weather.js';
import {soilObservation} from './mvp-soil.js';
import {DAY,calendar} from './time.js';
import {projectValleySpiritBody,residentOutdoorPosition,valleySpiritHomeLocate} from './valley-spirit-body.js';
import {residentReliefNeeds} from './valley-spirit-guardian-policy.js';
import {supportsValleySpiritEffects} from './valley-spirit-intervention.js';
import {spiritWeatherWindows} from './valley-spirit-weather.js';
import {supportsFrontierSpirit} from '../shared/frontier-spirit.js';

const dayOf=(minute:number)=>Math.floor(minute/DAY)+1;
const limitChars=(value:string,max:number)=>{const chars=Array.from(value);return chars.length>max?chars.slice(0,max-1).join('')+'…':value;};
const seasons={spring:'春',summer:'夏',autumn:'秋',winter:'冬'} as const;

/**
 * Pure, zero-mutation, zero-LLM read-only projection of Gu Ling's daily patrol
 * observations and actionable suggestions. Never mutates World or auto-executes.
 */
export function projectValleySpiritCounsel(w:World):ValleySpiritCounselState|undefined {
 if(!supportsValleySpiritEffects(w)&&!supportsFrontierSpirit(w))return undefined;
 const day=dayOf(w.minute);
 const items:ValleySpiritCounselItem[]=[];
 const push=(item:ValleySpiritCounselItem)=>{
  if(items.length>=2||items.some(existing=>existing.id===item.id))return;
  items.push({
   ...item,
   title:limitChars(item.title,40),
   body:limitChars(item.body,180),
   ...(item.suggestedCommand?{suggestedCommand:`应允第${day}日巡山建言：${item.suggestedCommand}`}:{}),
   ...(item.locate?{locate:{...item.locate,at:{x:item.locate.at.x,y:item.locate.at.y},label:limitChars(item.locate.label,80)}}:{}),
  });
 };

 const inValley=w.residents.filter(r=>r.status==='alive'&&r.health>0&&r.residency!=='outside'&&!r.regionalLocation);
 const residentsInNeed=inValley.map(r=>({r,needs:residentReliefNeeds(w,r)}))
  .filter(({needs})=>needs.health||needs.thirst||needs.hunger)
  .sort((a,b)=>Number(b.needs.health)-Number(a.needs.health)||Number(b.needs.thirst)-Number(a.needs.thirst)||a.r.health-b.r.health||a.r.id.localeCompare(b.r.id));
 for(const {r,needs} of residentsInNeed.slice(0,2)){
  const signs=[needs.health&&'身体十分虚弱',needs.thirst&&'口渴严重，身上已无一份清水',needs.hunger&&'饥饿且随身口粮很少'].filter(Boolean);
  push({id:`counsel:${day}:resident_need:${r.id}`,day,atMinute:w.minute,kind:'resident_need',
   title:`${r.name}需要留意`,body:`${r.name}${signs.join('，')}。可定位查看近况。`,
   locate:{at:residentOutdoorPosition(w,r),targetId:r.id,kind:'resident',label:r.name}});
 }

 // 1. Dry planted soil (PAW < 38) -> suggest watering the driest planted plot
 const soil=soilObservation(w);
 if(soil||w.frontierSeasons){
  const dryPlanted=w.plots
   .filter(p=>!!p.crop)
   .map(plot=>{const f=w.frontierSeasons?.fields[plot.id];return {plot,paw:f?fieldWater(f):soil?.plots.find(s=>s.plotId===plot.id)?.paw??100};})
   .filter(entry=>entry.paw<38).sort((a,b)=>a.paw-b.paw||a.plot.id.localeCompare(b.plot.id));
  if(dryPlanted.length){
   const {plot,paw:observed}=dryPlanted[0]!;
   const owner=w.residents.find(r=>r.id===plot.ownerId);
   if(owner&&owner.status==='alive'&&owner.residency!=='outside'){
    const paw=Math.round(observed*10)/10;
    push({
     id:`counsel:${day}:dry_soil:${plot.id}`,
     day,
     atMinute:w.minute,
     kind:'dry_soil',
     title:`${owner.name}的田土渐干`,
     body:`巡山见${owner.name}的田垄(${plot.at.x},${plot.at.y})墒情降至 ${paw}/100，作物正待润泽。若山主应允，可降一阵甘露润田，不扰居民自主农事。`,
     suggestedCommand:`给${plot.id}浇水30`,
     locate:{at:plot.at,targetId:plot.id,kind:'plot',label:`${owner.name}的田`},
    });
   }
  }
 }

 // 2. Worn building (condition < 75)
 const wornBuildings=w.buildings
  .filter(b=>Number.isFinite(b.condition)&&b.condition<75)
  .sort((a,b)=>a.condition-b.condition||a.id.localeCompare(b.id));
 if(wornBuildings.length){
  const b=wornBuildings[0]!;
  push({
   id:`counsel:${day}:building_wear:${b.id}`,
   day,
   atMinute:w.minute,
   kind:'building_wear',
   title:`${b.name}屋瓦渐旧`,
   body:`${b.name}当前完好度已降至 ${Math.round(b.condition)}/100。山风渐紧，若山主点头，山灵可施以灵工修缮，使其复旧如初。`,
   suggestedCommand:`修复${b.name}`,
   locate:{at:b.door,targetId:b.id,kind:'building',label:b.name},
  });
 }

 // 3. Low outdoor berry/fruit supply (< living * 16)
 const living=inValley.length;
 const hall=w.buildings.find(b=>b.id===MVP_HALL&&b.ownerId==='commons'&&b.condition>0)
  ??w.buildings.find(b=>b.ownerId==='commons'&&b.kind==='lodge'&&b.condition>0);
 const outdoorFood=w.resources
  .filter(r=>{const item=mvpResourceItem(w,r);return item==='berry'||item==='fruit';})
  .reduce((sum,r)=>sum+Math.max(0,r.amount),0);
 const frontier=supportsFrontierSpirit(w);
 const publicBerries=frontier&&hall?w.civic?.stores[hall.id]?.berry??0:0;
 if(living>0&&outdoorFood+publicBerries<living*16&&hall){
  push({
   id:`counsel:${day}:low_supply:${hall.id}`,
   day,
   atMinute:w.minute,
   kind:'low_supply',
   title:'林间浆果渐疏',
   body:frontier?`全谷林间鲜果与浆果余 ${Math.floor(outdoorFood)} 份，${hall.name}公共库存另有 ${publicBerries} 份浆果。可为此处补入有限现物。`:`全谷林间鲜果与浆果余量约 ${Math.floor(outdoorFood)} 份，供 ${living} 位山民采食稍显紧俏。若山主同意，可在${hall.name}门外化生一丛有限浆果。`,
   suggestedCommand:`给${hall.name}增加10份浆果`,
   locate:{at:hall.door,targetId:hall.id,kind:'building',label:hall.name},
  });
 }

 // 4. Woodcraft completed today (warm milestone observation, no command)
 let todayWoodcraft:(typeof w.events)[number]|undefined;
 for(let i=w.events.length-1;i>=0;i--){
  const e=w.events[i]!;
  if(dayOf(e.at)<day)break;
  if(e.mvpWoodcraft&&dayOf(e.at)===day){todayWoodcraft=e;break;}
 }
 if(todayWoodcraft?.mvpWoodcraft&&hall){
  const actor=w.residents.find(r=>r.id===todayWoodcraft.actors[0]);
  const f=todayWoodcraft.mvpWoodcraft;
  push({
   id:`counsel:${day}:woodcraft_done:${f.fixtureId}`,
   day,
   atMinute:w.minute,
   kind:'woodcraft_done',
   title:`灶堂「${f.fixtureName}」已修整`,
   body:`今日${actor?actor.name:'山民'}在${hall.name}亲手刨木修整了「${f.fixtureName}」，完好度由 ${f.before} 升至 ${f.after}，满屋清杉木香。`,
   locate:{at:hall.door,targetId:hall.id,kind:'building',label:hall.name},
  });
 }

 // 5. Weathered woodcraft fixture (< 80) in hall
 if(w.mvpWoodcraft&&hall){
  const wornFixtures=[...w.mvpWoodcraft.fixtures]
   .filter(f=>f.condition<80)
   .sort((a,b)=>a.condition-b.condition||a.id.localeCompare(b.id));
  if(wornFixtures.length){
   const f=wornFixtures[0]!;
   const valleyWood=w.resources
    .filter(r=>r.kind==='tree')
    .reduce((sum,r)=>sum+Math.max(0,r.amount),0);
   push({
    id:`counsel:${day}:woodcraft_need:${f.id}`,
    day,
    atMinute:w.minute,
    kind:'woodcraft_need',
    title:`灶堂「${f.name}」待刨修`,
    body:valleyWood>=f.woodCost
     ?`${hall.name}中的「${f.name}」略显松旧（完好度 ${f.condition}/100）。本次修缮需 ${f.woodCost} 份木材，林间目前有足量木料可采。`
     :`${hall.name}中的「${f.name}」待修（完好度 ${f.condition}/100），本次需 ${f.woodCost} 份木材。林间现存的可采木料不足一次修缮。`,
    locate:{at:hall.door,targetId:hall.id,kind:'building',label:`${hall.name} · ${f.name}`},
   });
  }
 }

 // 6. Weather shift observation
 const condition=w.mvpClimate?.current.condition??(w.frontierSeasons?worldClimateAtUs(w,w.frontierSeasons.lastUs).condition:w.weather);
 const activeSpiritWeather=spiritWeatherWindows(w).some(v=>v.start<=w.minute&&w.minute<v.end);
 if(condition==='rain'&&!activeSpiritWeather){
  const body=projectValleySpiritBody(w);
  push({
   id:`counsel:${day}:weather_shift:rain`,
   day,
   atMinute:w.minute,
   kind:'weather_shift',
   title:'山谷细雨绵绵',
   body:'此刻溪湾正落着山雨。若山主愿见晴光，可唤谷灵拨云放晴。',
   suggestedCommand:'放晴吧',
   locate:{at:body.at,targetId:'valley-spirit',kind:'spirit',label:'谷灵'},
  });
 }

 // 7. Quiet serene fallback so the player always sees at least one grounded observation
 if(!items.length){
  const home=valleySpiritHomeLocate(w);
  const c=calendar(w.minute);
  push({
   id:`counsel:${day}:quiet_blessing:valley`,
   day,
   atMinute:w.minute,
   kind:'quiet_blessing',
   title:'今日山中见闻',
   body:`第${c.year}年${seasons[c.season]}季第${c.day}日，谷内现有${living}位在世居民。可到${home.label}向谷灵问起今日的天气与山居近事。`,
   locate:home,
  });
 }

 return {version:1,day,items};
}
