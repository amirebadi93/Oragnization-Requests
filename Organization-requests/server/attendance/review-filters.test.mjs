import test from "node:test";
import assert from "node:assert/strict";
import {filterReviewRequests,requestFilterOptions} from "../../src/reviewFilters.js";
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
