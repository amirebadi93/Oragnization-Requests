import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api,statuses } from "../api";
import { formatJalali } from "../jalali";
import { dailySummary } from "../Components/attendanceSummary.js";
import S from "../Styles/Employee.module.css";
import A from "../Styles/AttendanceDashboard.module.css";
const months=["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"];
const fa=n=>Number(n).toLocaleString("fa-IR",{useGrouping:false});
const duration=n=>n==null?"—":fa(Math.floor(n/60))+" ساعت "+fa(n%60)+" دقیقه";
const short=n=>n==null?"—":fa(Math.floor(n/60))+":"+String(n%60).padStart(2,"0").replace(/[0-9]/g,x=>"۰۱۲۳۴۵۶۷۸۹"[Number(x)]);
const clock=t=>t?t.slice(0,5):"—";
const nowMonth=()=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"2-digit",timeZone:"Asia/Tehran"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 return parts.year+"-"+parts.month.padStart(2,"0");
};
function shiftMonth(key,step){const [y,m]=key.split("-").map(Number),n=y*12+m-1+step;return Math.floor(n/12)+"-"+String(n%12+1).padStart(2,"0");}
function monthLabel(key){const [y,m]=key.split("-").map(Number);return months[m-1]+" "+fa(y);}
export default function AttendanceDashboard(){
 const [month,setMonth]=useState(nowMonth),[data,setData]=useState(null),[error,setError]=useState(""),[expanded,setExpanded]=useState(null),[reload,setReload]=useState(0);
 const detailRef=useRef(null);
 useEffect(()=>{
  if(expanded&&detailRef.current)detailRef.current.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
 },[expanded]);
 useEffect(()=>{
  let alive=true;
  api("/attendance/month?month="+encodeURIComponent(month)).then(r=>{if(alive)setData(r)}).catch(e=>{if(alive)setError(e.message)});
  return()=>{alive=false};
 },[month,reload]);
 function change(key){setMonth(key);setData(null);setError("");setExpanded(null);}
 function refresh(){setData(null);setError("");setReload(n=>n+1);}
 const t=data?.totals;
 return <section className={S.page} dir="rtl">
  <header className={A.heading}><div><h1>حضور و غیاب</h1><p>سوابق تردد و وضعیت کارکرد ماهانه شما</p></div><button type="button" className={S.secondarybutton} onClick={refresh}>به‌روزرسانی</button></header>
  <div className={S.card}><div className={A.monthbar} dir="ltr">
   <button type="button" className={A.arrow} aria-label="ماه قبل" title="ماه قبل" onClick={()=>change(shiftMonth(month,-1))}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
   </button>
   <div className={A.monthLabel} dir="rtl"><small>ماه گزارش</small><h2>{monthLabel(month)}</h2></div>
   <button type="button" className={A.arrow} aria-label="ماه بعد" title="ماه بعد" disabled={month>=nowMonth()} onClick={()=>change(shiftMonth(month,1))}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
   </button>
  </div></div>
  {error&&<div role="alert" className={A.warning}>{error}</div>}
  {!data&&!error&&<p role="status">در حال دریافت اطلاعات...</p>}
  {data&&<>
   {data.provisional&&<div className={A.warning}>غیبت و ساعات موظفی بر اساس برنامه کاری و ترددهای موجود محاسبه شده‌اند. تا تأیید کامل داده‌های تردد و تاریخ همکاری، کسری کار برآوردی است.</div>}
   {data.ongoing&&<p className={A.info}>خلاصه ماه تا پایان روز قبل است؛ تردد روز جاری در جدول قابل مشاهده است.</p>}
   <div className={A.metrics}>{[
    ["حضور ثبت‌شده",t.presence,"از اولین تا آخرین تردد معتبر"],
    ["پوشش مرخصی",t.leave,"بدون هم‌پوشانی با حضور"],
    ["پوشش مأموریت",t.mission,"بدون هم‌پوشانی با حضور و مرخصی"],
    ["اضافه‌کاری احتمالی",t.overtime,"خارج از ساعات کاری"],
    ["تأخیر ورود برآوردی",t.late,"روزهای قابل محاسبه"],
    [data.provisional?"کسری کار برآوردی":"کسری کار",data.provisional?t.estimatedAbsence:t.finalAbsence,"پس از مهلت مجاز"]
   ].map(([label,value,note])=><div key={label} className={S.card+" "+A.metric}><p>{label}</p><h2>{duration(value)}</h2><small>{note}</small></div>)}</div>
   <div className={S.card}><div className={A.graceHead}><div><h2>مهلت مجاز تأخیر ماهانه</h2><p>مصرف برآوردی بر اساس سوابق قابل محاسبه</p></div><strong>{fa(t.allowance)} / {fa(data.graceLimit)} دقیقه</strong></div><div className={A.track} role="progressbar" aria-label="مهلت مصرف شده" aria-valuenow={t.allowance} aria-valuemax={data.graceLimit} aria-valuemin={0}><div style={{width:Math.min(100,t.allowance/data.graceLimit*100)+"%"}}/></div><p>{fa(Math.max(0,data.graceLimit-t.allowance))} دقیقه باقی‌مانده (برآوردی)</p></div>
   <div className={A.info}><span>{fa(t.observedDays)} روز دارای تردد</span><span>{fa(t.incompleteDays)} روز تردد ناقص</span><span>موظفی: {duration(t.required)}</span><span>{fa(t.absentDays)} روز غیبت / غیبت با پوشش جزئی</span><span>{fa(t.unverifiedDays)} روز با پوشش تأیید نشده</span></div>
   <div className={S.card}><h2>گزارش روزانه تردد</h2><div className={S.tablewrap} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات"><table data-record-table="" role="table" className={S.table+" "+A.table}><thead role="rowgroup"><tr role="row">{["تاریخ","ورود","خروج","حضور","مرخصی","مأموریت","کسری برآوردی","وضعیت","جزئیات"].map(h=><th role="columnheader" key={h}>{h}</th>)}</tr></thead><tbody role="rowgroup">
    {[...data.rows].reverse().map(r=><tr role="row" key={r.date}><td role="cell" data-label="تاریخ"><div className="record-value">{formatJalali(r.date)}</div></td><td role="cell" data-label="ورود" dir="ltr"><div className="record-value">{clock(r.entry)}</div></td><td role="cell" data-label="خروج" dir="ltr"><div className="record-value">{clock(r.exit)}</div></td><td role="cell" data-label="حضور"><div className="record-value">{short(r.presence)}</div></td><td role="cell" data-label="مرخصی"><div className="record-value">{short(r.leave)}</div></td><td role="cell" data-label="مأموریت"><div className="record-value">{short(r.mission)}</div></td><td role="cell" data-label="کسری برآوردی"><div className="record-value">{short(r.finalAbsence??r.estimatedAbsence)}</div></td><td role="cell" data-label="وضعیت"><div className="record-value"><span className={A[r.state]||A.unknown}>{dailySummary(r)}</span></div></td><td role="cell" data-label="جزئیات" data-action-cell=""><button type="button" className={A.detailButton} aria-expanded={expanded===r.date} onClick={()=>setExpanded(old=>old===r.date?null:r.date)}>مشاهده</button></td></tr>)}
   </tbody></table></div>
   {expanded&&data.rows.filter(r=>r.date===expanded).map(r=><div key={r.date} ref={detailRef} className={A.detail}><h3>جزئیات {formatJalali(r.date)}</h3><p>ساعات موظفی طبق برنامه: {duration(r.required)}{r.holiday?" — "+r.holiday:""}</p><h4>ترددها</h4>{r.punches.length?r.punches.map((p,i)=><p key={i}><bdi>{p.time}</bdi> — {p.direction==="entry"?"ورود":p.direction==="exit"?"خروج":"نوع نامشخص"} — {p.source==="HR"?"اصلاح تردد تأیید شده":p.source}{p.invalid?" — نامعتبر":""}</p>):<p>تردد ثبت نشده است.</p>}<h4>درخواست‌ها</h4>{r.leaves.map(q=><p key={"leave"+q.id}>{q.leavetype} — {q.type==="daily"?"روزانه":clock(q.starttime)+" تا "+clock(q.endtime)} — {statuses[q.status]}</p>)}{r.missions.map(q=><p key={"mission"+q.id}>مأموریت — {q.location} — {clock(q.approved_starttime||q.starttime)} تا {clock(q.approved_endtime||q.endtime)} — {statuses[q.status]}</p>)}{(r.corrections||[]).map(q=><p key={"forgotten"+q.id}>فراموشی تردد — {q.punch_type==="entry"?"ورود":q.punch_type==="exit"?"خروج":"ورود و خروج"} — {statuses[q.status]}</p>)}{!r.leaves.length&&!r.missions.length&&!r.corrections?.length&&<p>درخواستی ثبت نشده است.</p>}</div>)}
   </div>
   <div className={S.actions}><Link className={S.secondarybutton} to="/Home/leave-request?type=forgotten">درخواست فراموشی تردد</Link><Link className={S.secondarybutton} to="/Home/leave-request?type=mission">درخواست مأموریت</Link></div>
  </>}
 </section>
}
