import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { attendanceRequests } from './requests.mjs';
test('approval, rejection, permissions and atomic missing punch insertion',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO departments(id,name) VALUES (1,'IT')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES (?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind] of [[1,'employee'],[2,'head'],[3,'hr_client'],[4,'employee']])add.run(id,String(id),'Test',kind,id+'@example.invalid','u'+id,'unused',kind);
 db.exec('UPDATE departments SET head_user_id=2 WHERE id=1');
 const api=attendanceRequests(db),a={id:1,kind:'employee',name:'Test Employee',department_id:1},h={id:2,kind:'head'},hr={id:3,kind:'hr_client'},other={id:4,kind:'employee'};
 const b={kind:'forgotten',date:'2020-12-13',punch_type:'both',starttime:'10:00',endtime:'18:00',reason:'Forgot'};
 const q=api.submit(a,b);
 assert.equal(api.list(hr,true)[0].department,"IT");
 assert.equal(api.list(h,true)[0].department,"IT");
 assert.equal(api.list(other,true).length,0);
 assert.equal(api.detail(a,q.id).department,"IT");
 assert.throws(()=>api.detail(other,q.id));
 assert.throws(()=>api.decide(hr,q.id,{decision:'approve'}));
 assert.equal(api.decide(h,q.id,{decision:'approve'}).status,'pending_hr');
 assert.equal(db.prepare('SELECT count(*) n FROM attendance_events').get().n,0);
 assert.equal(api.decide(hr,q.id,{decision:'approve'}).status,'approved');
 assert.equal(db.prepare('SELECT count(*) n FROM attendance_events').get().n,2);
 assert.throws(()=>api.decide(hr,q.id,{decision:'approve'}));
 const duplicate=api.submit(a,b);api.decide(h,duplicate.id,{decision:'approve'});
 assert.throws(()=>api.decide(hr,duplicate.id,{decision:'approve'}));
 assert.equal(api.detail(a,duplicate.id).status,'pending_hr');
 api.decide(hr,duplicate.id,{decision:'reject',note:'Already recorded'});
 const r=api.submit(a,{...b,date:'2020-12-14'});
 api.decide(h,r.id,{decision:'reject',note:'Not verified'});
 assert.equal(db.prepare('SELECT count(*) n FROM attendance_events').get().n,2);
 const m=api.submit(a,{kind:'mission',date:b.date,starttime:'09:00',endtime:'09:30',location:'Office',reason:'Duty'});
 api.decide(h,m.id,{decision:'approve'});
 assert.throws(()=>api.decide(hr,m.id,{decision:'approve',approved_endtime:'10:00'}));
 assert.equal(api.decide(hr,m.id,{decision:'approve',approved_endtime:'10:00',note:'Verified arrival'}).approved_endtime,'10:00');
 assert.equal(db.prepare('SELECT count(*) n FROM attendance_events').get().n,2);
 }finally{db.close()}
});

test("head auto-forwards and HR manager auto-finalizes attendance atomically",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT'),(2,'HR')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,?,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind,dep] of [[1,"head",1],[2,"hr_manager",2],[3,"hr_client",2],[4,"employee",1]])add.run(id,String(id),"Test",kind,id+"@example.invalid","u"+id,"unused",dep,kind);
 db.exec("UPDATE departments SET head_user_id=1 WHERE id=1; UPDATE departments SET head_user_id=2 WHERE id=2");
 const api=attendanceRequests(db),head={id:1,kind:"head",department_id:1,name:"Head"},hr={id:2,kind:"hr_manager",department_id:2,name:"HR"},client={id:3,kind:"hr_client",department_id:2,name:"Client"};
 const b={kind:"forgotten",date:"2020-12-13",punch_type:"both",starttime:"10:00",endtime:"18:00",reason:"Forgot"};
 const q=api.submit(head,b);assert.equal(q.status,"pending_hr");
 assert.equal(api.detail(head,q.id).actions[0].self_approval,1);
 assert.equal(db.prepare("SELECT count(*) n FROM attendance_events").get().n,0);
 assert.equal(api.decide(hr,q.id,{decision:"approve"}).status,"approved");
 const h=api.submit(hr,b);assert.equal(h.status,"approved");
 assert.deepEqual(h.actions.map(a=>[a.stage,a.self_approval]),[["head",1],["hr",1]]);
 assert.equal(db.prepare("SELECT count(*) n FROM attendance_events").get().n,4);
 assert.throws(()=>api.submit(hr,b),/قبلا/);
 assert.equal(db.prepare("SELECT count(*) n FROM attendance_requests").get().n,2);
 const mission={kind:"mission",date:b.date,starttime:"09:00",endtime:"09:30",location:"Office",reason:"Duty"};
 assert.equal(api.submit(head,mission).status,"pending_hr");
 assert.equal(api.submit(hr,mission).approved_endtime,"09:30");
 const c=api.submit(client,mission);assert.equal(c.status,"pending_head");
 const approved=api.decide(hr,c.id,{decision:"approve"});assert.equal(approved.status,"approved");assert.deepEqual(approved.actions.map(x=>x.stage),["head","hr"]);
 }finally{db.close()}
});

test("pending forgotten requests conflict only for overlapping punch types on the same employee and date",()=>{
 const db=new DatabaseSync(":memory:");
 try{
  db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO departments(id,name) VALUES(1,'IT')");
  const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
  for(const [id,kind] of [[1,"employee"],[2,"head"],[3,"hr_client"],[4,"employee"]])add.run(id,String(id),"Test",kind,id+"@example.invalid","u"+id,"unused",kind);
  db.exec("UPDATE departments SET head_user_id=2 WHERE id=1");
  const api=attendanceRequests(db),a={id:1,kind:"employee",department_id:1,name:"Employee"},h={id:2,kind:"head"},hr={id:3,kind:"hr_client"},other={id:4,kind:"employee",department_id:1,name:"Other"};
  const request=(type,date="2020-12-13")=>({kind:"forgotten",date,punch_type:type,starttime:"10:00",endtime:"18:00",reason:"Forgot"});
  const conflict=fn=>assert.throws(fn,e=>e.status===409);
  const entry=api.submit(a,request("entry"));
  conflict(()=>api.submit(a,{...request("entry"),starttime:"10:05"}));
  conflict(()=>api.submit(a,request("both")));
  api.decide(h,entry.id,{decision:"approve"});
  conflict(()=>api.submit(a,request("entry")));
  const exit=api.submit(a,request("exit"));
  assert.equal(exit.status,"pending_head");
  conflict(()=>api.submit(a,request("exit")));
  conflict(()=>api.submit(a,request("both")));
  assert.equal(api.submit(other,request("entry")).status,"pending_head");
  const next=api.submit(a,request("exit","2020-12-14"));
  assert.equal(api.submit(a,request("entry","2020-12-14")).status,"pending_head");
  assert.equal(next.status,"pending_head");
  api.submit(a,request("both","2020-12-15"));
  for(const type of ["entry","exit","both"])conflict(()=>api.submit(a,request(type,"2020-12-15")));
  const mission={kind:"mission",date:"2020-12-13",starttime:"12:00",endtime:"13:00",location:"Office",reason:"Duty"};
  api.submit(a,mission);conflict(()=>api.submit(a,mission));
  api.decide(h,exit.id,{decision:"approve"});
  api.decide(hr,exit.id,{decision:"approve"});
  api.decide(hr,entry.id,{decision:"approve"});
  assert.deepEqual(db.prepare("SELECT direction,occurred_at FROM attendance_events WHERE user_id=1 ORDER BY occurred_at").all().map(r=>[r.direction,r.occurred_at]),[["entry","2020-12-13 10:00:00"],["exit","2020-12-13 18:00:00"]]);
  const rejected=api.submit(a,request("entry","2020-12-16"));
  api.decide(h,rejected.id,{decision:"reject",note:"Retry"});
  assert.equal(api.submit(a,request("entry","2020-12-16")).status,"pending_head");
 }finally{db.close()}
});

test("same-day missions allow separate or adjacent intervals and reject overlaps including final extensions",()=>{
 const db=new DatabaseSync(":memory:");
 try{
  db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO departments(id,name) VALUES(1,'HR')");
  const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(?,?,?,?,?,?,?,1,(SELECT id FROM roles WHERE kind=?))");
  for(const [id,kind] of [[1,"hr_client"],[2,"hr_manager"],[3,"employee"]])add.run(id,String(id),"Test",kind,id+"@example.invalid","u"+id,"unused",kind);
  db.exec("UPDATE departments SET head_user_id=2 WHERE id=1");
  const api=attendanceRequests(db),a={id:1,kind:"hr_client",department_id:1,name:"Client"},hr={id:2,kind:"hr_manager",department_id:1,name:"HR"},other={id:3,kind:"employee",department_id:1,name:"Other"};
  const request=(starttime,endtime,date="2020-12-13")=>({kind:"mission",date,starttime,endtime,location:"Office",reason:"Duty"});
  const conflict=fn=>assert.throws(fn,e=>e.status===409);
  const first=api.submit(a,request("10:00","14:00"));
  const second=api.submit(a,request("15:00","17:00"));
  assert.equal(first.status,"pending_head");assert.equal(second.status,"pending_head");
  for(const [start,end] of [["10:00","14:00"],["13:00","16:00"],["11:00","12:00"],["09:00","18:00"]])conflict(()=>api.submit(a,request(start,end)));
  const adjacent=api.submit(a,request("14:00","15:00"));
  api.decide(hr,adjacent.id,{decision:"reject",note:"Retry"});
  const retry=api.submit(a,request("14:00","15:00"));
  api.decide(hr,retry.id,{decision:"reject",note:"Not needed"});
  assert.equal(api.submit(a,request("10:00","14:00","2020-12-14")).status,"pending_head");
  assert.equal(api.submit(other,request("10:00","14:00")).status,"pending_head");
  db.prepare("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key) VALUES(1,'1','2020-12-13 15:30:00','entry','HR','test-arrival')").run();
  conflict(()=>api.decide(hr,first.id,{decision:"approve",approved_endtime:"15:30",note:"Verified arrival"}));
  assert.equal(api.detail(a,first.id).status,"pending_head");
  assert.equal(api.detail(a,first.id).actions.length,0);
  assert.equal(api.decide(hr,first.id,{decision:"approve"}).status,"approved");
  conflict(()=>api.submit(a,request("12:00","13:00")));
  assert.equal(api.decide(hr,second.id,{decision:"approve"}).status,"approved");
  const gap=api.submit(a,request("14:00","15:00"));
  assert.equal(api.decide(hr,gap.id,{decision:"approve"}).status,"approved");
 }finally{db.close()}
});
