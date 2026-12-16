import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {ledger,today} from "../leave.mjs";
import {finalizeLeave} from "../approval.mjs";
import {decorateRequest} from "../request-lifecycle.mjs";
import {reconcileApprovedLeaves} from "./reconcile-leave.mjs";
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
 pair("2020-12-13","09:55","18:00");coverage("2020-12-13");
 pair("2020-12-14","10:00","18:00");coverage("2020-12-14");
 pair("2020-12-15","11:00","18:00");coverage("2020-12-15");
 pair("2020-12-16","10:00",null);coverage("2020-12-16");
 pair("2020-12-19","10:00","18:00");coverage("2020-12-19",0);
 pair("2020-12-20","10:00","18:00","HR");coverage("2020-12-20");
 const before=l.summary(1).balance_minutes;
 assert.equal(reconcileApprovedLeaves(db),2);
 assert.equal(l.summary(1).balance_minutes,before+480+120-60);
 for(const id of [1,2])assert.equal(decorateRequest(db,"leave",get(id)).status,"revoked");
 for(const id of [3,4,5,6])assert.equal(get(id).status,"approved");
 assert.equal(reconcileApprovedLeaves(db),0);
 assert.equal(l.summary(1).balance_minutes,before+540);
 assert.equal(db.prepare("SELECT count(*) n FROM leave_allocations").get().n,6);
 assert.equal(db.prepare("SELECT count(*) n FROM request_changes WHERE action='revoked'").get().n,2);
 }finally{db.close()}
});
