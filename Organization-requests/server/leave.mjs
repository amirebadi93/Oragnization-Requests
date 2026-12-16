import { jalaliToISO } from "../src/jalali.js";
export const MONTHLY = 1200, CARRY = 4320;
const dayMs = 86400000;
const persian = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
});
const iran = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Tehran",
});
export const today = () => {
  const p = Object.fromEntries(
    iran.formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return p.year + "-" + p.month + "-" + p.day;
};
const parts = (iso) => {
  const p = Object.fromEntries(
    persian
      .formatToParts(new Date(iso + "T00:00:00Z"))
      .map((x) => [x.type, x.value]),
  );
  return [Number(p.year), Number(p.month), Number(p.day)];
};
const isoDay = (n) => new Date(n).toISOString().slice(0, 10);
export function validateLeaveType(value) {
  if(typeof value!=="string"||!["استحقاقی","استعلاجی","بدون حقوق"].includes(value.trim()))
    throw Object.assign(new Error("نوع مرخصی نامعتبر"),{status:400});
  return value.trim();
}
export function cost(q, holidayDates) {
  const holidays = new Set(holidayDates),
    start = Date.parse(q.date),
    end = Date.parse(q.enddate);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end < start ||
    end - start > 366 * dayMs
  )
    throw Object.assign(new Error("بازه تاریخ نامعتبر یا بیش از یک سال است"), {
      status: 400,
    });
  const work = (n) => {
    const iso = isoDay(n),
      d = new Date(n).getUTCDay();
    return holidays.has(iso) || d === 5 ? 0 : d === 4 ? 240 : 480;
  };
  let minutes = 0,
    workdays = 0;
  if (q.type === "hourly") {
    const tm = (s) => {
      const [h, m] = String(s).split(":").map(Number);
      return h * 60 + m;
    };
    minutes = tm(q.endtime) - tm(q.starttime);
    workdays = 1;
    if (!Number.isInteger(minutes) || minutes <= 0 || minutes > work(start))
      throw Object.assign(
        new Error("مدت مرخصی ساعتی با ساعت کاری این روز مطابقت ندارد"),
        { status: 400 },
      );
  } else {
    for (let n = start; n <= end; n += dayMs) {
      const m = work(n);
      minutes += m;
      if (m) workdays++;
    }
  }
  if (!minutes)
    throw Object.assign(new Error("در این بازه روز کاری وجود ندارد"), {
      status: 400,
    });
  return { minutes, workdays };
}
// Usage follows the existing approval-date accounting policy. Refunds
// are attributed to the original debit, not the month of the refund.
export function monthlyPaidUsed(transactions,until=today()){
 const [y,m]=parts(until);
 const start=jalaliToISO(y+"/"+m+"/1");
 const refunds=new Map();
 for(const t of transactions){
  if(t.effective_date>until||t.kind!=="adjustment")continue;
  const match=/^(?:revoke:refund:(\d+)|usage:refund:(\d+):\d+)$/.exec(t.event_key||"");
  if(!match)continue;
  const id=match[1]||match[2];
  refunds.set(id,(refunds.get(id)||0)+t.minutes);
 }
 return transactions.reduce((sum,t)=>{
  if(t.kind!=="deduction"||t.effective_date<start||t.effective_date>until||t.minutes>=0)return sum;
  const paid=-t.minutes;
  const returned=Math.min(paid,Math.max(0,refunds.get(String(t.request_id))||0));
  return sum+paid-returned;
 },0);
}
export function ledger(db) {
  const one = (s, ...a) => db.prepare(s).get(...a),
    all = (s, ...a) => db.prepare(s).all(...a),
    run = (s, ...a) => db.prepare(s).run(...a);
  const account = (id) =>
    one("SELECT * FROM leave_accounts WHERE user_id=?", id);
  const balanceBefore = (id, d) =>
    account(id).opening_minutes +
    one(
      "SELECT COALESCE(SUM(minutes),0) n FROM leave_transactions WHERE user_id=? AND effective_date<?",
      id,
      d,
    ).n;
  const add = (id, d, k, m, key, request = null, actor = null, note = "") =>
    run(
      "INSERT OR IGNORE INTO leave_transactions(user_id,effective_date,kind,minutes,event_key,request_id,actor_id,note) VALUES (?,?,?,?,?,?,?,?)",
      id,
      d,
      k,
      m,
      key,
      request,
      actor,
      note,
    );
  // Keep the existing policy marker for database compatibility.
  // Existing accounts retain their original accrual start dates.
  function initializePolicy(effective = today()) {
    run("INSERT OR IGNORE INTO leave_policy(id,effective_date) VALUES(1,?)",effective);
    return one("SELECT effective_date FROM leave_policy WHERE id=1").effective_date;
  }
  function initialize(id, actor, effective = today()) {
    const u = one("SELECT id FROM users WHERE id=? AND active=1 AND punch_id<>'SYSTEM-ADMIN'",id);
    if(!u) return false;
    const result = run("INSERT OR IGNORE INTO leave_accounts(user_id,effective_date,opening_minutes,actor_id) VALUES(?,?,?,?)",id,effective,MONTHLY,actor);
    if(result.changes)run("INSERT INTO audit_log(actor_id,action,target) VALUES(?,?,?)",actor,"leave.default.initialize",String(id));
    return Boolean(result.changes);
  }
  function initializeMissing(actor, effective = today()) {
    initializePolicy(effective);
    for(const u of all("SELECT u.id FROM users u LEFT JOIN leave_accounts l ON l.user_id=u.id WHERE u.active=1 AND u.punch_id<>'SYSTEM-ADMIN' AND l.user_id IS NULL"))
      initialize(u.id,actor,effective);
  }
  function accrue(id, until = today()) {
    const a = account(id);
    if (!a) return;
    let [y,m]=parts(a.effective_date);
    const [ey,em]=parts(until);
    for(;y<ey||(y===ey&&m<=em);m++){
      if(m===13){m=1;y++;if(y>ey||(y===ey&&m>em))break;}
      const d=jalaliToISO(y+"/"+m+"/1");
      if(d<=a.effective_date||d>until)continue;
      // Preserve audit history if the briefly published reset policy was run.
      // Reverse its signed entry exactly once before applying the normal credit.
      const suffix=id+":"+y+":"+m;
      const reset=one("SELECT minutes FROM leave_transactions WHERE event_key=?","reset:"+suffix);
      if(reset)add(id,d,"adjustment",-reset.minutes,"undo-reset:"+suffix,null,null,"اصلاح بازنشانی و بازگشت مانده قبلی");
      if(m===1&&!one("SELECT id FROM leave_transactions WHERE event_key=?","carry:"+id+":"+y)){
        const prev=balanceBefore(id,d);
        add(id,d,"carryover",-Math.max(0,prev-CARRY),"carry:"+id+":"+y);
      }
      add(id,d,"accrual",MONTHLY,"month:"+suffix,null,null,"افزایش سهمیه ماهانه به میزان ۲۰ ساعت");
    }
  }
  function summary(id, until = today()) {
    const a = account(id);
    if (!a) return { configured: false, monthly_minutes: MONTHLY };
    accrue(id, until);
    const transactions = all(
      "SELECT effective_date,kind,minutes,note,request_id,event_key FROM leave_transactions WHERE user_id=? AND effective_date<=? ORDER BY effective_date DESC,id DESC",
      id, until,
    );
    return {
      configured: true,
      effective_date: a.effective_date,
      opening_minutes: a.opening_minutes,
      monthly_minutes: MONTHLY,
      monthly_used_minutes: monthlyPaidUsed(transactions,until),
      balance_minutes:
        a.opening_minutes + transactions.reduce((s, t) => s + t.minutes, 0),
      transactions,
    };
  }
  function deduct(q, actor) {
    if (q.leavetype !== "استحقاقی") return;
    const a = account(q.user_id);
    if (!a)
      throw Object.assign(new Error("ابتدا مانده اولیه پرسنل را تنظیم کنید"), {
        status: 409,
      });
    accrue(q.user_id);
    const c =
      one("SELECT * FROM request_leave_cost WHERE request_id=?", q.id) ||
      cost(
        q,
        all("SELECT date FROM holidays").map((x) => x.date),
      );
    add(
      q.user_id,
      today(),
      "deduction",
      -c.minutes,
      "request:" + q.id,
      q.id,
      actor,
      "تایید نهایی مرخصی",
    );
  }
  return { account, summary, accrue, add, deduct, initialize, initializeMissing, initializePolicy };
}
