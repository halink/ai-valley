import type {World,WorldEvent} from '../shared/types.js';
import {publicJournalText} from './journal-chronicle.js';

const perDirection=6;
const perPairExchange=8,totalExchanges=80;

function recentExchanges(events:WorldEvent[],residents:Set<string>){
 const counts=new Map<string,number>();
 const exchanges:{id:string;at:number;speaker:string;listeners:string[];audience:number;text:string;conversationId?:string}[]=[];
 for(let i=events.length-1;i>=0&&exchanges.length<totalExchanges;i--){
  const e=events[i];
  if(e.kind!=='conversation'||e.observerOnly)continue;
  const [speaker,...others]=e.actors;
  if(!residents.has(speaker))continue;
  const audience=[...new Set(others)].filter(id=>id!==speaker);
  const present=audience.filter(id=>residents.has(id));
  if(!present.length)continue;
  const text=publicJournalText(e.speechText??e.text);
  if(!text)continue;
  const listeners=present.filter(id=>{
   const key=JSON.stringify(speaker<id?[speaker,id]:[id,speaker]),count=counts.get(key)??0;
   if(count>=perPairExchange)return false;
   counts.set(key,count+1);return true;
  });
  if(listeners.length)exchanges.push({id:e.id,at:e.at,speaker,listeners,audience:audience.length+1,text,
   ...(e.conversationId?{conversationId:e.conversationId}:{})});
 }
 return exchanges;
}

/** Read the referenced experiences before the public world snapshot trims its event tail. */
export function relationshipObservation(world:World){
 const ids=new Set(world.residents.map(r=>r.id));
 const directions=new Map<string,number>();
 const sourceIds=new Set<string>();
 for(const resident of world.residents)for(const relation of resident.relations??[]){
  if(!ids.has(relation.targetId)||resident.id===relation.targetId)continue;
  directions.set(JSON.stringify([resident.id,relation.targetId]),0);
  if(relation.lastInterpretation)sourceIds.add(relation.lastInterpretation.sourceEventId);
 }
 const records:Array<Pick<WorldEvent,'id'|'at'|'text'|'interpretation'|'valleySpiritEffect'>>=[];
 let open=directions.size;
 for(let i=world.events.length-1;i>=0&&open>0;i--){
  const {id,at,kind,text,interpretation}=world.events[i];
  const valleySpiritEffect=world.events[i].valleySpiritEffect??world.events[i].frontierSpiritEffect;
  const effect=valleySpiritEffect?.effect;
  const divine=effect?.type==='resident.relationship'?effect:undefined;
  if(!divine&&(kind!=='relationship'||!interpretation))continue;
  const key=JSON.stringify(divine?[divine.fromId,divine.toId]:[interpretation!.observerId,interpretation!.targetId]);
  const count=directions.get(key);
  if(count===undefined||count>=perDirection)continue;
  if(divine)records.push({id,at,text,valleySpiritEffect});
  else {records.push({id,at,text,interpretation});sourceIds.add(interpretation!.sourceEventId);}
  directions.set(key,count+1);
  if(count+1===perDirection)open--;
 }
 const sources:Array<Pick<WorldEvent,'id'|'at'|'text'>>=[];
 for(let i=world.events.length-1;i>=0&&sourceIds.size>0;i--){
  const {id,at,text}=world.events[i];
  if(sourceIds.delete(id))sources.push({id,at,text});
 }
 return {records,sources,exchanges:recentExchanges(world.events,ids)};
}
