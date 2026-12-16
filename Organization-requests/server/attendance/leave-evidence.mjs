import {calculateDay} from "./calculate.mjs";
const next=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
function validEvent(row){
 try{const flag=JSON.parse(row.raw_status||"{}").Invalid;return {...row,invalid:flag!=null&&flag!==0};}
 catch{return {...row,invalid:true};}
}
// A verified device snapshot is not the same as a complete employee punch pair.
export function verifiedDayPresence(db,userId,date){
 const snapshot=db.prepare("SELECT verified,snapshot_complete,stale_count,snapshot_hash FROM attendance_coverage WHERE date=?").get(date);
 if(!snapshot?.verified||!snapshot.snapshot_complete||snapshot.stale_count!==0)return null;
 const events=db.prepare("SELECT occurred_at,direction,source,raw_status FROM attendance_events WHERE user_id=? AND occurred_at>=? AND occurred_at<?").all(userId,date+" 00:00:00",next(date)+" 00:00:00").map(validEvent);
 const device=events.filter(e=>e.source==="A5");
 const p=calculateDay({date,events:device}),reported=calculateDay({date,events});
 if(p.incomplete||reported.incomplete||(device.length&&!p.punchCount)||p.entry!==reported.entry||p.exit!==reported.exit)return null;
 return {p,snapshot};
}
// Recheck the stored settlement against today's evidence. Do not silently
// recalculate or undo historical ledger transactions from an API read.
export function currentLeaveEvidence(db,userId,evidence){
 if(!evidence.length)return false;
 return evidence.every(e=>{
  if(e.attendance_verified===false)return false;
  const current=verifiedDayPresence(db,userId,e.date);
  return !!current&&current.snapshot.snapshot_hash===e.snapshot_hash&&current.p.entry===e.entry&&current.p.exit===e.exit;
 });
}
