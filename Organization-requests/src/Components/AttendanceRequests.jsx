import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, statuses } from "../api";
import ReviewerFilters from "./ReviewerFilters";
import {filterReviewRequests} from "../reviewFilters";
import { formatJalali, jalaliToISO } from "../jalali";
import JalaliDateInput from "./JalaliDateInput";
import TimePicker from "./TimePicker";
import AttendancePrint from "./AttendancePrint";
import {useRequestValidation,validTime} from "../requestValidation";
import S from "../Styles/Employee.module.css";
import SuccessToast from "./SuccessToast";
import A from "../Styles/Admin.module.css";
const titles = { forgotten: "فراموشی ثبت ساعت کاری", mission: "مأموریت" };
const punchTitles = { entry: "ورود", exit: "خروج", both: "ورود و خروج" };
export default function AttendanceRequests({ employee, review = false, onSaved }) {
  const [rows, setRows] = useState([]),
    [punch, setPunch] = useState("both"),
    [date, setDate] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [detail, setDetail] = useState(null),
    [note, setNote] = useState(""),
    [extension, setExtension] = useState(""),
    [filter, setFilter] = useState("all"),
    [department,setDepartment]=useState("all"),
    [person,setPerson]=useState("all"),
    [order,setOrder]=useState("desc");
  const formRef=useRef(null);
  const validation=useRequestValidation(formRef);
  const [print,setPrint]=useState(null);
  const detailsRef = useRef(null);
  const feedbackRef = useRef(null);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = params.get("type") === "mission" ? "mission" : "forgotten";
  const endpoint = review ? "/attendance/review" : "/attendance/requests";
  useEffect(() => {
    let alive = true;
    api(endpoint)
      .then((r) => {
        if (alive) setRows(r);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [endpoint, employee.id]);
  useEffect(() => {
    if (detail?.id && detailsRef.current) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      detailsRef.current.scrollIntoView({
        behavior: reduced ? "instant" : "smooth",
        block: "start",
      });
    }
  }, [detail?.id]);
  useEffect(()=>{if(error)feedbackRef.current?.scrollIntoView({block:"nearest",behavior:"smooth"});},[error]);
  async function act(fn) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      fields = Object.fromEntries(new FormData(form));
    setError("");
    setMessage("");
    const needsStart = kind === "mission" || punch !== "exit";
    const needsEnd = kind === "mission" || punch !== "entry";
    if (!date) return validation.reject("date","لطفاً تاریخ را انتخاب کنید.");
    if (needsStart && !validTime(fields.starttime)) return validation.reject("starttime","ساعت شروع یا ورود را انتخاب و تأیید کنید.");
    if (needsEnd && !validTime(fields.endtime)) return validation.reject("endtime","ساعت پایان یا خروج را انتخاب و تأیید کنید.");
    if (needsStart && needsEnd && fields.starttime >= fields.endtime) return validation.reject("endtime","ساعت پایان باید بعد از ساعت شروع باشد.");
    if (kind === "mission" && !fields.location?.trim()) return validation.reject("location","مکان مأموریت را وارد کنید.");
    if (!fields.reason?.trim()) return validation.reject("reason","شرح علت و توضیحات را وارد کنید.");
    validation.clear();
    act(async () => {
      const saved = await api("/attendance/requests", "POST", {
        ...fields,
        date: jalaliToISO(date),
        kind,
        ...(kind === "forgotten" ? {punch_type:punch} : {}),
      });
      setRows((old) => [saved, ...old]);
      form.reset();
      setDate("");
      setMessage("درخواست ثبت شد");
      if(onSaved){onSaved(saved);navigate("/Home/my-requests");}
    });
  }
  function open(id) {
    act(async () => {
      const q = await api("/attendance/requests/" + id);
      setDetail(q);
      setNote("");
      setExtension(q.endtime || "");
    });
  }
  function decide(decision) {
    act(async () => {
      const q = await api("/attendance/requests/" + detail.id, "POST", {
        decision,
        note,
        expected_revision:detail.revision??0,
        ...(decision === "approve" &&
        detail.kind === "mission" &&
        detail.status === "pending_hr"
          ? { approved_endtime: extension }
          : {}),
      });
      setRows((old) => old.map((r) => (r.id === q.id ? q : r)));
      setDetail(q);
      setNote("");
      setMessage("تصمیم ثبت شد");
    });
  }
  const hr = ["admin", "hr_manager", "hr_client"].includes(employee.kind);
  const canDecide =
    review &&
    detail &&
    ((detail.status === "pending_head" &&
      detail.head_user_id === employee.id &&
      detail.user_id !== employee.id) ||
      (detail.status === "pending_hr" && hr));
  const btn = S.primarybutton;
  const visibleRows=filterReviewRequests(rows,{status:filter,department:review?department:"all",person:review?person:"all",order});
  return (
    <section dir="rtl" className={review ? A.card : S.page}>
      <h1>
        {review ? "مدیریت درخواست فراموشی تردد و مأموریت" : "ثبت درخواست"}
      </h1>
      {error && <p ref={feedbackRef} role="alert" style={{color:"#ffb7bf"}}>{error}</p>}
      {message && <SuccessToast message={message} onClose={setMessage} />}
      {!review && (
        <div className={S.card}>
          <div className={S.actions}>
            <Link
              className={S.secondarybutton}
              to="/Home/leave-request?type=hourly"
            >
              مرخصی ساعتی
            </Link>
            <Link
              className={S.secondarybutton}
              to="/Home/leave-request?type=daily"
            >
              مرخصی روزانه
            </Link>
            {Object.entries({
              forgotten: "درخواست فراموشی تردد",
              mission: "درخواست مأموریت",
            }).map(([k, v]) => (
              <button
                type="button"
                className={btn}
                aria-pressed={kind === k}
                key={k}
                disabled={busy}
                onClick={() => {
                  validation.clear();
                  setParams({ type: k });
                  setError("");
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <h2>فرم {titles[kind]}</h2>
          <p>
            پس از ثبت، درخواست برای مدیر مستقیم و سپس منابع انسانی ارسال می‌شود.
          </p>
          <form
            key={kind}
            ref={formRef}
            className={S.requestform + " " + S.attendanceForm}
            noValidate
            onSubmit={submit}
          >
            <label>
              نام و نام خانوادگی
              <input readOnly value={employee.name} />
            </label>
            <label>
              سمت
              <input readOnly value={employee.position || ""} />
            </label>
            <JalaliDateInput
              name="date"
              label="تاریخ (شمسی)"
              value={date}
              error={validation.errorFor("date")}
              onChange={v=>{setDate(v);validation.clear("date");}}
            />
            {kind === "forgotten" && (
              <label>
                نوع فراموشی
                <select
                  className={S.attendanceSelect}
                  value={punch}
                  onChange={(e) => {setPunch(e.target.value);validation.clear();}}
                >
                  {Object.entries(punchTitles).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(kind === "mission" || punch !== "exit") && (
              <label {...validation.fieldProps("starttime")}>
                {kind === "mission" ? "شروع مأموریت" : "ساعت واقعی ورود"}
                <TimePicker name="starttime" required label="انتخاب ساعت شروع یا ورود" error={validation.errorFor("starttime")} onFieldChange={()=>{validation.clear("starttime");validation.clear("endtime");}}/>
              </label>
            )}
            {(kind === "mission" || punch !== "entry") && (
              <label {...validation.fieldProps("endtime")}>
                {kind === "mission" ? "پایان مأموریت" : "ساعت واقعی خروج"}
                <TimePicker name="endtime" required label="انتخاب ساعت پایان یا خروج" error={validation.errorFor("endtime")} onFieldChange={()=>validation.clear("endtime")}/>
              </label>
            )}
            {kind === "mission" && (
              <label {...validation.fieldProps("location")}>
                مکان مأموریت
                <input name="location" maxLength={500} required aria-invalid={!!validation.errorFor("location")} aria-describedby={validation.errorFor("location")?"attendance-location-error":undefined} onChange={()=>validation.clear("location")} />
                {validation.errorFor("location")&&<span id="attendance-location-error" className={S.fieldError} role="alert">{validation.errorFor("location")}</span>}
              </label>
            )}
            <label {...validation.fieldProps("reason")}>
              شرح علت و توضیحات
              <textarea name="reason" maxLength={1000} required aria-invalid={!!validation.errorFor("reason")} aria-describedby={validation.errorFor("reason")?"attendance-reason-error":undefined} onChange={()=>validation.clear("reason")} />
              {validation.errorFor("reason")&&<span id="attendance-reason-error" className={S.fieldError} role="alert">{validation.errorFor("reason")}</span>}
            </label>
            <button type="submit" className={btn} disabled={busy}>
              ثبت درخواست
            </button>
          </form>
        </div>
      )}
      <div className={review ? A.card : S.card}>
        <h2>{review ? "فهرست درخواست‌ها" : "درخواست‌های من"}</h2>
        <div className={review?A.actions:S.actions}>
          <select
            aria-label="وضعیت درخواست"
            className={review?undefined:S.attendanceSelect}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">همه وضعیت‌ها</option>
            {Object.entries(statuses).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          {review&&<ReviewerFilters rows={rows} department={department} person={person} order={order} onDepartmentChange={setDepartment} onPersonChange={setPerson} onOrderChange={setOrder}/>}
        </div>
        <div className={S.tablewrap} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات">
          <table className={S.table}>
            <thead>
              <tr>
                {["نام", ...(review?["واحد"]:[]), "نوع", "تاریخ", "ساعت", "وضعیت", "عملیات"].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!visibleRows.length&&<tr><td colSpan={review?7:6}>درخواستی مطابق فیلترها یافت نشد.</td></tr>}
              {visibleRows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.employee_name}</td>
                    {review&&<td>{r.department||"—"}</td>}
                    <td>{titles[r.kind]}</td>
                    <td>{formatJalali(r.date)}</td>
                    <td>
                      {r.starttime || "—"} / {r.endtime || "—"}
                    </td>
                    <td>{statuses[r.status]}</td>
                    <td>
                      <button
                        className={btn}
                        disabled={busy}
                        onClick={() => open(r.id)}
                      >
                        جزئیات
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
      {detail && review && (
        <div
          ref={detailsRef}
          className={S.reviewPanel}
          role="region"
          aria-label="جزئیات درخواست"
        >
          <header className={S.reviewHeader}>
            <div>
              <small>بررسی درخواست پرسنلی</small>
              <h2>{titles[detail.kind]}</h2>
            </div>
            <span className={S.reviewStatus}>{statuses[detail.status]}</span>
            <button
              type="button"
              className={S.reviewClose}
              disabled={busy}
              onClick={() => setDetail(null)}
              aria-label="بستن جزئیات"
            >
              ×
            </button>
          </header>
          {detail.change_note&&<p>{detail.change_note}</p>}
          <div className={S.reviewGrid}>
            {[
              ["نام و نام خانوادگی", detail.employee_name],
              ["سمت", detail.employee_position],
              ["واحد", detail.department||"—"],
              ["تاریخ", formatJalali(detail.date)],
              [
                "نوع درخواست",
                detail.punch_type
                  ? punchTitles[detail.punch_type]
                  : titles[detail.kind],
              ],
              ["ساعت شروع / ورود", detail.starttime || "—"],
              ["ساعت پایان / خروج", detail.endtime || "—"],
              ...(detail.location ? [["مکان مأموریت", detail.location]] : []),
              ...(detail.status === "approved"
                ? [
                    [
                      "ساعت تأییدشده",
                      (detail.approved_starttime || "—") +
                        " / " +
                        (detail.approved_endtime || "—"),
                    ],
                  ]
                : []),
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div className={S.reviewSection}>
            <h3>شرح علت و توضیحات</h3>
            <p>{detail.reason}</p>
          </div>
          <div className={S.reviewColumns}>
            <div className={S.reviewSection}>
              <h3>ترددهای ثبت شده</h3>
              {detail.punches.length ? (
                detail.punches.map((p, i) => (
                  <div className={S.reviewLine} key={i}>
                    <strong dir="ltr">{p.occurred_at.slice(11, 16)}</strong>
                    <span>{p.source}</span>
                  </div>
                ))
              ) : (
                <p>بدون تردد</p>
              )}
            </div>
            <div className={S.reviewSection}>
              <h3>سوابق بررسی</h3>
              {detail.actions.length ? (
                detail.actions.map((a) => (
                  <div className={S.reviewHistory} key={a.id}>
                    <strong>
                      {a.name} — {a.decision === "approve" ? "تأیید" : "رد"}
                    </strong>
                    <small>
                      {a.stage === "head" ? "مدیر مستقیم" : "منابع انسانی"}
                    </small>
                    {a.note && <p>{a.note}</p>}
                  </div>
                ))
              ) : (
                <p>هنوز بررسی نشده است</p>
              )}
            </div>
          </div>
          {canDecide && (
            <div className={S.reviewSection}>
              <h3>تصمیم شما</h3>
              {detail.kind === "mission" && detail.status === "pending_hr" && (
                <label>
                  پایان مأموریت تأییدشده
                  <TimePicker value={extension} onValueChange={setExtension} label="انتخاب پایان مأموریت"/>
                  <small>
                    برای تغییر ساعت، تردد واقعی و توضیحات الزامی است.
                  </small>
                </label>
              )}
              <label>
                توضیحات بررسی
                <textarea
                  value={note}
                  maxLength={1000}
                  placeholder="علت رد درخواست یا توضیحات تأیید"
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className={S.reviewActions}>
                <button
                  type="button"
                  className={S.reviewApprove}
                  disabled={busy}
                  onClick={() => decide("approve")}
                >
                  تأیید درخواست
                </button>
                <button
                  type="button"
                  className={S.reviewReject}
                  disabled={busy || !note.trim()}
                  onClick={() => decide("reject")}
                >
                  رد درخواست
                </button>
              </div>
            </div>
          )}
          {(detail.status==="approved"||detail.status==="rejected")&&<button type="button" className={btn} onClick={()=>setPrint(detail)}>چاپ فرم</button>}
          <button
            className={btn}
            disabled={busy}
            onClick={() => setDetail(null)}
          >
            بستن جزئیات
          </button>
        </div>
      )}
      {detail && !review && (
        <div ref={detailsRef} className={S.card + " " + S.attendanceDetails}>
          <h2>جزئیات {titles[detail.kind]}</h2>
          <p>
            {detail.employee_name} — {detail.employee_position}
          </p>
          <p>
            تاریخ: {formatJalali(detail.date)} — {statuses[detail.status]}
          </p>
          {detail.punch_type && <p>نوع: {punchTitles[detail.punch_type]}</p>}
          <p>
            ساعت درخواستی: {detail.starttime || "—"} / {detail.endtime || "—"}
          </p>
          {detail.location && <p>مکان: {detail.location}</p>}
          <p>توضیحات: {detail.reason}</p>
          {detail.status === "approved" && (
            <p>
              ساعت تأییدشده: {detail.approved_starttime || "—"} /{" "}
              {detail.approved_endtime || "—"}
            </p>
          )}
          <h3>ترددهای ثبت شده</h3>
          {detail.punches.length ? (
            detail.punches.map((p, i) => (
              <p key={i}>
                {p.occurred_at.slice(11)} — {p.source}
              </p>
            ))
          ) : (
            <p>بدون تردد</p>
          )}
          <h3>سوابق بررسی</h3>
          {detail.actions.map((a) => (
            <p key={a.id}>
              {a.name} — {a.stage === "head" ? "مدیر مستقیم" : "منابع انسانی"} —{" "}
              {a.decision === "approve" ? "تأیید" : "رد"} — {a.note}
            </p>
          ))}
          {canDecide && (
            <>
              {detail.kind === "mission" && detail.status === "pending_hr" && (
                <label>
                  پایان مأموریت تأییدشده (در صورت تغییر، ساعت تردد واقعی و
                  توضیحات الزامی است)
                  <TimePicker value={extension} onValueChange={setExtension} label="انتخاب پایان مأموریت"/>
                </label>
              )}
              <label>
                توضیحات بررسی
                <textarea
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className={S.actions}>
                <button
                  className={btn}
                  disabled={busy}
                  onClick={() => decide("approve")}
                >
                  تأیید
                </button>
                <button
                  className={btn}
                  disabled={busy || !note.trim()}
                  onClick={() => decide("reject")}
                >
                  رد درخواست
                </button>
              </div>
            </>
          )}
          {(detail.status==="approved"||detail.status==="rejected")&&<button type="button" className={btn} onClick={()=>setPrint(detail)}>چاپ فرم</button>}
          <button
            className={btn}
            disabled={busy}
            onClick={() => setDetail(null)}
          >
            بستن جزئیات
          </button>
        </div>
      )}
      {print&&<AttendancePrint key={print.id} request={print} onClose={()=>setPrint(null)}/>}
    </section>
  );
}
