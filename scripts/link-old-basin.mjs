/** Attach the old valley to a new, independently runnable SQLite copy. */
import {parseArgs} from 'node:util';
import {basename,dirname,join,resolve} from 'node:path';
import {constants,closeSync,copyFileSync,fsyncSync,linkSync,lstatSync,mkdtempSync,openSync,readdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {WorldStore} from '../src/server/store.ts';
import {preflightWorldSave} from '../src/server/save-preflight.ts';
import {emitLedgerEvent} from '../src/world/events.ts';
import {validateMvpBasin} from '../src/shared/mvp-basin.ts';
import {synchronizeBasinCatalog} from './basin-catalog.mjs';
import {readOldValleyGeometry} from './settlement-atlas-save.mjs';

const {values}=parseArgs({options:{source:{type:'string'},out:{type:'string'}}});
if(!values.source||!values.out)throw Error('用法：npm run atlas:link -- --source 独立备份.sqlite --out 新文件.sqlite');
const source=resolve(values.source),out=resolve(values.out);
const sidecars=['-wal','-shm','-journal','.runtime-lock','.self-hosted-session'];
function standalone(file){
 for(const suffix of sidecars){
  try{lstatSync(file+suffix);}catch(e){if(e.code==='ENOENT')continue;throw e;}
  throw Error('只可使用独立且已完成检查点的备份，或没有运行锁与日志的新输出路径');
 }
}
function checkOutput(){
 if(source===out||sidecars.some(s=>out.endsWith(s)))throw Error('输出须为独立的新数据库文件');
 try{lstatSync(out);}catch(e){if(e.code==='ENOENT'){standalone(out);return;}throw e;}
 throw Error('输出已存在，保留原文件');
}
function fingerprint(file){
 const stat=lstatSync(file,{bigint:true});
 if(!stat.isFile()||stat.isSymbolicLink())throw Error('来源须为普通备份文件');
 return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join('|');
}
function flush(path){const fd=openSync(path,'r');try{fsyncSync(fd);}finally{closeSync(fd);}}
function digest(bytes){return createHash('sha256').update(bytes).digest('hex');}
standalone(source);checkOutput();
const head=fingerprint(source),dir=mkdtempSync(join(dirname(out),'.valley-basin-')),staged=join(dir,'staged.sqlite');
try{
 copyFileSync(source,staged,constants.COPYFILE_EXCL);
 standalone(source);
 if(fingerprint(source)!==head)throw Error('备份已发生变化');
 const catalog=synchronizeBasinCatalog(false);
 const plan=readOldValleyGeometry(staged);
 if(plan.issues.length)throw Error('接续冲突：'+plan.issues.join('、'));
 const snapshot=preflightWorldSave(staged,{requireWorld:true});
 if(!snapshot||snapshot.mvpBasin||snapshot.simulationOnly||snapshot.mvpSeasonalModelVersion||
   snapshot.metrics?.inFlight?.length||snapshot.metrics?.valleySpiritInFlight)
  throw Error('世界已接续、属于专用存档或仍有模型请求在途');
 const store=new WorldStore(staged,{allowMvpClimate:true});
 let before,expected;
 try{
  const w=store.load();
  before=w.revision;
  const edge={x:21,y:35},origin={x:344,y:208};
  w.map.tiles[edge.y*w.map.width+edge.x]='path';
  w.mvpBasin={version:1,seed:5401,catalog,origin,portal:edge,sourceRevision:before,openedAt:w.minute};
  emitLedgerEvent(w,{kind:'system',place:edge,actors:[],text:'南口的边界土径已接入溪岚谷。旧谷门牌、房间与往事沿用本地坐标。'});
  validateMvpBasin(w);
  expected=digest(JSON.stringify(w));
  store.commit(w,before);
  if(digest(JSON.stringify(store.load()))!==expected)throw Error('接续后的完整世界复读不一致');
 }finally{store.close();}
 const committed=preflightWorldSave(staged,{requireWorld:true});
 if(!committed||committed.revision!==before+1||committed.mvpBasin?.catalog!==catalog)throw Error('新存档复验失败');
 if(readdirSync(dir).some(f=>f!==basename(staged)))throw Error('目标库仍有未收拢的旁文件');
 standalone(source);checkOutput();if(fingerprint(source)!==head)throw Error('备份在接续期间已变化');
 flush(staged);
 // Hard-link publication is atomic and cannot replace an existing file, including a concurrent winner.
 linkSync(staged,out);flush(dirname(out));
 console.log(JSON.stringify({output:out,worldId:committed.id,revision:committed.revision,minute:committed.minute,portal:plan.edge,catalog},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
