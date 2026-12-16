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
