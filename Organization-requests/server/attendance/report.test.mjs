import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { attendanceMonth } from "./report.mjs";
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT'); INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(1,'1','A','A','a@test','a','x',1,5),(2,'2','B','B','b@test','b','x',1,5); UPDATE departments SET head_user_id=2 WHERE id=1;");
 const event=db.prepare("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key) VALUES(?,?,?,?,?,?)");
 for(const [id,time,direction] of [[1,"2026-12-13 10:30:00","entry"],[1,"2026-12-13 18:00:00","exit"],[1,"2026-12-14 10:30:00","entry"],[1,"2026-12-14 18:00:00","exit"],[1,"2026-12-15 10:00:00","unknown"],[2,"2026-12-13 09:00:00","entry"]]) event.run(id,String(id),time,direction,"HR",id+time);
 return db;
}
test("month report isolates users, estimates absence and grace without treating unverified data as final",()=>{
 const db=fixture();
 try{
 const r=attendanceMonth(db,1,"1405-09","2026-12-16");
 const get=d=>r.rows.find(x=>x.date===d);
 assert.equal(get("2026-12-13").presence,450);
 assert.equal(get("2026-12-13").allowance,30);
 assert.equal(get("2026-12-14").allowance,15);
 assert.equal(get("2026-12-14").estimatedAbsence,15);
 assert.equal(get("2026-12-14").finalAbsence,null);
 assert.equal(get("2026-12-15").entry,null);
 assert.equal(get("2026-12-15").incomplete,true);
 assert.equal(get("2026-12-12").state,"absent");
 assert.equal(get("2026-12-12").absence,480);
 assert.equal(get("2026-12-12").presence,0);
 assert.equal(get("2026-12-12").finalAbsence,null);
 assert.equal(r.totals.required,9360);
 assert.equal(r.totals.unknownDays,0);
 assert.equal(r.totals.absentDays,18);
 assert.equal(r.totals.estimatedAbsence,7935);
 assert.equal(get("2026-12-16").state,"ongoing");
 assert.equal(r.totals.presence,900);
 assert.equal(r.totals.allowance,45);
 assert.equal(r.coverage,"unverified");
 assert.throws(()=>attendanceMonth(db,1,"1405-10","2026-12-16"),/ماه آینده/);
 assert.throws(()=>attendanceMonth(db,1,"bad","2026-12-16"),/ماه نامعتبر/);
 }finally{db.close()}
});
