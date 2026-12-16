import {createHash} from "node:crypto";
import {today} from "../leave.mjs";
const fail=message=>{throw Object.assign(new Error(message),{status:400})};
export function validDate(v){
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail("تاریخ نامعتبر");
 return v;
}
export function dateRange(start,end,max=366){
 validDate(start);validDate(end);
 if(end<start||Date.parse(end)-Date.parse(start)>(max-1)*86400000)fail("بازه تاریخ نامعتبر است");
 const days=[];for(let t=Date.parse(start);t<=Date.parse(end);t+=86400000)days.push(new Date(t).toISOString().slice(0,10));
 return days;
}
export function employment(db,id,b,actor){
 const start=validDate(b.start),end=b.end?validDate(b.end):null;
 if(end&&end<start)fail("تاریخ پایان همکاری نامعتبر است");
 db.prepare("INSERT INTO employment_periods(user_id,start_date,end_date,actor_id) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET start_date=excluded.start_date,end_date=excluded.end_date,actor_id=excluded.actor_id,updated_at=CURRENT_TIMESTAMP").run(id,start,end,actor);
}
export function verifyCoverage(db,b,actor){
 const days=dateRange(b.start,b.end,93);
 if(b.end>=today())fail("فقط روزهای گذشته قابل تأیید هستند");
 if(typeof b.verified!=="boolean"||typeof b.note!=="string"||!b.note.trim()||b.note.length>500)fail("وضعیت و توضیح بررسی الزامی است");
 const get=db.prepare("SELECT date,snapshot_complete,stale_count FROM attendance_coverage WHERE date=? AND imported_at IS NOT NULL");
 const set=db.prepare("UPDATE attendance_coverage SET verified=?,note=?,actor_id=?,verified_at=CURRENT_TIMESTAMP WHERE date=?");
 for(const d of days){const row=get.get(d);if(!row)fail("برای تاریخ "+d+" خروجی کامل روز ثبت نشده است");if(b.verified&&(!row.snapshot_complete||row.stale_count))fail("برای تاریخ "+d+" خروجی جدید یا رفع اختلاف داده لازم است");}
 for(const d of days)set.run(Number(b.verified),b.note.trim(),actor,d);
}
export function invalidateChangedCoverage(db,dates){
 const stmt=db.prepare("UPDATE attendance_coverage SET verified=0,snapshot_complete=0,note=NULL,actor_id=NULL,verified_at=NULL WHERE date=?");
 for(const date of dates)stmt.run(date);
}
export function recordSnapshot(db,snapshot,rows){
 if(!snapshot)return;
 const {start,end}=snapshot;
 const days=dateRange(start,end,93);
 if(start===end||end>today())fail("بازه خروجی کامل روز نباید شامل روز جاری باشد");
 if(rows.some(r=>r.CheckTime.slice(0,10)<start||r.CheckTime.slice(0,10)>=end))fail("تردد خارج از بازه خروجی");
 const previous=db.prepare("SELECT * FROM attendance_coverage WHERE date=?");
 const local=db.prepare("SELECT source_event_key FROM attendance_events WHERE source='A5' AND occurred_at>=? AND occurred_at<?");
 const statement=db.prepare("INSERT INTO attendance_coverage(date,imported_at,verified,snapshot_hash,snapshot_complete,stale_count,note,actor_id,verified_at) VALUES(?,CURRENT_TIMESTAMP,?,?,1,?,?,?,?) ON CONFLICT(date) DO UPDATE SET imported_at=CURRENT_TIMESTAMP,verified=excluded.verified,snapshot_hash=excluded.snapshot_hash,snapshot_complete=1,stale_count=excluded.stale_count,note=excluded.note,actor_id=excluded.actor_id,verified_at=excluded.verified_at");
 for(const d of days.slice(0,-1)){
  const records=rows.filter(r=>r.CheckTime.slice(0,10)===d).sort((a,b)=>(a.BadgeNumber+"|"+a.CheckTime).localeCompare(b.BadgeNumber+"|"+b.CheckTime));
  const keys=new Set(records.map(r=>r.BadgeNumber+"|"+r.CheckTime));
  const stale=local.all(d+" 00:00:00",d+" 24:00:00").filter(r=>!keys.has(r.source_event_key)).length;
  const hash=createHash("sha256").update(JSON.stringify(records.map(r=>["BadgeNumber","CheckTime","CheckType","MachineNumber","VerifyMode","Invalid","OriginalCheckType","Source"].map(k=>r[k])))).digest("hex");
  const old=previous.get(d);
  // A complete, successful full-day import establishes coverage automatically.
  // An explicit HR revocation stays in force for an identical snapshot.
  const same=old?.snapshot_complete&&old.snapshot_hash===hash;
  const revoked=same&&old.verified===0&&old.actor_id!=null;
  const verified=!stale&&!revoked;
  statement.run(d,Number(verified),hash,stale,same?old.note:null,same?old.actor_id:null,same?old.verified_at:null);
 }
}
