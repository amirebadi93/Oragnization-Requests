import {schedule} from "./attendance/calculate.mjs";
const next=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
export const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
export const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
export function mergeIntervals(items){
 const out=[];
 for(const [a,b] of items.filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0])){
  const last=out.at(-1);
  if(last&&a<=last[1])last[1]=Math.max(last[1],b);
  else out.push([a,b]);
 }
 return out;
}
export const intervalMinutes=items=>mergeIntervals(items).reduce((n,[a,b])=>n+b-a,0);
export function intersectIntervals(a,b){
 return mergeIntervals(a.flatMap(([x,y])=>b.map(([s,e])=>[Math.max(x,s),Math.min(y,e)])));
}
export function subtractIntervals(a,b){
 let remaining=mergeIntervals(a);
 for(const [x,y] of mergeIntervals(b))remaining=remaining.flatMap(([s,e])=>y<=s||x>=e?[[s,e]]:[[s,Math.min(e,x)],[Math.max(s,y),e]].filter(([m,n])=>n>m));
 return remaining;
}
export function leaveIntervals(q,d,holidays=[]){
 if(d<q.date||d>(q.enddate||q.date))return [];
 const shift=schedule(d,holidays);
 if(!shift)return [];
 if(q.type==="daily")return [shift];
 return [[minute(q.starttime),minute(q.endtime)]];
}
// Shared guard for create, edit and final review. Compare actual working-day
// intervals, not just date ranges; touching endpoints are allowed.
export function assertNoLeaveConflict(db,userId,q,excludeId=0,{approvedOnly=false}={}){
 const holidays=db.prepare("SELECT date FROM holidays").all().map(x=>x.date);
 const others=db.prepare("SELECT * FROM requests WHERE user_id=? AND id<>? AND date<=? AND enddate>=? AND status IN ("+(approvedOnly?"'approved'":"'pending_head','pending_hr','approved'")+")").all(userId,excludeId,q.enddate||q.date,q.date);
 for(const other of others){
  const first=q.date>other.date?q.date:other.date,last=(q.enddate||q.date)<other.enddate?(q.enddate||q.date):other.enddate;
  for(let d=first;d<=last;d=next(d)){
   if(intervalMinutes(intersectIntervals(leaveIntervals(q,d,holidays),leaveIntervals(other,d,holidays))))throw Object.assign(new Error("بازه زمانی مرخصی با درخواست در انتظار بررسی یا تأییدشده تداخل دارد"),{status:409});
  }
 }
}
// Earliest final approval owns each minute. Keep historical exclusions even
// after an earlier request is revoked for attendance. No mutation of requests.
export function overlapPlan(db,holidays){
 const all=db.prepare("SELECT q.*,c.minutes AS cost_minutes,(SELECT id FROM request_actions a WHERE a.request_id=q.id AND a.stage='hr' AND a.decision='approve') AS approval_order FROM requests q LEFT JOIN request_leave_cost c ON c.request_id=q.id WHERE q.status='approved' ORDER BY COALESCE(approval_order,0),q.id").all();
 const occupied=new Map(),plans=[];
 for(const q of all){
  const old=db.prepare("SELECT intervals_json FROM leave_overlap WHERE request_id=?").get(q.id);
  const previous=old?JSON.parse(old.intervals_json):{};
  const exclusions={};
  for(let d=q.date;d<=q.enddate;d=next(d)){
   const current=leaveIntervals(q,d,holidays);
   if(!current.length)continue;
   const key=q.user_id+":"+d,prior=occupied.get(key)||[];
   const duplicated=intersectIntervals(current,mergeIntervals([...prior,...(previous[d]||[])]));
   if(duplicated.length)exclusions[d]=duplicated;
   occupied.set(key,mergeIntervals([...prior,...current]));
  }
  const minutes=Object.values(exclusions).reduce((n,x)=>n+intervalMinutes(x),0);
  plans.push({q,exclusions,minutes});
 }
 return plans;
}
export function effectiveDayLeaves(rows,date,holidays){
 return rows.flatMap(q=>{
  if(q.status!=="approved")return [];
  return subtractIntervals(leaveIntervals(q,date,holidays),q.overlap_intervals?.[date]||[]).map(([a,b])=>({...q,type:"hourly",date,enddate:date,starttime:clock(a),endtime:clock(b)}));
 });
}
