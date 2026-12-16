import test from "node:test";
import assert from "node:assert/strict";
import {monthlyPaidUsed} from "../leave.mjs";
const tx=(date,kind,minutes,event_key,request_id=null)=>({effective_date:date,kind,minutes,event_key,request_id});
test("monthly paid usage includes additional paid entitlement consumed, nets attendance refunds and excludes other adjustments",()=>{
 const rows=[
  tx("2026-11-21","deduction",-180,"request:1",1),
  tx("2026-11-22","accrual",1200,"month:1:1405:9"),
  tx("2026-12-10","deduction",-300,"request:2",2),
  tx("2026-12-10","adjustment",300,"grant:request:3"),
  tx("2026-12-10","deduction",-300,"request:3",3),
  tx("2026-12-11","adjustment",180,"usage:refund:1:1"),
  tx("2026-12-12","adjustment",60,"usage:refund:2:1"),
  tx("2026-12-13","adjustment",-30,"usage:refund:2:2"),
  tx("2026-12-14","adjustment",120,"usage:refund:3:1"),
  tx("2026-12-14","adjustment",-120,"usage:grant:3:1"),
  tx("2026-12-17","adjustment",270,"revoke:refund:2"),
 ];
 assert.equal(monthlyPaidUsed(rows,"2026-12-10"),600);
 assert.equal(monthlyPaidUsed(rows,"2026-12-16"),450);
 assert.equal(monthlyPaidUsed(rows,"2026-12-17"),180);
 assert.equal(monthlyPaidUsed(rows,"2026-12-22"),0);
});
