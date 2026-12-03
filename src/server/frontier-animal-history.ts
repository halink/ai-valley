import {faunaReading} from '../world/fauna-chronicle.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {World} from '../shared/types.js';
import {observerSocialAppointmentEvent} from '../shared/social-appointments.js';
import {HistoryQueryError,parseHistoryQuery} from './history-query.js';
import type {WorldStore} from './store.js';

export function animalHistoryRequest(req:IncomingMessage,res:ServerResponse,w:()=>World,store:WorldStore):boolean {
 if(!req.url?.startsWith('/ai-town/api/history/page?')||req.method!=='GET')return false;
 const url=new URL(req.url,'http://localhost');
 if(url.pathname!=='/ai-town/api/history/page'||!url.searchParams.has('animal'))return false;
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 try{
  const world=w(),expected=url.searchParams.get('world');
  if(expected&&expected!==world.id){res.statusCode=409;res.end(JSON.stringify({error:'world_changed'}));return true;}
  url.searchParams.delete('world');
  const query=parseHistoryQuery(url.searchParams);
  const page=store.historyPage(world.id,query);
  const events=page.events.map(e=>{
   const {faunaReadings,...event}=observerSocialAppointmentEvent(e);
   if(!faunaReadings)return event;
   const reading=faunaReading(e,query.animalId!);
   return {...event,animalIds:[query.animalId!],reading};
  });
  res.end(JSON.stringify({...page,events,observedRevision:world.revision}));
 }catch(error){
  res.statusCode=error instanceof HistoryQueryError?400:503;
  res.end(JSON.stringify({error:error instanceof HistoryQueryError?error.message:'history_unavailable'}));
 }
 return true;
}
