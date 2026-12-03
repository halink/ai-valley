import {createHash,timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Vec,World} from '../shared/types.js';
import {supportsValleySpiritEffects} from '../world/valley-spirit-intervention.js';
import {supportsFrontierSpirit,spiritGuardState} from '../shared/frontier-spirit.js';
import {frontierSpiritTools} from '../world/frontier-spirit.js';
import {createValleySpiritDialogue,type ValleySpiritDialogueOptions,type ValleySpiritReply} from './valley-spirit-dialogue.js';

export type ValleySpiritDialogueAccess=Readonly<{accessToken?:string;requireToken?:true}>;
type Reply=ValleySpiritReply;
const PATH='/ai-town/api/valley-spirit/dialogue',MAX_BODY=4096,READ_TIMEOUT_MS=5000;
export const isValleySpiritAccessToken=(value:unknown):value is string=>typeof value==='string'&&value.length>=32&&value.length<=256&&value===value.trim()&&/^[A-Za-z0-9._~+\/-]+={0,2}$/.test(value);
const digest=(token:string)=>createHash('sha256').update(token).digest();
const single=(req:IncomingMessage,name:string)=>(req.headersDistinct[name]?.length??0)<=1;

function localOwner(req:IncomingMessage):boolean {
 const port=req.socket.localPort,host=`127.0.0.1:${port}`;
 return req.socket.remoteAddress==='127.0.0.1'&&typeof port==='number'&&
  req.headers.host===host&&req.headersDistinct.host?.length===1&&single(req,'origin')&&single(req,'sec-fetch-site')&&
  (req.headers.origin===undefined||req.headers.origin===`http://${host}`)&&
  (req.headers['sec-fetch-site']===undefined||req.headers['sec-fetch-site']==='same-origin')&&
  !Object.keys(req.headers).some(key=>key==='forwarded'||key.startsWith('x-forwarded-')||key==='via'||key==='x-real-ip'||key==='cf-connecting-ip'||key==='true-client-ip'||key==='proxy-authorization');
}

// The listener itself binds only to loopback. A reverse proxy must retain the
// external Host and forwarding headers, terminate HTTPS, and protect secrets;
// these headers are never evidence of the player's identity.
function sameHttpsOrigin(req:IncomingMessage):boolean {
 const origin=req.headers.origin;
 if(typeof origin!=='string'||req.headersDistinct.origin?.length!==1||req.headersDistinct.host?.length!==1||
  !single(req,'sec-fetch-site')||(req.headers['sec-fetch-site']!==undefined&&req.headers['sec-fetch-site']!=='same-origin'))return false;
 try{const url=new URL(origin);return url.protocol==='https:'&&origin===url.origin&&url.host===req.headers.host;}catch{return false;}
}

function failure(status:'invalid'|'unavailable',answer:string):Reply {
 return {status,mode:'facts',worldId:null,atMinute:null,revision:null,answer,sources:[]};
}

function send(res:ServerResponse,code:number,body:Reply){
 res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(body));
}

/** One authorized conversation Adapter. The runtime supplies its model and
 * transactional effect interfaces; neither credentials nor raw World escape. */
export function createValleySpiritDialogueHttp(readWorld:()=>World|undefined,access:ValleySpiritDialogueAccess,options:ValleySpiritDialogueOptions={}){
 const token=access.accessToken,requireToken=access.requireToken===true;
 // A bad optional dialogue setting must not stop residents or weaken access:
 // treat it as absent. In token-only mode this leaves the dialogue unavailable.
 const tokenHash=isValleySpiritAccessToken(token)?digest(token):undefined;
 const respond=createValleySpiritDialogue(readWorld,options);
 function authorized(req:IncomingMessage):boolean {
  if(req.headers.authorization===undefined)return !requireToken&&localOwner(req);
  const authorization=req.headers.authorization;
  if(!tokenHash||req.headersDistinct.authorization?.length!==1||typeof authorization!=='string'||
   !authorization.startsWith('Bearer ')||!(localOwner(req)||sameHttpsOrigin(req)))return false;
  const supplied=authorization.slice(7);
  return isValleySpiritAccessToken(supplied)&&timingSafeEqual(tokenHash,digest(supplied));
 }
 function capability(req:IncomingMessage){
  const local=!requireToken&&localOwner(req);
  if(!local&&!tokenHash)return undefined;
  const world=readWorld();
  const frontier=!!options.applyEffect&&!!options.readEffect&&!!world&&supportsFrontierSpirit(world);
  const guardian=frontier||!!options.applyEffect&&!!world&&supportsValleySpiritEffects(world),interventions=guardian;
  // The model snapshot has a bounded event tail; the last real guardian action
  // remains visible even if ordinary resident events have since pushed it out.
  let guardianLatest:string|undefined;
  const guardianHistory:Array<{eventId:string;atMinute:number;text:string;at:Vec;targetId?:string}>=[];
  // Availability is public to let the owner authenticate; historical private
  // details beyond the ordinary public snapshot are not a capability marker.
  if(guardian&&authorized(req)&&world&&spiritGuardState(world))for(let i=world.events.length-1;i>=0&&guardianHistory.length<5;i--){
   const event=world.events[i],fact=event.valleySpiritEffect??event.frontierSpiritEffect;
   if(fact?.origin==='guardian'){
    const targetId='targetId'in fact.effect?fact.effect.targetId:undefined;
    guardianHistory.push({eventId:event.id,atMinute:event.at,text:event.text,at:{x:event.place.x,y:event.place.y},...(targetId?{targetId}:{})});
   }
  }
  guardianLatest=guardianHistory[0]?.text;
  return {available:true as const,requiresToken:!local,model:!!options.complete,interventions,
   guardian,...(frontier?{supportedEffects:frontierSpiritTools}:{}),...(guardianLatest?{guardianLatest}:{}),...(guardianHistory.length?{guardianHistory}:{})};
 }
 function handle(req:IncomingMessage,res:ServerResponse):boolean {
  if(req.url!==PATH)return false;
  // Rejected or incomplete bodies must not keep this connection or allocate
  // unbounded data. No origin reflection, credential echo, or URL tokens.
  const reject=(code:number,body:Reply)=>{
   req.on('error',()=>{});req.pause();res.setHeader('Connection','close');send(res,code,body);
  };
  if(req.method!=='POST'){res.setHeader('Allow','POST');reject(405,failure('invalid','谷灵对话仅接受 POST。'));return true;}
  if(!authorized(req)){reject(403,failure('unavailable','谷灵对话仅向授权玩家开放。'));return true;}
  if(!single(req,'content-type')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')||
   !single(req,'content-encoding')||(req.headers['content-encoding']!==undefined&&req.headers['content-encoding']!=='identity')){
   reject(415,failure('invalid','请发送 UTF-8 JSON。'));return true;
  }
  const declared=req.headers['content-length'];
  if(declared!==undefined&&Number(declared)>MAX_BODY){reject(413,failure('invalid','对话内容过长。'));return true;}
  let finished=false,total=0;
  const chunks:Buffer[]=[];
  const stop=()=>{finished=true;clearTimeout(timer);chunks.length=0;};
  const fail=(code:number,body:Reply)=>{if(!finished){stop();reject(code,body);}};
  const timer=setTimeout(()=>fail(408,failure('invalid','接收对话超时，请重试。')),READ_TIMEOUT_MS);timer.unref();
  req.on('data',(chunk:Buffer)=>{
   if(finished)return;
   total+=chunk.length;
   if(total>MAX_BODY){fail(413,failure('invalid','对话内容过长。'));return;}
   chunks.push(chunk);
  });
  req.once('end',async()=>{
   if(finished)return;
   let input:unknown;
   try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,total)));}
   catch{fail(400,failure('invalid','对话 JSON 格式无效。'));return;}
   stop();
   let result:Reply;
   try{result=await respond(input);}catch{result=failure('unavailable','谷灵暂时无法完成这次请求。');}
   // An authorized request may have committed before a dropped response. Its
   // request id lets a retry recover the durable result rather than reapply.
   if(!res.destroyed&&!res.writableEnded)send(res,result.status==='invalid'?400:result.status==='unavailable'?503:200,result);
  });
  req.on('error',()=>{if(!finished){stop();res.destroy();}});
  req.once('aborted',()=>{if(!finished){stop();res.destroy();}});
  res.once('close',()=>{if(!finished)stop();});
  return true;
 }
 return {handle,capability};
}
