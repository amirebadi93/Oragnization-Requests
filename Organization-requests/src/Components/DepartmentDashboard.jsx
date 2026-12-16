import {useEffect,useState} from "react";
import {api} from "../api";
import {formatJalali,formatJalaliTimestamp} from "../jalali";
import S from "../Styles/Employee.module.css";
import D from "../Styles/DepartmentDashboard.module.css";
const fa=n=>Number(n).toLocaleString("fa-IR");
const labels={not_arrived:"ورود ثبت نشده",possible_absence:"غیبت احتمالی",incomplete:"تردد ناقص / نامعتبر",excused:"پوشش مجاز"};
const windowText=windows=>windows.length?windows.map(w=>w.start+" تا "+w.end).join("، "):"—";
export default function DepartmentDashboard(){
 const [data,setData]=useState(null),[error,setError]=useState(""),[reload,setReload]=useState(0);
 useEffect(()=>{
  let alive=true;
  api("/attendance/department-dashboard").then(result=>{if(alive)setData(result)}).catch(e=>{if(alive)setError(e.message)});
  return()=>{alive=false};
 },[reload]);
 function refresh(){setData(null);setError("");setReload(n=>n+1);}
 return <section className={S.card+" "+D.section} aria-label="پیشخوان مدیریت واحد">
  <header className={D.heading}><div><h2>پیشخوان مدیریت واحد{data?" — "+data.department:""}</h2><p>وضعیت تردد همکاران امروز و مرخصی‌های تأییدشده فردا</p></div><button type="button" className={S.secondarybutton} onClick={refresh}>به‌روزرسانی</button></header>
  {error&&<p role="alert" className={D.notice}>{error}</p>}
  {!data&&!error&&<p role="status">در حال دریافت اطلاعات...</p>}
  {data&&<>
   <div className={D.meta}><span>امروز: {formatJalali(data.date)} — <bdi>{data.time}</bdi> (تهران)</span><span>{data.lastRecordImport?"آخرین ثبت یا به‌روزرسانی تردد دستگاه در این واحد: "+formatJalaliTimestamp(data.lastRecordImport):"هنوز تردد دستگاه برای امروز در این واحد ثبت نشده است."}</span></div>
   <div className={D.notice}>اطلاعات امروز بر اساس آخرین ترددهای ثبت‌شده است؛ تا تکمیل همگام‌سازی، عدم ثبت ورود به معنی غیبت قطعی نیست. تردد ثبت‌شده نیز لزوماً به معنی حضور فعلی نیست.</div>
   <div className={D.metrics}>{[
    ["ورود ثبت نشده",data.counts.not_arrived,"warning"],
    ["غیبت احتمالی",data.counts.possible_absence,"warning"],
    ["تردد ناقص / نامعتبر",data.counts.incomplete,"warning"],
    ["مرخصی فردا",data.tomorrowLeave.length,"normal"]
   ].map(([label,n,kind])=><div className={D.metric} key={label}><span>{label}</span><strong className={D[kind]}>{fa(n)}</strong></div>)}</div>
   <div className={D.subheading}><h3>وضعیت نیازمند توجه امروز</h3><span>{fa(data.total)} همکار — {data.shift?windowText([data.shift]):"تعطیل"}</span></div>
   {!data.shift?<p className={D.empty}>امروز روز کاری نیست.</p>:data.today.length?<div className={S.tablewrap}><table className={S.table+" "+D.table}><thead><tr>{["همکار","وضعیت","شروع تعهد حضور","مرخصی تأییدشده","مأموریت تأییدشده"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.today.map(r=><tr key={r.id}><td>{r.name}</td><td className={r.state==="excused"?D.normal:D.warning}>{labels[r.state]}</td><td><bdi>{r.expectedFrom||"—"}</bdi></td><td>{windowText(r.leave)}</td><td>{windowText(r.mission)}</td></tr>)}</tbody></table></div>:<p className={D.empty}>در ترددهای موجود، مورد نیازمند توجه ثبت نشده است.</p>}
   <div className={D.subheading}><h3>مرخصی‌های تأییدشده فردا</h3><span>{formatJalali(data.tomorrow)}</span></div>
   {!data.tomorrowShift?<p className={D.empty}>فردا روز کاری نیست.</p>:data.tomorrowLeave.length?<div className={S.tablewrap}><table className={S.table+" "+D.table}><thead><tr><th>همکار</th><th>مدت مرخصی</th><th>بازه زمانی</th></tr></thead><tbody>{data.tomorrowLeave.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.fullDay?"تمام روز کاری":"بخشی از روز"}</td><td>{windowText(r.intervals)}</td></tr>)}</tbody></table></div>:<p className={D.empty}>مرخصی تأییدشده‌ای برای فردا ثبت نشده است.</p>}
  </>}
 </section>;
}
