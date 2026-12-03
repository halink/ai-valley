import {wildRegionObservation} from '../world/regional-wildlife.js';
import {frontierProvisions} from '../world/frontier-provisions.js';
import {frontierSeasonObservation} from '../world/frontier-seasons.js';
import {supportsFrontierSpirit,spiritGuardState} from '../shared/frontier-spirit.js';
import {projectValleySpiritBody} from '../world/valley-spirit-body.js';
import {projectValleySpiritCounsel} from '../world/valley-spirit-counsel.js';
import {townRouteRequest} from './town-routes.js';
import {townArchiveRequest} from './town-archive.js';
import {animalHistoryRequest} from './frontier-animal-history.js';
import {gzipSync} from 'node:zlib';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {World} from '../shared/types.js';
import {VALLEY_VERSION} from '../shared/version.js';
import {observerSocialAppointmentEvent} from '../shared/social-appointments.js';
import {completedMovementSnapshot,residentMovementSnapshot} from '../world/completed-movement.js';
import {terrainRevision} from './landscape.js';
import {roomObservation} from './room-observation.js';
import {relationshipObservation} from './relationship-observation.js';
import {createJournalHttp} from './journal-chronicle.js';
import {createValleySpiritDialogueHttp,type ValleySpiritDialogueAccess} from './valley-spirit-dialogue-http.js';
import type {ValleySpiritDialogueOptions} from './valley-spirit-dialogue.js';
import type {WorldStore} from './store.js';

export function frontierWeb(readWorld:()=>World,store:WorldStore,driver:'local-rules'|'model'|'disabled',ephemeral:boolean,spirit:ValleySpiritDialogueOptions={},access:ValleySpiritDialogueAccess={}){
 const journal=createJournalHttp(readWorld,()=>store);
 const dialogue=createValleySpiritDialogueHttp(readWorld,access,spirit);
 let previous:World|undefined;
 let full:object,increment:object;
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  if(townRouteRequest(req,res,readWorld))return true;
  if(townArchiveRequest(req,res,readWorld,store))return true;
  if(animalHistoryRequest(req,res,readWorld,store))return true;
  if(journal(req,res)||dialogue.handle(req,res))return true;
  if(req.url!=='/ai-town/api/world'||!['GET','HEAD'].includes(req.method??''))return false;
  const world=readWorld(),key=terrainRevision(world.map);
  if(previous!==world){
   const {map,metrics,events,processed,frontierSpirit,...state}=world;
   const {usageWindow,inFlight,selfHostedCooldowns,...publicMetrics}=metrics;
   const spiritState=supportsFrontierSpirit(world)?{valleySpiritBody:projectValleySpiritBody(world),valleySpiritGuard:spiritGuardState(world)}:{};
   const recent=events.slice(-180).map(e=>{
    const event=observerSocialAppointmentEvent(e);
    if(!event.faunaReadings)return event;
    // Each animal's daily measurements are available on its own archive page.
    const {faunaReadings,...summary}=event;return summary;
   });
   const dynamic={...state,...spiritState,wildlifeRegions:wildRegionObservation(world),metrics:{...publicMetrics,inFlight:[]},processed:[],events:recent};
   const details={frontier:{driver,ephemeral,seasons:frontierSeasonObservation(world),supplies:world.frontierSeasons?Object.fromEntries(world.residents.filter(r=>r.status==='alive'&&r.residency!=='outside').map(r=>[r.id,frontierProvisions(world,r)])):undefined},valleySpiritCounsel:projectValleySpiritCounsel(world),version:VALLEY_VERSION,mapRevision:key,serverTime:new Date().toISOString(),
    roomViews:roomObservation(world),relationshipHistory:relationshipObservation(world),
    movement:completedMovementSnapshot(world),residentMovement:residentMovementSnapshot(world)};
   full={...details,world:{...dynamic,map}};
   increment={...details,mapUnchanged:true,world:dynamic};
   previous=world;
  }
  const sameMap=req.headers['x-valley-terrain']===world.id+'.'+key;
  const response={...(sameMap?increment:full),valleySpiritDialogue:dialogue.capability(req)};
  // Browser fetch already decodes HTTP content encoding. Godot HTTPRequest
  // would decode a second time when Fetch exposes the gzip response header.
  const zipped=req.headers['x-valley-view']!=='godot'&&/(?:^|,)\s*gzip(?:\s*,|$)/i.test(req.headers['accept-encoding']??'');
  res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Accept-Encoding, X-Valley-Terrain, X-Valley-View',...(zipped?{'Content-Encoding':'gzip'}:{})});
  if(req.method==='HEAD')res.end();
  else {const body=JSON.stringify(response);res.end(zipped?gzipSync(body,{level:1}):body);}
  return true;
 };
}
