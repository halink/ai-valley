import type {Estate,EstateParcel,Inventory,Item,World} from '../shared/types.js';
import type {InheritanceShare} from '../shared/production.js';
import {estateSplitQuantity,supplementalEstateSource} from './estate-custody.js';
import {foodTransaction} from './food.js';
import {routeFood} from './food-routes.js';
import {pendingEstateReturns} from './estate-pending.js';
import {hasEstateDebt} from './debt.js';
import {firstReceipt} from './receipts.js';

interface Branch {children:Map<string,Branch>;leaf?:InheritanceShare;previous:Record<string,number>;}
const branch=():Branch=>({children:new Map(),previous:{}});
const has=(bag:Inventory)=>Object.values(bag).some(n=>n!>0);
const unpaidCoins=(shares:InheritanceShare[])=>shares.reduce((n,s)=>n+(s.claimedAt===null?s.coins:0),0);

/** Register immediately after a real late credit to an estate with recorded shares. */
export function noteEstateCashSupplement(w:World,deceasedId:string,reference:string,amount:number):boolean {
 const estate=w.estates.find(e=>e.personId===deceasedId),saved=w.production?.inheritances[deceasedId];
 if(!estate||!saved?.shares.some(s=>!s.id.startsWith('supplement:'))||!reference||!Number.isSafeInteger(amount)||amount<=0)return false;
 const registered=estate.cashSupplements?.find(s=>s.reference===reference);
 if(registered)return registered.amount===amount;
 const entry=w.economy?.ledger.find(e=>e.reference===reference),account=`estate:${deceasedId}`;
 if(!entry||entry.at!==w.minute||entry.at<saved.createdAt||entry.to!==account||entry.from===account||entry.amount!==amount)return false;
 const serial=Number(entry.id.slice('coin-'.length));
 if(!entry.id.startsWith('coin-')||!Number.isSafeInteger(serial)||serial<(estate.cashDistributionCoinSerial??0))return false;
 const namespace=`coin:${JSON.stringify(reference)}`;
 if(firstReceipt(w,namespace)!==`${namespace}:${JSON.stringify([entry.from,entry.to,entry.amount,entry.reason])}`)return false;
 const queued=estate.cashSupplements?.reduce((n,s)=>n+(s.claimPrefix?0:s.amount),0)??0;
 if(amount>estate.coins-unpaidCoins(saved.shares)-queued)return false;
 (estate.cashSupplements??=[]).push({reference,amount,receivedAt:entry.at});
 estate.status='protected';w.revision++;return true;
}

/** Recover late physical property without rewriting the original accepted distribution.
 * Original share paths retain branch proportions after an unaccepted heir's death.
 * Each new claim still requires the recipient's own inheritance action and collection. */
function addSupplementClaims(w:World,estate:Estate,shares:InheritanceShare[],originals:InheritanceShare[],heirsFor:(id:string)=>string[],prefix:string,sources:EstateParcel[],coins:number,previousCoins=0):string {
  let serial=1;while(shares.some(s=>s.id.startsWith(`${prefix}${serial}:`)))serial++;
  const claimPrefix=`${prefix}${serial}:`;
  const root=branch(),additions:InheritanceShare[]=[];
  for(const original of originals){
   let node=root;for(const key of original.id.split('.')){if(!node.children.has(key))node.children.set(key,branch());node=node.children.get(key)!;}
   const dead=w.residents.some(p=>p.id===original.heirId&&p.status==='dead');
   const successors=dead?heirsFor(original.heirId):[];
   const recipients=successors.length?successors:[original.heirId];
   for(const [i,heirId]of recipients.entries()){
    const share:InheritanceShare={id:`${claimPrefix}${original.id}:${i}`,heirId,coins:0,inventory:{},goodsClaims:[],plots:[],buildings:[],parcels:[],industryAssets:[],creditClaims:[],claimedAt:null};
    const leaf=branch();leaf.leaf=share;node.children.set('recipient:'+i,leaf);additions.push(share);
   }
  }
  const allocate=(node:Branch,item:string,n:number,receive:(share:InheritanceShare,n:number)=>void):void=>{
   if(node.leaf){receive(node.leaf,n);return;}
   const children=[...node.children.values()];
   children.forEach((child,index)=>allocate(child,item,estateSplitQuantity(n,index,children.length,node.previous[item]??0),receive));
   node.previous[item]=(node.previous[item]??0)+n;
  };
  // This transaction starts after the transfer to the estate has completed. Routes
  // therefore consume real starting lots rather than chaining newly received food.
  foodTransaction(w,()=>{
   for(const source of sources){
    const portions=new Map<InheritanceShare,Inventory>();
    for(const [item,n]of Object.entries(source.inventory))allocate(root,item,n!,(share,quantity)=>{
     if(!quantity)return;let inventory=portions.get(share);if(!inventory){inventory={};portions.set(share,inventory);}
     inventory[item as Item]=quantity;share.inventory[item as Item]=(share.inventory[item as Item]??0)+quantity;
    });
    for(const [share,inventory]of portions){
     const id=source.id+':'+share.id;estate.parcels!.push({id,ownerId:estate.personId,inventory,location:structuredClone(source.location),createdAt:w.minute,source:source.source,claimId:share.id});
     share.goodsClaims!.push(id);routeFood(w,source.id,id,inventory);
    }
    source.inventory={};
   }
   if(previousCoins)allocate(root,'coins',previousCoins,()=>{});
   allocate(root,'coins',coins,(share,n)=>{share.coins=n;});
   shares.push(...additions.filter(s=>s.coins>0||has(s.inventory)));
   estate.status='protected';
  });
  return claimPrefix;
}

export function reconcileEstateSupplements(w:World,heirsFor:(id:string)=>string[]):void {
 for(const estate of w.estates){
  const saved=w.production?.inheritances[estate.personId];
  if(!saved||pendingEstateReturns(w,estate.personId)||hasEstateDebt(w,estate.personId))continue;
  const originals=saved.shares.filter(s=>!s.id.startsWith('supplement:'));
  if(!originals.length)continue;
  // Old unpaid shares are already reserved from this same estate balance.
  let available=Math.max(0,estate.coins-unpaidCoins(saved.shares));
  const cash=estate.cashSupplements??[],pending=cash.filter(s=>!s.claimPrefix);
  let previousCash=cash.reduce((n,s)=>n+(s.claimPrefix?s.amount:0),0);
  for(const receipt of pending){
   if(receipt.amount>available)break;
   receipt.claimPrefix=addSupplementClaims(w,estate,saved.shares,originals,heirsFor,'supplement:cash:',[],receipt.amount,previousCash);
   available-=receipt.amount;previousCash+=receipt.amount;
  }
  const sources=(estate.parcels??[]).filter(p=>p.ownerId===estate.personId&&!p.claimId&&supplementalEstateSource(p.source)&&has(p.inventory));
  const businessEstate=(estate.parcels??[]).some(p=>p.source.startsWith('business-supplement:'));
  const cashStillPending=pending.reduce((n,s)=>n+(s.claimPrefix?0:s.amount),0);
  const coins=businessEstate?Math.max(0,available-cashStillPending):0;
  if(!sources.length&&!coins)continue;
  const prefix=coins>0||sources.some(p=>p.source.startsWith('business-supplement:'))?'supplement:business:':'supplement:storage:';
  addSupplementClaims(w,estate,saved.shares,originals,heirsFor,prefix,sources,coins);
 }
}
