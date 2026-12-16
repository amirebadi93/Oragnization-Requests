import { decorateRequest } from "../request-lifecycle.mjs";
import { effectiveDayLeaves } from "../leave-overlap.mjs";
import { calculateDay, monthKey, MONTHLY_GRACE, summarizeDays } from "./calculate.mjs";
import { today } from "../leave.mjs";
import { jalaliToISO } from "../../src/jalali.js";

const nextDay = date => new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
export function monthStart(key) {
  if(typeof key!=="string"||!/^1[3-6]\d{2}-(0[1-9]|1[0-2])$/.test(key))
    throw Object.assign(new Error("ماه نامعتبر است"),{status:400});
  return jalaliToISO(key.replace("-","/")+"/1");
}
function normalizedEvent(row) {
  let invalid=false;
  try {const flag=JSON.parse(row.raw_status||"{}").Invalid;invalid=flag!=null&&flag!==0;}
  catch {invalid=true;}
  return {...row,invalid};
}
export function attendanceMonth(db,userId,key=monthKey(today()),asOf=today()) {
  const start=monthStart(key);
  if(start>asOf)throw Object.assign(new Error("ماه آینده قابل گزارش نیست"),{status:400});
  const all=(sql,...params)=>db.prepare(sql).all(...params);
  let end=start;
  while(monthKey(nextDay(end))===key&&nextDay(end)<=asOf)end=nextDay(end);
  const employment= db.prepare("SELECT start_date,end_date FROM employment_periods WHERE user_id=?").get(userId);
  const coverageDays=new Map(all("SELECT date,verified,snapshot_complete,stale_count FROM attendance_coverage WHERE date BETWEEN ? AND ?",start,end).map(x=>[x.date,x.verified===1&&x.snapshot_complete===1&&x.stale_count===0]));
  const events=all("SELECT occurred_at,direction,source,raw_status FROM attendance_events WHERE user_id=? AND occurred_at>=? AND occurred_at<? ORDER BY occurred_at",userId,start+" 00:00:00",nextDay(end)+" 00:00:00").map(normalizedEvent);
  const leaves=all("SELECT q.id,q.type,q.date,q.enddate,q.starttime,q.endtime,q.leavetype,q.status,l.paid_minutes,l.sick_minutes,l.unpaid_minutes,l.extra_minutes FROM requests q LEFT JOIN leave_allocations l ON l.request_id=q.id WHERE q.user_id=? AND q.date<=? AND q.enddate>=? ORDER BY q.date,q.id",userId,end,start).map(q=>decorateRequest(db,"leave",q));
  const missions=all("SELECT id,date,starttime,endtime,approved_starttime,approved_endtime,location,status FROM attendance_requests WHERE user_id=? AND kind='mission' AND date BETWEEN ? AND ? ORDER BY date,id",userId,start,end).map(q=>decorateRequest(db,"attendance",q));
  const corrections=all("SELECT id,date,punch_type,status FROM attendance_requests WHERE user_id=? AND kind='forgotten' AND date BETWEEN ? AND ?",userId,start,end).map(q=>decorateRequest(db,"attendance",q));
  const holidays=all("SELECT date,name FROM holidays WHERE date BETWEEN ? AND ?",start,end);
  const holidayDates=holidays.map(h=>h.date);
  const rows=[];
  for(let date=start;date<=end;date=nextDay(date)) {
    const punches=events.filter(e=>e.occurred_at.slice(0,10)===date);
    const dayLeaves=leaves.filter(q=>q.date<=date&&q.enddate>=date);
    const dayMissions=missions.filter(q=>q.date===date);
    const calculation=calculateDay({date,events:punches,leaves:effectiveDayLeaves(dayLeaves,date,holidayDates),missions:dayMissions.map(q=>({...q,starttime:q.approved_starttime||q.starttime,endtime:q.approved_endtime||q.endtime})),holidays:holidayDates});
    const observed=calculation.punchCount>0, ongoing=date===asOf;
    const pending=[...dayLeaves,...dayMissions,...corrections.filter(q=>q.date===date)].some(q=>q.status==="pending_head"||q.status==="pending_hr");
    const invalidOnly=!observed&&punches.some(p=>p.invalid);
    const completePair=observed&&!calculation.incomplete;
    const off=calculation.required===0;
    const employed=employment?date>=employment.start_date&&(!employment.end_date||date<=employment.end_date):null;
    const verified=coverageDays.get(date)===true;
    const fullyExcused=!off&&!observed&&calculation.absence===0;
    const definitive=!ongoing&&employed===true&&!calculation.incomplete&&!invalidOnly&&(off||verified);
    // Calculate scheduled absence from available records, even before a full A5 snapshot.
    // Verification and employment boundaries still govern final payroll figures.
    const estimable=!ongoing&&employed!==false&&!calculation.incomplete&&!invalidOnly;
    const state=employed===false?"outside":ongoing?"ongoing":calculation.incomplete||invalidOnly?"incomplete":off?"off":completePair?"recorded":fullyExcused?"excused":"absent";
    rows.push({...calculation,state,holiday:holidays.find(h=>h.date===date)?.name||null,employed,definitive,
      incomplete:calculation.incomplete||invalidOnly,pending,
      scheduledMinutes:calculation.required,arrivalDelay:calculation.incomplete||invalidOnly?null:calculation.late,
      approvedCoverageMinutes:!observed&&!invalidOnly?calculation.leave+calculation.mission:null,
      required:employed===false?0:ongoing?null:calculation.required,
      entry:calculation.punchCount===1&&punches.filter(p=>!p.invalid)[0]?.direction==="unknown"?null:calculation.entry,
      presence:completePair?calculation.presence:observed||invalidOnly?null:estimable?0:null,
      late:estimable?calculation.late:off&&!ongoing?0:null,
      absence:estimable?calculation.absence:off&&!ongoing?0:null,
      overtime:completePair&&!ongoing?calculation.overtime:off&&!observed?0:null,
      leave:calculation.incomplete?null:calculation.leave,
      mission:calculation.incomplete?null:calculation.mission,
      finalAbsence:null,coverage:verified?"verified":coverageDays.has(date)?"imported":"unverified",
      punches:punches.map(({occurred_at,direction,source,invalid})=>({time:occurred_at.slice(11,16),direction,source,invalid})),
      leaves:dayLeaves,missions:dayMissions,corrections:corrections.filter(q=>q.date===date)});
  }
  const eligible=rows.filter(r=>r.employed!==false&&r.absence!==null&&r.late!==null);
  const summary=summarizeDays(eligible);
  const estimates=new Map(summary.rows.map(r=>[r.date,r]));
  // Bound the amount of grace already consumed by completed earlier days.
  // An uncertain day can consume up to the remaining allowance, but cannot
  // undo allowance consumed by earlier definitive days.
  let minUsed=0,maxUsed=0;
  const resultRows=rows.map(r=>{
    const estimate=estimates.get(r.date);
    let finalAbsence=null;
    if(r.definitive&&r.absence!==null&&r.late!==null){
      const eligibleLate=Math.min(r.absence,r.late);
      const minAllowance=Math.min(eligibleLate,Math.max(0,MONTHLY_GRACE-maxUsed));
      const maxAllowance=Math.min(eligibleLate,Math.max(0,MONTHLY_GRACE-minUsed));
      if(minAllowance===maxAllowance)finalAbsence=r.absence-minAllowance;
      minUsed=Math.min(MONTHLY_GRACE,minUsed+eligibleLate);
      maxUsed=Math.min(MONTHLY_GRACE,maxUsed+eligibleLate);
    }else if(r.employed!==false&&r.state!=="off"&&r.state!=="ongoing"&&r.required!==0){
      maxUsed=MONTHLY_GRACE;
    }
    return {...r,allowance:estimate?.allowance??null,estimatedAbsence:estimate?.finalAbsence??null,finalAbsence};
  });
  const sum=field=>resultRows.filter(r=>r.employed!==false&&r.state!=="ongoing").reduce((n,r)=>n+(r[field]??0),0);
  const relevant=resultRows.filter(r=>r.employed!==false&&r.state!=="off"&&r.state!=="ongoing");
  const provisional=!employment||relevant.some(r=>r.finalAbsence===null);
  return {month:key,start,end,asOf,employment:employment||null,coverage:relevant.length&&relevant.every(r=>r.coverage==="verified")?"verified":"unverified",provisional,ongoing:resultRows.some(r=>r.state==="ongoing"),graceLimit:MONTHLY_GRACE,
    totals:{required:sum("required"),presence:sum("presence"),leave:sum("leave"),mission:sum("mission"),overtime:sum("overtime"),late:sum("late"),allowance:sum("allowance"),estimatedAbsence:sum("estimatedAbsence"),finalAbsence:provisional?null:sum("finalAbsence"),unknownDays:rows.filter(r=>r.state==="unknown").length,absentDays:relevant.filter(r=>r.state==="absent").length,unverifiedDays:relevant.filter(r=>r.coverage!=="verified").length,incompleteDays:rows.filter(r=>r.incomplete).length,observedDays:rows.filter(r=>r.punchCount>0).length},
    rows:resultRows};
}
