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
 const get=db.prepare("SELECT date FROM attendance_coverage WHERE date=? AND imported_at IS NOT NULL");
 const set=db.prepare("UPDATE attendance_coverage SET verified=?,note=?,actor_id=?,verified_at=CURRENT_TIMESTAMP WHERE date=?");
 for(const d of days)if(!get.get(d))fail("برای تاریخ "+d+" خروجی کامل روز ثبت نشده است");
 for(const d of days)set.run(Number(b.verified),b.note.trim(),actor,d);
}
export function recordSnapshot(db,snapshot,rows){
 if(!snapshot)return;
 const {start,end}=snapshot;
 const days=dateRange(start,end,93);
 if(start===end||end>today())fail("بازه خروجی کامل روز نباید شامل روز جاری باشد");
 if(rows.some(r=>r.CheckTime.slice(0,10)<start||r.CheckTime.slice(0,10)>=end))fail("تردد خارج از بازه خروجی");
 const statement=db.prepare("INSERT INTO attendance_coverage(date,imported_at,verified) VALUES(?,CURRENT_TIMESTAMP,0) ON CONFLICT(date) DO UPDATE SET imported_at=CURRENT_TIMESTAMP,verified=0,note=NULL,actor_id=NULL,verified_at=NULL");
 for(const d of days.slice(0,-1))statement.run(d);
}
