import {ledger,cost,today} from "../leave.mjs";
import {calculateDay,schedule} from "./calculate.mjs";
import {recordChange} from "../request-lifecycle.mjs";
const next=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
function validEvent(row){
 try{const flag=JSON.parse(row.raw_status||"{}").Invalid;return {...row,invalid:flag!=null&&flag!==0};}
 catch{return {...row,invalid:true};}
}
// Run inside the caller's write transaction. Only verified, completed days and
// real device punches can establish complete presence. Never infer from one punch.
export function reconcileApprovedLeaves(db,asOf=today()){
 const one=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a);
 const leave=ledger(db),holidays=all("SELECT date FROM holidays").map(x=>x.date);
 let revoked=0;
 for(const q of all("SELECT q.*,c.minutes AS cost_minutes FROM requests q LEFT JOIN request_leave_cost c ON c.request_id=q.id WHERE q.status='approved' AND q.enddate<?",asOf)){
  let duration;
  try{duration=cost(q,holidays).minutes;}catch{continue;}
  // A holiday or policy change must not silently alter a historical allocation.
  if(q.cost_minutes!=null&&q.cost_minutes!==duration)continue;
  let covered=true,days=0;
  for(let d=q.date;d<=q.enddate;d=next(d)){
   const shift=schedule(d,holidays);
   if(!shift)continue;
   days++;
   const snapshot=one("SELECT verified,snapshot_complete,stale_count FROM attendance_coverage WHERE date=?",d);
   if(!snapshot?.verified||!snapshot.snapshot_complete||snapshot.stale_count!==0){covered=false;break;}
   const events=all("SELECT occurred_at,direction,raw_status FROM attendance_events WHERE user_id=? AND source='A5' AND occurred_at>=? AND occurred_at<?",q.user_id,d+" 00:00:00",next(d)+" 00:00:00").map(validEvent);
   const p=calculateDay({date:d,events});
   const [start,end]=q.type==="daily"?shift:[minute(q.starttime),minute(q.endtime)];
   if(p.incomplete||p.punchCount<2||!p.entry||!p.exit||minute(p.entry)>start||minute(p.exit)<end){covered=false;break;}
  }
  if(!covered||!days)continue;
  const debit=one("SELECT minutes FROM leave_transactions WHERE request_id=? AND user_id=? AND kind='deduction'",q.id,q.user_id);
  const grant=one("SELECT minutes FROM leave_transactions WHERE event_key=? AND user_id=?","grant:request:"+q.id,q.user_id);
  const refund=Math.max(0,-(debit?.minutes??0)),extra=Math.max(0,grant?.minutes??0);
  if(extra>refund||((refund||extra)&&!leave.account(q.user_id)))continue;
  if(refund||extra){
   leave.accrue(q.user_id,asOf);
   if(refund)leave.add(q.user_id,asOf,"adjustment",refund,"revoke:refund:"+q.id,null,null,"بازگشت مرخصی استفاده‌نشده — درخواست "+q.id);
   if(extra)leave.add(q.user_id,asOf,"adjustment",-extra,"revoke:grant:"+q.id,null,null,"برگشت افزایش موردی سهمیه — درخواست "+q.id);
  }
  db.prepare("UPDATE requests SET status='rejected' WHERE id=?").run(q.id);
  recordChange(db,"leave",q,"revoked",null,"لغو خودکار مرخصی به دلیل حضور کامل تأییدشده",{refund_minutes:refund,grant_reversed_minutes:extra});
  revoked++;
 }
 return revoked;
}
