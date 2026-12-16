import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {setLoginBlocked} from "../account-access.mjs";
test("login suspension preserves personnel, revokes sessions, supports restoration and checks permissions",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 const add=db.prepare("INSERT INTO users(id,punch_id,first_name,last_name,email,username,password_hash,role_id) VALUES(?,?,?,?,?,?,?,(SELECT id FROM roles WHERE kind=?))");
 for(const [id,kind] of [[1,"admin"],[2,"employee"],[3,"hr_client"],[4,"head"]])add.run(id,String(id),"Test",kind,id+"@test.invalid","u"+id,"unused",kind);
 const admin={id:1,kind:"admin"},client={id:3,kind:"hr_client"};
 const allowed=(a,k)=>a.kind==="admin"||(a.kind==="hr_client"&&k==="employee");
 const blocked=id=>Boolean(db.prepare("SELECT user_id FROM account_login_blocks WHERE user_id=?").get(id));
 db.prepare("INSERT INTO sessions VALUES(?,?,?)").run("test",2,9999999999999);
 assert.throws(()=>setLoginBlocked(db,admin,1,true,allowed),/دسترسی/);
 assert.throws(()=>setLoginBlocked(db,client,4,true,allowed),/دسترسی/);
 db.exec("INSERT INTO departments(id,name,head_user_id) VALUES(1,'IT',4)");
 assert.throws(()=>setLoginBlocked(db,admin,4,true,allowed),/مدیر/);
 setLoginBlocked(db,admin,2,true,allowed);assert.equal(blocked(2),true);
 assert.equal(db.prepare("SELECT active FROM users WHERE id=2").get().active,1);
 assert.equal(db.prepare("SELECT count(*) n FROM sessions WHERE user_id=2").get().n,0);
 setLoginBlocked(db,admin,2,true,allowed);
 setLoginBlocked(db,admin,2,false,allowed);assert.equal(blocked(2),false);
 assert.equal(db.prepare("SELECT count(*) n FROM audit_log").get().n,2);
 }finally{db.close()}
});
