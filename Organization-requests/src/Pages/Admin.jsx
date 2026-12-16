import SuccessToast from "../Components/SuccessToast";
import ReviewerFilters from "../Components/ReviewerFilters";
import {filterReviewRequests} from "../reviewFilters";
import LeavePrint from "../Components/LeavePrint";
import AttendanceRequests from "../Components/AttendanceRequests";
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
    [order, setOrder] = useState("desc"),
    [department,setDepartment]=useState("all"),
    [person,setPerson]=useState("all"),
    [err, setErr] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false),
    [print, setPrint] = useState(null);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const [r, u, m] = await Promise.all([
      api("/review"),
      hr ? api("/admin/users") : Promise.resolve([]),
      hr ? api("/admin/meta") : Promise.resolve({ departments: [], roles: [] }),
    ]);
    if (version !== loadVersion.current) return;
    setRequests(r);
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
  const rows=filterReviewRequests(requests,{status:filter,department,person,order});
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
              <ReviewerFilters rows={requests} department={department} person={person} order={order} onDepartmentChange={setDepartment} onPersonChange={setPerson} onOrderChange={setOrder}/>
              <Link to="/Home/leave-request">ثبت درخواست شخصی</Link>
              <button type="button" onClick={()=>setTab("attendance")}>درخواست‌های فراموشی تردد و مأموریت</button>
            </div>
            <div className={S.table}>
              <table>
                <thead>
                  <tr>
                    {[
                      "نام",
                      "واحد",
                      "نوع درخواست",
                      "مدت",
                      "تاریخ مرخصی",
                      "وضعیت",
                      "عملیات",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {!rows.length&&<tr><td colSpan={7}>درخواستی مطابق فیلترها یافت نشد.</td></tr>}
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.employee_name}</td>
                      <td>{r.department}</td>
                      <td>
                        {r.type === "hourly" ? "ساعتی" : "روزانه"}
                        <small className={S.secondary}>{r.leavetype}</small>
                      </td>
                      <td>
                        {r.type === "daily" && <div>{r.days} روز کاری</div>}
                        {r.leave_minutes != null
                          ? r.leave_minutes / 60 + " ساعت"
                          : r.type === "hourly"
                            ? r.starttime + " تا " + r.endtime
                            : "—"}
                      </td>
                      <td>
                        {formatJalali(r.date)}
                        {r.enddate !== r.date
                          ? " تا " + formatJalali(r.enddate)
                          : ""}
                      </td>
                      <td>
                        {statuses[r.status]}
                        {r.leave_minutes != null && (
                          <div>{r.leave_minutes / 60} ساعت</div>
                        )}
                      </td>
                      <td>
                        <button
                          disabled={busy}
                          onClick={() =>
                            view(async () =>
                              setDetails(
                                await api("/review/" + r.id + "/details"),
                              ),
                            )
                          }
                        >
                          مشاهده جزئیات
                        </button>
                        {r.status === "approved" && hr && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              view(async () =>
                                setPrint(
                                  await api("/review/" + r.id + "/details"),
                                ),
                              )
                            }
                          >
                            چاپ
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {tab === "attendance" && <AttendanceRequests key={employee.id} employee={employee} review />}
        {tab === "reports" && hr && <HRReports users={users} departments={meta.departments}/>}
        {tab === "attendance-settings" && manager && <AttendanceSettings users={users.filter(u=>u.id!==employee.id&&allowed(u.kind))}/>}
        {tab === "leave" && hr && (
          <AdminLeave users={users} manager={manager} />
        )}
        {tab === "users" && hr && (
          <section className={S.card}>
            <h2>{editing ? "ویرایش پرسنل" : "افزودن پرسنل"}</h2>
            <form
              className={S.form}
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
                    minLength={k === "password" ? 12 : undefined}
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
            <div className={S.table}>
              <table>
                <thead>
                  <tr>
                    {[
                      "شناسه تردد",
                      "نام",
                      "نام کاربری",
                      "واحد",
                      "نقش",
                      "وضعیت",
                      "عملیات",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.punch_id}</td>
                      <td>{u.name}</td>
                      <td>{u.username}</td>
                      <td>{u.department}</td>
                      <td>{roleLabel(u.role, u.kind)}</td>
                      <td><span className={u.active && !u.login_blocked ? S.accessActive : S.accessInactive}>{!u.active ? "غیرفعال" : u.login_blocked ? "ورود مسدود" : "فعال"}</span></td>
                      <td>
                        {Boolean(u.active) &&
                          u.id !== employee.id &&
                          allowed(u.kind) && (
                            <>
                              <button
                                onClick={() => {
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
                                disabled={busy}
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
                              <button type="button" className={u.login_blocked ? S.enableLogin : S.disableLogin} disabled={busy} onClick={()=>{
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
              className={S.addForm}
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
                <button disabled={busy}>تعیین مدیر</button>
              </form>
            ))}
          </section>
        )}
        {tab === "roles" && manager && (
          <section className={S.card}>
            <h2>نقش‌ها</h2>
            <form
              className={S.addForm}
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
        {details && (
          <RequestDetails
            key={details.id}
            request={details}
            employee={employee}
            hr={hr}
            busy={busy}
            onClose={() => setDetails(null)}
            onDecision={(decision, note, options={}) =>
              act(async () => {
                const result=await api("/review/" + details.id, "POST", { decision, note, ...options, expected_revision:details.revision??0 });
                setDetails(null);
                if(result.status==="revoked")return "درخواست به دلیل حضور کامل به‌صورت خودکار لغو شد";
              }, decision === "approve" ? "درخواست با موفقیت تأیید شد" : "رد درخواست با موفقیت ثبت شد")
            }
          />
        )}
        {print && <LeavePrint request={print} onClose={() => setPrint(null)} />}
      </main>
    </div>
  );
}
