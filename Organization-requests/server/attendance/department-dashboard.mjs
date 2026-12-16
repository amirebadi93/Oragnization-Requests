import {calculateDay,schedule} from "./calculate.mjs";
import {clock,minute,leaveIntervals,mergeIntervals,intersectIntervals,subtractIntervals,intervalMinutes} from "../leave-overlap.mjs";
const tehran=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const next=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
export function departmentClock(now=new Date()){
 const p=Object.fromEntries(tehran.formatToParts(now).map(x=>[x.type,x.value]));
 return {date:p.year+"-"+p.month+"-"+p.day,time:p.hour+":"+p.minute};
}
const employed=(u,d)=>!u.start_date||u.start_date<=d&&(!u.end_date||u.end_date>=d);
function normalize(e){
 try{const flag=JSON.parse(e.raw_status||"{}").Invalid;return {...e,invalid:flag!=null&&flag!==0};}
 catch{return {...e,invalid:true};}
}
const times=intervals=>intervals.map(([a,b])=>({start:clock(a),end:clock(b)}));
function leaveWindows(rows,d,holidays,shift){
 if(!shift)return [];
 return intersectIntervals([shift],rows.flatMap(q=>subtractIntervals(leaveIntervals(q,d,holidays),JSON.parse(q.intervals_json||"{}")[d]||[])));
}
function missionWindows(rows,shift){
 if(!shift)return [];
 return intersectIntervals([shift],rows.map(q=>[minute(q.approved_starttime||q.starttime),minute(q.approved_endtime||q.endtime)]));
}
export function departmentDashboard(db,actorId,now=new Date()){
 // Resolve current assignment from the database, never from client input.
 const dep=db.prepare("SELECT d.id,d.name FROM departments d JOIN users u ON u.id=d.head_user_id AND u.department_id=d.id JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.active=1 AND r.kind IN ('head','hr_manager','hr_client','admin') AND NOT EXISTS(SELECT 1 FROM account_login_blocks b WHERE b.user_id=u.id)").get(actorId);
 if(!dep)throw Object.assign(new Error("دسترسی به پیشخوان واحد مجاز نیست"),{status:403});
 const {date,time}=departmentClock(now),tomorrow=next(date),n=minute(time);
 const all=(s,...a)=>db.prepare(s).all(...a);
 const staff=all("SELECT u.id,u.first_name||' '||u.last_name AS name,e.start_date,e.end_date FROM users u LEFT JOIN employment_periods e ON e.user_id=u.id WHERE u.department_id=? AND u.active=1 AND u.id<>? AND u.punch_id<>'SYSTEM-ADMIN' ORDER BY u.last_name,u.first_name,u.id",dep.id,actorId);
 const holidays=all("SELECT date FROM holidays WHERE date BETWEEN ? AND ?",date,tomorrow).map(x=>x.date);
 const shift=schedule(date,holidays),tomorrowShift=schedule(tomorrow,holidays);
 const leaves=all("SELECT q.user_id,q.type,q.date,q.enddate,q.starttime,q.endtime,o.intervals_json FROM requests q JOIN users u ON u.id=q.user_id LEFT JOIN leave_overlap o ON o.request_id=q.id WHERE u.department_id=? AND u.active=1 AND q.status='approved' AND q.date<=? AND q.enddate>=?",dep.id,tomorrow,date);
 const missions=all("SELECT q.user_id,q.starttime,q.endtime,q.approved_starttime,q.approved_endtime FROM attendance_requests q JOIN users u ON u.id=q.user_id WHERE u.department_id=? AND u.active=1 AND q.kind='mission' AND q.status='approved' AND q.date=?",dep.id,date);
 const events=all("SELECT e.user_id,e.occurred_at,e.direction,e.source,e.raw_status,e.imported_at FROM attendance_events e JOIN users u ON u.id=e.user_id WHERE u.department_id=? AND u.active=1 AND e.occurred_at>=? AND e.occurred_at<=? ORDER BY e.occurred_at",dep.id,date+" 00:00:00",date+" "+time+":59").map(normalize);
 const todayRows=[],nextLeaves=[];
 for(const u of staff){
  const own=leaves.filter(q=>q.user_id===u.id);
  if(employed(u,tomorrow)&&tomorrowShift){
   const windows=leaveWindows(own,tomorrow,holidays,tomorrowShift);
   if(windows.length)nextLeaves.push({id:u.id,name:u.name,intervals:times(windows),fullDay:intervalMinutes(windows)===tomorrowShift[1]-tomorrowShift[0]});
  }
  if(!employed(u,date))continue;
  const punches=events.filter(e=>e.user_id===u.id);
  const leave=leaveWindows(own,date,holidays,shift),mission=missionWindows(missions.filter(q=>q.user_id===u.id),shift);
  const excused=mergeIntervals([...leave,...mission]);
  const uncovered=shift?subtractIntervals([shift],excused):[];
  const p=calculateDay({date,events:punches,holidays});
  const valid=punches.filter(e=>!e.invalid);
  let state;
  if(!shift)state="off";
  else if((!p.punchCount&&punches.length)||p.incomplete&&(p.punchCount>1||n>=shift[1]||valid.every(e=>e.direction==="exit")))state="incomplete";
  else if(p.punchCount)state="recorded";
  else if(!uncovered.length)state="excused";
  else if(n<uncovered[0][0])state=excused.length?"excused":"not_due";
  else if(n>=shift[1])state="possible_absence";
  else state="not_arrived";
  todayRows.push({id:u.id,name:u.name,state,expectedFrom:uncovered.length?clock(uncovered[0][0]):null,leave:times(leave),mission:times(mission)});
 }
 const counts=Object.fromEntries(["off","incomplete","recorded","excused","not_due","possible_absence","not_arrived"].map(k=>[k,todayRows.filter(r=>r.state===k).length]));
 // This timestamp describes imported records, not device synchronization.
 const lastRecordImport=events.filter(e=>e.source==="A5").reduce((latest,e)=>!latest||e.imported_at>latest?e.imported_at:latest,null);
 return {department:dep.name,date,time,tomorrow,shift:shift?times([shift])[0]:null,tomorrowShift:tomorrowShift?times([tomorrowShift])[0]:null,counts,total:todayRows.length,lastRecordImport,today:todayRows.filter(r=>["incomplete","not_arrived","possible_absence","excused"].includes(r.state)),tomorrowLeave:nextLeaves};
}
