import {mkdirSync,writeFileSync,existsSync,unlinkSync,mkdtempSync,renameSync,rmSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {createGodotWebManifest,godotWebSourceDigest,WEB_TYPES} from '../src/server/godot-web-provenance.ts';
import {godotLocal,projectRoot} from './godot-local.mjs';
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
 const manifest=createGodotWebManifest(stage,source,engine),names=JSON.parse(manifest).artifacts;
 for(const file of Object.keys(WEB_TYPES)){
  if(Object.hasOwn(names,file))renameSync(join(stage,file),join(out,file));
  else rmSync(join(out,file),{force:true});
 }
 writeFileSync(join(stage,'.ready'),manifest,{flag:'wx'});
 renameSync(join(stage,'.ready'),ready);
 console.log('Web build artifacts verified. Browser/GPU acceptance remains separate.');
}catch(error){console.error(error.message);process.exitCode=1;}
finally{rmSync(stage,{recursive:true,force:true});}
