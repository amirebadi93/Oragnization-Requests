import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {ledger,today} from "../leave.mjs";
import {finalizeLeave} from "../approval.mjs";
import {assertNoLeaveConflict,effectiveDayLeaves} from "../leave-overlap.mjs";
import {reconcileApprovedLeaves} from "./reconcile-leave.mjs";
import {decorateRequest} from "../request-lifecycle.mjs";
import {calculateDay} from "./calculate.mjs";
function fixture(){
 const db=new DatabaseSync(":memory:");db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind] of [[1,"employee"],[2,"hr_manager"]])add.run(id,String(id),"Test",kind,id+"@test.invalid","u"+id,"unused",kind);
 db.exec("UPDATE departments SET head_user_id=2 WHERE id=1");
 return db;
}
const day="2020-12-13",hour=(starttime,endtime,date=day)=>({type:"hourly",date,enddate:date,starttime,endtime});
function insert(db,id,q,status="approved"){
 db.prepare("INSERT INTO requests(id,user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,days,leavetype,replacement,status) VALUES(?,1,1,2,'Employee',?,?,?,?,?,?,'استحقاقی','Test',?)").run(id,q.type,q.date,q.enddate,q.starttime??null,q.endtime??null,q.type==="daily"?1:null,status);
 const minutes=q.type==="daily"?480:(Number(q.endtime.slice(0,2))-Number(q.starttime.slice(0,2)))*60;
 db.prepare("INSERT INTO request_leave_cost VALUES(?,?,1)").run(id,minutes);
 return db.prepare("SELECT * FROM requests WHERE id=?").get(id);
}
test("leave overlap guard blocks pending and approved conflicts, allows adjacency and rejects conflicting final approvals",()=>{
 const db=fixture();
 try{
  insert(db,1,hour("10:00","14:00"),"pending_head");
  assert.throws(()=>assertNoLeaveConflict(db,1,hour("12:00","16:00")),e=>e.status===409);
  assert.doesNotThrow(()=>assertNoLeaveConflict(db,1,hour("14:00","16:00")));
  assert.doesNotThrow(()=>assertNoLeaveConflict(db,1,hour("10:00","14:00"),1));
  assert.doesNotThrow(()=>assertNoLeaveConflict(db,2,hour("10:00","14:00")));
  assert.throws(()=>assertNoLeaveConflict(db,1,{type:"daily",date:day,enddate:day}),e=>e.status===409);
  assert.doesNotThrow(()=>assertNoLeaveConflict(db,1,hour("12:00","16:00"),0,{approvedOnly:true}));
  db.exec("UPDATE requests SET status='approved' WHERE id=1");
  assert.throws(()=>assertNoLeaveConflict(db,1,hour("12:00","16:00"),0,{approvedOnly:true}),e=>e.status===409);
  db.exec("UPDATE requests SET status='rejected' WHERE id=1");
  assert.doesNotThrow(()=>assertNoLeaveConflict(db,1,hour("12:00","16:00")));
 }finally{db.close()}
});
test("existing overlapping approvals refund duplicate paid minutes once and reconcile actual attendance on unique intervals",()=>{
 const db=fixture();
 try{
  const l=ledger(db),actor={id:2,kind:"hr_manager"};l.initialize(1,2,today());
  const first=insert(db,1,hour("10:00","14:00")),second=insert(db,2,hour("12:00","16:00")),third=insert(db,3,hour("12:00","13:00"));
  for(const q of [first,second,third])finalizeLeave(db,q,actor,l);
  const get=id=>decorateRequest(db,"leave",db.prepare("SELECT * FROM requests WHERE id=?").get(id));
  assert.equal(l.summary(1).balance_minutes,660);
  assert.equal(reconcileApprovedLeaves(db),0);
  assert.equal(get(2).usage.overlap_minutes,120);assert.equal(get(2).usage.present_minutes,0);assert.equal(get(2).usage.used_minutes,120);
  assert.equal(get(3).usage.used_minutes,0);assert.equal(get(3).status,"approved");
  assert.equal(l.summary(1).balance_minutes,840);
  assert.equal(reconcileApprovedLeaves(db),0);assert.equal(l.summary(1).balance_minutes,840);
  db.prepare("INSERT INTO attendance_coverage(date,imported_at,verified,snapshot_complete,stale_count) VALUES(?,CURRENT_TIMESTAMP,1,1,0)").run(day);
  for(const [t,dir] of [["13:00","entry"],["15:00","exit"]])db.prepare("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key) VALUES(1,'1',?,?,'A5',?)").run(day+" "+t+":00",dir,t);
  assert.equal(reconcileApprovedLeaves(db),0);
  assert.equal(get(1).usage.used_minutes,180);
  assert.equal(get(2).usage.present_minutes,60);assert.equal(get(2).usage.used_minutes,60);
  assert.equal(l.summary(1).balance_minutes,960);
  assert.equal(l.summary(1).monthly_used_minutes,240);
  const rows=[get(1),get(2),get(3)];
  const result=calculateDay({date:day,leaves:effectiveDayLeaves(rows,day,[]),events:[{occurred_at:day+" 13:00:00",direction:"entry"},{occurred_at:day+" 15:00:00",direction:"exit"}]});
  assert.equal(result.approvedLeaveMinutes,360);assert.equal(result.leave,240);
  assert.equal(reconcileApprovedLeaves(db),0);assert.equal(l.summary(1).balance_minutes,960);
  assert.equal(db.prepare("SELECT count(*) n FROM leave_allocations").get().n,3);
 }finally{db.close()}
});
