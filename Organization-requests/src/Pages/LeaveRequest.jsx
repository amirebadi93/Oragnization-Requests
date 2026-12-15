import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import Styles from "../Styles/Employee.module.css";
import { jalaliToISO } from "../jalali";
import JalaliDateInput from "../Components/JalaliDateInput";
import TimePicker from "../Components/TimePicker";
import {useRequestValidation,validTime} from "../requestValidation";

function LeaveRequest({ onAdd, employee }) {
  const formRef=useRef(null);
  const validation=useRequestValidation(formRef);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [hourlyDate, setHourlyDate] = useState("");
  const [dailyDate, setDailyDate] = useState("");
  const [dailyEndDate, setDailyEndDate] = useState("");

  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const type = params.get("type") === "daily" ? "daily" : "hourly";

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));

    setError("");
    const selectedDate=type==="daily"?dailyDate:hourlyDate;
    if (!selectedDate) return validation.reject("date","لطفاً تاریخ را انتخاب کنید.");
    if (type==="daily" && !dailyEndDate) return validation.reject("enddate","لطفاً تاریخ پایان را انتخاب کنید.");
    if (type==="daily" && jalaliToISO(dailyEndDate)<jalaliToISO(selectedDate)) return validation.reject("enddate","تاریخ پایان نباید قبل از تاریخ شروع باشد.");
    if (type==="hourly" && !validTime(data.starttime)) return validation.reject("starttime","لطفاً ساعت شروع را انتخاب و تأیید کنید.");
    if (type==="hourly" && !validTime(data.endtime)) return validation.reject("endtime","لطفاً ساعت پایان را انتخاب و تأیید کنید.");
    if (type==="hourly" && data.endtime<=data.starttime) return validation.reject("endtime","ساعت پایان باید بعد از ساعت شروع باشد.");
    if (!data.replacement?.trim()) return validation.reject("replacement","نام همکار جانشین را وارد کنید.");
    validation.clear();

    try {
      setBusy(true);
      setError("");

      const date = jalaliToISO(selectedDate);
      const enddate = type === "daily" ? jalaliToISO(dailyEndDate) : date;

      await onAdd({
        ...data,
        date,
        enddate,
        type,
      });

      navigate("/Home/my-requests");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={Styles.page}>
      <h1>ثبت درخواست</h1>
      <p className={Styles.notice}>
        درخواست پس از ثبت برای مدیر واحد ارسال می‌شود. تاریخ‌ها را به شمسی
        انتخاب کنید.
      </p>

      {error && <p role="alert">{error}</p>}

      <div className={Styles.card}>
        <div className={Styles.actions}>
          <button
            type="button"
            aria-pressed={type === "hourly"}
            className={
              type === "hourly" ? Styles.primarybutton : Styles.secondarybutton
            }
            onClick={() => {
              setParams({ type: "hourly" });
              validation.clear();
              setError("");
            }}
          >
            مرخصی ساعتی
          </button>

          <button
            type="button"
            aria-pressed={type === "daily"}
            className={
              type === "daily" ? Styles.primarybutton : Styles.secondarybutton
            }
            onClick={() => {
              setParams({ type: "daily" });
              validation.clear();
              setError("");
            }}
          >
            مرخصی روزانه
          </button>
          <Link className={Styles.secondarybutton} to="/Home/leave-request?type=forgotten">درخواست فراموشی تردد</Link>
          <Link className={Styles.secondarybutton} to="/Home/leave-request?type=mission">درخواست مأموریت</Link>
        </div>

        <form key={type} ref={formRef} noValidate className={Styles.requestform} onSubmit={handleSubmit}>
          <label>
            نام و نام خانوادگی
            <input value={employee.name} readOnly />
          </label>

          <label>
            سمت سازمانی
            <input value={employee.position} readOnly />
          </label>

          {type === "hourly" ? (
            <>
              <JalaliDateInput
                name="date"
                label="تاریخ مرخصی (شمسی)"
                value={hourlyDate}
                error={validation.errorFor("date")}
                onChange={v=>{setHourlyDate(v);validation.clear("date");}}
              />

              <label {...validation.fieldProps("starttime")}>
                از ساعت
                <TimePicker name="starttime" required label="انتخاب ساعت شروع" error={validation.errorFor("starttime")} onFieldChange={()=>{validation.clear("starttime");validation.clear("endtime");}}/>
              </label>

              <label {...validation.fieldProps("endtime")}>
                تا ساعت
                <TimePicker name="endtime" required label="انتخاب ساعت پایان" error={validation.errorFor("endtime")} onFieldChange={()=>validation.clear("endtime")}/>
              </label>
            </>
          ) : (
            <>
              <JalaliDateInput
                name="date"
                label="از تاریخ (شمسی)"
                value={dailyDate}
                error={validation.errorFor("date")}
                onChange={v=>{setDailyDate(v);validation.clear("date");validation.clear("enddate");}}
              />

              <JalaliDateInput
                name="enddate"
                label="تا تاریخ (شمسی)"
                value={dailyEndDate}
                error={validation.errorFor("enddate")}
                onChange={v=>{setDailyEndDate(v);validation.clear("enddate");}}
              />

              <p className={Styles.notice}>
                مدت مرخصی بر اساس روزهای کاری و تعطیلات محاسبه می‌شود.
              </p>

              <label>
                نوع مرخصی
                <select name="leavetype" required>
                  <option value="استحقاقی">استحقاقی</option>
                  <option value="استعلاجی">استعلاجی</option>
                  <option value="بدون حقوق">بدون حقوق</option>
                </select>
              </label>
            </>
          )}

          <label {...validation.fieldProps("replacement")}>
            نام همکار جانشین
            <input name="replacement" required aria-invalid={!!validation.errorFor("replacement")} aria-describedby={validation.errorFor("replacement")?"leave-replacement-error":undefined} onChange={()=>validation.clear("replacement")}/>
            {validation.errorFor("replacement")&&<span id="leave-replacement-error" role="alert" className={Styles.fieldError}>{validation.errorFor("replacement")}</span>}
          </label>

          <button
            className={Styles.primarybutton}
            type="submit"
            disabled={busy}
          >
            ثبت درخواست
          </button>
        </form>
      </div>
    </section>
  );
}

export default LeaveRequest;
