import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {ledger,today} from "../leave.mjs";
import {finalizeLeave} from "../approval.mjs";
import {decorateRequest} from "../request-lifecycle.mjs";
import {reconcileApprovedLeaves,actualAllocation} from "./reconcile-leave.mjs";
import {importRows} from "./import.mjs";
test("verified full device presence revokes unused approved leave once and reverses only actual debit and grant",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind] of [[1,"employee"],[2,"hr_manager"]])add.run(id,String(id),"Test",kind,id+"@test.invalid","u"+id,"unused",kind);
 db.exec("UPDATE departments SET head_user_id=2 WHERE id=1");
 const l=ledger(db),actor={id:2,kind:"hr_manager"};
 // Use the current accounting date for ledger entries; older work dates are test data.
 const effective=today();
 l.initialize(1,2,effective);
 const insert=db.prepare("INSERT INTO requests(id,user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,days,leavetype,replacement,status) VALUES(?,1,1,2,'Employee',?,?,?,?,?,?,'استحقاقی','Test','approved')");
 const c=db.prepare("INSERT INTO request_leave_cost VALUES(?,?,?)");
 const get=id=>db.prepare("SELECT * FROM requests WHERE id=?").get(id);
 const pair=(d,a,b,source="A5",invalid=0)=>{
  for(const [t,dir] of [[a,"entry"],[b,"exit"]])if(t)db.prepare("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key,raw_status) VALUES(1,'1',?,?,?,?,?)").run(d+" "+t+":00",dir,source,d+t,JSON.stringify({Invalid:invalid}));
 };
 const coverage=(d,v=1)=>db.prepare("INSERT INTO attendance_coverage(date,imported_at,verified,snapshot_complete,stale_count) VALUES(?,CURRENT_TIMESTAMP,?,1,0)").run(d,v);
 // One full day, one hourly request fully covered, one partial, one single punch,
 // one unverified day and one HR-only correction.
 for(const [id,d,type,st,et,m] of [[1,"2020-12-13","daily",null,null,480],[2,"2020-12-14","hourly","12:00","14:00",120],[3,"2020-12-15","hourly","10:00","12:00",120],[4,"2020-12-16","hourly","10:00","12:00",120],[5,"2020-12-19","hourly","10:00","12:00",120],[6,"2020-12-20","hourly","10:00","12:00",120]]){
  insert.run(id,type,d,d,st,et,type==="daily"?1:null);c.run(id,m,1);
 }
 // Simulate ordinary approval debits and a request-specific grant.
 finalizeLeave(db,get(1),actor,l);
 finalizeLeave(db,get(2),actor,l);
 for(const id of [3,4,5,6])finalizeLeave(db,get(id),actor,l);
 l.add(1,effective,"adjustment",60,"grant:request:2",null,2,"Test grant");
 db.exec("UPDATE leave_allocations SET extra_minutes=60 WHERE request_id=2");
 pair("2020-12-13","09:55","18:00");coverage("2020-12-13");
 pair("2020-12-14","10:00","18:00");coverage("2020-12-14");
 pair("2020-12-15","11:00","18:00");coverage("2020-12-15");
 pair("2020-12-16","10:00",null);coverage("2020-12-16");
 pair("2020-12-19","10:00","18:00");coverage("2020-12-19",0);
 pair("2020-12-20","10:00","18:00","HR");coverage("2020-12-20");
 const before=l.summary(1).balance_minutes;
 assert.equal(reconcileApprovedLeaves(db),2);
 assert.equal(l.summary(1).balance_minutes,before+480+120-60+60);
 for(const id of [1,2])assert.equal(decorateRequest(db,"leave",get(id)).status,"revoked");
 for(const id of [3,4,5,6])assert.equal(get(id).status,"approved");
 const partial=decorateRequest(db,"leave",get(3));
 assert.equal(partial.status,"approved");assert.equal(partial.usage.requested_minutes,120);assert.equal(partial.usage.present_minutes,60);assert.equal(partial.usage.used_minutes,60);assert.equal(partial.usage.refund_minutes,60);
 assert.equal(partial.starttime,"10:00");assert.equal(partial.endtime,"12:00");
 assert.equal(reconcileApprovedLeaves(db),0);
 assert.equal(l.summary(1).balance_minutes,before+600);
 assert.equal(db.prepare("SELECT count(*) n FROM leave_allocations").get().n,6);
 assert.equal(db.prepare("SELECT count(*) n FROM request_changes WHERE action='revoked'").get().n,2);
 // Later verified source changes can adjust an approved partial settlement.
 db.exec("UPDATE attendance_events SET occurred_at='2020-12-15 11:30:00' WHERE source_event_key='2020-12-1511:00'");
 assert.equal(reconcileApprovedLeaves(db),0);
 assert.equal(decorateRequest(db,"leave",get(3)).usage.used_minutes,90);
 assert.equal(l.summary(1).balance_minutes,before+570);
 db.exec("UPDATE attendance_events SET occurred_at='2020-12-15 10:00:00' WHERE source_event_key='2020-12-1511:00'");
 assert.equal(reconcileApprovedLeaves(db),1);
 assert.equal(l.summary(1).balance_minutes,before+660);
 assert.equal(decorateRequest(db,"leave",get(3)).status,"revoked");
 assert.equal(reconcileApprovedLeaves(db),0);
 }finally{db.close()}
});

test("actual absence retains ordinary paid allocation before approved excess",()=>{
 assert.deepEqual(actualAllocation({paid_minutes:300,sick_minutes:180,unpaid_minutes:0,extra_minutes:0},360),{paid_minutes:300,sick_minutes:60,unpaid_minutes:0,extra_minutes:0});
 assert.deepEqual(actualAllocation({paid_minutes:300,sick_minutes:0,unpaid_minutes:180,extra_minutes:0},120),{paid_minutes:120,sick_minutes:0,unpaid_minutes:0,extra_minutes:0});
 assert.deepEqual(actualAllocation({paid_minutes:480,sick_minutes:0,unpaid_minutes:0,extra_minutes:180},360),{paid_minutes:360,sick_minutes:0,unpaid_minutes:0,extra_minutes:60});
 assert.deepEqual(actualAllocation({paid_minutes:0,sick_minutes:0,unpaid_minutes:480,extra_minutes:0},0),{paid_minutes:0,sick_minutes:0,unpaid_minutes:0,extra_minutes:0});
});

test("previously verified absence becomes provisional when a later import has only one punch",()=>{
 const db=new DatabaseSync(":memory:");
 try{
  db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO departments(id,name) VALUES(1,'IT')");
  const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
  for(const [id,kind] of [[1,"employee"],[2,"hr_manager"]])add.run(id,String(id),"Test",kind,id+"@test.invalid","u"+id,"unused",kind);
  db.exec("UPDATE departments SET head_user_id=2 WHERE id=1");
  const l=ledger(db);l.initialize(1,2,today());
  db.exec("INSERT INTO requests(id,user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,leavetype,replacement,status) VALUES(1,1,1,2,'Employee','hourly','2020-12-13','2020-12-13','10:00','14:00','استحقاقی','Test','approved');INSERT INTO request_leave_cost VALUES(1,240,1)");
  const get=()=>db.prepare("SELECT * FROM requests WHERE id=1").get();
  const usage=()=>decorateRequest(db,"leave",get()).usage;
  finalizeLeave(db,get(),{id:2,kind:"hr_manager"},l);
  const snapshot={start:"2020-12-13",end:"2020-12-14"};
  const raw=t=>({BadgeNumber:"1",CheckTime:"2020-12-13 "+t+":00",CheckType:0,MachineNumber:99,VerifyMode:0,Invalid:0,OriginalCheckType:null,Source:null});
  importRows(db,[],snapshot);
  assert.equal(usage().attendance_verified,true);assert.equal(usage().used_minutes,240);
  const before=l.summary(1);
  importRows(db,[raw("10:00")],snapshot);
  assert.equal(usage().attendance_verified,false);
  assert.equal(usage().used_minutes,240);assert.equal(usage().refund_minutes,0);
  assert.equal(l.summary(1).balance_minutes,before.balance_minutes);
  assert.equal(l.summary(1).transactions.length,before.transactions.length);
  assert.equal(decorateRequest(db,"leave",{...get(),user_id:undefined}).usage.attendance_verified,false);
  importRows(db,[raw("10:00"),raw("18:00")],snapshot);
  assert.equal(usage().attendance_verified,true);
  assert.equal(usage().used_minutes,0);
  assert.equal(decorateRequest(db,"leave",get()).status,"revoked");
  assert.equal(l.summary(1).balance_minutes,before.balance_minutes+240);
  const after=l.summary(1);
  importRows(db,[raw("10:00"),raw("18:00")],snapshot);
  assert.equal(l.summary(1).transactions.length,after.transactions.length);
 }finally{db.close()}
});
