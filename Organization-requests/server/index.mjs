import { reconcileApprovedLeaves } from "./attendance/reconcile-leave.mjs";
import { assertNoLeaveConflict } from "./leave-overlap.mjs";
import { decorateRequest, ownerRequest, withdrawRequest, recordChange, checkRevision } from "./request-lifecycle.mjs";
import { submissionRoute, autoApproveLeave, finalizeLeave } from "./approval.mjs";
import { employment, verifyCoverage } from "./attendance/coverage.mjs";
import { hrReport } from "./attendance/hr-report.mjs";
import { attendanceMonth } from "./attendance/report.mjs";
import { departmentDashboard } from "./attendance/department-dashboard.mjs";
import { attendanceRequests } from "./attendance/requests.mjs";
import { setLoginBlocked } from "./account-access.mjs";
import { ledger, cost, today, validateLeaveType } from "./leave.mjs";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  randomBytes,
  createHash,
} from "node:crypto";
import {passwordValid, localPasswordHash as passwordHash, verifyLocalPassword as verify} from './integration/password-policy.mjs';
import {sqlPersonnel, projectSqlPersonnel, authenticateSqlUser, changeSqlUserPassword, sqlIdentityMatches} from './integration/sql-personnel.mjs';
import {
  initializeSessionVersion,
  requireAuthVersion,
  sessionVersionMatches,
  advanceSessionVersion
} from './integration/session-version.mjs';

import {
  verifySqlPassword,
  newSqlCredential
} from './integration/password-policy.mjs';

const sqlMode = process.env.HR_SQL_PERSONNEL === '1';
const versionedSql = process.env.HR_SQL_AUTH_VERSION === '1';

if (versionedSql && !sqlMode)
  throw Error('Versioned authentication requires SQL personnel mode');

const sessionSql = versionedSql
  ? {
      credential: username =>
        sqlPersonnel.credentialVersioned(username)
    }
  : sqlPersonnel;
// Production remains fail-closed until SQL account administration and a
// dedicated service identity are implemented and tested.
if (sqlMode && process.env.NODE_ENV === 'production' &&
    (!versionedSql || process.env.HR_SQL_SYNC !== '1'))
  throw Error('Production requires versioned authentication and SQL synchronization');
if(sqlMode && !process.env.HR_DB_PATH) throw Error('Explicit isolated HR_DB_PATH required');
const dbPath = resolve(process.env.HR_DB_PATH || "server/data/hr.sqlite");
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
initializeSessionVersion(db);
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
const one = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const hash = (x) => createHash("sha256").update(x).digest("hex");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const str = (v, max = 150) => {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max)
    fail(400, "اطلاعات نامعتبر است");
  return v.trim();
};
const int = (v) => {
  if (!Number.isSafeInteger(Number(v)) || Number(v) < 1)
    fail(400, "شناسه نامعتبر");
  return Number(v);
};
const password = (p) => {
  if (!passwordValid(p))
    fail(400, "رمز عبور باید ۸ تا ۱۲۸ کاراکتر باشد");
  return p;
};
const email = (v) => {
  v = str(v, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail(400, "ایمیل نامعتبر");
  return v;
};
const selectUser =
  "SELECT u.id,u.punch_id,u.first_name,u.last_name,u.email,u.username,u.department_id,u.role_id,u.active,EXISTS(SELECT 1 FROM account_login_blocks lb WHERE lb.user_id=u.id) AS login_blocked,u.must_change_password,EXISTS(SELECT 1 FROM departments md WHERE md.id=u.department_id AND md.head_user_id=u.id AND r.kind IN ('head','hr_manager','hr_client','admin')) AS manages_department,r.name AS role,r.kind,d.name AS department,u.first_name||' '||u.last_name AS name,r.name AS position FROM users u JOIN roles r ON r.id=u.role_id LEFT JOIN departments d ON d.id=u.department_id";
const user = (id) => one(selectUser + " WHERE u.id=?", id);
const hr = (u) => ["admin", "hr_manager", "hr_client"].includes(u.kind);
const manager = (u) => ["admin", "hr_manager"].includes(u.kind);
const audit = (u, action, target) =>
  run(
    "INSERT INTO audit_log(actor_id,action,target) VALUES (?,?,?)",
    u?.id ?? null,
    action,
    String(target),
  );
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
const leave = ledger(db);
const attendance = attendanceRequests(db);
const holidayDates = () => all("SELECT date FROM holidays").map((x) => x.date);
const minutesValue = (v) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || Math.abs(v) > 525600)
    fail(400, "مقدار دقیقه نامعتبر");
  return v;
};
const bootstrap = process.env.HR_BOOTSTRAP_PASSWORD;
if (!one("SELECT id FROM users LIMIT 1")) {
  if (!bootstrap || !process.env.HR_BOOTSTRAP_EMAIL)
    throw new Error(
      "Set HR_BOOTSTRAP_PASSWORD and HR_BOOTSTRAP_EMAIL for first run",
    );
  run(
    "INSERT INTO users(punch_id,first_name,last_name,email,username,password_hash,role_id) VALUES (?,?,?,?,?,?,(SELECT id FROM roles WHERE kind=? LIMIT 1))",
    "SYSTEM-ADMIN",
    "System",
    "Administrator",
    email(process.env.HR_BOOTSTRAP_EMAIL),
    process.env.HR_BOOTSTRAP_USERNAME || "admin",
    passwordHash(password(bootstrap)),
    "admin",
  );
}
// SQL-managed identity changes are deliberately blocked in this phase.
// A fresh read at startup preserves SQL account flags and existing workflow IDs.
if (sqlMode) {
  if (!process.env.HR_DB_PATH) throw Error('Explicit isolated HR_DB_PATH required');
  const snapshot = await sqlPersonnel.profiles();

  if (versionedSql) {
    if (!snapshot.profiles?.length)
      throw Error('SQL personnel snapshot is empty');

    const probe = await sqlPersonnel.credentialVersioned(
      snapshot.profiles[0].Username
    );

    requireAuthVersion(probe?.AuthVersion);
  }

  projectSqlPersonnel(db, snapshot);
  db.exec("CREATE TABLE IF NOT EXISTS sql_integration_marker(id INTEGER PRIMARY KEY CHECK(id=1)); INSERT OR IGNORE INTO sql_integration_marker VALUES(1)");
}
if (!sqlMode && one("SELECT name FROM sqlite_master WHERE type='table' AND name='sql_personnel'")) throw Error('SQL-managed database requires SQL personnel mode');
const sqlIdentity = id => sqlMode ? one('SELECT * FROM sql_personnel WHERE user_id=?',id) : null;
// Preserve existing accounts; initialize missing personnel and establish the new policy once.
tx(()=>{
  const actor=one("SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.kind='admin' AND u.active=1 ORDER BY u.id LIMIT 1");
  if(!actor)throw new Error("Active system administrator required for leave initialization");
  leave.initializeMissing(actor.id);
  reconcileApprovedLeaves(db);
});
const production = process.env.NODE_ENV === "production";
if (production && !process.env.HR_ORIGIN)
  throw new Error("HR_ORIGIN required in production");
const origin = process.env.HR_ORIGIN || "http://localhost:5173";
const cookie = (token, age) =>
  "hr_session=" +
  token +
  "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
  age +
  (production ? "; Secure" : "");
const tokenFrom = (req) =>
  req.headers.cookie?.match(/(?:^|;\s*)hr_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const loginAttempts = new Map();
async function body(req) {
  let s = "";
  for await (const chunk of req) {
    s += chunk;
    if (Buffer.byteLength(s) > 32768) fail(413, "Request too large");
  }
  try {
    return JSON.parse(s || "{}");
  } catch {
    fail(400, "Invalid JSON");
  }
}
function response(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
}
const date = (v) => {
  v = str(v, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) ||
    new Date(v).toISOString().slice(0, 10) !== v
  )
    fail(400, "تاریخ نامعتبر");
  return v;
};
const time = (v) => {
  v = str(v, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) fail(400, "ساعت نامعتبر");
  return v;
};
function leaveFields(b){
      const type = b.type;
      if (!["daily", "hourly"].includes(type)) fail(400, "نوع درخواست نامعتبر");
      const start = date(b.date),
        end = type === "daily" ? date(b.enddate) : start;
      if (end < start) fail(400, "تاریخ پایان نامعتبر");
      const st = type === "hourly" ? time(b.starttime) : null,
        et = type === "hourly" ? time(b.endtime) : null;
      if (st && et <= st) fail(400, "ساعت پایان نامعتبر");
      const c = cost(
        { type, date: start, enddate: end, starttime: st, endtime: et },
        holidayDates(),
      );
      const days = type === "daily" ? c.workdays : null;
      const lt = validateLeaveType(b.leavetype);
      return {type,start,end,st,et,days,lt,c,replacement:str(b.replacement)};
}
function roleAllowed(actor, target) {
  return (
    actor.kind === "admin" ||
    (actor.kind === "hr_manager" &&
      target !== "admin" &&
      target !== "hr_manager") ||
    (actor.kind === "hr_client" && target === "employee")
  );
}
function accountData(b, a) {
  const role = one("SELECT * FROM roles WHERE id=?", int(b.role_id));
  if (!role || !roleAllowed(a, role.kind)) fail(403, "دسترسی غیرمجاز");
  const dep = int(b.department_id);
  if (!one("SELECT id FROM departments WHERE id=?", dep))
    fail(400, "واحد نامعتبر");
  return [
    str(b.punch_id, 64),
    str(b.first_name),
    str(b.last_name),
    email(b.email),
    str(b.username, 80),
    dep,
    role.id,
  ];
}
import {readSqlAttendance,importSqlAttendance} from './integration/sql-attendance.mjs';

if (sqlMode && process.env.HR_SQL_SYNC === '1') {
  async function syncAttendance() {
    const payload = await readSqlAttendance();
    const result = importSqlAttendance(db,payload.rows);
    console.log('SQL attendance sync:',JSON.stringify(result));
  }

  await syncAttendance();

  async function periodicSync() {
    try {
      await syncAttendance();
    } catch (error) {
      console.error('SQL attendance sync failed:',error.message);
    } finally {
      setTimeout(periodicSync,120000).unref();
    }
  }

  setTimeout(periodicSync,120000).unref();
}

const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname,
      method = req.method;
    if (!path.startsWith("/api/")) fail(404, "Not found");
    if (!["GET", "HEAD"].includes(method) && req.headers.origin !== origin)
      fail(403, "Invalid origin");
    const b = method === "GET" ? {} : await body(req);
    if (path === "/api/login" && method === "POST") {
      const key = req.socket.remoteAddress || "unknown";
      let rate = loginAttempts.get(key);
      if (!rate || rate.until < Date.now()) {
        rate = { count: 0, until: Date.now() + 60000 };
        loginAttempts.set(key, rate);
      }
      if (++rate.count > 12) fail(429, "Try again later");
      const row = one(
        "SELECT * FROM users WHERE username=? AND active=1 AND NOT EXISTS(SELECT 1 FROM account_login_blocks WHERE user_id=users.id)",
        str(b.username, 80),
      );
      if (typeof b.password !== "string" || b.password.length > 128 || !row)
        fail(401, "نام کاربری یا رمز عبور اشتباه است");
      const identity=sqlIdentity(row.id);
      let loginVersion = null;

      if (sqlMode && !identity && row.punch_id !== 'SYSTEM-ADMIN')
        fail(401, "نام کاربری یا رمز عبور اشتباه است");
      if(identity){
        const credential=await authenticateSqlUser(sessionSql,row,identity,b.password);
        if(!credential) fail(401,"نام کاربری یا رمز عبور اشتباه است");
        if (versionedSql)
          loginVersion = requireAuthVersion(credential.AuthVersion);

        run('UPDATE users SET must_change_password=? WHERE id=?',Number(credential.MustChangePassword),row.id);
      }else if(!verify(b.password,row.password_hash)) fail(401,"نام کاربری یا رمز عبور اشتباه است");
      const token = randomBytes(32).toString("hex");
      run("DELETE FROM sessions WHERE expires_at<=?", Date.now());
      run(
        "INSERT INTO sessions(token_hash,user_id,expires_at,auth_version) VALUES (?,?,?,?)",
        hash(token),
        row.id,
        Date.now() + 8 * 3600000,
        loginVersion,
      );
      res.setHeader("Set-Cookie", cookie(token, 28800));
      return response(res, 200, user(row.id));
    }
    const token = tokenFrom(req),
      session =
        token &&
        one(
          "SELECT * FROM sessions WHERE token_hash=? AND expires_at>?",
          hash(token),
          Date.now(),
        );
    const a = session && user(session.user_id);
    if (!a?.active || a.login_blocked) fail(401, "لطفا وارد شوید");
    const identity=sqlIdentity(a.id);
    let versionedCredential = null;

    if (sqlMode && !identity && a.punch_id !== 'SYSTEM-ADMIN')
      fail(401, "لطفا وارد شوید");
    if(identity){
      // Fail closed on SQL disablement, role/section changes or unavailable SQL.
      const credential=await sessionSql.credential(a.username);
      if (!sqlIdentityMatches(a,identity,credential)) {
        run('DELETE FROM sessions WHERE user_id=?',a.id);
        fail(401,'لطفا وارد شوید');
      }

      if (versionedSql &&
          !sessionVersionMatches(
            session.auth_version,
            credential?.AuthVersion
          )) {
        run('DELETE FROM sessions WHERE token_hash=?',hash(token));
        fail(401,'لطفا وارد شوید');
      }
      if (versionedSql) {
        const currentSession = one(
          'SELECT * FROM sessions WHERE token_hash=? AND expires_at>?',
          hash(token),
          Date.now()
        );

        if (!currentSession ||
            currentSession.user_id !== a.id ||
            !sessionVersionMatches(
              currentSession.auth_version,
              credential.AuthVersion
            )) {
          fail(401, "لطفا وارد شوید");
        }

        versionedCredential = credential;
      }

      a.must_change_password=Number(credential.MustChangePassword);
    }
    if (path === "/api/me" && method === "GET") return response(res, 200, a);
    if (path === "/api/logout" && method === "POST") {
      run("DELETE FROM sessions WHERE token_hash=?", hash(token));
      res.setHeader("Set-Cookie", cookie("", 0));
      return response(res, 200, { ok: true });
    }
    if (path === "/api/password" && method === "POST") {
      if(identity){
        const next=password(b.password);
        if (versionedSql) {
          if (!versionedCredential ||
              !sessionVersionMatches(
                session.auth_version,
                versionedCredential.AuthVersion
              )) {
            fail(401, 'لطفا وارد شوید');
          }

          if (!await verifySqlPassword(
            b.current,
            versionedCredential
          )) {
            fail(400, 'رمز فعلی اشتباه است');
          }

          if (b.current === next)
            fail(400, 'رمز جدید باید با رمز فعلی متفاوت باشد');

          const nextCredential = await newSqlCredential(next);

          const changed = await sqlPersonnel.changeVersioned(
            versionedCredential,
            nextCredential
          );

          if (!changed) {
            run('DELETE FROM sessions WHERE token_hash=?',hash(token));
            fail(409, 'اطلاعات حساب تغییر کرده است؛ دوباره وارد شوید');
          }
        } else if (!await changeSqlUserPassword(
          sqlPersonnel,a,identity,b.current,next
        )) {
          fail(400,'رمز فعلی اشتباه است یا اطلاعات حساب تغییر کرده است');
        }
        tx(() => {
          if (versionedSql) {
            const activeSession = one(
              'SELECT token_hash FROM sessions WHERE token_hash=? AND expires_at>?',
              hash(token),
              Date.now()
            );

            if (!activeSession)
              fail(401, 'لطفا وارد شوید');

            advanceSessionVersion(
              db,
              hash(token),
              session.auth_version
            );
          }

          run(
            'UPDATE users SET must_change_password=0 WHERE id=?',
            a.id
          );

          run(
            'DELETE FROM sessions WHERE user_id=? AND token_hash<>?',
            a.id,
            hash(token)
          );

          audit(a,'password.change',a.id);
        });
        return response(res,200,user(a.id));
      }
      const row = one("SELECT password_hash FROM users WHERE id=?", a.id);
      if (
        typeof b.current !== "string" ||
        b.current.length > 128 ||
        !verify(b.current, row.password_hash)
      )
        fail(400, "رمز فعلی اشتباه است");
      if(b.current===b.password)fail(400,'رمز جدید باید با رمز فعلی متفاوت باشد');
      tx(() => {
        run(
          "UPDATE users SET password_hash=?,must_change_password=0 WHERE id=?",
          passwordHash(password(b.password)),
          a.id,
        );
        run(
          "DELETE FROM sessions WHERE user_id=? AND token_hash<>?",
          a.id,
          hash(token),
        );
        audit(a, "password.change", a.id);
      });
      return response(res, 200, user(a.id));
    }
    if (a.must_change_password) fail(403, "ابتدا رمز عبور را تغییر دهید");
    const sqlAccountPath = path.match(/^\/api\/admin\/users\/(\d+)\/(login-access|password-reset)$/);

    if (versionedSql && sqlAccountPath && method === "PATCH") {
      const bootstrap = a.kind === 'admin' &&
        a.punch_id === 'SYSTEM-ADMIN' && !identity;

      if (!bootstrap && !(a.kind === 'hr_manager' && versionedCredential))
        fail(403,'دسترسی غیرمجاز');

      const id = int(sqlAccountPath[1]);
      const target = user(id);
      const targetIdentity = sqlIdentity(id);

      if (!target?.active || !targetIdentity ||
          id === a.id || !roleAllowed(a,target.kind))
        fail(403,'دسترسی غیرمجاز');

      const credential = await sqlPersonnel.credentialVersioned(target.username);

      if (!credential || !sqlIdentityMatches(target,targetIdentity,{
        ...credential,IsAccountEnabled:true
      }))
        fail(409,'اطلاعات حساب تغییر کرده است');

      const access = sqlAccountPath[2] === 'login-access';

      if (access && typeof b.blocked !== 'boolean')
        fail(400,'وضعیت ورود نامعتبر');

      if (access && b.blocked && (
        credential.RoleCode !== 'Employee' ||
        one('SELECT id FROM departments WHERE head_user_id=?',id) ||
        one("SELECT id FROM requests WHERE head_user_id=? AND status='pending_head'",id) ||
        one("SELECT id FROM attendance_requests WHERE head_user_id=? AND status='pending_head'",id)
      ))
        fail(409,'ابتدا مدیر واحد و درخواست‌های در انتظار را تعیین تکلیف کنید');

      const input = {
        ActorBadge: bootstrap ? null : identity.badge,
        ActorVersion: bootstrap ? null : versionedCredential.AuthVersion,
        Bootstrap: bootstrap,
        TargetBadge: targetIdentity.badge,
        ExpectedVersion: credential.AuthVersion,
        Action: access ? 'access' : 'reset'
      };

      if (access) {
        input.Enabled = !b.blocked;
      } else {
        const next = await newSqlCredential(password(b.password));
        input.NewSalt = next.Salt;
        input.NewHash = next.PasswordHash;
      }

      if (!one(
        'SELECT token_hash FROM sessions WHERE token_hash=? AND user_id=? AND expires_at>?',
        hash(token),a.id,Date.now()
      ))
        fail(401,'لطفا وارد شوید');

      const changed = await sqlPersonnel.manageAccount(input);

      tx(() => {
        if (access) {
          if (b.blocked)
            run('INSERT OR IGNORE INTO account_login_blocks(user_id,actor_id) VALUES (?,?)',id,a.id);
          else
            run('DELETE FROM account_login_blocks WHERE user_id=?',id);
        } else {
          run('UPDATE users SET must_change_password=1 WHERE id=?',id);
        }

        if (changed || (access && b.blocked)) {
          run('DELETE FROM sessions WHERE user_id=?',id);
          run('DELETE FROM password_resets WHERE user_id=?',id);
        }

        audit(a,access
          ? (b.blocked ? 'user.login.block' : 'user.login.unblock')
          : 'user.password.reset',id);
      });

      return response(res,200,user(id));
    }

    if(sqlMode && !['GET','HEAD'].includes(method) && (/^\/api\/admin\/(users|departments|roles)(\/|$)/.test(path)||path==='/api/profile'))
      fail(409,'مدیریت اطلاعات حساب‌های متصل به SQL هنوز فعال نشده است');
    if (path === "/api/profile" && method === "PATCH") {
      run(
        "UPDATE users SET first_name=?,last_name=? WHERE id=?",
        str(b.first_name),
        str(b.last_name),
        a.id,
      );
      audit(a, "profile.update", a.id);
      return response(res, 200, user(a.id));
    }
    if (path === "/api/leave/balance" && method === "GET")
      return response(
        res,
        200,
        tx(() => leave.summary(a.id)),
      );
    if (path === "/api/leave/holidays" && method === "GET")
      return response(
        res,
        200,
        all("SELECT date,name FROM holidays ORDER BY date"),
      );
    if (
      path === "/api/admin/leave/holidays" &&
      method === "POST" &&
      manager(a)
    ) {
      const d = date(b.date);
      if (d < today()) fail(400, "تعطیلی گذشته قابل ثبت نیست");
      tx(() => {
        run(
          "INSERT INTO holidays(date,name,actor_id) VALUES (?,?,?)",
          d,
          str(b.name),
          a.id,
        );
        audit(a, "holiday.create", d);
      });
      return response(res, 201, { ok: true });
    }
    const balancePath = path.match(/^\/api\/admin\/leave\/users\/(\d+)$/);
    if (balancePath && hr(a)) {
      const id = int(balancePath[1]),
        u = user(id);
      if (!u) fail(404, "پرسنل یافت نشد");
      if (method === "GET")
        return response(
          res,
          200,
          tx(() => leave.summary(id)),
        );
      if (method === "POST" && manager(a)) {
        if (id === a.id && a.kind !== "admin")
          fail(403, "تغییر مانده شخصی مجاز نیست");
        const m = minutesValue(b.minutes),
          note = str(b.note, 500);
        const result = tx(() => {
          if (!leave.account(id)) {
            if (b.kind !== "opening")
              fail(409, "ابتدا مانده اولیه را ثبت کنید");
            run(
              "INSERT INTO leave_accounts(user_id,effective_date,opening_minutes,actor_id) VALUES (?,?,?,?)",
              id,
              today(),
              m,
              a.id,
            );
            audit(a, "leave.opening", id + ":" + note);
          } else {
            if (b.kind !== "adjustment") fail(409, "مانده اولیه قبلا ثبت شده");
            if (!m) fail(400, "مقدار تغییر صفر است");
            leave.accrue(id);
            leave.add(
              id,
              today(),
              "adjustment",
              m,
              "adjust:" + randomBytes(16).toString("hex"),
              null,
              a.id,
              note,
            );
            audit(a, "leave.adjust", id);
          }
          return leave.summary(id);
        });
        return response(res, 200, result);
      }
    }
    if(path==="/api/admin/attendance/report"&&method==="POST"){
      if(!hr(a))fail(403,"دسترسی غیرمجاز");
      return response(res,200,hrReport(db,b));
    }
    if(path==="/api/admin/attendance/settings"&&method==="GET"){
      if(!hr(a))fail(403,"دسترسی غیرمجاز");
      return response(res,200,{employment:all("SELECT user_id,start_date,end_date FROM employment_periods"),coverage:all("SELECT date,imported_at,verified,note,verified_at,snapshot_complete,stale_count FROM attendance_coverage ORDER BY date DESC LIMIT 366")});
    }
    if(path==="/api/admin/attendance/employment"&&method==="POST"){
      if(!manager(a))fail(403,"دسترسی غیرمجاز");
      const id=int(b.user_id),target=user(id);
      if(!target||target.id===a.id||!roleAllowed(a,target.kind))fail(403,"دسترسی غیرمجاز");
      tx(()=>{employment(db,id,b,a.id);audit(a,"attendance.employment",JSON.stringify({id,start:b.start,end:b.end||null}));});
      return response(res,200,{ok:true});
    }
    if(path==="/api/admin/attendance/coverage"&&method==="POST"){
      if(!manager(a))fail(403,"دسترسی غیرمجاز");
      tx(()=>{verifyCoverage(db,b,a.id);audit(a,"attendance.coverage",JSON.stringify(b));reconcileApprovedLeaves(db);});
      return response(res,200,{ok:true});
    }
    if (path === "/api/attendance/department-dashboard" && method === "GET") return response(res,200,departmentDashboard(db,a.id));
    if (path === "/api/attendance/month" && method === "GET") {
      const month = new URL(req.url,"http://localhost").searchParams.get("month");
      return response(res,200,attendanceMonth(db,a.id,month ?? undefined));
    }
    if (path === "/api/attendance/requests" && method === "GET")
      return response(res, 200, attendance.list(a));
    if (path === "/api/attendance/requests" && method === "POST")
      return response(res, 201, attendance.submit(a, b));
    if (path === "/api/attendance/review" && method === "GET")
      return response(res, 200, attendance.list(a, true));
    const attendancePath = path.match(/^\/api\/attendance\/requests\/(\d+)$/);
    if (attendancePath && method === "PATCH")
      return response(res,200,attendance.edit(a,int(attendancePath[1]),b));
    const attendanceWithdraw=path.match(/^\/api\/attendance\/requests\/(\d+)\/withdraw$/);
    if(attendanceWithdraw && method==="POST")
      return response(res,200,tx(()=>withdrawRequest(db,"attendance",a,int(attendanceWithdraw[1]),b.expected_revision)));
    if (attendancePath && method === "GET")
      return response(res, 200, attendance.detail(a, int(attendancePath[1])));
    if (attendancePath && method === "POST")
      return response(
        res,
        200,
        attendance.decide(a, int(attendancePath[1]), b),
      );
    if (path === "/api/requests" && method === "GET")
      return response(
        res,
        200,
        all(
          "SELECT q.*,(SELECT paid_minutes FROM leave_allocations WHERE request_id=q.id) AS paid_minutes,(SELECT sick_minutes FROM leave_allocations WHERE request_id=q.id) AS sick_minutes,(SELECT unpaid_minutes FROM leave_allocations WHERE request_id=q.id) AS unpaid_minutes,(SELECT extra_minutes FROM leave_allocations WHERE request_id=q.id) AS extra_minutes FROM requests q WHERE user_id=? ORDER BY created_at DESC,id DESC",
          a.id,
        ).map(q=>decorateRequest(db,"leave",q)),
      );
    if (path === "/api/requests" && method === "POST") {
      const {type,start,end,st,et,days,lt,c,replacement}=leaveFields(b);
      const id = tx(() => {
        assertNoLeaveConflict(db,a.id,{type,date:start,enddate:end,starttime:st,endtime:et});
        const route = submissionRoute(db,a);
        const id = run(
          "INSERT INTO requests(user_id,department_id,head_user_id,employee_name,type,date,enddate,starttime,endtime,days,leavetype,replacement) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
          a.id,
          route.departmentId,
          route.headId,
          a.name,
          type,
          start,
          end,
          st,
          et,
          days,
          lt,
          replacement,
        ).lastInsertRowid;
        run(
          "INSERT INTO request_leave_cost VALUES (?,?,?)",
          id,
          c.minutes,
          c.workdays,
        );
        autoApproveLeave(db,Number(id),a,route,leave,b);
        if(route.autoHR)reconcileApprovedLeaves(db);
        return id;
      });
      return response(
        res,
        201,
        decorateRequest(db,"leave",one("SELECT q.*,(SELECT paid_minutes FROM leave_allocations WHERE request_id=q.id) AS paid_minutes,(SELECT sick_minutes FROM leave_allocations WHERE request_id=q.id) AS sick_minutes,(SELECT unpaid_minutes FROM leave_allocations WHERE request_id=q.id) AS unpaid_minutes,(SELECT extra_minutes FROM leave_allocations WHERE request_id=q.id) AS extra_minutes FROM requests q WHERE id=?", Number(id))),
      );
    }
    const leaveEdit=path.match(/^\/api\/requests\/(\d+)$/);
    if(leaveEdit&&method==="PATCH"){
      const id=int(leaveEdit[1]);
      return response(res,200,tx(()=>{
        const q=ownerRequest(db,"leave",a,id,b.expected_revision,true);
        const {type,start,end,st,et,days,lt,c,replacement}=leaveFields(b);
        assertNoLeaveConflict(db,a.id,{type,date:start,enddate:end,starttime:st,endtime:et},id);
        run("UPDATE requests SET type=?,date=?,enddate=?,starttime=?,endtime=?,days=?,leavetype=?,replacement=? WHERE id=?",type,start,end,st,et,days,lt,replacement,id);
        run("INSERT INTO request_leave_cost VALUES(?,?,?) ON CONFLICT(request_id) DO UPDATE SET minutes=excluded.minutes,workdays=excluded.workdays",id,c.minutes,c.workdays);
        const updated=one("SELECT * FROM requests WHERE id=?",id);
        recordChange(db,"leave",q,"edited",a.id,"ویرایش درخواست پیش از تأیید",updated);
        return decorateRequest(db,"leave",updated);
      }));
    }
    const leaveWithdraw=path.match(/^\/api\/requests\/(\d+)\/withdraw$/);
    if(leaveWithdraw&&method==="POST")
      return response(res,200,tx(()=>withdrawRequest(db,"leave",a,int(leaveWithdraw[1]),b.expected_revision)));
    if (path === "/api/review" && method === "GET") {
      if (!hr(a) && a.kind !== "head") fail(403, "دسترسی غیرمجاز");
      const sql =
        "SELECT q.*,d.name AS department,c.minutes AS leave_minutes,(SELECT paid_minutes FROM leave_allocations WHERE request_id=q.id) AS paid_minutes,(SELECT sick_minutes FROM leave_allocations WHERE request_id=q.id) AS sick_minutes,(SELECT unpaid_minutes FROM leave_allocations WHERE request_id=q.id) AS unpaid_minutes,(SELECT extra_minutes FROM leave_allocations WHERE request_id=q.id) AS extra_minutes FROM requests q JOIN departments d ON d.id=q.department_id LEFT JOIN request_leave_cost c ON c.request_id=q.id";
      return response(
        res,
        200,
        (hr(a)
          ? all(sql + " ORDER BY q.created_at DESC,q.id DESC")
          : all(
              sql +
                " WHERE q.head_user_id=? ORDER BY q.created_at DESC,q.id DESC",
              a.id,
            )).map(q=>decorateRequest(db,"leave",q)),
      );
    }
    const detailPath = path.match(/^\/api\/review\/(\d+)\/details$/);
    if (detailPath && method === "GET") {
      const q = one(
        "SELECT q.*,d.name AS department,c.minutes AS leave_minutes,(SELECT paid_minutes FROM leave_allocations WHERE request_id=q.id) AS paid_minutes,(SELECT sick_minutes FROM leave_allocations WHERE request_id=q.id) AS sick_minutes,(SELECT unpaid_minutes FROM leave_allocations WHERE request_id=q.id) AS unpaid_minutes,(SELECT extra_minutes FROM leave_allocations WHERE request_id=q.id) AS extra_minutes FROM requests q JOIN departments d ON d.id=q.department_id LEFT JOIN request_leave_cost c ON c.request_id=q.id WHERE q.id=?",
        int(detailPath[1]),
      );
      if (!q || (q.user_id !== a.id && !hr(a) && !(a.kind === "head" && q.head_user_id === a.id)))
        fail(404, "درخواست یافت نشد");
      if (q.leave_minutes == null) {
        try {
          q.leave_minutes = cost(q, holidayDates()).minutes;
        } catch {}
      }
      const actions = all(
        "SELECT ra.stage,ra.decision,ra.note,ra.created_at,u.first_name||' '||u.last_name AS name,r.name AS position FROM request_actions ra JOIN users u ON u.id=ra.actor_id JOIN roles r ON r.id=u.role_id WHERE ra.request_id=? ORDER BY ra.id",
        q.id,
      );
      const balance = hr(a) || q.user_id === a.id ? tx(() => leave.summary(q.user_id)) : null;
      return response(res, 200, {
        ...decorateRequest(db,"leave",q),
        actions,
        balance_minutes: balance?.configured ? balance.balance_minutes : null,
        employee_position: user(q.user_id)?.position || "",
      });
    }
    const decision = path.match(/^\/api\/review\/(\d+)$/);
    if (decision && method === "POST") {
      const id = int(decision[1]);
      if (!["approve", "reject"].includes(b.decision))
        fail(400, "تصمیم نامعتبر");
      const out = tx(() => {
        const q = one("SELECT * FROM requests WHERE id=?", id);
        if (!q) fail(404, "درخواست یافت نشد");
        const stage =
          q.status === "pending_head"
            ? "head"
            : q.status === "pending_hr"
              ? "hr"
              : null;
        if (!stage) fail(409, "درخواست قبلا بررسی شده");
        checkRevision(db,"leave",id,b.expected_revision);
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
        if (next === "approved") {
          assertNoLeaveConflict(db,q.user_id,q,q.id,{approvedOnly:true});
          finalizeLeave(db,q,a,leave,b);
        }
        run("UPDATE requests SET status=? WHERE id=?", next, id);
        run(
          "INSERT INTO request_actions(request_id,actor_id,stage,decision,self_approval,note) VALUES (?,?,?,?,?,?)",
          id,
          a.id,
          stage,
          b.decision,
          Number(q.user_id === a.id),
          typeof b.note === "string" ? b.note.slice(0, 1000) : "",
        );
        if(combined)run("INSERT INTO request_actions(request_id,actor_id,stage,decision,self_approval,note) VALUES(?,?,'hr','approve',0,?)",id,a.id,"تأیید نهایی همزمان مدیر منابع انسانی");
        if(next==="approved")reconcileApprovedLeaves(db);
        return decorateRequest(db,"leave",one("SELECT * FROM requests WHERE id=?", id));
      });
      return response(res, 200, out);
    }
    if (path === "/api/admin/meta" && method === "GET" && hr(a))
      return response(res, 200, {
        sqlManaged: sqlMode, sqlAccountManagement: versionedSql, departments: all("SELECT * FROM departments ORDER BY name"),
        roles: all("SELECT * FROM roles ORDER BY name"),
      });
    if (path === "/api/admin/users" && method === "GET" && hr(a))
      return response(
        res,
        200,
        all(selectUser + " ORDER BY u.last_name,u.first_name"),
      );
    if (path === "/api/admin/users" && method === "POST" && hr(a)) {
      const [p, f, l, e, u, d, r] = accountData(b, a);
      const id = tx(() => {
        const x = run(
          "INSERT INTO users(punch_id,first_name,last_name,email,username,department_id,role_id,password_hash) VALUES (?,?,?,?,?,?,?,?)",
          p,
          f,
          l,
          e,
          u,
          d,
          r,
          passwordHash(password(b.password)),
        ).lastInsertRowid;
        leave.initialize(Number(x),a.id);
        audit(a, "user.create", x);
        return Number(x);
      });
      return response(res, 201, user(id));
    }
    const accessPath = path.match(/^\/api\/admin\/users\/(\d+)\/login-access$/);
    if (accessPath && method === "PATCH") {
      const id=int(accessPath[1]);
      tx(()=>setLoginBlocked(db,a,id,b.blocked,roleAllowed));
      return response(res,200,user(id));
    }
    const target = path.match(/^\/api\/admin\/users\/(\d+)$/);
    if (target && hr(a) && ["PATCH", "DELETE"].includes(method)) {
      const id = int(target[1]),
        u = user(id);
      if (!u || id === a.id || !roleAllowed(a, u.kind))
        fail(403, "دسترسی غیرمجاز");
      if (
        u.kind === "admin" &&
        one(
          "SELECT count(*) AS n FROM users u JOIN roles r ON r.id=u.role_id WHERE u.active=1 AND r.kind='admin' AND NOT EXISTS(SELECT 1 FROM account_login_blocks WHERE user_id=u.id)",
        ).n <= 1
      )
        fail(409, "آخرین مدیر سیستم");
      tx(() => {
        if (method === "DELETE") {
          if (
            one(
              "SELECT id FROM requests WHERE head_user_id=? AND status='pending_head'",
              id,
            ) ||
            one(
              "SELECT id FROM attendance_requests WHERE head_user_id=? AND status='pending_head'",
              id,
            )
          )
            fail(409, "درخواست‌های در انتظار مدیر را تعیین تکلیف کنید");
          run(
            "UPDATE departments SET head_user_id=NULL WHERE head_user_id=?",
            id,
          );
          run("UPDATE users SET active=0 WHERE id=?", id);
        } else {
          const [p, f, l, e, n, d, r] = accountData(b, a);
          if (p !== u.punch_id) fail(409, "شناسه تردد پس از ایجاد ثابت است");
          if (
            one(
              "SELECT id FROM departments WHERE head_user_id=? AND id<>?",
              id,
              d,
            )
          )
            fail(409, "ابتدا مدیر واحد را تغییر دهید");
          run(
            "UPDATE users SET first_name=?,last_name=?,email=?,username=?,department_id=?,role_id=? WHERE id=?",
            f,
            l,
            e,
            n,
            d,
            r,
            id,
          );
          if (b.password)
            run(
              "UPDATE users SET password_hash=?,must_change_password=1 WHERE id=?",
              passwordHash(password(b.password)),
              id,
            );
        }
        run("DELETE FROM sessions WHERE user_id=?", id);
        audit(a, method === "DELETE" ? "user.deactivate" : "user.update", id);
      });
      return response(res, 200, user(id));
    }
    if (path === "/api/admin/departments" && method === "POST" && manager(a)) {
      const id = run(
        "INSERT INTO departments(name) VALUES (?)",
        str(b.name),
      ).lastInsertRowid;
      audit(a, "department.create", id);
      return response(res, 201, { id: Number(id) });
    }
    const dept = path.match(/^\/api\/admin\/departments\/(\d+)$/);
    if (dept && method === "PATCH" && manager(a)) {
      const id = int(dept[1]);
      const h = user(int(b.head_user_id));
      if (
        !h?.active || h.login_blocked ||
        h.department_id !== id ||
        !["head", "admin", "hr_manager", "hr_client"].includes(h.kind)
      )
        fail(400, "مدیر باید عضو فعال همین واحد باشد");
      run("UPDATE departments SET head_user_id=? WHERE id=?", h.id, id);
      audit(a, "department.head", id);
      return response(res, 200, { ok: true });
    }
    if (path === "/api/admin/roles" && method === "POST" && manager(a)) {
      if (
        !["employee", "head", "hr_client", "hr_manager", "admin"].includes(
          b.kind,
        ) ||
        !roleAllowed(a, b.kind)
      )
        fail(403, "دسترسی غیرمجاز");
      const id = run(
        "INSERT INTO roles(name,kind) VALUES (?,?)",
        str(b.name),
        b.kind,
      ).lastInsertRowid;
      audit(a, "role.create", id);
      return response(res, 201, { id: Number(id) });
    }
    fail(404, "Not found");
  } catch (e) {
    if (
      !e.status &&
      !String(e.code).includes("CONSTRAINT") &&
      !String(e.message).includes("UNIQUE constraint")
    )
      console.error(e.message);
    response(
      res,
      e.status || (/constraint/i.test(e.message) ? 409 : 500),
      e.status
        ? { error: e.message }
        : {
            error: /constraint/i.test(e.message)
              ? "اطلاعات تکراری یا نامعتبر است"
              : "خطای سرور",
          },
    );
  }
});
server.listen(Number(process.env.HR_PORT || 3001), "127.0.0.1", () =>
  console.log("HR API listening on loopback:" + server.address().port),
);
