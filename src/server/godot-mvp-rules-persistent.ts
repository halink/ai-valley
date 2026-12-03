/** Ordinary persistent rule world. No private G1/G2 approval or special-save
 * execution paths. Existing incompatible experimental saves remain rejected
 * by read-only preflight, never reset or converted by this entrypoint. */
import {lstatSync} from 'node:fs';
import {createMvpSession,createMvpServer,createMvpWorld} from './godot-mvp.js';
import {assertMvpWorld,upgradeMvpWorld} from './godot-mvp-persistent.js';
import {adoptMvpClimate,assertMvpClimateWorld,validateMvpClimate} from '../world/mvp-climate-state.js';
import {adoptMvpSoil} from '../world/mvp-soil.js';
import {adoptMvpAgriculture} from '../world/mvp-agriculture.js';
import {isOrdinaryFreshPendingPath} from './ordinary-fresh-genesis.js';
import {isDisposableRulesScratchPath} from './disposable-native-rules-save.js';
import {isOrdinaryG2DevelopmentOriginScratch} from './ordinary-g2-development-origin.js';
import {preflightWorldSave} from './save-preflight.js';
import {WorldStore} from './store.js';
import {acquireRuntimeOwnership,type RuntimeOwnership} from './runtime-lock.js';
import {assertGodotWebExport} from './godot-web.js';
import {ValleySpiritJournal,publicWeatherProjection,valleySpiritUnavailable} from './valley-spirit.js';
import {SqliteValleySpiritPermissions} from './valley-spirit-permissions.js';
import {inspectValleySpiritAlmanac,SqliteValleySpiritAlmanacReader} from './valley-spirit-almanac-store.js';
import {createValleySpiritPublicReaders,type ValleySpiritPublicReaders} from './valley-spirit-reader.js';
import type {ValleySpiritDialogueAccess} from './valley-spirit-dialogue-http.js';
import type {World} from '../shared/types.js';

type PersistentRulesOptions={database:string;port:number;webRoot?:string;autoStart?:boolean;tickMs?:number;valleySpiritDialogue?:ValleySpiritDialogueAccess};

function assertOrdinaryRuleWorld(w:World){
 assertMvpWorld(w);assertMvpClimateWorld(w);
 const m=w.metrics;
 if(!m||!Array.isArray(m.inFlight)||m.inFlight.length||m.configured!==false||[m.requests,m.successes,m.failures,m.inputTokens,m.outputTokens].some(n=>n!==0)||m.lastAttemptModel!==undefined||m.admissionCancellation!==undefined||m.routing!==undefined||Object.keys(m.usageWindow??{}).length||Object.keys(m.selfHostedCooldowns??{}).length||m.unmeteredFailures||m.valleySpiritInFlight!==undefined||m.valleySpiritUnmetered||Object.values(m.valleySpiritUsage??{}).some(n=>n!==0))
  throw Error('mvp_rules_model_history_unsupported');
}

export async function startPersistentRulesMvp(options:PersistentRulesOptions){
 if(Object.keys(options).some(k=>!['database','port','webRoot','autoStart','tickMs','valleySpiritDialogue'].includes(k)))throw Error('mvp_rules_unsupported_private_options');
 if(typeof options.database!=='string'||!options.database.trim())throw Error('mvp_rules_database_required');
 if(isOrdinaryFreshPendingPath(options.database))throw Error('save_ordinary_fresh_genesis_pending');
 if(isDisposableRulesScratchPath(options.database))throw Error('disposable_native_rules_no_http');
 if(isOrdinaryG2DevelopmentOriginScratch(options.database))throw Error('ordinary_g2_development_no_http');
 if(!Number.isInteger(options.port)||options.port<0||options.port>65535)throw Error('godot_mvp_invalid_port');
 const tickMs=options.tickMs??500;if(!Number.isFinite(tickMs)||tickMs<100)throw Error('mvp_rules_invalid_tick');
 const webExport=options.webRoot===undefined?undefined:assertGodotWebExport(options.webRoot);
 let owner:RuntimeOwnership|undefined,store:WorldStore|undefined,session:ReturnType<typeof createMvpSession>|undefined;
 let server:ReturnType<typeof createMvpServer>|undefined,timer:ReturnType<typeof setInterval>|undefined;
 let journal:ValleySpiritJournal|undefined,permissions:SqliteValleySpiritPermissions|undefined;
 let almanac:SqliteValleySpiritAlmanacReader|undefined,viewers:ValleySpiritPublicReaders|undefined;
 let closing:Promise<void>|undefined;
 const close=():Promise<void>=>closing??=(async()=>{
  if(timer)clearInterval(timer);timer=undefined;
  if(server){server.closeAllConnections();await new Promise<void>(done=>server!.close(()=>done()));server=undefined;}
  try{almanac?.close();}catch{/* independent historical presentation */}
  try{permissions?.close();}catch{journal?.isolate();}
  store?.close();store=undefined;owner?.release();owner=undefined;
 })().catch(e=>{closing=undefined;throw e;});
 try{
  owner=acquireRuntimeOwnership(options.database);owner.assertOwned();
  try{lstatSync(owner.database+'.self-hosted-session');throw Error('mvp_rules_unresolved_session');}
  catch(e){if(!(e&&typeof e==='object'&&'code' in e&&e.code==='ENOENT'))throw e;}
  let almanacReadable=true;
  const probe=preflightWorldSave(owner.database,{requireWorld:true,inspectOptionalAlmanac:(db,w)=>{
   try{inspectValleySpiritAlmanac(db,(w as unknown as World).id);}catch{almanacReadable=false;}
  },validateWorld:value=>assertOrdinaryRuleWorld(value as unknown as World)});
  if(probe)validateMvpClimate(probe as unknown as World);
  const snapshot=()=>({...session!.snapshot(),valleySpirit:journal?.view()??valleySpiritUnavailable()});
  server=createMvpServer({snapshot,get world(){return session?.world;},applyValleySpiritEffect:(id,effect,digest)=>session!.applyValleySpiritEffect(id,effect,digest)},
   {webExport,journalArchive:()=>store,valleySpiritDialogue:options.valleySpiritDialogue,valleySpiritSource:ref=>journal?.resolveSource(ref)??null,
    valleySpiritArchive:query=>journal?.archive(query)??{status:'unavailable'},
    valleySpiritReaders:{almanac:id=>viewers?.almanac(id)??null,latestAlmanac:()=>viewers?.latestAlmanac()??{status:'unavailable'}}});
  await new Promise<void>((done,fail)=>{server!.once('error',fail);server!.listen(options.port,'127.0.0.1',()=>{server!.off('error',fail);done();});});
  store=new WorldStore(owner.database,{allowMvpClimate:true});
  const saved=store.load(),world=structuredClone(saved??createMvpWorld());assertOrdinaryRuleWorld(world);
  const upgraded=upgradeMvpWorld(world),climate=adoptMvpClimate(world),soil=adoptMvpSoil(world),agriculture=adoptMvpAgriculture(world);
  // The old weather-to-fruit approval pipeline alone required a separate
  // natural rain-id ledger. Preserve any saved ledger; never create one for
  // a new ordinary world or an older world that has no such dependency.
  if(climate||soil||agriculture)world.revision++;
  if(!saved||upgraded||climate||soil||agriculture)store.commit(world,saved?.revision??null);
  session=createMvpSession({world,persistent:true,commit:(draft,revision)=>{
   owner!.assertOwned();store!.commit(draft,revision);
   try{journal?.observe(publicWeatherProjection(draft));}catch{journal?.isolate();}
  }});
  const initial=publicWeatherProjection(session.world);
  if(initial)try{
   permissions=new SqliteValleySpiritPermissions(owner.database,initial.worldId,()=>owner!.assertOwned());
   journal=new ValleySpiritJournal(owner.database,initial,()=>owner!.assertOwned(),permissions);journal.observe(initial);
   if(almanacReadable)try{almanac=new SqliteValleySpiritAlmanacReader(owner.database,initial.worldId,()=>owner!.assertOwned());}catch{/* optional historical reader */}
   viewers=createValleySpiritPublicReaders(journal,almanac);
  }catch{journal?.isolate();}
  if(options.autoStart!==false)timer=setInterval(()=>session!.advanceWall(tickMs),tickMs);
  return {get session(){return session!;},server,snapshot,close};
 }catch(error){await close();throw error;}
}
