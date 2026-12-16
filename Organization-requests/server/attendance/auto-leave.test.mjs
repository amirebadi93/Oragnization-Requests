import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {submissionRoute,autoApproveLeave} from "../approval.mjs";
import {ledger,today,validateLeaveType} from "../leave.mjs";
test("automatic leave routing, deduction and rollback",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT'),(2,'HR')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,?,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind,dep] of [[1,"head",1],[2,"hr_manager",2],[3,"hr_client",2],[4,"employee",1]])add.run(id,String(id),"Test",kind,id+"@example.invalid","u"+id,"unused",dep,kind);
 db.exec("UPDATE departments SET head_user_id=1 WHERE id=1; UPDATE departments SET head_user_id=2 WHERE id=2");
 const leave=ledger(db),a=(id,kind,department_id)=>({id,kind,department_id});
 const submit=(u,type,lt="استحقاقی",options={})=>{
 db.exec("BEGIN IMMEDIATE");
 try{
 const route=submissionRoute(db,u);
 const id=Number(db.prepare("INSERT INTO requests(user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,days,leavetype,replacement) VALUES(?,?,?,'Test',?,'2020-12-13','2020-12-13',?,?,?,?,'Test')").run(u.id,route.departmentId,route.headId,type,type==="hourly"?"10:00":null,type==="hourly"?"11:00":null,type==="daily"?1:null,validateLeaveType(lt)).lastInsertRowid);
 db.prepare("INSERT INTO request_leave_cost VALUES(?,?,1)").run(id,type==="daily"?480:60);
 autoApproveLeave(db,id,u,route,leave,options);
 db.exec("COMMIT");
 return db.prepare("SELECT * FROM requests WHERE id=?").get(id);
 }catch(e){db.exec("ROLLBACK");throw e}
 };
 const head=a(1,"head",1),hr=a(2,"hr_manager",2),client=a(3,"hr_client",2),employee=a(4,"employee",1);
 assert.equal(submit(head,"daily").status,"pending_hr");
 assert.equal(submit(head,"hourly").status,"pending_hr");
 assert.equal(submit(client,"daily").status,"pending_head");
 assert.equal(submit(employee,"daily").status,"pending_head");
 assert.throws(()=>submit(hr,"daily"),/مانده/);
 assert.equal(db.prepare("SELECT count(*) n FROM requests").get().n,4);
 db.prepare("INSERT INTO leave_accounts(user_id,effective_date,opening_minutes,actor_id) VALUES(?,?,1200,?)").run(2,today(),2);
 const q=submit(hr,"daily");assert.equal(q.status,"approved");
 assert.equal(submit(hr,"hourly").status,"approved");
 assert.equal(submit(hr,"daily","استعلاجی").status,"approved");
 assert.equal(leave.summary(2).balance_minutes,660);
 for(const [category,field] of [["استعلاجی","sick_minutes"],["بدون حقوق","unpaid_minutes"]]){
  const request=submit(hr,"hourly",category);
  assert.equal(request.leavetype,category);
  assert.equal(request.status,"approved");
  const allocation=db.prepare("SELECT * FROM leave_allocations WHERE request_id=?").get(request.id);
  assert.equal(allocation[field],60);
  assert.equal(allocation.paid_minutes,0);
  assert.equal(leave.summary(2).balance_minutes,660);
  const pending=submit(client,"hourly",category);
  assert.equal(pending.leavetype,category);
  assert.equal(pending.status,"pending_head");
 }
 assert.throws(()=>submit(hr,"hourly","invalid"),e=>e.status===400);
 const grant=submit(hr,"daily");assert.equal(grant.status,"approved");
 assert.throws(()=>submit(hr,"daily"),/مازاد/);
 const split=submit(hr,"daily","استحقاقی",{excess_mode:"unpaid",expected_excess:300});
 assert.equal(leave.summary(2).balance_minutes,0);
 const a1=db.prepare("SELECT * FROM leave_allocations WHERE request_id=?").get(split.id);assert.equal(a1.paid_minutes,180);assert.equal(a1.unpaid_minutes,300);
 const bonus=submit(hr,"hourly","استحقاقی",{excess_mode:"grant",expected_excess:60});assert.equal(leave.summary(2).balance_minutes,0);assert.equal(db.prepare("SELECT extra_minutes FROM leave_allocations WHERE request_id=?").get(bonus.id).extra_minutes,60);
 const sick=submit(hr,"hourly","استحقاقی",{excess_mode:"sick",expected_excess:60});assert.equal(db.prepare("SELECT sick_minutes FROM leave_allocations WHERE request_id=?").get(sick.id).sick_minutes,60);
 for(const [category,field] of [["استعلاجی","sick_minutes"],["بدون حقوق","unpaid_minutes"]]){
  const request=submit(hr,"hourly",category);
  assert.equal(db.prepare("SELECT * FROM leave_allocations WHERE request_id=?").get(request.id)[field],60);
  assert.equal(leave.summary(2).balance_minutes,0);
 }
 assert.deepEqual(db.prepare("SELECT stage,self_approval FROM request_actions WHERE request_id=? ORDER BY id").all(q.id).map(x=>[x.stage,x.self_approval]),[["head",1],["hr",1]]);
 }finally{db.close()}
});

test("both leave forms require a valid paid, sick or unpaid category",()=>{
 for(const category of ["استحقاقی","استعلاجی","بدون حقوق"])assert.equal(validateLeaveType(category),category);
 for(const category of [undefined,null,"","other",123])assert.throws(()=>validateLeaveType(category),e=>e.status===400);
});
