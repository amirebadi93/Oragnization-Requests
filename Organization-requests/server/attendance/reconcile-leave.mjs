import {ledger,cost,today} from "../leave.mjs";
import {calculateDay,schedule} from "./calculate.mjs";
import {recordChange} from "../request-lifecycle.mjs";
const next=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
function validEvent(row){
 try{const flag=JSON.parse(row.raw_status||"{}").Invalid;return {...row,invalid:flag!=null&&flag!==0};}
 catch{return {...row,invalid:true};}
}
// Existing HR policy allocates available ordinary paid time first, then the
// approved excess category (special grant, sick or unpaid). Apply that same
// priority to actual absence without inventing new entitlement or changing type.
export function actualAllocation(approved,used){
 const ordinary=Math.min(used,approved.paid_minutes-approved.extra_minutes);
 let remaining=used-ordinary;
 const extra=Math.min(remaining,approved.extra_minutes);remaining-=extra;
 const sick=Math.min(remaining,approved.sick_minutes);remaining-=sick;
 const unpaid=Math.min(remaining,approved.unpaid_minutes);
 return {paid_minutes:ordinary+extra,sick_minutes:sick,unpaid_minutes:unpaid,extra_minutes:extra};
}
// Called under the caller's write lock. Preserve request dates, duration,
// approval records and original allocations. Finalize only after every
// working day has a verified full-day snapshot and no ambiguous punches.
export function reconcileApprovedLeaves(db,asOf=today()){
 const one=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a);
 const leave=ledger(db),holidays=all("SELECT date FROM holidays").map(x=>x.date);
 let revoked=0;
 for(const q of all("SELECT q.*,c.minutes AS cost_minutes FROM requests q LEFT JOIN request_leave_cost c ON c.request_id=q.id WHERE q.status='approved' AND q.enddate<?",asOf)){
  let duration;
  try{duration=cost(q,holidays).minutes;}catch{continue;}
  if(q.cost_minutes!=null&&q.cost_minutes!==duration)continue;
  let present=0,complete=true,days=0;
  const evidence=[];
  for(let d=q.date;d<=q.enddate;d=next(d)){
   const shift=schedule(d,holidays);
   if(!shift)continue;
   days++;
   const snapshot=one("SELECT verified,snapshot_complete,stale_count,snapshot_hash FROM attendance_coverage WHERE date=?",d);
   if(!snapshot?.verified||!snapshot.snapshot_complete||snapshot.stale_count!==0){complete=false;break;}
   const events=all("SELECT occurred_at,direction,source,raw_status FROM attendance_events WHERE user_id=? AND occurred_at>=? AND occurred_at<?",q.user_id,d+" 00:00:00",next(d)+" 00:00:00").map(validEvent);
   const device=events.filter(e=>e.source==="A5");
   const p=calculateDay({date:d,events:device});
   const reported=calculateDay({date:d,events});
   // The current first/last punch model is not reliable with a single
   // punch, invalid-only records or differing HR-corrected boundaries.
   if(p.incomplete||reported.incomplete||(device.length&&!p.punchCount)||p.entry!==reported.entry||p.exit!==reported.exit){complete=false;break;}
   const [start,end]=q.type==="daily"?shift:[minute(q.starttime),minute(q.endtime)];
   const overlap=p.punchCount>=2&&p.entry&&p.exit?Math.max(0,Math.min(end,minute(p.exit))-Math.max(start,minute(p.entry))):0;
   present+=overlap;
   evidence.push({date:d,start,end,entry:p.entry,exit:p.exit,present_minutes:overlap,snapshot_hash:snapshot.snapshot_hash});
  }
  if(!complete||!days||present>duration)continue;
  const used=duration-present;
  const debit=one("SELECT minutes FROM leave_transactions WHERE request_id=? AND user_id=? AND kind='deduction'",q.id,q.user_id);
  const grant=one("SELECT minutes FROM leave_transactions WHERE event_key=? AND user_id=?","grant:request:"+q.id,q.user_id);
  const charged=Math.max(0,-(debit?.minutes??0)),granted=Math.max(0,grant?.minutes??0);
  const approved=one("SELECT paid_minutes,sick_minutes,unpaid_minutes,extra_minutes FROM leave_allocations WHERE request_id=?",q.id)??{
    paid_minutes:q.leavetype==="استحقاقی"?duration:0,sick_minutes:q.leavetype==="استعلاجی"?duration:0,unpaid_minutes:q.leavetype==="بدون حقوق"?duration:0,extra_minutes:granted
  };
  if(approved.paid_minutes+approved.sick_minutes+approved.unpaid_minutes!==duration||approved.extra_minutes!==granted||granted>approved.paid_minutes||granted>charged||charged>approved.paid_minutes)continue;
  const actual=actualAllocation(approved,used);
  // Refund only a real ledger deduction; never create credit for legacy
  // requests with no recorded debit. Reverse request-specific unused grants.
  const refund=Math.max(0,charged-actual.paid_minutes),reversed=granted-actual.extra_minutes;
  if((refund||reversed)&&!leave.account(q.user_id))continue;
  const prev=one("SELECT * FROM leave_usage WHERE request_id=?",q.id);
  if(prev&&prev.used_minutes===used&&prev.paid_minutes===actual.paid_minutes&&prev.sick_minutes===actual.sick_minutes&&prev.unpaid_minutes===actual.unpaid_minutes&&prev.extra_minutes===actual.extra_minutes&&prev.refund_minutes===refund&&prev.grant_reversed_minutes===reversed)continue;
  const revision=(prev?.revision??0)+1;
  const refundDelta=refund-(prev?.refund_minutes??0);
  const grantDelta=reversed-(prev?.grant_reversed_minutes??0);
  if(refundDelta||grantDelta){
   leave.accrue(q.user_id,asOf);
   if(refundDelta)leave.add(q.user_id,asOf,"adjustment",refundDelta,"usage:refund:"+q.id+":"+revision,null,null,"تطبیق مرخصی با حضور واقعی — درخواست "+q.id);
   if(grantDelta)leave.add(q.user_id,asOf,"adjustment",-grantDelta,"usage:grant:"+q.id+":"+revision,null,null,"اصلاح افزایش موردی سهمیه — درخواست "+q.id);
  }
  db.prepare("INSERT INTO leave_usage(request_id,requested_minutes,present_minutes,used_minutes,paid_minutes,sick_minutes,unpaid_minutes,extra_minutes,refund_minutes,grant_reversed_minutes,revision,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_id) DO UPDATE SET requested_minutes=excluded.requested_minutes,present_minutes=excluded.present_minutes,used_minutes=excluded.used_minutes,paid_minutes=excluded.paid_minutes,sick_minutes=excluded.sick_minutes,unpaid_minutes=excluded.unpaid_minutes,extra_minutes=excluded.extra_minutes,refund_minutes=excluded.refund_minutes,grant_reversed_minutes=excluded.grant_reversed_minutes,revision=excluded.revision,evidence_json=excluded.evidence_json,reconciled_at=CURRENT_TIMESTAMP").run(q.id,duration,present,used,actual.paid_minutes,actual.sick_minutes,actual.unpaid_minutes,actual.extra_minutes,refund,reversed,revision,JSON.stringify(evidence));
  db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES(NULL,'leave.usage.reconcile',?)").run(JSON.stringify({id:q.id,revision,previous:prev??null,requested_minutes:duration,present_minutes:present,used_minutes:used,...actual,refund_minutes:refund,grant_reversed_minutes:reversed,refund_delta:refundDelta,grant_delta:grantDelta,evidence}));
  if(used===0){
   db.prepare("UPDATE requests SET status='rejected' WHERE id=?").run(q.id);
   recordChange(db,"leave",q,"revoked",null,"لغو خودکار مرخصی به دلیل حضور کامل تأییدشده",{refund_minutes:refund,grant_reversed_minutes:reversed});
   revoked++;
  }
 }
 return revoked;
}
