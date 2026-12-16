import {today} from "./leave.mjs";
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
// Finalize only inside the caller's transaction. The current balance is
// recalculated under the write lock; the client cannot supply allocation amounts.
export function finalizeLeave(db,q,a,leave,options={}){
 const c=db.prepare("SELECT minutes FROM request_leave_cost WHERE request_id=?").get(q.id);
 if(!c)throw Object.assign(new Error("مدت مرخصی مشخص نیست"),{status:409});
 const total=c.minutes;
 let paid=0,sick=0,unpaid=0,extra=0;
 if(q.leavetype==="استحقاقی"){
  const balance=leave.summary(q.user_id);
  if(!balance.configured)throw Object.assign(new Error("ابتدا مانده اولیه پرسنل را تنظیم کنید"),{status:409});
  const available=Math.max(0,balance.balance_minutes);
  const excess=Math.max(0,total-available);
  if(excess){
   if(!["grant","sick","unpaid"].includes(options.excess_mode))
    throw Object.assign(new Error("مانده کافی نیست؛ نحوه تأیید مازاد را انتخاب کنید"),{status:409});
   if(options.expected_excess!==excess)
    throw Object.assign(new Error("مانده تغییر کرده است؛ جزئیات را دوباره بررسی کنید"),{status:409});
   if(options.excess_mode==="grant"){
    extra=excess;paid=total;
    leave.add(q.user_id,today(),"adjustment",extra,"grant:request:"+q.id,null,a.id,"افزایش موردی سهمیه برای درخواست "+q.id);
   }else{
    paid=total-excess;
    if(options.excess_mode==="sick")sick=excess;else unpaid=excess;
   }
  }else{
   if(options.excess_mode)throw Object.assign(new Error("مانده تغییر کرده است؛ جزئیات را دوباره بررسی کنید"),{status:409});
   paid=total;
  }
  if(paid)leave.add(q.user_id,today(),"deduction",-paid,"request:"+q.id,q.id,a.id,"تأیید نهایی مرخصی استحقاقی");
 }else if(q.leavetype==="استعلاجی")sick=total;else unpaid=total;
 db.prepare("INSERT INTO leave_allocations(request_id,paid_minutes,sick_minutes,unpaid_minutes,extra_minutes,actor_id) VALUES(?,?,?,?,?,?)").run(q.id,paid,sick,unpaid,extra,a.id);
 db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)").run(a.id,"leave.allocate",JSON.stringify({id:q.id,paid,sick,unpaid,extra}));
}
export function autoApproveLeave(db,id,a,route,leave,options={}){
 if(!route.autoHead)return;
 automaticHead(db,"requests",id,a);
 if(!route.autoHR)return;
 const q=db.prepare("SELECT * FROM requests WHERE id=?").get(id);
 finalizeLeave(db,q,a,leave,options);
 db.prepare("UPDATE requests SET status='approved' WHERE id=?").run(id);
 db.prepare("INSERT INTO request_actions(request_id,actor_id,stage,decision,self_approval,note) VALUES(?,?,'hr','approve',1,?)").run(id,a.id,"تأیید خودکار مدیر منابع انسانی");
 db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)").run(a.id,"requests.auto_hr",String(id));
}
