import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {attendanceMonth} from "./report.mjs";
import {hrReport} from "./hr-report.mjs";
import {employment,verifyCoverage} from "./coverage.mjs";
import {importRows} from "./import.mjs";
import {calculateDay} from "./calculate.mjs";
import {workbook} from "../../src/xlsx.js";
function fixture(){
 const db=new DatabaseSync(":memory:");db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO departments(id,name) VALUES(1,'IT'),(2,'HR'); INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,department_id,role_id) VALUES(1,'1','A','A','a@test','a','x',1,5),(2,'2','B','B','b@test','b','x',2,5);");
 return db;
}
const row=(time,badge="1")=>({BadgeNumber:badge,CheckTime:time,CheckType:0,MachineNumber:2,VerifyMode:0,Invalid:null,OriginalCheckType:null,Source:null});
test("coverage, employment and HR range reports never count unknown dates as final absence",()=>{
 const db=fixture();
 try{
  employment(db,1,{start:"2026-12-13",end:"2026-12-15"},2);
  const entries=[row("2026-12-13 10:30:00"),row("2026-12-13 18:00:00"),row("2026-12-14 10:30:00"),row("2026-12-14 18:00:00")];
  const insert=db.prepare("INSERT INTO attendance_coverage(date,imported_at,verified) VALUES(?,CURRENT_TIMESTAMP,1)");
  for(const d of ["2026-12-13","2026-12-14","2026-12-15"])insert.run(d);
  importRows(db,entries); // changed import invalidates the first two days
  db.exec("UPDATE attendance_coverage SET verified=1,snapshot_complete=1"); // fixture simulates manager-confirmed snapshots
  const report=attendanceMonth(db,1,"1405-09","2026-12-16"),get=d=>report.rows.find(r=>r.date===d);
  assert.equal(get("2026-12-12").state,"outside");
  assert.equal(get("2026-12-13").allowance,30);
  assert.equal(get("2026-12-14").allowance,15);
  assert.equal(get("2026-12-14").finalAbsence,15);
  assert.equal(get("2026-12-15").finalAbsence,480);
  assert.equal(report.totals.required,1440);
  assert.equal(report.totals.finalAbsence,495);
  const query={mode:"daily",start:"2026-12-14",end:"2026-12-15",all:false,ids:[1],department:1};
  const daily=hrReport(db,query,"2026-12-16");assert.equal(daily.rows.length,2);assert.equal(daily.rows[0].allowance,15);
  const monthly=hrReport(db,{...query,mode:"monthly"},"2026-12-16");assert.equal(monthly.rows[0].finalAbsence,495);
  assert.throws(()=>hrReport(db,{...query,ids:[2]},"2026-12-16"),/نامعتبر/);
  db.exec("UPDATE attendance_coverage SET verified=0 WHERE date='2026-12-13'");
  assert.equal(attendanceMonth(db,1,"1405-09","2026-12-16").totals.finalAbsence,null);
  assert.equal(attendanceMonth(db,2,"1405-09","2026-12-16").totals.finalAbsence,null);
 }finally{db.close()}
});
test("snapshot confirmation, idempotent imports and stale source discrepancy",()=>{
 const db=fixture();
 try{
  const snapshot={start:"2000-01-01",end:"2000-01-02"};
  const entries=[row("2000-01-01 10:00:00"),row("2000-01-01 18:00:00")];
  const coverage=()=>db.prepare("SELECT * FROM attendance_coverage WHERE date=?").get(snapshot.start);
  const confirm={start:snapshot.start,end:snapshot.start,verified:true,note:"Device data checked"};
  assert.throws(()=>verifyCoverage(db,confirm,2),/خروجی/);
  importRows(db,entries,snapshot);assert.equal(coverage().verified,1);
  verifyCoverage(db,confirm,2);assert.equal(coverage().verified,1);
  importRows(db,entries,snapshot);assert.equal(coverage().verified,1);
  importRows(db,[{...entries[0],CheckType:1}]);assert.equal(coverage().snapshot_complete,0);assert.equal(coverage().verified,0);
  assert.throws(()=>verifyCoverage(db,confirm,2),/اختلاف/);
  importRows(db,[entries[0]],snapshot);assert.equal(coverage().stale_count,1);
  assert.throws(()=>verifyCoverage(db,confirm,2),/اختلاف/);
  assert.equal(db.prepare("SELECT count(*) n FROM attendance_events").get().n,2);
  importRows(db,entries,snapshot);verifyCoverage(db,confirm,2);assert.equal(coverage().verified,1);
  importRows(db,[],{start:"2000-01-02",end:"2000-01-03"});
  assert.ok(db.prepare("SELECT date FROM attendance_coverage WHERE date='2000-01-02'").get());
  assert.throws(()=>importRows(db,entries,{start:"2000-01-03",end:"2000-01-04"}),/خارج/);
 }finally{db.close()}
});
test("pre-mission late arrival is eligible, late mission return is not",()=>{
 const date="2026-12-13";
 const result=calculateDay({date,events:[{occurred_at:date+" 12:35:00",direction:"entry"},{occurred_at:date+" 18:00:00",direction:"exit"}],missions:[{date,starttime:"10:20",endtime:"12:00",status:"approved"}]});
 assert.equal(result.late,20);assert.equal(result.absence,55);
});
test("Excel archive has valid ZIP framing, numeric durations and inline safe text",async()=>{
 const bytes=Buffer.from(await workbook(["نام","مدت","نامشخص"],[["=1+1",{minutes:90},{minutes:null}],["<a&b>",{minutes:0},null]]).arrayBuffer());
 assert.equal(bytes.readUInt32LE(0),0x04034b50);
 assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
 const entries={};let p=0;while(bytes.readUInt32LE(p)===0x04034b50){
  const n=bytes.readUInt16LE(p+26),extra=bytes.readUInt16LE(p+28),size=bytes.readUInt32LE(p+18);
  const name=bytes.subarray(p+30,p+30+n).toString(),start=p+30+n+extra;
  entries[name]=bytes.subarray(start,start+size).toString();p=start+size;
 }
 assert.equal(Object.keys(entries).length,6);
 const sheet=entries["xl/worksheets/sheet1.xml"];
 assert.match(sheet,/t="inlineStr"[^>]*><is><t xml:space="preserve">=1\+1/);
 assert.match(sheet,/<c r="B2" s="2"><v>0\.0625<\/v>/);
 assert.match(sheet,/<c r="C2"\/>/);
 assert.match(sheet,/&lt;a&amp;b&gt;/);assert.match(entries["xl/styles.xml"],/\[h\]:mm/);
});

test("definitive grace bounds allow independent days after incomplete attendance",()=>{
 const db=fixture();
 try{
  employment(db,1,{start:"2026-12-01",end:null},2);
  const records=[
   row("2026-12-01 10:45:00"),row("2026-12-01 18:00:00"),
   row("2026-12-02 10:00:00"),
   row("2026-12-03 10:20:00"),row("2026-12-03 14:00:00"),
   row("2026-12-05 10:00:00"),row("2026-12-05 17:00:00")
  ];
  importRows(db,records,{start:"2026-12-01",end:"2026-12-06"});
  const get=()=>attendanceMonth(db,1,"1405-09","2026-12-06");
  let report=get(),day=d=>report.rows.find(r=>r.date===d);
  assert.equal(day("2026-12-01").finalAbsence,0);
  assert.equal(day("2026-12-02").state,"incomplete");
  assert.equal(day("2026-12-02").punches[0].time,"10:00");
  assert.equal(day("2026-12-02").entry,null);
  assert.equal(day("2026-12-03").finalAbsence,20);
  assert.equal(day("2026-12-04").finalAbsence,0);
  assert.equal(day("2026-12-05").finalAbsence,60);
  assert.equal(report.totals.finalAbsence,null);
  db.exec("UPDATE attendance_coverage SET verified=0 WHERE date='2026-12-01'");
  report=get();
  assert.equal(day("2026-12-03").finalAbsence,null);
  assert.equal(day("2026-12-05").finalAbsence,60);
  assert.equal(report.totals.finalAbsence,null);
 }finally{db.close()}
});

test("standard required hours and no-punch absence estimates do not require employment setup or A5 verification",()=>{
 const db=fixture();
 try{
  db.exec("UPDATE departments SET head_user_id=2 WHERE id=1; INSERT INTO attendance_requests(user_id,department_id,head_user_id,employee_name,employee_position,kind,date,starttime,endtime,location,reason,status,approved_starttime,approved_endtime) VALUES(1,1,2,'A A','Employee','mission','2026-12-12','10:00','14:00','Office','Work','approved','10:00','14:00');");
  const q={mode:"daily",start:"2026-12-10",end:"2026-12-13",all:false,ids:[1]};
  const daily=hrReport(db,q,"2026-12-14").rows;
  assert.deepEqual(daily.map(r=>r.required),[240,0,480,480]);
  assert.deepEqual(daily.map(r=>r.estimatedAbsence),[240,0,240,480]);
  assert.deepEqual(daily.map(r=>r.state),["absent","off","absent","absent"]);
  const m=hrReport(db,{...q,mode:"monthly"},"2026-12-14").rows[0];
  assert.equal(m.required,1200);assert.equal(m.mission,240);assert.equal(m.estimatedAbsence,960);
  assert.equal(m.absentDays,3);assert.equal(m.unknownDays,0);assert.equal(m.unverifiedDays,3);
  assert.equal(m.provisional,true);assert.equal(m.finalAbsence,null);
  employment(db,1,{start:"2026-12-12",end:null},2);
  const bounded=hrReport(db,{...q,mode:"monthly"},"2026-12-14").rows[0];
  assert.equal(bounded.required,960);assert.equal(bounded.estimatedAbsence,720);
 }finally{db.close()}
});
