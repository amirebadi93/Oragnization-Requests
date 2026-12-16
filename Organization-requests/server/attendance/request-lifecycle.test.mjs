import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {attendanceRequests} from "./requests.mjs";
import {ownerRequest,withdrawRequest,recordChange,checkRevision,decorateRequest} from "../request-lifecycle.mjs";
test("owner edit only before any approval, withdrawal before final approval, stale review blocked",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind] of [[1,"employee"],[2,"head"],[3,"hr_client"],[4,"employee"]])add.run(id,String(id),"Test",kind,id+"@test.invalid","u"+id,"unused",kind);
 db.exec("UPDATE departments SET head_user_id=2 WHERE id=1");
 const a={id:1,kind:"employee",department_id:1,name:"Employee"},h={id:2,kind:"head"},hr={id:3,kind:"hr_client"},other={id:4,kind:"employee"},api=attendanceRequests(db);
 const b={kind:"forgotten",date:"2020-12-13",punch_type:"entry",starttime:"10:00",reason:"Original"};
 const q=api.submit(a,b);
 assert.throws(()=>api.edit(other,q.id,b),e=>e.status===404);
 const updated=api.edit(a,q.id,{...b,starttime:"10:15"});
 assert.equal(updated.starttime,"10:15");assert.equal(updated.revision,1);
 assert.throws(()=>api.decide(h,q.id,{decision:"approve"}),e=>e.status===409);
 api.decide(h,q.id,{decision:"approve",expected_revision:1});
 assert.throws(()=>api.edit(a,q.id,{...b,expected_revision:1}),e=>e.status===409);
 assert.equal(withdrawRequest(db,"attendance",a,q.id,1).status,"withdrawn");
 assert.equal(api.detail(a,q.id).actions.length,1);
 assert.throws(()=>api.decide(hr,q.id,{decision:"approve",expected_revision:2}));
 const q2=api.submit(a,b);api.decide(h,q2.id,{decision:"approve"});api.decide(hr,q2.id,{decision:"approve"});
 assert.throws(()=>withdrawRequest(db,"attendance",a,q2.id,0));
 db.exec("INSERT INTO requests(id,user_id,department_id,head_user_id,employee_name,type,date,enddate,days,leavetype,replacement) VALUES(1,1,1,2,'Employee','daily','2020-12-14','2020-12-14',1,'استحقاقی','Test')");
 const l=ownerRequest(db,"leave",a,1,0,true);recordChange(db,"leave",l,"edited",1,"Changed");
 assert.throws(()=>checkRevision(db,"leave",1,0));
 assert.equal(decorateRequest(db,"leave",l).revision,1);
 db.exec("UPDATE requests SET status='pending_hr' WHERE id=1");
 assert.throws(()=>ownerRequest(db,"leave",a,1,1,true));
 assert.equal(withdrawRequest(db,"leave",a,1,1).status,"withdrawn");
 assert.equal(db.prepare("SELECT count(*) n FROM attendance_events").get().n,1);
 }finally{db.close()}
});
