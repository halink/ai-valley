import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {goods,itemKeys,itemLabels} from '../shared/items.js';
import {CULTIVARS,cultivarKeys} from '../shared/mvp-agriculture.js';
import {MVP_HALL} from '../shared/mvp-hamlet.js';
import {mvpCookYield,mvpDishName,validMvpDishName} from '../world/mvp-pantry.js';
import {mvpSeedQuantity} from '../world/mvp-seeds.js';
import type {Action,Building,Inventory,Item,Plot,Resident,Resource,Tile,ValleySpiritBody,ValleySpiritGuardianScope,Vec,World,WorldEvent} from '../shared/types.js';
import {calendar} from '../world/time.js';
import {spiritGuardState,supportsFrontierSpirit} from '../shared/frontier-spirit.js';
import {normalizeValleySpiritEffect,readValleySpiritEffect,supportsValleySpiritEffects,type ValleySpiritEffect,type ValleySpiritEffectResult} from '../world/valley-spirit-intervention.js';
import {GUARDIAN_SCOPE_KEYS,guardianScopeSummary} from '../world/valley-spirit-s3.js';
import {SPIRIT_MODE_LABELS,SPIRIT_STATE_LABELS,projectValleySpiritBody,residentOutdoorPosition,valleySpiritHomeLocate,valleySpiritHomeName} from '../world/valley-spirit-body.js';
import {soilObservation} from '../world/mvp-soil.js';
import {frontierSeasonObservation,frontierThirst,fieldCultivar} from '../world/frontier-seasons.js';
import {worldClimateAtUs} from '../world/valley-spirit-weather.js';
import {agricultureObservation} from '../world/mvp-agriculture.js';
import {spiritWeatherWindows} from '../world/valley-spirit-weather.js';
import {projectValleySpiritCounsel} from '../world/valley-spirit-counsel.js';
import type {ModelMessage,ModelReply} from './model-completion.js';
import {parseValleySpiritModelReply,valleySpiritModelMessages,type ValleySpiritModelContext} from './valley-spirit-model.js';

export interface ValleySpiritLocate {
 at:Vec;targetId?:string;kind?:'spirit'|'resident'|'building'|'resource'|'plot'|'tile';label:string;
}
export interface ValleySpiritReply {
 status:'answered'|'unknown'|'invalid'|'unavailable';
 mode:'facts'|'model'; worldId:string|null; atMinute:number|null; revision:number|null;
 answer:string; sources:string[]; effect?:ValleySpiritEffectResult;
 suggestedCommand?:string; locate?:ValleySpiritLocate;
}
export interface ValleySpiritDialogueOptions {
 complete?:(messages:ModelMessage[])=>Promise<ModelReply|null>;
 applyEffect?:(commandId:string,effect:ValleySpiritEffect,requestDigest:string)=>ValleySpiritEffectResult;
 readEffect?:(commandId:string,requestDigest:string)=>ValleySpiritEffectResult|undefined;
}
type FactAnswer=Pick<ValleySpiritReply,'status'|'answer'|'sources'|'locate'|'suggestedCommand'>;
type Focus={kind:'resident';value:Resident}|{kind:'building';value:Building}|{kind:'resource';value:Resource}|{kind:'plot';value:Plot}|{kind:'spirit';value:ValleySpiritBody;shrine?:true};
type Head=Pick<World,'id'|'minute'|'revision'>;

const seasons={spring:'春',summer:'夏',autumn:'秋',winter:'冬'};
const weatherNames={sun:'晴',rain:'雨',cloud:'阴',snow:'雪',mixed:'雨雪混合'};
const actions:Partial<Record<Action['type'],string>>={move:'移动',wait:'等待',gather:'采集',plant:'播种',water:'浇水',harvest:'收获',mvpDrink:'饮水',eat:'进食',sleep:'睡觉',cook:'做饭',talk:'交谈',mvpCollectSeed:'领取种子',mvpSaveSeed:'留种',mvpShelter:'前往共屋避雨',mvpInspect:'查看工位',mvpAgedFruitPickup:'拾取落果',mvpAgedFruitEat:'食用落果',mvpPreservation:'罐藏劳动',mvpAgriculture:'田间劳动',mvpWoodcraft:'修缮灶堂木器',build:'建造',care:'照护',learn:'学习',offer:'提出交换',accept:'接受交换',lodge:'住宿',settle:'安家'};
const agricultureNames:Record<string,string>={collectSeed:'领取种子',plant:'播种',harvest:'收获',clear:'清理作物',saveSeed:'留种',cook:'烹饪'};
const kindNames:Record<WorldEvent['kind'],string>={action:'行动',production:'生产',education:'学习',duty:'值勤',arrival:'抵达',conversation:'交谈',relationship:'关系变化',birth:'出生',death:'死亡',burial:'安葬',departure:'离开',construction:'建造',trade:'交易',system:'系统事件',care:'照护',hazard:'灾害'};
const buildingNames:Record<Building['kind'],string>={home:'住宅',lodge:'共屋',workshop:'工坊',clinic:'照护所',school:'校舍',barn:'畜舍',greenhouse:'温室',store:'店铺'};
const num=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?String(Math.round(n*10)/10):'未知';
const label=(s:string)=>s.slice(0,80);
const pos=(p:Vec)=>`(${num(p.x)}, ${num(p.y)})`;
const date=(minute:number)=>{const c=calendar(minute);return `第${c.year}年${seasons[c.season]}季第${c.day}日 ${String(c.hour).padStart(2,'0')}:${String(c.minute).padStart(2,'0')}`;};
const answered=(answer:string,...sources:string[]):FactAnswer=>({status:'answered',answer,sources});
const unknown=(answer:string,...sources:string[]):FactAnswer=>({status:'unknown',answer,sources});
const snapshot=(w:World,field:string)=>`当前快照 · ${field} · 游戏第${w.minute}分钟，版本${w.revision}`;
const personName=(w:World,id:string)=>label(w.residents.find(r=>r.id===id)?.name??'未辨认居民');
const buildingName=(w:World,id:string)=>label(w.buildings.find(b=>b.id===id)?.name??'未辨认建筑');
const resourceItem=(r:Resource):Item=>r.kind==='tree'?'wood':r.kind==='rock'?'stone':r.kind==='spring'?'water':r.foodItem==='fruit'?'fruit':'berry';
const spiritSite=(r:Resource)=>r.id.startsWith('valley-spirit-resource:');
const spiritFoodSite=(r:Resource)=>r.kind==='bush'&&r.regrowthDays===0&&spiritSite(r);
const resourceName=(r:Resource)=>spiritSite(r)?`谷灵${itemLabels[resourceItem(r)]}取用点`:r.kind==='spring'?'水源':r.kind==='tree'?'树木':r.kind==='rock'?'石料点':r.foodItem==='fruit'?'野果丛':'浆果丛';
const commonHall=/共屋|公屋|公共屋|灶堂/;
const publicHall=(b:Building)=>b.ownerId==='commons'&&b.kind==='lodge';
const guardianTopic=/自主守护|自动守护|主动守护|守护范围/;
const bodyLabels={health:'健康',hunger:'饥饿',energy:'体力',thirst:'口渴'};
const relationshipLabels={affection:'好感',trust:'信任',conflict:'矛盾'};
const bodyFields:Record<string,keyof typeof bodyLabels>={健康:'health',健康值:'health',饥饿:'hunger',饥饿度:'hunger',饥饿值:'hunger',体力:'energy',体力值:'energy',口渴:'thirst',口渴度:'thirst',口渴值:'thirst'};
const relationFields:Record<string,keyof typeof relationshipLabels>={好感:'affection',好感值:'affection',信任:'trust',信任值:'trust',矛盾:'conflict',矛盾值:'conflict'};
const terrainNames:Record<Tile,string>={grass:'草地',path:'小路',water:'水面',sand:'沙地',cliff:'悬崖',soil:'土壤',bridge:'桥',road:'道路'};
const terrainAliases:Record<string,Tile>={草地:'grass',草坪:'grass',小路:'path',步道:'path',水面:'water',水域:'water',沙地:'sand',沙滩:'sand',悬崖:'cliff',土壤:'soil',泥地:'soil',桥:'bridge',桥面:'bridge',道路:'road',石路:'road'};
const buildingCreateAliases={住宅:'home',房屋:'home',小屋:'home',共屋:'lodge',公屋:'lodge',公共屋:'lodge'} as const;
const guardianScope='自主守护按真实需要检查机会，两次检查间隔至少60游戏分钟，每次最多一次保守救助，同一目标同类救助间隔至少360分钟。支持自选范围（健康、口渴、饥饿、设施、生态）；不额外调用模型、不新增建筑或采集点、不替居民决定行为。关闭后不再产生新的自主效果，历史仍保留。';
const capabilityHelp='可查询世界或谷灵状态（“谷灵你在哪”“石龛在哪”），也可明确要求：来林禾身边；去山居灶堂；去(20,15)；跟随林禾；回山灵石龛；自由巡游；让山谷下雨；给林禾的田浇水；给公屋增加10份浆果；从林禾移除10份浆果；将林禾健康设为80；把林禾对乔笙的好感设为70；修复共屋；在(20,10)生成10份浆果；在(20,10)新建住宅，命名为清风屋；把(20,10)地块改为草地；暂停世界时间；推进世界时间10分钟；把游戏一天设为20现实分钟；告诉林禾：今天注意休息；开启/关闭自主守护或“调整守护范围：健康、口渴、饥饿、设施、生态”。所有干预均须通过实际世界核验，不代替居民自主决定。';

function reply(fact:FactAnswer,w?:Head,mode:ValleySpiritReply['mode']='facts',effect?:ValleySpiritEffectResult):ValleySpiritReply {
 return {status:fact.status,mode,worldId:w?.id??null,atMinute:w?.minute??null,revision:w?.revision??null,
  answer:fact.answer.slice(0,2400),sources:[...new Set(fact.sources)].slice(0,8).map(s=>s.slice(0,220)),
  ...(effect?{effect}:{}),
  ...(fact.suggestedCommand?{suggestedCommand:fact.suggestedCommand.slice(0,240)}:{}),
  ...(fact.locate?{locate:{...fact.locate,at:{x:fact.locate.at.x,y:fact.locate.at.y},label:fact.locate.label.slice(0,80)}}:{})};
}
const head=(w:World):Head=>({id:w.id,minute:w.minute,revision:w.revision});
function findFocus(w:World,id:string):Focus|undefined {
 if((id==='valley-spirit'||id==='valley-spirit-shrine')&&(supportsValleySpiritEffects(w)||supportsFrontierSpirit(w)))
  return {kind:'spirit',value:projectValleySpiritBody(w),...(id==='valley-spirit-shrine'?{shrine:true as const}:{})};
 const resident=w.residents.find(r=>r.id===id);if(resident)return {kind:'resident',value:resident};
 const building=w.buildings.find(b=>b.id===id);if(building)return {kind:'building',value:building};
 const resource=w.resources.find(r=>r.id===id);if(resource)return {kind:'resource',value:resource};
 const plot=w.plots.find(p=>p.id===id);if(plot)return {kind:'plot',value:plot};
}
function weatherAnswer(w:World):FactAnswer {
 const time=`现在是${date(w.minute)}。`;
 const climate=w.mvpClimate,point=climate?.current??(w.frontierSeasons?worldClimateAtUs(w,w.frontierSeasons.lastUs):undefined);
 if(climate||w.frontierSeasons){
  if(climate&&climate.lastMinute!==w.minute||!point||!Object.hasOwn(weatherNames,point.condition)||!Number.isFinite(point.temperatureDeciC)||!Number.isFinite(point.relativeHumidityPermille))return unknown(time+'当前气候观测尚不可用，无法确认此刻天气。',snapshot(w,'时钟'));
  return answered(`${time}${weatherNames[point.condition]}，气温${num(point.temperatureDeciC/10)}℃，相对湿度${num(point.relativeHumidityPermille/10)}%。这是当前观测，并非全天记录或预报。`,snapshot(w,'气候观测'));
 }
 if(w.weather==='sun'||w.weather==='rain')return answered(`${time}当前旧气候状态为${weatherNames[w.weather]}，没有详细气温或湿度观测。`,snapshot(w,'旧气候状态'));
 return unknown(time+'天气观测不可用。',snapshot(w,'时钟'));
}
function weatherScheduleAnswer(w:World):FactAnswer {
 const windows=spiritWeatherWindows(w).filter(v=>v.end>w.minute).slice(0,6);
 if(!windows.length)return answered('当前没有正在生效或尚待生效的谷灵天气安排。自然天气预报未知。',snapshot(w,'谷灵天气安排'));
 const lines=windows.map(v=>`${weatherNames[v.condition]}：${date(v.start)}至${date(v.end)}（${v.start<=w.minute?'正在生效':'已安排，尚未开始'}）`);
 const refs=w.events.filter(e=>(e.valleySpiritEffect??e.frontierSpiritEffect)?.effect.type==='weather.set'&&windows.some(v=>v.commandId===(e.valleySpiritEffect??e.frontierSpiritEffect)?.commandId)).map(e=>e.id);
 return answered('当前有效的谷灵天气时段（非自然天气预报）：\n'+lines.join('\n'),snapshot(w,'谷灵天气安排'),...refs);
}
function clockAnswer(w:World):FactAnswer {
 const advancing=w.valleySpiritAdvance??w.frontierSpiritAdvance;
 return answered(`现在是${date(w.minute)}；世界时间${w.clock.paused?'已暂停':'正在推进'}，一个游戏日约${num(w.clock.realMinutesPerDay)}现实分钟。${advancing?`已安排真实推进至${date(advancing.until)}，到达后${advancing.pauseAtEnd?'暂停':'继续运行'}。`:''}`,snapshot(w,'世界时钟'));
}
function guardianAnswer(w:World):FactAnswer {
 const guard=spiritGuardState(w),events=w.events.filter(e=>(e.valleySpiritEffect??e.frontierSpiritEffect)?.origin==='guardian').sort((a,b)=>b.at-a.at).slice(0,3);
 const checked=guard?.lastCheckedAt;
 const latest=events[0],lastEffect=latest?.valleySpiritEffect?.effect??latest?.frontierSpiritEffect?.effect;
 const scopeLine=`当前守护范围：${guardianScopeSummary(guard?.scope)}。`;
 return {...answered(`自主守护：${guard?.enabled?'已开启':'已关闭（未获得授权）'}。${scopeLine}${typeof checked==='number'?`最近检查：${date(checked)}。`:'尚无已记录的检查。'}\n${guardianScope}${events.length?'\n最近自主效果：\n'+events.map(e=>eventSummary(w,e)).join('\n'):''}`,snapshot(w,'自主守护状态'),...events.map(e=>e.id)),
  ...(latest?{locate:{at:latest.place,targetId:lastEffect&&'targetId'in lastEffect?lastEffect.targetId:undefined,kind:'tile' as const,label:'最近自主守护地点'}}:{})};
}
function namesSpiritHome(w:World,message:string):boolean {
 const temple=w.map.suzhouGarden?.temple;
 return /石龛|神龛|谷灵(?:的)?(?:家|居所|住处)/.test(message)||
  !!temple&&(message.includes(temple.name)||/谷灵庙宇|庙门/.test(message));
}
function asksSpiritHome(w:World,message:string):boolean {
 return namesSpiritHome(w,message)&&/在哪|哪儿|哪里|位置|坐标|是什么/.test(message)||
  /谷灵.{0,4}住(?:在)?哪|^(?:谷灵[，,：:]?)?你(?:现在)?住(?:在)?哪/.test(message);
}
function spiritAnswer(w:World,message:string,focus?:Focus):FactAnswer {
 if(!supportsValleySpiritEffects(w)&&!supportsFrontierSpirit(w))return unknown('当前世界尚未启用谷灵实体化身。',snapshot(w,'谷灵状态'));
 const body=projectValleySpiritBody(w),guard=spiritGuardState(w);
 const temple=w.map.suzhouGarden?.temple,home=valleySpiritHomeLocate(w);
 const homeAddress=temple?`${home.label}是谷灵的居所，正殿供奉谷灵塑像。山门位于 ${pos(temple.gate)}，正殿前的落脚点位于 ${pos(home.at)}`:`${home.label}位于 ${pos(home.at)}`;
 const askHome=asksSpiritHome(w,message)||focus?.kind==='spirit'&&focus.shrine&&!/谷灵.*在哪|你在哪/.test(message);
 const followLabel=body.mode==='follow'&&body.focusTargetId?`（跟随${personName(w,body.focusTargetId)}）`:'';
 const miracleText=body.lastMiracle?`\n最近显化：${date(body.lastMiracle.atMinute)} · ${body.lastMiracle.label} ${pos(body.lastMiracle.at)}。`:'';
 const guardText=guard?.enabled?`自主守护已开启（范围：${guardianScopeSummary(guard.scope)}）`:'自主守护未开启';
 const state=body.state==='resting'?`在${home.label}静息`:`正在${SPIRIT_STATE_LABELS[body.state]}`;
 const presence=`谷灵此刻位于 ${pos(body.at)}，${state}（${SPIRIT_MODE_LABELS[body.mode]}${followLabel}）。`;
 const answer=(askHome?`${homeAddress}。${presence}`:`${presence}${homeAddress}。`)+`${guardText}。${miracleText}`;
 const locate:ValleySpiritLocate=askHome
  ?home
  :{at:body.at,targetId:'valley-spirit',kind:'spirit',label:'谷灵'};
 return {...answered(answer,snapshot(w,'谷灵化身状态'),...(body.lastMiracle?[body.lastMiracle.eventId]:[])),locate};
}
function relationshipAnswer(w:World,people:Resident[]):FactAnswer {
 const rows:string[]=[],refs:string[]=[];
 for(const resident of people.slice(0,4))for(const relation of resident.relations.filter(r=>people.length===1||people.some(p=>p.id===r.targetId)).slice(0,6)){
  rows.push(`${label(resident.name)} → ${personName(w,relation.targetId)}：好感 ${num(relation.affection)}、信任 ${num(relation.trust)}、矛盾 ${num(relation.conflict)}。`);
  refs.push(...relation.evidence.slice(-2).filter(id=>w.events.some(e=>e.id===id)));
 }
 return rows.length?answered(rows.slice(0,12).join('\n')+'\n这是当前记录的有向关系数值；不等同于双方同意、感情表达或真实经历。',snapshot(w,'有向关系'),...refs):unknown('当前没有可核对的相应有向关系记录。',snapshot(w,'有向关系'));
}
function actionName(w:World,a:Action):string {
 if(a.type==='gather'){const r=w.resources.find(x=>x.id===a.resourceId);return r?`采集${itemLabels[resourceItem(r)]}`:'采集资源';}
 if(a.type==='eat')return `食用${itemLabels[a.item]??'物品'}`;
 if(a.type==='talk')return `与${personName(w,a.targetId)}交谈`;
 if(a.type==='mvpAgriculture')return `${agricultureNames[a.operation]??'田间劳动'}（${CULTIVARS[a.cultivar].name}）`;
 if(a.type==='mvpPreservation')return a.operation==='install'?'安装罐藏工位':'制作罐藏食品';
 if(a.type==='mvpTakeIngredients')return `领取食材（${inventorySummary(a.ingredients,[])}）`;
 if(a.type==='mvpCookIngredients')return `烹制「${mvpDishName(a)}」（${inventorySummary(a.ingredients,[])}）`;
 if(a.type==='mvpWoodcraft'){const f=w.mvpWoodcraft?.fixtures.find(v=>v.id===a.fixtureId);return f?`修缮「${f.name}」`:'修缮灶堂木器';}
 if(a.type==='mvpCollectSeed'||a.type==='mvpSaveSeed')return a.type==='mvpCollectSeed'?`领取${mvpSeedQuantity(a)}份种子`:`用${mvpSeedQuantity(a)}份根菜留种`;
 return actions[a.type]??'进行其他已记录行动';
}
function residentSummary(w:World,r:Resident):string {
 const where=r.residency==='outside'||r.regionalLocation?'谷外':r.inside?`${buildingName(w,r.inside)}内`:`室外 ${pos(r.at)}`;
 if(r.status==='dead')return `${label(r.name)}：已去世，不能据此描述其当前个人行动。`;
 const a=r.activity;
 const activity=a?(a.path.length||a.room?.path.length?`移动中，接下来：${actionName(w,a.action)}`:`正在${actionName(w,a.action)}`):'当前无进行中的行动，尚不确定下一步';
 const thirst=w.mvpDrinking?.thirst[r.id]??frontierThirst(w,r);
 return `${label(r.name)}：${where}，${activity}；饥饿 ${num(r.hunger)}/100（越高越饿）、体力 ${num(r.energy)}/100、健康 ${num(r.health)}/100${thirst!==undefined?`、口渴 ${num(thirst)}/100`:''}。`;
}
function inventorySummary(inventory:Inventory,items:Item[]):string {
 const keys=items.length?items:itemKeys.filter(k=>(inventory[k]??0)!==0);
 return keys.length?keys.slice(0,12).map(k=>`${itemLabels[k]} ${num(inventory[k]??0)}份`).join('、')+(keys.length>12?'（其余未列）':''):'空';
}
/** The game event category, time and participants are evidence. Raw conversation,
 * intent, arbitrary event prose, technical audit and system logs are not echoed. */
function eventSummary(w:World,e:WorldEvent):string {
 const spirit=e.valleySpiritEffect??e.frontierSpiritEffect;
 if(spirit){const effect=spirit.effect;
  const prefix=`${date(e.at)} · ${spirit.origin==='guardian'?'谷灵自主守护':'谷灵'}`;
  if(effect.type==='weather.set'&&'startsAt'in spirit){
   const effective=spiritWeatherWindows(w).find(v=>v.commandId===spirit.commandId),original=`${prefix}原天气安排：${weatherNames[effect.condition]}，${date(spirit.startsAt)}至${date(spirit.endsAt)}`;
   if(!effective)return original+'（原持续时段已被取代）';
   return original+(effective.end<spirit.endsAt?`（后来被取代，有效至${date(effective.end)}）`:effective.start>w.minute?'（尚未开始）':effective.end<=w.minute?'（已结束）':'（正在生效）');
  }
  if(effect.type==='resource.create'||effect.type==='resource.remove'){const target=findFocus(w,effect.targetId),name=target?.kind==='resident'||target?.kind==='building'?label(target.value.name):target?.kind==='resource'?resourceName(target.value)+' '+pos(e.place):'已记录目标';return `${prefix}为${name}${effect.type==='resource.create'?'创造':'移除'}${effect.amount}份${itemLabels[effect.item]}${'createdResourceId'in spirit&&spirit.createdResourceId?`，实际有限取用点 ${pos(e.place)}`:''}`;}
  if(effect.type==='guardian.set')return prefix+`记录玩家${effect.enabled?'开启':'关闭'}自主守护${effect.scope?`（范围：${guardianScopeSummary(effect.scope)}）`:''}`;
  if(effect.type==='resident.body')return prefix+`调整${personName(w,effect.targetId)}的${bodyLabels[effect.field]}至${effect.value}`;
  if(effect.type==='resident.relationship')return prefix+`调整${personName(w,effect.fromId)}对${personName(w,effect.toId)}的${relationshipLabels[effect.field]}至${effect.value}`;
  if(effect.type==='building.repair')return prefix+`将${buildingName(w,effect.targetId)}状况设为${effect.condition}`;
  if(effect.type==='building.create')return prefix+`创建${effect.name}（${buildingNames[effect.kind]}） ${pos(effect.at)}`;
  if(effect.type==='building.remove')return prefix+`移除建筑（记录坐标 ${pos(e.place)}）`;
  if(effect.type==='resource.place')return prefix+`在${pos(effect.at)}创建${effect.amount}份${itemLabels[effect.item]}采集点`;
  if(effect.type==='resource.regrowth')return prefix+`调整采集点 ${pos(e.place)} 每日恢复量为${effect.perDay}`;
  if(effect.type==='land.set')return prefix+`调整${pos(effect.at)}地形为${terrainNames[effect.tile]}`;
  if(effect.type==='clock.pause')return prefix+(effect.paused?'暂停':'恢复')+'世界时间';
  if(effect.type==='clock.speed')return prefix+`设置游戏日长为${effect.realMinutesPerDay}现实分钟`;
  if(effect.type==='clock.advance')return prefix+`安排真实推进${effect.minutes}游戏分钟，到达后${effect.pauseAtEnd?'暂停':'继续运行'}`;
  if(effect.type==='message.deliver')return prefix+`向${personName(w,effect.targetId)}传达消息（不展示私人原文）`;
  if(effect.type==='soil.water')return prefix+`以甘露润泽田地 ${pos(e.place)}（+${effect.amount}水分）`;
  if(effect.type==='spirit.move')return prefix+`飞往 ${pos(effect.at)} 驻留观察`;
  if(effect.type==='spirit.follow')return prefix+`开始跟随${personName(w,effect.targetId)}`;
  if(effect.type==='spirit.roam')return prefix+(effect.returnHome?`返回${valleySpiritHomeName(w)}静息`:'恢复自由巡游');
 }
 if(e.miracleWitness){
  const witnessNames=e.miracleWitness.witnessIds.slice(0,4).map(id=>personName(w,id)).join('、');
  return `${date(e.at)} · ${witnessNames?witnessNames+'目击神迹：':'目击神迹：'}${e.miracleWitness.summary}`;
 }
 const who=e.actors.length?e.actors.slice(0,4).map(id=>personName(w,id)).join('、')+'：':'';
 if(e.kind==='production'&&e.actors.length===1&&e.mvpWoodcraft){
  const wc=e.mvpWoodcraft;
  return `${date(e.at)} · ${who}在灶堂木作台用${wc.woodUsed}份木材修缮了「${wc.fixtureName}」（完好度 ${wc.before}→${wc.after}）`;
 }
 const dish=e.mvpDish;
 if(e.kind==='production'&&e.actors.length===1&&dish&&validMvpDishName(dish.name)&&dish.servings>0&&dish.servings===mvpCookYield(dish.ingredients))
  return `${date(e.at)} · ${who}烹制了${dish.servings}份「${dish.name}」（${inventorySummary(dish.ingredients,[])}）`;
 const a=e.agriculture;
 const fact=a?`${CULTIVARS[a.cultivar].name} · ${agricultureNames[a.operation]??'农事'}`:
  e.soilWater?'浇灌田地':e.mvpFruitFall?'记录落果':e.mvpMeal?'餐食事件':kindNames[e.kind];
 return `${date(e.at)} · ${who}${fact}`;
}
function recentEvents(w:World,people:Resident[]=[]):WorldEvent[] {
 const ids=new Set(people.map(p=>p.id));
 return w.events.filter(e=>{const spirit=e.valleySpiritEffect??e.frontierSpiritEffect,effect=spirit?.effect;return Number.isFinite(e.at)&&e.at>=0&&e.at<=w.minute&&(e.kind!=='system'||spirit)&&Object.hasOwn(kindNames,e.kind)&&(!ids.size||e.actors.some(id=>ids.has(id))||effect&&('targetId'in effect&&typeof effect.targetId==='string'&&ids.has(effect.targetId)||effect.type==='resident.relationship'&&(ids.has(effect.fromId)||ids.has(effect.toId))));})
  .sort((a,b)=>b.at-a.at).slice(0,5);
}
function eventAnswer(w:World,people:Resident[]=[]):FactAnswer {
 const events=recentEvents(w,people);
 return events.length?answered('最近已记录的事件（类别、当事人及已知效果）：\n'+events.map(e=>eventSummary(w,e)).join('\n'),...events.map(e=>e.id)):
  unknown('在当前世界快照的近期记录中，未找到符合条件的事件。',snapshot(w,'事件记录'));
}
function residentAnswer(w:World,people:Resident[],question:string,items:Item[]):FactAnswer {
 if(/最近|历史|发生过|做过什么/.test(question)&&!/为什么|为何|原因/.test(question))return eventAnswer(w,people);
 const selected=people.slice(0,6),askInventory=/库存|物资|拥有|有多少|剩多少|带了|携带|身上|随身/.test(question),askHome=/住在|住哪|住处|住址|哪间房|家在哪/.test(question);
 let text=selected.map(r=>residentSummary(w,r)+(askInventory?`随身库存：${inventorySummary(r.inventory,items)}。`:'')+(askHome?`登记住处：${r.homeId?buildingName(w,r.homeId):'无登记住处'}。`:'')).join('\n');
 if(people.length>selected.length)text+=`\n另有${people.length-selected.length}位未列。`;
 const sources=selected.map(r=>snapshot(w,`${label(r.name)}的状态`));
 if(/为什么|为何|原因|动机|一直|总是/.test(question)){
  const events=recentEvents(w,selected).slice(0,2);
  if(events.length){text+='\n近期已记录：'+events.map(e=>eventSummary(w,e)).join('；')+'。';sources.push(...events.map(e=>e.id));}
  text+='\n以上是实际行为、状态及记录，不是居民的内心理由；仅凭这些不能断定其为什么作出选择。';
 }
 return {...(/为什么|为何|原因|动机/.test(question)?unknown(text,...sources):answered(text,...sources)),
  ...(selected.length===1?{locate:{at:residentOutdoorPosition(w,selected[0]!),targetId:selected[0]!.id,kind:'resident' as const,label:label(selected[0]!.name)}}:{})};
}

const aliases:Partial<Record<Item,string[]>>={water:['水','饮用水'],wood:['木头'],stone:['石头'],fruit:['野果'],berry:['莓果'],meal:['饭菜','饭食'],seed:['芜菁种子']};
function mentionedItems(q:string):Item[] {
 const matches=itemKeys.flatMap(k=>[itemLabels[k],...(aliases[k]??[])].filter(s=>q.includes(s)).map(s=>({k,s})));
 const keys=matches.filter(m=>!matches.some(other=>other.s.length>m.s.length&&other.s.includes(m.s))).map(m=>m.k);
 if(/食物|口粮|粮食|吃的|食品/.test(q))keys.push(...itemKeys.filter(k=>goods[k].food>0));
 if(keys.includes('seed')&&!/芜菁种子|夏根种|冬根种/.test(q))keys.push(...cultivarKeys.map(k=>CULTIVARS[k].seed));
 return [...new Set(keys)];
}
function sourceAnswer(w:World,items:Item[],focus?:Resource):FactAnswer {
 const sources=focus?[focus]:w.resources.filter(r=>!items.length||items.includes(resourceItem(r)));
 if(!sources.length)return unknown('当前世界没有相符的采集点记录，无法把未记录资源当作现有库存。',snapshot(w,'采集点'));
 if(focus){const renewal=w.mvpResources?.renewal[focus.id];return {...answered(`${resourceName(focus)}位于${pos(focus.at)}，当前${itemLabels[resourceItem(focus)]}储量 ${num(focus.amount)}份，容量 ${num(focus.max)}份。${renewal?`当前登记自然恢复量每日${num(renewal.perDay)}份。`:focus.regrowthDays===0?'不自然再生。':''}实际采集仍受距离和规则约束。`,snapshot(w,resourceName(focus))),locate:{at:focus.at,targetId:focus.id,kind:'resource',label:resourceName(focus)}};}
 const keys=[...new Set(sources.map(resourceItem))];
 return answered('当前实际采集点储量：'+keys.map(k=>{const matched=sources.filter(r=>resourceItem(r)===k),gifts=matched.filter(spiritSite);return `${itemLabels[k]} ${num(matched.reduce((sum,r)=>sum+r.amount,0))}份（${matched.length}处${gifts.length?`，含${gifts.length}处谷灵${gifts.every(spiritFoodSite)?'有限取用点':'创建点'}余${num(gifts.reduce((sum,r)=>sum+r.amount,0))}份`:''}）`;}).join('、')+'。不含居民随身物品或公共仓储，也不保证可立即取得。',snapshot(w,'采集点'));
}
function publicInventoryAnswer(w:World,items:Item[],building?:Building):FactAnswer {
 const shelves:Array<{name:string;inventory:Inventory}>=[];
 if(!building||building.ownerId==='commons'){
  if(w.civic){
   for(const [id,stock] of Object.entries(w.civic.stores))if(!building||id===building.id)shelves.push({name:buildingName(w,id),inventory:stock});
   for(const reserve of w.civic.reserves??[])if(!building||reserve.buildingId===building.id)shelves.push({name:buildingName(w,reserve.buildingId)+'专用储备',inventory:reserve.inventory});
  }else if(!building&&w.economy)shelves.push({name:'公共物资总账',inventory:w.economy.treasuryStock});
  // The MVP seed platform is a separate finite authority, not generic food storage.
  if(!building||building.id===MVP_HALL){
   if(w.mvpPantry)shelves.push({name:'灶堂开局食材柜（有限、不自动补充）',inventory:w.mvpPantry.stock});
   if(w.mvpSeeds)shelves.push({name:'旧公共种源',inventory:{seed:w.mvpSeeds.stock}});
   if(w.mvpAgriculture)shelves.push({name:'三季公共种源',inventory:Object.fromEntries(cultivarKeys.map(k=>[CULTIVARS[k].seed,w.mvpAgriculture!.grants[k].stock]))});
  }
 }
 const selected=items.length?shelves.filter(s=>items.some(k=>Object.hasOwn(s.inventory,k))):shelves;
 // A divine common-house gift is an actual finite public collection point,
 // not warehouse inventory. Recover its scope and provenance from its receipt,
 // and its *remaining* amount from the ordinary live resource node.
 const giftSites=new Map<string,{resource:Resource;buildingId:string;eventId:string}>();
 for(const e of w.events){const f=e.valleySpiritEffect;if(f?.effect.type!=='resource.create'||!('createdResourceId'in f)||!f.createdResourceId||building&&f.effect.targetId!==building.id)continue;
  const resource=w.resources.find(r=>r.id===f.createdResourceId&&spiritFoodSite(r));if(resource&&(!items.length||items.includes(resourceItem(resource))))giftSites.set(resource.id,{resource,buildingId:f.effect.targetId,eventId:e.id});}
 const gifts=[...giftSites.values()],sections:string[]=[],sources:string[]=[];
 if(selected.length){sections.push('公共库存（按独立登记库存，不等于居民已领取）：\n'+selected.slice(0,8).map(s=>`${s.name}：${inventorySummary(s.inventory,items.filter(k=>Object.hasOwn(s.inventory,k)))}`).join('\n')+(selected.length>8?'\n另有未列库存。':''));sources.push(snapshot(w,'公共库存'));}
 if(gifts.length){const total=gifts.reduce<Inventory>((sum,g)=>{const item=resourceItem(g.resource);sum[item]=(sum[item]??0)+g.resource.amount;return sum;},{});
  const sites=gifts.slice(0,6).map(g=>`${buildingName(w,g.buildingId)}门外 ${pos(g.resource.at)}：${itemLabels[resourceItem(g.resource)]}余${num(g.resource.amount)}份`);
  sections.push(`谷灵有限公共取用点（非仓库、不自然再生）当前余量：${inventorySummary(total,itemKeys.filter(k=>Object.hasOwn(total,k)))}。\n${sites.join('\n')}${gifts.length>6?'\n另有未列取用点。':''}\n居民按实际发现自主取用。`);
  sources.push(snapshot(w,'公共取用点'),...gifts.slice(0,6).map(g=>g.eventId));}
 if(sections.length)return answered(sections.join('\n\n'),...sources);
 return unknown(shelves.length?'已有公共库存记录，但未找到所问物品的库存或有限公共取用点。':`${building?label(building.name)+'的':'当前世界的'}公共库存或有限公共取用点没有可读记录，不能据此断言库存为零。`,snapshot(w,'公共库存及取用点'));
}
function woodcraftAnswer(w:World):FactAnswer {
 const wc=w.mvpWoodcraft,hall=w.buildings.find(b=>b.id===MVP_HALL);
 if(!wc)return unknown('当前世界尚未启用灶堂木作修缮系统。',snapshot(w,'灶堂木作'));
 const lines=wc.fixtures.map(f=>`「${f.name}」：完好度 ${num(f.condition)}/100（每次修缮需 ${f.woodCost} 份木材、${f.workMinutes} 分钟；已修缮 ${f.repairedCount} 次${f.lastRepairedBy?`，最近由${personName(w,f.lastRepairedBy)}修整`:''}）`);
 const valleyWood=w.resources.filter(r=>r.kind==='tree').reduce((sum,r)=>sum+Math.max(0,r.amount),0);
 return {...answered(`山居灶堂木作修缮现状（累计完成 ${wc.completedTotal} 次，山谷林木现存约 ${num(valleyWood)} 份木材）：\n${lines.join('\n')}`,snapshot(w,'灶堂木作')),
  ...(hall?{locate:{at:hall.door,targetId:hall.id,kind:'building' as const,label:label(hall.name)}}:{})};
}
function buildingAnswer(w:World,buildings:Building[]):FactAnswer {
 if(!buildings.length)return unknown('未找到符合条件的建筑记录。',snapshot(w,'建筑'));
 const summary=buildings.slice(0,8).map(b=>{
  const current=w.residents.filter(r=>r.status==='alive'&&r.inside===b.id).map(r=>label(r.name));
  const woodcraft=b.id===MVP_HALL&&w.mvpWoodcraft?` 木作修缮：${w.mvpWoodcraft.fixtures.map(f=>`「${f.name}」${num(f.condition)}/100`).join('、')}（累计完成${w.mvpWoodcraft.completedTotal}次）。`:'';
  return `${label(b.name)}（${buildingNames[b.kind]}，入口 ${pos(b.door)}）：状况 ${num(b.condition)}/100，归属${b.ownerId==='commons'?'公共':personName(w,b.ownerId)}，登记居住者 ${b.residents.map(id=>personName(w,id)).slice(0,8).join('、')||'无'}；目前在屋内${current.length}人${current.length?`（${current.slice(0,8).join('、')}${current.length>8?'等':''}）`:''}。${woodcraft}`;
 });
 return {...answered(`找到${buildings.length}处建筑。\n${summary.join('\n')}${buildings.length>8?'\n其他建筑未在本次列出。':''}`,snapshot(w,'建筑与实际在屋人员')),
  ...(buildings.length===1?{locate:{at:buildings[0]!.door,targetId:buildings[0]!.id,kind:'building' as const,label:label(buildings[0]!.name)}}:{})};
}
function plotAnswer(w:World,plots:Plot[]):FactAnswer {
 const soil=soilObservation(w),agri=agricultureObservation(w),frontier=frontierSeasonObservation(w);
 return {...answered(`当前${plots.length}块田地。\n`+plots.slice(0,8).map(p=>{
  const s=soil?.plots.find(v=>v.plotId===p.id)??frontier?.soil[p.id],a=agri?.plots.find(v=>v.plotId===p.id);
  const cultivar=p.crop?.mvpCrop?.cultivar??fieldCultivar(p.crop?.definition);
  const crop=p.crop?(cultivar?`${CULTIVARS[cultivar].name}（生长 ${num(a?.growthDays??p.crop.growth)}/${a?.targetDays??CULTIVARS[cultivar].days}天${a?.mature?'，已成熟':''}）`:'已有登记的作物'):'空田';
  const moisture=s?`，土壤水分 ${num(s.paw)}/100${(s.spiritWater??0)>0?`（含神力润田 ${num(s.spiritWater)}）`:''}`:'';
  return `田地 ${pos(p.at)}：${crop}${moisture}，归属${p.ownerId==='commons'?'公共':personName(w,p.ownerId)}。`;
 }).join('\n')+(plots.length>8?'\n其他田地未在本次列出。':''),snapshot(w,'田地与土壤')),
  ...(plots.length===1?{locate:{at:plots[0]!.at,targetId:plots[0]!.id,kind:'plot' as const,label:`农田 ${pos(plots[0]!.at)}`}}:{})};
}

function currentToolsHelp(w:World):string {
 if(!supportsFrontierSpirit(w))return w.mode==='formal'?'可以询问居民近况、物资、天气、场所和近期事件。':capabilityHelp;
 const name=w.residents.find(r=>r.status==='alive'&&r.residency!=='outside')?.name;
 const b=w.buildings.find(b=>b.ownerId==='commons')?.name;
 return ['可以查询山谷近况，也能通过问山改变实际世界。',name?`例如“给${name}增加3份浆果”“把${name}的健康设为80”“告诉${name}：天凉了”。`:'',
  b?`可以说“修复${b}到100”或“给${b}增加2份餐食”。`:'',
  `可按坐标放置采集点或新建公共空屋，给已播田地浇水，安排限时天气。可说“${valleySpiritHomeName(w)}在哪”“回${valleySpiritHomeName(w)}”。“开启自主守护”允许定期救助，“关闭自主守护”停止救助。可用“暂停世界时间”“推进世界时间5分钟后暂停”控制时钟。`].join('');
}

/** Deterministic factual fallback for offline operation or a failed model. */
function understand(w:World,message:string,focus?:Focus):FactAnswer {
 if(guardianTopic.test(message))return guardianAnswer(w);
 if(/能做什么|有哪些能力|帮助|指令示例|使用说明|如何使用|怎么使用/.test(message))return answered(currentToolsHelp(w));
 if(asksSpiritHome(w,message)||/谷灵.{0,8}(?:在哪|哪儿|位置|坐标|做什么|干什么|在干|状态|干嘛)|^(?:谷灵[，,：:]?)?(?:你|山灵)(?:现在)?(?:在哪|在哪里|在哪儿|位置|坐标|在做什么|做什么|在干什么|干嘛|状态|怎么样)[？?。！!]?$|^(?:山灵)?(?:石龛|神龛)(?:现在)?(?:状态|怎么样)[？?。！!]?$/u.test(message))
  return spiritAnswer(w,message,focus);
 if(focus?.kind==='spirit'&&/(?:在哪|哪儿|哪里|位置|坐标|是什么|介绍|做什么|在干|干嘛|状态|怎么样|石龛|神龛|神迹|模式)/.test(message))
  return spiritAnswer(w,message,focus);
 const people=w.residents.filter(r=>r.name&&message.includes(r.name)||message.includes(r.id));
 const buildingMatches=w.buildings.filter(b=>b.name&&message.includes(b.name)||message.includes(b.id));
 const point=coordinates(message);
 if(point&&/地形|地块|地面/.test(message)){
  const tile=point.x<w.map.width&&point.y<w.map.height?w.map.tiles[point.y*w.map.width+point.x]:undefined;
  return tile?{...answered(`${pos(point)} 目前地形为${terrainNames[tile]}。`,snapshot(w,'地图格')),locate:{at:point,kind:'tile',label:`地块 ${pos(point)}`}}:unknown('该坐标不在当前地图内。',snapshot(w,'地图范围'));
 }
 const items=mentionedItems(message);
 const weather=/天气|气候|气温|温度|湿度|晴|下雨|降雨|雨雪|下雪/.test(message);
 const clock=/几点|什么时间|现在时间|时钟|时刻|日期|第几天|第几年|哪一年|季节|几月|几号|哪天/.test(message);
 const event=/最近.*(?:发生|事件|事情|什么事|日志)|发生了什么|生活日志|事件记录/.test(message);
 const future=/明天|后天|未来|预报|预测|什么时候会|会不会/.test(message);
 const globalScope=/整体|全谷|山谷|全村|所有居民/.test(message);
 const residentQuestion=/在做|做什么|干什么|干嘛|在干|行动|状态|在哪里|在哪|位置|饿|口渴|体力|健康|需要|为什么|为何|原因|库存|随身|拥有|有多少|带了|携带|住在|住哪|住处|住址|哪间房|家在哪|看看|怎么样|如何|最近|历史|发生过|做过什么/;
 if(/木作|木工|木架|长案|木棂/.test(message)&&!/(?:增加|移除|生成|修改|设置|改为|设为)/.test(message))return woodcraftAnswer(w);
 if(weather&&/安排|计划|排期|预约|谷灵.*天气/.test(message))return weatherScheduleAnswer(w);
 if(future)return unknown('目前只能核对已经存在的世界事实，不能预测未来天气或居民会怎样选择。',snapshot(w,'时钟'));
 // An explicit name does not by itself answer every possible question about a person.
 if(people.length&&(residentQuestion.test(message)||people.some(p=>p.name===message||p.id===message))&&!/好感|信任|矛盾|关系|喜欢|爱上/.test(message))return residentAnswer(w,people,message,items);
 if(/好感|信任|矛盾|关系/.test(message)&&(people.length||focus?.kind==='resident'))return relationshipAnswer(w,people.length?people:[(focus as Extract<Focus,{kind:'resident'}>).value]);
 if(people.length&&/喜欢|爱上/.test(message))return unknown('可以核对记录的好感、信任等有向关系数值，不能据此断定居民的内心感情或自主决定。');
 if(weather)return weatherAnswer(w);
 if(clock||/停表|暂停了|世界时间|世界时钟|世界速度|一天.*分钟|推进目标/.test(message))return clockAnswer(w);
 if(event)return eventAnswer(w,!globalScope&&focus?.kind==='resident'?[focus.value]:[]);
 const publicStock=/公共库存|公共物资|仓库|仓储|公仓|公共储备|公共种源|种台|种子库存|公有库存|食材柜|储粮/.test(message)||/灶堂|厨房/.test(message)&&/食材|口粮|存粮|库存|储备/.test(message);
 const quantity=/多少|剩余|还有|有没有|够不够|存量|储量|库存|数量|资源|能采|能取/.test(message);
 if(publicStock||buildingMatches.length===1&&quantity&&items.length)return publicInventoryAnswer(w,items,buildingMatches[0]??(!globalScope&&focus?.kind==='building'?focus.value:undefined));
 if(buildingMatches.length||/建筑|房屋|房子|共屋|公屋|屋内|哪座屋/.test(message)){
  const matches=buildingMatches.length?buildingMatches:/共屋|公屋/.test(message)?w.buildings.filter(b=>b.ownerId==='commons'&&b.kind==='lodge'):w.buildings;
  if(quantity&&items.length&&matches.length===1)return publicInventoryAnswer(w,items,matches[0]);
  return buildingAnswer(w,matches);
 }
 if(!globalScope&&focus?.kind==='building'){
  if(quantity&&items.length)return publicInventoryAnswer(w,items,focus.value);
  if(/这里|这间|这座|这个|状态|怎么样|有谁|多少人|几个人/.test(message))return buildingAnswer(w,[focus.value]);
 }
 if(/多少人|几个人|居民人数|人口|都有谁|有哪些居民|谁住/.test(message)){
  const residents=w.residents.filter(r=>r.status==='alive'&&r.residency==='resident');
  return answered(`在册存活居民${residents.length}位：${residents.slice(0,12).map(r=>label(r.name)).join('、')||'无'}${residents.length>12?'等':''}。`,snapshot(w,'居民名录'));
 }
 if(!globalScope&&focus?.kind==='resident'&&residentQuestion.test(message))return residentAnswer(w,[focus.value],message,items);
 if(!globalScope&&focus?.kind==='resource'&&(!items.length||items.includes(resourceItem(focus.value)))&&(/这个|这里|还有|剩余|多少|状态|资源/.test(message)))return sourceAnswer(w,items,focus.value);
 if(/田地|菜地|农田|田里|作物/.test(message)&&!items.length)return plotAnswer(w,focus?.kind==='plot'?[focus.value]:w.plots);
 if(quantity||items.length&&/有哪些|现有/.test(message))return sourceAnswer(w,items);
 if(focus?.kind==='plot'&&/这块|这里|状态|怎么样/.test(message))return plotAnswer(w,[focus.value]);
 if(/^(?:你好|您好|嗨|在吗)[。？?！!]?$/u.test(message))return answered('你好，我是谷灵。'+currentToolsHelp(w));
 return unknown('目前无法从这句话确定可核对的世界事实或无歧义操作。可以询问“你能做什么”查看当前工具示例。');
}

const numberText='[0-9一二三四五六七八九十百千零两〇]+';
function readNumber(value:string):number|null {
 if(/^\d{1,4}$/.test(value))return Number(value);
 // Simple ordinary Chinese numerals, without guessing a unit or a fraction.
 const digits:Record<string,number>={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
 let total=0,current:number|null=null,lastUnit=10000;
 for(const ch of value){const digit=digits[ch];if(digit!==undefined){if(current!==null&&current!==0)return null;current=digit;continue;}
  const unit=ch==='千'?1000:ch==='百'?100:ch==='十'?10:0;if(!unit||unit>=lastUnit)return null;total+=(current??1)*unit;current=null;lastUnit=unit;}
 const n=total+(current??0);
 if(n<0||n>9999)return null;
 // Ambiguous abbreviated hundreds/thousands are not silently interpreted
 // as different values. Accept standard positional Chinese forms only.
 const chars='零一二三四五六七八九',units=['千','百','十',''];
 let canonical='',zero=false;
 for(const [i,unit]of units.entries()){
  const digit=Math.floor(n/10**(3-i))%10;
  if(!digit){if(canonical)zero=true;continue;}
  if(zero){canonical+='零';zero=false;}
  canonical+=(unit==='十'&&!canonical&&digit===1?'':chars[digit])+unit;
 }
 canonical||='零';
 const normalized=value.replaceAll('两','二').replaceAll('〇','零');
 return normalized===canonical||canonical.startsWith('十')&&normalized==='一'+canonical?n:null;
}
const blockedDirective=/[？?"“”‘’「」]|如果|假如|假设|假若|万一|举例|示例|演示|复述|引用|解释|询问|请问|想问|问一下|问问|告诉|说说|描述|了解|查(?:看|询)|看看|观察|核对|汇报|展示|想知道|希望知道|能否|是否|能不能|可不可以|可以吗|为什么|为何|怎么|怎样|如何|在哪里|在哪儿|哪一|什么时候|何时|有没有|多少|会怎样|会不会|会下雨|会放晴|吗(?:[。！!]|$)|不要|别|不再|不必|不用|不准|不想|无需|无须|不应该|不下雨|不降雨|不放晴|不晴|非晴|非雨|不是晴天|不是雨天|不增加|不增添|不新增|不添加|不创造|不给|不需要|请勿|并且|并给|并让|同时|然后|接着|另外|再给|或者|或是|或许|也许|可能|任选|随便/;
const softBlocked=/[？?"“”‘’「」]|如果|假如|假设|假若|万一|举例|示例|演示|复述|引用|解释|询问|请问|想问|问一下|问问|能否|是否|能不能|可不可以|可以吗|为什么|为何|怎么|怎样|如何|什么时候|何时|有没有|多少|会怎样|会不会|吗(?:[。！!]|$)|不要|别|不必|不用|不准|不想|无需|无须|不应该|请勿|并且|同时|然后|接着|另外|或者|或是|或许|也许|可能|任选|随便/;
const autonomy=/(?:让|安排).{0,30}(?:结婚|恋爱|同意|拒绝|决定|睡觉|采集|吃|喝|交谈|工作|赴约|浇水|浇灌|种地|播种|收获|做饭|烹饪)|命令|强制|替.{0,20}(?:决定|选择|执行)/;
const directiveVerb=/^(?:谷灵[，,：:]?)?(?:(?:现在|立刻|马上|今天|明天|明日|此刻)(?:上午|下午|中午|早上|晚上|凌晨|傍晚)?[，,]?)?(?:请|帮我|麻烦你?|我想让|我希望|我需要|我要|让|使|把|将|给|为|往|从|在|增加|新增|添加|补充|创造|设置|调整|修改|改变|安排|减少|取消|撤销|删除|转移|开启|启用|打开|允许|关闭|停用|停止|暂停|恢复|继续|停表|推进|新建|建造|修复|拆除|确认拆除|治愈|来|去|到|飞去|飞到|飞往|前往|移到|移动到|飘到|飘去|过来|过去|跟随|跟着|陪着|陪伴|陪|护持|随行|回|回到|返回|飞回|自由巡游|润泽|润田|润润|润一下|润一润|浇灌)|(?:下雨|下点雨|下场雨|降点雨|降场雨|放晴|停雨|天晴|云散了?|下雪)(?:吧|一下)?[。！!]?$/;
const interventionWord=/下雨|降雨|雨天|下(?:点|场)雨|降(?:点|场)雨|放晴|晴天|天晴|云散|停雨|下雪|增加|新增|添加|补充|创造|生成|送给|给.{0,32}[份单位颗]|加|添|删除|毁掉|拆除|改变|设置|设为|调整|调为|改为|改成|恢复到|降低到|提高到|移到|移走|移除|销毁|治愈|结婚|命令|强制|守护|暂停|停住|停表|恢复时间|继续时间|推进|游戏日|游戏一天|日长|新建|建造|修复|每日恢复|再生量|健康|饥饿|体力|口渴|好感|信任|矛盾|浇水|润田|润泽|润润|润一下|润一润|浇灌|跟随|跟着|陪着|陪伴|陪.{1,12}走走|石龛|神龛|回龛|巡游|飞往|飞到|飞去|过来|身边|这边|这儿/;
const weatherWord=/下雨|降雨|雨天|下(?:点|场)雨|降(?:点|场)雨|放晴|晴天|天晴|云散|转晴|停雨|下雪/;
// These verbs cannot be reinterpreted as a positive creation or a weather
// interval. Actual removal and supported cancellation are separately matched
// by the complete S3 command grammar.
const unsupportedChange=/减少|减去|减掉|减到|减低|扣减|扣除|扣掉|减量|取消|撤销|撤回|撤掉|撤除|解除|中止|终止|废除|禁止|作废|停止.{1,20}(?:下雨|计划|安排|排期)|推迟|提前|延后|延迟|改期|延长|缩短|删除|销毁|清空|拆除|毁掉|抹去|移除|移走|拿走|取走|收回|转移|转交|转让|搬运|分配|分给|交换|交易|购买|买入|卖出|出售|借给|归还|领取|消耗|发放|从.{0,32}(?:库存|身上|背包|手中|仓库|仓里|拿出|取出|转给|扣)|少\s*(?:\d|[一二三四五六七八九十两])/;
const ambiguousQuantity=/大约|大概|约莫|左右|差不多|至少|最多|不超过|少于|多于|以上|以下|范围|一点|一些|若干|少量|适量|几份|[０-９壹贰叁肆伍陆柒捌玖拾佰仟]|[−－负非-]\s*(?:\d+(?:\.\d+)?|[一二三四五六七八九十百千零两]+)\s*(?:份|个|单位|颗|小时|分钟|天)|\d+[.\/／]\d+\s*(?:份|个|单位|颗|小时|分钟|天)|半份|一半|\d+\s*(?:到|至|或|、|~|～|—|-)\s*\d+\s*(?:份|个|单位|颗|小时|分钟|天)|[一二三四五六七八九十百千零两]+(?:到|至|或|、)[一二三四五六七八九十百千零两]+/;
const absoluteQuantity=/(?:增加|增添|新增|添加|提高|提升|加|补|增)(?:到|至)|达到|总量(?:是|为)|加满|补满/;
const unsupportedResourceTiming=/明天|明日|后天|未来|将来|以后|稍后|迟些|晚些|晚一点|届时|等到|等他|等她|等我|等待|待.{0,16}(?:醒|回|来|确认|到|结束)|当.{0,20}(?:时|后)|之前|之后|上午|下午|早上|晚上|凌晨|明早|明晚|今晚|下次|每(?:天|日|次|周)|过[\d一二三四五六七八九十两]|\d{1,2}:\d{2}|[\d一二三四五六七八九十零两]+(?:点|时(?:辰)?(?!间))/;
const specificResidentLocation=/房间|屋里|屋内|住宅|家里|家中|院子|院里|门外|门口|床边|桌上|身边|附近|旁边|田里|周围/;
const specificBuildingInterior=/室内|屋内|屋里|房间|里面|桌上|床边|灶台|(?:共屋|公屋|公共屋|灶堂)(?:内|里|中)/;
// S2 can schedule now or tomorrow's zero-hour boundary only. A specified
// other start minute, relative delay, or indefinite duration is not a default.
const unsupportedWeatherTiming=/后天|本周|下周|星期|礼拜|本月|下月|下个月|今年|明年|以后|未来|将来|即将|一直|永久|直到|下一季|下一次|下次|每天|每日|每晚|每周|春季|夏季|秋季|冬季|春天|夏天|秋天|冬天|雨季|旱季|上午|下午|早上|早晨|清晨|凌晨|中午|午后|傍晚|黄昏|晚上|夜里|夜间|半夜|午夜|白天|今晚|今早|今晨|今夜|明早|明晚|几点|点钟|\d{1,2}:\d{2}|[\d一二三四五六七八九十零两]+(?:点|时(?:辰)?(?!间))|第[\d一二三四五六七八九十]+(?:个)?(?:小时|分钟|天)|(?:小时|分钟|天)(?:之后|以后|后|之前|以内|之内|内)|过[\d一二三四五六七八九十百两]|迟些|早些|晚些|晚一点|稍后|等到|到明天|到明日|明天(?:前|之前)|结束前|从早到晚|起床后|睡醒后|一会儿|一阵|片刻|短暂|暂时|一段时间|很久|刻钟|秒|\d+\s*(?:h|hrs|min)\b/i;
function explicitDirective(q:string):boolean {
 return directiveVerb.test(q.trim())&&(interventionWord.test(q)||autonomy.test(q)||unsupportedChange.test(q))&&!blockedDirective.test(q);
}
const possibleDirective=(q:string)=>explicitDirective(q)||explicitlyRequested(q)&&!blockedDirective.test(q)&&!autonomy.test(q);
function directiveText(q:string):string {
 // Strip only conversational framing. Preserve literal spaces in real
 // object names; collapsing a name could resolve to a different object.
 return framedText(q).replace(/[。！!]+$/,'').trim();
}
function framedText(q:string):string{return q.trim().replace(/^谷灵[，,：:]?\s*/,'').replace(/^(?:(?:请|帮我|麻烦你?|我想让|我希望|我需要|我要|我想要)\s*)+/,'').trim();}
const explicitlyRequested=(q:string)=>/^(?:谷灵[，,：:]?\s*)?(?:请|帮我|麻烦你?|我想让|我希望|我需要|我要|我想要)/.test(q.trim());
function weatherProposal(q:string):Extract<ValleySpiritEffect,{type:'weather.set'}>|null {
 if(unsupportedChange.test(q)||unsupportedWeatherTiming.test(q)||ambiguousQuantity.test(q)||/雪/.test(q))return null;
 const weatherText=q.replaceAll('停止下雨','停雨');
 const rain=/下雨|降雨|雨天|下(?:点|场)雨|降(?:点|场)雨/.test(weatherText),sun=/放晴|晴天|转晴|停雨|天晴|云散/.test(weatherText);
 if(rain===sun)return null;
 const start=/明天|明日/.test(q)?'tomorrow':'now';
 if(start==='tomorrow'&&/今天|现在|此刻|马上|立刻/.test(q))return null;
 const durations=[...q.matchAll(new RegExp(`(${numberText}|半)(?:个)?(小时|分钟|天)`,'g'))];
 if(durations.length>1)return null;
 let durationMinutes=start==='tomorrow'?1440:60;
 if(durations.length){const [,raw,unit]=durations[0],count=raw==='半'?0.5:readNumber(raw);if(count===null)return null;durationMinutes=count*(unit==='小时'?60:unit==='天'?1440:1);}
 else if(/一整天|全天|整日/.test(q))durationMinutes=1440;
 return Number.isSafeInteger(durationMinutes)&&durationMinutes>=1&&durationMinutes<=1440?{type:'weather.set',condition:sun?'sun':'rain',start,durationMinutes}:null;
}
const residentReference=/^(?:他|她|此人|这个人|这位居民)$/;
const buildingReference=/^(?:这间屋|这座建筑|这栋房|这栋建筑|这间房)$/;
const resourceReference=/^(?:这棵树|这口井|这丛浆果|这个浆果丛|这个采集点|这处采集点)$/;
const genericReference=/^(?:这里|这个|此处)$/;
function focusReference(focus:Focus|undefined,name:string):boolean{
 if(!focus)return false;
 if(genericReference.test(name))return true;
 if(focus.kind==='resident')return residentReference.test(name);
 if(focus.kind==='building')return buildingReference.test(name);
 if(focus.kind!=='resource'||!resourceReference.test(name))return false;
 return name==='这棵树'?focus.value.kind==='tree':name==='这口井'?focus.value.kind==='spring':
  ['这丛浆果','这个浆果丛'].includes(name)?focus.value.kind==='bush':true;
}
function targetFor(w:World,text:string,item:Item,focus?:Focus):string|null {
 const raw=text.trim();
 // Match the actual name first; only a clearly labelled personal inventory
 // may omit its suffix. A public room/nearby coordinate is not a warehouse.
 const name=raw.replace(/(?:的)?(?:随身库存|背包|口袋|库存|身上|包里|袋里)$/,'').trim();
 const matches=(name:string)=>[
  ...w.residents.filter(r=>r.status==='alive'&&r.residency!=='outside'&&(r.name===name||r.id===name)),
  ...w.resources.filter(r=>r.id===name&&resourceItem(r)===item),
  ...w.buildings.filter(b=>b.ownerId==='commons'&&(b.id===name||b.name===name)),
 ];
 const exact=matches(raw);
 if(raw!==name){
  const personal=w.residents.filter(r=>r.status==='alive'&&r.residency!=='outside'&&(r.name===name||r.id===name));
  const candidates=[...new Set([...exact.map(v=>v.id),...personal.map(v=>v.id),...(focus?.kind==='resident'&&focusReference(focus,name)?[focus.value.id]:[])])];
  return candidates.length===1?candidates[0]:null;
 }
 if(exact.length)return exact.length===1?exact[0].id:null;
 const outdoorHall=raw.replace(/(?:的)?(?:门口|门外)$/,'').trim();
 if(outdoorHall!==raw){
  const halls=w.buildings.filter(b=>b.ownerId==='commons'&&(b.name===outdoorHall||b.id===outdoorHall||/^(?:共屋|公屋|公共屋|灶堂)$/.test(outdoorHall)&&publicHall(b)));
  if(halls.length===1)return halls[0]!.id;
  if(halls.length>1&&focus?.kind==='building'&&halls.some(b=>b.id===focus.value.id))return focus.value.id;
 }
 if(/^(?:共屋|公屋|公共屋|灶堂)$/.test(name)){const halls=w.buildings.filter(publicHall);return halls.length===1?halls[0].id:focus?.kind==='building'&&halls.some(b=>b.id===focus.value.id)?focus.value.id:null;}
 const referenced=focusReference(focus,name);
 if(referenced&&focus?.kind==='resident')return focus.value.id;
 if(referenced&&focus?.kind==='resource'&&resourceItem(focus.value)===item)return focus.value.id;
 if(referenced&&focus?.kind==='building'&&focus.value.ownerId==='commons')return focus.value.id;
 const all=w.resources.filter(r=>resourceItem(r)===item&&[resourceName(r),itemLabels[item]+'丛',itemLabels[item]+'采集点'].includes(name));
 if(all.length===1)return all[0].id;
 if(all.length>1&&focus?.kind==='resource'&&all.some(r=>r.id===focus.value.id))return focus.value.id;
 return null;
}
function itemFromText(value:string):Item|null {
 const found=itemKeys.filter(k=>itemLabels[k]===value||aliases[k]?.includes(value));return found.length===1?found[0]:null;
}
const assignment='(?:设置为|设为|设成|调整为|调为|改为|改成|提高到|降低到|恢复到|修复到|目标为|目标是|为|到)';
const signedText=`(?:[−负-]?\\d{1,4}(?:\\.\\d{1,4})?|[−负-]?${numberText})`;
const bodyWord=Object.keys(bodyFields).sort((a,b)=>b.length-a.length).join('|'),relationWord=Object.keys(relationFields).sort((a,b)=>b.length-a.length).join('|');
const terrainWord=Object.keys(terrainAliases).sort((a,b)=>b.length-a.length).join('|'),buildingWord=Object.keys(buildingCreateAliases).sort((a,b)=>b.length-a.length).join('|');
const coordinateText='(?:坐标)?[（(]\\s*(\\d{1,4})\\s*[，,]\\s*(\\d{1,4})\\s*[）)]';
const removalWord=/移除|销毁|删除|消除/;
const nonCreationTransfer=/转移|转交|转让|搬运|分配|分给|交换|交易|购买|买入|卖出|出售|借给|归还|领取|消耗|发放|取走|拿走|收回/;
const s3Topic=/守护|时钟|世界时间|停表|游戏日|游戏一天|日长|推进|健康|饥饿|体力|口渴|好感|信任|矛盾|每日恢复|每日报|再生|地形|地块|地面|新建|建造|修复|拆除|移除|销毁|传话|传达|留言|浇水|润田|润泽|润润|润一下|润一润|浇灌|跟随|跟着|陪着|陪伴|陪.{1,12}走走|石龛|神龛|回龛|巡游|飞往|飞到|飞去|过来|身边|这边|这儿/;
const s3Value=(text:string)=>{const negative=/^[−负-]/.test(text),raw=negative?text.slice(1):text,n=/^\d+(?:\.\d+)?$/.test(raw)?Number(raw):readNumber(raw);return n===null?null:negative?-n:n;};
function coordinates(q:string):Vec|null {
 const pairs=[...q.matchAll(/[（(]\s*(\d{1,4})\s*[,，]\s*(\d{1,4})\s*[）)]/g)];
 return pairs.length===1?{x:Number(pairs[0][1]),y:Number(pairs[0][2])}:null;
}
function parseGuardianScope(raw:string):ValleySpiritGuardianScope|null {
 const trimmed=raw.trim();
 if(!trimmed)return null;
 if(/^(?:全部|所有|全开|全部范围)$/.test(trimmed))return {health:true,thirst:true,hunger:true,building:true,ecology:true};
 const parts=trimmed.split(/[、，,/\s+和与及]+/).filter(Boolean);
 if(!parts.length)return null;
 const scope:ValleySpiritGuardianScope={health:false,thirst:false,hunger:false,building:false,ecology:false};
 for(const part of parts){
  if(/^(?:健康|生命|危急健康|医疗|急救)$/.test(part))scope.health=true;
  else if(/^(?:口渴|饮水|缺水|清水|补水)$/.test(part))scope.thirst=true;
  else if(/^(?:饥饿|食物|口粮|粮食|缺粮|补粮)$/.test(part))scope.hunger=true;
  else if(/^(?:食水|食物与水|饮食)$/.test(part)){scope.thirst=true;scope.hunger=true;}
  else if(/^(?:居民|人身)$/.test(part)){scope.health=true;scope.thirst=true;scope.hunger=true;}
  else if(/^(?:设施|建筑|房屋|修缮|修复)$/.test(part))scope.building=true;
  else if(/^(?:生态|自然|采集点|自然采集点|资源)$/.test(part))scope.ecology=true;
  else return null;
 }
 return GUARDIAN_SCOPE_KEYS.some(k=>scope[k])?scope:null;
}
function plotTarget(w:World,text:string,focus?:Focus):string|null {
 const raw=text.trim();
 if(!raw)return null;
 const exact=w.plots.filter(p=>p.id===raw);
 if(exact.length)return exact.length===1?exact[0]!.id:null;
 const pt=coordinates(raw);
 if(pt){const at=w.plots.filter(p=>p.at.x===pt.x&&p.at.y===pt.y);if(at.length===1)return at[0]!.id;}
 if(focus?.kind==='plot'&&/^(?:这块田|这片田|这块地|这块菜地|这块农田|这田|这里|这个|此处|田地|菜地|农田)$/.test(raw))return focus.value.id;
 const owned=/^(.+?)的(?:田地|菜地|农田|田|地)$/.exec(raw);
 if(owned){
  const ownerId=objectTarget(w,owned[1]!,'resident',focus);
  if(!ownerId)return null;
  const plots=w.plots.filter(p=>p.ownerId===ownerId);
  if(!plots.length)return null;
  if(focus?.kind==='plot'&&plots.some(p=>p.id===focus.value.id))return focus.value.id;
  if(plots.length===1)return plots[0]!.id;
  const pawOf=(id:string)=>{
   const sp=w.mvpSoil?.plots.find(s=>s.plotId===id);
   return sp?BigInt(sp.current.water):50n*1440000000000000n;
  };
  return [...plots].sort((a,b)=>{
   const cropDiff=Number(!!b.crop)-Number(!!a.crop);
   if(cropDiff)return cropDiff;
   const pa=pawOf(a.id),pb=pawOf(b.id);
   return pa<pb?-1:pa>pb?1:a.id.localeCompare(b.id);
  })[0]!.id;
 }
 if(/^(?:田地|菜地|农田)$/.test(raw)&&w.plots.length===1)return w.plots[0]!.id;
 return null;
}
function moveDestination(w:World,text:string,focus?:Focus):{at:Vec;targetId?:string}|null {
 const raw=text.trim();
 if(!raw)return null;
 const pt=coordinates(raw);
 if(pt)return {at:pt};
 const clean=raw.replace(/(?:身边|旁边|附近|门前|门口|那里|那儿|这里|这儿|这边|那边|处)$/,'').trim()||raw;
 const rId=objectTarget(w,clean,'resident',focus);
 if(rId){const r=w.residents.find(v=>v.id===rId);if(r&&r.status==='alive'&&r.residency!=='outside'&&!r.regionalLocation)return {at:residentOutdoorPosition(w,r),targetId:r.id};return null;}
 const bId=objectTarget(w,clean,'building',focus);
 if(bId){const b=w.buildings.find(v=>v.id===bId);if(b)return {at:{...b.door},targetId:b.id};}
 const pId=plotTarget(w,clean,focus);
 if(pId){const p=w.plots.find(v=>v.id===pId);if(p)return {at:{...p.at},targetId:p.id};}
 const sId=objectTarget(w,clean,'resource',focus);
 if(sId){const s=w.resources.find(v=>v.id===sId);if(s)return {at:{...s.at},targetId:s.id};}
 return null;
}
function objectTarget(w:World,text:string,kind:'resident'|'building'|'resource',focus?:Focus):string|null {
 const raw=text.trim(),name=kind==='resident'?raw.replace(/(?:的)?(?:随身库存|库存|背包|身上)$/,'').trim():raw;
 const all=kind==='resident'?w.residents:kind==='building'?w.buildings:w.resources;
 const original=all.filter(v=>v.id===raw||('name'in v&&v.name===raw));if(original.length)return original.length===1?original[0].id:null;
 const exact=all.filter(v=>v.id===name||('name'in v&&v.name===name));
 if(exact.length)return exact.length===1?exact[0].id:null;
 if(focus?.kind===kind&&focusReference(focus,name))return focus.value.id;
 const matches=kind==='building'&&/^(?:共屋|公屋|公共屋|灶堂)$/.test(name)?w.buildings.filter(publicHall):kind==='resource'?w.resources.filter(v=>resourceName(v)===name):[];
 return matches.length===1?matches[0].id:focus?.kind===kind&&matches.some(v=>v.id===focus.value.id)?focus.value.id:null;
}
function validateS3(value:unknown):ValleySpiritEffect|null{return normalizeValleySpiritEffect(value)??null;}
function directMessage(w:World,q:string,focus?:Focus):ValleySpiritEffect|null {
 const text=q.trim().replace(/^谷灵[，,：:]?\s*/,'').replace(/^(?:请|帮我)\s*/,'');
 const match=/^(?:告诉|通知)([^：:\n]{1,100})[：:]([\s\S]+)$/.exec(text)??/^(?:向|给)([^：:\n]{1,100}?)(?:发送消息|传达消息|传话|留言|说)[：:]([\s\S]+)$/.exec(text);
 if(!match||blockedDirective.test(match[1]))return null;
 const targetId=objectTarget(w,match[1],'resident',focus);
 return targetId?validateS3({type:'message.deliver',targetId,text:match[2].trim()}):null;
}
function directS3(w:World,q:string,focus?:Focus):ValleySpiritEffect|null {
 // A real addressed message carries the player's literal words. Its content
 // is data rather than a second command; the recipient still decides.
 const delivery=directMessage(w,q,focus);if(delivery)return delivery;
 if(!softBlocked.test(q)&&!autonomy.test(q)){
  const temple=w.map.suzhouGarden?.temple;
  const roamText=directiveText(q).replace(/^(?:现在|立刻|马上|此刻)[，,]?\s*/,'');
  if(/^(?:(?:停止|取消|结束|不再|解除)(?:跟随|陪伴|跟着)|(?:恢复|开始)?(?:自由|自主)?巡游(?:山谷)?|自由行动)$/.test(roamText))return validateS3({type:'spirit.roam',returnHome:false});
  const destination=/^(?:回到|返回|飞回|回|去)(.+?)(?:静息|休息)?吧?$/.exec(roamText)?.[1];
  if(destination&&(destination===temple?.name||/^(?:家|(?:山灵)?(?:石龛|神龛|龛))$/.test(destination))||roamText==='回去休息')
   return validateS3({type:'spirit.roam',returnHome:true});
  if(/^(?:过来|来这里|到这里|来此处|飞过来)(?:看看|看一看)?(?:吧|一下)?$/.test(roamText)){
   if(focus&&focus.kind!=='spirit'){
    const at=focus.kind==='resident'?residentOutdoorPosition(w,focus.value):focus.kind==='building'?{...focus.value.door}:{...focus.value.at};
    return validateS3({type:'spirit.move',at,targetId:focus.value.id});
   }
  }
  const visit=/^(?:去|飞去|过去|来)(?:看看|看一看)(.+?)(?:吧|一下)?$/.exec(roamText)??/^(?:去|飞去|过去|来)(.+?)(?:看看|看一看)(?:吧|一下)?$/.exec(roamText);
  if(visit&&!weatherWord.test(roamText)){
   const dest=moveDestination(w,visit[1]!,focus);
   if(dest)return validateS3({type:'spirit.move',at:dest.at,...(dest.targetId?{targetId:dest.targetId}:{})});
  }
 }
 if(blockedDirective.test(q)||autonomy.test(q))return null;
 const requested=explicitlyRequested(q),text=directiveText(q).replace(/^(?:现在|立刻|马上|此刻|今天)[，,]?\s*/,'');
 const assignLead=requested?'(?:把|将|设置|调整)?':'(?:把|将|设置|调整)';
 let m=/^(?:开启|启用|打开|允许)(?:谷灵的?)?(?:自主|自动|主动)守护(?:模式|山谷)?[：:]\s*(.+)$/.exec(text);
 if(m){const scope=parseGuardianScope(m[1]!);return scope?validateS3({type:'guardian.set',enabled:true,scope}):null;}
 m=/^(?:(?:把|将)?(?:自主|自动|主动)?守护范围(?:设为|设置为|调整为|调为|改为|改成)|(?:调整|设置|修改)(?:谷灵的?)?(?:自主|自动|主动)?守护范围)[：:\s]*(.+)$/.exec(text);
 if(m){const scope=parseGuardianScope(m[1]!);return scope?validateS3({type:'guardian.set',enabled:spiritGuardState(w)?.enabled??false,scope}):null;}
 if(/^(?:开启|启用|打开|允许)(?:谷灵的?)?(?:自主|自动|主动)守护(?:模式|山谷)?$/.test(text)||/^允许谷灵(?:自主|自动|主动)守护山谷$/.test(text))return validateS3({type:'guardian.set',enabled:true});
 if(/^(?:关闭|停止|停用|禁用|取消|撤销|撤回)(?:谷灵的?)?(?:自主|自动|主动)守护(?:模式)?$/.test(text))return validateS3({type:'guardian.set',enabled:false});
 if(/^(?:(?:暂停|停止)(?:世界|游戏)?(?:时间|时钟)|暂停世界|停表)$/.test(text)||requested&&/^(?:世界|游戏)(?:时间|时钟)(?:暂停|停住|停止|停表)$/.test(text))return validateS3({type:'clock.pause',paused:true});
 if(/^(?:(?:恢复|继续)(?:世界|游戏)?(?:时间|时钟|计时)|恢复世界|继续世界|解除停表)$/.test(text)||requested&&/^(?:世界|游戏)(?:时间|时钟)(?:恢复|继续运行)$/.test(text))return validateS3({type:'clock.pause',paused:false});
 m=new RegExp(`^(?:(?:推进|前进)(?:世界|游戏)?(?:时间|时钟)?|(?:让|把|将)${requested?'?':''}(?:世界|游戏)?(?:时间|时钟)(?:向前)?(?:推进|前进))(?:\\s*)(${numberText})(?:个)?(?:游戏)?分钟(?:(?:后|并)(暂停|停表|继续运行))?$`).exec(text);
 if(m)return validateS3({type:'clock.advance',minutes:readNumber(m[1]),pauseAtEnd:m[2]!=='继续运行'});
 m=new RegExp(`^(?:把|将|设置)?(?:每个游戏日|一个游戏日|游戏一天|游戏日长|一天)(?:的)?(?:现实耗时|实际耗时|现实时间)?(?:设为|设置为|调为|改为|为|使用|用|耗时)\\s*(${numberText})(?:现实|实际)?分钟(?:现实时间)?$`).exec(text);
 if(m&&/现实|实际/.test(text)&&(requested||/^(?:把|将|设置)/.test(text)||/设为|设置为|调为|改为/.test(text)))return validateS3({type:'clock.speed',realMinutesPerDay:readNumber(m[1])});
 m=/^(?:跟随|跟着|陪着|陪伴|陪|护持|随行)(.+?)(?:身边|旁边|附近|走走|逛逛|散步|一起走|同行)?(?:吧|一下)?$/.exec(text);
 if(m){const targetId=objectTarget(w,m[1]!,'resident',focus);return targetId?validateS3({type:'spirit.follow',targetId}):null;}
 if(/^(?:过来|来这里|到这里|来此处|飞过来|飞来这里|来到这里)(?:吧|一下)?$/.test(text)){
  if(focus&&focus.kind!=='spirit'){
   const at=focus.kind==='resident'?residentOutdoorPosition(w,focus.value):focus.kind==='building'?{...focus.value.door}:{...focus.value.at};
   return validateS3({type:'spirit.move',at,targetId:focus.value.id});
  }
  return null;
 }
 m=new RegExp(`^(?:去|来|到|飞去|飞到|飞往|前往|移到|移动到|飘到|飘去)${coordinateText}(?:处|位置|附近)?(?:吧|一下)?$`).exec(text);
 if(m)return validateS3({type:'spirit.move',at:{x:Number(m[1]),y:Number(m[2])}});
 m=/^(?:去|来|到|飞去|飞到|飞往|前往|移到|移动到|飘到|飘去)(.+?)(?:吧|一下)?$/.exec(text);
 if(m&&!weatherWord.test(text)&&!/(?:下雨|放晴|增加|移除|修复|拆除|新建|建造)/.test(text)){
  const dest=moveDestination(w,m[1]!,focus);
  if(dest)return validateS3({type:'spirit.move',at:dest.at,...(dest.targetId?{targetId:dest.targetId}:{})});
 }
 m=new RegExp(`^(?:给|为)(.+?)(?:浇水|润田|润泽|浇灌|补水|润润水|润一?下水?|润润)(?:\\s*(${numberText})(?:点|份|水分)?)?(?:吧|一下)?$`).exec(text)
  ??new RegExp(`^(?:润泽|浇灌|润田|润润|润一下|润一润)(.+?)(?:\\s*(${numberText})(?:点|份|水分)?)?(?:吧|一下)?$`).exec(text);
 if(m&&!ambiguousQuantity.test(q)){
  const targetId=plotTarget(w,m[1]!,focus),amount=m[2]?readNumber(m[2]):30;
  if(targetId&&amount!==null)return validateS3({type:'soil.water',targetId,amount});
 }
 m=new RegExp(`^${assignLead}(.+?)的?(?:每日|每天)(?:自然)?(?:恢复量|恢复|再生量|再生|补给量)${assignment}\\s*(${signedText})(?:份|个|单位)?$`).exec(text);
 if(m){const targetId=objectTarget(w,m[1],'resource',focus);return targetId?validateS3({type:'resource.regrowth',targetId,perDay:s3Value(m[2])}):null;}
 // The remaining complete grammars have no future/conditional form; do not
 // confuse a numeric relationship point (80点) with a clock-time suffix.
 m=new RegExp(`^${assignLead}(.+?)对(.+?)的?(${relationWord})${assignment}\\s*(${signedText})(?:点|分|/100)?(?:吧)?$`).exec(text);
 if(m){const fromId=objectTarget(w,m[1],'resident',focus),toId=objectTarget(w,m[2],'resident');return fromId&&toId&&fromId!==toId?validateS3({type:'resident.relationship',fromId,toId,field:relationFields[m[3]],value:s3Value(m[4])}):null;}
 m=new RegExp(`^${assignLead}(.+?)的?(${bodyWord})${assignment}\\s*(${signedText})(?:点|分|/100)?(?:吧)?$`).exec(text);
 if(m){const targetId=objectTarget(w,m[1],'resident',focus);return targetId?validateS3({type:'resident.body',targetId,field:bodyFields[m[2]],value:s3Value(m[3])}):null;}
 m=/^(?:完全治愈|治愈)(.+)$/.exec(text);if(m){const id=objectTarget(w,m[1],'resident',focus);return id?validateS3({type:'resident.body',targetId:id,field:'health',value:100}):null;}
 m=new RegExp(`^从${requested?'?':''}(.+?)(?:移除|销毁|删除|消除)\\s*(${numberText})\\s*(?:份|个|单位|颗)\\s*(.+)$`).exec(text);
 if(m&&!ambiguousQuantity.test(q)&&!nonCreationTransfer.test(q)){const item=itemFromText(m[3]),id=item?targetFor(w,m[1],item,focus):null,target=id?findFocus(w,id):undefined;return item&&id&&(target?.kind==='resident'||target?.kind==='resource')?validateS3({type:'resource.remove',targetId:id,item,amount:readNumber(m[2])}):null;}
 m=new RegExp(`^在${coordinateText}(?:处|位置)?(?:创造|生成|新建|新放置)(${numberText})(?:份|个|单位|颗)(.+)$`).exec(text);
 if(m&&!ambiguousQuantity.test(q)&&!unsupportedChange.test(q)){const item=itemFromText(m[4].replace(/(?:采集点|取用点)$/,''));return item?validateS3({type:'resource.place',at:{x:Number(m[1]),y:Number(m[2])},item,amount:readNumber(m[3])}):null;}
 m=new RegExp(`^(?:把|将)${requested?'?':''}${coordinateText}的?(?:地块|地形|地面)(?:改为|改成|设为|设置为|铺为|铺成)(${terrainWord})$`).exec(text);
 if(m)return validateS3({type:'land.set',at:{x:Number(m[1]),y:Number(m[2])},tile:terrainAliases[m[3]]});
 m=new RegExp(`^在${coordinateText}(?:处|位置)?(?:新建|建造|建)(?:一间|一座)?(${buildingWord})[，,]?(?:命名为|名为|叫做|名称为|名称[：:])([^，,。！!；;：:\\n]{1,30})$`).exec(text);
 if(m){return validateS3({type:'building.create',kind:buildingCreateAliases[m[3] as keyof typeof buildingCreateAliases],name:m[4],at:{x:Number(m[1]),y:Number(m[2])}});}
 m=new RegExp(`^(?:修复|修好)(.+?)(?:(?:到|至)(${signedText}))?$`).exec(text);
 if(m){const targetId=objectTarget(w,m[1],'building',focus);return targetId?validateS3({type:'building.repair',targetId,condition:m[2]?s3Value(m[2]):100}):null;}
 m=new RegExp(`^${assignLead}(.+?)的?(?:建筑)?(?:状况|耐久度|耐久|完好度)${assignment}\\s*(${signedText})(?:点|分|/100)?$`).exec(text);
 if(m){const targetId=objectTarget(w,m[1],'building',focus);return targetId?validateS3({type:'building.repair',targetId,condition:s3Value(m[2])}):null;}
 m=/^确认拆除(.+)$/.exec(text);
 if(m){const raw=framedText(q).replace(/^确认拆除/,''),matches=w.buildings.filter(b=>b.name===m![1]||b.name===raw);return matches.length===1?validateS3({type:'building.remove',targetId:matches[0].id}):null;}
 return null;
}
function localEffect(w:World,q:string,focus?:Focus):ValleySpiritEffect|null {
 if(blockedDirective.test(q)||autonomy.test(q)||unsupportedChange.test(q)||ambiguousQuantity.test(q))return null;
 const text=directiveText(q),requested=explicitlyRequested(q);
 const bare=/^(?:(?:现在|马上|立刻|此刻)[，,]?\s*)?(?:(?:放晴|停雨|停止下雨|天晴|云散了?)(?:吧|一下)?|(?:下雨|下点雨|降点雨)(?:吧|一下)|(?:下场雨|降场雨)(?:吧|一下)?)$/;
 if(!explicitDirective(q)&&!bare.test(text)&&!requested)return null;
 const weather=new RegExp(`^(?:(?:现在|今天|明天|明日|马上|立刻|此刻)[，,]?\\s*)?(?:(?:让|使)${requested?'?':''}(?:整个)?(?:山谷|全谷|全村)|(?:把)?(?:山谷(?:的)?)?天气(?:改成|调成|变成|变为|设为|设置为))?(?:开始)?(?:下雨|降雨|雨天|下(?:点|场)雨|降(?:点|场)雨|放晴|晴天|转晴|停雨|停止下雨|天晴|云散了?)(?:(?:持续|保持|下|为)?(?:[0-9一二三四五六七八九十百千零两〇半]+(?:个)?(?:小时|分钟|天)|一整天|全天|整日))?(?:吧|一下)?$`);
 if(weather.test(text))return weatherProposal(q);
 if(absoluteQuantity.test(q)||unsupportedResourceTiming.test(q))return null;
 const m=new RegExp(`^(?:(?:现在|立刻|马上|此刻|今天)[，,]?\\s*)?(?:给|为|往)(.+?)(?:增加|新增|添加|加上|加|补充|创造|生成|送|添|放置|放|带来|带)?\\s*(${numberText})\\s*(?:份|个|单位|颗)\\s*(.+)$`).exec(text);
 if(!m)return null;
 const [,target,raw,itemText]=m,item=itemFromText(itemText.trim())??itemFromText(itemText.trim().replace(/(?:吧|一下)$/,'')),amount=readNumber(raw);
 if(!item||amount===null||!Number.isSafeInteger(amount)||amount<1||amount>100)return null;
 const targetId=targetFor(w,target,item,focus);
 if(targetId){const focusTarget=findFocus(w,targetId);if(focusTarget?.kind==='resident'&&specificResidentLocation.test(q)||focusTarget?.kind==='building'&&specificBuildingInterior.test(q))return null;}
 return targetId?{type:'resource.create',item,amount,targetId}:null;
}
/** The only executable interpretation is a complete, independently matched
 * player utterance. A model proposal cannot itself acquire write authority. */
function parseExplicitEffect(w:World,q:string,focus?:Focus):ValleySpiritEffect|null{
 const expanded=directS3(w,q,focus),basic=localEffect(w,q,focus);
 if(expanded&&basic&&!isDeepStrictEqual(expanded,basic))return null;
 return expanded??basic;
}
function commandSuggestion(w:World,effect:ValleySpiritEffect,focus?:Focus):string|null{
 const name=(id:string,preferName:boolean)=>{
  const target=findFocus(w,id);
  return preferName&&(target?.kind==='resident'||target?.kind==='building')?target.value.name:id;
 };
 const command=(useName:boolean):string|null=>{
  const target=(id:string)=>name(id,useName);
  switch(effect.type){
   case 'weather.set':return `${effect.start==='tomorrow'?'明天':'现在'}让山谷${effect.condition==='rain'?'下雨':'放晴'}${effect.durationMinutes}分钟`;
   case 'resource.create':return `给${target(effect.targetId)}增加${effect.amount}份${itemLabels[effect.item]}`;
   case 'resource.remove':return `从${target(effect.targetId)}移除${effect.amount}份${itemLabels[effect.item]}`;
   case 'resource.place':return `在(${effect.at.x},${effect.at.y})生成${effect.amount}份${itemLabels[effect.item]}`;
   case 'resource.regrowth':return `把${target(effect.targetId)}每日自然再生量设为${effect.perDay}份`;
   case 'land.set':return `把(${effect.at.x},${effect.at.y})地块改为${terrainNames[effect.tile]}`;
   case 'building.create':return `在(${effect.at.x},${effect.at.y})新建${effect.kind==='home'?'住宅':'共屋'}，命名为${effect.name}`;
   case 'building.repair':return `修复${target(effect.targetId)}到${effect.condition}`;
   case 'resident.body':return `把${target(effect.targetId)}的${bodyLabels[effect.field]}设为${effect.value}`;
   case 'resident.relationship':return `把${target(effect.fromId)}对${target(effect.toId)}的${relationshipLabels[effect.field]}设为${effect.value}`;
   case 'clock.pause':return effect.paused?'暂停世界时间':'恢复世界时间';
   case 'clock.speed':return `把游戏一天设为${effect.realMinutesPerDay}现实分钟`;
   case 'clock.advance':return `推进世界时间${effect.minutes}分钟后${effect.pauseAtEnd?'暂停':'继续运行'}`;
   case 'soil.water':return `给${effect.targetId}润田${effect.amount}`;
   case 'spirit.move':return effect.targetId?`去${target(effect.targetId)}`:`去(${effect.at.x},${effect.at.y})`;
   case 'spirit.follow':return `跟随${target(effect.targetId)}`;
   case 'spirit.roam':return effect.returnHome?'回'+valleySpiritHomeName(w):'自由巡游';
   // Authorization, irreversible demolition, and literal delivered messages
   // have explicit local entry points; do not invent those player words.
   default:return null;
  }
 };
 for(const useName of [true,false]){
  const q=command(useName);
  if(q&&!sensitive(q)&&isDeepStrictEqual(parseExplicitEffect(w,q,focus),effect))return q;
 }
 return null;
}
function effectClarify(message:string):string {
 if(s3Topic.test(message))return '尚不能确定唯一世界操作、目标或参数。请明确对象、数值与方向；地图变更需明确坐标，发送消息需明确居民和原话，润田可说“给林禾的田浇水”，召唤谷灵可说“来林禾身边”或“跟随林禾”。可询问“你能做什么”查看例子。没有执行世界操作。';
 return /共屋|公屋|仓库|公仓/.test(message)?'请明确一处真实公共建筑、物品与数量；世界将核验能否在该处提供实际可取的资源。没有执行世界操作。':'请明确一个目标及数量（例如“给林禾增加10份浆果”或选择一处具体采集点）；天气可明确现在或明天。没有执行世界操作。';
}
const sensitive=(q:string)=>/(?:密钥|密码|私钥|访问令牌|authorization|bearer\s+|api[_ -]?key|\.env\b|(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{10,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|https?:\/\/|\/Users\/|\/home\/|\/root\/)/i.test(q);
type ModelFact={id:string;fact:FactAnswer};
function modelContext(w:World,q:string,focus:Focus|undefined,local:FactAnswer):{context:ValleySpiritModelContext;facts:ModelFact[]} {
 const facts:ModelFact[]=[];
 const add=(id:string,fact:FactAnswer)=>{if(facts.length<12&&fact.sources.length&&!sensitive(fact.answer)&&!fact.sources.some(sensitive)&&!facts.some(f=>f.fact.answer===fact.answer))facts.push({id,fact});};
 const items=mentionedItems(q),people=w.residents.filter(r=>q.includes(r.name)||q.includes(r.id)),buildings=w.buildings.filter(b=>q.includes(b.name)||q.includes(b.id));
 const directive=possibleDirective(q),peopleTopic=people.length||focus?.kind==='resident'||/居民|村民|谁|大家|饥饿|体力|健康|关系|好感|信任|矛盾|跟随|身边/.test(q);
 const resourceTopic=items.length||focus?.kind==='resource'||/资源|物资|库存|种台|采集点/.test(q),buildingTopic=buildings.length||focus?.kind==='building'||/房|建筑|住|仓|共屋|灶堂/.test(q);
 const plotTopic=focus?.kind==='plot'||/田|菜地|农田|浇水|润田|润泽|浇灌|土壤/.test(q);
 const eventTopic=/最近|为何|为什么|历史|事件|发生|日志/.test(q),weatherTopic=/天气|气候|雨|晴|温度|时刻|时间|几点|季节/.test(q);
 add('query',local);if(weatherTopic)add('weather',weatherAnswer(w));
 if(/时间|时钟|停表|游戏日|游戏一天/.test(q))add('clock',clockAnswer(w));
 if(guardianTopic.test(q))add('guardian',guardianAnswer(w));
 if(focus?.kind==='spirit'||/谷灵/.test(q)||namesSpiritHome(w,q))add('spirit',spiritAnswer(w,q,focus));
 if(/木作|木工|木架|长案|木棂/.test(q))add('woodcraft',woodcraftAnswer(w));
 const subjects=people.length?people:focus?.kind==='resident'?[focus.value]:w.residents.slice(0,6);
 if(!directive&&peopleTopic)for(const [i,r] of subjects.slice(0,6).entries())add(`resident-${i}`,residentAnswer(w,[r],q,items));
 if(!directive&&buildingTopic)add('buildings',buildingAnswer(w,buildings.length?buildings:focus?.kind==='building'?[focus.value]:w.buildings));
 if(!directive&&plotTopic)add('plots',plotAnswer(w,focus?.kind==='plot'?[focus.value]:w.plots));
 if(resourceTopic){add('resources',sourceAnswer(w,items,focus?.kind==='resource'?focus.value:undefined));add('public-stock',publicInventoryAnswer(w,items));}
 if(!directive&&eventTopic)add('events',eventAnswer(w,people));
 const targets:ValleySpiritModelContext['targets']=(directive?[
  ...(peopleTopic||resourceTopic||plotTopic?w.residents.filter(r=>r.status==='alive'&&r.residency!=='outside').slice(0,12).map(r=>({id:r.id,name:label(r.name),kind:'resident' as const})):[]),
  ...(buildingTopic||resourceTopic?w.buildings.slice(0,12).map(b=>({id:b.id,name:label(b.name)+(publicHall(b)?'（共屋/公屋）':''),kind:'building' as const,...(b.ownerId==='commons'?{items:['berry','fruit']}: {})})):[]),
  ...(resourceTopic?w.resources.filter(r=>!items.length||items.includes(resourceItem(r))).slice(0,32).map(r=>({id:r.id,name:`${resourceName(r)} ${pos(r.at)}`,kind:'resource' as const,item:resourceItem(r)})):[]),
  ...(plotTopic?w.plots.slice(0,16).map(p=>({id:p.id,name:`${personName(w,p.ownerId)}的田 ${pos(p.at)}`,kind:'plot' as const})):[]),
 ]:[]).filter(t=>!sensitive(t.id)&&!sensitive(t.name));
 const focusId=focus?(focus.kind==='spirit'?(focus.shrine?'valley-spirit-shrine':'valley-spirit'):focus.value.id):undefined;
 return {context:{question:q,atMinute:w.minute,map:{width:w.map.width,height:w.map.height},focusId:focusId&&!sensitive(focusId)?focusId:null,facts:facts.map(f=>({id:f.id,text:f.fact.answer.slice(0,1200)})),targets,items:directive&&resourceTopic?itemKeys.map(item=>({item,name:itemLabels[item]})):[]},facts};
}
function effectLocate(w:World,result:ValleySpiritEffectResult):ValleySpiritLocate|undefined {
 if(result.status==='rejected')return undefined;
 const event=result.eventId?w.events.find(e=>e.id===result.eventId):undefined;
 const eff=result.effect;
 if(!eff)return event?{at:event.place,kind:'tile',label:`位置 ${pos(event.place)}`}:undefined;
 if(eff.type==='spirit.move')return {at:eff.at,targetId:'valley-spirit',kind:'spirit',label:'谷灵'};
 if(eff.type==='spirit.follow')return {at:event?.place??projectValleySpiritBody(w).at,targetId:'valley-spirit',kind:'spirit',label:`谷灵 · 跟随${personName(w,eff.targetId)}`};
 if(eff.type==='spirit.roam'){
  return eff.returnHome?valleySpiritHomeLocate(w):{at:projectValleySpiritBody(w).at,targetId:'valley-spirit',kind:'spirit',label:'谷灵'};
 }
 if(eff.type==='soil.water'){
  const p=w.plots.find(v=>v.id===eff.targetId),at=event?.place??p?.at;
  return at?{at,targetId:eff.targetId,kind:'plot',label:`农田 ${pos(at)}`}:undefined;
 }
 if(eff.type==='weather.set'||eff.type.startsWith('clock.')||eff.type==='guardian.set'){
  if(!supportsValleySpiritEffects(w)&&!supportsFrontierSpirit(w))return undefined;
  const body=projectValleySpiritBody(w);
  return {at:body.at,targetId:'valley-spirit',kind:'spirit',label:'谷灵'};
 }
 if(eff.type==='resident.body'||eff.type==='message.deliver'){
  const r=w.residents.find(v=>v.id===eff.targetId),at=event?.place??(r?residentOutdoorPosition(w,r):undefined);
  return at?{at,targetId:eff.targetId,kind:'resident',label:personName(w,eff.targetId)}:undefined;
 }
 if(eff.type==='resident.relationship'){
  const r=w.residents.find(v=>v.id===eff.fromId),at=event?.place??(r?residentOutdoorPosition(w,r):undefined);
  return at?{at,targetId:eff.fromId,kind:'resident',label:personName(w,eff.fromId)}:undefined;
 }
 if(eff.type==='building.repair'){
  const b=w.buildings.find(v=>v.id===eff.targetId),at=b?.door??event?.place;
  return at?{at,targetId:eff.targetId,kind:'building',label:buildingName(w,eff.targetId)}:undefined;
 }
 if(eff.type==='building.create')return {at:eff.at,targetId:result.createdBuildingId,kind:'building',label:label(eff.name)};
 if(eff.type==='building.remove'||eff.type==='land.set')return event?{at:event.place,kind:'tile',label:`位置 ${pos(event.place)}`}:undefined;
 if(eff.type==='resource.place')return {at:eff.at,targetId:result.createdResourceId,kind:'resource',label:`${itemLabels[eff.item]}采集点`};
 if(eff.type==='resource.create'||eff.type==='resource.remove'||eff.type==='resource.regrowth'){
  if(result.createdResourceId&&event)return {at:event.place,targetId:result.createdResourceId,kind:'resource',label:`谷灵${itemLabels[eff.type==='resource.regrowth'?'berry':eff.item]}取用点`};
  const target=findFocus(w,eff.targetId);
  if(target?.kind==='resident')return {at:event?.place??residentOutdoorPosition(w,target.value),targetId:target.value.id,kind:'resident',label:label(target.value.name)};
  if(target?.kind==='building')return {at:event?.place??target.value.door,targetId:target.value.id,kind:'building',label:label(target.value.name)};
  if(target?.kind==='resource')return {at:event?.place??target.value.at,targetId:target.value.id,kind:'resource',label:resourceName(target.value)};
  return event?{at:event.place,kind:'tile',label:`位置 ${pos(event.place)}`}:undefined;
 }
 return event?{at:event.place,kind:'tile',label:`位置 ${pos(event.place)}`}:undefined;
}
function effectReply(result:ValleySpiritEffectResult,w:World,mode:ValleySpiritReply['mode'],conflict=false):ValleySpiritReply {
 const locate=effectLocate(w,result);
 const fact:FactAnswer={status:result.status==='rejected'?(conflict?'invalid':'unknown'):'answered',answer:(result.status==='duplicate'?'已读取原操作记录，未重复执行。':'')+result.message,sources:result.eventId?[result.eventId]:[],...(locate?{locate}:{})};
 return reply(fact,head(w),mode,result);
}
// Older read-only saves may not support new effects. Only a matching persisted
// receipt invokes the effect reader during a query; unrelated request IDs still
// get S1 facts. Actual commands always reach the world's effect validator.
function priorEffect(w:World,id:string,digest:string):ValleySpiritEffectResult|undefined {
 return w.events.some(e=>e.valleySpiritEffect?.commandId===id)?readValleySpiritEffect(w,id,digest):undefined;
}
const invalid=(answer:string)=>reply({status:'invalid',answer,sources:[]});
const unavailable=(answer:string)=>reply({status:'unavailable',answer,sources:[]});
const usableWorld=(w:World|undefined):w is World=>!!w&&!w.simulationOnly&&Number.isFinite(w.minute)&&w.minute>=0&&Number.isSafeInteger(w.revision)&&w.revision>=0;
type Request={worldId:string;message:string;focusId?:string;requestId?:string;digest:string};
function readRequest(input:unknown):Request|null {
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype)return null;
 const data=input as Record<string,unknown>,keys=Object.keys(data),id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=500;
 if(keys.length<2||keys.length>4||keys.some(k=>!['worldId','message','focusId','requestId'].includes(k))||!Object.hasOwn(data,'worldId')||!Object.hasOwn(data,'message')||!id(data.worldId)||typeof data.message!=='string'||Object.hasOwn(data,'focusId')&&!id(data.focusId)||Object.hasOwn(data,'requestId')&&(typeof data.requestId!=='string'||!/^[A-Za-z0-9._:-]{16,80}$/.test(data.requestId)))return null;
 const message=data.message.trim().normalize('NFC');if(!message||message.length>500)return null;
 const focusId=typeof data.focusId==='string'?data.focusId:undefined,requestId=typeof data.requestId==='string'?data.requestId:undefined;
 const digest=createHash('sha256').update(JSON.stringify([data.worldId,message,focusId??null])).digest('hex');
 return {worldId:data.worldId,message,focusId,requestId,digest};
}

/** No transport or store is owned here. The caller supplies shared account
 * completion and the existing transaction; this module never writes World. */
export function createValleySpiritDialogue(readWorld:()=>World|undefined,options:ValleySpiritDialogueOptions={}):(input:unknown)=>Promise<ValleySpiritReply> {
 const pending=new Map<string,{digest:string;promise:Promise<ValleySpiritReply>}>();
 const recent=new Map<string,{digest:string;answer:ValleySpiritReply}>();
 const receipt=(w:World,id:string,digest:string)=>options.readEffect?options.readEffect(id,digest):priorEffect(w,id,digest);
 let unkeyed=0;
 async function respond(request:Request,w:World,focus:Focus|undefined):Promise<ValleySpiritReply> {
  const {message,requestId,digest,worldId}=request,observed=head(w);
  const apply=(effect:ValleySpiritEffect,mode:ValleySpiritReply['mode']):ValleySpiritReply=>{
   if(!options.applyEffect)return reply(unknown('此入口尚未连接世界效果工具，没有执行世界操作。'),observed,mode);
   if(!requestId)return invalid('世界干预必须带有唯一请求标识，请重新发送。');
   const current=readWorld();if(!usableWorld(current)||current.id!==worldId)return unavailable('世界已切换或暂不可用，没有执行此操作。');
   const reused=receipt(current,requestId,digest);if(reused)return effectReply(reused,current,mode,reused.status==='rejected');
   if(effect.type==='weather.set'&&effect.start==='tomorrow'&&Math.floor(current.minute/1440)!==Math.floor(observed.minute/1440))return reply(unknown('世界已跨过一天，请重新确认“明天”指哪一天；没有执行。'),head(current),mode);
   try{
    const result=options.applyEffect(requestId,effect,digest),after=readWorld();
    if(!usableWorld(after)||after.id!==worldId)return unavailable('世界效果结果暂时无法核实，请使用同一请求标识重试。');
    const recorded=receipt(after,requestId,digest);
    if(recorded){
     if(recorded.status==='rejected')return effectReply(recorded,after,mode,true);
     if(!isDeepStrictEqual(recorded.effect,effect))return reply(unknown('已发现此请求的真实效果，但与本次解析不一致。请核对已记录的结果；没有重复执行。',...(recorded.eventId?[recorded.eventId]:[])),head(after),mode,recorded);
     if(result.commandId===requestId&&result.eventId===recorded.eventId&&(result.status==='applied'||result.status==='scheduled')){
      const status=effect.type==='clock.advance'||effect.type==='weather.set'&&effect.start==='tomorrow'?'scheduled':'applied';
      return effectReply({...recorded,status},after,mode);
     }
     return effectReply(recorded,after,mode);
    }
    if(result.commandId===requestId&&result.status==='rejected')return effectReply(result,after,mode);
    return unavailable('未查到此次操作的已提交记录，不能宣布成功。请使用同一请求标识重试。');
   }catch{
    const after=readWorld();if(usableWorld(after)&&after.id===worldId){const recorded=receipt(after,requestId,digest);if(recorded)return effectReply(recorded,after,mode,recorded.status==='rejected');}
    return unavailable('世界效果结果暂时无法核实。请使用同一请求标识重试，避免重复操作。');
   }
  };
  if(sensitive(message))return reply(unknown('请勿在山谷对话中输入现实账户、密钥或链接；这条消息没有外发或执行。'),observed);
  if(/^应允第\d+日巡山建言：/.test(message)){
   const item=projectValleySpiritCounsel(w)?.items.find(i=>i.suggestedCommand===message);
   if(!item)return reply(unknown('这条建言的日期、对象或现场情况已改变，请查看最新巡山建言。'),observed);
   const target=item.locate?.targetId;
   const effect=parseExplicitEffect(w,message.slice(message.indexOf('：')+1),target?findFocus(w,target):undefined);
   if(!effect||('targetId' in effect&&effect.targetId!==target))return reply(unknown('无法核实原建言所指的对象，请重新查看现场。'),observed);
   return apply(effect,'facts');
  }
  const direct=parseExplicitEffect(w,message,focus);if(direct)return apply(direct,'facts');
  if(guardianTopic.test(message)||/以后.{0,40}(?:食水|粮食|缺粮|缺水).{0,40}(?:帮助|帮|救助)/.test(message)){
   const fact=guardianAnswer(w);
   if(explicitDirective(message)||/以后|愿意|希望|开启|关闭|允许|停止|调整|设置|修改/.test(message)){
    fact.answer+='\n授权须玩家明确说“开启自主守护”（或“开启自主守护：健康、口渴、饥饿、设施、生态”），调整范围可说“调整守护范围：健康、设施”，撤回请说“关闭自主守护”。这次查询没有更改授权。';
    fact.suggestedCommand=/关闭|停止|取消/.test(message)?'关闭自主守护':'开启自主守护';
   }
   return reply(fact,observed);
  }
  if(!blockedDirective.test(message)){
   const demolition=/^(?:确认)?拆除(.+)$/.exec(directiveText(message));
   if(demolition){const id=objectTarget(w,demolition[1],'building',focus),b=w.buildings.find(v=>v.id===id);
    return reply(b?{...unknown(`拆除只允许没有住户、占用或依赖的神力新增建筑，结果不能自动撤回。如确定要拆除${label(b.name)}，请输入“确认拆除${label(b.name)}”。本次没有拆除。`),suggestedCommand:`确认拆除${label(b.name)}`,locate:{at:b.door,targetId:b.id,kind:'building',label:label(b.name)}}:unknown('需要唯一真实建筑的完整名称；仅允许拆除安全空置的神力新增建筑。本次没有拆除。'),observed);
   }
  }
  const directive=possibleDirective(message);
  if(directive&&autonomy.test(message))return reply(unknown('谷灵不能替居民作出选择、同意或行动；此请求没有执行。'),observed);
  if(directive&&unsupportedChange.test(message)&&!(removalWord.test(message)&&!nonCreationTransfer.test(message)&&s3Topic.test(message)))return reply(unknown('这类转移、交易、取消安排或不明确的减损指令尚不能执行。要销毁实际物资，可明确说“从林禾移除10份浆果”；取消自主守护请说“关闭自主守护”。这条请求没有执行。'),observed);
  if(directive&&weatherWord.test(message)&&unsupportedWeatherTiming.test(message))return reply(unknown('目前天气工具只支持现在开始或明天零点开始；具体钟点、延后或不确定的时段尚不支持。请改为明确的现在/明天指令。没有安排天气。'),observed);
  if(directive&&!s3Topic.test(message)&&ambiguousQuantity.test(message))return reply(unknown('请给出唯一明确的整数数量或持续分钟数；这条请求没有执行。'),observed);
  if(directive&&!s3Topic.test(message)&&!weatherWord.test(message)&&mentionedItems(message).length&&(absoluteQuantity.test(message)||unsupportedResourceTiming.test(message)))return reply(unknown('目前资源工具只支持立即净新增明确数量，不支持设定目标总库存或未来发放；请明确现在要额外生成多少。没有执行。'),observed);
  if(directive&&options.applyEffect&&!requestId)return invalid('世界干预必须带有唯一请求标识，请重新发送。');
  const hypothetical=/如果|假如|假设|假若|万一|会怎样|会不会/.test(message)&&interventionWord.test(message);
  const factual=hypothetical?unknown('目前只能核对现有世界事实，不能确定假设情景会发生什么；没有执行世界操作。'):understand(w,message,focus);
  if(!options.complete)return reply(directive?unknown(effectClarify(message)):factual,observed);
  if(!directive&&factual.status==='answered'&&!factual.sources.length)return reply(factual,observed);
  // Materialize the bounded game-only projection and head before awaiting.
  const {context,facts}=modelContext(w,message,focus,factual);
  if(!directive&&!facts.length)return reply(factual,observed);
  let interpreted=null;try{interpreted=parseValleySpiritModelReply(await options.complete(valleySpiritModelMessages(context)));}catch{}
  if(interpreted?.kind==='effect'){
   const current=readWorld();
   if(directive&&usableWorld(current)&&current.id===worldId){
    const currentFocus=request.focusId?findFocus(current,request.focusId):undefined;
    const proposed=commandSuggestion(current,interpreted.effect,currentFocus);
    if(proposed)return reply({...unknown(`我理解你可能希望执行这项操作：${proposed}。这次没有改变世界。如果确实如此，请直接发送「${proposed}」，我会核验当时的世界状态并执行。`),suggestedCommand:proposed},head(current),'model');
   }
   return reply(directive?unknown(effectClarify(message)):factual,observed);
  }
  if(interpreted?.kind==='facts'&&!sensitive(interpreted.answer)){
   const selected=interpreted.factIds.map(id=>facts.find(f=>f.id===id));
   if(selected.every((f):f is ModelFact=>!!f)){
    const evidence=selected.map(f=>f.fact.answer.slice(0,650)).join('\n');
    const locate=selected.find(f=>f.fact.locate)?.fact.locate;
    return reply({status:!directive&&factual.status==='answered'&&selected.some(f=>f.fact.status==='answered')&&!/为什么|为何|原因|动机/.test(message)?'answered':'unknown',answer:`模型解读（未改变世界）：${interpreted.answer}\n\n可核对的事实：\n${evidence}`,sources:selected.flatMap(f=>f.fact.sources),...(locate?{locate}:{})},observed,'model');
   }
  }
  return reply(directive?unknown(effectClarify(message)):factual,observed);
 }
 return async input=>{
  try{
   const request=readRequest(input);if(!request)return invalid('请求格式不正确；消息需1至500字，标识需合法。');
   const w=readWorld();if(!usableWorld(w))return unavailable('当前世界事实暂不可用，请稍后再试。');
   if(w.id!==request.worldId)return invalid('世界已切换，或当前世界与请求不一致。');
   const {requestId,digest}=request;
   if(requestId){
    const committed=receipt(w,requestId,digest);if(committed)return effectReply(committed,w,'facts',committed.status==='rejected');
    const done=recent.get(requestId);if(done)return done.digest===digest?done.answer:invalid('此请求标识已绑定不同消息。');
    const running=pending.get(requestId);if(running)return running.digest===digest?running.promise:invalid('此请求标识已绑定不同消息。');
   }
   const focus=request.focusId?findFocus(w,request.focusId):undefined;
   if(request.focusId&&!focus)return invalid('当前世界中没有这个观察对象。');
   if(pending.size+unkeyed>=32)return unavailable('谷灵当前有过多未完成的查询，请稍后使用同一请求标识重试。');
   if(!requestId){unkeyed++;try{return await respond(request,w,focus);}finally{unkeyed--;}}
   const promise=respond(request,w,focus);pending.set(requestId,{digest,promise});
   try{const answer=await promise;if(answer.status!=='unavailable'){if(recent.size>=128)recent.delete(recent.keys().next().value!);recent.set(requestId,{digest,answer});}return answer;}
   finally{pending.delete(requestId);}
  }catch{return unavailable('当前事实读取或命令处理失败；请按原请求标识重试。');}
 };
}
