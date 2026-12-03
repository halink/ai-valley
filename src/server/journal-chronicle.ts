import {createHash} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {itemLabels} from '../shared/items.js';
import {CULTIVARS} from '../shared/mvp-agriculture.js';
import {MVP_HALL} from '../shared/mvp-hamlet.js';
import {BASIN_FIELD,BASIN_FIELD_AT} from '../shared/basin-farm.js';
import {MVP_BASIN_V1_CATALOG} from '../shared/mvp-basin.js';
import {readMvpMealFact} from '../shared/mvp-meals.js';
import {readSpeechText} from '../shared/speech-tone.js';
import type {World,WorldEvent} from '../shared/types.js';
import {mvpCookYield,validMvpDishName} from '../world/mvp-pantry.js';
import {isMvpWoodcraftFixtureId} from '../world/mvp-woodcraft.js';
import {DAY} from '../world/time.js';

const PATH='/ai-town/api/journal';
const PAGE=30, GROUP=12, RECENT=180;
const RULE_GREETING='〔规则示例问候〕';
const categories=['all','cooking','work','social','life','routine'] as const;
type Category=typeof categories[number];
type Scope='archive'|'recent';
type Query={worldId:string;day?:number;person?:string;category:Category;cursor?:string};
type Anchor=number|[first:string,last:string];
type Cursor={v:1;key:string;head:Anchor;offset:number};
type JournalSite={kind:'linkedBasinField';version:1;at:typeof BASIN_FIELD_AT};
type JournalRecord={id:string;day:number;time:string;category:string;line:string;original:string;featured:boolean;count:number;site?:JournalSite};
export type JournalHighlightKind='dish'|'woodcraft'|'miracle_witness'|'harvest'|'relationship'|'life';
export interface JournalHighlight {
 id:string;
 time:string;
 kind:JournalHighlightKind;
 badge:string;
 line:string;
 original:string;
 category:string;
 site?:JournalSite;
}
type Entry=JournalRecord&{section:Exclude<Category,'all'>;fold?:{key:string;summary:string;quantity?:number};highlight?:{kind:JournalHighlightKind;badge:string}};

/** Reads the existing event ledger. Neither snapshots nor journals mutate it. */
export interface JournalArchive {
 journalBounds(worldId:string):{oldestMinute:number|null;head:number};
 journalDay(worldId:string,from:number,to:number,head:number):Iterable<WorldEvent>;
}

class JournalQueryError extends Error {
 constructor(message:string,readonly status=400){super(message);}
}
const dayOf=(minute:number)=>Math.floor(minute/DAY)+1;
const clock=(minute:number)=>String(Math.floor(minute%DAY/60)).padStart(2,'0')+':'+String(Math.floor(minute%60)).padStart(2,'0');
const validMinute=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=Number.MAX_SAFE_INTEGER;
const identity=(value:unknown):value is string=>typeof value==='string'&&/^[\w.:-]{1,180}$/.test(value);
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
function textLimit(value:string,limit:number){const chars=Array.from(value);return chars.length>limit?chars.slice(0,limit-1).join('')+'…':value;}
export function publicJournalText(value:unknown,limit=360):string {
 if(typeof value!=='string')return '';
 // Text displayed by the journal is ordinary player-visible prose. Keep the
 // service's credentials, URLs and filesystem paths out even if a resident
 // accidentally quotes them in speech or their own notes.
 return textLimit(value.slice(0,4096)
  .replace(/〔规则示例(?:问候|话题|发言|看法|打算|回顾|追思|题词|图纸)〕\s*/g,'')
  .replace(/-----BEGIN [A-Z0-9 ]{0,48}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,48}PRIVATE KEY-----|$)/gi,'〔已隐去〕')
  .replace(/<!--[\s\S]*?-->|[\p{Cc}\p{Cf}]/gu,' ')
  .replace(/\b(?:Bearer\s+[^\s“”]+|(?:sk-|xai-|glpat-|github_pat_|gh[pousr]_|xox[baprs]-|AIza|[rs]k_(?:live|test)_)[A-Za-z0-9_-]{8,}|(?:AKIA|ASIA)[A-Z0-9]{16}|[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{16,})/gi,'〔已隐去〕')
  .replace(/(?:\b(?:[\w-]+[_-])?(?:api[_ -]?key|access[_ -]?token|password|secret|authorization)\b|密钥|口令|密码|令牌)\s*[:=：]\s*[^\s，。；“”]+/gi,'〔已隐去〕')
  .replace(/(?:https?:\/\/|file:\/\/|\/(?:Users|home|private|tmp|var|etc|srv|opt|workspace)\/|[A-Z]:\\(?:Users|Windows|Program Files)\\)[^\s，。；“”]+/gi,'〔已隐去〕')
  .replace(/\b[A-Za-z0-9_.%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:[\w-]+\.)+(?:local|lan|internal|localhost|corp|intranet)\b/gi,'〔已隐去〕')
  .replace(/\s+/g,' ').trim(),limit);
}
const itemNames=new Set(Object.values(itemLabels));
const lifeLabels:Partial<Record<WorldEvent['kind'],string>>={arrival:'来访',departure:'离谷',birth:'诞生',death:'离世',burial:'安葬',care:'照护',hazard:'险情'};
const workLabels:Partial<Record<WorldEvent['kind'],string>>={production:'劳作',construction:'营建',education:'学堂',duty:'值守'};
const basinFieldLabels={inspect:'勘田',claim:'田权',sow:'播种',irrigate:'浇灌',reap:'收成'} as const;
const inHall=(e:WorldEvent)=>e.roomId===MVP_HALL&&!!e.roomAt&&Number.isInteger(e.roomAt.x)&&e.roomAt.x>=1&&Number.isInteger(e.roomAt.y)&&e.roomAt.y>=4;
const eatenItem=(text:string)=>{const item=/^吃了一份([^。]+)。$/.exec(text)?.[1];return item&&itemNames.has(item)?item:null;};

function projectEvent(e:WorldEvent,day:number,names:Map<string,string>,linkedBasin:World['mvpBasin']):Entry|null {
 if(!e||!identity(e.id)||!validMinute(e.at)||dayOf(e.at)!==day||!Array.isArray(e.actors)||e.observerOnly||e.audit||
    e.kind==='system'||e.valleySpiritEffect||e.decisionProtection)return null;
 const actor=e.actors[0],name=names.get(actor),subject=name||'一位居民';
 const traced=(e.dishUses??[]).filter(u=>validMvpDishName(u.origin?.name)&&Number.isInteger(u.quantity)&&u.quantity>0).map(u=>`${names.get(u.toId)??'居民'}${u.operation==='ate'?'吃了':'收到了'}${u.quantity}份「${publicJournalText(u.origin.name)}」，由${names.get(u.origin.cookId)??'居民'}在第${Math.floor(u.origin.at/1440)+1}天 ${clock(u.origin.at)}做成。`);
 const row=(section:Entry['section'],category:string,line:string,original:string,featured:boolean,fold?:Entry['fold'],highlight?:Entry['highlight']):Entry=>
  ({id:digest(e.id),day,time:clock(e.at),category,line:textLimit(line,108),original:traced.length&&!original.includes('做成。')?original+"\n\n"+traced.join("\n"):original,featured,count:1,section,fold,highlight});
 if(e.miracleWitness!==undefined){
  const w=e.miracleWitness;
  if(!w||typeof w!=='object'||!identity(w.sourceEventId)||typeof w.effectType!=='string'||!w.effectType||
   (w.origin!=='player'&&w.origin!=='guardian')||!Array.isArray(w.witnessIds)||!w.witnessIds.length||typeof w.summary!=='string')return null;
  const summary=publicJournalText(w.summary);
  if(!summary)return null;
  const witnessNames=w.witnessIds.slice(0,4).map(id=>names.get(id)||'居民').join('、')+(w.witnessIds.length>4?'等':'');
  const line=`${witnessNames}目击：${summary}`;
  const original=`${witnessNames}在(${w.at.x},${w.at.y})附近亲眼目击神迹：${summary}。\n\n目击者仅获得真实见闻记忆，后续行动仍由本人自主决定。`;
  return row('life','目击神迹',line,original,true,undefined,{kind:'miracle_witness',badge:'神迹'});
 }
 if(e.basinWork!==undefined){
  const b=e.basinWork;
  if(!b||b.sourceId!=='tree-370-260'||b.at?.x!==369||b.at.y!==260||!['survey','gather'].includes(b.operation)||
   e.actors.length!==1||!e.witnesses?.includes(actor)||e.regionalLocation?.routeId!=='mvp-basin:south-wood@1'||
   !Number.isSafeInteger(b.quantity)||b.quantity<0||b.quantity>2||!Number.isSafeInteger(b.remaining)||b.remaining<0||b.remaining>9)return null;
  const line=b.operation==='survey'?subject+'勘察了南口林缘':subject+'在南口林缘采得 '+b.quantity+' 份木材';
  return row('work',b.operation==='survey'?'勘察':'采木',line,line+'。本人在流域 (369,260) 见到树木还剩 '+b.remaining+' 份。',true);
 }
 if(e.basinField!==undefined){
  const b=e.basinField;
  if(!b||b.plotId!==BASIN_FIELD||!Object.hasOwn(basinFieldLabels,b.operation)||typeof b.ok!=='boolean'||!name||e.actors.length!==1||!e.witnesses?.includes(actor))return null;
  const produces=b.ok&&(b.operation==='sow'||b.operation==='reap');
  if(e.kind!==(produces?'production':'action'))return null;
  const original=publicJournalText(e.text);
  if(!original)return null;
  const harvest=b.ok&&b.operation==='reap';
  const entry=row('work',basinFieldLabels[b.operation],original,original,b.operation!=='irrigate',undefined,harvest?{kind:'harvest',badge:'丰收'}:undefined);
  if(linkedBasin?.version===1&&linkedBasin.catalog===MVP_BASIN_V1_CATALOG&&e.at>=linkedBasin.openedAt&&e.regionalLocation?.routeId===BASIN_FIELD&&b.at?.x===BASIN_FIELD_AT.x&&b.at?.y===BASIN_FIELD_AT.y){
   entry.site={kind:'linkedBasinField',version:1,at:{...b.at}};
  }
  return entry;
 }
 if(e.mvpWoodcraft!==undefined){
  const wc=e.mvpWoodcraft;
  if(e.kind!=='production'||e.actors.length!==1||!wc||!isMvpWoodcraftFixtureId(wc.fixtureId)||
   typeof wc.fixtureName!=='string'||!Number.isSafeInteger(wc.woodUsed)||wc.woodUsed<1||
   !Number.isFinite(wc.before)||!Number.isFinite(wc.after)||wc.after<wc.before)return null;
  const fixtureName=publicJournalText(wc.fixtureName);
  if(!fixtureName)return null;
  const line=`「${fixtureName}」 · ${subject}木作修缮（${Math.round(wc.before)}→${Math.round(wc.after)}）`;
  const original=`${subject}在山居灶堂木作台用 ${wc.woodUsed} 份木材修缮了「${fixtureName}」，完好度由 ${Math.round(wc.before)} 提升至 ${Math.round(wc.after)}。`;
  return row('work','木作',line,original,true,undefined,{kind:'woodcraft',badge:'木作'});
 }
 if(e.mvpDish!==undefined){
  const d=e.mvpDish;
  if(e.kind!=='production'||e.actors.length!==1||!d||!validMvpDishName(d.name)||d.servings<=0||d.servings!==mvpCookYield(d.ingredients))return null;
  const dishName=publicJournalText(d.name);
  const ingredients=Object.entries(d.ingredients).map(([key,count])=>`${itemLabels[key as keyof typeof itemLabels]} × ${count}`).join('、');
  return row('cooking','烹饪',`「${dishName}」 · ${subject}烹制${d.servings}份`,`${subject}在灶堂烹制了「${dishName}」，共${d.servings}份。\n\n实际用料：${ingredients}`,true,undefined,{kind:'dish',badge:'佳肴'});
 }
 if(e.dishBatch){
  const {origin,quantity}=e.dishBatch;
  if(e.kind!=='production'||e.actors.length!==1||origin?.eventId!==e.id||origin.cookId!==actor||
     origin.at!==e.at||!validMvpDishName(origin.name)||!Number.isSafeInteger(quantity)||quantity<=0)return null;
  const line=`「${publicJournalText(origin.name)}」 · ${subject}烹制${quantity}份`;
  return row('cooking','烹饪',line,publicJournalText(e.text)||line,true,undefined,{kind:'dish',badge:'佳肴'});
 }
 if(e.dishUses?.length&&traced.length&&e.kind==='action'&&e.dishUses.every(u=>u.operation==='ate')){
  const portion=e.dishUses[0];
  if(e.mvpHall?.kind==='ateAtTable'&&inHall(e)&&name&&e.actors.length===1&&e.dishUses.length===1&&
     portion.fromId===actor&&portion.toId===actor&&portion.quantity===1){
   const line=`${name}在灶堂桌边吃了一份「${publicJournalText(portion.origin.name)}」。`;
   return row('routine','进食',line,line+'\n\n'+publicJournalText(e.text),false);
  }
  return row('life','饮食',traced[0],publicJournalText(e.text),false);
 }
 if(e.dishUses?.length&&traced.length&&e.kind==='trade')return row('social','往来',traced[0],publicJournalText(e.text),true);
 const meal=readMvpMealFact(e.mvpMeal);
 if(meal?.kind==='cooked'&&e.kind==='production'&&e.actors.length===1){
  const crop=CULTIVARS[meal.cultivar].name;
  return row('cooking','烹饪',`${subject}做了${meal.meal}份餐食`,`${subject}用${meal.roots}份${crop}和${meal.water}份清水烹制了${meal.meal}份餐食。`,true,undefined,{kind:'dish',badge:'佳肴'});
 }
 const text=publicJournalText(e.text);
 const suffix=name&&text.startsWith(name)?text.slice(name.length):'';
 if(e.mvpHall!==undefined){
  // Only a newly completed, physically anchored seat action is a table fact.
  // A resident merely in the room, walking to a seat, or waiting for a reply
  // does not count. Legacy generic eating records stay generic.
  if(e.kind!=='action'||e.actors.length!==1||!name||!inHall(e))return null;
  if(e.mvpHall?.kind==='sat'&&suffix==='在灶堂坐了一会儿。')
   return row('routine','歇坐',text,text,false,{key:`hall-sat:${actor}`,summary:`${name}在灶堂歇坐`});
  if(e.mvpHall?.kind==='ateAtTable'){
   const item=eatenItem(suffix);
   if(item){const line=`${name}在灶堂桌边吃了一份${item}。`;
    return row('routine','进食',line,line,false,{key:`hall-eat:${actor}:${item}`,summary:`${name}在灶堂食用${item}`,quantity:1});}
  }
  return null;
 }
 if(e.kind==='conversation'&&name){
  const rawSpeech=publicJournalText(readSpeechText(e.speechText)),example=rawSpeech.startsWith(RULE_GREETING);
  const speech=example?rawSpeech.slice(RULE_GREETING.length).trim():rawSpeech;
  const target=names.get(e.actors[1]);
  const hall=inHall(e)&&e.actors.length===2&&typeof e.conversationId==='string'&&e.conversationId.startsWith('conversation-');
  if(speech)return row('social',example?'问候':'交谈',`${name}：${speech}`,`${name}${hall?'在灶堂':''}${target?'对'+target:''}说：“${speech}”`,!example);
  // Older saves may lack the structured speech field. Only recorded lines
  // attributed to that resident are displayed as legacy dialogue.
  if(text.startsWith(name+'：')&&text.length>name.length+1)return row('social','交谈',text,text,true);
  return null;
 }
 if(e.kind==='relationship'&&e.interpretation!==undefined){
  const i=e.interpretation,view=i&&(publicJournalText(i.text)||(/形成自己的理解：“([\s\S]+)”。这是个人看法/.exec(text)?.[1]??''));
  if(!name||!view||i.observerId!==actor)return null;
  const target=names.get(i.targetId);
  return row('social','个人看法',`${name}谈起${target||'一位居民'}`,`${name}的看法：“${view}”\n\n这是居民个人的理解，不代表对方的感受。`,false);
 }
 if(!text)return null;
 if(Object.hasOwn(lifeLabels,e.kind)||e.populationChange||e.relationshipEnd){
  const isRelMilestone=e.populationChange==='dating'||e.populationChange==='marriage';
  return row('life',lifeLabels[e.kind]??'人生',text,text,true,undefined,isRelMilestone?{kind:'relationship',badge:'情谊'}:{kind:'life',badge:lifeLabels[e.kind]??'大事'});
 }
 if(e.kind==='relationship'){
  if(text.includes('形成自己的理解：“'))return row('social','个人看法',`${subject}记下一则看法`,`${text}\n\n这是居民个人的理解，不代表事实。`,false);
  return row('social','往来',text,text,true,undefined,{kind:'relationship',badge:'情谊'});
 }
 if(e.kind==='trade')return row('social','交换',text,text,true);
 if((e.kind==='action'||e.kind==='production')&&suffix){
  // Match only completed legacy engine messages, never intentions or an
  // unstructured claim of the ingredients for an unnamed old dish.
  if(/^在灶堂用[^。“”]{1,320}烹制了\d+份餐食。$|^在厨房做好\s*\d+\s*份餐食。$/.test(suffix))
   return row('cooking','烹饪',text,text,true,undefined,{kind:'dish',badge:'佳肴'});
  if(/^收获了\s*\d+\s*份[^。]+。$/.test(suffix))
   return row('work','农事',text,text,true,undefined,{kind:'harvest',badge:'丰收'});
  if(/^播下了芜菁种子。$|^在灶堂种台用本人\d+份芜菁完成留种，得到\d+份种子。$/.test(suffix))
   return row('work','农事',text,text,true);
  if(/^在灶堂种台领取\d+份芜菁种子，有限种源余\d+份。$/.test(suffix))
   return row('work','领种',text,text,true);
  if(/^在灶堂食材柜领取了[^。]+。$/.test(suffix))return row('routine','领用',text,text,false);
 }
 if(e.soilWater||e.agriculture||/^为田里的[^。]+浇了水。$/.test(suffix)){
  if(e.soilWater||/^为田里的[^。]+浇了水。$/.test(suffix))
   return row('work','浇灌',text,text,false,{key:`water-plot:${actor}`,summary:`${subject}浇了田`});
  const isHarvest=e.agriculture?.operation==='harvest';
  return row('work','农事',text,text,true,undefined,isHarvest?{kind:'harvest',badge:'丰收'}:undefined);
 }
 if(Object.hasOwn(workLabels,e.kind))return row('work',workLabels[e.kind]!,text,text,true);
 if(e.kind!=='action'||!suffix)return null;
 if(/^为自己写下目标：“|^对自己先前的目标作了回顾：“/.test(suffix)){
  const view=/^[^“]*“([\s\S]+)”[，；]/.exec(suffix)?.[1];
  if(view)return row('routine','自述',`${name}${suffix.startsWith('为自己')?'记下目标':'回顾目标'}`,`${name}写道：“${view}”\n\n这是居民自述，并不表示事情已完成。`,false);
 }
 if(/^自行饮用1份随身清水，库存实际扣减1份，口渴从\d+(?:\.\d+)?降至\d+(?:\.\d+)?；MVP未启用缺水伤害。$/.test(suffix)){
  const line=`${name}喝了一份随身的清水。`;
  return row('routine','饮水',line,line,false,{key:`drink:${actor}`,summary:`${name}饮水`,quantity:1});
 }
 const food=eatenItem(suffix);
 if(food)return row('routine','进食',text,text,false,{key:`eat:${actor}:${food}`,summary:`${name}食用${food}`,quantity:1});
 const gather=/^采集了\s*(\d{1,9})\s*份([^。]+)。$/.exec(suffix);
 if(gather&&Number(gather[1])>0&&itemNames.has(gather[2]))
  return row('routine','采集',text,text,false,{key:`gather:${actor}:${gather[2]}`,summary:`${name}采集${gather[2]}`,quantity:Number(gather[1])});
 // Unrecognized action text includes old model faults and internal plans.
 // Do not guess at them or publish a raw historic diagnostic.
 return null;
}

const HIGHLIGHT_PRIORITY:readonly JournalHighlightKind[]=['miracle_witness','woodcraft','dish','harvest','relationship','life'];

function selectHighlights(entries:Entry[]):JournalHighlight[] {
 const candidates=entries.filter((e):e is Entry&{highlight:NonNullable<Entry['highlight']>}=>!!e.highlight);
 if(!candidates.length)return [];
 const picked:JournalHighlight[]=[],usedIds=new Set<string>();
 const take=(entry:Entry&{highlight:NonNullable<Entry['highlight']>})=>{
  if(picked.length>=4||usedIds.has(entry.id))return;
  usedIds.add(entry.id);
  picked.push({id:entry.id,time:entry.time,kind:entry.highlight.kind,badge:entry.highlight.badge,line:entry.line,original:entry.original,category:entry.category,...(entry.site?{site:entry.site}:{})});
 };
 // First pass: pick the latest highlight of each distinct kind in story priority order
 for(const kind of HIGHLIGHT_PRIORITY){
  const match=candidates.find(c=>c.highlight.kind===kind);
  if(match)take(match);
 }
 // Second pass: fill up to 4 notable moments chronologically (newest first)
 for(const entry of candidates){
  if(picked.length>=4)break;
  take(entry);
 }
 return picked;
}

function recordsAndHighlightsFor(events:Iterable<WorldEvent>,world:World,day:number,query:Query):{records:JournalRecord[];highlights:JournalHighlight[]} {
 const names=new Map(world.residents.map(r=>[r.id,publicJournalText(r.name)]));
 const records:Entry[]=[],chunks=new Map<string,{rows:Entry[];position:number}>();
 for(const e of events){
  if(!validMinute(e?.at)||e.at>world.minute)continue;
  if(query.person){
   const matchesActor=Array.isArray(e.actors)&&e.actors.includes(query.person);
   const matchesTarget=e.interpretation?.targetId===query.person;
   const matchesWitness=Array.isArray(e.miracleWitness?.witnessIds)&&e.miracleWitness.witnessIds.includes(query.person);
   if(!matchesActor&&!matchesTarget&&!matchesWitness)continue;
  }
  const row=projectEvent(e,day,names,world.mvpBasin);
  if(!row)continue;
  if(query.category!=='all'&&query.category!==row.section)continue;
  const fold=row.fold;
  if(!fold){records.push(row);continue;}
  let chunk=chunks.get(fold.key);
  if(!chunk||chunk.rows.length===GROUP){chunk={rows:[],position:records.length};chunks.set(fold.key,chunk);records.push(row);}
  chunk.rows.push(row);
  const count=chunk.rows.length;
  if(count>=2){
   const first=chunk.rows[0];
   const quantity=fold.quantity===undefined?null:chunk.rows.reduce((sum,item)=>sum+(item.fold?.quantity??0),0);
   records[chunk.position]={...first,count,line:textLimit(`${fold.summary} · ${count}次${quantity===null?'':`，共${quantity}份`}`,108),
    original:chunk.rows.map(item=>`${item.time}  ${item.original}`).join('\n')};
  }
 }
 // The archive yields newest first. Stable partition preserves chronology
 // within both important and ordinary entries and avoids hiding old work.
 const finalRecords=[...records.filter(row=>row.featured),...records.filter(row=>!row.featured)].map(({section,fold,highlight,...record})=>record);
 return {records:finalRecords,highlights:selectHighlights(records)};
}

function parseQuery(raw:string):Query {
 if(raw.length>1600)throw new JournalQueryError('invalid_journal_query');
 const params=new URLSearchParams(raw),allowed=new Set(['worldId','day','person','category','cursor']);
 for(const [key] of params)if(!allowed.has(key)||params.getAll(key).length!==1)throw new JournalQueryError('invalid_journal_query');
 const worldId=params.get('worldId'),person=params.get('person'),category=params.get('category')??'all',date=params.get('day'),cursor=params.get('cursor');
 if(!identity(worldId)||person!==null&&!identity(person)||!categories.includes(category as Category)||cursor!==null&&!/^[A-Za-z0-9_-]{1,768}$/.test(cursor))
  throw new JournalQueryError('invalid_journal_query');
 if(date!==null&&(!/^[1-9]\d{0,12}$/.test(date)||!Number.isSafeInteger(Number(date))))throw new JournalQueryError('invalid_day');
 return {worldId,day:date===null?undefined:Number(date),person:person??undefined,category:category as Category,cursor:cursor??undefined};
}

function cursorFor(query:Query,scope:Scope,key:string):Cursor|undefined {
 if(!query.cursor)return;
 let value:Cursor;
 try{value=JSON.parse(Buffer.from(query.cursor,'base64url').toString('utf8'));}catch{throw new JournalQueryError('invalid_cursor');}
 if(!value||value.v!==1||value.key!==key||
    !Number.isSafeInteger(value.offset)||value.offset<=0||value.offset%PAGE!==0||
    (scope==='archive'?typeof value.head!=='number'||!Number.isSafeInteger(value.head)||value.head<1:
     !Array.isArray(value.head)||value.head.length!==2||value.head.some(id=>typeof id!=='string'||!(/^[0-9a-f]{64}$/.test(id)))))throw new JournalQueryError('invalid_cursor');
 return value;
}

function readJournal(world:World,query:Query,archive:JournalArchive|undefined){
 if(query.worldId!==world.id)throw new JournalQueryError('journal_world_changed',409);
 if(query.person&&!world.residents.some(resident=>resident.id===query.person))throw new JournalQueryError('invalid_person');
 if(!validMinute(world.minute))throw Error('journal_clock_invalid');
 const scope:Scope=archive?'archive':'recent',lastDay=dayOf(world.minute),day=query.day??lastDay;
 const recent=archive?[]:world.events.slice(-RECENT);
 const bounds=archive?.journalBounds(world.id),oldest=bounds?.oldestMinute??recent[0]?.at;
 const first=validMinute(oldest)?Math.min(lastDay,dayOf(oldest)):lastDay;
 if(day<first&&scope==='recent'&&query.cursor)throw new JournalQueryError('journal_recent_changed',409);
 if(day<first||day>lastDay)throw new JournalQueryError('invalid_day');
 const key=digest(JSON.stringify([scope,world.id,day,query.person??'',query.category]));
 const cursor=cursorFor(query,scope,key);
 let head:Anchor=0,events:Iterable<WorldEvent>;
 if(archive&&bounds){
  head=(cursor?.head as number|undefined)??bounds.head;
  if(head>bounds.head)throw new JournalQueryError('invalid_cursor');
  events=archive.journalDay(world.id,(day-1)*DAY,day*DAY,head);
 }else{
  const inDay=recent.filter(event=>validMinute(event?.at)&&identity(event.id)&&dayOf(event.at)===day);
  const pinned=(cursor?.head as [string,string]|undefined)??[digest(inDay[0]?.id??''),digest(inDay.at(-1)?.id??'')];
  head=pinned;
  const start=inDay.findIndex(event=>digest(event.id)===pinned[0]),end=inDay.findIndex(event=>digest(event.id)===pinned[1]);
  if(cursor&&(start<0||end<start))throw new JournalQueryError('journal_recent_changed',409);
  events=end<0?[]:inDay.slice(start,end+1).reverse();
 }
 const {records,highlights}=recordsAndHighlightsFor(events,world,day,query),offset=cursor?.offset??0;
 if(offset&&offset>=records.length)throw new JournalQueryError('invalid_cursor');
 const nextCursor=offset+PAGE<records.length?Buffer.from(JSON.stringify({v:1,key,head,offset:offset+PAGE} satisfies Cursor)).toString('base64url'):null;
 return {schemaVersion:1 as const,worldId:world.id,scope,day,firstDay:first,lastDay,records:records.slice(offset,offset+PAGE),highlights,nextCursor};
}

/** Public, exact-path, read-only history. No fallthrough to recent when the
 * persistent store is temporarily unavailable, and no raw world records. */
export function createJournalHttp(readWorld:()=>World|undefined,readArchive?:()=>JournalArchive|undefined){
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  if(req.url!==PATH&&!req.url?.startsWith(PATH+'?'))return false;
  const reply=(status:number,body:unknown)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
  if(req.method!=='GET'){res.setHeader('Allow','GET');reply(405,{error:'journal_read_only'});return true;}
  try{
   const query=parseQuery(req.url.slice(PATH.length+1)),world=readWorld(),archive=readArchive?.();
   if(!world||readArchive&&!archive){reply(503,{error:'journal_unavailable'});return true;}
   reply(200,readJournal(world,query,archive));
  }catch(error){if(error instanceof JournalQueryError)reply(error.status,{error:error.message});else reply(503,{error:'journal_unavailable'});}
  return true;
 };
}
