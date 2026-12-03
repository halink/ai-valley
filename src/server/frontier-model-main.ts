import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startSelfHostedServer} from './self-hosted-startup.js';

const running=await startSelfHostedServer({
 port:Number(process.env.VALLEY_FRONTIER_MODEL_PORT??3419),
 database:resolve(process.env.VALLEY_FRONTIER_MODEL_DB??'runtime/frontier-garden-model/world.sqlite'),
 root:fileURLToPath(new URL('../../output/godot-web/',import.meta.url)),
 dayMinutes:Number(process.env.VALLEY_DAY_MINUTES??20),env:process.env,frontierPlayer:true,
});
console.log('九人自托管模型服务已在本机回环地址启动。');
let closing=false;
const stop=()=>{if(closing)return;closing=true;running.close().catch(()=>{console.error('自托管世界关闭时出现错误，请核对存档。');process.exitCode=1;});};
process.once('SIGINT',stop);process.once('SIGTERM',stop);
