import {createUnsettledBasin} from '../src/world/formal-geography.ts';
import {gunzipSync} from 'node:zlib';
import {preflightWorldSave} from '../src/server/save-preflight.ts';
import {assertMvpWorld} from '../src/server/godot-mvp-persistent.ts';
import {findPath, same, walkable} from '../src/world/navigation.ts';

const origin={x:344,y:208},width=48,height=36;
const project=({x,y})=>({x:x+origin.x,y:y+origin.y});
const inFootprint=({x,y})=>x>=origin.x&&x<origin.x+width&&y>=origin.y&&y<origin.y+height;
const tile=(world,p)=>world.map.tiles[p.y*world.map.width+p.x];
const unpack=body=>JSON.parse(gunzipSync(body,{maxOutputLength:16*1024*1024}).toString());
const occupies=(box,p)=>p.x>=box.at.x&&p.x<box.at.x+box.width&&p.y>=box.at.y&&p.y<box.at.y+box.height;

/** Use only the existing preflight's private read snapshot. Never open the source SQLite file with a database client. */
export function readOldValleyGeometry(path) {
  const entry={x:21,y:33},inside={x:21,y:34},edge={x:21,y:35};
  const approach=[entry,inside,edge],exit=project(edge),outside={x:exit.x,y:exit.y+1};
  let world,editedApproach=false;
  const found=preflightWorldSave(path,{requireWorld:true,allowSeasonalModel:true,inspectOptionalAlmanac(db,record){
    if(db.prepare('SELECT id FROM worlds LIMIT 2').all().length!==1) throw Error('single_world_required');
    world={...record};
    if(world.ledgerVersion===1) {
      // Population validation needs the original recorded creation of each extra S3 building.
      const extras=world.buildings.filter(b=>b.id.startsWith('valley-spirit-building:')).map(b=>b.id);
      if(extras.length) {
        const rows=db.prepare(`SELECT body FROM events WHERE world_id=? AND
          json_extract(body,'$.valleySpiritEffect.effect.type')='building.create' AND
          json_extract(body,'$.valleySpiritEffect.detail.createdBuildingId') IN (SELECT value FROM json_each(?))
          GROUP BY json_extract(body,'$.valleySpiritEffect.detail.createdBuildingId')`).all(world.id,JSON.stringify(extras));
        world.events=[...world.events,...rows.map(row=>JSON.parse(row.body))];
      }
      editedApproach=!!db.prepare(`SELECT 1 FROM events WHERE world_id=? AND
        json_extract(body,'$.valleySpiritEffect.effect.type')='land.set' AND
        json_extract(body,'$.valleySpiritEffect.effect.at.x')=? AND
        json_extract(body,'$.valleySpiritEffect.effect.at.y') BETWEEN ? AND ? LIMIT 1`).get(world.id,edge.x,entry.y,edge.y);
    }
    if(world.terrainKey) {
      world.map=unpack(db.prepare('SELECT body FROM terrain WHERE hash=?').get(world.terrainKey).body);
      world.resources=unpack(db.prepare('SELECT body FROM resource_bases WHERE world_id=?').get(world.id).body).slice(0,world.resourceCount);
      for(const [i,value] of world.resourceChanges) world.resources[i]=value;
    }
  }});
  if(!found || !world) throw Error('未找到可读的独立存档备份');
  if(world.map?.width!==width || world.map?.height!==height || world.simulationOnly) throw Error('接续测绘仅支持普通 48×36 小山谷备份');
  assertMvpWorld(world);
  const issues=[];
  if(editedApproach || world.events.some(e=>{
    const action=e.valleySpiritEffect?.effect;
    return action?.type==='land.set'&&approach.some(p=>same(p,action.at));
  })) issues.push('南口已有谷灵改地历史');
  const spirit=world.valleySpiritBody;
  if(spirit && approach.some(p=>same(p,spirit.shrineAt) || same(p,{x:Math.round(spirit.at.x),y:Math.round(spirit.at.y)})))
    issues.push('石龛或谷灵实际位置占用南口');
  if(world.residents.some(r=>r.activity && [r.activity.target,...r.activity.path].some(v=>approach.some(p=>same(p,v))) ||
    r.plan?.actions.some(a=>a.type==='move'&&approach.some(p=>same(p,a.to)))))
    issues.push('已有行动或步行计划经过南口');
  if(!same(world.map.entrance,entry) || tile(world,entry)!=='path' || tile(world,inside)!=='grass' || tile(world,edge)!=='cliff')
    issues.push('南口的入口或原始地形已改变');
  const occupied=p=>world.buildings.some(b=>occupies(b,p)||same(b.door,p)) ||
    [...world.residents,...world.resources,...world.plots,...world.graves].some(obj=>same(obj.at,p)) ||
    (world.construction?.projects??[]).some(b=>b.reserved&&occupies(b,p)) ||
    (world.infrastructure?.assets??[]).some(a=>a.retiredAt===null&&a.tiles.some(t=>same(t.at,p)));
  if(approach.some(occupied)) issues.push('南口通道上有居民、设施、地块或资源');
  if(!walkable(world,entry)||!walkable(world,inside,entry)) issues.push('存档内的南口进路受阻');
  if(world.buildings.some(b=>!walkable(world,b.door)||findPath(world,b.door,entry)===null)) issues.push('存在无法步行到旧入口的房门');
  const bare=createUnsettledBasin(5401),exterior=bare.resources.filter(r=>inFootprint(r.at));
  if(world.mvpBasin) issues.push('原世界已经接续');
  if(['landRights','industry','construction','frontierHazards','infrastructure','regions','regionSurveys'].some(k=>world[k]))
    issues.push('此存档含有未适配接续踏查的地区、产权或设施规则');
  // Check the projected old valley and real, uninhabited outside together, including the one proposed portal.
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) bare.tiles[(origin.y+y)*bare.width+origin.x+x]=world.map.tiles[y*width+x];
  bare.tiles[exit.y*bare.width+exit.x]='path';
  const target={map:{width:bare.width,height:bare.height,tiles:bare.tiles,entrance:{x:3,y:404}},
    buildings:world.buildings.map(b=>({...b,at:project(b.at),door:project(b.door)})),
    resources:[...bare.resources.filter(r=>!inFootprint(r.at)),...world.resources.map(r=>({...r,at:project(r.at)}))]};

  if(!walkable(target,outside)||findPath(target,outside,target.map.entrance)===null) issues.push('外部落脚点到流域入口缺少通路');
  return {
    revision:world.revision,minute:world.minute,origin,width,height,oldEntrance:world.map.entrance,
    projectedEntrance:project(world.map.entrance),edge:exit,outside,
    residents:world.residents.length,buildings:world.buildings.length,
    oldBridgeCells:world.map.tiles.filter(t=>t==='bridge').length,coveredStocks:exterior.length,issues,
  };
}
