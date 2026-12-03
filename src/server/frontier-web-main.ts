/** Local nine-person game. The resident rule driver reads the usual personal choices. */
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {assertGodotWebExport,serveGodotWeb} from './godot-web.js';
import {frontierWeb} from './frontier-web.js';
import {openFrontierRules} from './frontier-rules.js';
import {PREGNANCY_EXPERIMENT} from '../shared/pregnancy-experiment.js';
import {FRONTIER_BODY,FRONTIER_BODY_HEALTH} from '../shared/frontier-body.js';
import {gameMinutesFromWall} from '../world/time.js';

const web=assertGodotWebExport(fileURLToPath(new URL('../../output/godot-web/',import.meta.url)));
const pregnancyExperiment=process.env.VALLEY_FRONTIER_BODY_PROFILE===PREGNANCY_EXPERIMENT;
const database=resolve(process.env.VALLEY_FRONTIER_RULES_DB??(pregnancyExperiment?'runtime/frontier-garden-gestation-lab/world.sqlite':'runtime/frontier-garden/world.sqlite'));
const port=Number(process.env.VALLEY_FRONTIER_PORT??3418);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('无效的本机端口。');
const server=createServer();
await new Promise<void>((done,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',done);});
try{
 const bodyProfile=process.env.VALLEY_FRONTIER_BODY_PROFILE;
 if(bodyProfile&&!['body-water-rest@1','body-water-rest@2',PREGNANCY_EXPERIMENT,'off'].includes(bodyProfile))throw Error('未知的本机身体规则版本');
 const weatherProfile=process.env.VALLEY_FRONTIER_WEATHER_PROFILE;
 if(weatherProfile&&weatherProfile!=='watershed@1'&&weatherProfile!=='off')throw Error('未知的本机流域天气规则版本');
 const session=openFrontierRules(database,pregnancyExperiment),api=frontierWeb(()=>session.world,session.store,'local-rules',false,{readEffect:session.readEffect,applyEffect:session.applyEffect});
 try{
  if(bodyProfile&&!pregnancyExperiment)session.enableBodyProfile(bodyProfile!=='off',bodyProfile==='body-water-rest@2'?FRONTIER_BODY_HEALTH:FRONTIER_BODY);
  if(weatherProfile)session.enableWatershed(weatherProfile!=='off');
 }catch(error){session.close();throw error;}
 server.on('request',(req,res)=>{
  try{
   if(serveGodotWeb(req,res,web)||api(req,res))return;
   res.writeHead(404);res.end();
  }catch{if(!res.headersSent)res.writeHead(503);res.end();}
 });
 let last=performance.now(),remainder=0;
 const timer=setInterval(()=>{
  const now=performance.now();
  if(session.world.clock.paused){last=now;remainder=0;return;}
  remainder+=gameMinutesFromWall(Math.min(now-last,3000),session.world.clock.realMinutesPerDay);
  last=now;
  const minutes=Math.min(60,Math.floor(remainder));if(!minutes)return;
  try{session.advance(minutes);remainder-=minutes;}
  catch(error){console.error(error instanceof Error?error.message:'推进失败');process.exitCode=1;stop();}
 },500);
 let closing=false;
 function stop(){
  if(closing)return;closing=true;clearInterval(timer);server.closeAllConnections();server.close();session.close();
 }
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 console.log(`溪岚谷 · ${pregnancyExperiment?'九人本地孕产实验档':'九人本地规则存档'} http://127.0.0.1:${port}`);
}catch(error){server.close();throw error;}
