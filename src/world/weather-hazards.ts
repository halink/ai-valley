import {riverBasin,riverFlood,channelBank,groundLevel,windShadow,watershedProfile} from './watershed.js';
import {worldClimateAtUs} from './valley-spirit-weather.js';
import {minuteToClimateUs} from './mvp-climate.js';
import {disasterContains,type FrontierDisaster} from '../shared/frontier-hazards.js';
import type {Vec,World} from '../shared/types.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance} from './navigation.js';
import {isSurfaceWater} from './water-supply.js';
import {DAY} from './time.js';

const directions=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}];
const key=(p:Vec)=>`${p.x},${p.y}`;
const terrain=(w:World,p:Vec)=>p.x>=0&&p.y>=0&&p.x<w.map.width&&p.y<w.map.height?w.map.tiles[p.y*w.map.width+p.x]:undefined;
const noise=(seed:number,n:number)=>((Math.imul(seed^(n*337),1103515245)>>>8)%997)/997;

/** Registration never invents past rain or modifies an already recorded disaster. */
export function initializeWeatherHazards(w:World){
 if(!w.frontierHazards)return;
 w.frontierHazards.weather??={version:1,enabled:false,registeredAt:w.minute,lastAt:w.minute,rainfall:0,runoff:0,strongWindMinutes:0,wind:0,nextFloodAt:w.minute,nextStormAt:w.minute};
}
/** Deliberate simulation rollout switch, not an observer control. Disabled until supply/care acceptance. */
export function setWeatherHazardsEnabled(w:World,enabled:boolean){
 initializeWeatherHazards(w);const s=w.frontierHazards?.weather;if(!s||s.enabled===enabled)return;
 s.enabled=enabled;s.lastAt=w.minute;s.sampledFrom=w.minute;s.rainfall=0;s.runoff=0;s.strongWindMinutes=0;s.wind=0;
 s.dryMinutes=0;delete s.lowWaterSince;
 emitLedgerEvent(w,{kind:'system',actors:[],place:{...w.map.entrance},text:enabled?'隔离验收已启用天气灾害的后续采样；不补算过去的雨量或灾害。':'已停用天气灾害的新预警；已经发生的险情、损害和修护记录继续保留。'});
}

export function configureWatershed(w:World,enabled:boolean){
 if(!riverBasin(w)||!w.id.startsWith('valley-frontier-local-'))throw Error('流域天气须在独立的九人本机地图启用');
 initializeWeatherHazards(w);const state=w.frontierHazards?.weather;if(!state)throw Error('此档缺少流域灾情登记');
 if(enabled&&state.enabled&&state.profile===watershedProfile||!enabled&&!state.enabled)return false;
 state.profile=watershedProfile;state.enabled=enabled;state.lastAt=w.minute;state.sampledFrom=w.minute;state.headwater=0;
 state.rainfall=0;state.runoff=0;state.strongWindMinutes=0;state.wind=0;
 state.dryMinutes=0;delete state.lowWaterSince;
 emitLedgerEvent(w,{kind:'system',actors:[],place:{...w.map.entrance},text:enabled?'谷地自今日起登记上游蓄水、河岸水位及山脊阵风。':'谷地暂停新的水文与阵风预警，已登记的险情继续。'});
 return true;
}

/** Existing tile geography only: no invented altitude. Water connectivity plus at most two shore steps. */
export function floodFootprint(w:World,waterAt:Vec,radius=7):Vec[]{
 if(terrain(w,waterAt)!=='water')return [];
 const seen=new Set<string>([key(waterAt)]),water=[waterAt];
 for(let i=0;i<water.length;i++)for(const dir of directions){const p={x:water[i].x+dir.x,y:water[i].y+dir.y};
  if(!seen.has(key(p))&&distance(p,waterAt)<=radius&&terrain(w,p)==='water'){seen.add(key(p));water.push(p);}
 }
 // Land never provides a shortcut into a disconnected water body.
 const footprint=[...water],queue=water.map(at=>({at,steps:0}));
 for(let i=0;i<queue.length;i++){const {at,steps}=queue[i];if(steps>=2)continue;
  for(const dir of directions){const p={x:at.x+dir.x,y:at.y+dir.y},t=terrain(w,p);
   if(seen.has(key(p))||distance(p,waterAt)>radius||!t||t==='water'||t==='cliff')continue;
   seen.add(key(p));footprint.push(p);queue.push({at:p,steps:steps+1});
  }
 }
 return footprint;
}

function weatherSite(w:World,kind:FrontierDisaster['kind'],day:number):Vec|null{
 const candidates:Vec[]=[];
 for(let y=1;y<w.map.height-1;y++)for(let x=1;x<w.map.width-1;x++){
  const at={x,y},t=terrain(w,at);
  if(kind==='flashFlood'?t==='water'&&isSurfaceWater(w,at)&&directions.some(d=>{const adjacent=terrain(w,{x:x+d.x,y:y+d.y});return adjacent&&adjacent!=='water'&&adjacent!=='cliff';}):t!=='water'&&t!=='cliff'&&(x+y)%3===0)candidates.push(at);
 }
 return candidates.length?candidates[Math.floor(noise(w.seed,day+(kind==='flashFlood'?430:911))*candidates.length)]:null;
}
function warnWeather(w:World,kind:FrontierDisaster['kind']){
 const state=w.frontierHazards!,s=state.weather!,day=Math.floor(w.minute/DAY);
 const basin=s.profile===watershedProfile&&riverBasin(w);
 const flood=kind==='flashFlood';
 const at=basin&&flood?channelBank(w,[105,175,241,300,368][day%5],day)??(w.map.suzhouGarden?weatherSite(w,kind,day):null):weatherSite(w,kind,day);if(!at)return false;
 let radius=flood?7:10,footprint:Vec[]|undefined,wave:FrontierDisaster['wave'],watershed:NonNullable<FrontierDisaster['weatherEvidence']>['watershed'];
 if(basin&&flood){const area=riverFlood(w,at,s.runoff);footprint=area.footprint;radius=area.reach;wave={cadence:2,bands:area.bands,reached:0};watershed={riseDm:area.rise,bedDm:groundLevel(w,at),upstream:s.headwater??0};}
 else if(basin){const east=noise(w.seed,day+40)>=.5,area=windShadow(w,at,s.wind,east);footprint=area.footprint;radius=area.reach;watershed={windDirection:east?'east':'west'};}
 else if(flood)footprint=floodFootprint(w,at,radius);
 if(footprint&&!footprint.some(p=>terrain(w,p)!=='water'))return false;
 const startsAt=w.minute+(kind==='flashFlood'?90:120),intensity=kind==='flashFlood'?Math.min(30,18+Math.floor(s.runoff/60)):Math.min(30,Math.floor(s.wind/2));
 const d:FrontierDisaster={id:`disaster:${state.nextSerial++}`,kind,at:{...at},radius,phase:'warning',warningAt:w.minute,startsAt,endsAt:startsAt+(kind==='flashFlood'?132:172),intensity,warned:[],exposure:{},...(footprint?{footprint}:{}),...(wave?{wave}:{}),weatherEvidence:{from:s.sampledFrom??s.registeredAt,through:w.minute,rainfall:s.rainfall,runoff:s.runoff,wind:s.wind,strongWindMinutes:s.strongWindMinutes,...(kind==='flashFlood'?{waterAt:{...at}}:{}),...(watershed?{watershed}:{})}};
 state.disasters.push(d);
 emitLedgerEvent(w,{kind:'hazard',actors:[],place:{...at},hazardFact:{disasterId:d.id,phase:'warning'},text:watershed&&'riseDm'in watershed?`上游蓄水与沿岸降雨形成 ${s.runoff.toFixed(1)} 单位径流，预计河面上涨 ${watershed.riseDm} 分米，${footprint!.length} 格连通河床和低岸进入预警。`:watershed&&'windDirection'in watershed?`持续阵风沿${watershed.windDirection==='east'?'东':'西'}向经过 ${footprint!.length} 格，背坡受山脊遮蔽。`:kind==='flashFlood'?`持续降雨已形成 ${s.runoff.toFixed(1)} 单位模拟径流，连通水岸 ${footprint!.length} 格进入洪水预警；未测绘海拔，不代表完整流域水文。`:`模拟阵风 ${s.wind.toFixed(1)} 已持续 ${Math.floor(s.strongWindMinutes)} 分钟，当前局地出现风暴预警。`});
 return true;
}
/** Sample only elapsed simulation time. A direct clock jump does not fabricate missing observations. */
export function advanceWeatherHazards(w:World,minutes:number){
 if(w.clock.paused||!Number.isFinite(minutes)||minutes<=0)return;
 initializeWeatherHazards(w);const state=w.frontierHazards,s=state?.weather;if(!state||!s)return;
 const elapsed=Math.max(0,Math.min(minutes,w.minute-s.lastAt,60));s.lastAt=w.minute;
 if(!s.enabled||!elapsed)return;
 if(s.profile===watershedProfile&&riverBasin(w)){
  // The soil and the river read the same rain and wind, including a player's time-bounded weather.
  for(let left=elapsed;left>1e-9;){
   const dt=Math.min(left,1),at=w.minute-left+dt/2;
   const sample=worldClimateAtUs(w,minuteToClimateUs(at)),rain=sample.precipitationPermille/1000*(sample.condition==='rain'?1:sample.condition==='mixed'?.5:0);
   const reservoir=(s.headwater??0)+rain*dt,release=reservoir*(1-Math.exp(-dt/90));
   s.headwater=reservoir-release;s.rainfall+=rain*dt;
   s.runoff=Math.max(0,Math.min(720,s.runoff+release+rain*dt-.18*dt));
   s.dryMinutes=rain===0&&s.runoff<25?Math.min(36*60,(s.dryMinutes??0)+dt):0;
   if(s.dryMinutes>=36*60&&s.lowWaterSince===undefined){
    s.lowWaterSince=w.minute;
    const bank=channelBank(w,241);
    if(bank)emitEvent(w,{kind:'hazard',actors:[],place:bank,text:'流域低径流已持续至少三十六小时，浅岸鱼群开始寻找相连深水。'});
   }else if(s.lowWaterSince!==undefined&&s.runoff>=35){
    delete s.lowWaterSince;
    const bank=channelBank(w,241);
    if(bank)emitEvent(w,{kind:'hazard',actors:[],place:bank,text:'降雨和上游来水恢复，河湾退出枯水期。鱼群仍从实际现存水域活动。'});
   }
   s.wind=sample.windPermille*.08;s.strongWindMinutes=s.wind>=48?s.strongWindMinutes+dt:0;left-=dt;
  }
 }else{
  const day=Math.floor(w.minute/DAY),rain=w.weather==='rain'?.6+noise(w.seed,day+71)*.8:0;
  s.rainfall+=rain*elapsed;s.runoff=Math.max(0,Math.min(720,s.runoff+(rain||-.5)*elapsed));
  s.wind=(w.weather==='rain'?20:8)+noise(w.seed,day+221)*(w.weather==='rain'?40:20);
  s.strongWindMinutes=s.wind>=48?s.strongWindMinutes+elapsed:0;
 }
 if(state.disasters.filter(d=>d.phase!=='ended').length>=2)return;
 if(s.runoff>=180&&w.minute>=s.nextFloodAt&&!state.disasters.some(d=>d.kind==='flashFlood'&&d.phase!=='ended')){
  if(warnWeather(w,'flashFlood'))s.nextFloodAt=w.minute+DAY;
  else s.nextFloodAt=w.minute+60;
 }
 if(s.strongWindMinutes>=60&&w.minute>=s.nextStormAt&&!state.disasters.some(d=>d.kind==='windstorm'&&d.phase!=='ended')){
  if(warnWeather(w,'windstorm'))s.nextStormAt=w.minute+DAY;
  else s.nextStormAt=w.minute+60;
 }
}
export function activeFloods(w:World){return w.frontierHazards?.disasters.filter(d=>d.kind==='flashFlood'&&d.phase==='active'&&d.footprint)??[];}
export function floodedAt(w:World,at:Vec){return activeFloods(w).some(d=>disasterContains(d,at));}
