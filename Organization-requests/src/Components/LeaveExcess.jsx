import { useId } from "react";
import S from "../Styles/LeaveExcess.module.css";

const duration = n => {
  const value = Math.max(0, n);
  return new Intl.NumberFormat("fa-IR", { useGrouping: false, minimumIntegerDigits: 2 }).format(Math.floor(value / 60)) + ":" +
    new Intl.NumberFormat("fa-IR", { useGrouping: false, minimumIntegerDigits: 2 }).format(value % 60);
};

export default function LeaveExcess({ total, balance, mode, onChange, disabled = false }) {
  const name = useId();
  const available = Math.max(0, balance);
  const excess = Math.max(0, total - available);
  const paid = total - excess;
  const options = [
    { key: "grant", title: "افزایش موردی سهمیه", description: "تمام مدت درخواست به عنوان مرخصی استحقاقی تأیید شود." },
    { key: "sick", title: "ثبت مازاد به عنوان استعلاجی", description: "مانده استحقاقی مصرف شود و مدت مازاد به عنوان استعلاجی ثبت شود." },
    { key: "unpaid", title: "ثبت مازاد بدون حقوق", description: "مانده استحقاقی مصرف شود و مدت مازاد بدون حقوق ثبت شود." },
  ];
  return (
    <fieldset className={S.panel} dir="rtl" disabled={disabled}>
      <legend className={S.legend}>تعیین تکلیف مازاد مرخصی</legend>
      <div className={S.warning}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 4.9 2.8 18a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg>
        <div><strong>مانده مرخصی استحقاقی کافی نیست</strong><small>برای تأیید درخواست، نحوه ثبت مدت مازاد را مشخص کنید.</small></div>
      </div>
      <div className={S.summary}>
        {[["مدت درخواستی",total],["مانده قابل استفاده",available],["مدت مازاد",excess]].map(([label,value],i)=><div key={label} className={i===2?S.shortage:""}><small>{label}</small><strong dir="ltr">{duration(value)}</strong><small>ساعت : دقیقه</small></div>)}
      </div>
      <div className={S.options}>
        {options.map(o=><label key={o.key} className={S.option+(mode===o.key?" "+S.selected:"")}>
          <input type="radio" name={name} value={o.key} checked={mode===o.key} onChange={()=>onChange(o.key)} />
          <span className={S.optionText}><strong>{o.title}</strong><small>{o.description}</small></span>
          <span className={S.amount} dir="ltr">{duration(excess)}</span>
        </label>)}
      </div>
      {mode && <div className={S.result} aria-live="polite">
        <h4>نتیجه تأیید</h4>
        <div className={S.resultGrid}>
          {[["استحقاقی",mode==="grant"?total:paid],["استعلاجی",mode==="sick"?excess:0],["بدون حقوق",mode==="unpaid"?excess:0],["افزایش سهمیه",mode==="grant"?excess:0]].map(([label,value])=><div key={label}><span>{label}</span><bdi>{duration(value)}</bdi></div>)}
        </div>
        <div className={S.balance}><span>مانده پس از تأیید</span><bdi>{balance<0?"−":""}{duration(Math.abs(balance<0?balance:Math.max(0,balance-paid)))}</bdi></div>
      </div>}
      {!mode&&<p className={S.hint}>برای فعال شدن تأیید، یکی از گزینه‌ها را انتخاب کنید.</p>}
    </fieldset>
  );
}
