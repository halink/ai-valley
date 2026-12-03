export interface DecisionTime {
 minute:number;
 wallMs:number;
}

export interface ResidentDecisionReceipt {
 actorId:string;
 actorRevision:number;
 queued:DecisionTime;
 requestNumber?:number;
 reserved?:DecisionTime;
 sent?:DecisionTime;
 replied?:DecisionTime;
 closed?:DecisionTime;
 outcome?:'accepted'|'rejected'|'failed'|'interrupted'|'withdrawn';
 reason?:'actor_changed'|'plan_invalid'|'regional_changed'|'foreign_changed'|'preparation'|'paused'|'limited'|'provider'|'invalid_reply'|'unverified';
 planId?:string;
}
