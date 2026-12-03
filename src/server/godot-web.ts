/** Serve only the explicit Godot export artifacts, never the repository or .env. */
import {createReadStream,openSync,closeSync,fstatSync,constants,lstatSync,realpathSync} from 'node:fs';
import {pipeline} from 'node:stream';
import {join,dirname} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {fileURLToPath} from 'node:url';
import {WEB_COMPRESSION_FORMATS,WEB_TYPES as types,pinGodotWebManifest,type WebCompressionEncoding,type WebCompressionExt} from './godot-web-provenance.js';
const repoProject=fileURLToPath(new URL('../../godot-client',import.meta.url));
export type GodotWebExport=ReturnType<typeof pinGodotWebManifest>;
const verified=new WeakSet<GodotWebExport>();
export function ownsGodotWebExport(pin:GodotWebExport){return verified.has(pin);}

function parseAcceptEncoding(header:string|string[]|undefined):Map<string,number> {
 const map=new Map<string,number>();
 const raw=Array.isArray(header)?header.join(','):header;
 if(!raw)return map;
 for(const part of raw.split(',')){
  const [encodingRaw,...params]=part.trim().toLowerCase().split(';');
  const encoding=encodingRaw?.trim();
  if(!encoding)continue;
  let q=1;
  for(const param of params){
   const [k,v]=param.trim().split('=');
   if(k?.trim()==='q'&&v!==undefined){
    const parsed=Number(v.trim());
    q=Number.isFinite(parsed)&&parsed>=0&&parsed<=1?parsed:0;
   }
  }
  // If repeated, highest weight wins (or 0 if explicitly rejected only once).
  const prev=map.get(encoding);
  map.set(encoding,prev===undefined?q:Math.max(prev,q));
 }
 return map;
}

/**
 * Negotiate best precompressed companion per RFC 9110.
 * Higher client q-value wins; ties follow server preference zstd > br > gzip > identity.
 */
function selectEncoding(
 header:string|string[]|undefined,
 file:string,
 pinned:GodotWebExport,
):{encoding:WebCompressionEncoding;ext:WebCompressionExt}|null {
 const weights=parseAcceptEncoding(header);
 if(!weights.size)return null;
 const wildcardQ=weights.get('*')??0;
 const identityQ=weights.has('identity')?weights.get('identity')!:wildcardQ;
 let best:{encoding:WebCompressionEncoding;ext:WebCompressionExt;q:number}|null=null;
 for(const format of WEB_COMPRESSION_FORMATS){
  if(!pinned.has(file+format.ext))continue;
  const q=weights.has(format.encoding)?weights.get(format.encoding)!:wildcardQ;
  if(q<=0)continue;
  if(!best||q>best.q)best={...format,q};
 }
 if(!best)return null;
 // Respect explicit identity preference when client ranks identity strictly higher.
 if(weights.has('identity')&&identityQ>best.q)return null;
 return {encoding:best.encoding,ext:best.ext};
}

function etagMatches(header:string|string[]|undefined,etag:string|undefined):boolean {
 if(!header||!etag)return false;
 const raw=Array.isArray(header)?header.join(','):header;
 return raw.split(',').some(part=>{
  const token=part.trim();
  return token==='*'||token===etag||token==='W/'+etag;
 });
}

export function serveGodotWeb(req:IncomingMessage,res:ServerResponse,pinned:GodotWebExport):boolean {
 if(req.method!=='GET'&&req.method!=='HEAD')return false;
 const path=(req.url??'').split('?')[0];
 const file=path==='/'?'index.html':path.slice(1);
 if(!Object.hasOwn(types,file))return false;
 // Keep index.html always revalidated; allow conditional caching on large/static
 // assets using their manifest SHA-256 ETag so rebuilds are never stale.
 const cacheControl=file==='index.html'?'no-cache':'public, max-age=0, must-revalidate';
 res.setHeader('Cache-Control',cacheControl);
 res.setHeader('X-Content-Type-Options','nosniff');
 let fd:number|undefined;
 try{
  if(!ownsGodotWebExport(pinned))throw Error('godot_web_export_unverified');
  const base=pinned.base;
  const hasAnyCompressed=WEB_COMPRESSION_FORMATS.some(f=>pinned.has(file+f.ext));
  const chosen=hasAnyCompressed?selectEncoding(req.headers['accept-encoding'],file,pinned):null;
  const serveFile=chosen?file+chosen.ext:file;
  const target=join(base,serveFile),stat=lstatSync(target,{bigint:true});
  if(!stat.isFile()||stat.isSymbolicLink()||dirname(realpathSync(target))!==base)throw Error('invalid export');
  fd=openSync(target,constants.O_RDONLY|constants.O_NOFOLLOW);
  const opened=fstatSync(fd,{bigint:true});
  if(!opened.isFile()||opened.dev!==stat.dev||opened.ino!==stat.ino||!pinned.unchanged(serveFile,opened))throw Error('export changed');
  const etag=pinned.etag(serveFile);
  const headers:Record<string,string>={
   'Content-Type':types[file],
   'Cache-Control':cacheControl,
   ...(hasAnyCompressed?{'Vary':'Accept-Encoding'}:{}),
   ...(chosen?{'Content-Encoding':chosen.encoding}:{}),
   ...(etag?{'ETag':etag}:{}),
  };
  if(etagMatches(req.headers['if-none-match'],etag)){
   closeSync(fd);fd=undefined;
   res.writeHead(304,headers);
   res.end();
   return true;
  }
  res.writeHead(200,{...headers,'Content-Length':String(opened.size)});
  if(req.method==='HEAD'){
   closeSync(fd);fd=undefined;res.end();
  }else{
   // WASM/PCK can be large. Stream with backpressure rather than synchronously
   // loading the entire asset on the world simulation's event loop.
   const stream=createReadStream(target,{fd,autoClose:true});fd=undefined;
   pipeline(stream,res,error=>{if(error)res.destroy();});
  }
 }catch{
  if(fd!==undefined)closeSync(fd);
  if(res.headersSent){res.destroy();return true;}
  res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
  res.end(req.method==='HEAD'?undefined:'Godot Web export missing. Run npm run build:godot:web first.');
 }
 return true;
}

/** Fail before opening a save or starting model dispatch when a browser build is absent. */
export function assertGodotWebExport(root:string):GodotWebExport {
 let project:string|undefined;
 try{
  if(!lstatSync(repoProject).isDirectory())throw Error('godot_web_source_scope');
  project=repoProject;
 }catch(error){
  // Published release tarballs intentionally carry build/package/output, not Godot sources.
  if((error as NodeJS.ErrnoException).code!=='ENOENT'||import.meta.url.endsWith('.ts'))throw error;
 }
 const pin=pinGodotWebManifest(root,project);verified.add(pin);return pin;
}
