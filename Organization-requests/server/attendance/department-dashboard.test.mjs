import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {departmentDashboard,departmentClock} from "./department-dashboard.mjs";
import {availabilityRows,availabilityStatus} from "../../src/Components/availabilityView.js";
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT'),(2,'HR')");
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id,active) VALUES(?,?,?,?,?,?,?,?,(SELECT id FROM roles WHERE kind=?),?)");
 for(const [id,dep,kind,active] of [[1,1,"head",1],[2,1,"employee",1],[3,1,"employee",1],[4,1,"employee",1],[5,1,"employee",1],[6,1,"employee",1],[7,2,"hr_manager",1],[8,2,"employee",1],[9,1,"employee",0],[10,1,"employee",1],[11,1,"hr_manager",1],[12,1,"employee",1]])add.run(id,String(id),"Test",String(id),id+"@test.invalid","u"+id,"unused",dep,kind,active);
 db.exec("UPDATE departments SET head_user_id=1 WHERE id=1;UPDATE departments SET head_user_id=7 WHERE id=2;INSERT INTO employment_periods(user_id,start_date,end_date,actor_id) VALUES(10,'2020-12-01','2020-12-11',1),(12,'2020-12-13',NULL,1)");
 const leave=(id,u,d,end,type,a,b,status="approved")=>db.prepare("INSERT INTO requests(id,user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,leavetype,replacement,status) VALUES(?,?,1,1,'Test',?,?,?,?,?,'استحقاقی','Test',?)").run(id,u,type,d,end,a,b,status);
 leave(1,3,"2020-12-12","2020-12-13","daily",null,null);
 leave(2,4,"2020-12-12","2020-12-12","hourly","10:00","12:00");
 leave(3,5,"2020-12-13","2020-12-13","hourly","12:00","14:00");
 leave(4,2,"2020-12-13","2020-12-13","daily",null,null,"pending_hr");
 leave(5,8,"2020-12-13","2020-12-13","daily",null,null);
 leave(6,12,"2020-12-13","2020-12-13","hourly","10:00","11:00");
 leave(7,5,"2020-12-13","2020-12-13","hourly","13:00","15:00");
 db.prepare("INSERT INTO leave_overlap(request_id,minutes,intervals_json) VALUES(7,60,?)").run(JSON.stringify({"2020-12-13":[[780,840]]}));
 db.exec("INSERT INTO attendance_requests(user_id,department_id,head_user_id,employee_name,employee_position,kind,date,starttime,endtime,reason,status) VALUES(11,1,1,'Test','HR','mission','2020-12-12','10:00','13:00','Test','approved')");
 const punch=(u,t,invalid=0)=>db.prepare("INSERT INTO attendance_events(user_id,punch_id,occurred_at,source,source_event_key,raw_status) VALUES(?,?,?,'A5',?,?)").run(u,String(u),"2020-12-12 "+t+":00",u+"|"+t,JSON.stringify({Invalid:invalid}));
 punch(5,"10:10");punch(6,"10:20",1);punch(8,"10:30");
 return db;
}
const at=t=>new Date("2020-12-12T"+t+":00+03:30");
test("company availability is shared by assigned heads only and respects employment periods",()=>{
 const db=fixture();
 try{
  for(const id of [2,11,9,999])assert.throws(()=>departmentDashboard(db,id,at("11:00")),e=>e.status===403);
  const d=departmentDashboard(db,1,at("11:00"));
  assert.equal(d.total,9);
  assert.deepEqual(d.today.map(r=>r.id).sort((a,b)=>a-b),[1,2,3,4,5,6,7,8,11]);
  assert.deepEqual(d.tomorrowLeave.map(r=>r.id).sort((a,b)=>a-b),[3,5,8,12]);
  assert.deepEqual(d.tomorrowLeave.find(r=>r.id===5).intervals,[{start:"12:00",end:"15:00"}]);
  assert.equal(d.tomorrowLeave.find(r=>r.id===3).fullDay,true);
  assert.deepEqual(departmentDashboard(db,7,at("11:00")),d);
  assert.equal(d.today.find(r=>r.id===8).department,"HR");
  assert.equal(d.tomorrowLeave.find(r=>r.id===8).department,"HR");
  assert.ok(d.tomorrowLeave.every(r=>!("leavetype" in r)&&!("reason" in r)));
  db.exec("INSERT INTO account_login_blocks(user_id,actor_id) VALUES(1,7)");
  assert.throws(()=>departmentDashboard(db,1,at("11:00")),e=>e.status===403);
 }finally{db.close()}
});
test("missing records are provisional; approved coverage changes expected arrival",()=>{
 const db=fixture();
 try{
  const get=t=>departmentDashboard(db,1,at(t));
  assert.equal(get("09:00").counts.not_arrived,0);
  const morning=get("11:00");
  assert.equal(morning.today.find(r=>r.id===4).state,"on_leave");
  assert.equal(morning.today.find(r=>r.id===11).state,"on_mission");
  assert.equal(morning.today.find(r=>r.id===6).state,"incomplete");
  assert.equal(morning.counts.recorded,2);
  assert.equal(get("12:01").today.find(r=>r.id===4).state,"not_arrived");
  assert.equal(get("13:01").today.find(r=>r.id===11).state,"not_arrived");
  const end=get("18:01");
  assert.equal(end.today.find(r=>r.id===2).state,"not_arrived");
  assert.equal(end.today.find(r=>r.id===5).state,"incomplete");
  assert.equal(end.today.find(r=>r.id===3).state,"excused");
  db.exec("INSERT INTO holidays(date,name,actor_id) VALUES('2020-12-13','Holiday',1)");
  assert.equal(get("11:00").tomorrowLeave.length,0);
  const friday=departmentDashboard(db,1,new Date("2020-12-11T12:00:00+03:30"));
  assert.equal(friday.shift,null);
  assert.ok(friday.today.every(r=>r.state==="off"));
  assert.deepEqual(departmentClock(new Date("2020-12-12T21:00:00Z")),{date:"2020-12-13",time:"00:30"});
 }finally{db.close()}
});

test("approved afternoon leave is visible before it begins and unknown punch pairs do not imply live presence",()=>{
 const db=fixture();
 try{
  db.exec("INSERT INTO requests(id,user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,leavetype,replacement,status) VALUES(8,2,1,1,'Test','hourly','2020-12-12','2020-12-12','14:00','16:00','استحقاقی','Test','approved')");
  db.exec("INSERT INTO attendance_events(user_id,punch_id,occurred_at,source,source_event_key) VALUES(5,'5','2020-12-12 11:30:00','A5','5|11:30')");
  const noon=departmentDashboard(db,1,at("12:00"));
  assert.deepEqual(noon.today.find(r=>r.id===2).leave,[{start:"14:00",end:"16:00"}]);
  assert.equal(noon.today.find(r=>r.id===2).state,"not_arrived");
  assert.equal(noon.today.find(r=>r.id===5).state,"recorded");
  assert.equal(departmentDashboard(db,1,at("15:00")).today.find(r=>r.id===2).state,"on_leave");
  db.exec("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key) VALUES(5,'5','2020-12-12 15:10:00','exit','HR','5|15:10')");
  assert.equal(departmentDashboard(db,1,at("15:30")).today.find(r=>r.id===5).state,"exited");
 }finally{db.close()}
});

test("availability board shows only missing arrivals, scheduled leave and recorded exits",()=>{
 const db=fixture();
 try{
  db.exec("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key) VALUES(5,'5','2020-12-12 11:00:00','exit','HR','5|11:00')");
  const d=departmentDashboard(db,1,at("11:30"));
  assert.equal(availabilityStatus(d.today.find(r=>r.id===5)),"exited");
  assert.equal(availabilityStatus(d.today.find(r=>r.id===8)),null);
  assert.equal(availabilityStatus(d.today.find(r=>r.id===6)),null);
  assert.equal(availabilityStatus(d.today.find(r=>r.id===11)),null);
  assert.equal(availabilityStatus(d.today.find(r=>r.id===4)),"on_leave");
  assert.equal(availabilityStatus(d.today.find(r=>r.id===2)),"not_arrived");
  assert.deepEqual(availabilityRows(d.today,"IT","exited").map(r=>r.id),[5]);
  assert.deepEqual(availabilityRows(d.today,"IT","leave").map(r=>r.id),[3,4]);
  assert.ok(availabilityRows(d.today).every(r=>availabilityStatus(r)));
 }finally{db.close()}
});
