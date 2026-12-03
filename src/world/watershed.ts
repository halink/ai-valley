import type {FrontierDisaster} from '../shared/frontier-hazards.js';
import type {Vec,World} from '../shared/types.js';
import {FORMAL_WIDTH,FORMAL_HEIGHT} from '../shared/formal-regions.js';

export const riverAxis=(y:number)=>438+12*Math.sin((y-111)/33)+9*Math.cos(y/19)+Math.max(0,160-y)*.53;
export const riverHalfWidth=(y:number)=>4.7+Math.max(0,y-325)*.14;
export const watershedProfile='watershed@1';
export function riverBasin(w:World){return !!w.frontierSeasons&&(!!w.map.suzhouGarden||w.map.width>=FORMAL_WIDTH&&w.map.height>=FORMAL_HEIGHT);}
const neighbours=[{x:0,y:-1},{x:1,y:0},{x:0,y:1},{x:-1,y:0}];
function tile(w:World,x:number,y:number){return x>=0&&y>=0&&x<w.map.width&&y<w.map.height?w.map.tiles[y*w.map.width+x]:undefined;}
const waterLevel=(w:World,y:number)=>Math.max(0,Math.round(w.map.suzhouGarden?(w.map.suzhouGarden.baseSize.y-1-y)*.2:(418-y)*.36));

function gardenBankRise(w:World,p:Vec){
 for(let distance=1;distance<=6;distance++)for(let dx=-distance;dx<=distance;dx++){
  const dy=distance-Math.abs(dx);
  if(tile(w,p.x+dx,p.y+dy)==='water'||(dy&&tile(w,p.x+dx,p.y-dy)==='water'))return 3+2*distance;
 }
 return 17;
}

/** Shared game datum in decimetres. Lake and river drain south to the estuary.
 * The base surface follows the channel; raised banks, rock and east terraces add relief. */
export function groundLevel(w:World,p:Vec):number{
 const t=tile(w,p.x,p.y),bed=waterLevel(w,p.y);
 if(t==='water')return bed;
 if(w.map.suzhouGarden)return bed+(t==='cliff'?80:t==='sand'?2:t==='bridge'?4:gardenBankRise(w,p));
 const bank=Math.max(0,Math.abs(p.x-riverAxis(p.y))-riverHalfWidth(p.y));
 const terrace=p.x>468&&p.y>155&&p.y<212?12:0;
 const close=t==='sand'?2:Math.max(3,Math.round(bank*.74));
 return bed+close+terrace+(t==='cliff'?80:0);
}

export function channelBank(w:World,y:number,gardenBankIndex=0):Vec|null {
 if(w.map.suzhouGarden){
  const valid=w.map.suzhouGarden.floodBanks.filter(p=>tile(w,p.x,p.y)==='water'&&neighbours.some(d=>{
   const adjoining=tile(w,p.x+d.x,p.y+d.y);
   return adjoining&&adjoining!=='water'&&adjoining!=='cliff';
  }));
  return valid.length?valid[gardenBankIndex%valid.length]:null;
 }
 const x=Math.round(riverAxis(y));
 for(let step=0;step<28;step++){
  const p={x:x-step,y};if(tile(w,p.x,p.y)==='water'&&tile(w,p.x-1,p.y)!=='water')return p;
 }
 return null;
}

/** Flood must travel through adjacent cells; a high bank cannot flood its isolated back side. */
export function riverFlood(w:World,site:Vec,runoff:number){
 const rise=Math.min(15,Math.max(3,Math.floor(runoff/30)));
 const reach=Math.min(35,12+Math.floor(rise*1.4));
 const footprint:Vec[]=[],bands:Vec[][]=[];
 if(tile(w,site.x,site.y)!=='water')return {footprint,rise,reach,bands};
 const queue=[{at:site,depth:0}],seen=new Set([site.y*w.map.width+site.x]);
 for(let i=0;i<queue.length;i++){
  const {at:p,depth}=queue[i];footprint.push(p);(bands[depth]??=[]).push(p);
  for(const d of neighbours){
   const x=p.x+d.x,y=p.y+d.y,t=tile(w,x,y),key=y*w.map.width+x;
   if(!t||t==='cliff'||seen.has(key)||y<site.y-5||y>site.y+reach||Math.abs(x-site.x)+Math.abs(y-site.y)>reach)continue;
   seen.add(key);
   if(groundLevel(w,{x,y})-waterLevel(w,y)<=rise)queue.push({at:{x,y},depth:depth+1});
  }
 }
 return {footprint,rise,reach,bands};
}

/** Exposure follows a wind corridor. A ridge intercepts the gust downwind; closed rock is impassable. */
export function windShadow(w:World,site:Vec,wind:number,east:boolean){
 const span=Math.min(30,Math.max(8,Math.floor(wind/2))),footprint:Vec[]=[];
 for(let n=0;n<=span;n++)for(let side=-4;side<=4;side++){
  if(Math.abs(side)>1+n*.2)continue;
  const x=site.x+(east?n:-n),y=site.y+side,t=tile(w,x,y);
  if(!t||t==='cliff')continue;
  let blocked=false;
  for(let back=1;back<=Math.min(n,8);back++)if(tile(w,x+(east?-back:back),y)==='cliff'){blocked=true;break;}
  if(!blocked)footprint.push({x,y});
 }
 return {footprint,reach:span+4};
}

export function preserveWatermark(d:FrontierDisaster){
 if(!d.weatherEvidence?.watershed||!d.footprint||d.closedArea)return;
 const full=d.wave?d.wave.bands.reduce((n,band)=>n+band.length,0):d.footprint.length;
 const actual=d.phase==='active'?d.footprint:[];
 const rows:Array<[number,number,number]>=[];
 for(const p of [...actual].sort((a,b)=>a.y-b.y||a.x-b.x)){
  const row=rows.at(-1);
  if(row&&p.y===row[0]&&p.x===row[2]+1)row[2]=p.x;
  else rows.push([p.y,p.x,p.x]);
 }
 d.closedArea={forecast:full,reached:actual.length,rows};
 delete d.footprint;delete d.wave;
}
