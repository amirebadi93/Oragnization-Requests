import SuccessToast from "../Components/SuccessToast";
import useMobileMenu from "../Components/useMobileMenu";
import ReviewerFilters from "../Components/ReviewerFilters";
import {filterReviewRequests,reviewType,reviewKey,reviewPath,reviewPrintable,reviewTypes} from "../reviewFilters";
import LeavePrint from "../Components/LeavePrint";
import AttendanceReviewDetails from "../Components/AttendanceReviewDetails";
import AttendancePrint from "../Components/AttendancePrint";
import AdminSidebar from "../Components/AdminSidebar";
import RequestDetails from "../Components/RequestDetails";
import HRReports from "../Components/HRReports";
import AttendanceSettings from "../Components/AttendanceSettings";
import AdminLeave from "../Components/AdminLeave";
import { formatJalali } from "../jalali";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api, statuses } from "../api";
import S from "../Styles/Admin.module.css";
import E from "../Styles/Employee.module.css";
const kinds = {
  admin: "مدیر سیستم",
  hr_manager: "مدیر منابع انسانی",
  hr_client: "کارشناس منابع انسانی",
  head: "مدیر واحد",
  employee: "پرسنل",
};
const defaultRoleNames = {
  admin: "System Administrator",
  hr_manager: "HR Manager",
  hr_client: "HR Client",
  head: "Department Head",
  employee: "Employee",
};
const roleLabel = (name, kind) => {
  const label = kinds[kind];
  if (!label) return name || "—";
  if (!name || name === defaultRoleNames[kind] || name === label) return label;
  return label + " — " + name;
};
const empty = {
  punch_id: "",
  first_name: "",
  last_name: "",
  email: "",
  username: "",
  password: "",
  department_id: "",
  role_id: "",
};
export default function Admin({ employee, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false),
    [details, setDetails] = useState(null);
  const hr = ["admin", "hr_manager", "hr_client"].includes(employee.kind),
    manager = ["admin", "hr_manager"].includes(employee.kind);
  const [tab, setTab] = useState("requests"),
    [users, setUsers] = useState([]),
    [meta, setMeta] = useState({ departments: [], roles: [] }),
    [requests, setRequests] = useState([]),
    [form, setForm] = useState(empty),
    [editing, setEditing] = useState(null),
    [filter, setFilter] = useState("all"),
    [requestType,setRequestType]=useState("all"),
    [order, setOrder] = useState("desc"),
    [department,setDepartment]=useState("all"),
    [person,setPerson]=useState("all"),
    [err, setErr] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false),
    [print, setPrint] = useState(null);
  useMobileMenu(menuOpen,setMenuOpen,"adminsidebar");
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const [r, attendance, u, m] = await Promise.all([
      api("/review"),
      api("/attendance/review"),
      hr ? api("/admin/users") : Promise.resolve([]),
      hr ? api("/admin/meta") : Promise.resolve({ departments: [], roles: [] }),
    ]);
    if (version !== loadVersion.current) return;
    setRequests([...r,...attendance]);
    setUsers(u);
    setMeta(m);
  }, [hr]);
  const invalidateLoad = useCallback(() => {
    loadVersion.current++;
  }, []);
  useEffect(() => {
    let alive = true;
    load().catch((e) => {
      if (alive) setErr(e.message);
    });
    return () => {
      alive = false;
      invalidateLoad();
    };
  }, [load, employee.id, invalidateLoad]);
  async function act(fn, successMessage = "تغییرات با موفقیت ذخیره شد") {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const result=await fn();
      await load();
      setMsg(typeof result==="string"?result:successMessage);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function view(fn) {
    setBusy(true);
    setErr("");
    setMsg("");
    try { await fn(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }
  function allowed(kind) {
    return (
      employee.kind === "admin" ||
      (employee.kind === "hr_manager" &&
        !["admin", "hr_manager"].includes(kind)) ||
      (employee.kind === "hr_client" && kind === "employee")
    );
  }
  function field(k, v) {
    setForm((x) => ({ ...x, [k]: v }));
  }
  const rows=filterReviewRequests(requests,{status:filter,department,person,order,type:requestType});
  function openRequest(r,printing=false){
    view(async()=>{
      const q=await api(reviewPath(r,true));
      if(printing){if(!reviewPrintable(q,hr))throw new Error("این درخواست قابل چاپ نیست");setPrint(q);}
      else setDetails(q);
    });
  }
  function decideRequest(decision,note,options={}){
    act(async()=>{
      const result=await api(reviewPath(details), "POST", {decision,note,...options,expected_revision:details.revision??0});
      setDetails(null);
      if(result.status==="revoked")return "درخواست به دلیل حضور کامل به‌صورت خودکار لغو شد";
    },decision==="approve"?"درخواست با موفقیت تأیید شد":"رد درخواست با موفقیت ثبت شد");
  }
  return (
    <div dir="rtl" className={S.workspace}>
      <AdminSidebar
        open={menuOpen}
        close={() => setMenuOpen(false)}
        tab={tab}
        setTab={setTab}
        hr={hr}
        manager={manager}
        onLogout={onLogout}
      />
      <main className={S.shell}>
        <header className={S.header}>
          <div>
            <button
              type="button"
              className={S.menuToggle}
              aria-expanded={menuOpen}
              aria-controls="adminsidebar"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="باز کردن منو"
            >
              ☰
            </button>
            <small>NADIA HOLDING / HR MANAGEMENT</small>
            <h1>پنل مدیریت پرسنلی</h1>
          </div>
          <div>
            <strong>{employee.name}</strong>
            <p>{kinds[employee.kind]}</p>
          </div>
        </header>
        {err && (
          <p role="alert" className={S.error}>
            {err}
          </p>
        )}
        {msg && <SuccessToast message={msg} onClose={setMsg} /> }
        {tab === "requests" && (
          <section className={S.card}>
            <h2>مدیریت درخواست‌ها</h2>
            <div className={S.actions}>
              <select
                className={E.attendanceSelect+" "+S.reviewSelect}
                aria-label="وضعیت درخواست"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">همه وضعیت‌ها</option>
                {Object.entries(statuses).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select className={E.attendanceSelect+" "+S.reviewSelect} aria-label="نوع درخواست" value={requestType} onChange={e=>setRequestType(e.target.value)}>
                <option value="all">همه انواع درخواست</option>
                {Object.entries(reviewTypes).map(([k,label])=><option key={k} value={k}>{label}</option>)}
              </select>
              <ReviewerFilters rows={requests} department={department} person={person} order={order} onDepartmentChange={setDepartment} onPersonChange={setPerson} onOrderChange={setOrder}/>
              <Link to="/Home/leave-request">ثبت درخواست شخصی</Link>
            </div>
            <div className={S.table} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات">
              <table data-record-table="" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    {[
                      "نام",
                      "واحد",
                      "نوع درخواست",
                      "مدت / ساعت",
                      "تاریخ درخواست",
                      "وضعیت",
                      "عملیات",
                    ].map((x) => (
                      <th role="columnheader" key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {!rows.length&&<tr role="row"><td colSpan={7}>درخواستی مطابق فیلترها یافت نشد.</td></tr>}
                  {rows.map((r) => (
                    <tr role="row" key={reviewKey(r)}>
                      <td role="cell" data-label="نام"><div className="record-value">{r.employee_name}</div></td>
                      <td role="cell" data-label="واحد"><div className="record-value">{r.department}</div></td>
                      <td role="cell" data-label="نوع درخواست"><div className="record-value">
                        {reviewTypes[reviewType(r)]}
                        <small className={S.secondary}>{r.kind==="forgotten"?({entry:"ورود",exit:"خروج",both:"ورود و خروج"}[r.punch_type]||"—"):!r.kind?r.leavetype:null}</small>
                      </div></td>
                      <td role="cell" data-label="مدت / ساعت"><div className="record-value">
                        {!r.kind&&r.type==="daily"&&<div>{r.days} روز کاری</div>}
                        {r.starttime||r.endtime?<bdi>{r.starttime||"—"} / {r.endtime||"—"}</bdi>:null}
                        {!r.kind&&r.leave_minutes!=null&&<div>{r.leave_minutes/60} ساعت</div>}
                        {r.kind==="mission"&&r.approved_endtime&&r.approved_endtime!==r.endtime&&<small className={S.secondary}>پایان تأییدشده: {r.approved_endtime}</small>}
                      </div></td>
                      <td role="cell" data-label="تاریخ درخواست"><div className="record-value">{formatJalali(r.date)}{r.enddate&&r.enddate!==r.date?" تا "+formatJalali(r.enddate):""}</div></td>
                      <td role="cell" data-label="وضعیت"><div className="record-value">{statuses[r.status]||r.status}</div></td>
                      <td role="cell" data-label="عملیات" data-action-cell="">
                        <button type="button" disabled={busy} onClick={()=>openRequest(r)}>مشاهده جزئیات</button>
                        {reviewPrintable(r,hr)&&<button type="button" disabled={busy} onClick={()=>openRequest(r,true)}>چاپ</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {tab === "reports" && hr && <HRReports users={users} departments={meta.departments}/>}
        {tab === "attendance-settings" && manager && <AttendanceSettings users={users.filter(u=>u.id!==employee.id&&allowed(u.kind))}/>}
        {tab === "leave" && hr && (
          <AdminLeave users={users} manager={manager} />
        )}
        {tab === "users" && hr && (
          <section className={S.card}>
            <h2>{meta.sqlManaged ? "مدیریت حساب پرسنل" : editing ? "ویرایش پرسنل" : "افزودن پرسنل"}</h2>
            {meta.sqlAccountManagement && manager && editing && (
              <form className={S.form} onSubmit={e=>{
                e.preventDefault();
                act(async()=>{
                  await api("/admin/users/"+editing+"/password-reset","PATCH",{password:form.password});
                  setEditing(null);
                  setForm(empty);
                },"رمز عبور با موفقیت بازنشانی شد");
              }}>
                <label>
                  رمز عبور موقت
                  <input type="password" autoComplete="new-password" required minLength={8} maxLength={128}
                    value={form.password} onChange={e=>field("password",e.target.value)}/>
                </label>
                <button disabled={busy}>بازنشانی رمز عبور</button>
                <button type="button" onClick={()=>{setEditing(null);setForm(empty);}}>لغو</button>
              </form>
            )}
            <form
              hidden={Boolean(meta.sqlManaged)} className={S.form}
              onSubmit={(e) => {
                e.preventDefault();
                act(async () => {
                  await api(
                    "/admin/users" + (editing ? "/" + editing : ""),
                    editing ? "PATCH" : "POST",
                    form,
                  );
                  setEditing(null);
                  setForm(empty);
                });
              }}
            >
              {Object.entries({
                punch_id: "شناسه تردد",
                first_name: "نام",
                last_name: "نام خانوادگی",
                email: "ایمیل بازیابی",
                username: "نام کاربری",
                password: "رمز عبور موقت",
              }).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    required={k !== "password" || !editing}
                    disabled={k === "punch_id" && !!editing}
                    type={
                      k === "password"
                        ? "password"
                        : k === "email"
                          ? "email"
                          : "text"
                    }
                    minLength={k === "password" ? 8 : undefined}
                    value={form[k]}
                    onChange={(e) => field(k, e.target.value)}
                  />
                </label>
              ))}
              <label>
                واحد
                <select
                  required
                  value={form.department_id}
                  onChange={(e) => field("department_id", e.target.value)}
                >
                  <option value="">انتخاب</option>
                  {meta.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                نقش
                <select
                  required
                  value={form.role_id}
                  onChange={(e) => field("role_id", e.target.value)}
                >
                  <option value="">انتخاب</option>
                  {meta.roles
                    .filter((r) => allowed(r.kind))
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {roleLabel(r.name, r.kind)}
                      </option>
                    ))}
                </select>
              </label>
              <button disabled={busy}>ذخیره</button>
              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setForm(empty);
                  }}
                >
                  لغو
                </button>
              )}
            </form>
            <div className={S.table} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات">
              <table data-record-table="" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    {[
                      "شناسه تردد",
                      "نام",
                      "نام کاربری",
                      "واحد",
                      "نقش",
                      "وضعیت",
                      "عملیات",
                    ].map((x) => (
                      <th role="columnheader" key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {users.map((u) => (
                    <tr role="row" key={u.id}>
                      <td role="cell" data-label="شناسه تردد"><div className="record-value">{u.punch_id}</div></td>
                      <td role="cell" data-label="نام"><div className="record-value">{u.name}</div></td>
                      <td role="cell" data-label="نام کاربری"><div className="record-value">{u.username}</div></td>
                      <td role="cell" data-label="واحد"><div className="record-value">{u.department}</div></td>
                      <td role="cell" data-label="نقش"><div className="record-value">{roleLabel(u.role, u.kind)}</div></td>
                      <td role="cell" data-label="وضعیت"><div className="record-value"><span className={u.active && !u.login_blocked ? S.accessActive : S.accessInactive}>{!u.active ? "غیرفعال" : u.login_blocked ? "ورود مسدود" : "فعال"}</span></div></td>
                      <td role="cell" data-label="عملیات" data-action-cell="">
                        {Boolean(u.active) &&
                          u.id !== employee.id &&
                          allowed(u.kind) && (
                            <>
                              <button
                                hidden={Boolean(meta.sqlManaged)} onClick={() => {
                                  setEditing(u.id);
                                  setForm({
                                    ...empty,
                                    ...Object.fromEntries(
                                      Object.keys(empty)
                                        .filter((k) => k !== "password")
                                        .map((k) => [k, u[k] ?? ""]),
                                    ),
                                  });
                                }}
                              >
                                ویرایش
                              </button>
                              <button
                                hidden={Boolean(meta.sqlManaged)} disabled={busy}
                                onClick={() => {
                                  if (
                                    confirm(
                                      "حساب غیرفعال شود؟ سوابق حفظ می‌شوند.",
                                    )
                                  )
                                    act(() =>
                                      api("/admin/users/" + u.id, "DELETE"),
                                    );
                                }}
                              >
                                حذف
                              </button>
                              {meta.sqlAccountManagement && manager && (
  <button type="button" disabled={busy} onClick={()=>{
    setEditing(u.id);
    setForm(empty);
  }}>بازنشانی رمز عبور</button>
)}
<button hidden={meta.sqlManaged && (!meta.sqlAccountManagement || !manager || (!u.login_blocked && u.kind!=="employee"))} type="button" className={u.login_blocked ? S.enableLogin : S.disableLogin} disabled={busy} onClick={()=>{
                                const blocked=!u.login_blocked;
                                if(!confirm(blocked?"ورود این کاربر مسدود شود؟ نشست‌های فعال پایان می‌یابند و سوابق حفظ می‌شوند.":"ورود این کاربر دوباره فعال شود؟"))return;
                                act(()=>api("/admin/users/"+u.id+"/login-access","PATCH",{blocked}),blocked?"ورود کاربر غیرفعال شد":"ورود کاربر فعال شد");
                              }}>{u.login_blocked?"فعال‌سازی ورود":"غیرفعال‌سازی ورود"}</button>
                            </>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {tab === "departments" && manager && (
          <section className={S.card}>
            <h2>واحدهای سازمانی</h2>
            <form
              hidden={Boolean(meta.sqlManaged)} className={S.addForm}
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                act(async () => {
                  await api("/admin/departments", "POST", {
                    name: f.elements.name.value,
                  });
                  f.reset();
                });
              }}
            >
              <label>
                نام واحد سازمانی
                <input name="name" required placeholder="نام واحد" />
              </label>
              <button disabled={busy}>افزودن واحد</button>
            </form>
            <div className={S.listHeader}>
              <span>واحد سازمانی</span>
              <span>مدیر واحد</span>
              <span>عملیات</span>
            </div>
            {meta.departments.map((d) => (
              <form
                key={d.id}
                className={S.departmentRow}
                onSubmit={(e) => {
                  e.preventDefault();
                  const id = e.currentTarget.elements.head.value;
                  act(() =>
                    api("/admin/departments/" + d.id, "PATCH", {
                      head_user_id: id,
                    }),
                  );
                }}
              >
                <div>
                  <strong>{d.name}</strong>
                  <small className={S.secondary}>
                    {
                      users.filter((u) => u.active && u.department_id === d.id)
                        .length
                    }{" "}
                    عضو فعال
                  </small>
                </div>
                <select
                  name="head"
                  required
                  defaultValue={d.head_user_id || ""}
                >
                  <option value="">انتخاب مدیر واحد</option>
                  {users
                    .filter(
                      (u) =>
                        u.active && !u.login_blocked &&
                        u.department_id === d.id &&
                        u.kind !== "employee",
                    )
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
                <button disabled={busy || meta.sqlManaged}>تعیین مدیر</button>
              </form>
            ))}
          </section>
        )}
        {tab === "roles" && manager && (
          <section className={S.card}>
            <h2>نقش‌ها</h2>
            <form
              hidden={Boolean(meta.sqlManaged)} className={S.addForm}
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                act(async () => {
                  await api("/admin/roles", "POST", {
                    name: f.elements.name.value,
                    kind: f.elements.kind.value,
                  });
                  f.reset();
                });
              }}
            >
              <label>
                نام نقش
                <input name="name" required placeholder="نام نقش" />
              </label>
              <label>
                سطح دسترسی
                <select name="kind">
                  {Object.entries(kinds)
                    .filter(([k]) => allowed(k))
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
              <button disabled={busy}>افزودن نقش</button>
            </form>
            <div className={S.roleGrid}>
              {meta.roles.map((r) => (
                <article key={r.id} className={S.roleCard}>
                  <span className={S.tileIcon}>◇</span>
                  <h3>{r.name}</h3>
                  <span className={S.tag}>{kinds[r.kind]}</span>
                  <p>
                    {users.filter((u) => u.active && u.role_id === r.id).length}{" "}
                    کاربر فعال
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}
        {details&&(details.kind?
          <AttendanceReviewDetails key={reviewKey(details)} request={details} employee={employee} hr={hr} busy={busy} error={err} onClose={()=>{setDetails(null);setErr("");}} onDecision={decideRequest}/>:
          <RequestDetails key={reviewKey(details)} request={details} employee={employee} hr={hr} busy={busy} error={err} onClose={()=>{setDetails(null);setErr("");}} onDecision={decideRequest}/>
        )}
        {print&&(print.kind?<AttendancePrint request={print} onClose={()=>setPrint(null)}/>:<LeavePrint request={print} onClose={()=>setPrint(null)}/>)}
      </main>
    </div>
  );
}
