import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, statuses } from "../api";
import { formatJalali, jalaliToISO } from "../jalali";
import JalaliDateInput from "./JalaliDateInput";
import TimePicker from "./TimePicker";
import S from "../Styles/Employee.module.css";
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
    [filter, setFilter] = useState("all");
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
    act(async () => {
      if (!date) throw new Error("تاریخ را انتخاب کنید");
      const validTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "");
      const needsStart = kind === "mission" || punch !== "exit";
      const needsEnd = kind === "mission" || punch !== "entry";
      if (needsStart && !validTime(fields.starttime)) throw new Error("ساعت شروع یا ورود را انتخاب و تأیید کنید (HH:MM).");
      if (needsEnd && !validTime(fields.endtime)) throw new Error("ساعت پایان یا خروج را انتخاب و تأیید کنید (HH:MM).");
      if (needsStart && needsEnd && fields.starttime >= fields.endtime) throw new Error("ساعت پایان باید بعد از ساعت شروع باشد.");
      if (kind === "mission" && !fields.location?.trim()) throw new Error("مکان مأموریت را وارد کنید.");
      if (!fields.reason?.trim()) throw new Error("شرح علت و توضیحات را وارد کنید.");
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
  return (
    <section dir="rtl" className={review ? A.card : S.page}>
      <h1>
        {review ? "مدیریت درخواست فراموشی تردد و مأموریت" : "ثبت درخواست"}
      </h1>
      {error && <p ref={feedbackRef} role="alert" style={{color:"#ffb7bf"}}>{error}</p>}
      {message && <p role="status">{message}</p>}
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
              onChange={setDate}
            />
            {kind === "forgotten" && (
              <label>
                نوع فراموشی
                <select
                  className={S.attendanceSelect}
                  value={punch}
                  onChange={(e) => setPunch(e.target.value)}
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
              <label>
                {kind === "mission" ? "شروع مأموریت" : "ساعت واقعی ورود"}
                <TimePicker name="starttime" required label="انتخاب ساعت شروع یا ورود"/>
              </label>
            )}
            {(kind === "mission" || punch !== "entry") && (
              <label>
                {kind === "mission" ? "پایان مأموریت" : "ساعت واقعی خروج"}
                <TimePicker name="endtime" required label="انتخاب ساعت پایان یا خروج"/>
              </label>
            )}
            {kind === "mission" && (
              <label>
                مکان مأموریت
                <input name="location" maxLength={500} required />
              </label>
            )}
            <label>
              شرح علت و توضیحات
              <textarea name="reason" maxLength={1000} required />
            </label>
            <button type="submit" className={btn} disabled={busy}>
              ثبت درخواست
            </button>
          </form>
        </div>
      )}
      <div className={review ? A.card : S.card}>
        <h2>{review ? "فهرست درخواست‌ها" : "درخواست‌های من"}</h2>
        <label>
          وضعیت{" "}
          <select
            className={S.attendanceSelect}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">همه</option>
            {Object.entries(statuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className={S.tablewrap}>
          <table className={S.table}>
            <thead>
              <tr>
                {["نام", "نوع", "تاریخ", "ساعت", "وضعیت", "عملیات"].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((r) => filter === "all" || r.status === filter)
                .map((r) => (
                  <tr key={r.id}>
                    <td>{r.employee_name}</td>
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
          <div className={S.reviewGrid}>
            {[
              ["نام و نام خانوادگی", detail.employee_name],
              ["سمت", detail.employee_position],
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
          <button
            className={btn}
            disabled={busy}
            onClick={() => setDetail(null)}
          >
            بستن جزئیات
          </button>
        </div>
      )}
    </section>
  );
}
