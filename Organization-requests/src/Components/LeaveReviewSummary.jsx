import { formatJalaliTimestamp } from "../jalali";
import S from "../Styles/LeaveReviewSummary.module.css";

const fa = new Intl.NumberFormat("fa-IR", { useGrouping: false, minimumIntegerDigits: 2 });
const duration = n => n == null ? "—" : fa.format(Math.floor(n / 60)) + ":" + fa.format(n % 60);

function DecisionIcon({ approved }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {approved ? <path d="m6 12 4 4 8-8"/> : <path d="m7 7 10 10M17 7 7 17"/>}
  </svg>;
}

export default function LeaveReviewSummary({ request: r }) {
  const allocations = [
    { label: "استحقاقی", minutes: r.paid_minutes, kind: "paid" },
    { label: "استعلاجی", minutes: r.sick_minutes, kind: "sick" },
    { label: "بدون حقوق", minutes: r.unpaid_minutes, kind: "unpaid" },
    { label: "افزایش سهمیه", minutes: r.extra_minutes, kind: "extra" },
  ];
  const total = (r.paid_minutes ?? 0) + (r.sick_minutes ?? 0) + (r.unpaid_minutes ?? 0);
  const usage=r.usage;
  const adjusted=usage&&(usage.present_minutes>0||usage.overlap_minutes>0);
  return <div className={S.summary} dir="rtl">
    {usage&&<section className={S.section} aria-label="تطبیق مرخصی با حضور واقعی">
      <div className={S.heading}><h3>{usage.attendance_verified?"کارکرد واقعی مرخصی":"تطبیق مرخصی (پیش از تأیید حضور)"}</h3><span>{formatJalaliTimestamp(usage.reconciled_at)}</span></div>
      <div className={S.usageGrid}>
        {[["مدت اولیه درخواست",usage.requested_minutes],["حضور در بازه مرخصی",usage.present_minutes],["مرخصی مصرف‌شده",usage.used_minutes],["بازگشت خالص به مانده",usage.refund_minutes-usage.grant_reversed_minutes]].map(([label,n])=><div key={label} className={S.usageCard}><span>{label}</span><strong dir="ltr">{duration(n)}</strong><small>ساعت : دقیقه</small></div>)}
      </div>
      <div className={S.usageBreakdown}><span>استحقاقی: <bdi>{duration(usage.paid_minutes)}</bdi></span><span>استعلاجی: <bdi>{duration(usage.sick_minutes)}</bdi></span><span>بدون حقوق: <bdi>{duration(usage.unpaid_minutes)}</bdi></span>{usage.extra_minutes>0&&<span>افزایش سهمیه مصرف‌شده: <bdi>{duration(usage.extra_minutes)}</bdi></span>}</div>
      {usage.overlap_minutes>0&&<p className={S.explanation}>مدت هم‌پوشان حذف‌شده از مصرف: <bdi>{duration(usage.overlap_minutes)}</bdi> — این مدت در درخواست تأییدشده قبلی لحاظ شده است.</p>}
      <p className={S.explanation}>مدت و سوابق درخواست اصلی تغییر نکرده است. زمان حضور و هم‌پوشانی از مصرف کسر می‌شود.{!usage.attendance_verified&&" داده‌های حضور فعلی قطعی نیستند؛ مبالغ بر اساس آخرین تطبیق معتبر یا اصلاح هم‌پوشانی نمایش داده شده‌اند."}</p>
    </section>}
    {r.paid_minutes != null && <section className={S.section} aria-label="تفکیک نهایی مرخصی">
      <div className={S.heading}><h3>{r.status==="revoked"?"تفکیک پیش از لغو خودکار":adjusted?"تفکیک اولیه در زمان تأیید":"تفکیک نهایی مرخصی"}</h3><span>{r.status==="revoked"?"مدت قبل از لغو:":"مدت تأیید شده:"} <bdi>{duration(total)}</bdi></span></div>
      <div className={S.allocationGrid}>
        {allocations.map(({label,minutes,kind}) => <div key={kind} className={S.allocation + " " + S[kind] + (minutes === 0 ? " " + S.zero : "")}>
          <span>{label}</span><strong dir="ltr">{duration(minutes)}</strong><small>ساعت : دقیقه</small>
        </div>)}
      </div>
      {total > 0 && <div className={S.distribution} aria-hidden="true">
        {allocations.slice(0,3).filter(a => a.minutes > 0).map(a => <span key={a.kind} className={S[a.kind]} style={{flexGrow:a.minutes,flexBasis:0}}/>)}
      </div>}
      {r.status==="revoked"&&<p className={S.explanation}>این درخواست به دلیل حضور کامل لغو شده است. مبالغ قبلی صرفاً برای حفظ سابقه نمایش داده می‌شوند.</p>}
      {r.extra_minutes > 0 && r.status!=="revoked" && <p className={S.explanation}>افزایش سهمیه در مدت استحقاقی لحاظ شده و به مجموع مدت مرخصی اضافه نمی‌شود.</p>}
    </section>}
    <section className={S.section} aria-label="سوابق بررسی">
      <div className={S.heading}><h3>سوابق بررسی</h3></div>
      {r.actions.length ? <ol className={S.timeline}>
        {r.actions.map((a,i) => {
          const approved = a.decision === "approve";
          return <li key={i} className={S.step}>
            <span className={S.marker + " " + (approved ? S.approved : S.rejected)}><DecisionIcon approved={approved}/></span>
            <article className={S.history}>
              <div className={S.stepHeader}><strong>{a.stage === "head" ? "مدیر واحد" : "منابع انسانی"}</strong><span className={approved ? S.approvedText : S.rejectedText}>{approved ? "تأیید شده" : "رد شده"}</span></div>
              <div className={S.metadata}><span>{a.name}</span><time>{formatJalaliTimestamp(a.created_at)}</time></div>
              {a.note && <p className={S.note}>{a.note}</p>}
            </article>
          </li>;
        })}
      </ol> : <p className={S.empty}>هنوز بررسی نشده است.</p>}
    </section>
  </div>;
}
