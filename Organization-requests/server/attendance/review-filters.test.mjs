import test from "node:test";
import assert from "node:assert/strict";
import {filterReviewRequests,requestFilterOptions,reviewType,reviewKey,reviewPath,reviewPrintable,canExtendMission} from "../../src/reviewFilters.js";
test("review filters combine department, employee and status, sorting by requested date rather than submission timestamp",()=>{
 const rows=[
  {id:1,department_id:1,department:"IT",user_id:10,employee_name:"Same",date:"2026-12-15",starttime:"10:00",created_at:"2026-12-01",status:"pending_head"},
  {id:2,department_id:2,department:"HR",user_id:11,employee_name:"Same",date:"2026-12-12",starttime:"14:00",created_at:"2026-12-16",status:"approved"},
  {id:3,department_id:1,department:"IT",user_id:12,employee_name:"Other",date:"2026-12-15",starttime:"15:00",created_at:"2026-12-02",status:"pending_hr"},
  {id:4,department_id:1,department:"IT",user_id:10,employee_name:"Same",date:"2026-12-14",status:"approved"},
 ];
 assert.deepEqual(filterReviewRequests(rows).map(r=>r.id),[3,1,4,2]);
 assert.deepEqual(filterReviewRequests(rows,{order:"asc"}).map(r=>r.id),[2,4,1,3]);
 assert.deepEqual(filterReviewRequests(rows,{department:"1",person:"10",status:"approved"}).map(r=>r.id),[4]);
 assert.deepEqual(filterReviewRequests(rows,{department:"2",person:"10"}),[]);
 assert.deepEqual(requestFilterOptions(rows,"1").employees.map(x=>x.value).sort(),["10","12"]);
 assert.equal(requestFilterOptions(rows).employees.length,3);
 assert.deepEqual(rows.map(r=>r.id),[1,2,3,4]);
});

test("mixed request list retains separate IDs, shared filters and correct endpoints",()=>{
 const rows=[
  {id:1,type:"hourly",date:"2026-12-15",starttime:"10:00",status:"approved",user_id:10,department_id:1},
  {id:1,kind:"forgotten",date:"2026-12-15",starttime:"10:00",status:"rejected",user_id:10,department_id:1},
  {id:2,kind:"mission",date:"2026-12-16",starttime:"14:00",status:"pending_hr",user_id:11,department_id:2},
  {id:2,type:"daily",date:"2026-12-14",status:"approved",user_id:11,department_id:2}
 ];
 assert.equal(new Set(rows.map(reviewKey)).size,4);
 assert.deepEqual(filterReviewRequests(rows).map(reviewType),["mission","hourly","forgotten","daily"]);
 assert.deepEqual(filterReviewRequests(rows,{type:"forgotten",department:"1",person:"10",status:"rejected"}),[rows[1]]);
 assert.deepEqual(filterReviewRequests(rows,{type:"mission",department:"1"}),[]);
 assert.equal(reviewPath(rows[0],true),"/review/1/details");
 assert.equal(reviewPath(rows[0]),"/review/1");
 assert.equal(reviewPath(rows[1],true),"/attendance/requests/1");
 assert.equal(reviewPath(rows[1]),"/attendance/requests/1");
 assert.equal(reviewPrintable(rows[0],false),false);
 assert.equal(reviewPrintable(rows[0],true),true);
 assert.equal(reviewPrintable(rows[1],false),true);
 assert.equal(reviewPrintable(rows[2],true),false);
});

test("mission extension is available at final or combined HR approval only",()=>{
 const r={kind:"mission",status:"pending_head",head_user_id:11,user_id:10};
 const hr={kind:"hr_manager",id:11};
 assert.equal(canExtendMission(r,hr),true);
 assert.equal(canExtendMission(r,{kind:"head",id:11}),false);
 assert.equal(canExtendMission(r,{kind:"hr_manager",id:12}),false);
 assert.equal(canExtendMission({...r,kind:"forgotten"},hr),false);
 assert.equal(canExtendMission({...r,status:"pending_hr"},{kind:"hr_client",id:12}),true);
 assert.equal(canExtendMission({...r,status:"pending_hr"},{kind:"hr_client",id:10}),false);
 assert.equal(canExtendMission({...r,status:"approved"},hr),false);
});
