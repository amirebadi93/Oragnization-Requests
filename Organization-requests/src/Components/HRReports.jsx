import { useState,useRef,useEffect } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import { formatJalali,jalaliToISO } from "../jalali";
import JalaliDateInput from "./JalaliDateInput";
import {currentMonth,columns,rowValues} from "./reportView";
import {downloadWorkbook} from "../xlsx";
import S from "../Styles/Admin.module.css";
import R from "../Styles/HRReports.module.css";

export default function HRReports({users,departments}){
 const initial=currentMonth(),[mode,setMode]=useState("daily"),[range,setRange]=useState("month"),[year,setYear]=useState(initial.year),[month,setMonth]=useState(initial.month),[start,setStart]=useState(initial.year+"/"+initial.month+"/01"),[end,setEnd]=useState(initial.year+"/"+initial.month+"/"+initial.day),[department,setDepartment]=useState(""),[ids,setIds]=useState([]),[all,setAll]=useState(false),[search,setSearch]=useState(""),[data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[printing,setPrinting]=useState(false);
 const resultRef=useRef(null),printScroll=useRef(0);
 function openPrint(){printScroll.current=window.scrollY;setPrinting(true);}
 function closePrint(){setPrinting(false);requestAnimationFrame(()=>window.scrollTo(0,printScroll.current));}
 useEffect(()=>{if(data)resultRef.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});},[data]);
 const selectable=users.filter(u=>u.punch_id!=="SYSTEM-ADMIN"&&(!department||String(u.department_id)===department));
 const visible=selectable.filter(u=>(u.name+" "+u.punch_id).toLowerCase().includes(search.toLowerCase()));
 function invalidate(){setData(null);setError("");}
 async function submit(e){
  e.preventDefault();setBusy(true);invalidate();
  try{
   let from,to;
   if(range==="month"||mode==="monthly"){
    const y=Number(year),m=Number(month);
    from=jalaliToISO(y+"/"+m+"/1");
    const next=jalaliToISO((m===12?y+1:y)+"/"+(m===12?1:m+1)+"/1");
    to=new Date(Date.parse(next)-86400000).toISOString().slice(0,10);
    const now=currentMonth(),today=jalaliToISO(now.year+"/"+now.month+"/"+now.day);
    if(to>today)to=today;
   }else{from=jalaliToISO(start);to=jalaliToISO(end);}
   setData(await api("/admin/attendance/report","POST",{mode,start:from,end:to,department:department||null,all,ids}));
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const heads=data?columns(data.mode):[];
 const values=data?data.rows.map(r=>rowValues(r,data.mode)):[];

 return <section className={S.card+" "+R.page}>
  <h2>گزارش کارکرد پرسنل</h2>
  <form className={R.filters} onSubmit={submit}>
   <fieldset disabled={busy} className={R.filterFields}>
    <div className={R.tabs}>{[["daily","گزارش روزانه"],["monthly","گزارش ماهانه"]].map(([key,title])=><button key={key} type="button" className={mode===key?R.selected:""} aria-pressed={mode===key} onClick={()=>{setMode(key);if(key==="monthly")setRange("month");invalidate()}}>{title}</button>)}</div>
    <div className={R.grid}>
     <label>واحد سازمانی<select value={department} onChange={e=>{setDepartment(e.target.value);setIds([]);setAll(false);invalidate()}}><option value="">تمام واحدها</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
     <label>بازه گزارش<select value={range} disabled={mode==="monthly"} onChange={e=>{setRange(e.target.value);invalidate()}}><option value="month">ماه شمسی</option><option value="custom">بازه دلخواه</option></select></label>
     {range==="month"||mode==="monthly"?<><label>سال<input type="number" min="1300" max={initial.year} value={year} onChange={e=>{setYear(e.target.value);invalidate()}} required/></label><label>ماه<select value={month} onChange={e=>{setMonth(e.target.value);invalidate()}}>{["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"].map((m,i)=><option key={m} value={String(i+1).padStart(2,"0")}>{m}</option>)}</select></label></>:<><JalaliDateInput name="start" label="از تاریخ" value={start} onChange={v=>{setStart(v);invalidate()}}/><JalaliDateInput name="end" label="تا تاریخ" value={end} onChange={v=>{setEnd(v);invalidate()}}/></>}
    </div>
    <div className={R.people}>
     <div className={R.actions}><button type="button" className={all?R.selected:""} aria-pressed={all} onClick={()=>{setAll(true);setIds([]);invalidate()}}>گزارش تمامی پرسنل {department?"این واحد":""}</button><button type="button" onClick={()=>{setAll(false);setIds([]);invalidate()}}>پاک کردن انتخاب</button><span>{all?selectable.length:ids.length} نفر</span></div>
     <input aria-label="جستجوی پرسنل" placeholder="جستجوی نام یا شناسه تردد" value={search} onChange={e=>setSearch(e.target.value)}/>
     <div className={R.peopleList}>{visible.map(u=><label key={u.id}><input type="checkbox" checked={all||ids.includes(u.id)} onChange={e=>{const before=all?selectable.map(p=>p.id):ids;setAll(false);setIds(e.target.checked?[...new Set([...before,u.id])]:before.filter(id=>id!==u.id));invalidate()}}/><span>{u.name}{!u.active?" (غیرفعال)":""}<small>{u.department||"—"}</small></span></label>)}</div>
    </div>
    <button type="submit" className={R.primary} disabled={!all&&!ids.length}>{busy?"در حال دریافت...":"دریافت گزارش"}</button>
   </fieldset>
  </form>
  {error&&<p role="alert" className={S.error}>{error}</p>}
  {data&&<div ref={resultRef} className={R.result}>
   <div className={R.actions}><h3>{data.mode==="daily"?"گزارش روزانه":"گزارش ماهانه"}</h3><span>{formatJalali(data.start)} تا {formatJalali(data.end)} — {data.employeeCount} نفر</span></div>
   <p className={R.notice}>موظفی طبق برنامه کاری محاسبه می‌شود. روز کاری گذشته بدون تردد، پس از کسر مرخصی و مأموریت تأییدشده، غیبت محسوب می‌شود. کسری نهایی نیازمند تأیید پوشش تردد و تاریخ همکاری است؛ روز جاری و تردد ناقص قطعی نیستند.</p>
   <div className={R.actions}><button type="button" disabled={!data.rows.length} onClick={()=>downloadWorkbook(data.mode==="daily"?[...heads,"کسری برآوردی","وضعیت"]:heads,data.rows.map(r=>data.mode==="daily"?[...rowValues(r,data.mode,true),{minutes:r.estimatedAbsence},r.finalAbsence==null?"مقدماتی":"محاسبه شده"]:rowValues(r,data.mode,true)),"Nadia-HR-"+data.mode+"-"+data.start+"-"+data.end)}>خروجی اکسل (.xlsx)</button><button type="button" disabled={!data.rows.length} onClick={openPrint}>چاپ گزارش</button></div>
   <article className={R.reportTable} data-report-mode={data.mode} dir="rtl"><header><h2>هلدینگ نادیا — {data.mode==="daily"?"گزارش روزانه کارکرد":"گزارش ماهانه کارکرد"}</h2><p>{formatJalali(data.start)} تا {formatJalali(data.end)} — {data.employeeCount} نفر</p><p>مقادیر مقدماتی قطعی نیستند. «—» به معنی داده نامشخص است. مدت‌ها به ساعت:دقیقه نمایش داده شده‌اند.</p></header>
   <div className={R.tablewrap} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات"><table><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{values.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>{!values.length&&<p>رکوردی در این بازه وجود ندارد.</p>}</article>
   {printing&&createPortal(<div className={R.printOverlay} role="dialog" aria-modal="true" aria-label="پیش نمایش چاپ گزارش" onKeyDown={e=>{if(e.key==="Escape")closePrint()}}>
    <div className={R.printToolbar}><strong>پیش نمایش چاپ گزارش</strong><button type="button" onClick={()=>window.print()}>چاپ گزارش</button><button type="button" onClick={closePrint}>بستن</button></div>
    <article className={R.reportPaper+" "+(data.mode==="daily"?R.dailyPaper:R.monthlyPaper)} dir="rtl"><header><h2>هلدینگ نادیا — {data.mode==="daily"?"گزارش روزانه کارکرد":"گزارش ماهانه کارکرد"}</h2><p>{formatJalali(data.start)} تا {formatJalali(data.end)} — {data.employeeCount} نفر</p><p>مقادیر مقدماتی قطعی نیستند. «—» به معنی داده نامشخص است. مدت‌ها به ساعت:دقیقه نمایش داده شده‌اند.</p></header>
   <div className={R.printTablewrap} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات"><table className={R.printTable}>
    <colgroup>{(data.mode==="daily"?[19,13,9,9,9,29,12]:[12,8,6,6,6,6,6,6,6,6,6,5,5,5,11]).map((width,i)=><col key={i} style={{width:width+"%"}}/>)}</colgroup>
    <thead><tr>{heads.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{values.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} className={data.mode==="daily"?(j===5?R.printNotes:j===0?R.printName:j===6?R.printDeficit:R.printNumber):(j<2||j===14?R.printName:R.printNumber)}>{data.mode==="daily"&&j===6?<><bdi>{v.split(" (")[0]}</bdi>{v.includes(" (")&&<small>برآوردی</small>}</>:v}</td>)}</tr>)}</tbody>
    </table></div>{!values.length&&<p>رکوردی در این بازه وجود ندارد.</p>}</article>
   </div>,document.body)}

  </div>}
 </section>
}
