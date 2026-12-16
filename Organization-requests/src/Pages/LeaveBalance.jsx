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
            <div className={Styles.tablewrap} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات">
              <table data-record-table="" role="table" className={Styles.table}>
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader">تاریخ</th>
                    <th role="columnheader">نوع</th>
                    <th role="columnheader">مقدار</th>
                    <th role="columnheader">توضیح</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {historyRows(data).map((t, i) => (
                    <tr role="row" key={i}>
                      <td role="cell" data-label="تاریخ"><div className="record-value">{formatJalali(t.effective_date)}</div></td>
                      <td role="cell" data-label="نوع"><div className="record-value">{leaveKinds[t.kind]}</div></td>
                      <td role="cell" data-label="مقدار"><div className="record-value">{formatMinutes(t.minutes)}</div></td>
                      <td role="cell" data-label="توضیح"><div className="record-value">{t.note}</div></td>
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
