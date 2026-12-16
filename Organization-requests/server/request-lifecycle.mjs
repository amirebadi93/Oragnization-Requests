import {currentLeaveEvidence} from "./attendance/leave-evidence.mjs";
const tables={leave:["requests","request_actions"],attendance:["attendance_requests","attendance_request_actions"]};
const tableFor=k=>{if(!Object.hasOwn(tables,k))throw Error("Invalid request category");return tables[k];};
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const latest=(db,k,id)=>db.prepare("SELECT * FROM request_changes WHERE category=? AND request_id=? ORDER BY revision DESC LIMIT 1").get(k,id);
export function decorateRequest(db,k,q){
 if(!q)return q;
 const x=latest(db,k,q.id);
 const usage=k==="leave"?db.prepare("SELECT requested_minutes,present_minutes,used_minutes,paid_minutes,sick_minutes,unpaid_minutes,extra_minutes,refund_minutes,grant_reversed_minutes,reconciled_at,evidence_json FROM leave_usage WHERE request_id=?").get(q.id):null;
 const overlap=k==="leave"?db.prepare("SELECT minutes,intervals_json FROM leave_overlap WHERE request_id=?").get(q.id):null;
 if(usage){usage.overlap_minutes=overlap?.minutes??0;usage.present_minutes-=usage.overlap_minutes;usage.attendance_verified=currentLeaveEvidence(db,q.user_id??db.prepare("SELECT user_id FROM requests WHERE id=?").get(q.id)?.user_id,JSON.parse(usage.evidence_json));delete usage.evidence_json;}
 return {...q,...(k==="leave"?{usage:usage??null,overlap_intervals:overlap?JSON.parse(overlap.intervals_json):null}:{}),revision:x?.revision??0,status:q.status==="rejected"&&["withdrawn","revoked"].includes(x?.action)?x.action:q.status,change_note:x?.action==="edited"?"درخواست قبل از تایید ویرایش شده است":x?.note??null,changed_at:x?.created_at??null};
}
export function checkRevision(db,k,id,expected=0){
 if(!Number.isSafeInteger(expected)||expected<0||expected!==(latest(db,k,id)?.revision??0))fail(409,"درخواست تغییر کرده است؛ جزئیات را دوباره باز کنید");
}
export function recordChange(db,k,q,action,actor,note,after={}){
 const revision=(latest(db,k,q.id)?.revision??0)+1;
 db.prepare("INSERT INTO request_changes(category,request_id,revision,action,actor_id,note,before_json,after_json) VALUES(?,?,?,?,?,?,?,?)").run(k,q.id,revision,action,actor??null,note,JSON.stringify(q),JSON.stringify(after));
 db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)").run(actor??null,k+".request."+action,JSON.stringify({id:q.id,revision,note}));
}
export function ownerRequest(db,k,a,id,expected,editing){
 const [table,actions]=tableFor(k);
 const q=db.prepare("SELECT * FROM "+table+" WHERE id=? AND user_id=?").get(id,a.id);
 if(!q)fail(404,"درخواست یافت نشد");
 if(editing){
  if(q.status!=="pending_head"||db.prepare("SELECT id FROM "+actions+" WHERE request_id=?").get(id))fail(409,"ویرایش فقط پیش از هرگونه تأیید امکان‌پذیر است");
 }else if(!["pending_head","pending_hr"].includes(q.status)||db.prepare("SELECT id FROM "+actions+" WHERE request_id=? AND stage='hr' AND decision='approve'").get(id))fail(409,"لغو فقط پیش از تأیید نهایی امکان‌پذیر است");
 checkRevision(db,k,id,expected);
 return q;
}
export function withdrawRequest(db,k,a,id,expected){
 const q=ownerRequest(db,k,a,id,expected,false);
 const [table]=tableFor(k);
 db.prepare("UPDATE "+table+" SET status='rejected' WHERE id=?").run(id);
 recordChange(db,k,q,"withdrawn",a.id,"لغو درخواست توسط ثبت‌کننده");
 return decorateRequest(db,k,db.prepare("SELECT * FROM "+table+" WHERE id=?").get(id));
}
