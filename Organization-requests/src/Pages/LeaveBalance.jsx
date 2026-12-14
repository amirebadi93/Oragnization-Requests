import { useEffect, useState } from "react";
import { api } from "../api";
import { formatJalali } from "../jalali";
import Styles from "../Styles/Employee.module.css";
export const formatMinutes = (m) => {
  const a = Math.abs(m),
    f = (n) => n.toLocaleString("fa-IR");
  return (
    (m < 0 ? "−" : "") +
    f(Math.floor(a / 480)) +
    " روز و " +
    f(Math.floor((a % 480) / 60)) +
    " ساعت و " +
    f(a % 60) +
    " دقیقه"
  );
};
export const leaveKinds = {
  accrual: "سهمیه ماهانه",
  carryover: "سقف انتقال سالانه",
  deduction: "مرخصی تایید شده",
  adjustment: "اصلاح منابع انسانی",
  opening: "مانده اولیه",
};
export const historyRows = (data) => [
  ...data.transactions,
  {
    effective_date: data.effective_date,
    kind: "opening",
    minutes: data.opening_minutes,
    note: "ثبت مانده اولیه",
  },
];
export default function LeaveBalance() {
  const [data, setData] = useState(null),
    [err, setErr] = useState("");
  useEffect(() => {
    api("/leave/balance")
      .then(setData)
      .catch((e) => setErr(e.message));
  }, []);
  return (
    <section className={Styles.page}>
      <h1>مانده مرخصی استحقاقی</h1>
      {err && <p role="alert">{err}</p>}
      {!data && !err && <p>در حال دریافت اطلاعات...</p>}
      {data && !data.configured && (
        <div className={Styles.card}>
          مانده اولیه هنوز توسط منابع انسانی تنظیم نشده است.
        </div>
      )}
      {data?.configured && (
        <>
          <div className={Styles.balanceCards}>
            {[
              ["مانده مرخصی", data.balance_minutes],
              ["سهمیه ماهانه", data.monthly_minutes],
              ["مانده اولیه", data.opening_minutes],
            ].map(([label, m]) => (
              <div key={label} className={Styles.card}>
                <p>{label}</p>
                <h2>{formatMinutes(m)}</h2>
              </div>
            ))}
          </div>
          <div className={Styles.card}>
            <h2>گردش مرخصی</h2>
            <div className={Styles.tablewrap}>
              <table className={Styles.table}>
                <thead>
                  <tr>
                    <th>تاریخ</th>
                    <th>نوع</th>
                    <th>مقدار</th>
                    <th>توضیح</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows(data).map((t, i) => (
                    <tr key={i}>
                      <td>{formatJalali(t.effective_date)}</td>
                      <td>{leaveKinds[t.kind]}</td>
                      <td>{formatMinutes(t.minutes)}</td>
                      <td>{t.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
