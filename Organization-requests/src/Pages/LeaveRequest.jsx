import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import Styles from "../Styles/Employee.module.css";
import { jalaliToISO } from "../jalali";
import JalaliDateInput from "../Components/JalaliDateInput";

function LeaveRequest({ onAdd, employee }) {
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

    if (!data.date) {
      setError("لطفا تاریخ را انتخاب کنید.");
      return;
    }

    if (type === "daily" && !data.enddate) {
      setError("لطفا تاریخ پایان را انتخاب کنید.");
      return;
    }

    if (type === "hourly" && data.endtime <= data.starttime) {
      form.elements.endtime.setCustomValidity(
        "ساعت پایان باید بعد از ساعت شروع باشد.",
      );
      form.elements.endtime.reportValidity();
      return;
    }

    try {
      setBusy(true);
      setError("");

      const date = jalaliToISO(data.date);
      const enddate = type === "daily" ? jalaliToISO(data.enddate) : date;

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
      <h1>ثبت درخواست مرخصی</h1>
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
              setError("");
            }}
          >
            مرخصی روزانه
          </button>
          <Link className={Styles.secondarybutton} to="/Home/attendance-requests?kind=forgotten">درخواست فراموشی تردد</Link>
          <Link className={Styles.secondarybutton} to="/Home/attendance-requests?kind=mission">درخواست مأموریت</Link>
        </div>

        <form key={type} className={Styles.requestform} onSubmit={handleSubmit}>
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
                onChange={setHourlyDate}
              />

              <label>
                از ساعت
                <input
                  name="starttime"
                  type="time"
                  required
                  onChange={(e) =>
                    e.currentTarget.form.elements.endtime.setCustomValidity("")
                  }
                />
              </label>

              <label>
                تا ساعت
                <input
                  name="endtime"
                  type="time"
                  required
                  onChange={(e) => e.currentTarget.setCustomValidity("")}
                />
              </label>
            </>
          ) : (
            <>
              <JalaliDateInput
                name="date"
                label="از تاریخ (شمسی)"
                value={dailyDate}
                onChange={setDailyDate}
              />

              <JalaliDateInput
                name="enddate"
                label="تا تاریخ (شمسی)"
                value={dailyEndDate}
                onChange={setDailyEndDate}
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

          <label>
            نام همکار جانشین
            <input name="replacement" required />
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
