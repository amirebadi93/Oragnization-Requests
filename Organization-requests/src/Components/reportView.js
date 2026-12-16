import { formatJalali } from "../jalali";
import { statuses } from "../api";
export const duration = n => n==null?"—":Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
export const currentMonth=()=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Tehran"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 return {year:parts.year,month:parts.month.padStart(2,"0"),day:parts.day.padStart(2,"0")};
};
export const stateNames={ongoing:"روز جاری",recorded:"تردد ثبت شده",incomplete:"تردد ناقص",off:"تعطیل",excused:"پوشش کامل مجاز",unknown:"داده تأیید نشده",outside:"خارج از همکاری",absent:"غیبت"};
const label=q=>statuses[q.status]||"درخواست تأیید نشده";
const interval=q=>q.type==="daily"?"روزانه":(q.approved_starttime||q.starttime||"—")+" تا "+(q.approved_endtime||q.endtime||"—");
export function requestDescription(r){
 const approved=r.leaves.filter(q=>q.status==="approved");
 const missions=r.missions.filter(q=>q.status==="approved");
 const notes=[];
 if(approved.length){
  const minutes=r.approvedLeaveMinutes??0;
  const categories=[...new Set(approved.flatMap(q=>{const a=q.usage||q;if(a.paid_minutes==null)return [q.leavetype];return [["استحقاقی",a.paid_minutes],["استعلاجی",a.sick_minutes],["بدون حقوق",a.unpaid_minutes]].filter(([,n])=>n>0).map(([k])=>k)}))];
  notes.push("مرخصی تأییدشده: "+duration(minutes)+(categories.length?" ("+categories.join("، ")+")":"")+(approved.length>1?" — تجمیع "+approved.length+" درخواست":""));
  if(!r.incomplete&&r.state!=="ongoing"&&r.leave!=null&&r.leave!==minutes)notes.push("پوشش مرخصی: "+duration(r.leave));
 }
 if(missions.length)notes.push("مأموریت تأییدشده: "+duration(r.approvedMissionMinutes??0)+(missions.length>1?" — تجمیع "+missions.length+" درخواست":"")+(r.state!=="ongoing"&&!r.incomplete&&r.mission!=null&&r.mission!==r.approvedMissionMinutes?"؛ پوشش مأموریت: "+duration(r.mission):""));
 for(const q of [...r.leaves,...r.missions].filter(q=>q.status!=="approved"&&!["withdrawn","revoked"].includes(q.status)))notes.push((q.leavetype||"مأموریت")+" "+interval(q)+" ("+label(q)+")");
 return notes.join("؛ ")||"بدون مرخصی یا مأموریت";
}
export function columns(mode){
 return mode==="daily"?["نام و نام خانوادگی","تاریخ","ورود","خروج","حضور","مرخصی / مأموریت","کسری کار"]:["نام و نام خانوادگی","واحد","موظفی","حضور","مرخصی","مأموریت","تأخیر","مهلت مصرفی","کسری برآوردی","کسری نهایی","اضافه‌کاری احتمالی","روز ناقص","روز غیبت","روز با پوشش تأیید نشده","وضعیت"];
}
export function punchNotes(r){
 const valid=(r.punches||[]).filter(p=>!p.invalid);
 const times=[...new Set(valid.map(p=>p.time))];
 const corrected=valid.filter(p=>p.source==="HR");
 const notes=[];
 if(r.incomplete&&times.length===1)notes.push("تردد ناقص — زمان ثبت‌شده: "+times[0]+(valid.every(p=>p.direction==="unknown")?" (ورود/خروج نامشخص)":""));
 if(corrected.length)notes.push("اصلاح تردد تأیید شده: "+corrected.map(p=>p.time+" ("+(p.direction==="entry"?"ورود":p.direction==="exit"?"خروج":"نوع نامشخص")+")").join("، "));
 return notes;
}
const time=t=>t?t.slice(0,5):null;
const d=(n,excel)=>excel?{minutes:n}:duration(n);
export function rowValues(r,mode,excel=false){
 if(mode==="daily"){
  const status=stateNames[r.state]||r.state;
  const deficit=r.finalAbsence!=null?r.finalAbsence:r.estimatedAbsence;
  const display=deficit==null?status:r.finalAbsence==null?duration(deficit)+" (برآوردی)":duration(deficit);
  const note=[requestDescription(r),status,...punchNotes(r),r.pending?"درخواست در انتظار بررسی":"",r.coverage==="verified"?"پوشش تأیید شده":"پوشش تأیید نشده"].filter(Boolean).join("؛ ");
  return [r.user.name,formatJalali(r.date),time(r.entry)||"—",time(r.exit)||"—",d(r.presence,excel),note,excel?d(r.finalAbsence,excel):display];
 }
 return [r.user.name,r.user.department||"—",...["required","presence","leave","mission","late","allowance","estimatedAbsence","finalAbsence","overtime"].map(k=>d(r[k],excel)),r.incompleteDays,r.absentDays,r.unverifiedDays,r.provisional?"مقدماتی":r.ongoing?"تا پایان روز قبل":"محاسبه شده"];
}
export {statuses};
