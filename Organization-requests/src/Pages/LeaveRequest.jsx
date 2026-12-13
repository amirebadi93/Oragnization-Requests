import { jalaliToISO } from '../jalali';
import {useState} from 'react';
import { useNavigate, useSearchParams } from "react-router";
import Styles from "../Styles/Employee.module.css";

function LeaveRequest({ onAdd, employee }) {
 const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const type = params.get("type") === "daily" ? "daily" : "hourly";

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (type === "hourly" && data.endtime <= data.starttime) {
      form.elements.endtime.setCustomValidity(
        "ساعت پایان باید بعد از ساعت شروع باشد.",
      );
      form.elements.endtime.reportValidity();
      return;
    }
    setBusy(true); setError(""); try { const date = jalaliToISO(data.date); const enddate = type === 'daily' ? jalaliToISO(data.enddate) : date; await onAdd({ ...data, date, enddate, type }); navigate("/Home/my-requests"); } catch(e) {setError(e.message)} finally {setBusy(false)}
  }

  return (
    <section className={Styles.page}>
      <h1>ثبت درخواست مرخصی</h1>
      <p className={Styles.notice}>درخواست پس از ثبت برای مدیر واحد ارسال می‌شود. تاریخ‌ها را به شمسی وارد کنید.</p>{error&&<p role="alert">{error}</p>}
      <div className={Styles.card}>
        <div className={Styles.actions}>
          <button
            type="button"
            aria-pressed={type === "hourly"}
            className={
              type === "hourly" ? Styles.primarybutton : Styles.secondarybutton
            }
            onClick={() => setParams({ type: "hourly" })}
          >
            مرخصی ساعتی
          </button>
          <button
            type="button"
            aria-pressed={type === "daily"}
            className={
              type === "daily" ? Styles.primarybutton : Styles.secondarybutton
            }
            onClick={() => setParams({ type: "daily" })}
          >
            مرخصی روزانه
          </button>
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
              <label>
                تاریخ مرخصی (شمسی)
                <input name="date" type="text" inputMode="text" dir="ltr" placeholder="۱۴۰۵/۰۹/۲۲" maxLength={10} required />
              </label>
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
              <label>
                از تاریخ (شمسی)
                <input name="date" type="text" inputMode="text" dir="ltr" placeholder="۱۴۰۵/۰۹/۲۲" maxLength={10} required />
              </label>
              <label>
                تا تاریخ (شمسی)
                <input name="enddate" type="text" inputMode="text" dir="ltr" placeholder="۱۴۰۵/۰۹/۲۲" maxLength={10} required />
              </label>
              <label>
                تعداد روز
                <input name="days" type="number" min="1" required />
              </label>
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
          <button className={Styles.primarybutton} type="submit" disabled={busy}>
            ثبت درخواست
          </button>
        </form>
      </div>
    </section>
  );
}

export default LeaveRequest;
