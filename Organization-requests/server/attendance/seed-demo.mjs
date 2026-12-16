// Local synthetic report fixture. Never point this script at a production database.
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { importRows } from "./import.mjs";
import { employment } from "./coverage.mjs";
import { schedule, monthKey } from "./calculate.mjs";
import { attendanceMonth, monthStart } from "./report.mjs";
import { hrReport } from "./hr-report.mjs";
import { cost, today } from "../leave.mjs";
const username=process.argv[2]||"a.ebadi";
if(process.argv[3]!=="--local-demo")throw Error("Usage: node server/attendance/seed-demo.mjs a.ebadi --local-demo");
if(process.env.NODE_ENV==="production"||process.env.HR_DB_PATH)throw Error("Stop backend and unset HR_DB_PATH before making a local demo");
const original=resolve("server/data/hr.sqlite");
if(!existsSync(original))throw Error("Local SQLite database not found");
const stamp=new Date().toISOString().replace(/[:.]/g,"-");
const path=resolve("server/data/hr-demo-"+stamp+".sqlite");
// Build a fresh database; transfer only the selected account and one admin,
// their existing password hashes, and the selected department/role definitions.
const source=new DatabaseSync(original,{readOnly:true});
const db=new DatabaseSync(path);
try {
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 const target=source.prepare("SELECT u.*,r.name AS role_name,r.kind AS role_kind FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=? AND u.active=1").get(username);
 const admin=source.prepare("SELECT u.*,r.name AS role_name,r.kind AS role_kind FROM users u JOIN roles r ON r.id=u.role_id WHERE r.kind='admin' AND u.active=1 ORDER BY u.id LIMIT 1").get();
 if(!target||!admin||target.id===admin.id||!target.department_id||!/^[1-9]\d{0,18}$/.test(target.punch_id))throw Error("Select an active non-admin local test account with numeric badge and department");
 const dep=source.prepare("SELECT id,name FROM departments WHERE id=?").get(target.department_id);
 db.exec("BEGIN IMMEDIATE");
 try{
  db.prepare("INSERT INTO departments(id,name) VALUES(?,?)").run(dep.id,dep.name);
  for(const u of [admin,target]){
   db.prepare("INSERT OR IGNORE INTO roles(name,kind) VALUES(?,?)").run(u.role_name,u.role_kind);
   const role=db.prepare("SELECT id,kind FROM roles WHERE name=?").get(u.role_name);
   if(role.kind!==u.role_kind)throw Error("Role mismatch");
   db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id,active,must_change_password,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(u.id,u.punch_id,u.first_name,u.last_name,u.email,u.username,u.password_hash,u.id===target.id?dep.id:null,role.id,1,u.must_change_password,u.created_at);
  }
  db.exec("COMMIT");
 }catch(e){db.exec("ROLLBACK");throw e}
}catch(e){db.close();throw e}finally{source.close()}
const one=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a),run=(s,...a)=>db.prepare(s).run(...a);
const advance=(d,n=1)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const raw=(badge,d,m)=>({BadgeNumber:badge,CheckTime:d+" "+clock(m)+":00",CheckType:0,MachineNumber:2,VerifyMode:0,Invalid:null,OriginalCheckType:null,Source:null});
let transaction=false;
try{
 db.exec("PRAGMA foreign_keys=ON");
 const u=one("SELECT * FROM users WHERE username=? AND active=1",username);
 if(!u||!u.department_id||!/^[1-9]\d{0,18}$/.test(u.punch_id))throw Error("Choose an existing active demo user with numeric punch ID and department");
 const actor=one("SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.kind='admin' AND u.active=1 LIMIT 1");
 if(!actor)throw Error("Admin account missing");
 const end=advance(today(),-1),month=monthKey(end),start=monthStart(month),holidays=all("SELECT date FROM holidays").map(x=>x.date);
 const days=[];for(let d=start;d<=end;d=advance(d))if(schedule(d,holidays))days.push(d);
 if(days.length<12)throw Error("Need at least 12 completed working days in this Persian month");
 // The demo is isolated, but do not erase or override copied employee history.
 if(one("SELECT id FROM attendance_events WHERE punch_id=? AND occurred_at>=? AND occurred_at<? LIMIT 1",u.punch_id,start+" 00:00:00",today()+" 00:00:00")||
 one("SELECT id FROM requests WHERE user_id=? AND date<=? AND enddate>=? LIMIT 1",u.id,end,start)||
 one("SELECT id FROM attendance_requests WHERE user_id=? AND date BETWEEN ? AND ? LIMIT 1",u.id,start,end)||
 one("SELECT date FROM attendance_coverage WHERE date BETWEEN ? AND ? LIMIT 1",start,end)||
 one("SELECT id FROM attendance_events WHERE source='A5' AND occurred_at>=? AND occurred_at<? LIMIT 1",start+" 00:00:00",today()+" 00:00:00")||
 one("SELECT user_id FROM leave_accounts WHERE user_id=?",u.id))
 throw Error("Existing data in demo month or leave ledger. Use an unused local test employee/database; no records removed.");
 const mkReviewer=(suffix,kind)=>{
  const role=one("SELECT id FROM roles WHERE kind=? LIMIT 1",kind);
  const salt=randomBytes(16).toString("hex"),hash=salt+":"+scryptSync(randomBytes(32).toString("hex"),salt,64).toString("hex");
  return Number(run("INSERT INTO users(punch_id,first_name,last_name,email,username,password_hash,department_id,role_id,active) VALUES(?,?,?,?,?,?,?,?,0)","DEMO-"+suffix+"-"+stamp,"Demo",suffix,"demo-"+suffix+"-"+stamp+"@example.invalid","demo-"+suffix+"-"+stamp,hash,u.department_id,role.id).lastInsertRowid);
 };
 const rows=[],scenarios=[];
 // Fixed edge cases plus reproducible-looking variations; no actual employee punches.
 const plans=[
 ["on-time",0,0],["late 15",15,0],["late 40",40,0],["early exit",0,-60],
 ["approved daily leave",null,null],["approved hourly leave",60,0],
 ["rejected daily leave",null,null],["pending head daily leave",null,null],
 ["pending HR hourly leave",90,0],["absent",null,null],
 ["approved forgotten exit",0,null],["pending forgotten exit",0,null]
 ];
 db.exec("BEGIN IMMEDIATE");transaction=true;
 const head=mkReviewer("head","head"),hr=mkReviewer("hr","hr_manager");
 employment(db,u.id,{start,end:null},actor.id);
 run("INSERT INTO leave_accounts(user_id,effective_date,opening_minutes,actor_id) VALUES(?,?,?,?)",u.id,start,2400,actor.id);
 const fullName=u.first_name+" "+u.last_name;
 function action(table,id,stage,decision,reviewer){
  run("INSERT INTO "+table+"(request_id,actor_id,stage,decision,note) VALUES(?,?,?,?,?)",id,reviewer,stage,decision,"Synthetic local test");
 }
 function leave(d,type,status,st=null,et=null){
  const q={type,date:d,enddate:d,starttime:st,endtime:et};
  const c=cost(q,holidays);
  const id=Number(run("INSERT INTO requests(user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,days,leavetype,replacement,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",u.id,u.department_id,head,fullName,type,d,d,st,et,type==="daily"?c.workdays:null,"استحقاقی","DEMO",status).lastInsertRowid);
  run("INSERT INTO request_leave_cost VALUES(?,?,?)",id,c.minutes,c.workdays);
  if(status!=="pending_head")action("request_actions",id,"head",status==="rejected"?"reject":"approve",head);
  if(status==="approved"){
   action("request_actions",id,"hr","approve",hr);
   run("INSERT INTO leave_transactions(user_id,effective_date,kind,minutes,event_key,request_id,actor_id,note) VALUES(?,?,?,?,?,?,?,?)",u.id,d,"deduction",-c.minutes,"request:"+id,id,hr,"Synthetic approved leave");
  }
 }
 function forgotten(d,status,exit){
  const id=Number(run("INSERT INTO attendance_requests(user_id,department_id,head_user_id,employee_name,employee_position,kind,date,punch_type,endtime,reason,status) VALUES(?,?,?,?,?,'forgotten',?,'exit',?,?,?)",u.id,u.department_id,head,fullName,"Demo",d,clock(exit),"Synthetic missing punch",status).lastInsertRowid);
  if(status==="approved"){
   action("attendance_request_actions",id,"head","approve",head);action("attendance_request_actions",id,"hr","approve",hr);
   run("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key,raw_status) VALUES(?,?,?,'exit','HR',?,?)",u.id,u.punch_id,d+" "+clock(exit)+":00","request:"+id+":exit",JSON.stringify({request_id:id,approved_by:hr,demo:true}));
  }
 }
 for(const [i,d] of days.entries()){
  const [a,b]=schedule(d,holidays);
  const plan=plans[i]||["varied attendance",[-5,0,8,12,25][i%5],[0,20,-15,0,35][i%5]];
  const [name,arrival,departure]=plan;
  if(arrival!==null)rows.push(raw(u.punch_id,d,a+arrival));
  if(departure!==null)rows.push(raw(u.punch_id,d,b+departure));
  if(i===4)leave(d,"daily","approved");
  if(i===5)leave(d,"hourly","approved",clock(a),clock(a+60));
  if(i===6)leave(d,"daily","rejected");
  if(i===7)leave(d,"daily","pending_head");
  if(i===8)leave(d,"hourly","pending_hr",clock(a),clock(a+90));
  if(i===10)forgotten(d,"approved",b);
  if(i===11)forgotten(d,"pending_head",b);
  scenarios.push({date:d,scenario:name});
 }
 run("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)",actor.id,"demo.seed",JSON.stringify({user:username,start,end,synthetic:true}));
 db.exec("COMMIT");transaction=false;
 importRows(db,rows,{start,end:today()});
 const daily=hrReport(db,{mode:"daily",start,end,all:false,ids:[u.id]},today());
 const monthly=hrReport(db,{mode:"monthly",start,end,all:false,ids:[u.id]},today());
 const monthReport=attendanceMonth(db,u.id,month,today());
 console.table(daily.rows.map(r=>({date:r.date,scenario:scenarios.find(s=>s.date===r.date)?.scenario||"nonworking",state:r.state,entry:r.entry,exit:r.exit,presence:r.presence,leave:r.leave,late:r.late,grace:r.allowance,absence:r.absence,final:r.finalAbsence,pending:r.pending})));
 console.table(monthly.rows.map(({user,...r})=>({employee:user.name,...r})));
 const output=path.replace(/\.sqlite$/,"-reports.json");
 writeFileSync(output,JSON.stringify({synthetic:true,scenarios,daily,monthly,employeeReport:monthReport},null,2),{mode:0o600,flag:"wx"});
 console.log("Demo database: "+path);
 console.log("Reports JSON: "+output);
 if(process.platform==="win32")console.log("Start demo backend (PowerShell):\n$env:HR_DB_PATH = '"+path.replace(/'/g,"''")+"'\nnode .\\server\\index.mjs");
 else console.log("Start demo backend (macOS/Linux):\nHR_DB_PATH='"+path.replace(/'/g,"'\\''")+"' node server/index.mjs");
 console.log("Original database unchanged. Stop demo backend and start normally to return.");
}catch(e){if(transaction)db.exec("ROLLBACK");throw e}finally{db.close()}
