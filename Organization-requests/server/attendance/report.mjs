import { calculateDay, monthKey, MONTHLY_GRACE, summarizeDays } from "./calculate.mjs";
import { today } from "../leave.mjs";
import { jalaliToISO } from "../../src/jalali.js";

const nextDay = date => new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
function monthStart(key) {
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
  const events=all("SELECT occurred_at,direction,source,raw_status FROM attendance_events WHERE user_id=? AND occurred_at>=? AND occurred_at<? ORDER BY occurred_at",userId,start+" 00:00:00",nextDay(end)+" 00:00:00").map(normalizedEvent);
  const leaves=all("SELECT id,type,date,enddate,starttime,endtime,leavetype,status FROM requests WHERE user_id=? AND date<=? AND enddate>=? ORDER BY date,id",userId,end,start);
  const missions=all("SELECT id,date,starttime,endtime,approved_starttime,approved_endtime,location,status FROM attendance_requests WHERE user_id=? AND kind='mission' AND date BETWEEN ? AND ? ORDER BY date,id",userId,start,end);
  const holidays=all("SELECT date,name FROM holidays WHERE date BETWEEN ? AND ?",start,end);
  const holidayDates=holidays.map(h=>h.date);
  const rows=[];
  for(let date=start;date<=end;date=nextDay(date)) {
    const punches=events.filter(e=>e.occurred_at.slice(0,10)===date);
    const dayLeaves=leaves.filter(q=>q.date<=date&&q.enddate>=date);
    const dayMissions=missions.filter(q=>q.date===date);
    const calculation=calculateDay({date,events:punches,leaves:dayLeaves,missions:dayMissions.map(q=>({...q,starttime:q.approved_starttime||q.starttime,endtime:q.approved_endtime||q.endtime})),holidays:holidayDates});
    const observed=calculation.punchCount>0, ongoing=date===asOf;
    const completePair=observed&&!calculation.incomplete;
    const off=calculation.required===0;
    // Until verified source coverage and employment dates are configured, no
    // missing punch day is treated as absence. All calculated deficits are estimates.
    const fullyExcused=!off&&!observed&&calculation.absence===0;
    const estimable=!ongoing&&(completePair||fullyExcused);
    const state=ongoing?"ongoing":calculation.incomplete?"incomplete":off?"off":completePair?"recorded":fullyExcused?"excused":"unknown";
    rows.push({...calculation,state,holiday:holidays.find(h=>h.date===date)?.name||null,
      entry:calculation.punchCount===1&&punches.filter(p=>!p.invalid)[0]?.direction==="unknown"?null:calculation.entry,
      presence:completePair?calculation.presence:observed?null:off?0:null,
      late:estimable?calculation.late:off&&!ongoing?0:null,
      absence:estimable?calculation.absence:off&&!ongoing?0:null,
      overtime:completePair&&!ongoing?calculation.overtime:off&&!observed?0:null,
      leave:calculation.incomplete?null:calculation.leave,
      mission:calculation.incomplete?null:calculation.mission,
      finalAbsence:null,coverage:"unverified",
      punches:punches.map(({occurred_at,direction,source,invalid})=>({time:occurred_at.slice(11,16),direction,source,invalid})),
      leaves:dayLeaves,missions:dayMissions});
  }
  const eligible=rows.filter(r=>r.absence!==null&&r.late!==null);
  const summary=summarizeDays(eligible);
  const estimates=new Map(summary.rows.map(r=>[r.date,r]));
  const resultRows=rows.map(r=>({...r,allowance:estimates.get(r.date)?.allowance??null,estimatedAbsence:estimates.get(r.date)?.finalAbsence??null}));
  const sum=field=>resultRows.reduce((n,r)=>n+(r[field]??0),0);
  return {month:key,start,end,asOf,coverage:"unverified",provisional:true,graceLimit:MONTHLY_GRACE,
    totals:{presence:sum("presence"),leave:sum("leave"),mission:sum("mission"),overtime:sum("overtime"),late:sum("late"),allowance:summary.totals.allowance,estimatedAbsence:summary.totals.finalAbsence,unknownDays:rows.filter(r=>r.state==="unknown").length,incompleteDays:rows.filter(r=>r.incomplete).length,observedDays:rows.filter(r=>r.punchCount>0).length},
    rows:resultRows};
}
