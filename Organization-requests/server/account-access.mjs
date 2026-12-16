// Caller must wrap this operation in an immediate transaction.
export function setLoginBlocked(db,actor,id,blocked,roleAllowed){
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  if(typeof blocked!=="boolean")fail(400,"وضعیت ورود نامعتبر");
  const target=one("SELECT u.id,u.active,r.kind FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?",id);
  if(!target||!target.active||actor.id===id||!roleAllowed(actor,target.kind))fail(403,"دسترسی غیرمجاز");
  const exists=Boolean(one("SELECT user_id FROM account_login_blocks WHERE user_id=?",id));
  if(exists===blocked)return;
  if(blocked){
    if(one("SELECT id FROM departments WHERE head_user_id=?",id)||
       one("SELECT id FROM requests WHERE head_user_id=? AND status='pending_head'",id)||
       one("SELECT id FROM attendance_requests WHERE head_user_id=? AND status='pending_head'",id))
      fail(409,"ابتدا مدیر واحد را تغییر دهید و درخواست‌های در انتظار مدیر را تعیین تکلیف کنید");
    if(target.kind==="admin"&&one("SELECT count(*) n FROM users u JOIN roles r ON r.id=u.role_id WHERE u.active=1 AND r.kind='admin' AND NOT EXISTS(SELECT 1 FROM account_login_blocks WHERE user_id=u.id)").n<=1)fail(409,"آخرین مدیر سیستم");
    run("INSERT INTO account_login_blocks(user_id,actor_id) VALUES(?,?)",id,actor.id);
    run("DELETE FROM sessions WHERE user_id=?",id);
  }else{
    run("DELETE FROM account_login_blocks WHERE user_id=?",id);
  }
  run("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)",actor.id,blocked?"user.login.block":"user.login.unblock",String(id));
}
