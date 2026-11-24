import {spawnSync} from 'node:child_process';
import {accessSync,constants,mkdirSync,mkdtempSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const requiredVersion=/^4\.6\.3\.stable(?:\.[a-zA-Z0-9.-]+)?$/;
const executable=(path)=>{try{accessSync(path,constants.X_OK);return true;}catch{return false;}};

// An explicit override is authoritative; never silently use a different engine.
function findGodot(){
 const override=process.env.GODOT_BIN?.trim();
 if(override)return resolve(projectRoot,override);
 const tools=join(projectRoot,'output/godot-tools/4.6.3');
 return [join(tools,'Godot.app/Contents/MacOS/Godot'),join(tools,'bin/godot'),join(tools,'Godot.exe')].find(executable)??'godot';
}

// Only this exact macOS trust-store diagnostic may be advisory for an offline
// import/check/export. Nonzero exit, native crashes and every other error fail.
const macTrustWarning=/^ERROR: Condition "ret != noErr" is true\. Returning: ""\r?\n[ \t]*at: get_system_ca_certificates \(platform\/macos\/os_macos\.mm:\d+\)\r?$/gm;

export function godotLocal(){
 const binary=findGodot();
 const logsRoot=join(projectRoot,'output/godot-logs');
 mkdirSync(logsRoot,{recursive:true});
 const logs=mkdtempSync(join(logsRoot,'run-'));
 const env={PATH:process.env.PATH??'',LANG:'C.UTF-8',GODOT_SILENCE_ROOT_WARNING:'1'};
 for(const key of ['HOME','XDG_DATA_HOME','XDG_CONFIG_HOME','XDG_CACHE_HOME','SystemRoot','WINDIR'])if(process.env[key])env[key]=process.env[key];

 function invoke(step,args,{headless=true}={}){
  const log=join(logs,step+'.log');
  const result=spawnSync(binary,headless?['--headless','--log-file',log,...args]:args,{cwd:projectRoot,env,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024});
  const output=(result.stdout??'')+(result.stderr??'');
  const offlineMac=process.platform==='darwin'&&headless;
  const diagnostic=offlineMac?output.replace(macTrustWarning,''):output;
  // The raw engine message remains in --log-file. Label it explicitly in the
  // console so a successful offline build does not look like a crash.
  process.stdout.write(offlineMac?output.replace(macTrustWarning,'WARNING: macOS system certificate store unavailable during offline Godot operation (see engine log).'):output);
  if(result.error?.code==='ENOENT')throw Error('Godot executable not found; install Godot 4.6.3 stable or set GODOT_BIN to its executable.');
  if(result.error||result.status!==0||result.signal||/(?:SCRIPT ERROR:|ERROR:|Assertion failed|handle_crash:)/i.test(diagnostic)){
   const reason=result.error?.code??result.signal??(result.status!==0?`exit ${result.status}`:'engine error output');
   throw Error(`Godot ${step} failed (${reason}); details: ${logs}`);
  }
  return output;
 }
 const versions=invoke('version',['--version'],{headless:false}).split(/\r?\n/).filter(line=>requiredVersion.test(line));
 if(versions.length!==1)throw Error('Godot 4.6.3 stable required. Set GODOT_BIN to the matching editor executable.');
 console.log(`Godot 4.6.3 logs: ${logs}`);
 return {engine:versions[0],run:invoke};
}
