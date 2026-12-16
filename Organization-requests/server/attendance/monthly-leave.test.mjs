import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {ledger,MONTHLY} from "../leave.mjs";
import {jalaliToISO} from "../../src/jalali.js";
const iso=s=>jalaliToISO(s);
function setup(){
 const db=new DatabaseSync(":memory:");
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 db.exec("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,role_id) VALUES(1,'SYSTEM-ADMIN','System','Admin','a@test','admin','x',1),(2,'2','HR','Manager','b@test','hr','x',2),(3,'3','Employee','Test','c@test','employee','x',5),(4,'4','Head','Test','d@test','head','x',4),(5,'5','HR','Client','e@test','client','x',3),(6,'6','Inactive','Test','f@test','inactive','x',5)");
 db.exec("UPDATE users SET active=0 WHERE id=6");
 return db;
}
test("initialize all active personnel once, preserve existing balances and exclude bootstrap admin",()=>{
 const db=setup();
 try{
 const l=ledger(db),date=iso("1405/09/25");
 db.prepare("INSERT INTO leave_accounts(user_id,effective_date,opening_minutes,actor_id) VALUES(?,?,300,1)").run(3,date);
 l.initializeMissing(1,date);l.initializeMissing(1,date);
 assert.equal(l.summary(2,date).balance_minutes,1200);
 assert.equal(l.summary(3,date).balance_minutes,300);
 assert.equal(l.summary(4,date).balance_minutes,1200);
 assert.equal(l.summary(5,date).balance_minutes,1200);
 assert.equal(l.account(1),undefined);assert.equal(l.account(6),undefined);
 assert.equal(db.prepare("SELECT count(*) n FROM leave_accounts").get().n,4);
 }finally{db.close()}
});
test("monthly reset expires unused allowance, grants and negative balance; skips old months and is idempotent across year boundary",()=>{
 const db=setup();
 try{
 const l=ledger(db),start=iso("1405/09/25"),next=iso("1405/10/01");
 l.initializeMissing(1,start);
 l.add(2,start,"adjustment",-900,"used");l.add(3,start,"adjustment",300,"bonus");l.add(4,start,"adjustment",-1200,"all-used");l.add(5,start,"adjustment",-1300,"negative");
 for(const id of [2,3,4,5]){assert.equal(l.summary(id,next).balance_minutes,MONTHLY);assert.equal(l.summary(id,next).balance_minutes,MONTHLY);}
 const end=iso("1406/01/01");
 l.add(2,next,"adjustment",-120,"same-day");
 assert.equal(l.summary(2,next).balance_minutes,1080);
 assert.equal(l.summary(2,end).balance_minutes,1200);
 assert.equal(l.summary(2,end).balance_minutes,1200);
 assert.equal(db.prepare("SELECT count(*) n FROM leave_transactions WHERE user_id=2 AND event_key LIKE 'reset:%'").get().n,4);
 assert.equal(db.prepare("SELECT count(*) n FROM leave_transactions WHERE event_key='used'").get().n,1);
 }finally{db.close()}
});
