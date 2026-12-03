import {createPregnancyLab} from '../world/pregnancy-experiment.js';
import {PREGNANCY_LAB_ID} from '../shared/pregnancy-experiment.js';
import {requestFrontierBody,suspendFrontierBody} from '../world/frontier-body.js';
import {FRONTIER_BODY,type FrontierBody} from '../shared/frontier-body.js';
import {configureWatershed} from '../world/weather-hazards.js';
import {randomUUID} from 'node:crypto';
import type {World} from '../shared/types.js';
import {createPlayableFrontierWorld} from '../world/formal-seed.js';
import {stepWorld} from '../world/engine.js';
import {advanceFrontierRuleDecisions} from './frontier-rule-decisions.js';
import {inheritReceiptHistory} from '../world/receipts.js';
import {enableCompletedMovement,forkCompletedMovement} from '../world/completed-movement.js';
import {WorldStore,workingEvents} from './store.js';
import {preflightWorldSave} from './save-preflight.js';
import {frontierSpiritCommands} from './frontier-spirit-commands.js';
import {advanceFrontierSpirit,validateFrontierSpirit,FRONTIER_SPIRIT_PAUSE} from '../world/frontier-spirit.js';

export function openFrontierRules(database:string,pregnancyExperiment=false){
 const check=(w:{id?:unknown;mode?:unknown;scenario?:unknown})=>{
  if(typeof w.id!=='string'||!w.id.startsWith('valley-frontier-local-')||w.mode!=='formal'||w.scenario!=='frontier')
   throw Error('此入口只可续读本机九人规则档，请使用独立存档。');
 };
 preflightWorldSave(database,{requireWorld:true,validateWorld:check});
 const store=new WorldStore(database);
 try{
  let saved=store.loadForRuntime();
  if(saved){check(saved);if(pregnancyExperiment!==!!saved.pregnancyPreparation?.experiment)throw Error('孕产实验仅可从独立新档开始，续读须选择该档原规则');}
  else {
   const initial=createPlayableFrontierWorld(5401,(pregnancyExperiment?PREGNANCY_LAB_ID:'valley-frontier-local-')+randomUUID());
   if(pregnancyExperiment)createPregnancyLab(initial);
   configureWatershed(initial,true);
   initial.clock.paused=false;initial.clock.reason=null;
   store.commit(initial,null);
   saved=store.loadForRuntime();
  }
  if(!saved)throw Error('九人世界未能保存');
  let world:World=saved;
  validateFrontierSpirit(world);
  enableCompletedMovement(world);
  function draftWorld(){
   const {map,events,processed,...state}=world;
   const draft:World={...structuredClone(state),map,events:[...events],processed:[]};
   inheritReceiptHistory(world,draft);forkCompletedMovement(world,draft);
   return draft;
  }
  function commit(draft:World){
   draft.revision=Math.max(world.revision+1,draft.revision);
   store.commit(draft,world.revision,{events:draft.events.slice(world.events.length),processed:draft.processed});
   draft.processed=[];draft.events=workingEvents(draft);world=draft;
  }
  const {readEffect,applyEffect}=frontierSpiritCommands(store,()=>world,mutate=>{const draft=draftWorld();if(mutate(draft)!==false)commit(draft);});
  function advance(minutes:number){
   if(!Number.isInteger(minutes)||minutes<1||minutes>60)throw Error('无效推进时长');
   if(world.clock.paused)return;
   const draft=draftWorld();
   for(let minute=0;minute<minutes&&!draft.clock.paused;minute++){
    advanceFrontierRuleDecisions(draft);
    const limit=draft.frontierSpiritAdvance;
    const before=draft.minute;
    stepWorld(draft,limit?Math.min(1,limit.until-draft.minute):1);
    advanceFrontierSpirit(draft,draft.minute-before);
    if(limit&&draft.minute>=limit.until){
     delete draft.frontierSpiritAdvance;
     if(limit.pauseAtEnd){draft.clock.paused=true;draft.clock.reason=FRONTIER_SPIRIT_PAUSE;}
    }
   }
   commit(draft);
  }
  function enableBodyProfile(enabled=true,definition:FrontierBody['definition']=FRONTIER_BODY){const draft=draftWorld();if(enabled?requestFrontierBody(draft,definition):suspendFrontierBody(draft))commit(draft);}
  function enableWatershed(enabled:boolean){const draft=draftWorld();if(configureWatershed(draft,enabled))commit(draft);}
  return {store,enableBodyProfile,enableWatershed,get world(){return world;},advance,readEffect,applyEffect,close:()=>store.close()};
 }catch(error){store.close();throw error;}
}
