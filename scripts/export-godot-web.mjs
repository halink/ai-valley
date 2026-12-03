import {mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync,mkdtempSync,renameSync,rmSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import * as zlib from 'node:zlib';
import {createGodotWebManifest,godotWebSourceDigest,WEB_COMPRESSED_CANDIDATES,WEB_COMPRESSION_FORMATS,WEB_TYPES} from '../src/server/godot-web-provenance.ts';
import {godotLocal,projectRoot} from './godot-local.mjs';

const gzipAsync=promisify(zlib.gzip);
const brotliAsync=promisify(zlib.brotliCompress);
const zstdNativeAsync=typeof zlib.zstdCompress==='function'?promisify(zlib.zstdCompress):null;
const execFileAsync=promisify(execFile);

async function compressBuffer(encoding,rawPath,raw,isText){
 if(encoding==='gzip')return gzipAsync(raw,{level:9});
 if(encoding==='br'){
  return brotliAsync(raw,{
   params:{
    [zlib.constants.BROTLI_PARAM_QUALITY]:11,
    [zlib.constants.BROTLI_PARAM_MODE]:isText?zlib.constants.BROTLI_MODE_TEXT:zlib.constants.BROTLI_MODE_GENERIC,
    [zlib.constants.BROTLI_PARAM_SIZE_HINT]:raw.length,
   },
  });
 }
 if(encoding==='zstd'){
  if(zstdNativeAsync){
   return zstdNativeAsync(raw,{params:{[zlib.constants.ZSTD_c_compressionLevel]:19}});
  }
  try{
   const {stdout}=await execFileAsync('zstd',['-19','-q','--stdout',rawPath],{encoding:'buffer',maxBuffer:512*1024*1024});
   return Buffer.isBuffer(stdout)?stdout:Buffer.from(stdout);
  }catch{
   return null;
  }
 }
 return null;
}

const cwd=projectRoot,out=join(cwd,'output/godot-web'),ready=join(out,'.ready');
mkdirSync(out,{recursive:true});
if(existsSync(ready))unlinkSync(ready); // Never present stale exports after a failed rebuild.
const stage=mkdtempSync(join(out,'.valley-web-stage-'));
try{
 const {engine,run}=godotLocal();
 // Incremental import reuses valid cache; the project serializes any required
 // imports. Do not delete .godot or bypass a failed import.
 run('import',['--editor','--path','godot-client','--import']);
 const project=realpathSync(join(cwd,'godot-client')),source=godotWebSourceDigest(project);
 run('export',['--path','godot-client','--export-release','Web',join(stage,'index.html')]);
 if(godotWebSourceDigest(project)!==source)throw Error('Godot project changed during export');
 // Precompress eligible Web artifacts in parallel (zstd -19, brotli -11, gzip -9)
 // before sealing .ready so both Caddy and the local Node server serve verified files.
 const tasks=[];
 for(const file of WEB_COMPRESSED_CANDIDATES){
  const rawPath=join(stage,file);
  if(!existsSync(rawPath))continue;
  const raw=readFileSync(rawPath);
  if(!raw.length)continue;
  const isText=file.endsWith('.html')||file.endsWith('.js');
  const maxRatio=file==='index.pck'?0.98:1;
  for(const format of WEB_COMPRESSION_FORMATS){
   tasks.push((async()=>{
    const outBuf=await compressBuffer(format.encoding,rawPath,raw,isText);
    if(!outBuf||!outBuf.length)return null;
    const keep=file==='index.pck'?outBuf.length<=raw.length*maxRatio:outBuf.length<raw.length;
    if(!keep)return null;
    writeFileSync(join(stage,file+format.ext),outBuf,{flag:'wx'});
    return `${file}${format.ext}: ${(outBuf.length/1048576).toFixed(2)}MiB`;
   })());
  }
 }
 const compressedSummary=(await Promise.all(tasks)).filter(Boolean);
 const manifest=createGodotWebManifest(stage,source,engine),names=JSON.parse(manifest).artifacts;
 for(const file of Object.keys(WEB_TYPES)){
  if(Object.hasOwn(names,file))renameSync(join(stage,file),join(out,file));
  else rmSync(join(out,file),{force:true});
  for(const {ext} of WEB_COMPRESSION_FORMATS){
   const compFile=file+ext;
   if(Object.hasOwn(names,compFile))renameSync(join(stage,compFile),join(out,compFile));
   else rmSync(join(out,compFile),{force:true});
  }
 }
 writeFileSync(join(stage,'.ready'),manifest,{flag:'wx'});
 renameSync(join(stage,'.ready'),ready);
 if(compressedSummary.length)console.log('Precompressed companions: '+compressedSummary.join(', '));
 console.log('Web build artifacts verified. Browser/GPU acceptance remains separate.');
}catch(error){console.error(error.message);process.exitCode=1;}
finally{rmSync(stage,{recursive:true,force:true});}
