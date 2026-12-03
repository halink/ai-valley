import type {DecisionTime,ResidentDecisionReceipt} from '../shared/resident-decision.js';
import type {Resident,World} from '../shared/types.js';

type Outcome=NonNullable<ResidentDecisionReceipt['outcome']>;
type Reason=ResidentDecisionReceipt['reason'];
const time=(w:World,wallMs=Date.now())=>({minute:w.minute,wallMs});

export function queueChanges(w:World,candidates:readonly Resident[]) {
 const pending=(w.metrics.residentDecisions??[]).filter(r=>!r.closed&&r.requestNumber===undefined);
 const added=candidates.filter(c=>!pending.some(p=>p.actorId===c.id&&p.actorRevision===c.revision));
 const withdrawn=pending.filter(p=>!candidates.some(c=>c.id===p.actorId&&c.revision===p.actorRevision));
 return added.length||withdrawn.length?{added,withdrawn}:null;
}

export function updateQueue(w:World,changes:NonNullable<ReturnType<typeof queueChanges>>,now:number) {
 const rows=w.metrics.residentDecisions??=[];
 for(const old of changes.withdrawn)finishDecision(w,old.actorId,undefined,'withdrawn','actor_changed',undefined,undefined,now);
 for(const c of changes.added)rows.push({actorId:c.id,actorRevision:c.revision,queued:time(w,now)});
}

export function reserveDecision(w:World,id:string,revision:number,request:number,now:number) {
 const row=w.metrics.residentDecisions?.find(r=>r.actorId===id&&r.actorRevision===revision&&!r.closed&&r.requestNumber===undefined);
 if(row){row.requestNumber=request;row.reserved=time(w,now);}
}

export function sendDecision(w:World,id:string,request:number,wallMs:number) {
 const row=w.metrics.residentDecisions?.find(r=>r.actorId===id&&r.requestNumber===request&&!r.closed);
 if(row)row.sent=time(w,wallMs);
}

export function finishDecision(w:World,id:string,request:number|undefined,outcome:Outcome,reason?:Reason,replied?:DecisionTime,planId?:string,now=Date.now()) {
 const row=w.metrics.residentDecisions?.find(r=>r.actorId===id&&r.requestNumber===request&&!r.closed);
 if(!row)return;
 row.closed=time(w,now);row.outcome=outcome;
 if(replied)row.replied=replied;
 if(reason)row.reason=reason;
 if(planId)row.planId=planId;
 const rows=w.metrics.residentDecisions!;
 const finished=rows.filter(r=>r.actorId===id&&r.closed);
 if(finished.length>12)rows.splice(rows.indexOf(finished[0]),1);
}

export function interruptDecisions(w:World){
 for(const r of [...w.metrics.residentDecisions??[]])if(!r.closed)finishDecision(w,r.actorId,r.requestNumber,r.sent?'interrupted':'withdrawn','unverified');
}

export function failureReason(code:string):Reason{
 if(code==='model_http_429')return 'limited';
 if(/^model_http_/.test(code))return 'provider';
 if(['invalid_decision','unsupported_action','invalid_action','model_incomplete'].includes(code))return 'invalid_reply';
 return 'unverified';
}
