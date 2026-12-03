import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFileSync,writeFileSync} from 'node:fs';
import {MVP_BASIN_V1_CATALOG,BASIN_LEG,BASIN_STOCK,BASIN_SOURCE,basinPosition} from '../src/shared/mvp-basin.ts';
import {BASIN_FIELD_AT,fieldWorkMinutes,farmLegPosition} from '../src/shared/basin-farm.ts';
import {QUARRY_LEG,QUARRY_STOCK,QUARRY_STONE,quarryStep} from '../src/shared/basin-quarry.ts';
import {cabinSite,cabinLeg,cabinPosition} from '../src/shared/basin-home.ts';
import {createUnsettledBasin} from '../src/world/formal-geography.ts';
const path=new URL('../godot-client/basin_catalog.tres',import.meta.url);

/** Unoccupied basin terrain, with zero exterior starting households, stores, and facilities. */
export function basinCatalog(){
 const map=createUnsettledBasin(5401);
 const tiles={grass:'g',water:'w',cliff:'c',sand:'s'};
 const stocks=map.resources.filter(r=>!(r.at.x>=344&&r.at.x<=391&&r.at.y>=208&&r.at.y<=243));
 const cabinCells=Array.from({length:cabinLeg},(_,i)=>cabinPosition(i+1,4));
 for(let y=cabinSite.y;y<cabinSite.y+cabinSite.height;y++)for(let x=cabinSite.x-2;x<cabinSite.x+cabinSite.width;x++)cabinCells.push({x,y});
 for(const p of cabinCells)if(map.tiles[p.y*map.width+p.x]!=='grass'||stocks.some(r=>r.at.x===p.x&&r.at.y===p.y)||p.x===BASIN_FIELD_AT.x&&p.y===BASIN_FIELD_AT.y)throw Error('西坡宅界与南口进路不再适用');
 const tree=stocks.find(r=>r.id===BASIN_SOURCE);
 if(tree?.kind!=='tree'||tree.amount!==BASIN_STOCK)throw Error('林缘巡行来源已变化');
 for(let elapsed=1;elapsed<=BASIN_LEG;elapsed++){
  const at=basinPosition({operation:'survey',elapsed});
  if(['cliff','water'].includes(map.tiles[at.y*map.width+at.x])||stocks.some(r=>['tree','rock'].includes(r.kind)&&r.at.x===at.x&&r.at.y===at.y))
   throw Error('林缘去程地形已经改变');
  if(elapsed===BASIN_LEG&&Math.abs(tree.at.x-at.x)+Math.abs(tree.at.y-at.y)!==1)throw Error('林缘来源缺少邻接工位');
 }
 // The single licensed bed is grass off the public southward corridor. Both approach steps must remain open in this catalog.
 for(let elapsed=1;elapsed<=2;elapsed++){
  const at=farmLegPosition(elapsed,fieldWorkMinutes.inspect);
  if(map.tiles[at.y*map.width+at.x]!=='grass'||stocks.some(r=>r.at.x===at.x&&r.at.y===at.y)||
    elapsed===2&&(at.x!==BASIN_FIELD_AT.x||at.y!==BASIN_FIELD_AT.y))throw Error('南口东畦或实地通路已变化');
 }
 const rock=stocks.find(r=>r.id===QUARRY_STOCK),end=quarryStep(QUARRY_LEG);
 if(rock?.kind!=='rock'||rock.amount!==QUARRY_STONE||Math.abs(rock.at.x-end.x)+Math.abs(rock.at.y-end.y)!==1)throw Error('东北矿口原岩层与工位已经变化');
 const solid=new Set(stocks.filter(r=>['rock','tree'].includes(r.kind)).map(r=>r.at.y*map.width+r.at.x));
 for(let i=1;i<=QUARRY_LEG;i++){
  const p=quarryStep(i),last=quarryStep(i-1),key=p.y*map.width+p.x;
  if(Math.abs(last.x-p.x)+Math.abs(last.y-p.y)!==1||['cliff','water'].includes(map.tiles[key])||solid.has(key)||
     p.x>=344&&p.x<=391&&p.y>=208&&p.y<=243||p.x>=358&&p.x<=363&&p.y>=246&&p.y<=248||p.x===BASIN_FIELD_AT.x&&p.y===BASIN_FIELD_AT.y)throw Error('东北矿口线路挡住或离开已核实目录');
 }
 const data={width:map.width,height:map.height,tiles:map.tiles.map(t=>tiles[t]).join(''),resources:stocks};
 const body=JSON.stringify(data),digest=createHash('sha256').update(body).digest('hex');
 return {body,digest};
}
export function synchronizeBasinCatalog(pack){
 const {body,digest}=basinCatalog();
 if(digest!==MVP_BASIN_V1_CATALOG) throw Error('旧版地形已绑定存档；新增新的流域目录版本后再打包');
 if(pack)writeFileSync(path,'[gd_resource type="Resource" format=3]\n\n[resource]\nmetadata/digest = "'+digest+'"\nmetadata/atlas = "'+gzipSync(body,{level:9}).toString('base64')+'"\n');
 else {
  const text=readFileSync(path,'utf8'),blob=text.match(/^metadata\/atlas = "([A-Za-z0-9+/=]+)"$/m)?.[1];
  if(!blob||!text.includes('metadata/digest = "'+digest+'"')||gunzipSync(Buffer.from(blob,'base64')).toString()!==body) throw Error('流域外层数据须用 npm run atlas -- --pack 更新');
 }
 return digest;
}
