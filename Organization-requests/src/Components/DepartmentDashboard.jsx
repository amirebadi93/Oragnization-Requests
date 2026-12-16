import {useEffect,useState} from "react";
import {api} from "../api";
import {formatJalali,formatJalaliTimestamp} from "../jalali";
import S from "../Styles/Employee.module.css";
import D from "../Styles/DepartmentDashboard.module.css";
import {availabilityRows,availabilityStatus} from "./availabilityView";
const fa=n=>Number(n).toLocaleString("fa-IR");
const labels={not_arrived:"عدم ثبت ورود",on_leave:"مرخصی طبق برنامه",exited:"خروج ثبت شده"};
const windowText=windows=>windows.length?windows.map(w=>w.start+" تا "+w.end).join("، "):"—";
const statusColor=state=>state==="on_leave"?D.normal:state==="not_arrived"?D.warning:D.muted;
export default function DepartmentDashboard(){
 const [data,setData]=useState(null),[error,setError]=useState(""),[reload,setReload]=useState(0),[filter,setFilter]=useState("all"),[department,setDepartment]=useState("");
 useEffect(()=>{
  let alive=true;
  api("/attendance/department-dashboard").then(result=>{if(alive)setData(result)}).catch(e=>{if(alive)setError(e.message)});
  return()=>{alive=false};
 },[reload]);
 function refresh(){setData(null);setError("");setReload(n=>n+1);}
 const departments=[...new Set([...(data?.today||[]),...(data?.tomorrowLeave||[])].map(r=>r.department))].sort((a,b)=>a.localeCompare(b,"fa"));
 const today=availabilityRows(data?.today||[],department,filter);
 const tomorrow=(data?.tomorrowLeave||[]).filter(r=>!department||r.department===department);
 return <section className={S.card+" "+D.section} aria-label="پیشخوان وضعیت همکاران">
  <header className={D.heading}><div><h2>پیشخوان وضعیت همکاران</h2><p>هماهنگی امور بین تمام واحدها و برنامه‌ریزی کارهای امروز و فردا</p></div><button type="button" className={S.secondarybutton} onClick={refresh}>به‌روزرسانی</button></header>
  {error&&<p role="alert" className={D.notice}>{error}</p>}
  {!data&&!error&&<p role="status">در حال دریافت اطلاعات...</p>}
  {data&&<>
   <div className={D.meta}><span>امروز: {formatJalali(data.date)} — <bdi>{data.time}</bdi> (تهران)</span><span>{data.lastRecordImport?"آخرین ثبت یا به‌روزرسانی تردد دستگاه: "+formatJalaliTimestamp(data.lastRecordImport):"هنوز تردد دستگاه برای امروز ثبت نشده است."}</span></div>
   <div className={D.metrics}>{[
    ["عدم ثبت ورود",data.counts.not_arrived,"warning","missing"],
    ["مرخصی طبق برنامه",data.today.filter(r=>r.leave.length).length,"normal","leave"],
    ["خروج ثبت شده",data.counts.exited,"warning","exited"],
    ["مرخصی فردا",data.tomorrowLeave.length,"normal",null]
   ].map(([label,n,kind,key])=>key?<button type="button" aria-pressed={filter===key} className={D.metric} key={label} onClick={()=>setFilter(f=>f===key?"all":key)}><span>{label}</span><strong className={D[kind]}>{fa(n)}</strong></button>:<div className={D.metric+" "+D.priority} key={label}><span>{label}</span><strong className={D[kind]}>{fa(n)}</strong></div>)}</div>
   <label className={D.filter}>واحد سازمانی <select className={S.attendanceSelect} value={department} onChange={e=>setDepartment(e.target.value)}><option value="">همه واحدها</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select></label>
   <div className={D.plan}>
    <div className={D.subheading}><h3>مرخصی‌های تأییدشده فردا</h3><span>{formatJalali(data.tomorrow)} — {fa(tomorrow.length)} همکار</span></div>
    <p className={D.empty}>برای هماهنگی کارهای فردا، بازه‌های عدم دسترسی همکاران را بررسی کنید.</p>
    {!data.tomorrowShift?<p className={D.empty}>فردا روز کاری نیست.</p>:tomorrow.length?<div className={S.tablewrap}><table className={S.table+" "+D.table}><thead><tr><th>همکار</th><th>واحد</th><th>مدت مرخصی</th><th>بازه زمانی</th></tr></thead><tbody>{tomorrow.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.department}</td><td>{r.fullDay?"تمام روز کاری":"بخشی از روز"}</td><td>{windowText(r.intervals)}</td></tr>)}</tbody></table></div>:<p className={D.empty}>مرخصی تأییدشده‌ای برای فردا ثبت نشده است.</p>}
   </div>
   <div className={D.subheading}><h3>وضعیت همکاران امروز</h3><span>{fa(data.total)} همکار — {data.shift?windowText([data.shift]):"تعطیل"}</span></div>
   <div className={D.notice}>عدم ثبت ورود بر اساس ترددهای موجود است و غیبت قطعی محسوب نمی‌شود. خروج فقط در صورت ثبت جهت خروج نمایش داده می‌شود. مرخصی طبق بازه تأییدشده نمایش داده می‌شود.</div>
   <label className={D.filter}>نمایش <select className={S.attendanceSelect} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">همه موارد</option><option value="missing">عدم ثبت ورود</option><option value="leave">مرخصی طبق برنامه</option><option value="exited">خروج ثبت شده</option></select></label>
   {today.length?<div className={S.tablewrap}><table className={S.table+" "+D.table}><thead><tr>{["همکار","واحد","وضعیت","آخرین تردد","شروع تعهد حضور","مرخصی تأییدشده","مأموریت تأییدشده"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{today.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.department}</td><td className={statusColor(availabilityStatus(r))}>{labels[availabilityStatus(r)]}</td><td><bdi>{r.lastPunch||"—"}</bdi></td><td><bdi>{r.expectedFrom||"—"}</bdi></td><td>{windowText(r.leave)}</td><td>{windowText(r.mission)}</td></tr>)}</tbody></table></div>:<p className={D.empty}>موردی برای نمایش وجود ندارد.</p>}
  </>}
 </section>;
}
