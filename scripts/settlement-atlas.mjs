/** Local read-only atlas for the ordinary nine-person founding scenario. */
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {gzipSync,gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {createFrontierWorld,createLegacyFrontierWorld} from '../src/world/formal-seed.ts';
import {baseFormalRegions} from '../src/shared/formal-regions.ts';
import {insideGardenBounds} from '../src/shared/suzhou-garden.ts';
import {reachableTiles,walkable} from '../src/world/navigation.ts';
import {berryContactEdge} from '../src/world/berry-observation.ts';
import {synchronizeBasinCatalog} from './basin-catalog.mjs';
import {readOldValleyGeometry} from './settlement-atlas-save.mjs';

const {values} = parseArgs({options:{port:{type:'string',default:'3417'},save:{type:'string'},check:{type:'boolean'},pack:{type:'boolean'},previous:{type:'boolean'},'previous-courts':{type:'boolean'},'previous-joined':{type:'boolean'},png:{type:'string'}}});
const port = Number(values.port);
if (!/^\d+$/.test(values.port) || !Number.isSafeInteger(port) || port > 65535) throw Error('端口须在 0–65535 之间');
const tileCodes = {grass:'g',sand:'s',water:'w',cliff:'c',path:'p',soil:'t',bridge:'b',road:'r'};
const colors = {
  g:'#c2caa6',s:'#e8dbc0',w:'#80aeac',c:'#97988e',p:'#c7ab7e',t:'#b58660',b:'#a27d5a',r:'#a58b75',
  tree:'#66815e',rock:'#777d73',bush:'#8f9e6b',spring:'#397c83',farm:'#ad7853',pasture:'#a1b385',
  grave:'#716c67',house:'#8a7770',door:'#fff0bf',parcel:'#8e6f84',temple_hall:'#6f5156',temple_court:'#966746',temple_gate:'#994e42',altar:'#f0d1a0',moon_gate:'#a4644a',
  screen_wall:'#6d716e',covered_walk:'#a16443',rockery:'#666e69',bamboo:'#4f785e',waterside_pavilion:'#695262',garden_bridge:'#795b41',
};
const names = {g:'草地',s:'沙岸',w:'水域',c:'山石',p:'土径',t:'耕土',b:'桥面',r:'道路',tree:'林木',rock:'石料',
  bush:'灌木',spring:'水源',farm:'田块',pasture:'牧场',grave:'墓位',house:'房屋',door:'房门',parcel:'建设用地',temple_hall:'正殿',temple_court:'庙院',temple_gate:'庙门',altar:'殿前供台',
  moon_gate:'月洞门',screen_wall:'粉墙',covered_walk:'游廊',rockery:'叠石',bamboo:'竹丛',waterside_pavilion:'临水亭',garden_bridge:'园桥'};
const courtyardColors={gatehouse:'#8b5a49',wing:'#79736c',studio:'#5c6662',waterside:'#59616b',slabs:'#d2ccba',brick:'#b2a091',pebbles:'#c0b4a0'};
const courtyardNames={gatehouse:'门屋',wing:'厢房',studio:'书斋',waterside:'水轩',slabs:'条石铺地',brick:'青砖铺地',pebbles:'卵石铺地',altar:'正殿入口'};
function atlasFrame(map,bounds,positions){
  const xMin=Math.min(bounds.x,...positions.map(p=>p.x)),yMin=Math.min(bounds.y,...positions.map(p=>p.y));
  const xEnd=Math.max(bounds.x+bounds.width,...positions.map(p=>p.x+1)),yEnd=Math.max(bounds.y+bounds.height,...positions.map(p=>p.y+1));
  const width=Math.min(map.width,Math.max(xEnd-xMin+4,Math.ceil((yEnd-yMin+4)*map.width/map.height)));
  const height=Math.min(map.height,Math.ceil(width*map.height/map.width));
  return {x:Math.max(0,Math.min(map.width-width,Math.floor((xMin+xEnd-width)/2))),
    y:Math.max(0,Math.min(map.height-height,Math.floor((yMin+yEnd-height)/2))),width,height};
}
function foundingAtlas(world) {
  const {map,resources,plots,graves,industry,buildings} = world;
  const access = reachableTiles(world);
  function accessibleStock(resource) {
    return [[0,0],[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dy])=>{
      const at={x:resource.at.x+dx,y:resource.at.y+dy};
      if(at.x<0||at.y<0||at.x>=map.width||at.y>=map.height||!access[at.y*map.width+at.x])return false;
      if(resource.kind==='spring')return walkable(world,resource.at,at);
      if(resource.kind==='bush')return berryContactEdge(world,at,resource);
      return true;
    });
  }
  const garden = map.suzhouGarden;
  const features = garden?.features??[];
  const temple = garden?.temple;
  const ranges=garden?.ranges??[];
  const paving=garden?.courtyardPaving??[];
  const labels = [];
  function mark(point, label) { labels.push({...point,label}); }
  const hall = buildings.find(b=>b.id==='frontier-hall');
  if (!hall) throw Error('开局共屋缺失');
  mark(map.entrance,'对外入口');
  mark(industry.frontierShore,'垂钓岸');
  if(temple){
    mark(temple.gate,temple.name+' · 山门');
    mark(temple.altar,temple.name+' · 正殿入口（殿前台阶）');
  }
  for(const b of buildings) mark(b.door,b.name+'门口');
  for(const r of ranges)mark(r.door,r.name+'门口');
  const wells = resources.filter(r=>r.kind==='spring');
  for(const well of wells) mark(well.at,(well.name??'水源')+'（'+well.at.x+'，'+well.at.y+'）');
  const siteNames=new Set();
  for(const f of features) {
    if(!Object.hasOwn(names,f.kind)) throw Error('未知园景类型 '+f.kind);
    const label=f.name??names[f.kind];
    if(siteNames.has(label)) continue;
    mark(f.at,label);
    siteNames.add(label);
  }
  const regions=baseFormalRegions(map);
  const gardens=(garden?.districts??[]).filter(d=>d.garden).map(d=>{
    const c=d.garden;
    const sites=[
      {key:'entry',label:'入口',at:c.entry},{key:'exit',label:'出口',at:c.exit},
      {key:'shore',label:'亲水岸',at:c.shore},{key:'water',label:'园中水面',at:c.water},
      {key:'rock',label:'叠石',at:c.rock},{key:'plant',label:c.plantName,at:c.plant},
      {key:'pavilion',label:c.pavilionName,at:c.pavilion},{key:'view',label:c.view?.name,at:c.view?.from},
      {key:'use',label:c.use.name,at:c.use.at},
    ].filter(site=>site.at);
    const spans=new Set(features.filter(f=>f.navigableBelow&&f.name&&insideGardenBounds(d.bounds,f.at)).map(f=>f.name));
    const framing=[...sites.map(s=>s.at),...features.filter(f=>spans.has(f.name)).map(f=>f.at),...(c.route??c.loop??[])];
    return {id:d.id,district:d.name,...c,sites,frame:atlasFrame(map,c.bounds,framing)};
  });
  const compounds=(garden?.compounds??[]).map(c=>({...c,kind:'compound',
    sites:[{key:'entry',label:'巷门',at:c.entry},{key:'door',label:'正房门',at:c.door}],
    frame:atlasFrame(map,c.bounds,c.route),
  }));
  const zoomWidths=[map.width,Math.min(160,Math.ceil(map.width/2)),Math.min(64,Math.ceil(map.width/4))];
  const views=zoomWidths.map(width=>({width,height:Math.max(1,Math.round(width*map.height/map.width))}));
  return {
    name:map.name, width:map.width,height:map.height,seed:world.seed,residents:world.residents.length,
    regions,features,temple,gardens,views,names:ranges.length?{...names,...courtyardNames}:names,
    colors:ranges.length?{...colors,...courtyardColors}:colors,home:hall.door,entrance:map.entrance,settlement:map.settlement,
    ...(ranges.length?{ranges,paving,compounds}:{}),
    tiles:map.tiles.map(t=>tileCodes[t]).join(''),
    reachable:Buffer.from(Uint8Array.from({length:Math.ceil(access.length/8)},(_,i)=>{
      let bits=0;
      for(let j=0;j<8;j++) if(access[8*i+j]) bits|=1<<j;
      return bits;
    })).toString('base64'),
    buildings:buildings.map(({id,name,kind,at,width,height,door})=>({id,name,kind,...at,width,height,door})),
    resources:resources.map(r=>({...r.at,kind:r.kind,amount:r.amount,accessible:accessibleStock(r)})),
    lots:world.definitions['land/start@1'].data.parcels.map(({x,y,width,height})=>({x,y,width,height})),
    pasture:industry.pastures.flatMap(yard=>yard.tiles),plots:plots.map(p=>p.at),graves:graves.map(g=>g.at),labels,
    plan:null,
  };
}
const resource=new URL('../godot-client/frontier_atlas_data.tres',import.meta.url);
const previousResource=new URL('../godot-client/frontier_atlas_previous.tres',import.meta.url);
const previousCourtsResource=new URL('../godot-client/frontier_atlas_courts_previous.tres',import.meta.url);
const previousJoinedResource=new URL('../godot-client/frontier_atlas_joined_previous.tres',import.meta.url);
const basinResource=new URL('../godot-client/frontier_atlas_basin.tres',import.meta.url);
function packedAtlas(url) {
  const packed=readFileSync(url,'utf8').match(/^metadata\/atlas = "([A-Za-z0-9+/=]+)"$/m)?.[1];
  if(!packed)throw Error('图志资源没有地图内容');
  return gunzipSync(Buffer.from(packed,'base64')).toString();
}
function writePacked(url,data){
  const packed=gzipSync(JSON.stringify(data),{level:9}).toString('base64');
  writeFileSync(url,'[gd_resource type="Resource" format=3]\n\n[resource]\nmetadata/atlas = "'+packed+'"\n');
}
const previousCourts=values['previous-courts'];
const previousJoined=values['previous-joined'];
if([values.previous,previousCourts,previousJoined].filter(Boolean).length>1)throw Error('只能选择一种历史底图');
const historicalResource=values.previous?previousResource:previousCourts?previousCourtsResource:previousJoined?previousJoinedResource:null;
if(historicalResource&&(values.save||values.pack))throw Error('历史底图用于查看、核验或制图');
const atlas=historicalResource?JSON.parse(packedAtlas(historicalResource)):foundingAtlas(values.save?createLegacyFrontierWorld():createFrontierWorld());
if(values.save)atlas.plan=readOldValleyGeometry(resolve(values.save));
const foundingData=JSON.stringify({...atlas,plan:null});
if(values.png&&(values.check||values.pack||values.save))throw Error('--png 单独导出当前或上一版开局');
if(values.pack) {
  if(values.save || values.check)throw Error('--pack 只用于生成正式开局数据');
  synchronizeBasinCatalog(true);
  writePacked(resource,atlas);
  writePacked(basinResource,foundingAtlas(createLegacyFrontierWorld()));
} else if(values.check) {
  synchronizeBasinCatalog(false);
  if(packedAtlas(historicalResource??(values.save?basinResource:resource))!==foundingData)throw Error('Godot 地图数据须用 npm run atlas -- --pack 更新');
  if(!values.save&&!historicalResource&&packedAtlas(basinResource)!==JSON.stringify(foundingAtlas(createLegacyFrontierWorld())))
    throw Error('Godot 旧版流域图须用 npm run atlas -- --pack 更新');
  console.log(JSON.stringify({seed:atlas.seed,width:atlas.width,height:atlas.height,settlement:atlas.settlement,
    homes:atlas.buildings.filter(b=>b.kind==='home').length,buildings:atlas.buildings.length,
    bridges:Array.from(atlas.tiles).filter(t=>t==='b').length,regions:atlas.regions.length,
    gardens:atlas.gardens?.length??0,compounds:atlas.compounds?.length??0,ranges:atlas.ranges?.length??0,paving:atlas.paving?.length??0,
    features:atlas.features.length,waterSources:atlas.resources.filter(r=>r.kind==='spring').length,plan:atlas.plan},null,2));
  if(atlas.plan?.issues.length)process.exitCode=2;
} else if(values.png) {
  const renderer=fileURLToPath(new URL('./settlement-atlas-plate.py',import.meta.url));
  const rendered=spawnSync('python3',[renderer,resolve(values.png)],{input:foundingData,encoding:'utf8'});
  if(rendered.error)throw rendered.error;
  if(rendered.status!==0)throw Error(rendered.stderr||'地图 PNG 导出失败');
  console.log(rendered.stdout.trim());
} else {
  const html=readFileSync(new URL('./settlement-atlas.html',import.meta.url));
  const json=Buffer.from(JSON.stringify(atlas));
  const server=createServer((req,res)=>{
    const path=(req.url??'').split('?')[0];
    const file=path==='/'?html:path==='/atlas.json'?json:null;
    if (!file || req.method!=='GET' && req.method!=='HEAD') { res.writeHead(404); res.end(); return; }
    res.writeHead(200,{'Content-Type':path==='/'?'text/html; charset=utf-8':'application/json; charset=utf-8',
      'Content-Length':file.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:file);
  });
  server.listen(port,'127.0.0.1',()=>console.log(atlas.name+'图志 http://127.0.0.1:'+server.address().port));
}
