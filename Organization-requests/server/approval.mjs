// Server-side submission routing. Never accept role or approval stage from the client.
export function submissionRoute(db,a){
 const dep=db.prepare("SELECT d.id,d.head_user_id,u.active AS head_active,r.kind AS head_kind FROM departments d LEFT JOIN users u ON u.id=d.head_user_id LEFT JOIN roles r ON r.id=u.role_id WHERE d.id=?").get(a.department_id??0);
 const fail=()=>{throw Object.assign(new Error("مدیر واحد تعیین نشده است"),{status:409})};
 if(!dep)fail();
 const final=a.kind==="hr_manager";
 const skip=final||a.kind==="head"||dep.head_user_id===a.id;
 if(!skip&&(!dep.head_active||!["head","admin","hr_manager","hr_client"].includes(dep.head_kind)))fail();
 return {departmentId:dep.id,headId:skip?a.id:dep.head_user_id,autoHead:skip,autoHR:final};
}
export function automaticHead(db,table,id,a){
 if(!["requests","attendance_requests"].includes(table))throw Error("Invalid request table");
 const actions=table==="requests"?"request_actions":"attendance_request_actions";
 db.prepare("UPDATE "+table+" SET status='pending_hr' WHERE id=? AND status='pending_head'").run(id);
 db.prepare("INSERT INTO "+actions+"(request_id,actor_id,stage,decision,self_approval,note) VALUES(?,?,'head','approve',1,?)").run(id,a.id,"تأیید خودکار مرحله مدیر واحد");
 db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)").run(a.id,table+".auto_head",String(id));
}
export function autoApproveLeave(db,id,a,route,leave){
 if(!route.autoHead)return;
 automaticHead(db,"requests",id,a);
 if(!route.autoHR)return;
 const q=db.prepare("SELECT * FROM requests WHERE id=?").get(id);
 leave.deduct(q,a.id);
 db.prepare("UPDATE requests SET status='approved' WHERE id=?").run(id);
 db.prepare("INSERT INTO request_actions(request_id,actor_id,stage,decision,self_approval,note) VALUES(?,?,'hr','approve',1,?)").run(id,a.id,"تأیید خودکار مدیر منابع انسانی");
 db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)").run(a.id,"requests.auto_hr",String(id));
}
