import { decorateRequest, ownerRequest, recordChange, checkRevision } from "../request-lifecycle.mjs";
import { submissionRoute, automaticHead } from "../approval.mjs";
import { today } from "../leave.mjs";
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const hr = (a) => ["admin", "hr_manager", "hr_client"].includes(a.kind);
const text = (v, max) => {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max)
    fail(400, "اطلاعات نامعتبر");
  return v.trim();
};
const time = (v) => {
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
    fail(400, "ساعت نامعتبر");
  return v;
};
const date = (v) => {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) ||
    new Date(v).toISOString().slice(0, 10) !== v ||
    v > today()
  )
    fail(400, "تاریخ نامعتبر");
  return v;
};
export function attendanceRequests(db) {
  const one = (s, ...a) => db.prepare(s).get(...a),
    all = (s, ...a) => db.prepare(s).all(...a),
    run = (s, ...a) => db.prepare(s).run(...a);
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const x = fn();
      db.exec("COMMIT");
      return x;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const get = (id) => one("SELECT q.*,d.name AS department FROM attendance_requests q JOIN departments d ON d.id=q.department_id WHERE q.id=?", id);
  const visible = (a, q) =>
    q && (q.user_id === a.id || q.head_user_id === a.id || hr(a));
  const punches = (q) =>
    all(
      "SELECT occurred_at,direction,source FROM attendance_events WHERE user_id=? AND occurred_at>=? AND occurred_at<? ORDER BY occurred_at",
      q.user_id,
      q.date + " 00:00:00",
      q.date + " 24:00:00",
    );
  // Half-open intervals: adjacent missions are allowed; pending and approved
  // missions reserve their requested or final approved time range.
  function missionConflict(userId,d,start,end,excludeId=0){
    return one(
      "SELECT id FROM attendance_requests WHERE user_id=? AND date=? AND kind='mission' AND status IN ('pending_head','pending_hr','approved') AND id<>? AND COALESCE(approved_starttime,starttime)<? AND COALESCE(approved_endtime,endtime)>?",
      userId,d,excludeId,end,start
    );
  }
  function fields(b){
    const d = date(b.date),
      reason = text(b.reason, 1000),
      kind = b.kind;
    if (!["forgotten", "mission"].includes(kind))
      fail(400, "نوع درخواست نامعتبر");
    let start = null,
      end = null,
      location = null,
      type = null;
    if (kind === "forgotten") {
      type = b.punch_type;
      if (!["entry", "exit", "both"].includes(type))
        fail(400, "نوع تردد نامعتبر");
      if (type !== "exit") start = time(b.starttime);
      if (type !== "entry") end = time(b.endtime);
    } else {
      start = time(b.starttime);
      end = time(b.endtime);
      location = text(b.location, 500);
    }
    if (start && end && start >= end) fail(400, "ساعت پایان نامعتبر");
    return {d,reason,kind,start,end,location,type};
  }
  function checkConflict(a,{d,kind,start,end,type},excludeId=0){
      if (kind === "mission") {
        if (missionConflict(a.id,d,start,end,excludeId))
          fail(409,"بازه زمانی مأموریت با درخواست در انتظار بررسی یا تأییدشده تداخل دارد");
      } else if (
        one(
          "SELECT id FROM attendance_requests WHERE user_id=? AND date=? AND kind='forgotten' AND status IN ('pending_head','pending_hr') AND id<>? AND (punch_type=? OR punch_type='both' OR ?='both')",
          a.id,d,excludeId,type,type,
        )
      ) fail(409,"برای این تاریخ و نوع تردد، درخواست دیگری در انتظار بررسی است");

  }
  function edit(a,id,b){
    return tx(()=>{
      const q=ownerRequest(db,"attendance",a,id,b.expected_revision,true);
      const f=fields(b);
      checkConflict(a,f,id);
      run("UPDATE attendance_requests SET kind=?,date=?,punch_type=?,starttime=?,endtime=?,location=?,reason=? WHERE id=?",f.kind,f.d,f.type,f.start,f.end,f.location,f.reason,id);
      const updated=get(id);
      recordChange(db,"attendance",q,"edited",a.id,"ویرایش درخواست پیش از تأیید",updated);
      return decorateRequest(db,"attendance",updated);
    });
  }
  function submit(a, b) {
    const {d,reason,kind,start,end,location,type}=fields(b);
    return tx(() => {
      const route = submissionRoute(db,a);
      checkConflict(a,{d,kind,start,end,type});
      const id = run(
        "INSERT INTO attendance_requests(user_id,department_id,head_user_id,employee_name,employee_position,kind,date,punch_type,starttime,endtime,location,reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        a.id,
        route.departmentId,
        route.headId,
        a.name,
        a.position || "",
        kind,
        d,
        type,
        start,
        end,
        location,
        reason,
      ).lastInsertRowid;
      if(route.autoHead)automaticHead(db,"attendance_requests",Number(id),a);
      if(route.autoHR)return applyDecision(a,Number(id),{decision:"approve"}, "تأیید خودکار مدیر منابع انسانی");
      return get(Number(id));
    });
  }
  function detail(a, id) {
    const q = get(id);
    if (!visible(a, q)) fail(404, "درخواست یافت نشد");
    return {
      ...decorateRequest(db,"attendance",q),
      punches: punches(q),
      actions: all(
        "SELECT x.*,u.first_name||' '||u.last_name AS name,r.name AS position FROM attendance_request_actions x JOIN users u ON u.id=x.actor_id JOIN roles r ON r.id=u.role_id WHERE request_id=? ORDER BY x.id",
        id,
      ),
    };
  }
  function decide(a, id, b) {
    if (!["approve", "reject"].includes(b.decision)) fail(400, "تصمیم نامعتبر");
    const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : "";
    if (b.decision === "reject" && !note)
      fail(400, "علت رد درخواست الزامی است");
    return tx(() => applyDecision(a,id,b,note));
  }
  function applyDecision(a,id,b,note){
      const q = get(id);
      if (!visible(a, q)) fail(404, "درخواست یافت نشد");
      const stage =
        q.status === "pending_head"
          ? "head"
          : q.status === "pending_hr"
            ? "hr"
            : null;
      if (!stage) fail(409, "درخواست قبلا بررسی شده");
      checkRevision(db,"attendance",id,b.expected_revision);
      if (stage === "head" && (q.head_user_id !== a.id || q.user_id === a.id))
        fail(403, "فقط مدیر تعیین شده");
      if (stage === "hr" && (!hr(a)||(q.user_id===a.id&&a.kind!=="hr_manager"))) fail(403, "فقط منابع انسانی");
      const combined=stage==="head"&&a.kind==="hr_manager"&&b.decision==="approve";
      const next =
        b.decision === "reject"
          ? "rejected"
          : stage === "head" && !combined
            ? "pending_hr"
            : "approved";
      let start = null,
        end = null;
      if (next === "approved") {
        start = q.starttime;
        end = q.endtime;
        if (q.kind === "mission" && b.approved_endtime != null) {
          end = time(b.approved_endtime);
          if (end < q.endtime) fail(400, "ساعت تایید شده نامعتبر");
          if (end !== q.endtime && !note)
            fail(400, "علت تغییر ساعت الزامی است");
          if (
            end !== q.endtime &&
            !punches(q).some((p) => p.occurred_at.slice(11, 16) === end)
          )
            fail(400, "ساعت ورود واقعی ثبت نشده است");
        }
        if(q.kind === "mission" && missionConflict(q.user_id,q.date,start,end,q.id))
          fail(409,"بازه زمانی مأموریت با درخواست دیگری تداخل دارد");
        if (q.kind === "forgotten") {
          const u = one("SELECT punch_id FROM users WHERE id=?", q.user_id);
          for (const [direction, t] of [
            ["entry", start],
            ["exit", end],
          ]) {
            if (!t) continue;
            const at = q.date + " " + t + ":00";
            if (
              one(
                "SELECT id FROM attendance_events WHERE punch_id=? AND substr(occurred_at,1,16)=?",
                u.punch_id,
                at.slice(0, 16),
              )
            )
              fail(409, "تردد در این دقیقه قبلا ثبت شده است");
            run(
              "INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,source,source_event_key,raw_status) VALUES (?,?,?,?,'HR',?,?)",
              q.user_id,
              u.punch_id,
              at,
              direction,
              "request:" + id + ":" + direction,
              JSON.stringify({ request_id: id, approved_by: a.id }),
            );
          }
        }
      }
      run(
        "UPDATE attendance_requests SET status=?,approved_starttime=?,approved_endtime=? WHERE id=?",
        next,
        start,
        end,
        id,
      );
      run(
        "INSERT INTO attendance_request_actions(request_id,actor_id,stage,decision,note,self_approval) VALUES (?,?,?,?,?,?)",
        id,
        a.id,
        stage,
        b.decision,
        note,
        Number(q.user_id === a.id),
      );
      if(combined)run("INSERT INTO attendance_request_actions(request_id,actor_id,stage,decision,note,self_approval) VALUES(?,?,'hr','approve',?,0)",id,a.id,"تأیید نهایی همزمان مدیر منابع انسانی");
      run(
        "INSERT INTO audit_log(actor_id,action,target) VALUES (?,?,?)",
        a.id,
        "attendance.request." + next,
        String(id),
      );
      return detail(a, id);
  }
  function list(a, review = false) {
    if (!review)
      return all(
        "SELECT * FROM attendance_requests WHERE user_id=? ORDER BY id DESC",
        a.id,
      ).map(q=>decorateRequest(db,"attendance",q));
    const reviewSql="SELECT q.*,d.name AS department FROM attendance_requests q JOIN departments d ON d.id=q.department_id";
    if (hr(a)) return all(reviewSql+" ORDER BY q.date DESC,q.id DESC").map(q=>decorateRequest(db,"attendance",q));
    return all(
      reviewSql+" WHERE q.head_user_id=? ORDER BY q.date DESC,q.id DESC",
      a.id,
    ).map(q=>decorateRequest(db,"attendance",q));
  }
  return { submit, edit, detail, decide, list };
}
