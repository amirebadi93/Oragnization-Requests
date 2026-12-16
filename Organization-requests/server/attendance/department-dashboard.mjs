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
// Availability is an operational estimate, not a payroll or live occupancy record.
export function departmentDashboard(db,actorId,now=new Date()){
 const dep=db.prepare("SELECT d.id,d.name FROM departments d JOIN users u ON u.id=d.head_user_id AND u.department_id=d.id JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.active=1 AND r.kind IN ('head','hr_manager','hr_client','admin') AND NOT EXISTS(SELECT 1 FROM account_login_blocks b WHERE b.user_id=u.id)").get(actorId);
 if(!dep)throw Object.assign(new Error("دسترسی به پیشخوان مدیران مجاز نیست"),{status:403});
 const {date,time}=departmentClock(now),tomorrow=next(date),n=minute(time);
 const all=(s,...a)=>db.prepare(s).all(...a);
 // All authorized department heads receive the same minimal company roster.
 // Never return leave categories, reasons, balances, or personal identifiers.
 const staff=all("SELECT u.id,u.first_name||' '||u.last_name AS name,COALESCE(d.name,'بدون واحد') AS department,e.start_date,e.end_date FROM users u LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN employment_periods e ON e.user_id=u.id WHERE u.active=1 AND u.punch_id<>'SYSTEM-ADMIN' ORDER BY department,u.last_name,u.first_name,u.id");
 const holidays=all("SELECT date FROM holidays WHERE date BETWEEN ? AND ?",date,tomorrow).map(x=>x.date);
 const shift=schedule(date,holidays),tomorrowShift=schedule(tomorrow,holidays);
 const leaves=all("SELECT q.user_id,q.type,q.date,q.enddate,q.starttime,q.endtime,o.intervals_json FROM requests q JOIN users u ON u.id=q.user_id LEFT JOIN leave_overlap o ON o.request_id=q.id WHERE u.active=1 AND q.status='approved' AND q.date<=? AND q.enddate>=?",tomorrow,date);
 const missions=all("SELECT q.user_id,q.starttime,q.endtime,q.approved_starttime,q.approved_endtime FROM attendance_requests q JOIN users u ON u.id=q.user_id WHERE u.active=1 AND q.kind='mission' AND q.status='approved' AND q.date=?",date);
 const events=all("SELECT e.user_id,e.occurred_at,e.direction,e.source,e.raw_status,e.imported_at FROM attendance_events e JOIN users u ON u.id=e.user_id WHERE u.active=1 AND e.occurred_at>=? AND e.occurred_at<=? ORDER BY e.occurred_at",date+" 00:00:00",date+" "+time+":59").map(normalize);
 const byUser=rows=>{const grouped=new Map();for(const r of rows){if(!grouped.has(r.user_id))grouped.set(r.user_id,[]);grouped.get(r.user_id).push(r);}return grouped;};
 const leavesByUser=byUser(leaves),missionsByUser=byUser(missions),eventsByUser=byUser(events);
 const todayRows=[],nextLeaves=[];
 const activeAt=windows=>windows.some(([a,b])=>a<=n&&n<b);
 for(const u of staff){
  const person={id:u.id,name:u.name,department:u.department};
  const own=leavesByUser.get(u.id)||[];
  if(employed(u,tomorrow)&&tomorrowShift){
   const windows=leaveWindows(own,tomorrow,holidays,tomorrowShift);
   if(windows.length)nextLeaves.push({...person,intervals:times(windows),fullDay:intervalMinutes(windows)===tomorrowShift[1]-tomorrowShift[0]});
  }
  if(!employed(u,date))continue;
  const punches=eventsByUser.get(u.id)||[];
  const leave=leaveWindows(own,date,holidays,shift),mission=missionWindows(missionsByUser.get(u.id)||[],shift);
  const uncovered=shift?subtractIntervals([shift],mergeIntervals([...leave,...mission])):[];
  const p=calculateDay({date,events:punches,holidays});
  const valid=punches.filter(e=>!e.invalid);
  const last=valid.at(-1),lastDirections=new Set(valid.filter(e=>e.occurred_at===last?.occurred_at&&e.direction!=="unknown").map(e=>e.direction));
  const direction=lastDirections.size===1?[...lastDirections][0]:"unknown";
  let state;
  if(!shift)state="off";
  else if(activeAt(leave))state="on_leave";
  else if(activeAt(mission))state="on_mission";
  else if(!p.punchCount&&punches.length||p.incomplete&&(p.punchCount>1||n>=shift[1]||direction==="exit")&&direction!=="exit")state="incomplete";
  else if(p.punchCount){
   if(lastDirections.size>1||p.incomplete&&p.punchCount>1)state="incomplete";
   else if(direction==="exit")state="exited";
   else if(n>=shift[1])state=p.incomplete?"incomplete":"recorded";
   else if(direction==="entry"||p.punchCount===1)state="likely_present";
   else state="recorded";
  }
  else if(!uncovered.length)state="excused";
  else if(n<uncovered[0][0])state="not_due";
  else state="not_arrived";
  todayRows.push({...person,state,lastPunch:last?.occurred_at.slice(11,16)??null,expectedFrom:uncovered.length?clock(uncovered[0][0]):null,leave:times(leave),mission:times(mission)});
 }
 const counts=Object.fromEntries(["off","incomplete","recorded","excused","not_due","not_arrived","likely_present","exited","on_leave","on_mission"].map(k=>[k,todayRows.filter(r=>r.state===k).length]));
 const lastRecordImport=events.filter(e=>e.source==="A5").reduce((latest,e)=>!latest||e.imported_at>latest?e.imported_at:latest,null);
 return {date,time,tomorrow,shift:shift?times([shift])[0]:null,tomorrowShift:tomorrowShift?times([tomorrowShift])[0]:null,counts,total:todayRows.length,lastRecordImport,today:todayRows,tomorrowLeave:nextLeaves};
}
