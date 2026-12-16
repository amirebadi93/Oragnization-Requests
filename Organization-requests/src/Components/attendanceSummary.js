// Shared short daily summary for employee reports, HR tables, Excel and print.
// These are report labels, not changes to attendance or payroll calculations.
const duration=n=>Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
const number=n=>Number(n).toLocaleString("fa-IR",{useGrouping:false});
const pendingLabels={pending_head:"در انتظار مدیر واحد",pending_hr:"در انتظار منابع انسانی",rejected:"رد شده"};
function requestNotes(items,kind,approvedMinutes,creditedMinutes,completed){
 const notes=[];
 if(items.some(q=>q.status==="approved")){
  let text=kind+" تأییدشده";
  if(Number.isFinite(approvedMinutes))text+=": "+duration(approvedMinutes);
  if(completed&&Number.isFinite(creditedMinutes)&&Number.isFinite(approvedMinutes)&&creditedMinutes!==approvedMinutes)text+=" (پوشش "+duration(creditedMinutes)+")";
  notes.push(text);
 }
 // Repeated requests in the same state are grouped; no per-request prose.
 for(const [status,label] of Object.entries(pendingLabels)){
  if(items.some(q=>q.status===status))notes.push(kind+" "+label);
 }
 return notes;
}
export function dailySummary(r){
 if(r.employed===false||r.state==="outside")return "خارج از دوره همکاری";
 const ongoing=r.state==="ongoing",off=r.state==="off"||(r.scheduledMinutes??r.required)===0;
 const valid=(r.punches||[]).filter(p=>!p.invalid);
 const hasPunch=(r.punchCount??valid.length)>0;
 const complete=hasPunch&&!r.incomplete;
 const notes=[];
 const completed=!ongoing&&!r.incomplete;
 if(off)notes.push("تعطیل");
 if(r.incomplete){
  if(ongoing&&valid.length===1&&valid[0].direction==="entry")notes.push("ورود ثبت شده");
  else notes.push("تردد ناقص");
 }else if(complete){
  notes.push("حاضر");
  const late=r.arrivalDelay??r.late;
  if(Number.isFinite(late)&&late>0)notes.push("تأخیر "+number(late)+" دقیقه");
 }else if(!off){
  const excused=r.state==="excused"||ongoing&&r.scheduledMinutes>0&&r.approvedCoverageMinutes===r.scheduledMinutes;
  if(!excused)notes.push(ongoing?"ورود ثبت نشده":r.state==="unknown"?"داده نامشخص":"غایب");
 }
 notes.push(...requestNotes(r.leaves||[],"مرخصی",r.approvedLeaveMinutes,r.leave,completed));
 notes.push(...requestNotes(r.missions||[],"مأموریت",r.approvedMissionMinutes,r.mission,completed));
 // A successful correction is already reflected in attendance; only outstanding
 // or rejected corrections are relevant to a missing/incomplete attendance row.
 if(!complete&&!off){
  for(const [status,label] of Object.entries(pendingLabels)){
   if((r.corrections||[]).some(q=>q.status===status))notes.push("فراموشی تردد "+label);
  }
 }
 if(!notes.length)notes.push(r.state==="excused"?"مرخصی / مأموریت تأییدشده":"داده نامشخص");
 if(ongoing)notes.push("روز جاری");
 return notes.join("، ");
}
