import { useEffect, useState } from "react";
import { api } from "../api";
import { formatJalali } from "../jalali";
import Styles from "../Styles/Employee.module.css";
import { formatMinutes, leaveKinds, historyRows } from "../leaveBalance";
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
      <p className={Styles.notice}>در ابتدای هر ماه شمسی ۲۰ ساعت به مانده مرخصی اضافه می‌شود. مانده استفاده‌نشده به ماه بعد منتقل می‌شود؛ سقف انتقال به سال بعد ۷۲ ساعت است.</p>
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
              ["مانده قابل استفاده", data.balance_minutes],
              ["سهمیه ماهانه", data.monthly_minutes],
              ["مرخصی استحقاقی مصرف‌شده در ماه جاری", data.monthly_used_minutes],
            ].map(([label, m]) => (
              <div key={label} className={Styles.card}>
                <p>{label}</p>
                <h2>{m==null?"—":formatMinutes(m)}</h2>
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
